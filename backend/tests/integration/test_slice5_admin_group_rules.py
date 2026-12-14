"""Integration tests for Slice 5 admin panel backend rules R1-R4 and Q2=A (T009)."""

from __future__ import annotations

from collections.abc import Callable
from uuid import UUID, uuid4

import httpx
import pytest
from app.application.audit_service import AuditService, AuditUnavailableError
from app.domain.authorization import AuthorizationService
from app.domain.models import (
    AccessPath,
    ActorContext,
    AuditActionType,
    AuditOutcome,
    EffectivePermission,
    PermissionLevel,
)
from app.infrastructure.db.orm_models import AuditLogORM, GroupORM
from app.infrastructure.db.repositories.user_group_repo import GroupRepository
from app.infrastructure.db.session import DatabaseSessionManager
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession


async def _create_user(
    api_client: httpx.AsyncClient,
    sa_headers: dict[str, str],
    *,
    subject: str,
    username: str,
    display_name: str,
) -> dict[str, object]:
    resp = await api_client.post(
        "/api/v1/admin/users",
        headers=sa_headers,
        json={
            "external_subject": subject,
            "username": username,
            "display_name": display_name,
        },
    )
    assert resp.status_code == 201, resp.text
    return dict(resp.json())


async def _create_group(
    api_client: httpx.AsyncClient,
    sa_headers: dict[str, str],
    *,
    name: str,
    group_admin_user_id: str | None = None,
) -> httpx.Response:
    payload: dict[str, object] = {"name": name}
    if group_admin_user_id is not None:
        payload["group_admin_user_id"] = group_admin_user_id
    return await api_client.post("/api/v1/admin/groups", headers=sa_headers, json=payload)


