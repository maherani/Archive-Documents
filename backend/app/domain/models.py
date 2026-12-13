"""Core domain value objects, canonical enums, and ActorContext (T014)."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID


class PermissionLevel(StrEnum):
    """Unified two-level folder permission grants (FR-013)."""

    READ = "READ"
    WRITE = "WRITE"


class EffectivePermission(StrEnum):
    """Resolved effective folder permission after inheritance, union, and Super Admin checks."""

    NONE = "NONE"
    READ = "READ"
    WRITE = "WRITE"
    ADMIN = "ADMIN"

    @property
    def rank(self) -> int:
        return _EFFECTIVE_PERMISSION_RANK[self]

    def allows_read(self) -> bool:
        return self.rank >= _EFFECTIVE_PERMISSION_RANK[EffectivePermission.READ]

    def allows_write(self) -> bool:
        return self.rank >= _EFFECTIVE_PERMISSION_RANK[EffectivePermission.WRITE]


_EFFECTIVE_PERMISSION_RANK: dict[EffectivePermission, int] = {
    EffectivePermission.NONE: 0,
    EffectivePermission.READ: 1,
    EffectivePermission.WRITE: 2,
    EffectivePermission.ADMIN: 3,
}


class ClassificationLevel(StrEnum):
    """Informational and searchable classification label ONLY — never restricts access (FR-018)."""

    PUBLIC = "PUBLIC"
    INTERNAL = "INTERNAL"
    CONFIDENTIAL = "CONFIDENTIAL"
    RESTRICTED = "RESTRICTED"


class FolderRequestStatus(StrEnum):
    """Lifecycle status of a Group Admin folder creation proposal (FR-009)."""

    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class DocumentLifecycleStatus(StrEnum):
    """Document lifecycle state supporting Slice 7 two-stage deletion (`ACTIVE`, `SOFT_DELETED`)."""

    ACTIVE = "ACTIVE"
    SOFT_DELETED = "SOFT_DELETED"


class AccessPath(StrEnum):
    """Originating access path recorded on every Audit Log entry (FR-032)."""

    UI_API = "UI_API"
    PROGRAMMATIC_API = "PROGRAMMATIC_API"
    BACKGROUND_WORKER = "BACKGROUND_WORKER"


class AuditOutcome(StrEnum):
    """Outcome classification for append-only Audit Log records."""

    SUCCESS = "SUCCESS"
    DENIED = "DENIED"
    FAILED = "FAILED"


class ActorRoleContext(StrEnum):
    """Role context captured in audit_logs.actor_role_context."""

    SUPER_ADMIN = "SUPER_ADMIN"
    GROUP_ADMIN = "GROUP_ADMIN"
    USER = "USER"
    UNAUTHENTICATED = "UNAUTHENTICATED"


class AuditTargetType(StrEnum):
    """Canonical target_type values recorded in audit_logs."""

    USER = "USER"
    GROUP = "GROUP"
    FOLDER = "FOLDER"
    FOLDER_REQUEST = "FOLDER_REQUEST"
    PERMISSION = "PERMISSION"
    DOCUMENT = "DOCUMENT"
    DOCUMENT_VERSION = "DOCUMENT_VERSION"
    AUDIT_LOG = "AUDIT_LOG"
    SYSTEM = "SYSTEM"


class AuditActionType(StrEnum):
    """Canonical audit_logs.action_type values matching data-model.md Section 4."""

    AUTH_FAILURE = "AUTH_FAILURE"
    AUTH_LOGIN_SUCCESS = "AUTH_LOGIN_SUCCESS"
    AUTH_LOGOUT = "AUTH_LOGOUT"
    AUTH_ACCOUNT_LOCKED = "AUTH_ACCOUNT_LOCKED"
    AUTH_PASSWORD_CHANGED = "AUTH_PASSWORD_CHANGED"  # noqa: S105
    ADMIN_PASSWORD_RESET = "ADMIN_PASSWORD_RESET"  # noqa: S105
    AUTHZ_DENIED = "AUTHZ_DENIED"
    USER_CREATE = "USER_CREATE"
    USER_UPDATE = "USER_UPDATE"
    GROUP_CREATE = "GROUP_CREATE"
    GROUP_UPDATE = "GROUP_UPDATE"
    GROUP_ADMIN_ASSIGN = "GROUP_ADMIN_ASSIGN"
    GROUP_MEMBER_ADD = "GROUP_MEMBER_ADD"
    GROUP_MEMBER_REMOVE = "GROUP_MEMBER_REMOVE"
    FOLDER_CREATE_DIRECT = "FOLDER_CREATE_DIRECT"
    FOLDER_RENAME = "FOLDER_RENAME"
    FOLDER_MOVE = "FOLDER_MOVE"
    FOLDER_RETAG = "FOLDER_RETAG"
    FOLDER_REQUEST_SUBMIT = "FOLDER_REQUEST_SUBMIT"
    FOLDER_REQUEST_APPROVE = "FOLDER_REQUEST_APPROVE"
    FOLDER_REQUEST_REJECT = "FOLDER_REQUEST_REJECT"
    FOLDER_PERMISSION_SET = "FOLDER_PERMISSION_SET"
    FOLDER_PERMISSION_REVOKE = "FOLDER_PERMISSION_REVOKE"
    DOCUMENT_UPLOAD = "DOCUMENT_UPLOAD"
    DOCUMENT_METADATA_UPDATE = "DOCUMENT_METADATA_UPDATE"
    DOCUMENT_MOVE = "DOCUMENT_MOVE"
    DOCUMENT_VERSION_ADD = "DOCUMENT_VERSION_ADD"
    DOCUMENT_VIEW = "DOCUMENT_VIEW"
    DOCUMENT_DOWNLOAD = "DOCUMENT_DOWNLOAD"
    DOCUMENT_LIST_SEARCH = "DOCUMENT_LIST_SEARCH"
    DOCUMENT_SOFT_DELETED = "DOCUMENT_SOFT_DELETED"
    DOCUMENT_RESTORED = "DOCUMENT_RESTORED"
    DOCUMENT_PERMANENTLY_PURGED = "DOCUMENT_PERMANENTLY_PURGED"
    INTEGRITY_VERIFICATION_FAILURE = "INTEGRITY_VERIFICATION_FAILURE"
    AUDIT_LOG_INSPECT = "AUDIT_LOG_INSPECT"
    GROUP_ACTIVITY_INSPECT = "GROUP_ACTIVITY_INSPECT"


@dataclass(frozen=True, slots=True)
class ActorContext:
    """Verified server-resolved actor identity and dynamic group memberships for one request."""

    user_id: UUID | None
    external_subject: str
    username: str | None
    display_name: str | None
    is_super_admin: bool
    is_active: bool
    group_ids: frozenset[UUID]
    administered_group_ids: frozenset[UUID]
    access_path: AccessPath
    auth_session_id: UUID | None = None
    must_change_password: bool = False

    @property
    def is_authenticated(self) -> bool:
        """Return True iff the actor resolved to an active internal user account."""
        return self.user_id is not None and self.is_active

    @property
    def role_context(self) -> ActorRoleContext:
        """Compute canonical role context for Audit Log attribution."""
        if not self.is_authenticated:
            return ActorRoleContext.UNAUTHENTICATED
        if self.is_super_admin:
            return ActorRoleContext.SUPER_ADMIN
        if self.administered_group_ids:
            return ActorRoleContext.GROUP_ADMIN
        return ActorRoleContext.USER

    def is_group_admin_for(self, group_id: UUID) -> bool:
        """Return True iff this actor is the dedicated Group Admin for the specified group only."""
        return self.is_authenticated and group_id in self.administered_group_ids

    @classmethod
    def unauthenticated(
        cls,
        *,
        access_path: AccessPath,
        external_subject: str = "UNAUTHENTICATED",
    ) -> ActorContext:
        """Construct an unauthenticated ActorContext for auth-failure audit attribution."""
        return cls(
            user_id=None,
            external_subject=external_subject,
            username=None,
            display_name=None,
            is_super_admin=False,
            is_active=False,
            group_ids=frozenset(),
            administered_group_ids=frozenset(),
            access_path=access_path,
        )
