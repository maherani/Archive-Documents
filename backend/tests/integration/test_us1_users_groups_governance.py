"""Integration tests for US1 user/group/role governance and zero-leakage boundaries (T031)."""

from __future__ import annotations

import datetime
from collections.abc import AsyncIterator, Callable
from uuid import UUID, uuid4

import httpx
import pytest
from app.application.audit_service import AuditService, AuditUnavailableError
from app.application.user_group_service import UserGroupService
from app.domain.authorization import AuthorizationService
from app.domain.models import (
    AccessPath,
    ActorContext,
    AuditActionType,
    ClassificationLevel,
    EffectivePermission,
    PermissionLevel,
)
from app.domain.normalization import normalize_fa
from app.infrastructure.db.orm_models import (
    AuditLogORM,
    DocumentORM,
    FolderClosureORM,
    FolderORM,
    GroupFolderPermissionORM,
    UserORM,
)
from app.infrastructure.db.session import DatabaseSessionManager
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession


@pytest.mark.asyncio
async def test_unauthenticated_expired_and_inactive_rejections_audited_across_access_paths(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Create a regular user and immediately deactivate them
    resp = await api_client.post(
        "/api/v1/admin/users",
        headers=sa_headers,
        json={
            "external_subject": "oidc-sub-inactive",
            "username": "inactive_u",
            "display_name": "کاربر غیرفعال",
        },
    )
    assert resp.status_code == 201
    inactive_id = resp.json()["id"]

    patch_resp = await api_client.patch(
        f"/api/v1/admin/users/{inactive_id}",
        headers=sa_headers,
        json={"is_active": False},
    )
    assert patch_resp.status_code == 200

    # Missing token on UI_API
    r1 = await api_client.get("/api/v1/me")
    assert r1.status_code == 401

    # Expired token on PROGRAMMATIC_API
    expired_hdrs = auth_headers(
        seeded_super_admin_subject,
        ttl_seconds=-120,
        access_path=AccessPath.PROGRAMMATIC_API.value,
    )
    r2 = await api_client.get("/api/v1/me", headers=expired_hdrs)
    assert r2.status_code == 401

    # Valid token belonging to deactivated user
    inactive_hdrs = auth_headers("oidc-sub-inactive")
    r3 = await api_client.get("/api/v1/me", headers=inactive_hdrs)
    assert r3.status_code == 401

    # Verify all three AUTH_FAILURE records exist in audit_logs with zero raw tokens
    async with runtime_db_manager.session() as sess:
        rows = (
            await sess.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == AuditActionType.AUTH_FAILURE.value
                )
            )
        ).scalars().all()

    reason_codes = {r.reason_code for r in rows}
    access_paths = {r.access_path for r in rows}
    assert {"MISSING_TOKEN", "EXPIRED_TOKEN", "INACTIVE_USER"}.issubset(reason_codes)
    assert {AccessPath.UI_API.value, AccessPath.PROGRAMMATIC_API.value}.issubset(access_paths)
    for row in rows:
        assert "eyJ" not in str(row.safe_details)
        assert "eyJ" not in row.reason_code


