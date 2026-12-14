"""CLI entrypoint for idempotent, audited Super Admin bootstrap (T023).

Usage:
    python -m app.cli.bootstrap_super_admin

Reads `DATABASE_URL` (least-privilege Runtime DB role) and `BOOTSTRAP_SUPER_ADMIN_SUBJECT`
exclusively from runtime environment variables (zero passwords/secrets).
"""

from __future__ import annotations

import asyncio
import sys

from app.application.audit_service import AuditService
from app.application.bootstrap_service import BootstrapService
from app.config import load_settings
from app.infrastructure.db.session import DatabaseSessionManager
from app.infrastructure.logging_redaction import install_redaction_filter


async def _run_bootstrap() -> int:
    settings = load_settings()
    extra_secrets = (
        (settings.bootstrap_super_admin_password,)
        if settings.bootstrap_super_admin_password
        else ()
    )
    install_redaction_filter(extra_secrets=extra_secrets)
    db_manager = DatabaseSessionManager.from_runtime_settings(settings)
    try:
        audit_service = AuditService(db_manager.session_factory)
        bootstrap_service = BootstrapService(audit_service)
        async with db_manager.session() as session:
            result = await bootstrap_service.ensure_initial_super_admin(
                session,
                external_subject=settings.bootstrap_super_admin_subject,
                username=settings.bootstrap_super_admin_username,
                display_name=settings.bootstrap_super_admin_display_name,
                initial_password=settings.bootstrap_super_admin_password or None,
            )
        status = "CREATED" if result.created else "NOOP"
        print(
            f"bootstrap_super_admin status={status} user_id={result.user_id} "
            f"reason={result.reason}"
        )
        return 0
    finally:
        await db_manager.dispose()


def main() -> None:
    try:
        exit_code = asyncio.run(_run_bootstrap())
    except Exception as exc:
        print(f"bootstrap_super_admin failed: {exc}", file=sys.stderr)
        sys.exit(1)
    sys.exit(exit_code)


if __name__ == "__main__":
    main()
