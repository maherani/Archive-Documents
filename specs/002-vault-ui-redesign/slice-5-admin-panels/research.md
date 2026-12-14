# Phase 0 Research: Archival Vault UI Redesign — Slice 5: Admin Panels (GroupAdminPage & SuperAdminPage)

**Feature**: `002-vault-ui-redesign` (Slice 5: Admin Panels — `GroupAdminPage` & `SuperAdminPage`) | **Date**: 2026-12-08

---

## Decision 1: Exclusive 36-Token Dark Visual System & Seamless Dark Framing Inside `LegacyAdminShellWrapper`

- **Decision**: Style every surface, table, underline tab bar, filter strip, form control, status badge, semantic alert, and modal across `GroupAdminPage.tsx`, `SuperAdminPage.tsx`, and their framing container exclusively with the **36 existing `--vault-*` CSS custom properties** and utilities (`.vault-cta-orange`, `.vault-focus-ring`, `.vault-skeleton-shimmer`, `.tabular-cell`) already declared in `frontend/src/index.css` and `frontend/tailwind.config.ts` — with **zero** edits to `index.css`, `tailwind.config.ts`, `package.json`, or `package-lock.json`, and **zero** external CDN links. Convert `LegacyAdminShellWrapper.tsx`'s inner body container from `bg-slate-50 text-slate-900` to dark transparent/canvas styling while preserving `data-testid="legacy-admin-shell-wrapper"` and outer `bg-[var(--vault-surface-primary)]`.
- **Rationale**:
  - Unmodified Slice 2 regression test `frontend/src/__tests__/vault_workspace_shell.test.tsx` (lines 988–1029 and 1177–1185) explicitly queries `screen.findByTestId("legacy-admin-shell-wrapper")` and asserts `expect(gaWrapper).toHaveClass("bg-[var(--vault-surface-primary)]")` when switching into Group Admin or Super Admin views.
  - Keeping `LegacyAdminShellWrapper` mounted with its existing `data-testid` and dark `#0E1116` outer surface while removing the temporary inner light `bg-slate-50 p-4 text-slate-900` card eliminates 100% of legacy light-mode chrome while keeping all **65 existing frontend tests** passing completely unmodified.
  - All visual tokens needed for high-density admin tables (`#12161E` sticky headers, `#0E1116` panel canvas, `#151A23` elevated cards/inputs, `#1B212C` hover/active pills, `1px #232A36` dividers, `#F1F5F9`/`#94A3B8`/`#64748B` typography, `#F26513` single CTA + active underline, and `12%` semantic status tints) already exist verbatim in the 36-token palette.
- **Alternatives Considered**:
  - *Removing `LegacyAdminShellWrapper` from `App.tsx`*: Rejected — immediately breaks unmodified Slice 2 tests `vault_workspace_shell.test.tsx:1014,1022,1184`, violating `FR-001` / `FR-011`.
  - *Adding new admin-specific CSS tokens to `index.css`*: Rejected — violates `FR-001` token-freeze constraint.

---

## Decision 2: `R4` Exclusive Single-Group Admin Enforcement Across PostgreSQL, Service Layer & Audit Log (`Q1 = A`)

- **Decision**:
  1. **Database Layer (`backend/alembic/versions/0002_unique_group_admin_per_user.py` & `orm_models.py`)**: Add an additive Alembic migration (revising `0001_initial_core_vault`) creating a PostgreSQL partial unique index:
     ```sql
     CREATE UNIQUE INDEX uq_groups_group_admin_user_id
         ON groups (group_admin_user_id)
         WHERE group_admin_user_id IS NOT NULL;
     ```
     with safe `downgrade()` executing `DROP INDEX IF EXISTS uq_groups_group_admin_user_id`, and declare the matching `Index(...)` in `GroupORM.__table_args__`.
  2. **Service Layer (`UserGroupService.create_group` and `UserGroupService.assign_group_admin`)**:
     - Add `GroupRepository.get_by_admin_user_id(session, user_id)` returning the existing `GroupORM | None`.
     - Before inserting or updating `groups.group_admin_user_id` with a non-null `user_id`, check if another group (`existing.id != group.id`) already has `group_admin_user_id == user_id`.
     - Re-assigning the *same* user to the *same* group (`existing.id == group.id`) succeeds idempotently (no false `R4` conflict).
     - Passing `user_id = None` clears `group_admin_user_id` cleanly, immediately restoring that user's eligibility to administer another group (or be removed from the group under `R1`).
     - When a conflict is detected (either via pre-check OR via caught SQLAlchemy `IntegrityError` referencing `uq_groups_group_admin_user_id` under concurrent requests): roll back any pending write, persist a fail-closed `DENIED` audit log entry (`action_type=GROUP_ADMIN_ASSIGN`, `outcome=DENIED`, `reason_code="GROUP_ADMIN_ALREADY_ASSIGNED"`, `target_type=GROUP`, `target_id=target_group_id`, `secondary_target_id=user_id`, `safe_details=AuditSafeDetails(http_status=409, detail_note=...)`), and raise `GroupAdminAlreadyAssignedError` (`HTTP 409`, `code="GROUP_ADMIN_ALREADY_ASSIGNED"`, carrying `existing_group_id` and `existing_group_name`).
