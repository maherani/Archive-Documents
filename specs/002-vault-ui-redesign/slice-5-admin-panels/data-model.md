# Phase 1 Data, API & UI State Model: Slice 5 — Admin Panels (`GroupAdminPage` & `SuperAdminPage`)

**Feature**: `002-vault-ui-redesign` (Slice 5: Admin Panels — `GroupAdminPage` & `SuperAdminPage`) | **Date**: 2026-12-08

> **Scope Alignment (`Q1 = A`, `Q2 = A`, `Q3 = A`)**: This document defines (1) the minimal additive PostgreSQL migration and backend API contracts required to enforce rules `R1`–`R4` end-to-end while preserving 100% of the 63 existing backend tests unmodified, (2) the updated `frontend/src/api/client.ts` typed contracts, and (3) the pure validation/eligibility helpers and dark RTL component state models for `GroupAdminPage` and `SuperAdminPage`.

---

## 1. Database Migration & ORM Schema Update (`Q1 = A`)

### Alembic Migration: `backend/alembic/versions/0002_unique_group_admin_per_user.py`
- **Revision ID**: `0002_unique_group_admin_per_user`
- **Down Revision**: `0001_initial_core_vault`
- **Table Affected**: `public.groups` (zero new tables, zero column changes, zero changes to `audit_logs` triggers or least-privilege runtime role grants)
- **Upgrade DDL**:
  ```sql
  CREATE UNIQUE INDEX uq_groups_group_admin_user_id
      ON groups (group_admin_user_id)
      WHERE group_admin_user_id IS NOT NULL;
  ```
- **Downgrade DDL**:
  ```sql
  DROP INDEX IF EXISTS uq_groups_group_admin_user_id;
  ```
- **ORM Synchronization (`backend/app/infrastructure/db/orm_models.py`)**:
  - Add `__table_args__` on `GroupORM`:
    ```python
    __table_args__ = (
        Index(
            "uq_groups_group_admin_user_id",
            "group_admin_user_id",
            unique=True,
            postgresql_where=text("group_admin_user_id IS NOT NULL"),
        ),
    )
    ```
- **Invariant Enforced (`R4`)**: At most **1** row in `groups` may reference any given non-null `users.id` via `group_admin_user_id`. Any number of groups may hold `group_admin_user_id IS NULL`.

---

## 2. Backend API, Service & Error Contracts (`Q1 = A`, `Q2 = A`)

### A. Structured `R4` Conflict Error (`backend/app/api/errors.py`)
- **Exception Class**: `GroupAdminAlreadyAssignedError(AppHttpError)`
- **Response Schema**: `GroupAdminConflictErrorResponse(ErrorResponse)`
- **HTTP Status**: `409 Conflict`
- **JSON Payload**:
  ```json
  {
    "code": "GROUP_ADMIN_ALREADY_ASSIGNED",
    "message": "User is already assigned as Group Admin of another group.",
    "request_id": "<uuid>",
    "existing_group_id": "<uuid>",
    "existing_group_name": "گروه مالی"
  }
  ```
- **Fail-Closed Audit Record (on every `R4` denial — pre-check OR concurrent `IntegrityError`)**:
  - `action_type`: `AuditActionType.GROUP_ADMIN_ASSIGN`
  - `outcome`: `AuditOutcome.DENIED`
  - `reason_code`: `"GROUP_ADMIN_ALREADY_ASSIGNED"`
  - `target_type`: `AuditTargetType.GROUP`
  - `target_id`: `target_group_id` (or `None` during `POST /admin/groups` before creation)
  - `secondary_target_id`: `user_id`
  - `safe_details`: `AuditSafeDetails(http_status=409, detail_note="User already administers another group")`

### B. `R1`–`R4` Server Transition Matrix (`UserGroupService`)