@pytest.mark.asyncio
async def test_r1_r2_r3_independent_membership_lifecycle_and_folder_permission_revocation(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
    authz_service: AuthorizationService,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)
    user = await _create_user(
        api_client,
        sa_headers,
        subject="oidc-sub-s5-member",
        username="s5_member",
        display_name="عضو چندگروهه",
    )
    user_id = str(user["id"])
    user_headers = auth_headers("oidc-sub-s5-member")

    ga_resp = await _create_group(api_client, sa_headers, name="گروه مالی")
    gb_resp = await _create_group(api_client, sa_headers, name="گروه حقوقی")
    assert ga_resp.status_code == 201
    assert gb_resp.status_code == 201
    group_a_id = str(ga_resp.json()["id"])
    group_b_id = str(gb_resp.json()["id"])

    # R3: Initial state is 0 groups, reflected in batched GET /api/v1/admin/users
    users_resp = await api_client.get(
        "/api/v1/admin/users",
        headers=sa_headers,
        params={"search": "s5_member"},
    )
    assert users_resp.status_code == 200
    items = users_resp.json()["items"]
    assert len(items) == 1
    assert items[0]["id"] == user_id
    assert items[0]["groups"] == []

    # R2: Independently add user to Group A and Group B
    add_a = await api_client.post(
        f"/api/v1/admin/groups/{group_a_id}/members",
        headers=sa_headers,
        json={"user_id": user_id},
    )
    assert add_a.status_code == 201

    add_b = await api_client.post(
        f"/api/v1/admin/groups/{group_b_id}/members",
        headers=sa_headers,
        json={"user_id": user_id},
    )
    assert add_b.status_code == 201

    # R2: Duplicate membership returns 409 CONFLICT
    dup_a = await api_client.post(
        f"/api/v1/admin/groups/{group_a_id}/members",
        headers=sa_headers,
        json={"user_id": user_id},
    )
    assert dup_a.status_code == 409
    assert dup_a.json()["code"] == "CONFLICT"

    # R3: Batched GET /api/v1/admin/users includes both groups simultaneously
    users_after_add = await api_client.get(
        "/api/v1/admin/users",
        headers=sa_headers,
        params={"search": "s5_member"},
    )
    assert users_after_add.status_code == 200
    group_summary = users_after_add.json()["items"][0]["groups"]
    assert {g["id"] for g in group_summary} == {group_a_id, group_b_id}
    assert all(g["is_group_admin"] is False for g in group_summary)

    # Provision root + two child folders with distinct group permissions
    root_folder = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "بایگانی اصلی"},
        )
    ).json()
    folder_a = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "اسناد مالی", "parent_id": root_folder["id"]},
        )
    ).json()
    folder_b = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "اسناد حقوقی", "parent_id": root_folder["id"]},
        )
    ).json()

    perm_a = await api_client.put(
        f"/api/v1/admin/folders/{folder_a['id']}/permissions/{group_a_id}",
        headers=sa_headers,
        json={"permission_level": PermissionLevel.WRITE.value},
    )
    perm_b = await api_client.put(
        f"/api/v1/admin/folders/{folder_b['id']}/permissions/{group_b_id}",
        headers=sa_headers,
        json={"permission_level": PermissionLevel.READ.value},
    )
    assert perm_a.status_code == 200
    assert perm_b.status_code == 200

    # Confirm user initially accesses both folders
    assert (
        await api_client.get(f"/api/v1/folders/{folder_a['id']}", headers=user_headers)
    ).status_code == 200
    assert (
        await api_client.get(f"/api/v1/folders/{folder_b['id']}", headers=user_headers)
    ).status_code == 200

    # R1: Independently remove user from Group A
    rem_a = await api_client.delete(
        f"/api/v1/admin/groups/{group_a_id}/members/{user_id}",
        headers=sa_headers,
    )
    assert rem_a.status_code == 204

    # User account stays active, Group A folder access is immediately revoked, Group B stays intact
    user_detail = await api_client.get(f"/api/v1/admin/users/{user_id}", headers=sa_headers)
    assert user_detail.status_code == 200
    assert user_detail.json()["is_active"] is True

    me_after_a = await api_client.get("/api/v1/me", headers=user_headers)
    assert me_after_a.status_code == 200
    assert [g["id"] for g in me_after_a.json()["groups"]] == [group_b_id]

    assert (
        await api_client.get(f"/api/v1/folders/{folder_a['id']}", headers=user_headers)
    ).status_code == 404
    assert (
        await api_client.get(f"/api/v1/folders/{folder_b['id']}", headers=user_headers)
    ).status_code == 200

    async with runtime_db_manager.session() as session:
        actor = ActorContext(
            user_id=UUID(user_id),
            external_subject="oidc-sub-s5-member",
            username="s5_member",
            display_name="عضو چندگروهه",
            is_super_admin=False,
            is_active=True,
            group_ids=frozenset({UUID(group_b_id)}),
            administered_group_ids=frozenset(),
            access_path=AccessPath.UI_API,
        )
        eff_a = await authz_service.resolve_effective_folder_permission(
            session, actor, UUID(folder_a["id"])
        )
        eff_b = await authz_service.resolve_effective_folder_permission(
            session, actor, UUID(folder_b["id"])
        )
        assert eff_a == EffectivePermission.NONE
        assert eff_b == EffectivePermission.READ

    # R1: Remove user from final Group B -> 0 groups, account stays active, Default Deny on all
    rem_b = await api_client.delete(
        f"/api/v1/admin/groups/{group_b_id}/members/{user_id}",
        headers=sa_headers,
    )
    assert rem_b.status_code == 204

    me_zero = await api_client.get("/api/v1/me", headers=user_headers)
    assert me_zero.status_code == 200
    assert me_zero.json()["user"]["is_active"] is True
    assert me_zero.json()["groups"] == []

    users_zero = await api_client.get(
        "/api/v1/admin/users",
        headers=sa_headers,
        params={"search": "s5_member"},
    )
    assert users_zero.status_code == 200
    assert users_zero.json()["items"][0]["groups"] == []

    folders_zero = await api_client.get("/api/v1/folders", headers=user_headers)
    assert folders_zero.status_code == 200
    assert folders_zero.json()["items"] == []


