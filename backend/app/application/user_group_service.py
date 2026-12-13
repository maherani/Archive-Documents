"""Application service for US1 users, groups, memberships, and Group Admin governance (T033).

Enforces all Feature 001 User Story 1 invariants (`FR-001`–`FR-007`):
- Super Admin exclusive user/group/membership/Group Admin management (uniform `403` for others).
- Zero local passwords stored anywhere in Archive-Documents.
- Atomic Group Admin assignment automatically ensuring `(group_id, user_id)` in `group_memberships`.
- Group Admin removal guard rejecting `DELETE` membership with `409 CONFLICT` while user remains
  `groups.group_admin_user_id` (preventing dangling Group Admin authority).
- Group Admin view-only member listing scoped strictly to their single administered group (`404`
  zero-existence-leakage for any other group, even if the actor is a regular member there).
- Mandatory fail-closed Audit Log recording for every mutation, inspection, and denial.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import NoReturn
from uuid import UUID, uuid4

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import AppHttpError, GroupAdminAlreadyAssignedError
from app.application.audit_service import AuditSafeDetails, AuditService
from app.domain.authorization import AuthorizationService
from app.domain.models import (
    ActorContext,
    AuditActionType,
    AuditOutcome,
    AuditTargetType,
)
from app.domain.normalization import normalize_fa
from app.infrastructure.db.orm_models import GroupMembershipORM, GroupORM, UserORM
from app.infrastructure.db.repositories.auth_session_repo import AuthSessionRepository
from app.infrastructure.db.repositories.user_group_repo import (
    ActorGroupMembershipRow,
    GroupMemberRow,
    GroupRepository,
    UserRepository,
)


def _conflict(code: str, message: str) -> AppHttpError:
    return AppHttpError(status_code=409, code=code, message=message)


def _not_found(message: str = "Resource not found") -> AppHttpError:
    return AppHttpError(status_code=404, code="NOT_FOUND", message=message)


def _is_group_admin_uniqueness_violation(exc: IntegrityError) -> bool:
    """Detect PostgreSQL partial unique index violations for R4 (uq_groups_group_admin_user_id)."""
    raw = f"{exc.orig or ''} {exc}"
    return "uq_groups_group_admin_user_id" in raw


class UserGroupService:
    """Transactional domain orchestration for users, groups, memberships, and Group Admins."""

    def __init__(
        self,
        *,
        audit_service: AuditService,
        authz_service: AuthorizationService,
        user_repo: UserRepository | None = None,
        group_repo: GroupRepository | None = None,
        session_repo: AuthSessionRepository | None = None,
    ) -> None:
        self._audit = audit_service
        self._authz = authz_service
        self._users = user_repo or UserRepository()
        self._groups = group_repo or GroupRepository()
        self._sessions = session_repo or AuthSessionRepository()

    # ------------------------------------------------------------------
    # Current Authenticated Actor (/api/v1/me)
    # ------------------------------------------------------------------
    async def get_current_user_profile(
        self,
        session: AsyncSession,
        actor: ActorContext,
    ) -> tuple[UserORM, list[ActorGroupMembershipRow]]:
        """Return live user record and current group memberships for the authenticated actor."""
        if not actor.is_authenticated or actor.user_id is None:
            raise _not_found("Authenticated user not found")
        user = await self._users.get_by_id(session, actor.user_id)
        if user is None:
            raise _not_found("Authenticated user not found")
        groups = await self._users.list_user_groups(session, user.id)
        return user, groups

    # ------------------------------------------------------------------
    # Super Admin — Users
    # ------------------------------------------------------------------
    async def list_users(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        page: int,
        page_size: int,
        search: str | None = None,
    ) -> tuple[list[UserORM], int]:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_USER_LIST",
            audit_service=self._audit,
            target_type=AuditTargetType.USER,
        )
        return await self._users.list_paginated(
            session,
            page=page,
            page_size=page_size,
            search=search,
        )

    async def list_users_with_groups(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        page: int,
        page_size: int,
        search: str | None = None,
    ) -> tuple[list[UserORM], dict[UUID, list[ActorGroupMembershipRow]], int]:
        """List users with a single batched SQL query for each user's 0..N groups (R3)."""
        users, total_items = await self.list_users(
            session,
            actor,
            page=page,
            page_size=page_size,
            search=search,
        )
        groups_map = await self._users.list_users_groups_map(session, [u.id for u in users])
        return users, groups_map, total_items

    async def get_user(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        user_id: UUID,
    ) -> UserORM:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_USER_GET",
            audit_service=self._audit,
            target_type=AuditTargetType.USER,
            target_id=user_id,
        )
        user = await self._users.get_by_id(session, user_id)
        if user is None:
            raise _not_found("User not found")
        return user

    async def create_user(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        external_subject: str,
        username: str,
        display_name: str,
        email: str | None = None,
        is_super_admin: bool = False,
    ) -> UserORM:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_USER_CREATE",
            audit_service=self._audit,
            target_type=AuditTargetType.USER,
        )

        cleaned_sub = external_subject.strip()
        cleaned_username = username.strip()
        cleaned_display = display_name.strip()
        cleaned_email = email.strip().lower() if email is not None and email.strip() else None

        if await self._users.get_by_external_subject(session, cleaned_sub) is not None:
            raise _conflict("CONFLICT", "A user with this external_subject already exists.")
        if await self._users.get_by_username_ci(session, cleaned_username) is not None:
            raise _conflict("CONFLICT", "A user with this username already exists.")
        if cleaned_email is not None and await self._users.get_by_email(session, cleaned_email):
            raise _conflict("CONFLICT", "A user with this email already exists.")

        user = UserORM(
            id=uuid4(),
            external_subject=cleaned_sub,
            username=cleaned_username,
            display_name=cleaned_display,
            display_name_normalized=normalize_fa(cleaned_display),
            email=cleaned_email,
            is_super_admin=is_super_admin,
            is_active=True,
        )
        await self._users.create(session, user)

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.USER_CREATE,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.USER,
            target_id=user.id,
            safe_details=AuditSafeDetails(
                changed_fields=["external_subject", "username", "display_name", "is_super_admin"]
            ),
        )
        await session.commit()
        await session.refresh(user)
        return user

    async def update_user(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        user_id: UUID,
        display_name: str | None = None,
        email: str | None = None,
        email_provided: bool = False,
        is_active: bool | None = None,
        is_super_admin: bool | None = None,
    ) -> UserORM:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_USER_UPDATE",
            audit_service=self._audit,
            target_type=AuditTargetType.USER,
            target_id=user_id,
        )

        user = await self._users.get_by_id(session, user_id)
        if user is None:
            raise _not_found("User not found")

        changed_fields: list[str] = []
        if display_name is not None:
            cleaned_display = display_name.strip()
            user.display_name = cleaned_display
            user.display_name_normalized = normalize_fa(cleaned_display)
            changed_fields.append("display_name")

        if email_provided:
            cleaned_email = email.strip().lower() if email is not None and email.strip() else None
            if cleaned_email != user.email:
                if cleaned_email is not None:
                    existing = await self._users.get_by_email(session, cleaned_email)
                    if existing is not None and existing.id != user.id:
                        raise _conflict("CONFLICT", "A user with this email already exists.")
                user.email = cleaned_email
                changed_fields.append("email")

        now = datetime.now(tz=UTC)
        revoked_count: int | None = None
        if is_active is not None:
            user.is_active = is_active
            changed_fields.append("is_active")
            if is_active is False:
                revoked_count = await self._sessions.revoke_all_for_user(
                    session,
                    user_id=user.id,
                    now=now,
                    reason="USER_DEACTIVATED",
                )

        if is_super_admin is not None:
            user.is_super_admin = is_super_admin
            changed_fields.append("is_super_admin")

        user.updated_at = now
        await session.flush()

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.USER_UPDATE,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.USER,
            target_id=user.id,
            safe_details=AuditSafeDetails(
                changed_fields=changed_fields,
                sessions_revoked_count=revoked_count,
            ),
        )
        await session.commit()
        await session.refresh(user)
        return user

    # ------------------------------------------------------------------
    # Super Admin — Groups, Group Admin Assignment & Memberships
    # ------------------------------------------------------------------
    async def list_groups(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        page: int,
        page_size: int,
    ) -> tuple[list[GroupORM], int]:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_GROUP_LIST",
            audit_service=self._audit,
            target_type=AuditTargetType.GROUP,
        )
        return await self._groups.list_paginated(session, page=page, page_size=page_size)

    async def get_group(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        group_id: UUID,
    ) -> GroupORM:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_GROUP_GET",
            audit_service=self._audit,
            target_type=AuditTargetType.GROUP,
            target_id=group_id,
        )
        group = await self._groups.get_by_id(session, group_id)
        if group is None:
            raise _not_found("Group not found")
        return group

    async def _record_r4_denial_and_raise(
        self,
        *,
        actor: ActorContext,
        target_group_id: UUID | None,
        user_id: UUID,
        existing_group: GroupORM | None,
    ) -> NoReturn:
        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.GROUP_ADMIN_ASSIGN,
            outcome=AuditOutcome.DENIED,
            reason_code="GROUP_ADMIN_ALREADY_ASSIGNED",
            target_type=AuditTargetType.GROUP,
            target_id=target_group_id,
            secondary_target_id=user_id,
            safe_details=AuditSafeDetails(
                http_status=409,
                detail_note="User already administers another group",
            ),
        )
        raise GroupAdminAlreadyAssignedError(
            existing_group_id=str(existing_group.id) if existing_group is not None else "",
            existing_group_name=existing_group.name if existing_group is not None else "",
        )

    async def _ensure_group_admin_available(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        user_id: UUID,
        target_group_id: UUID | None = None,
    ) -> None:
        """Enforce R4: a user may administer at most one group at any time."""
        existing_group = await self._groups.get_by_admin_user_id(session, user_id)
        if existing_group is not None and (
            target_group_id is None or existing_group.id != target_group_id
        ):
            await self._record_r4_denial_and_raise(
                actor=actor,
                target_group_id=target_group_id,
                user_id=user_id,
                existing_group=existing_group,
            )

    async def create_group(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        name: str,
        group_admin_user_id: UUID | None = None,
    ) -> GroupORM:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_GROUP_CREATE",
            audit_service=self._audit,
            target_type=AuditTargetType.GROUP,
        )
        if actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        cleaned_name = name.strip()
        name_norm = normalize_fa(cleaned_name)
        if await self._groups.get_by_name_normalized(session, name_norm) is not None:
            raise _conflict("CONFLICT", "A group with this normalized name already exists.")

        if group_admin_user_id is not None:
            admin_user = await self._users.get_by_id(session, group_admin_user_id)
            if admin_user is None:
                raise _not_found("Assigned Group Admin user not found")
            await self._ensure_group_admin_available(
                session,
                actor,
                user_id=group_admin_user_id,
                target_group_id=None,
            )

        group = GroupORM(
            id=uuid4(),
            name=cleaned_name,
            name_normalized=name_norm,
            group_admin_user_id=group_admin_user_id,
            created_by=actor.user_id,
        )
        try:
            await self._groups.create(session, group)

            # Auto-membership invariant: assigned Group Admin MUST belong to group_memberships.
            if group_admin_user_id is not None:
                await self._groups.add_membership(
                    session,
                    GroupMembershipORM(
                        group_id=group.id,
                        user_id=group_admin_user_id,
                        assigned_by=actor.user_id,
                    ),
                )

            await self._audit.record_in_transaction(
                session,
                actor=actor,
                action_type=AuditActionType.GROUP_CREATE,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK",
                target_type=AuditTargetType.GROUP,
                target_id=group.id,
                secondary_target_id=group_admin_user_id,
                safe_details=AuditSafeDetails(new_name=cleaned_name),
            )
            if group_admin_user_id is not None:
                await self._audit.record_in_transaction(
                    session,
                    actor=actor,
                    action_type=AuditActionType.GROUP_ADMIN_ASSIGN,
                    outcome=AuditOutcome.SUCCESS,
                    reason_code="OK",
                    target_type=AuditTargetType.GROUP,
                    target_id=group.id,
                    secondary_target_id=group_admin_user_id,
                    safe_details=AuditSafeDetails(detail_note="Auto-enrolled Group Admin in group"),
                )

            await session.commit()
        except IntegrityError as exc:
            if group_admin_user_id is not None and _is_group_admin_uniqueness_violation(exc):
                await session.rollback()
                existing_group = await self._groups.get_by_admin_user_id(
                    session, group_admin_user_id
                )
                await self._record_r4_denial_and_raise(
                    actor=actor,
                    target_group_id=None,
                    user_id=group_admin_user_id,
                    existing_group=existing_group,
                )
            raise

        await session.refresh(group)
        return group

    async def update_group(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        group_id: UUID,
        name: str,
    ) -> GroupORM:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_GROUP_UPDATE",
            audit_service=self._audit,
            target_type=AuditTargetType.GROUP,
            target_id=group_id,
        )

        group = await self._groups.get_by_id(session, group_id)
        if group is None:
            raise _not_found("Group not found")

        cleaned_name = name.strip()
        name_norm = normalize_fa(cleaned_name)
        existing = await self._groups.get_by_name_normalized(session, name_norm)
        if existing is not None and existing.id != group.id:
            raise _conflict("CONFLICT", "A group with this normalized name already exists.")

        old_name = group.name
        group.name = cleaned_name
        group.name_normalized = name_norm
        group.updated_at = datetime.now(tz=UTC)
        await session.flush()

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.GROUP_UPDATE,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.GROUP,
            target_id=group.id,
            safe_details=AuditSafeDetails(old_name=old_name, new_name=cleaned_name),
        )
        await session.commit()
        await session.refresh(group)
        return group

    async def assign_group_admin(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        group_id: UUID,
        user_id: UUID | None,
    ) -> GroupORM:
        """Assign or clear the single Group Admin for a group, auto-enrolling membership."""
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_GROUP_ADMIN_ASSIGN",
            audit_service=self._audit,
            target_type=AuditTargetType.GROUP,
            target_id=group_id,
        )
        if actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        group = await self._groups.get_by_id(session, group_id)
        if group is None:
            raise _not_found("Group not found")

        auto_enrolled = False
        if user_id is not None:
            target_user = await self._users.get_by_id(session, user_id)
            if target_user is None:
                raise _not_found("Target user not found")
            await self._ensure_group_admin_available(
                session,
                actor,
                user_id=user_id,
                target_group_id=group.id,
            )

        try:
            if user_id is not None:
                existing_membership = await self._groups.get_membership(
                    session, group_id=group.id, user_id=user_id
                )
                if existing_membership is None:
                    await self._groups.add_membership(
                        session,
                        GroupMembershipORM(
                            group_id=group.id,
                            user_id=user_id,
                            assigned_by=actor.user_id,
                        ),
                    )
                    auto_enrolled = True

            group.group_admin_user_id = user_id
            group.updated_at = datetime.now(tz=UTC)
            await session.flush()

            await self._audit.record_in_transaction(
                session,
                actor=actor,
                action_type=AuditActionType.GROUP_ADMIN_ASSIGN,
                outcome=AuditOutcome.SUCCESS,
                reason_code="OK" if user_id is not None else "GROUP_ADMIN_CLEARED",
                target_type=AuditTargetType.GROUP,
                target_id=group.id,
                secondary_target_id=user_id,
                safe_details=AuditSafeDetails(
                    detail_note=(
                        "Auto-enrolled Group Admin into group_memberships"
                        if auto_enrolled
                        else None
                    )
                ),
            )
            await session.commit()
        except IntegrityError as exc:
            if user_id is not None and _is_group_admin_uniqueness_violation(exc):
                await session.rollback()
                existing_group = await self._groups.get_by_admin_user_id(session, user_id)
                await self._record_r4_denial_and_raise(
                    actor=actor,
                    target_group_id=group_id,
                    user_id=user_id,
                    existing_group=existing_group,
                )
            raise

        await session.refresh(group)
        return group

    async def list_group_members_for_super_admin(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        group_id: UUID,
        page: int,
        page_size: int,
    ) -> tuple[list[GroupMemberRow], int]:
        """List members of any group for Super Admin membership governance (R1-R3)."""
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_GROUP_MEMBERS_LIST",
            audit_service=self._audit,
            target_type=AuditTargetType.GROUP,
            target_id=group_id,
        )

        group = await self._groups.get_by_id(session, group_id)
        if group is None:
            raise _not_found("Group not found")

        items, total_items = await self._groups.list_members_paginated(
            session,
            group_id=group.id,
            page=page,
            page_size=page_size,
        )

        # Fail-closed audit commit prior to returning group roster.
        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.GROUP_ACTIVITY_INSPECT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.GROUP,
            target_id=group.id,
            safe_details=AuditSafeDetails(
                result_count=len(items),
                detail_note="Super Admin listed group members",
            ),
        )
        return items, total_items

    async def add_group_member(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        group_id: UUID,
        user_id: UUID,
    ) -> GroupMemberRow:
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_GROUP_MEMBER_ADD",
            audit_service=self._audit,
            target_type=AuditTargetType.GROUP,
            target_id=group_id,
        )
        if actor.user_id is None:
            raise AppHttpError(status_code=401, code="UNAUTHORIZED", message="Unauthenticated")

        group = await self._groups.get_by_id(session, group_id)
        if group is None:
            raise _not_found("Group not found")

        user = await self._users.get_by_id(session, user_id)
        if user is None:
            raise _not_found("User not found")

        if await self._groups.get_membership(session, group_id=group_id, user_id=user_id):
            raise _conflict("CONFLICT", "User is already a member of this group.")

        membership = GroupMembershipORM(
            group_id=group.id,
            user_id=user.id,
            assigned_by=actor.user_id,
        )
        await self._groups.add_membership(session, membership)

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.GROUP_MEMBER_ADD,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.GROUP,
            target_id=group.id,
            secondary_target_id=user.id,
        )
        await session.commit()
        await session.refresh(membership)

        return GroupMemberRow(
            user_id=user.id,
            username=user.username,
            display_name=user.display_name,
            is_group_admin=(group.group_admin_user_id == user.id),
            assigned_at=membership.assigned_at,
        )

    async def remove_group_member(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        group_id: UUID,
        user_id: UUID,
    ) -> None:
        """Remove a user from a group while enforcing the Group Admin removal guard (409)."""
        await self._authz.require_super_admin(
            actor,
            denied_action="ADMIN_GROUP_MEMBER_REMOVE",
            audit_service=self._audit,
            target_type=AuditTargetType.GROUP,
            target_id=group_id,
        )

        group = await self._groups.get_by_id(session, group_id)
        if group is None:
            raise _not_found("Group not found")

        membership = await self._groups.get_membership(session, group_id=group_id, user_id=user_id)
        if membership is None:
            raise _not_found("Group membership not found")

        # Mandatory Group Admin removal guard (data-model.md 3.2): block until reassigned/cleared.
        if group.group_admin_user_id == user_id:
            await self._audit.record_and_commit(
                actor=actor,
                action_type=AuditActionType.GROUP_MEMBER_REMOVE,
                outcome=AuditOutcome.DENIED,
                reason_code="GROUP_ADMIN_REMOVAL_BLOCKED",
                target_type=AuditTargetType.GROUP,
                target_id=group.id,
                secondary_target_id=user_id,
                safe_details=AuditSafeDetails(http_status=409),
            )
            raise _conflict(
                "GROUP_ADMIN_REMOVAL_BLOCKED",
                "Cannot remove user from group while assigned as Group Admin; "
                "reassign or clear group_admin_user_id first.",
            )

        await self._groups.remove_membership(session, membership)

        await self._audit.record_in_transaction(
            session,
            actor=actor,
            action_type=AuditActionType.GROUP_MEMBER_REMOVE,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.GROUP,
            target_id=group.id,
            secondary_target_id=user_id,
        )
        await session.commit()

    # ------------------------------------------------------------------
    # Group Admin — View-Only Own-Group Member Inspection (FR-006)
    # ------------------------------------------------------------------
    async def list_group_members_for_group_admin(
        self,
        session: AsyncSession,
        actor: ActorContext,
        *,
        group_id: UUID,
        page: int,
        page_size: int,
    ) -> tuple[list[GroupMemberRow], int]:
        """Return view-only members strictly for the Group Admin's own administered group."""
        await self._authz.require_group_admin(
            actor,
            group_id=group_id,
            denied_action="GROUP_ADMIN_MEMBERS_LIST",
            audit_service=self._audit,
        )

        items, total_items = await self._groups.list_members_paginated(
            session,
            group_id=group_id,
            page=page,
            page_size=page_size,
        )

        # Fail-closed audit commit prior to returning member directory.
        await self._audit.record_and_commit(
            actor=actor,
            action_type=AuditActionType.GROUP_ACTIVITY_INSPECT,
            outcome=AuditOutcome.SUCCESS,
            reason_code="OK",
            target_type=AuditTargetType.GROUP,
            target_id=group_id,
            safe_details=AuditSafeDetails(
                result_count=len(items),
                detail_note="Group Admin viewed own group members",
            ),
        )
        return items, total_items