| Operation | Endpoint | Preconditions / Guard | Success Result | Conflict / Denial Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **`R1` Remove Member** | `DELETE /api/v1/admin/groups/{group_id}/members/{user_id}` | Super Admin; group & membership exist; `group.group_admin_user_id != user_id` (`Q2 = A`) | `204 No Content`; `users` account intact (`0..N` remaining groups); dynamic folder access from this group revoked immediately; `GROUP_MEMBER_REMOVE` (`SUCCESS`) audited. | If `group.group_admin_user_id == user_id`: `409 GROUP_ADMIN_REMOVAL_BLOCKED` + `DENIED` audit log (unchanged `v0.1.0` guard). |
| **`R2` Add Member** | `POST /api/v1/admin/groups/{group_id}/members` | Super Admin; group & user exist; `(group_id, user_id)` not already enrolled | `201 Created` (`GroupMemberResponse`); dynamic folder access applies immediately; `GROUP_MEMBER_ADD` (`SUCCESS`) audited. | Already a member → `409 CONFLICT`. |
| **`R3` List Group Members (New Super Admin Endpoint)** | `GET /api/v1/admin/groups/{group_id}/members?page=&page_size=` (`include_in_schema=False` to preserve locked `v0.1.0` 30/37 OpenAPI test) | Super Admin (`403` for others); group exists (`404` if missing) | `200 OK` (`PaginatedGroupMembers`); fail-closed audit committed prior to response (`503 AUDIT_UNAVAILABLE` on audit failure). | Non-Super-Admin → `403 FORBIDDEN` + `AUTHZ_DENIED`; unknown group → `404 NOT_FOUND`. |
| **`R3` List Users With Group Summary (Additive on List Endpoint Only)** | `GET /api/v1/admin/users?page=&page_size=&search=` | Super Admin (`403` for others) | `200 OK` (`PaginatedAdminUsers` where each item is `AdminUserListItemResponse(UserResponse)` carrying `groups: list[CurrentUserGroupItem]`, fetched in 1 batched query). `POST/GET/PATCH /admin/users` keep exact 8-key `UserResponse`. | Non-Super-Admin → `403 FORBIDDEN` + `AUTHZ_DENIED`. |
| **`R4` Assign / Clear Group Admin** | `PUT /api/v1/admin/groups/{group_id}/admin` (`{ "user_id": UUID \| null }`) | Super Admin; group exists; if `user_id` non-null: user exists AND no *other* group has `group_admin_user_id == user_id` | `200 OK` (`GroupResponse`); auto-enrolls `(group_id, user_id)` if non-null & not yet member; idempotent if same user already administers this same group; if `null`, clears admin and releases user eligibility; `GROUP_ADMIN_ASSIGN` (`SUCCESS`) audited. | If `user_id` administers another group (pre-check or `uq_groups_group_admin_user_id` `IntegrityError`): rollback + fail-closed `DENIED` audit + `409 GROUP_ADMIN_ALREADY_ASSIGNED` with `existing_group_id` & `existing_group_name`. |
| **`R4` Create Group With Optional Admin** | `POST /api/v1/admin/groups` (`{ "name": str, "group_admin_user_id": UUID \| null }`) | Super Admin; unique normalized group name; if `group_admin_user_id` non-null: user exists AND administers no other group | `201 Created` (`GroupResponse`, exact 4 keys); auto-enrolls admin in `group_memberships`; `GROUP_CREATE` + `GROUP_ADMIN_ASSIGN` audited. | Duplicate normalized name → `409 CONFLICT`; admin already assigned to another group → `409 GROUP_ADMIN_ALREADY_ASSIGNED` + `DENIED` audit. |

---

## 3. Typed Frontend API Client Extensions (`frontend/src/api/client.ts`)

### Type Additions (Strictly Backward-Compatible)
- **`UserResponse`**: Add optional `groups?: MeGroupSummary[]` (optional so all 65 existing test fixtures remain valid unmodified).
- **`UserUpdateInput`**:
  ```ts
  export interface UserUpdateInput {
    display_name?: string;
    email?: string | null;
    is_active?: boolean;
    is_super_admin?: boolean;
  }
  ```
- **`AuditLogSearchParams`**:
  ```ts
  export interface AuditLogSearchParams {
    actor_user_id?: string;
    action_type?: string;
    target_type?: string;
    access_path?: "UI_API" | "PROGRAMMATIC_API" | "BACKGROUND_WORKER" | "";
    outcome?: "SUCCESS" | "DENIED" | "FAILED" | "";
    date_from?: string;
    date_to?: string;
    date_calendar?: CalendarKind;
    page?: number;
    page_size?: number;
  }
  ```
- **`ApiClientError`**:
  - Add optional readonly fields: `existingGroupId?: string` and `existingGroupName?: string` populated from `RawErrorPayload` (`existing_group_id`, `existing_group_name`).
  - Add dedicated Persian `persianMessage` mappings:
    - `409` + `code === "GROUP_ADMIN_ALREADY_ASSIGNED"`:
      - With `existingGroupName`: `` `این کاربر هم‌اکنون مدیر گروه «${this.existingGroupName}» است؛ هر کاربر حداکثر می‌تواند مدیر یک گروه باشد.` ``
      - Fallback: `"این کاربر هم‌اکنون مدیر یک گروه دیگر است؛ هر کاربر حداکثر می‌تواند مدیر یک گروه باشد."`
    - `409` + `code === "GROUP_ADMIN_REMOVAL_BLOCKED"`:
      - `"امکان حذف مدیر فعلی گروه وجود ندارد. ابتدا مدیریت گروه را لغو یا به عضو دیگری واگذار کنید، سپس کاربر را از گروه حذف نمایید."`