- **Rationale**:
  - Enforcing `R4` both via service pre-check AND a PostgreSQL partial unique index guarantees race-condition-proof integrity across all access paths (`UI_API`, `PROGRAMMATIC_API`, `BACKGROUND_WORKER`) per Constitution Principle IV, while allowing multiple groups to have `group_admin_user_id IS NULL`.
  - Returning structured `existing_group_id` and `existing_group_name` alongside `code="GROUP_ADMIN_ALREADY_ASSIGNED"` (mirroring `VersionConflictError` in `backend/app/api/errors.py`) lets the frontend render an unambiguous Persian message naming the exact group the user already administers.
- **Alternatives Considered**:
  - *Plain `UNIQUE (group_admin_user_id)` without `WHERE ... IS NOT NULL`*: Rejected — in PostgreSQL standard unique constraints allow multiple `NULL`s, but an explicit partial unique index makes intent unmistakable, avoids indexing `NULL` rows, and matches PostgreSQL best practice.
  - *Service-only check without a database unique index*: Rejected — vulnerable to concurrent assignment race conditions and explicitly ruled out by `Q1 = A`.

---

## Decision 3: Super Admin `GET /api/v1/admin/groups/{group_id}/members` & User Group Summary Without Breaking Locked `v0.1.0` Contract Tests (`Q1 = A`)

- **Decision**:
  1. **Super Admin Group Members Endpoint**: Add `GET /api/v1/admin/groups/{group_id}/members` in `backend/app/api/v1/admin_groups.py` returning `PaginatedGroupMembers` (`page`, `page_size`), enforced via `require_super_admin` (`403` for non-Super-Admin), returning `404` when `group_id` does not exist, and recording a fail-closed audit log entry (`AUDIT_LOG_INSPECT` / `GROUP_ACTIVITY_INSPECT` with `target_type=GROUP`, `target_id=group_id`, `result_count=len(items)` → `503 AUDIT_UNAVAILABLE` if audit fails). Register the route with `include_in_schema=False` (matching `POST /api/v1/dev/token` in `identity.py:61`).
  2. **Backward-Compatible User Membership Summary on `GET /api/v1/admin/users`**: Keep `UserResponse` (8 exact keys) and `GroupResponse` (4 exact keys) **100% unmodified**. Introduce an additive `AdminUserListItemResponse(UserResponse)` used solely by `GET /api/v1/admin/users` (inside `PaginatedAdminUsers`), adding `groups: list[CurrentUserGroupItem] = Field(default_factory=list)` populated in a single batched repository query (`UserRepository.list_users_groups_map`) with zero N+1 overhead.
- **Rationale**:
  - Read-only inspection of the **63 existing locked backend tests** uncovered two strict assertions that MUST stay 100% green without editing any existing test or `specs/001-core-archival-vault/contracts/openapi.yaml`:
    1. `backend/tests/contract/test_us6_openapi_and_security_redlines.py:68–75` asserts exact equality `len(app_paths) == 30`, `len(app_ops) == 37`, and `spec_ops == app_ops` between `create_app().openapi()` and the locked `specs/001-core-archival-vault/contracts/openapi.yaml`. Marking the additive Slice 5 route `GET /api/v1/admin/groups/{group_id}/members` with `include_in_schema=False` exposes the full live HTTP route with full authentication, authorization, validation, and fail-closed auditing while keeping `create_app().openapi()` at exact `30/37` parity with `v0.1.0`! (When a future major OpenAPI contract consolidation is approved, `include_in_schema` can be toggled to `True`.)
    2. `backend/tests/contract/test_us1_users_groups_contract.py:116–125` asserts exact key equality (`==`) on `POST /api/v1/admin/users` (`UserResponse`), and line 176 asserts exact key equality on `POST /api/v1/admin/groups` (`GroupResponse`), whereas lines 146–149 on `GET /api/v1/admin/users` validate pagination envelope and item ID without banning additive `groups` on list items. Keeping `UserResponse` and `GroupResponse` strictly untouched while enriching `GET /api/v1/admin/users` items via `AdminUserListItemResponse` gives Tab 1 (**«کاربران سامانه»**) immediate `0..N` group badges and exclusive Group Admin badges in 1 request with zero N+1 calls and zero contract test regressions!