@pytest.mark.asyncio
async def test_group_admin_auto_membership_removal_guard_and_strict_per_group_isolation(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Create two users: ga_user and regular_user
    ga_user = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-sub-ga",
                "username": "ga_user",
                "display_name": "مدیر گروه الف",
            },
        )
    ).json()
    reg_user = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-sub-reg",
                "username": "reg_user",
                "display_name": "کاربر عادی",
            },
        )
    ).json()

    # Create Group 1 and Group 2
    g1 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه الف"},
        )
    ).json()
    g2 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه ب"},
        )
    ).json()

    # Assign ga_user as Group Admin of G1 WITHOUT prior membership -> auto-enrolled in G1!
    assign_resp = await api_client.put(
        f"/api/v1/admin/groups/{g1['id']}/admin",
        headers=sa_headers,
        json={"user_id": ga_user["id"]},
    )
    assert assign_resp.status_code == 200
    assert assign_resp.json()["group_admin_user_id"] == ga_user["id"]

    # Add ga_user as a REGULAR member of G2 (NOT Group Admin of G2)
    add_g2 = await api_client.post(
        f"/api/v1/admin/groups/{g2['id']}/members",
        headers=sa_headers,
        json={"user_id": ga_user["id"]},
    )
    assert add_g2.status_code == 201
    assert add_g2.json()["is_group_admin"] is False

    # Add reg_user to G1
    assert (
        await api_client.post(
            f"/api/v1/admin/groups/{g1['id']}/members",
            headers=sa_headers,
            json={"user_id": reg_user["id"]},
        )
    ).status_code == 201

    # Check /me for ga_user: member of BOTH G1 (is_group_admin=True) and G2 (is_group_admin=False)
    ga_headers = auth_headers("oidc-sub-ga")
    me_ga = (await api_client.get("/api/v1/me", headers=ga_headers)).json()
    group_map = {g["id"]: g["is_group_admin"] for g in me_ga["groups"]}
    assert group_map == {g1["id"]: True, g2["id"]: False}
    assert me_ga["administered_group_ids"] == [g1["id"]]

    # Group Admin CAN view own group G1 members (200)
    g1_members = await api_client.get(
        f"/api/v1/group-admin/groups/{g1['id']}/members",
        headers=ga_headers,
    )
    assert g1_members.status_code == 200
    assert g1_members.json()["pagination"]["total_items"] == 2

    # Group Admin treated strictly as regular member in G2 -> 404 zero existence leakage!
    g2_members = await api_client.get(
        f"/api/v1/group-admin/groups/{g2['id']}/members",
        headers=ga_headers,
    )
    assert g2_members.status_code == 404
    assert g2_members.json()["code"] == "NOT_FOUND"

    # Non-existent group -> identical 404 NOT_FOUND
    ghost_members = await api_client.get(
        f"/api/v1/group-admin/groups/{uuid4()}/members",
        headers=ga_headers,
    )
    assert ghost_members.status_code == 404
    assert ghost_members.json()["code"] == "NOT_FOUND"

    # Non-Super-Admin (Group Admin & Regular User) calling /admin/* -> uniform 403 FORBIDDEN!
    for hdrs in (ga_headers, auth_headers("oidc-sub-reg")):
        assert (await api_client.get("/api/v1/admin/users", headers=hdrs)).status_code == 403
        assert (
            await api_client.post("/api/v1/admin/groups", headers=hdrs, json={"name": "غیرمجاز"})
        ).status_code == 403
        assert (
            await api_client.post(
                f"/api/v1/admin/groups/{g1['id']}/members",
                headers=hdrs,
                json={"user_id": reg_user["id"]},
            )
        ).status_code == 403
        assert (
            await api_client.delete(
                f"/api/v1/admin/groups/{g1['id']}/members/{reg_user['id']}",
                headers=hdrs,
            )
        ).status_code == 403

    # REMOVAL GUARD: Super Admin CANNOT remove ga_user from G1 while still Group Admin (409)
    blocked_rm = await api_client.delete(
        f"/api/v1/admin/groups/{g1['id']}/members/{ga_user['id']}",
        headers=sa_headers,
    )
    assert blocked_rm.status_code == 409
    assert blocked_rm.json()["code"] == "GROUP_ADMIN_REMOVAL_BLOCKED"

    # Clear group_admin_user_id first -> now removal succeeds (204) and GA access is revoked (404)
    clear_ga = await api_client.put(
        f"/api/v1/admin/groups/{g1['id']}/admin",
        headers=sa_headers,
        json={"user_id": None},
    )
    assert clear_ga.status_code == 200
    assert clear_ga.json()["group_admin_user_id"] is None

    revoked_view = await api_client.get(
        f"/api/v1/group-admin/groups/{g1['id']}/members",
        headers=ga_headers,
    )
    assert revoked_view.status_code == 404

    ok_rm = await api_client.delete(
        f"/api/v1/admin/groups/{g1['id']}/members/{ga_user['id']}",
        headers=sa_headers,
    )
    assert ok_rm.status_code == 204

    # Verify AUTHZ_DENIED and GROUP_ADMIN_REMOVAL_BLOCKED were audited
    async with runtime_db_manager.session() as sess:
        denied_count = (
            await sess.execute(
                select(func.count(AuditLogORM.id)).where(
                    AuditLogORM.action_type == AuditActionType.AUTHZ_DENIED.value
                )
            )
        ).scalar_one()
        guard_count = (
            await sess.execute(
                select(func.count(AuditLogORM.id)).where(
                    AuditLogORM.reason_code == "GROUP_ADMIN_REMOVAL_BLOCKED"
                )
            )
        ).scalar_one()
    assert denied_count >= 11
    assert guard_count == 1