### Client Method Fixes & Additions on `ArchiveApiClient`
| Method | HTTP Contract | Change Type |
| :--- | :--- | :--- |
| `assignGroupAdmin(groupId, userId)` | `PUT /api/v1/admin/groups/{groupId}/admin` body `{ user_id: userId }` | **Bug Fix** (`group_admin_user_id` → `user_id`) |
| `listAdminGroupMembers(groupId, params?)` | `GET /api/v1/admin/groups/{groupId}/members?page=&page_size=` | **Extended** (pagination query params) |
| `listUsers(params?)` | `GET /api/v1/admin/users?page=&page_size=&search=` | **Extended** (`search` query param) |
| `updateUser(userId, payload)` | `PATCH /api/v1/admin/users/{userId}` | **Added** (maps to existing `v0.1.0` endpoint) |
| `updateGroup(groupId, payload)` | `PATCH /api/v1/admin/groups/{groupId}` | **Added** (maps to existing `v0.1.0` endpoint) |
| `listAdminAuditLogs(params?)` | `GET /api/v1/admin/audit-logs?...` | **Extended** (`access_path`, `date_from`, `date_to`, `date_calendar`, `actor_user_id`, `target_type`) |

---

## 4. Pure Frontend Helper Module (`frontend/src/utils/adminPanelHelpers.ts`)

1. **Exclusive Group Admin Eligibility (`R4`)**:
   - `buildGroupAdminOccupancyMap(groups: readonly GroupResponse[]): Map<string, GroupResponse>`
     - Maps `user_id -> GroupResponse` for every group where `group.group_admin_user_id !== null`.
   - `evaluateGroupAdminEligibility(userId: string, targetGroupId: string | null, occupancy: ReadonlyMap<string, GroupResponse>): { eligible: true } | { eligible: false; existingGroup: GroupResponse; reason: string }`
     - Returns `eligible: true` if user administers no group OR administers `targetGroupId` itself.
     - Returns `eligible: false` with `existingGroup` and exact Persian explanation (`این کاربر هم‌اکنون مدیر گروه «{existingGroup.name}» است؛ هر کاربر حداکثر می‌تواند مدیر یک گروه باشد.`) if user administers a different group.
2. **Group Membership & `R2` Eligible Non-Members**:
   - `filterEligibleUsersToAdd(users: readonly UserResponse[], currentMembers: readonly GroupMemberResponse[]): UserResponse[]`
     - Excludes users already present in `currentMembers` (preventing duplicate `R2` addition clutter).
   - `deriveUserGroupSummary(user: UserResponse, groups: readonly GroupResponse[]): { administeredGroup: GroupResponse | null; memberGroups: MeGroupSummary[] }`
     - Uses `user.groups` returned by `GET /api/v1/admin/users` (falling back safely to `groups` lookup if a partial test mock omits `user.groups`).
3. **Audit Log Jalali Filter Validation**:
   - `validateAuditDateFilters(dateFrom: string, dateTo: string)` — delegates to `validateJalaliDateRange` (`utils/jalali.ts`), rejecting non-leap `1402/12/30` and inverted ranges (`dateFrom > dateTo`) with clear Persian errors and `0` network calls.
4. **Canonical Persian Label & Semantic Badge Maps**:
   - `REQUEST_STATUS_META`: `PENDING` (amber), `APPROVED` (green), `REJECTED` (red)
   - `AUDIT_OUTCOME_META`: `SUCCESS` («موفق» green), `DENIED` («مسدود/ردشده» amber), `FAILED` («ناموفق» red)
   - `ACCESS_PATH_LABELS`: `UI_API` («رابط کاربری»), `PROGRAMMATIC_API` («رابط برنامه‌نویسی»), `BACKGROUND_WORKER` («پردازش پس‌زمینه»)
   - `EFFECTIVE_PERMISSION_META`: `READ` (muted/slate), `WRITE` (info/sky), `ADMIN` (success/green)
   - `GROUP_ADMIN_REMOVAL_GUIDANCE`: `"ابتدا مدیریت گروه را لغو یا به عضو دیگری واگذار کنید، سپس کاربر را از گروه حذف نمایید."`
5. **Safe Error & `401` Resolution**:
   - Reuses `isUnauthorizedError` from `modalValidation.ts` and never leaks raw exception strings or tokens.

---

## 5. Component & Page State Contracts

