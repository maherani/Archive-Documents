"""Live PostgreSQL 16 integration security suite for Slice 8 (T028)."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from app.application.audit_service import AuditService, AuditUnavailableError
from app.application.bootstrap_service import BootstrapService
from app.config import Settings
from app.domain.normalization import normalize_fa
from app.infrastructure.auth import password_hasher
from app.infrastructure.db.orm_models import AuditLogORM, AuthSessionORM, UserORM
from app.infrastructure.db.session import DatabaseSessionManager
from app.main import create_app
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession


async def _create_user(
    session: AsyncSession,
    *,
    username: str,
    password: str | None = None,
    is_super_admin: bool = False,
    is_active: bool = True,
    must_change_password: bool = False,
) -> UserORM:
    pw_hash = await password_hasher.hash_password(password) if password is not None else None
    user = UserORM(
        id=uuid4(),
        external_subject=f"sub-{username}-{uuid4().hex[:8]}",
        username=username,
        display_name=f"User {username}",
        display_name_normalized=normalize_fa(f"User {username}"),
        email=f"{username}@example.internal",
        is_super_admin=is_super_admin,
        is_active=is_active,
        password_hash=pw_hash,
        must_change_password=must_change_password,
        password_updated_at=datetime.now(tz=UTC) if pw_hash is not None else None,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


@pytest.mark.asyncio
async def test_direct_login_remember_me_status_me_and_logout_revocation(
    api_client: httpx.AsyncClient,
    runtime_session: AsyncSession,
) -> None:
    user = await _create_user(
        runtime_session,
        username="alice",
        password="V@ult-Alice-2026!",
    )

    # Remember-me false vs true
    resp_short = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "  Alice  ", "password": "V@ult-Alice-2026!", "remember_me": False},
    )
    assert resp_short.status_code == 200
    body_short = resp_short.json()
    assert body_short["access_token"].startswith("avs_")
    assert body_short["token_type"] == "bearer"
    assert body_short["must_change_password"] is False
    assert set(body_short["me"].keys()) == {"user", "groups", "administered_group_ids"}
    assert len(body_short["me"]["user"]) == 8

    resp_long = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "alice", "password": "V@ult-Alice-2026!", "remember_me": True},
    )
    assert resp_long.status_code == 200
    body_long = resp_long.json()
    assert datetime.fromisoformat(body_long["expires_at"]) > datetime.fromisoformat(
        body_short["expires_at"]
    )

    token = body_short["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Status hydration & locked /me
    status_resp = await api_client.get("/api/v1/auth/status", headers=headers)
    assert status_resp.status_code == 200
    status_json = status_resp.json()
    assert status_json["auth_method"] == "local_session"
    assert status_json["must_change_password"] is False
    assert status_json["me"]["user"]["id"] == str(user.id)

    me_resp = await api_client.get("/api/v1/me", headers=headers)
    assert me_resp.status_code == 200
    assert set(me_resp.json().keys()) == {"user", "groups", "administered_group_ids"}

    # Logout immediately revokes token
    logout_resp = await api_client.post("/api/v1/auth/logout", headers=headers)
    assert logout_resp.status_code == 204

    reused_resp = await api_client.get("/api/v1/me", headers=headers)
    assert reused_resp.status_code == 401

    # Verify audit records exist and contain zero raw token or hash
    logs = (
        await runtime_session.execute(select(AuditLogORM).order_by(AuditLogORM.occurred_at.asc()))
    ).scalars().all()
    action_types = [row.action_type for row in logs]
    assert "AUTH_LOGIN_SUCCESS" in action_types
    assert "AUTH_LOGOUT" in action_types
    for row in logs:
        serialized = str(row.safe_details)
        assert "V@ult-Alice-2026!" not in serialized
        assert token not in serialized
        assert "scrypt$" not in serialized


@pytest.mark.asyncio
async def test_anti_enumeration_uniform_401_and_dummy_kdf(
    api_client: httpx.AsyncClient,
    runtime_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    dummy_calls = 0
    orig_dummy = password_hasher.verify_dummy_password

    async def _tracked_dummy(raw_password: str) -> bool:
        nonlocal dummy_calls
        dummy_calls += 1
        return await orig_dummy(raw_password)

    monkeypatch.setattr("app.application.auth_service.verify_dummy_password", _tracked_dummy)

    await _create_user(runtime_session, username="active_pw", password="V@ult-User-2026!")
    await _create_user(
        runtime_session,
        username="inactive_pw",
        password="V@ult-User-2026!",
        is_active=False,
    )
    await _create_user(runtime_session, username="nopass_user", password=None)
    locked_user = await _create_user(
        runtime_session, username="locked_user", password="V@ult-User-2026!"
    )
    locked_user.locked_until = datetime.now(tz=UTC) + timedelta(minutes=10)
    await runtime_session.commit()

    cases = [
        ("unknown_user_xyz", "V@ult-User-2026!"),
        ("active_pw", "Wrong-Password-2026!"),
        ("inactive_pw", "V@ult-User-2026!"),
        ("nopass_user", "V@ult-User-2026!"),
        ("locked_user", "V@ult-User-2026!"),
    ]
    envelopes = []
    for uname, pw in cases:
        res = await api_client.post("/api/v1/auth/login", json={"username": uname, "password": pw})
        assert res.status_code == 401
        data = res.json()
        envelopes.append((data["code"], data["message"]))

    # Identical code and generic message across all 5 failure modes
    assert len(set(envelopes)) == 1
    assert dummy_calls == 4  # unknown, inactive, nopass, locked all ran dummy scrypt

    logs = (
        await runtime_session.execute(
            select(AuditLogORM).where(AuditLogORM.action_type == "AUTH_FAILURE")
        )
    ).scalars().all()
    reasons = {row.reason_code for row in logs}
    assert {
        "UNKNOWN_USER",
        "INVALID_CREDENTIALS",
        "INACTIVE_USER",
        "PASSWORD_NOT_SET",
        "ACCOUNT_LOCKED",
    }.issubset(reasons)


@pytest.mark.asyncio
async def test_brute_force_lockout_auto_recovery_and_concurrent_serialization(
    api_client: httpx.AsyncClient,
    runtime_session: AsyncSession,
) -> None:
    user = await _create_user(
        runtime_session,
        username="bob",
        password="V@ult-Bob-2026!",
    )

    for _ in range(5):
        res = await api_client.post(
            "/api/v1/auth/login",
            json={"username": "bob", "password": "Wrong-Password-2026!"},
            headers={"X-Real-IP": "10.1.0.1"},
        )
        assert res.status_code == 401

    await runtime_session.refresh(user)
    assert user.failed_login_attempts == 5
    assert user.locked_until is not None

    # Correct password is still rejected with uniform 401 while locked
    during_lock = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "bob", "password": "V@ult-Bob-2026!"},
        headers={"X-Real-IP": "10.1.0.2"},
    )
    assert during_lock.status_code == 401

    # Simulate lockout expiration -> login succeeds and resets counters
    user.locked_until = datetime.now(tz=UTC) - timedelta(seconds=1)
    await runtime_session.commit()

    after_lock = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "bob", "password": "V@ult-Bob-2026!"},
        headers={"X-Real-IP": "10.1.0.3"},
    )
    assert after_lock.status_code == 200
    await runtime_session.refresh(user)
    assert user.failed_login_attempts == 0
    assert user.locked_until is None

    # Concurrent failure burst serialization under FOR UPDATE
    race_user = await _create_user(
        runtime_session,
        username="racer",
        password="V@ult-Racer-2026!",
    )
    results = await asyncio.gather(
        *[
            api_client.post(
                "/api/v1/auth/login",
                json={"username": "racer", "password": "Wrong-Password-2026!"},
                headers={"X-Real-IP": f"10.2.0.{idx}"},
            )
            for idx in range(5)
        ]
    )
    assert all(r.status_code == 401 for r in results)
    await runtime_session.refresh(race_user)
    assert race_user.failed_login_attempts == 5
    assert race_user.locked_until is not None


@pytest.mark.asyncio
async def test_pre_kdf_rate_limit_and_oversized_password_rejection(
    api_client: httpx.AsyncClient,
    runtime_session: AsyncSession,
) -> None:
    await _create_user(runtime_session, username="ratelimit_u", password="V@ult-Rate-2026!")

    # Oversized password (> 128 chars) rejected pre-KDF with 422 and zero echo
    oversized = "X" * 129
    over_res = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "ratelimit_u", "password": oversized},
    )
    assert over_res.status_code == 422
    assert oversized not in over_res.text

    # Default username max is 10 per window; 11th returns 429 + Retry-After
    for idx in range(10):
        r = await api_client.post(
            "/api/v1/auth/login",
            json={"username": "ratelimit_u", "password": "Wrong-Password-2026!"},
            headers={"X-Real-IP": f"10.9.0.{idx}"},
        )
        assert r.status_code == 401

    limited = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "ratelimit_u", "password": "V@ult-Rate-2026!"},
        headers={"X-Real-IP": "10.9.0.99"},
    )
    assert limited.status_code == 429
    assert limited.json()["code"] == "TOO_MANY_REQUESTS"
    assert int(limited.headers["Retry-After"]) >= 1


@pytest.mark.asyncio
async def test_super_admin_password_guard_before_parse_and_session_revocation(
    api_client: httpx.AsyncClient,
    runtime_session: AsyncSession,
    auth_headers: Callable[..., dict[str, str]],
) -> None:
    super_admin = await _create_user(
        runtime_session,
        username="sa_admin",
        password="V@ult-Super-2026!",
        is_super_admin=True,
    )
    regular = await _create_user(
        runtime_session,
        username="regular_u",
        password="V@ult-Regular-2026!",
    )

    # Unauthenticated -> 401
    unauth = await api_client.post(
        f"/api/v1/admin/users/{regular.id}/password",
        content="{bad-json",
    )
    assert unauth.status_code == 401

    # Non-Super-Admin with invalid UUID and malformed JSON -> 403 guard-before-parse
    forbidden = await api_client.post(
        "/api/v1/admin/users/not-a-uuid/password",
        headers=auth_headers(regular.external_subject),
        content="{bad-json",
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["code"] == "FORBIDDEN"
    denied_logs = (
        await runtime_session.execute(
            select(AuditLogORM).where(AuditLogORM.action_type == "AUTHZ_DENIED")
        )
    ).scalars().all()
    assert len(denied_logs) >= 1

    # Regular user logs in and holds active session + gets locked
    login_res = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "regular_u", "password": "V@ult-Regular-2026!"},
    )
    assert login_res.status_code == 200
    old_token = login_res.json()["access_token"]
    regular.failed_login_attempts = 3
    regular.locked_until = datetime.now(tz=UTC) + timedelta(minutes=10)
    await runtime_session.commit()

    # Super Admin unknown target -> 404
    not_found = await api_client.post(
        f"/api/v1/admin/users/{uuid4()}/password",
        headers=auth_headers(super_admin.external_subject),
        json={"password": "V@ult-Reset-2026!", "must_change_password": True},
    )
    assert not_found.status_code == 404

    # Super Admin weak password -> 422 without echoing secret
    weak_pw = "weak-pw"
    weak_res = await api_client.post(
        f"/api/v1/admin/users/{regular.id}/password",
        headers=auth_headers(super_admin.external_subject),
        json={"password": weak_pw, "must_change_password": True},
    )
    assert weak_res.status_code == 422
    assert weak_pw not in weak_res.text

    # Super Admin valid reset clears lockout, revokes old session, sets must_change_password=True
    reset_res = await api_client.post(
        f"/api/v1/admin/users/{regular.id}/password",
        headers=auth_headers(super_admin.external_subject),
        json={"password": "V@ult-Reset-2026!", "must_change_password": True},
    )
    assert reset_res.status_code == 200
    reset_json = reset_res.json()
    assert reset_json["must_change_password"] is True
    assert reset_json["sessions_revoked_count"] == 1
    assert reset_json["lockout_cleared"] is True

    # Prior session immediately fails with 401
    old_session_check = await api_client.get(
        "/api/v1/me",
        headers={"Authorization": f"Bearer {old_token}"},
    )
    assert old_session_check.status_code == 401


@pytest.mark.asyncio
async def test_mandatory_rotation_and_self_change_revoke_all_prior_sessions(
    api_client: httpx.AsyncClient,
    runtime_session: AsyncSession,
) -> None:
    await _create_user(
        runtime_session,
        username="rotator",
        password="V@ult-Temp-2026!",
        must_change_password=True,
    )

    # Create two concurrent sessions (Session A & Session B)
    res_a = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "rotator", "password": "V@ult-Temp-2026!"},
    )
    res_b = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "rotator", "password": "V@ult-Temp-2026!"},
    )
    assert res_a.status_code == 200
    assert res_b.status_code == 200
    assert res_a.json()["must_change_password"] is True
    token_a = res_a.json()["access_token"]
    token_b = res_b.json()["access_token"]

    # Operational endpoints blocked with 403 PASSWORD_CHANGE_REQUIRED
    docs_blocked = await api_client.get(
        "/api/v1/documents",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert docs_blocked.status_code == 403
    assert docs_blocked.json()["code"] == "PASSWORD_CHANGE_REQUIRED"

    # /me and /auth/status remain permitted
    assert (
        await api_client.get("/api/v1/me", headers={"Authorization": f"Bearer {token_a}"})
    ).status_code == 200
    status_res = await api_client.get(
        "/api/v1/auth/status", headers={"Authorization": f"Bearer {token_a}"}
    )
    assert status_res.status_code == 200
    assert status_res.json()["must_change_password"] is True

    # Wrong current password -> 422 INVALID_CURRENT_PASSWORD
    wrong_cur = await api_client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"current_password": "Wrong-Current-2026!", "new_password": "V@ult-NewPass-2026!"},
    )
    assert wrong_cur.status_code == 422
    assert wrong_cur.json()["code"] == "INVALID_CURRENT_PASSWORD"

    # Identical new password -> 422 PASSWORD_POLICY_VIOLATION
    same_pw = await api_client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"current_password": "V@ult-Temp-2026!", "new_password": "V@ult-Temp-2026!"},
    )
    assert same_pw.status_code == 422
    assert same_pw.json()["code"] == "PASSWORD_POLICY_VIOLATION"

    # Valid rotation -> revokes both Session A and Session B, returns fresh working token
    changed = await api_client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"current_password": "V@ult-Temp-2026!", "new_password": "V@ult-Final-2026!"},
    )
    assert changed.status_code == 200
    changed_json = changed.json()
    assert changed_json["must_change_password"] is False
    assert changed_json["sessions_revoked_count"] == 2
    fresh_token = changed_json["access_token"]
    assert fresh_token != token_a

    # Both prior tokens immediately fail with 401
    assert (
        await api_client.get("/api/v1/me", headers={"Authorization": f"Bearer {token_a}"})
    ).status_code == 401
    assert (
        await api_client.get("/api/v1/me", headers={"Authorization": f"Bearer {token_b}"})
    ).status_code == 401

    # Fresh token accesses operational endpoints normally
    docs_ok = await api_client.get(
        "/api/v1/documents",
        headers={"Authorization": f"Bearer {fresh_token}"},
    )
    assert docs_ok.status_code == 200


@pytest.mark.asyncio
async def test_deactivation_revocation_ci_username_and_bootstrap_initial_password(
    api_client: httpx.AsyncClient,
    runtime_session: AsyncSession,
    audit_service: AuditService,
    auth_headers: Callable[..., dict[str, str]],
) -> None:
    sa = await _create_user(
        runtime_session,
        username="sa_deact",
        is_super_admin=True,
    )
    target = await _create_user(
        runtime_session,
        username="DeactTarget",
        password="V@ult-Target-2026!",
    )

    login_res = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "deacttarget", "password": "V@ult-Target-2026!"},
    )
    assert login_res.status_code == 200
    target_token = login_res.json()["access_token"]

    # Case-insensitive username collision on create_user -> 409
    dup_res = await api_client.post(
        "/api/v1/admin/users",
        headers=auth_headers(sa.external_subject),
        json={
            "external_subject": "sub-dup-case",
            "username": "DEACTTARGET",
            "display_name": "Duplicate Case",
        },
    )
    assert dup_res.status_code == 409

    # Deactivate target -> revokes active auth_sessions immediately
    patch_res = await api_client.patch(
        f"/api/v1/admin/users/{target.id}",
        headers=auth_headers(sa.external_subject),
        json={"is_active": False},
    )
    assert patch_res.status_code == 200

    sess_row = (
        await runtime_session.execute(
            select(AuthSessionORM).where(AuthSessionORM.user_id == target.id)
        )
    ).scalar_one()
    assert sess_row.revoked_at is not None
    assert sess_row.revoke_reason == "USER_DEACTIVATED"

    assert (
        await api_client.get("/api/v1/me", headers={"Authorization": f"Bearer {target_token}"})
    ).status_code == 401

    # Idempotent BootstrapService with initial_password
    bootstrap = BootstrapService(audit_service)
    # Remove super_admin flag on sa_deact so bootstrap creates a fresh initial superadmin
    sa.is_super_admin = False
    await runtime_session.commit()

    boot_res = await bootstrap.ensure_initial_super_admin(
        runtime_session,
        external_subject="oidc-sub-boot-pw",
        username="boot_admin",
        display_name="Boot Admin",
        initial_password="V@ult-BootAdmin-2026!",
    )
    assert boot_res.created is True
    boot_login = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "boot_admin", "password": "V@ult-BootAdmin-2026!"},
    )
    assert boot_login.status_code == 200
    assert boot_login.json()["must_change_password"] is True


@pytest.mark.asyncio
async def test_fail_closed_503_audit_unavailable_matrix(
    api_client: httpx.AsyncClient,
    runtime_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = await _create_user(
        runtime_session,
        username="audit_victim",
        password="V@ult-Audit-2026!",
        must_change_password=True,
    )
    await _create_user(
        runtime_session,
        username="audit_sa",
        password="V@ult-AuditSA-2026!",
        is_super_admin=True,
    )

    ok_login = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "audit_victim", "password": "V@ult-Audit-2026!"},
    )
    assert ok_login.status_code == 200
    victim_token = ok_login.json()["access_token"]

    sa_login = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "audit_sa", "password": "V@ult-AuditSA-2026!"},
    )
    assert sa_login.status_code == 200
    sa_token = sa_login.json()["access_token"]

    async def _raise_audit_in_tx(*_args: Any, **_kwargs: Any) -> UUID:
        raise AuditUnavailableError("simulated audit failure")

    async def _raise_audit_commit(*_args: Any, **_kwargs: Any) -> UUID:
        raise AuditUnavailableError("simulated audit failure")

    monkeypatch.setattr(AuditService, "record_in_transaction", _raise_audit_in_tx)
    monkeypatch.setattr(AuditService, "record_and_commit", _raise_audit_commit)

    # 1. Login success -> 503, zero tokens
    r1 = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "audit_victim", "password": "V@ult-Audit-2026!"},
    )
    assert r1.status_code == 503
    assert r1.json()["code"] == "AUDIT_UNAVAILABLE"

    # 2. Login failure -> 503, failed_login_attempts remains 0
    r2 = await api_client.post(
        "/api/v1/auth/login",
        json={"username": "audit_victim", "password": "Wrong-Password-2026!"},
    )
    assert r2.status_code == 503
    await runtime_session.refresh(user)
    assert user.failed_login_attempts == 0

    # 3. must_change_password operational block -> 503
    r3 = await api_client.get(
        "/api/v1/documents",
        headers={"Authorization": f"Bearer {victim_token}"},
    )
    assert r3.status_code == 503

    # 4. Self change-password -> 503
    r4 = await api_client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {victim_token}"},
        json={"current_password": "V@ult-Audit-2026!", "new_password": "V@ult-NewAudit-2026!"},
    )
    assert r4.status_code == 503

    # 5. Logout -> 503
    r5 = await api_client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {victim_token}"},
    )
    assert r5.status_code == 503

    # 6. Admin set password -> 503
    r6 = await api_client.post(
        f"/api/v1/admin/users/{user.id}/password",
        headers={"Authorization": f"Bearer {sa_token}"},
        json={"password": "V@ult-AdminNew-2026!", "must_change_password": False},
    )
    assert r6.status_code == 503


@pytest.mark.asyncio
async def test_openapi_lock_30_paths_37_ops_and_migration_0004_grants(
    test_settings: Settings,
    runtime_db_manager: DatabaseSessionManager,
    migration_db_manager: DatabaseSessionManager,
    clean_db: None,
) -> None:
    app = create_app(settings=test_settings)
    schema = app.openapi()
    paths = schema["paths"]
    op_count = sum(
        1
        for path_item in paths.values()
        for method in path_item
        if method in {"get", "post", "put", "patch", "delete"}
    )
    assert len(paths) == 30
    assert op_count == 37
    assert "/api/v1/auth/login" not in paths
    assert "/api/v1/auth/status" not in paths
    assert "/api/v1/auth/logout" not in paths
    assert "/api/v1/auth/change-password" not in paths
    assert "/api/v1/admin/users/{user_id}/password" not in paths

    # Verify least-privilege grants on auth_sessions for runtime role
    async with migration_db_manager.session() as mig_session:
        privs = (
            await mig_session.execute(
                text(
                    """
                    SELECT privilege_type
                    FROM information_schema.role_table_grants
                    WHERE table_schema = 'public'
                      AND table_name = 'auth_sessions'
                      AND grantee = :role_name
                    """
                ),
                {"role_name": test_settings.postgres_runtime_user},
            )
        ).scalars().all()
        assert set(privs) == {"SELECT", "INSERT", "UPDATE", "DELETE"}