@pytest.mark.asyncio
async def test_super_admin_group_members_endpoint_authorization_404_and_fail_closed_audit(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)
    ga_user = await _create_user(
        api_client,
        sa_headers,
        subject="oidc-sub-s5-ga-inspect",
        username="s5_ga_inspect",
        display_name="مدیر گروه بازرسی",
    )
    reg_user = await _create_user(
        api_client,
        sa_headers,
        subject="oidc-sub-s5-reg-inspect",
        username="s5_reg_inspect",
        display_name="عضو عادی بازرسی",
    )

    grp_resp = await _create_group(
        api_client,
        sa_headers,
        name="گروه بازرسی",
        group_admin_user_id=str(ga_user["id"]),
    )
    assert grp_resp.status_code == 201
    group_id = str(grp_resp.json()["id"])

    add_reg = await api_client.post(
        f"/api/v1/admin/groups/{group_id}/members",
        headers=sa_headers,
        json={"user_id": str(reg_user["id"])},
    )
    assert add_reg.status_code == 201

    # Super Admin gets 200 with paginated member list and accurate is_group_admin flags
    members_resp = await api_client.get(
        f"/api/v1/admin/groups/{group_id}/members",
        headers=sa_headers,
        params={"page": 1, "page_size": 10},
    )
    assert members_resp.status_code == 200
    payload = members_resp.json()
    assert payload["pagination"]["total_items"] == 2
    assert payload["pagination"]["page"] == 1
    assert payload["pagination"]["page_size"] == 10
    by_user_id = {item["user_id"]: item for item in payload["items"]}
    assert by_user_id[str(ga_user["id"])]["is_group_admin"] is True
    assert by_user_id[str(reg_user["id"])]["is_group_admin"] is False

    # Pagination slice works cleanly
    page_1 = await api_client.get(
        f"/api/v1/admin/groups/{group_id}/members",
        headers=sa_headers,
        params={"page": 1, "page_size": 1},
    )
    page_2 = await api_client.get(
        f"/api/v1/admin/groups/{group_id}/members",
        headers=sa_headers,
        params={"page": 2, "page_size": 1},
    )
    assert page_1.status_code == 200
    assert page_2.status_code == 200
    assert page_1.json()["pagination"]["total_items"] == 2
    assert len(page_1.json()["items"]) == 1
    assert len(page_2.json()["items"]) == 1
    assert page_1.json()["items"][0]["user_id"] != page_2.json()["items"][0]["user_id"]

    # Audit log recorded GROUP_ACTIVITY_INSPECT SUCCESS for Super Admin
    async with runtime_db_manager.session() as session:
        audit_rows = (
            await session.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == AuditActionType.GROUP_ACTIVITY_INSPECT.value,
                    AuditLogORM.target_id == UUID(group_id),
                    AuditLogORM.outcome == AuditOutcome.SUCCESS.value,
                )
            )
        ).scalars().all()
    assert len(audit_rows) >= 1

    # Group Admin and Regular user are strictly denied (403)
    ga_forbidden = await api_client.get(
        f"/api/v1/admin/groups/{group_id}/members",
        headers=auth_headers("oidc-sub-s5-ga-inspect"),
    )
    assert ga_forbidden.status_code == 403

    reg_forbidden = await api_client.get(
        f"/api/v1/admin/groups/{group_id}/members",
        headers=auth_headers("oidc-sub-s5-reg-inspect"),
    )
    assert reg_forbidden.status_code == 403

    # Unknown group UUID returns 404
    missing_resp = await api_client.get(
        f"/api/v1/admin/groups/{uuid4()}/members",
        headers=sa_headers,
    )
    assert missing_resp.status_code == 404
    assert missing_resp.json()["code"] == "NOT_FOUND"

    # Fail-closed audit: 503 AUDIT_UNAVAILABLE when audit log write fails
    async def _broken_audit(*args: object, **kwargs: object) -> None:
        raise AuditUnavailableError("simulated audit sink failure")

    monkeypatch.setattr(AuditService, "record_and_commit", _broken_audit)
    audit_fail_resp = await api_client.get(
        f"/api/v1/admin/groups/{group_id}/members",
        headers=sa_headers,
    )
    assert audit_fail_resp.status_code == 503
    assert audit_fail_resp.json()["code"] == "AUDIT_UNAVAILABLE"


