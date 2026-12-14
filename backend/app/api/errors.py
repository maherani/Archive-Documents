"""Standard zero-leakage API error envelopes and FastAPI exception handlers (T024).

Matches `ErrorResponse` and `VersionConflictErrorResponse` in `contracts/openapi.yaml` across
HTTP 401, 403, 404, 409, 413, 415, 422, 500, and 503 without leaking stack traces, SQL errors,
tokens, or unauthorized resource existence.
"""

from __future__ import annotations

from uuid import uuid4

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.application.audit_service import AuditUnavailableError
from app.domain.authorization import (
    AuthorizationDeniedError,
    ForbiddenAccessError,
    InvisibleResourceError,
)
from app.domain.jalali import JalaliDateError
from app.domain.password_policy import PasswordPolicyViolationError
from app.domain.ports.identity import TokenVerificationError
from app.domain.ports.storage import (
    IntegrityVerificationError,
    PayloadEmptyError,
    PayloadTooLargeError,
)
from app.domain.unified_search import UnifiedSearchQueryError


class ErrorResponse(BaseModel):
    """Canonical error response schema matching contracts/openapi.yaml."""

    code: str
    message: str
    request_id: str


class VersionConflictErrorResponse(ErrorResponse):
    """Canonical HTTP 409 VERSION_CONFLICT payload matching contracts/openapi.yaml."""

    expected_version: int
    current_version: int


class GroupAdminConflictErrorResponse(ErrorResponse):
    """Structured HTTP 409 GROUP_ADMIN_ALREADY_ASSIGNED payload enforcing rule R4."""

    existing_group_id: str
    existing_group_name: str