@pytest.mark.asyncio
async def test_dynamic_group_reassignment_updates_effective_access_and_preserves_history(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
    authz_service: AuthorizationService,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Provision user U, Group 1, Group 2
    u = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-sub-mover",
                "username": "mover",
                "display_name": "کاربر منتقل‌شده",
            },
        )
    ).json()
    u_id = UUID(u["id"])
    g1_resp = await api_client.post(
        "/api/v1/admin/groups", headers=sa_headers, json={"name": "گروه ۱"}
    )
    g1_id = UUID(g1_resp.json()["id"])
    g2_resp = await api_client.post(
        "/api/v1/admin/groups", headers=sa_headers, json={"name": "گروه ۲"}
    )
    g2_id = UUID(g2_resp.json()["id"])

    assert (
        await api_client.post(
            f"/api/v1/admin/groups/{g1_id}/members",
            headers=sa_headers,
            json={"user_id": str(u_id)},
        )
    ).status_code == 201

    # Seed two folders + group folder grants + historical document uploaded by U in F1
    f1_id, f2_id, doc_id = uuid4(), uuid4(), uuid4()
    async with runtime_db_manager.session() as sess:
        sa_user = (
            await sess.execute(
                select(UserORM).where(UserORM.external_subject == seeded_super_admin_subject)
            )
        ).scalar_one()
        sess.add_all(
            [
                FolderORM(
                    id=f1_id,
                    parent_id=None,
                    name="بایگانی ۱",
                    name_normalized=normalize_fa("بایگانی ۱"),
                    created_by=sa_user.id,
                ),
                FolderORM(
                    id=f2_id,
                    parent_id=None,
                    name="بایگانی ۲",
                    name_normalized=normalize_fa("بایگانی ۲"),
                    created_by=sa_user.id,
                ),
            ]
        )
        await sess.flush()
        sess.add_all(
            [
                FolderClosureORM(ancestor_id=f1_id, descendant_id=f1_id, depth=0),
                FolderClosureORM(ancestor_id=f2_id, descendant_id=f2_id, depth=0),
                GroupFolderPermissionORM(
                    id=uuid4(),
                    group_id=g1_id,
                    folder_id=f1_id,
                    permission_level=PermissionLevel.WRITE.value,
                    granted_by=sa_user.id,
                ),
                GroupFolderPermissionORM(
                    id=uuid4(),
                    group_id=g2_id,
                    folder_id=f2_id,
                    permission_level=PermissionLevel.READ.value,
                    granted_by=sa_user.id,
                ),
                DocumentORM(
                    id=doc_id,
                    folder_id=f1_id,
                    document_number="HIST-001",
                    document_number_normalized="hist-001",
                    document_date=datetime.date(2026, 12, 1),
                    document_source="واحد ۱",
                    document_source_normalized=normalize_fa("واحد ۱"),
                    classification_level=ClassificationLevel.INTERNAL.value,
                    current_version_number=1,
                    uploaded_by=u_id,
                ),
            ]
        )
        await sess.commit()

    # Before move: U has WRITE on F1 and NONE on F2
    u_actor_before = ActorContext(
        user_id=u_id,
        external_subject="oidc-sub-mover",
        username="mover",
        display_name="کاربر منتقل‌شده",
        is_super_admin=False,
        is_active=True,
        group_ids=frozenset({g1_id}),
        administered_group_ids=frozenset(),
        access_path=AccessPath.UI_API,
    )
    async with runtime_db_manager.session() as sess:
        assert (
            await authz_service.resolve_effective_folder_permission(sess, u_actor_before, f1_id)
            == EffectivePermission.WRITE
        )
        assert (
            await authz_service.resolve_effective_folder_permission(sess, u_actor_before, f2_id)
            == EffectivePermission.NONE
        )

    # Super Admin moves U from G1 to G2 (no token re-issue needed!)
    u_headers = auth_headers("oidc-sub-mover")
    assert (
        await api_client.delete(
            f"/api/v1/admin/groups/{g1_id}/members/{u_id}",
            headers=sa_headers,
        )
    ).status_code == 204
    assert (
        await api_client.post(
            f"/api/v1/admin/groups/{g2_id}/members",
            headers=sa_headers,
            json={"user_id": str(u_id)},
        )
    ).status_code == 201

    # Immediately after move: /me reflects ONLY G2, effective access switches to NONE(F1)/READ(F2)
    me_after = (await api_client.get("/api/v1/me", headers=u_headers)).json()
    assert [g["id"] for g in me_after["groups"]] == [str(g2_id)]

    async with runtime_db_manager.session() as sess:
        assert (
            await authz_service.resolve_effective_folder_permission(sess, u_actor_before, f1_id)
            == EffectivePermission.NONE
        )
        assert (
            await authz_service.resolve_effective_folder_permission(sess, u_actor_before, f2_id)
            == EffectivePermission.READ
        )
        # Historical document ownership and prior audit logs remain completely intact!
        doc = (await sess.execute(select(DocumentORM).where(DocumentORM.id == doc_id))).scalar_one()
        assert doc.uploaded_by == u_id
        audit_cnt = (
            await sess.execute(
                select(func.count(AuditLogORM.id)).where(
                    AuditLogORM.secondary_target_id == u_id,
                    AuditLogORM.action_type.in_(
                        [
                            AuditActionType.GROUP_MEMBER_ADD.value,
                            AuditActionType.GROUP_MEMBER_REMOVE.value,
                        ]
                    ),
                )
            )
        ).scalar_one()
        assert audit_cnt == 3