### A. `LegacyAdminShellWrapper.tsx` (Dark Surface Conversion — Backward Compatible)
- Retains exact `LegacyAdminShellWrapperProps`, `data-testid="legacy-admin-shell-wrapper"`, and `bg-[var(--vault-surface-primary)]` outer container.
- Replaces inner `bg-slate-50 p-4 text-slate-900` with `min-w-0 text-[var(--vault-workspace-text-primary)]` so admin panels sit seamlessly inside the `#0E1116` dark surface with zero light-mode remnants.

### B. `GroupAdminPage.tsx` (`Q3 = A`)
- **Props**: `{ client: ArchiveApiClient; me: MeResponse; onUnauthorized?: (persianMessage?: string) => void }`
- **Key State**:
  - `selectedGroupId`: initialized to `administeredGroups[0]?.id ?? me.administered_group_ids[0] ?? ""`
  - `activeView`: `"workspace" | "members" | "activity"` (note: the switcher renders accessible `<button type="button">` items including **«پوشه‌ها و درخواست‌ها»**, **«اعضای گروه (فقط‌خواندنی)»**, and **«گزارش فعالیت و اسناد گروه»** so `vault_panel.test.tsx:231` and `vault_workspace_shell.test.tsx:1017` remain 100% green unmodified!)
  - `selectedFolderId`: tracks which authorized folder is active in the two-column workspace so the companion Member Access Matrix displays each group member's effective permission (`READ` / `WRITE` / `ADMIN`) on that folder
  - `showRequestModal: boolean`: toggles `DarkModalShell`-powered `GroupFolderRequestModal` (`POST /api/v1/folder-requests`)
  - `loadSeqRef: useRef<number>(0)`: monotonic stale-response guard
  - 4 operational states (`loading` dark skeleton shimmer, normal dark cards/tables, Persian empty state, dark `role="alert"` error with «تلاش مجدد»)

### C. `SuperAdminPage.tsx` (`Q3 = A`)
- **Props**: `{ client: ArchiveApiClient; onUnauthorized?: (persianMessage?: string) => void }`
- **Key State**:
  - `activeTab`: `"users" | "groups" | "audit" | "governance"` mapped to 4 `role="tab"` dark `Underline` buttons:
    1. **«کاربران سامانه»** (`users`)
    2. **«گروه‌ها و اعضا»** (`groups`)
    3. **«گزارش‌های ممیزی»** (`audit` — strictly Append-Only, zero edit/delete controls)
    4. **«پوشه‌ها، مجوزها و درخواست‌ها»** (`governance`)
  - **Tab 1 (`SuperAdminUsersTab.tsx`)**: `userSearch`, `usersPage`, `showCreateUserModal` (`DarkModalShell`), `editingUser` (`DarkModalShell` for `PATCH /admin/users/{id}`).
  - **Tab 2 (`SuperAdminGroupsTab.tsx`)**: `selectedGroupId`, `groupMembers` + `membersLoading` + `membersError` (guarded by `membersSeqRef`), `showCreateGroupModal` (`DarkModalShell` with `R4` eligibility blocking), `renamingGroup` (`DarkModalShell`), `addMemberUserId` (`R2`), `assignAdminUserId` (`R4` blocked options with Persian reason), `clearAdmin` action, and per-member `removeMember` (`R1` with `Q2 = A` guidance banner when `is_group_admin === true`). Zero move/transfer UI state or controls exist.
  - **Tab 3 (`SuperAdminAuditTab.tsx`)**: `actionTypeFilter`, `outcomeFilter`, `accessPathFilter`, `dateFrom`, `dateTo` (`DarkJalaliDateInput`), `auditPage`, `auditLogs`, `auditPagination`, explicit Append-Only badge, zero mutation controls.
  - **Tab 4 (`SuperAdminGovernanceTab.tsx`)**: `showCreateFolderModal` (`DarkModalShell`), `editingFolder` (`DarkModalShell` rename/move), `permFolderId` + `folderPermissions` (`GET/PUT/DELETE /admin/folders/{id}/permissions/{gid}`), `requests` approval/rejection inline controls (`adjustedNames`, `decisionReasons`), and single-document move (`PATCH /admin/documents/{id}/move`).
- **Single-Orange-CTA Invariant**: Each of the 4 tabs renders at most **1** `.vault-cta-orange` button (`+ ایجاد کاربر جدید` on Tab 1, `+ ایجاد گروه جدید` on Tab 2, `اعمال فیلتر` on Tab 3, `+ ایجاد پوشه مستقیم` on Tab 4); every open `DarkModalShell` renders strictly **1** `.vault-cta-orange` submit CTA inside its sticky footer.
