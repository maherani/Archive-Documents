"""Audited operator CLI for provisioning or resetting a local user password (Slice 8, T022).

Usage:
    python -m app.cli.set_user_password --username superadmin [--no-force-change]

Reads password strictly from `TARGET_USER_PASSWORD` environment variable or interactive
masked `getpass.getpass(...)` prompt (never via CLI flags exposed in process listings).
"""

from __future__ import annotations

import argparse
import asyncio
import getpass
import os
import sys
from datetime import UTC, datetime

from app.application.audit_service import AuditService
from app.config import load_settings
from app.domain.models import (
    AccessPath,
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
)
from app.domain.password_policy import validate_password_policy
from app.infrastructure.auth.password_hasher import hash_password
from app.infrastructure.db.repositories.auth_session_repo import AuthSessionRepository
from app.infrastructure.db.repositories.user_group_repo import UserRepository
from app.infrastructure.db.session import DatabaseSessionManager
from app.infrastructure.logging_redaction import install_redaction_filter


def _read_operator_password() -> str:
    env_pw = os.environ.get("TARGET_USER_PASSWORD", "")
    if env_pw:
        return env_pw
    first = getpass.getpass("New password: ")
    confirm = getpass.getpass("Confirm password: ")
    if first != confirm:
        raise ValueError("Password confirmation does not match.")
    return first


async def _set_user_password(*, username: str, force_change: bool) -> int:
    raw_password = _read_operator_password()
    install_redaction_filter(extra_secrets=(raw_password,) if raw_password else ())
    settings = load_settings()
    db_manager = DatabaseSessionManager.from_runtime_settings(settings)
    try:
        audit_service = AuditService(db_manager.session_factory)
        user_repo = UserRepository()
        session_repo = AuthSessionRepository()

        async with db_manager.session() as session:
            user = await user_repo.get_by_username_ci(session, username)
            if user is None:
                raise LookupError(f"User not found: {username.strip()}")
            locked_user = await user_repo.get_by_id_for_update(session, user.id)
            if locked_user is None:
                raise LookupError(f"User not found: {username.strip()}")

            validate_password_policy(raw_password, username=locked_user.username)
            pw_hash = await hash_password(raw_password)
            now = datetime.now(tz=UTC)
            locked_user.password_hash = pw_hash
            locked_user.must_change_password = force_change
            locked_user.password_updated_at = now
            locked_user.failed_login_attempts = 0
            locked_user.locked_until = None
            locked_user.updated_at = now

            revoked_count = await session_repo.revoke_all_for_user(
                session,
                user_id=locked_user.id,
                now=now,
                reason="ADMIN_PASSWORD_RESET",
            )
            cli_actor = ActorContext.unauthenticated(
                access_path=AccessPath.BACKGROUND_WORKER,
                external_subject="OPERATOR_CLI",
            )
            await audit_service.record_in_transaction(
                session,
                actor=cli_actor,
                action_type=AuditActionType.ADMIN_PASSWORD_RESET,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
                target_type=AuditTargetType.USER,
                target_id=locked_user.id,
                safe_details={
                    "must_change_password": force_change,
                    "sessions_revoked_count": revoked_count,
                },
            )
            await session.commit()
            print(
                f"set_user_password status=UPDATED user_id={locked_user.id} "
                f"must_change_password={force_change} sessions_revoked={revoked_count}"
            )
        return 0
    finally:
        await db_manager.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Provision or reset a local user password via audited operator CLI."
    )
    parser.add_argument("--username", required=True, help="Target username")
    parser.add_argument(
        "--no-force-change",
        action="store_true",
        help="Do not require password rotation on next login",
    )
    args = parser.parse_args()
    try:
        exit_code = asyncio.run(
            _set_user_password(
                username=args.username,
                force_change=not args.no_force_change,
            )
        )
    except Exception as exc:
        print(f"set_user_password failed: {exc}", file=sys.stderr)
        sys.exit(1)
    sys.exit(exit_code)


if __name__ == "__main__":
    main()