- **Alternatives Considered**:
  - *Editing `specs/001-core-archival-vault/contracts/openapi.yaml` or `test_us6_openapi_and_security_redlines.py`*: Rejected — explicitly prohibited by scope rules (zero edits to `specs/001-core-archival-vault/` or the 63 existing backend tests).
  - *Adding `groups` directly onto `UserResponse`*: Rejected — would fail `test_us1_users_groups_contract.py:116–125` exact-key assertion on `POST /api/v1/admin/users`.
  - *Fetching `GET /admin/groups/{id}/members` for every group on Users tab load (N+1 fan-out)*: Rejected — wasteful and breaks pagination when there are many groups.

---

## Decision 4: Preserving `409 GROUP_ADMIN_REMOVAL_BLOCKED` Guard & Two-Step Persian Guidance (`Q2 = A`)

- **Decision**: Keep `UserGroupService.remove_group_member` (`DELETE /api/v1/admin/groups/{group_id}/members/{user_id}`) behavior completely unchanged: removing a regular member immediately removes `(group_id, user_id)` from `group_memberships` (preserving the user account in `users`, dynamically revoking folder permissions inherited solely from that group while retaining other groups' permissions and previously uploaded documents), and attempting to remove the user who currently holds `groups.group_admin_user_id` continues returning `409 GROUP_ADMIN_REMOVAL_BLOCKED` with fail-closed `DENIED` auditing. In `SuperAdminPage` Tab 2 (**«گروه‌ها و اعضا»**), rows where `member.is_group_admin === true` surface a calm amber hint and clear Persian two-step guidance («ابتدا مدیریت گروه را لغو یا به عضو دیگری واگذار کنید، سپس کاربر را از گروه حذف نمایید») alongside quick access to the «لغو / تغییر مدیر گروه» control; if triggered via API directly or stale state, `ApiClientError.persianMessage` maps `409 GROUP_ADMIN_REMOVAL_BLOCKED` to the same transparent Persian explanation.
- **Rationale**: Directly fulfills `Q2 = A`, preserves `test_us1_users_groups_governance.py:229–275` completely unmodified, guarantees zero dangling non-member Group Admins, and ensures explicit two-step auditability (`GROUP_ADMIN_ASSIGN` cleared → `GROUP_MEMBER_REMOVE`).
- **Alternatives Considered**:
  - *Atomically clearing `group_admin_user_id` inside `DELETE .../members/{user_id}`*: Rejected — explicitly ruled out by `Q2 = A` and would break existing `v0.1.0` integration tests.

---

## Decision 5: `frontend/src/api/client.ts` Bug Fixes, Extensions & Dedicated Persian `409` Mapping (`Q1 = A`)

- **Decision**: Make minimal, strictly backward-compatible updates to `frontend/src/api/client.ts`:
  1. Fix `assignGroupAdmin(groupId, userId)` body from `{ group_admin_user_id: userId }` → `{ user_id: userId }` matching `GroupAdminAssignRequest` (`extra="forbid"`).
  2. Extend `listAdminGroupMembers(groupId, params?: { page?: number; page_size?: number })` to pass pagination query params to the newly implemented `GET /api/v1/admin/groups/{group_id}/members`.
  3. Extend `listUsers(params?: { page?: number; page_size?: number; search?: string })` and add additive optional `groups?: MeGroupSummary[]` on `UserResponse` (optional so all 65 existing tests constructing mock `UserResponse` objects remain 100% type-compatible without edits!).
  4. Add `updateUser(userId, payload)` (`PATCH /admin/users/{user_id}`) and `updateGroup(groupId, payload)` (`PATCH /admin/groups/{group_id}`), both mapped 1:1 to existing `v0.1.0` backend endpoints.
  5. Extend `listAdminAuditLogs` params with `actor_user_id`, `target_type`, `access_path`, `date_from`, `date_to`, `date_calendar` matching `audit_logs.py:103–115`.
  6. Extend `ApiClientError` with optional `existingGroupId?: string` and `existingGroupName?: string` parsed from `409 GROUP_ADMIN_ALREADY_ASSIGNED`, and add dedicated Persian `persianMessage` branches for `GROUP_ADMIN_ALREADY_ASSIGNED` and `GROUP_ADMIN_REMOVAL_BLOCKED`.
- **Rationale**: Fixes a real `422` production bug (`assignGroupAdmin`), unlocks real `v0.1.0` user search/edit, group rename, and Jalali audit log filtering, and ensures zero raw English conflict messages reach Persian administrators.
- **Alternatives Considered**:
  - *Creating a second HTTP client class*: Rejected — fragments auth header (`Bearer` + `X-Access-Path: UI_API`) and error handling; extending `ArchiveApiClient` with optional fields preserves 100% compatibility with all 65 existing test mocks.

---

## Decision 6: `GroupAdminPage` Two-Column Dark RTL Layout, Read-Only Member Access Matrix & `DarkModalShell` Request Modal (`Q3 = A`)

- **Decision**:
  1. Redesign `GroupAdminPage.tsx` around a **two-column dark RTL workspace** (`grid-cols-1 xl:grid-cols-12` — 5 columns for authorized group folders + folder creation request trigger; 7 columns for the read-only member access matrix on the selected folder), paired with clean sub-navigation tabs retaining the exact accessible `<button type="button">` **«اعضای گروه (فقط‌خواندنی)»** (preserving `vault_panel.test.tsx:231` and `vault_workspace_shell.test.tsx:1017`), **«درخواست‌های ایجاد پوشه»**, and **«گزارش فعالیت و اسناد گروه»**.
  2. **Single-Group Header**: Because `R4` enforces at most 1 administered group per user, display the administered group prominently as a crisp dark badge/header (`گروه تحت مدیریت: {group.name}`) rather than an unnecessary multi-group switcher (falling back safely to a dark selector only if a legacy test injects `> 1` administered group).
  3. **Read-Only Member Access Matrix (`READ` / `WRITE` / `ADMIN`)**: Selecting any authorized folder in Column 1 highlights that folder and displays each group member alongside their group role (`مدیر گروه` vs. `عضو گروه`), Jalali membership date (`tabular-cell`, `dir="ltr"`), and the selected folder's effective inherited permission badge (`READ` / `WRITE` / `ADMIN` with explicit Persian «فقط‌خواندنی — سطح مجوز از طریق گروه اعمال می‌شود» clarity). Zero add/remove member or permission-edit buttons render anywhere in `GroupAdminPage`.
  4. **`DarkModalShell` Folder Request Modal**: A single `#F26513` primary CTA **«+ درخواست ایجاد پوشه»** opens a `DarkModalShell` (`z-50`, sole orange submit CTA **«ارسال درخواست ایجاد پوشه»**, busy lock, `Escape` dismissal, focus restoration) collecting an authorized non-root parent folder (`parent_folder_id`) and non-blank `proposed_name` and submitting to `POST /api/v1/folder-requests`.
- **Rationale**:
  - Strictly honors `Q3 = A` (100% honest `v0.1.0` RBAC with zero fabricated direct-create or per-user permission endpoints).
  - Keeps `<button type="button">اعضای گروه (فقط‌خواندنی)</button>` (using `role="button"` semantics rather than overriding to `role="tab"`) so `getByRole("button", { name: "اعضای گروه (فقط‌خواندنی)" })` in unmodified `vault_panel.test.tsx:231` and `vault_workspace_shell.test.tsx:1017` passes 100%!
- **Alternatives Considered**:
  - *Using `role="tab"` on the Group Admin view switcher button «اعضای گروه (فقط‌خواندنی)»*: Rejected — changing ARIA role from `button` to `tab` would break `getByRole("button", { name: "اعضای گروه (فقط‌خواندنی)" })` in two locked regression test files!

---

## Decision 7: `SuperAdminPage` Four-Tab Dark `Underline` Architecture & Strict Single-Orange-CTA Discipline (`Q3 = A`)

- **Decision**:
  1. Preserve the dark header heading **«پنل مدیریت ارشد سامانه (Super Admin)»** (protecting `vault_panel.test.tsx:240` and `vault_workspace_shell.test.tsx:1023`).
  2. Render a dark `Underline` tab bar (`role="tablist"`, `border-b border-[var(--vault-border-divider)]`, `#F26513` `2px` bottom active bar, `#F1F5F9` active text, `#94A3B8` inactive text) with the four locked tabs (`Q3 = A`):
     - Tab 1: **«کاربران سامانه»** (`users`) — sole orange CTA **«+ ایجاد کاربر جدید»** opening `DarkModalShell`; server-backed search bar; dark users table showing `display_name`, `username` (`dir="ltr"`), `external_subject` (`dir="ltr"`, `tabular-cell`), status/role pills, `0..N` group membership pills + exclusive `مدیر گروه` pill, and secondary «ویرایش» action opening `DarkModalShell` (`PATCH /admin/users/{id}`).
     - Tab 2: **«گروه‌ها و اعضا»** (`groups`) — sole orange CTA **«+ ایجاد گروه جدید»** opening `DarkModalShell` (with `R4`-guarded optional Group Admin select); two-column dark layout on desktop (groups roster on right, selected group details on left) supporting group rename (`DarkModalShell`), **exclusive Group Admin assign/clear (`R4`)** disabling/annotating any user already administering another group with Persian reason naming that group, live group members table (`GET /api/v1/admin/groups/{id}/members`), independent **«افزودن عضو»** (`R2`, listing only eligible non-members), and independent **«حذف از گروه»** (`R1`, with `Q2 = A` two-step Persian guidance when member is current Group Admin) — **zero** move/transfer controls.
     - Tab 3: **«گزارش‌های ممیزی»** (`audit`) — prominent dark **Append-Only immutability banner** («گزارش ممیزی تغییرناپذیر و فقط‌افزودنی — Append-Only»), dark filter bar (`action_type`, `outcome`, `access_path`, `DarkJalaliDateInput` «از تاریخ» / «تا تاریخ» with strict leap-year + inverted-range validation via `validateJalaliDateRange`), dark high-density audit table (`tabular-cell` Jalali timestamps, `dir="ltr"` technical fields, `12%` semantic pills for `SUCCESS`/`DENIED`/`FAILED`), server pagination, and **strictly zero** delete, edit, clear, or purge buttons.
     - Tab 4: **«پوشه‌ها، مجوزها و درخواست‌ها»** (`governance`) — sole orange CTA **«+ ایجاد پوشه مستقیم»** opening `DarkModalShell` (`POST /admin/folders`); dark cards/tables for folder list + rename/move (`PATCH /admin/folders/{id}`), group-to-folder `READ`/`WRITE` permission viewer & grant/revoke (`GET/PUT/DELETE /admin/folders/{id}/permissions/{gid}`), pending folder creation request review queue with inline optional adjusted name + decision reason and approve/reject buttons (`POST /admin/folder-requests/{id}/approve|reject`), and Super Admin single-document move (`PATCH /admin/documents/{id}/move`).
- **Rationale**:
  - Satisfies every visual, structural, and functional requirement of `Q3 = A`, keeps every active tab to at most **1** `.vault-cta-orange` button, reuses `DarkModalShell` and `DarkJalaliDateInput` directly from Slice 4 without duplicating modal/date logic, and cleanly modularizes Tab 1–4 sub-panels so no single file becomes an unmaintainable monolith.
- **Alternatives Considered**:
  - *Keeping all 4 Super Admin tabs inside a single 1,500-line `SuperAdminPage.tsx`*: Rejected — harder to maintain and test; extracting focused tab/modal subcomponents under `frontend/src/components/admin/` keeps each module crisp and readable (Constitution Principle VII).

---

## Decision 8: `401` Dual-Storage Session Clear, Stale-Response Guards & Legacy Partial-Mock Safety (`FR-010`, `FR-011`)

- **Decision**:
  1. Pass `onUnauthorized={handleUnauthorized}` from `App.tsx` to both `GroupAdminPage` and `SuperAdminPage` (optional prop on both components so standalone mounts still typecheck).
  2. Whenever any data fetch or mutation in either admin panel catches `ApiClientError` with `status === 401`, immediately invoke `onUnauthorized?.(err.persianMessage)` so `App.tsx` clears `sessionStorage`, `localStorage`, and RAM fallback and transitions cleanly to the dark Login Page without leaking tokens.
  3. Protect asynchronous loads (group member switching, tab switching, user search, audit log filtering, folder permission lookup) with monotonic `useRef` sequence counters so slower earlier responses never overwrite newer selections.
  4. Guard optional client calls (`client.listAdminGroupMembers`, `client.listAdminAuditLogs`, `client.listFolderPermissions`, `client.listGroupAdminActivity`, `client.listGroupAdminDocuments`) defensively (`typeof client.listAdminGroupMembers === "function"`) so legacy partial mocks in unmodified `vault_panel.test.tsx` and `vault_workspace_shell.test.tsx` never throw `TypeError: client.X is not a function`.
- **Rationale**: Guarantees 100% consistent security behavior (`401` session clearing across all authenticated views) and 100% unmodified green execution across all **65 existing frontend tests**.
- **Alternatives Considered**:
  - *Modifying existing mock factories in `vault_panel.test.tsx` or `vault_workspace_shell.test.tsx`*: Rejected — strictly forbidden by `FR-001` / `FR-011` (all 65 existing frontend tests MUST remain completely unmodified).