@pytest.mark.asyncio
async def test_user_group_service_fails_closed_when_audit_persistence_fails(
    clean_db: None,
    runtime_db_manager: DatabaseSessionManager,
    authz_service: AuthorizationService,
) -> None:
    class _BrokenSessionFactory:
        def __call__(self) -> AsyncIterator[AsyncSession]:
            raise RuntimeError("Audit DB unavailable")

    class _FailingAuditService(AuditService):
        async def record_in_transaction(self, *args: object, **kwargs: object) -> AuditLogORM:
            raise AuditUnavailableError("Simulated fail-closed audit write failure")

    broken_audit = _FailingAuditService(_BrokenSessionFactory())  # type: ignore[arg-type]
    svc = UserGroupService(audit_service=broken_audit, authz_service=authz_service)

    sa_actor = ActorContext(
        user_id=uuid4(),
        external_subject="sub-sa-failclosed",
        username="sa_fc",
        display_name="SA",
        is_super_admin=True,
        is_active=True,
        group_ids=frozenset(),
        administered_group_ids=frozenset(),
        access_path=AccessPath.UI_API,
    )

    async with runtime_db_manager.session() as sess:
        with pytest.raises(AuditUnavailableError):
            await svc.create_user(
                sess,
                sa_actor,
                external_subject="oidc-sub-should-rollback",
                username="should_rollback",
                display_name="باید بازگردد",
            )
        await sess.rollback()

    # Confirm zero partial user rows persisted when audit failed!
    async with runtime_db_manager.session() as sess:
        count = (
            await sess.execute(
                select(func.count(UserORM.id)).where(
                    UserORM.external_subject == "oidc-sub-should-rollback"
                )
            )
        ).scalar_one()
    assert count == 0