@pytest.mark.asyncio
async def test_r4_exclusive_single_group_admin_enforcement_create_assign_audit_and_clear(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)
    admin_candidate = await _create_user(
        api_client,
        sa_headers,
        subject="oidc-sub-s5-exclusive-ga",
        username="s5_exclusive_ga",
        display_name="مدیر تک‌گروه",
    )
    user_id = str(admin_candidate["id"])

    grp_a = (await _create_group(api_client, sa_headers, name="گروه الف")).json()
    grp_b = (await _create_group(api_client, sa_headers, name="گروه ب")).json()
    group_a_id = str(grp_a["id"])
    group_b_id = str(grp_b["id"])

    # Assign user as Group Admin of Group A -> 200
    assign_a = await api_client.put(
        f"/api/v1/admin/groups/{group_a_id}/admin",
        headers=sa_headers,
        json={"user_id": user_id},
    )
    assert assign_a.status_code == 200
    assert assign_a.json()["group_admin_user_id"] == user_id

    # Idempotent re-assignment of same user to Group A -> 200
    reassign_a = await api_client.put(
        f"/api/v1/admin/groups/{group_a_id}/admin",
        headers=sa_headers,
        json={"user_id": user_id},
    )
    assert reassign_a.status_code == 200
    assert reassign_a.json()["group_admin_user_id"] == user_id

    # R4 on POST /api/v1/admin/groups -> 409 GROUP_ADMIN_ALREADY_ASSIGNED + structured fields
    create_conflict = await _create_group(
        api_client,
        sa_headers,
        name="گروه ج",
        group_admin_user_id=user_id,
    )
    assert create_conflict.status_code == 409
    c_body = create_conflict.json()
    assert c_body["code"] == "GROUP_ADMIN_ALREADY_ASSIGNED"
    assert c_body["existing_group_id"] == group_a_id
    assert c_body["existing_group_name"] == "گروه الف"
    assert c_body["request_id"]

    # Confirm Group C was NOT created
    async with runtime_db_manager.session() as session:
        group_c = (
            await session.execute(select(GroupORM).where(GroupORM.name == "گروه ج"))
        ).scalar_one_or_none()
    assert group_c is None

    # R4 on PUT /api/v1/admin/groups/{B}/admin -> 409 GROUP_ADMIN_ALREADY_ASSIGNED
    assign_conflict = await api_client.put(
        f"/api/v1/admin/groups/{group_b_id}/admin",
        headers=sa_headers,
        json={"user_id": user_id},
    )
    assert assign_conflict.status_code == 409
    a_body = assign_conflict.json()
    assert a_body["code"] == "GROUP_ADMIN_ALREADY_ASSIGNED"
    assert a_body["existing_group_id"] == group_a_id
    assert a_body["existing_group_name"] == "گروه الف"
    assert a_body["request_id"]

    # Confirm Group B admin remains null and user was NOT enrolled into Group B
    members_b = await api_client.get(
        f"/api/v1/admin/groups/{group_b_id}/members",
        headers=sa_headers,
    )
    assert members_b.status_code == 200
    assert members_b.json()["items"] == []

    # Verify DENIED audit rows recorded for both R4 violations
    async with runtime_db_manager.session() as session:
        denied_rows = (
            await session.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == AuditActionType.GROUP_ADMIN_ASSIGN.value,
                    AuditLogORM.outcome == AuditOutcome.DENIED.value,
                    AuditLogORM.reason_code == "GROUP_ADMIN_ALREADY_ASSIGNED",
                    AuditLogORM.secondary_target_id == UUID(user_id),
                )
            )
        ).scalars().all()
    assert len(denied_rows) == 2

    # Clear Group A admin (user_id: None) -> 200, restoring eligibility for Group B
    clear_a = await api_client.put(
        f"/api/v1/admin/groups/{group_a_id}/admin",
        headers=sa_headers,
        json={"user_id": None},
    )
    assert clear_a.status_code == 200
    assert clear_a.json()["group_admin_user_id"] is None

    assign_b_now = await api_client.put(
        f"/api/v1/admin/groups/{group_b_id}/admin",
        headers=sa_headers,
        json={"user_id": user_id},
    )
    assert assign_b_now.status_code == 200
    assert assign_b_now.json()["group_admin_user_id"] == user_id