class AppHttpError(Exception):
    """Controlled domain/application HTTP error carrying a safe non-sensitive envelope."""

    def __init__(self, *, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


class VersionConflictError(AppHttpError):
    """Optimistic concurrency conflict on document version submission (HTTP 409)."""

    def __init__(self, *, expected_version: int, current_version: int) -> None:
        super().__init__(
            status_code=status.HTTP_409_CONFLICT,
            code="VERSION_CONFLICT",
            message=(
                "Document has been updated concurrently; refresh and retry with latest version."
            ),
        )
        self.expected_version = expected_version
        self.current_version = current_version


class GroupAdminAlreadyAssignedError(AppHttpError):
    """Exclusive single-group admin conflict (R4: user already administers another group)."""

    def __init__(self, *, existing_group_id: str, existing_group_name: str) -> None:
        super().__init__(
            status_code=status.HTTP_409_CONFLICT,
            code="GROUP_ADMIN_ALREADY_ASSIGNED",
            message=(
                f"User is already assigned as Group Admin of group '{existing_group_name}' "
                f"({existing_group_id}); each user may administer at most one group."
            ),
        )
        self.existing_group_id = existing_group_id
        self.existing_group_name = existing_group_name


class UnsupportedMediaTypeHttpError(AppHttpError):
    """Disallowed real payload MIME type rejected by content inspection (HTTP 415)."""

    def __init__(self, message: str = "Disallowed file content type") -> None:
        super().__init__(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            code="UNSUPPORTED_MEDIA_TYPE",
            message=message,
        )


class PasswordChangeRequiredError(AppHttpError):
    """Raised when a session with must_change_password=True accesses operational routes (403)."""

    def __init__(
        self,
        message: str = "Password rotation is required before accessing archival resources.",
    ) -> None:
        super().__init__(
            status_code=status.HTTP_403_FORBIDDEN,
            code="PASSWORD_CHANGE_REQUIRED",
            message=message,
        )


class RateLimitExceededError(AppHttpError):
    """Raised when login sliding-window rate limits are exceeded (HTTP 429 + Retry-After)."""

    def __init__(
        self,
        *,
        retry_after_seconds: int,
        message: str = "Too many authentication attempts. Please retry later.",
    ) -> None:
        super().__init__(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code="TOO_MANY_REQUESTS",
            message=message,
        )
        self.retry_after_seconds = max(1, retry_after_seconds)


def _request_id_for(request: Request) -> str:
    rid = getattr(request.state, "request_id", None)
    return str(rid) if rid else str(uuid4())


def _error_json(
    request: Request,
    *,
    status_code: int,
    code: str,
    message: str,
) -> JSONResponse:
    payload = ErrorResponse(
        code=code,
        message=message,
        request_id=_request_id_for(request),
    )
    return JSONResponse(status_code=status_code, content=payload.model_dump())


def register_exception_handlers(app: FastAPI) -> None:
    """Register all zero-leakage HTTP exception handlers on the FastAPI application."""

    @app.exception_handler(TokenVerificationError)
    async def _handle_auth_error(request: Request, _exc: TokenVerificationError) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="UNAUTHORIZED",
            message="Authentication credentials are missing or invalid.",
        )

    @app.exception_handler(ForbiddenAccessError)
    async def _handle_forbidden(request: Request, exc: ForbiddenAccessError) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_403_FORBIDDEN,
            code=exc.error_code,
            message=exc.public_message,
        )

    @app.exception_handler(InvisibleResourceError)
    async def _handle_invisible(request: Request, exc: InvisibleResourceError) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_404_NOT_FOUND,
            code=exc.error_code,
            message=exc.public_message,
        )

    @app.exception_handler(AuthorizationDeniedError)
    async def _handle_authz_denied(
        request: Request, exc: AuthorizationDeniedError
    ) -> JSONResponse:
        return _error_json(
            request,
            status_code=exc.http_status,
            code=exc.error_code,
            message=exc.public_message,
        )

    @app.exception_handler(VersionConflictError)
    async def _handle_version_conflict(
        request: Request, exc: VersionConflictError
    ) -> JSONResponse:
        payload = VersionConflictErrorResponse(
            code=exc.code,
            message=exc.message,
            request_id=_request_id_for(request),
            expected_version=exc.expected_version,
            current_version=exc.current_version,
        )
        return JSONResponse(status_code=exc.status_code, content=payload.model_dump())

    @app.exception_handler(GroupAdminAlreadyAssignedError)
    async def _handle_group_admin_conflict(
        request: Request, exc: GroupAdminAlreadyAssignedError
    ) -> JSONResponse:
        payload = GroupAdminConflictErrorResponse(
            code=exc.code,
            message=exc.message,
            request_id=_request_id_for(request),
            existing_group_id=exc.existing_group_id,
            existing_group_name=exc.existing_group_name,
        )
        return JSONResponse(status_code=exc.status_code, content=payload.model_dump())

    @app.exception_handler(PayloadTooLargeError)
    async def _handle_payload_too_large(
        request: Request, _exc: PayloadTooLargeError
    ) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            code="PAYLOAD_TOO_LARGE",
            message="Uploaded payload exceeds the configured maximum file size.",
        )

    @app.exception_handler(PayloadEmptyError)
    async def _handle_payload_empty(request: Request, _exc: PayloadEmptyError) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Uploaded file payload must not be empty.",
        )

    @app.exception_handler(JalaliDateError)
    async def _handle_jalali_error(request: Request, exc: JalaliDateError) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message=str(exc),
        )

    @app.exception_handler(UnifiedSearchQueryError)
    async def _handle_unified_search_error(
        request: Request, exc: UnifiedSearchQueryError
    ) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message=str(exc),
        )

    @app.exception_handler(RequestValidationError)
    async def _handle_validation_error(
        request: Request, _exc: RequestValidationError
    ) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="VALIDATION_ERROR",
            message="Request payload or query parameters failed strict validation.",
        )

    @app.exception_handler(IntegrityVerificationError)
    async def _handle_integrity_failure(
        request: Request, _exc: IntegrityVerificationError
    ) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            code="INTEGRITY_VERIFICATION_FAILED",
            message="Stored file integrity verification failed; delivery blocked.",
        )

    @app.exception_handler(AuditUnavailableError)
    async def _handle_audit_unavailable(
        request: Request, _exc: AuditUnavailableError
    ) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="AUDIT_UNAVAILABLE",
            message="Mandatory audit logging is currently unavailable; operation aborted.",
        )

    @app.exception_handler(PasswordPolicyViolationError)
    async def _handle_password_policy_violation(
        request: Request, exc: PasswordPolicyViolationError
    ) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code=exc.reason_code,
            message=exc.message,
        )

    @app.exception_handler(RateLimitExceededError)
    async def _handle_rate_limit_exceeded(
        request: Request, exc: RateLimitExceededError
    ) -> JSONResponse:
        response = _error_json(
            request,
            status_code=exc.status_code,
            code=exc.code,
            message=exc.message,
        )
        response.headers["Retry-After"] = str(exc.retry_after_seconds)
        return response

    @app.exception_handler(AppHttpError)
    async def _handle_app_http_error(request: Request, exc: AppHttpError) -> JSONResponse:
        return _error_json(
            request,
            status_code=exc.status_code,
            code=exc.code,
            message=exc.message,
        )

    @app.exception_handler(Exception)
    async def _handle_unexpected(request: Request, _exc: Exception) -> JSONResponse:
        return _error_json(
            request,
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            code="INTERNAL_SERVER_ERROR",
            message="An internal server error occurred.",
        )
