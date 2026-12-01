"""Integration tests for US2 folder hierarchy, approval workflow, and inheritance (T039).

Regression-Safety Guard (F2): Asserts ONLY structural type `isinstance(system_tags, list)`—
never `== []` and never specific tag contents—leaving exact ancestor tag assertions to Phase 6.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable
from uuid import UUID, uuid4

import httpx
import pytest
from app.application.audit_service import AuditService, AuditUnavailableError
from app.application.folder_service import FolderService
from app.domain.authorization import AuthorizationService
from app.domain.models import AccessPath, ActorContext, AuditActionType
from app.infrastructure.db.orm_models import AuditLogORM, FolderORM
from app.infrastructure.db.session import DatabaseSessionManager
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession


@pytest.mark.asyncio
async def test_persian_arabic_duplicate_sibling_prevention_and_cycle_safe_subtree_move(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # 1. Root-level Persian/Arabic duplicate prevention (NULLS NOT DISTINCT)
    r1 = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "گزارش مالي"},
        )
    ).json()
    assert isinstance(r1["system_tags"], list)

    dup_root = await api_client.post(
        "/api/v1/admin/folders",
        headers=sa_headers,
        json={"name": "  گزارش   مالی  "},
    )
    assert dup_root.status_code == 409
    assert dup_root.json()["code"] == "DUPLICATE_FOLDER_NAME"

    r2 = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "آرشیو فنی"},
        )
    ).json()

    # 2. Nested duplicate prevention vs identical name allowed under a DIFFERENT parent
    c1 = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "كـتابچه", "parent_id": r1["id"]},
        )
    ).json()
    dup_child = await api_client.post(
        "/api/v1/admin/folders",
        headers=sa_headers,
        json={"name": "کـتابچه", "parent_id": r1["id"]},
    )
    assert dup_child.status_code == 409

    same_name_other_parent = await api_client.post(
        "/api/v1/admin/folders",
        headers=sa_headers,
        json={"name": "کـتابچه", "parent_id": r2["id"]},
    )
    assert same_name_other_parent.status_code == 201

    # 3. Build depth-4 subtree: r1 -> l2 -> l3 -> l4 and test cycle prevention
    l2 = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "سطح ۲", "parent_id": r1["id"]},
        )
    ).json()
    l3 = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "سطح ۳", "parent_id": l2["id"]},
        )
    ).json()
    l4 = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "سطح ۴", "parent_id": l3["id"]},
        )
    ).json()

    # Self-cycle rejected
    self_cycle = await api_client.patch(
        f"/api/v1/admin/folders/{l2['id']}",
        headers=sa_headers,
        json={"parent_id": l2["id"]},
    )
    assert self_cycle.status_code == 409
    assert self_cycle.json()["code"] == "FOLDER_CYCLE_CONFLICT"

    # Descendant cycle (moving l2 under its own grandchild l4) rejected
    desc_cycle = await api_client.patch(
        f"/api/v1/admin/folders/{l2['id']}",
        headers=sa_headers,
        json={"parent_id": l4["id"]},
    )
    assert desc_cycle.status_code == 409
    assert desc_cycle.json()["code"] == "FOLDER_CYCLE_CONFLICT"

    # Valid subtree move: move l2 (with l3 -> l4) under r2, verify inherited permissions shift
    u = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-sub-move-test",
                "username": "move_viewer",
                "display_name": "مشاهده‌گر",
            },
        )
    ).json()
    g = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه فنی"},
        )
    ).json()
    await api_client.post(
        f"/api/v1/admin/groups/{g['id']}/members",
        headers=sa_headers,
        json={"user_id": u["id"]},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{r2['id']}/permissions/{g['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )

    viewer_hdrs = auth_headers("oidc-sub-move-test")
    # Before move: viewer has ZERO visibility on l4 (under r1)
    l4_before = await api_client.get(f"/api/v1/folders/{l4['id']}", headers=viewer_hdrs)
    assert l4_before.status_code == 404

    # Move l2 under r2
    moved = await api_client.patch(
        f"/api/v1/admin/folders/{l2['id']}",
        headers=sa_headers,
        json={"parent_id": r2["id"]},
    )
    assert moved.status_code == 200
    assert moved.json()["parent_id"] == r2["id"]
    assert isinstance(moved.json()["system_tags"], list)

    # Immediately after move: closure updated so viewer now inherits WRITE on l4!
    l4_after = await api_client.get(f"/api/v1/folders/{l4['id']}", headers=viewer_hdrs)
    assert l4_after.status_code == 200
    assert l4_after.json()["effective_permission"] == "WRITE"
    assert isinstance(l4_after.json()["system_tags"], list)
    assert c1["id"] != l4["id"]


@pytest.mark.asyncio
async def test_group_admin_folder_request_scoping_approval_adjustment_and_pending_collision(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
    runtime_db_manager: DatabaseSessionManager,
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    ga_user = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-sub-ga-req",
                "username": "ga_req",
                "display_name": "مدیر گروه درخواست",
            },
        )
    ).json()
    assert (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-sub-reg-req",
                "username": "reg_req",
                "display_name": "کاربر عادی",
            },
        )
    ).status_code == 201

    g1 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه اداری", "group_admin_user_id": ga_user["id"]},
        )
    ).json()
    g2 = (
        await api_client.post(
            "/api/v1/admin/groups",
            headers=sa_headers,
            json={"name": "گروه حقوقی"},
        )
    ).json()
    # ga_user is also a regular member (NOT Group Admin) of g2
    await api_client.post(
        f"/api/v1/admin/groups/{g2['id']}/members",
        headers=sa_headers,
        json={"user_id": ga_user["id"]},
    )

    f_g1 = (
        await api_client.post(
            "/api/v1/admin/folders", headers=sa_headers, json={"name": "پوشه اداری"}
        )
    ).json()
    f_outside = (
        await api_client.post(
            "/api/v1/admin/folders", headers=sa_headers, json={"name": "پوشه حقوقی"}
        )
    ).json()

    # Grant g1 READ on f_g1; grant g2 WRITE on f_outside (so g1 has NO access to f_outside!)
    await api_client.put(
        f"/api/v1/admin/folders/{f_g1['id']}/permissions/{g1['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{f_outside['id']}/permissions/{g2['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )

    ga_headers = auth_headers("oidc-sub-ga-req")
    reg_headers = auth_headers("oidc-sub-reg-req")

    # 1. Regular user cannot submit or list folder requests -> 403 FORBIDDEN
    assert (
        await api_client.post(
            "/api/v1/folder-requests",
            headers=reg_headers,
            json={
                "group_id": g1["id"],
                "parent_folder_id": f_g1["id"],
                "proposed_name": "تلاش کاربر عادی",
            },
        )
    ).status_code == 403
    assert (await api_client.get("/api/v1/folder-requests", headers=reg_headers)).status_code == 403

    # 2. Group Admin CANNOT target root (parent_folder_id=null -> 422)
    assert (
        await api_client.post(
            "/api/v1/folder-requests",
            headers=ga_headers,
            json={
                "group_id": g1["id"],
                "parent_folder_id": None,
                "proposed_name": "ریشه غیرمجاز",
            },
        )
    ).status_code == 422

    # 3. Group Admin CANNOT submit for another group (g2) or outside parent (f_outside) -> 404!
    assert (
        await api_client.post(
            "/api/v1/folder-requests",
            headers=ga_headers,
            json={
                "group_id": g2["id"],
                "parent_folder_id": f_outside["id"],
                "proposed_name": "زیرپوشه حقوقی",
            },
        )
    ).status_code == 404
    assert (
        await api_client.post(
            "/api/v1/folder-requests",
            headers=ga_headers,
            json={
                "group_id": g1["id"],
                "parent_folder_id": f_outside["id"],
                "proposed_name": "زیرپوشه خارج از دامنه",
            },
        )
    ).status_code == 404

    # 4. Submit TWO colliding PENDING requests under authorized parent f_g1
    req_a = (
        await api_client.post(
            "/api/v1/folder-requests",
            headers=ga_headers,
            json={
                "group_id": g1["id"],
                "parent_folder_id": f_g1["id"],
                "proposed_name": "بخش مالي",
            },
        )
    ).json()
    req_b = (
        await api_client.post(
            "/api/v1/folder-requests",
            headers=ga_headers,
            json={
                "group_id": g1["id"],
                "parent_folder_id": f_g1["id"],
                "proposed_name": "بخش مالی",
            },
        )
    ).json()

    # Group Admin cannot self-approve -> 403 FORBIDDEN
    assert (
        await api_client.post(
            f"/api/v1/admin/folder-requests/{req_a['id']}/approve",
            headers=ga_headers,
            json={},
        )
    ).status_code == 403

    # 5. Super Admin approves FIRST request (preserving proposed_name + adjusted approved_name)
    approve_a = await api_client.post(
        f"/api/v1/admin/folder-requests/{req_a['id']}/approve",
        headers=sa_headers,
        json={"approved_name": "بخش مالی", "decision_reason": "اصلاح نگارش فارسی"},
    )
    assert approve_a.status_code == 200
    assert approve_a.json()["proposed_name"] == "بخش مالي"
    assert approve_a.json()["approved_name"] == "بخش مالی"

    # 6. Approving SECOND colliding request fails cleanly with 409 DUPLICATE_FOLDER_NAME!
    approve_b = await api_client.post(
        f"/api/v1/admin/folder-requests/{req_b['id']}/approve",
        headers=sa_headers,
        json={},
    )
    assert approve_b.status_code == 409
    assert approve_b.json()["code"] == "DUPLICATE_FOLDER_NAME"

    # Re-approving already APPROVED req_a fails cleanly with 409 INVALID_REQUEST_STATE!
    re_approve_a = await api_client.post(
        f"/api/v1/admin/folder-requests/{req_a['id']}/approve",
        headers=sa_headers,
        json={},
    )
    assert re_approve_a.status_code == 409
    assert re_approve_a.json()["code"] == "INVALID_REQUEST_STATE"

    # Rejecting req_b succeeds with reason and creates no folder
    reject_b = await api_client.post(
        f"/api/v1/admin/folder-requests/{req_b['id']}/reject",
        headers=sa_headers,
        json={"decision_reason": "تکراری با درخواست قبلی"},
    )
    assert reject_b.status_code == 200
    assert reject_b.json()["status"] == "REJECTED"
    assert reject_b.json()["created_folder_id"] is None

    # Verify Audit Log preserved BOTH proposed_name and approved_name
    async with runtime_db_manager.session() as sess:
        approve_audit = (
            await sess.execute(
                select(AuditLogORM).where(
                    AuditLogORM.action_type == AuditActionType.FOLDER_REQUEST_APPROVE.value,
                    AuditLogORM.target_id == UUID(req_a["id"]),
                )
            )
        ).scalar_one()
    assert approve_audit.safe_details["proposed_name"] == "بخش مالي"
    assert approve_audit.safe_details["approved_name"] == "بخش مالی"


@pytest.mark.asyncio
async def test_downward_inheritance_depth_5_multi_group_union_structural_lock_and_zero_leakage(
    api_client: httpx.AsyncClient,
    seeded_super_admin_subject: str,
    auth_headers: Callable[..., dict[str, str]],
) -> None:
    sa_headers = auth_headers(seeded_super_admin_subject)

    # Create 5-level hierarchy: d1 -> d2 -> d3 -> d4 -> d5, plus hidden root h1
    d_ids: list[str] = []
    parent_id: str | None = None
    for lvl in range(1, 6):
        f = (
            await api_client.post(
                "/api/v1/admin/folders",
                headers=sa_headers,
                json={"name": f"عمق-{lvl}", "parent_id": parent_id},
            )
        ).json()
        d_ids.append(f["id"])
        parent_id = f["id"]

    hidden = (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=sa_headers,
            json={"name": "پوشه پنهان"},
        )
    ).json()

    # Create user + two groups G1 (READ on d1) and G2 (WRITE on d2)
    u = (
        await api_client.post(
            "/api/v1/admin/users",
            headers=sa_headers,
            json={
                "external_subject": "oidc-sub-multi-inh",
                "username": "multi_inh",
                "display_name": "کاربر چندگروهی",
            },
        )
    ).json()
    g1 = (
        await api_client.post(
            "/api/v1/admin/groups", headers=sa_headers, json={"name": "گروه خواندن"}
        )
    ).json()
    g2 = (
        await api_client.post(
            "/api/v1/admin/groups", headers=sa_headers, json={"name": "گروه نوشتن"}
        )
    ).json()

    await api_client.post(
        f"/api/v1/admin/groups/{g1['id']}/members", headers=sa_headers, json={"user_id": u["id"]}
    )
    await api_client.post(
        f"/api/v1/admin/groups/{g2['id']}/members", headers=sa_headers, json={"user_id": u["id"]}
    )
    await api_client.put(
        f"/api/v1/admin/folders/{d_ids[0]}/permissions/{g1['id']}",
        headers=sa_headers,
        json={"permission_level": "READ"},
    )
    await api_client.put(
        f"/api/v1/admin/folders/{d_ids[1]}/permissions/{g2['id']}",
        headers=sa_headers,
        json={"permission_level": "WRITE"},
    )

    u_headers = auth_headers("oidc-sub-multi-inh")

    # 1. Verify downward inheritance & multi-group union (WRITE supersedes READ at depth 2..5)
    f_d1 = (await api_client.get(f"/api/v1/folders/{d_ids[0]}", headers=u_headers)).json()
    f_d5 = (await api_client.get(f"/api/v1/folders/{d_ids[4]}", headers=u_headers)).json()
    assert f_d1["effective_permission"] == "READ"
    assert f_d5["effective_permission"] == "WRITE"
    assert isinstance(f_d1["system_tags"], list)
    assert isinstance(f_d5["system_tags"], list)

    # 2. Zero existence leakage on hidden folder (total_items excludes hidden; direct -> 404)
    top_list = (await api_client.get("/api/v1/folders", headers=u_headers)).json()
    assert top_list["pagination"]["total_items"] == 1
    assert [item["id"] for item in top_list["items"]] == [d_ids[0]]
    hid_resp = await api_client.get(f"/api/v1/folders/{hidden['id']}", headers=u_headers)
    assert hid_resp.status_code == 404
    ghost_resp = await api_client.get(f"/api/v1/folders/{uuid4()}", headers=u_headers)
    assert ghost_resp.status_code == 404

    # 3. Structural lock: non-Super-Admin cannot create, rename, move, or set permissions -> 403
    assert (
        await api_client.post(
            "/api/v1/admin/folders",
            headers=u_headers,
            json={"name": "غیرمجاز", "parent_id": d_ids[4]},
        )
    ).status_code == 403
    assert (
        await api_client.patch(
            f"/api/v1/admin/folders/{d_ids[4]}",
            headers=u_headers,
            json={"name": "تغییر نام غیرمجاز"},
        )
    ).status_code == 403
    assert (
        await api_client.put(
            f"/api/v1/admin/folders/{d_ids[4]}/permissions/{g1['id']}",
            headers=u_headers,
            json={"permission_level": "WRITE"},
        )
    ).status_code == 403

    # 4. Dynamic reassignment: removing user from G2 immediately drops d5 from WRITE to READ
    assert (
        await api_client.delete(
            f"/api/v1/admin/groups/{g2['id']}/members/{u['id']}", headers=sa_headers
        )
    ).status_code == 204
    f_d5_after_g2 = (await api_client.get(f"/api/v1/folders/{d_ids[4]}", headers=u_headers)).json()
    assert f_d5_after_g2["effective_permission"] == "READ"

    # Removing from G1 immediately revokes all visibility (404 + empty list)
    assert (
        await api_client.delete(
            f"/api/v1/admin/groups/{g1['id']}/members/{u['id']}", headers=sa_headers
        )
    ).status_code == 204
    revoked_resp = await api_client.get(f"/api/v1/folders/{d_ids[4]}", headers=u_headers)
    assert revoked_resp.status_code == 404
    assert (
        await api_client.get("/api/v1/folders", headers=u_headers)
    ).json()["pagination"]["total_items"] == 0


@pytest.mark.asyncio
async def test_folder_service_fails_closed_when_audit_persistence_fails(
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
    svc = FolderService(audit_service=broken_audit, authz_service=authz_service)

    sa_id = uuid4()
    sa_actor = ActorContext(
        user_id=sa_id,
        external_subject="sub-sa-folder-fc",
        username="sa_folder_fc",
        display_name="SA",
        is_super_admin=True,
        is_active=True,
        group_ids=frozenset(),
        administered_group_ids=frozenset(),
        access_path=AccessPath.UI_API,
    )

    async with runtime_db_manager.session() as sess:
        from app.infrastructure.db.orm_models import UserORM

        sess.add(
            UserORM(
                id=sa_id,
                external_subject="sub-sa-folder-fc",
                username="sa_folder_fc",
                display_name="SA",
                display_name_normalized="sa",
                is_super_admin=True,
                is_active=True,
            )
        )
        await sess.commit()

    async with runtime_db_manager.session() as sess:
        with pytest.raises(AuditUnavailableError):
            await svc.create_folder_direct(sess, sa_actor, name="پوشه برگشت‌پذیر", parent_id=None)
        await sess.rollback()

    async with runtime_db_manager.session() as sess:
        folder_count = (await sess.execute(select(func.count(FolderORM.id)))).scalar_one()
    assert folder_count == 0