@pytest.mark.asyncio
async def test_r4_postgresql_partial_unique_index_enforces_exclusivity_and_race_fallback(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)
    user = await _create_user(
        api_client,
        sa_headers,
        subject="oidc-sub-s5-db-idx",
        username="s5_db_idx",
        display_name="تست ایندکس دیتابیس",
    )
    user_id = str(user["id"])

    # Create Group A with admin=user, plus Group B and Group C with admin=NULL
    grp_a = (
        await _create_group(
            api_client,
            sa_headers,
            name="گروه ایندکس یک",
            group_admin_user_id=user_id,
        )
    ).json()
    grp_b_resp = await _create_group(api_client, sa_headers, name="گروه ایندکس دو")
    grp_c_resp = await _create_group(api_client, sa_headers, name="گروه ایندکس سه")
    assert grp_b_resp.status_code == 201
    assert grp_c_resp.status_code == 201
    group_b_id = str(grp_b_resp.json()["id"])

    # Direct PostgreSQL partial unique index rejects duplicate non-null group_admin_user_id
    async with runtime_db_manager.session() as session:
        with pytest.raises(IntegrityError) as exc_info:
            await session.execute(
                text("UPDATE groups SET group_admin_user_id = :uid WHERE id = :gid"),
                {"uid": UUID(user_id), "gid": UUID(group_b_id)},
            )
            await session.flush()
        await session.rollback()
    assert "uq_groups_group_admin_user_id" in str(exc_info.value)

    # Simulate race condition bypassing pre-check so service IntegrityError handler runs
    real_get_by_admin = GroupRepository.get_by_admin_user_id
    skipped_once = {"done": False}

    async def _skip_first_precheck(
        self: GroupRepository,
        session: AsyncSession,
        target_user_id: UUID,
    ) -> GroupORM | None:
        if not skipped_once["done"]:
            skipped_once["done"] = True
            return None
        return await real_get_by_admin(self, session, target_user_id)

    monkeypatch.setattr(GroupRepository, "get_by_admin_user_id", _skip_first_precheck)

    race_resp = await api_client.put(
        f"/api/v1/admin/groups/{group_b_id}/admin",
        headers=sa_headers,
        json={"user_id": user_id},
    )
    assert race_resp.status_code == 409
    race_body = race_resp.json()
    assert race_body["code"] == "GROUP_ADMIN_ALREADY_ASSIGNED"
    assert race_body["existing_group_id"] == str(grp_a["id"])
    assert race_body["existing_group_name"] == "گروه ایندکس یک"


@pytest.mark.asyncio
async def test_q2_group_admin_removal_guard_preserved_and_clears_cleanly(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)
    user = await _create_user(
        api_client,
        sa_headers,
        subject="oidc-sub-s5-q2-guard",
        username="s5_q2_guard",
        display_name="مدیر محافظت‌شده",
    )
    user_id = str(user["id"])

    grp = (
        await _create_group(
            api_client,
            sa_headers,
            name="گروه محافظت‌شده",
            group_admin_user_id=user_id,
        )
    ).json()
    group_id = str(grp["id"])

    # Q2 = A: Removing current Group Admin directly returns 409 GROUP_ADMIN_REMOVAL_BLOCKED
    blocked = await api_client.delete(
        f"/api/v1/admin/groups/{group_id}/members/{user_id}",
        headers=sa_headers,
    )
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "GROUP_ADMIN_REMOVAL_BLOCKED"

    # Membership remains intact
    members_before = await api_client.get(
        f"/api/v1/admin/groups/{group_id}/members",
        headers=sa_headers,
    )
    assert members_before.status_code == 200
    assert [m["user_id"] for m in members_before.json()["items"]] == [user_id]

    # Step 1: Clear Group Admin -> 200
    cleared = await api_client.put(
        f"/api/v1/admin/groups/{group_id}/admin",
        headers=sa_headers,
        json={"user_id": None},
    )
    assert cleared.status_code == 200
    assert cleared.json()["group_admin_user_id"] is None

    # Step 2: Remove member -> 204, while user account stays active in users
    removed = await api_client.delete(
        f"/api/v1/admin/groups/{group_id}/members/{user_id}",
        headers=sa_headers,
    )
    assert removed.status_code == 204

    user_check = await api_client.get(f"/api/v1/admin/users/{user_id}", headers=sa_headers)
    assert user_check.status_code == 200
    assert user_check.json()["is_active"] is True

    members_after = await api_client.get(
        f"/api/v1/admin/groups/{group_id}/members",
        headers=sa_headers,
    )
    assert members_after.status_code == 200
    assert members_after.json()["items"] == []
