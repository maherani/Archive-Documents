# Implementation Plan: Archival Vault UI Redesign — Slice 5: Admin Panels (GroupAdminPage & SuperAdminPage)

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

**Input**: Locked feature specification `specs/002-vault-ui-redesign/slice-5-admin-panels/spec.md` with finalized decisions **`Q1 = A`** (targeted, minimal backend + Alembic migration + `client.ts` + frontend parity updates enforcing `R1`–`R4`), **`Q2 = A`** (dynamic group-scoped folder permission revocation + preserved `409 GROUP_ADMIN_REMOVAL_BLOCKED` server guard paired with two-step Persian UI guidance), and **`Q3 = A`** (100% honest `v0.1.0` RBAC fidelity across a two-column dark RTL `GroupAdminPage` with `DarkModalShell` `POST /folder-requests` modal and a four-tab dark `Underline` `SuperAdminPage`), consuming exclusively the **36 existing `Vault Dark Tokens`**.

---

## Summary

Slice 5 of `002-vault-ui-redesign` completes the dark RTL archival redesign across both administration panels—**`GroupAdminPage.tsx`** and **`SuperAdminPage.tsx`**—while closing the real `v0.1.0` database, API, and client contract gaps required to enforce the **four definitive group membership and administration business rules (`R1`–`R4`)** both in the UI and on the server.

Key architectural pillars of Slice 5:

1. **PostgreSQL & Backend `R1`–`R4` Parity (`Q1 = A`, `Q2 = A`)**:
   - **Alembic Migration (`0002_unique_group_admin_per_user.py`)**: Adds partial unique index `uq_groups_group_admin_user_id` on `groups (group_admin_user_id) WHERE group_admin_user_id IS NOT NULL` (with safe `downgrade`), synchronized in `GroupORM.__table_args__`, guaranteeing `R4` (max `1` administered group per user) even under concurrent requests.
   - **Service, Error & Audit Enforcement (`user_group_service.py`, `errors.py`, `user_group_repo.py`)**: Enforces `R4` in both `create_group` and `assign_group_admin` (pre-check + `IntegrityError` fallback), returning structured `409 GROUP_ADMIN_ALREADY_ASSIGNED` (`existing_group_id`, `existing_group_name`) and recording fail-closed `DENIED` audit log entries; keeps `409 GROUP_ADMIN_REMOVAL_BLOCKED` (`Q2 = A`) untouched; adds Super Admin `GET /api/v1/admin/groups/{group_id}/members` (`include_in_schema=False` so locked `v0.1.0` 30/37 OpenAPI contract test stays 100% green unmodified) and additive batched group-membership summary (`groups`) on `GET /api/v1/admin/users` (preserving exact 8-key `UserResponse` and 4-key `GroupResponse` on create/get/patch).
2. **Typed Client Bug Fixes & Extensions (`frontend/src/api/client.ts`)**:
   - Fixes `assignGroupAdmin` payload bug (`{ group_admin_user_id }` → `{ user_id }`); wires pagination into `listAdminGroupMembers`, `?search=` into `listUsers`, `updateUser` (`PATCH /admin/users/{id}`), `updateGroup` (`PATCH /admin/groups/{id}`), and full Jalali/access-path filters into `listAdminAuditLogs`; maps `409 GROUP_ADMIN_ALREADY_ASSIGNED` (with existing group name) and `409 GROUP_ADMIN_REMOVAL_BLOCKED` to transparent Persian messages in `ApiClientError.persianMessage`.
3. **Dark RTL `GroupAdminPage.tsx` (`Q3 = A`)**:
   - Two-column dark RTL workspace centered on the Group Admin's single administered group (`R4`): Column 1 shows authorized folders (`READ` / `WRITE` / `ADMIN` badges, locked dark `SystemTagChips`) and the sole `#F26513` CTA **«+ درخواست ایجاد پوشه»** opening `DarkModalShell` (`POST /api/v1/folder-requests`); Column 2 shows the strictly read-only **member access matrix (`READ` / `WRITE` / `ADMIN`)** for the selected folder; paired with read-only request tracking, accessible `<button type="button">` **«اعضای گروه (فقط‌خواندنی)»** (protecting unmodified `vault_panel.test.tsx` & `vault_workspace_shell.test.tsx`), and group-scoped activity/document views.
4. **Four-Tab Dark `Underline` `SuperAdminPage.tsx` (`Q3 = A`)**:
   - Preserves heading **«پنل مدیریت ارشد سامانه (Super Admin)»** and organizes governance into four clean dark `Underline` tabs:
     1. **«کاربران سامانه»** (`SuperAdminUsersTab.tsx`): Server-backed search, `DarkModalShell` create/edit user (zero passwords), active/role toggles, and `0..N` group + exclusive Group Admin badges.
     2. **«گروه‌ها و اعضا»** (`SuperAdminGroupsTab.tsx`): `DarkModalShell` create/rename group, live group member list (`GET /admin/groups/{id}/members`), **independent add-member (`R2`)**, **independent remove-member (`R1`)** with `Q2 = A` two-step Persian guidance when member is Group Admin, and **exclusive single-group admin assign/clear (`R4`)** disabling users already administering another group with Persian reason naming that group — **zero** move/transfer flows.
     3. **«گزارش‌های ممیزی»** (`SuperAdminAuditTab.tsx`): Strictly **Append-Only** immutable audit log table (explicit Persian immutability notice, **zero** delete/edit/purge buttons), `DarkJalaliDateInput` date-range filter (strict leap-year validation), `action_type` / `outcome` / `access_path` filters, semantic `12%` pills, and server pagination.
     4. **«پوشه‌ها، مجوزها و درخواست‌ها»** (`SuperAdminGovernanceTab.tsx`): Dark RTL preservation of direct folder create/rename/move (`DarkModalShell`), group-to-folder `READ` / `WRITE` permission list/set/revoke, folder creation request approve (with optional adjusted name) / reject queue, and single-document move.
5. **Unified Dark Shell, `401` Dual-Storage Clear & 100% Non-Regression**:
   - Converts `LegacyAdminShellWrapper.tsx` inner surface to dark while preserving `data-testid="legacy-admin-shell-wrapper"` and `bg-[var(--vault-surface-primary)]`; wires `onUnauthorized` from `App.tsx` into both admin panels; enforces all 4 operational states (Normal, Dark `Skeleton Shimmer`, Persian Empty, `role="alert"` Error with Retry), stale-response guards, `320px` zero-overflow responsiveness, and keeps all **65 existing frontend tests** and **63 existing backend tests** passing completely unmodified.

---

## Locked Visual Design Mapping (Exclusive Consumption of 36 Existing `Vault Dark Tokens`)

All surfaces, borders, text hierarchy, underline tabs, tables, badges, filters, semantic alerts, and modals in Slice 5 consume **exclusively** the 36 existing CSS custom properties declared in `frontend/src/index.css` and `frontend/tailwind.config.ts` (**zero** edits to `index.css` or `tailwind.config.ts`):

| Slice 5 Visual Role | Locked Value | Existing CSS Custom Property (`--vault-*`) | Usage & Governance Rule |
| --- | --- | --- | --- |
| Workspace & Nested Inner Canvas | `#090B0F` | `--vault-workspace-canvas` | AppShell backdrop and subtle nested dark card insets |
| Admin Panel Primary Surface & Modal Body | `#0E1116` | `--vault-surface-primary` | `LegacyAdminShellWrapper`, `GroupAdminPage`, `SuperAdminPage` panels & `DarkModalShell` body |
| Sticky Table Headers, Modal Sticky Header/Footer | `#12161E` | `--vault-surface-table-header` | Pinned table `<thead>` & `DarkModalShell` header/footer bars |
| Elevated Cards, Inputs, Selects, Filter Bars, Secondary Buttons | `#151A23` | `--vault-surface-elevated` | Interactive inputs, group/folder list items, read-only info cards, secondary buttons |
| Active List Row, Selected Group/Folder, Hover States | `#1B212C` | `--vault-surface-active-pill` | Selected folder/group card highlight & secondary button hover |
| Hairline Borders, Tab Divider, Row Dividers | `#232A36` | `--vault-border-divider` | Crisp `1px` structural borders & horizontal row dividers (zero vertical column gridlines) |
| Primary Text (Headings, Names, Active Tab, Primary CTA Text) | `#F1F5F9` | `--vault-workspace-text-primary` | `WCAG AA+` primary legibility on dark surfaces |
| Secondary Text (Labels, Inactive Tabs, Metadata, Secondary Buttons) | `#94A3B8` | `--vault-workspace-text-secondary` | `WCAG AA` secondary hierarchy |
| Muted Text (Helper Notes, Empty Hints, Short IDs, Disabled Reasons) | `#64748B` | `--vault-workspace-text-muted` | Quiet helper copy & disabled `R4` eligibility annotations |
| Signature Orange Accent (Sole CTA per View/Modal, Active Tab Underline, Focus Ring) | `#F26513` / `#EA580C` / `rgba(242,101,19,0.10–0.12)` | `--vault-accent-orange-start`, `--vault-accent-orange-end`, `--vault-accent-orange-tint-10`, `--vault-accent-orange-tint-12` | Strictly **max 1** `.vault-cta-orange` button per active view/modal + `2px` active `Underline` tab bar + `.vault-focus-ring` |
| Semantic Success (`SUCCESS` Audit, `APPROVED` Request, Active User, `ADMIN` Badge, Notice Banner) | `#22C55E` / `rgba(34,197,94,0.12)` | `--vault-semantic-success`, `--vault-semantic-success-tint` | Positive badges & `role="status"` confirmation banners |
| Semantic Info (`WRITE` Access, Group Admin Role, Append-Only Badge, Super Admin Badge) | `#38BDF8` / `rgba(56,189,248,0.12)` | `--vault-semantic-info`, `--vault-semantic-info-tint` | Non-CTA informational & scope badges |
| Semantic Warning (`DENIED` Audit, `PENDING` Request, `Q2 = A` Group Admin Removal Guard Hint) | `#F59E0B` / `rgba(245,158,11,0.12)` | `--vault-semantic-warning`, `--vault-semantic-warning-tint` | Amber warning pills & two-step Group Admin removal guidance |
| Semantic Danger (`FAILED` Audit, `REJECTED` Request, Inactive User, `R1` Remove Action, Error Alerts) | `#EF4444` / `rgba(239,68,68,0.12)` / `#7F1D1D` / `#FCA5A5` | `--vault-semantic-danger`, `--vault-semantic-danger-tint`, `--vault-error-border`, `--vault-error-text` | Accessible dark `role="alert"` banners & non-orange destructive remove buttons |

### Locked Layout Geometry, Typography & Responsive Rules
- **100% Persian RTL & Offline Typography**: Native `dir="rtl"`, `lang="fa"`, self-hosted `@fontsource/vazirmatn` only; zero CDN requests.
- **Technical `tabular-nums` & LTR Isolation**: Apply `.tabular-cell` (`font-variant-numeric: tabular-nums`) on counts, UUID/short IDs, HTTP status/reason codes, and Jalali timestamps; isolate `username`, `external_subject`, `email`, `action_type`, `access_path`, and Jalali strings with explicit `dir="ltr"`.
- **Single-Orange-CTA Discipline**: Maximum **1** `.vault-cta-orange` (`data-primary-cta="true"`) button per active tab/view and strictly **1** inside any open `DarkModalShell` modal. Destructive actions («حذف از گروه», «لغو مجوز», «رد») use semantic `12%` danger styling—never orange.
- **Responsive Zero-Overflow Down to `320px`**: Desktop two-column layouts (`xl:grid-cols-12` / `lg:grid-cols-12`) collapse cleanly to single column on narrow screens; tables sit inside contained `overflow-x-auto` dark cards or stacked mobile cards (`min-w-0`, `truncate` with full `title` tooltips) guaranteeing zero page-level horizontal scrollbar from `1440px` down to `320px`.

---

## Technical Context

**Backend Language/Version**: Python `3.12`, FastAPI, Pydantic v2, SQLAlchemy `2.0` async (`asyncpg`), Alembic, PostgreSQL `16` (Migration vs. least-privilege Runtime DB role separation preserved untouched).

**Frontend Language/Version**: TypeScript `5.5.4` (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`), React `18.3.1`, Tailwind CSS `3.4.10`, Vite `5.4.2`, `@fontsource/vazirmatn` `^5.3.0` (bundled offline), `jalaali-js` `^1.2.8`.

**Dependencies**: **Zero** new Python packages and **zero** new `npm` packages (`backend/pyproject.toml`, `frontend/package.json`, `frontend/package-lock.json` remain 100% untouched).

**Testing**:
- Backend: `pytest` + `pytest-asyncio` + `httpx.AsyncClient` against live PostgreSQL `16` (preserving all **63 existing backend tests** unmodified + new dedicated `R1`–`R4` / Alembic integration test suite).
- Frontend: Vitest `2.0.5` + `@testing-library/react` `16.0.0` + `@testing-library/user-event` `14.5.2` + `jsdom` `24.1.1` (preserving all **65 existing frontend tests** unmodified + new `admin_panels_redesign.test.tsx` suite), plus `npm run typecheck` and offline `npm run build`.

**Constraints**:
- Zero edits to `deploy/`, `specs/001-core-archival-vault/`, closed Slice 1–4 documents, `frontend/src/index.css`, `frontend/tailwind.config.ts`, `frontend/package.json`, `frontend/package-lock.json`, `backend/pyproject.toml`, any of the **63 existing backend tests**, or any of the **65 existing frontend tests**.
- Zero third-party tool or platform references in any code, copy, or documentation.

---

## Constitution Check

*GATE: Evaluated pre-design and re-verified post-Phase 1 design against `.specify/memory/constitution.md` (`v1.1.0`).*

| Principle | Gate Requirement | Status | Verification Evidence |
| --- | --- | --- | --- |
| **I. Complete Architectural Independence** | 100% custom standalone archival core and UI built on open standards with zero dependency on external archiving platforms or third-party tools. | **PASS** | Custom FastAPI/SQLAlchemy/Alembic `R4` constraint + custom React/TypeScript/Tailwind dark admin panels reusing `DarkModalShell`, `DarkJalaliDateInput`, `SystemTagChips`, `ClassificationBadge`, and inline offline SVG icons. |
| **II. System Isolation, Contract Boundaries & Data Lifecycle Integrity** | Logical isolation of DB/runtime, formal contract boundaries, append-only audit log immutability, zero container/infrastructure drift. | **PASS** | `deploy/` untouched; PostgreSQL immutability trigger `trg_audit_logs_immutable` (`42501`) and Runtime DB `SELECT, INSERT`-only privileges untouched; Tab 3 renders strictly `Append-Only` audit logs with zero edit/delete controls; `0002_unique_group_admin_per_user.py` adds a single partial unique index with clean `downgrade()`. |
| **III. Standard, Stable & Lock-In-Free Stack** | Open-standard technologies with zero unnecessary libraries or bloat. | **PASS** | Adds **0** Python dependencies, **0** `npm` packages, **0** external CDN links, and **0** new CSS tokens (`index.css` and `tailwind.config.ts` untouched). |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Server-side RBAC, Default Deny, strict input validation, zero hardcoded secrets, fail-closed audit logging (`503 AUDIT_UNAVAILABLE`), safe `401` dual-storage clearing, zero sensitive token leakage. | **PASS** | `R4` enforced at PostgreSQL + `UserGroupService` + UI with fail-closed `DENIED` audit logging; `GET /admin/groups/{id}/members` enforces `require_super_admin` (`403`) + fail-closed audit; `GroupAdminPage` remains strictly read-only on members/activity/documents (`404` anti-leakage); zero local password inputs; `onUnauthorized` clears `sessionStorage`, `localStorage`, and RAM fallback on `401`. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | 100% traceability to locked `spec.md` (`FR-001`–`FR-012`, `SC-001`–`SC-006`, `Q1=A`, `Q2=A`, `Q3=A`); zero undocumented shortcuts or scope drift. | **PASS** | Every migration, route, error code, client method, tab, modal, and test case traces 1:1 to approved Slice 5 requirements; zero move/transfer user flows exist anywhere. |
| **VI. Incremental Execution & Mandatory Testing** | Scope-appropriate automated tests plus complete regression protection for all previously accepted capabilities. | **PASS** | Additive backend integration tests (`test_slice5_admin_group_rules.py`) + additive frontend tests (`admin_panels_redesign.test.tsx`) executed alongside all **63 unmodified backend tests** and all **65 unmodified frontend tests**. |
| **VII. Code Transparency & Synchronized Documentation** | Clean, modular, human-readable code with rationale comments for non-obvious constraints (`include_in_schema=False` parity note, `R4` `IntegrityError` handling, `button` role preservation for regression tests) and `PROJECT_STATE.md` sync at implementation commit. | **PASS** | Modular split across `adminPanelHelpers.ts` and focused sub-components under `frontend/src/components/admin/`; clear rationale documented in `research.md`, `data-model.md`, and code comments. |

**Gate Decision**: **PASSED** (both pre-design and post-Phase 1) — Zero Constitution violations; zero complexity waivers required.

---

## Architecture & Design Decisions

### 1. Backend & Database Layer Architecture (`Q1 = A`, `Q2 = A`)

```text
PostgreSQL 16 (Migration Role runs 0002_unique_group_admin_per_user.py)
  └── groups.group_admin_user_id -> partial unique index uq_groups_group_admin_user_id (WHERE group_admin_user_id IS NOT NULL)

backend/app/
  ├── infrastructure/db/orm_models.py               (Sync GroupORM.__table_args__ with uq_groups_group_admin_user_id)
  ├── infrastructure/db/repositories/user_group_repo.py
  │     ├── GroupRepository.get_by_admin_user_id(session, user_id) -> GroupORM | None
  │     └── UserRepository.list_users_groups_map(session, user_ids) -> dict[UUID, list[ActorGroupMembershipRow]]
  ├── api/errors.py                                 (GroupAdminAlreadyAssignedError + GroupAdminConflictErrorResponse -> 409)
  ├── application/user_group_service.py
  │     ├── _ensure_group_admin_available(...)      (R4 pre-check + fail-closed DENIED audit + 409 GROUP_ADMIN_ALREADY_ASSIGNED)
  │     ├── create_group / assign_group_admin       (R4 pre-check + IntegrityError race handler)
  │     ├── list_group_members_for_super_admin(...) (Super Admin paginated member listing + 404 group check + fail-closed audit)
  │     ├── list_users_with_groups(...)             (Paginated users + single batched membership map)
  │     └── remove_group_member(...)                (UNMODIFIED Q2=A 409 GROUP_ADMIN_REMOVAL_BLOCKED guard)
  └── api/v1/
        ├── schemas_identity_groups.py              (Keep UserResponse 8-key & GroupResponse 4-key untouched; add AdminUserListItemResponse + PaginatedAdminUsers)
        ├── admin_groups.py                         (Add GET /{group_id}/members with include_in_schema=False)
        └── admin_users.py                          (GET /admin/users returns PaginatedAdminUsers with batched groups[])
```

### 2. Frontend Component & Module Architecture (`Q3 = A`)

```text
App.tsx (Passes onUnauthorized={handleUnauthorized} to GroupAdminPage and SuperAdminPage)
  └── LegacyAdminShellWrapper.tsx (Retains data-testid="legacy-admin-shell-wrapper" & bg-[var(--vault-surface-primary)]; dark inner canvas)
        ├── GroupAdminPage.tsx (Dark RTL two-column layout + sub-views; preserves button «اعضای گروه (فقط‌خواندنی)»)
        │     ├── Column 1: Authorized Group Folders (READ/WRITE/ADMIN badges, dark SystemTagChips) + sole #F26513 CTA «+ درخواست ایجاد پوشه»
        │     ├── Column 2: Read-Only Member Access Matrix for Selected Folder (username, display_name, role, Jalali assigned_at, effective permission)
        │     ├── Folder Requests Status Table (PENDING / APPROVED / REJECTED semantic dark badges)
        │     ├── Group-Scoped Activity & Document Oversight Tables (dark ClassificationBadge & SystemTagChips)
        │     └── GroupFolderRequestModal (Reuses Slice 4 DarkModalShell -> POST /api/v1/folder-requests)
        │
        └── SuperAdminPage.tsx (Preserves heading «پنل مدیریت ارشد سامانه (Super Admin)» + 4-tab dark Underline bar)
              ├── components/admin/SuperAdminUsersTab.tsx       (Tab 1: «کاربران سامانه» — search, DarkModalShell create/edit user, 0..N group + admin badges)
              ├── components/admin/SuperAdminGroupsTab.tsx      (Tab 2: «گروه‌ها و اعضا» — DarkModalShell create/rename group, R1 remove + Q2=A hint, R2 add, R3 0..N, R4 UI+server block)
              ├── components/admin/SuperAdminAuditTab.tsx       (Tab 3: «گزارش‌های ممیزی» — strictly Append-Only, DarkJalaliDateInput range, zero edit/delete controls)
              ├── components/admin/SuperAdminGovernanceTab.tsx  (Tab 4: «پوشه‌ها، مجوزها و درخواست‌ها» — DarkModalShell folders, group-folder permissions, request review queue, document move)
              ├── components/admin/AdminUiPrimitives.tsx        (Shared dark Skeleton rows, Empty/Error cards, Pagination strip, Semantic badges)
              └── utils/adminPanelHelpers.ts                    (Pure R4 occupancy/eligibility helpers, R2 non-member filter, audit Jalali validation, Persian label maps)
```

---

## Exact Target File Impact Map

### New Files — Backend (`backend/`)
| File | Responsibility |
| --- | --- |
| `backend/alembic/versions/0002_unique_group_admin_per_user.py` | Additive Alembic migration creating PostgreSQL partial unique index `uq_groups_group_admin_user_id` on `groups (group_admin_user_id) WHERE group_admin_user_id IS NOT NULL` with safe `downgrade()`. |
| `backend/tests/integration/test_slice5_admin_group_rules.py` | Dedicated `pytest` integration & DB-constraint suite verifying `R1` (independent removal preserving account & `0..N` remaining groups + dynamic folder revocation), `R2` (independent addition), `R3` (`0..N` membership + `GET /admin/groups/{id}/members` + `GET /admin/users` group summary), `R4` (service + PostgreSQL unique index enforcement on `create_group` & `assign_group_admin`, idempotent same-group assign, clear-and-reassign, `409 GROUP_ADMIN_ALREADY_ASSIGNED` payload & `DENIED` audit log), and `Q2 = A` `409 GROUP_ADMIN_REMOVAL_BLOCKED`. |

### Modified Files — Backend (`backend/` — Strictly Minimal & Backward-Compatible)
| File | Exact Scope of Modification |
| --- | --- |
| `backend/app/infrastructure/db/orm_models.py` | Add matching partial unique `Index("uq_groups_group_admin_user_id", ...)` in `GroupORM.__table_args__`. |
| `backend/app/api/errors.py` | Add `GroupAdminConflictErrorResponse`, `GroupAdminAlreadyAssignedError`, and its FastAPI exception handler returning structured `409 GROUP_ADMIN_ALREADY_ASSIGNED` (`existing_group_id`, `existing_group_name`). |
| `backend/app/infrastructure/db/repositories/user_group_repo.py` | Add `GroupRepository.get_by_admin_user_id` and batched `UserRepository.list_users_groups_map` (zero N+1). |
| `backend/app/application/user_group_service.py` | Enforce `R4` (`_ensure_group_admin_available` + `IntegrityError` handling + fail-closed `DENIED` audit) in `create_group` and `assign_group_admin`; add `list_group_members_for_super_admin` and `list_users_with_groups`; keep `remove_group_member` `409 GROUP_ADMIN_REMOVAL_BLOCKED` guard untouched. |
| `backend/app/api/v1/schemas_identity_groups.py` | Keep `UserResponse` (8 keys) and `GroupResponse` (4 keys) untouched; add `AdminUserListItemResponse(UserResponse)` and `PaginatedAdminUsers`. |
| `backend/app/api/v1/admin_groups.py` | Add `GET /{group_id}/members` (`response_model=PaginatedGroupMembers`, `include_in_schema=False`) delegating to `list_group_members_for_super_admin`. |
| `backend/app/api/v1/admin_users.py` | Return `PaginatedAdminUsers` with batched `groups` summary from `GET /admin/users` while keeping `POST`/`GET {id}`/`PATCH {id}` on exact 8-key `UserResponse`. |

### New Files — Frontend (`frontend/src/`)
| File | Responsibility |
| --- | --- |
| `frontend/src/utils/adminPanelHelpers.ts` | Pure `R4` admin occupancy/eligibility evaluation, `R2` eligible non-member filtering, Jalali audit date filter validation, Persian status/outcome/permission label maps, and safe error/401 helpers. |
| `frontend/src/components/admin/AdminUiPrimitives.tsx` | Shared dark RTL admin UI primitives (dark `Skeleton Shimmer` rows, Empty state, `role="alert"` Error card with Retry, dark pagination bar, `READ`/`WRITE`/`ADMIN` & audit outcome semantic badges). |
| `frontend/src/components/admin/SuperAdminUsersTab.tsx` | Tab 1 (**«کاربران سامانه»**): search, `DarkModalShell` create/edit user (zero passwords), active/Super-Admin controls, and `0..N` group & exclusive admin pills. |
| `frontend/src/components/admin/SuperAdminGroupsTab.tsx` | Tab 2 (**«گروه‌ها و اعضا»**): `DarkModalShell` create/rename group, live group members list, independent `R2` add-member, independent `R1` remove-member with `Q2 = A` two-step Persian guidance, and `R4` UI-blocked + server-enforced exclusive Group Admin assign/clear (zero move/transfer controls). |
| `frontend/src/components/admin/SuperAdminAuditTab.tsx` | Tab 3 (**«گزارش‌های ممیزی»**): strictly Append-Only immutable audit log table with Persian immutability notice, `DarkJalaliDateInput` date-range filter, attribute filters, server pagination, and strictly zero delete/edit controls. |
| `frontend/src/components/admin/SuperAdminGovernanceTab.tsx` | Tab 4 (**«پوشه‌ها، مجوزها و درخواست‌ها»**): dark RTL direct folder create/rename/move (`DarkModalShell`), group-to-folder `READ`/`WRITE` permission matrix/grant/revoke, folder request approval (with optional adjusted name) & rejection queue, and single-document move. |
| `frontend/src/__tests__/admin_panels_redesign.test.tsx` | Dedicated Slice 5 automated Vitest/RTL test suite covering `adminPanelHelpers.ts`, `GroupAdminPage`, all 4 `SuperAdminPage` tabs, `R1`–`R4` UI + API behaviors, `Q2 = A` guard guidance, Append-Only audit log, 4 operational states, `401` dual-storage clearing, single-orange-CTA rule, zero legacy light classes, and `320px` overflow safety. |

### Modified Files — Frontend (`frontend/src/` — Strictly Minimal & Backward-Compatible)
| File | Exact Scope of Modification |
| --- | --- |
| `frontend/src/api/client.ts` | Fix `assignGroupAdmin` payload to `{ user_id }`; add optional `groups` on `UserResponse`, `existingGroupId`/`existingGroupName` and Persian `409` messages on `ApiClientError`; add `updateUser`, `updateGroup`; extend `listUsers(search)`, `listAdminGroupMembers(pagination)`, and `listAdminAuditLogs(jalali/access_path)`. |
| `frontend/src/components/WorkspaceIcons.tsx` | Additive offline inline SVG icons (e.g., `UserPlusIcon`, `TrashRemoveIcon`, `ShieldLockIcon`) only if needed; zero edits to existing icons. |
| `frontend/src/components/LegacyAdminShellWrapper.tsx` | Convert inner `bg-slate-50 text-slate-900` wrapper to seamless dark surface while preserving `data-testid="legacy-admin-shell-wrapper"` and `bg-[var(--vault-surface-primary)]`. |
| `frontend/src/pages/GroupAdminPage.tsx` | Full dark RTL two-column redesign with read-only member access matrix (`READ`/`WRITE`/`ADMIN`), `DarkModalShell` `POST /folder-requests` modal, group-scoped oversight, `onUnauthorized` wiring, 4 operational states, and preserved `<button type="button">اعضای گروه (فقط‌خواندنی)</button>`. |
| `frontend/src/pages/SuperAdminPage.tsx` | Full dark RTL four-tab `Underline` redesign orchestrating Tabs 1–4, preserving heading **«پنل مدیریت ارشد سامانه (Super Admin)»**, `onUnauthorized` wiring, stale-response guards, and partial-mock safety for unmodified legacy tests. |
| `frontend/src/App.tsx` | Pass `onUnauthorized={handleUnauthorized}` to `<SuperAdminPage>` and `<GroupAdminPage>` (2-line additive wiring; zero shell or auth behavior changes). |

### Strictly Locked / Untouched Files (Zero Modifications Permitted)
- `deploy/**` (`docker-compose.yml`, Dockerfiles, Nginx configs)
- `specs/001-core-archival-vault/**` (including locked `contracts/openapi.yaml`)
- Closed Slice 1–4 documents under `specs/002-vault-ui-redesign/`
- `backend/pyproject.toml`, `backend/alembic/versions/0001_initial_core_vault.py`, `backend/app/domain/authorization.py`, `backend/app/api/v1/group_admin.py`, `backend/app/api/v1/audit_logs.py`, `backend/app/api/v1/folders.py`, `backend/app/api/v1/folder_requests.py`, `backend/app/api/v1/permissions.py`, `backend/app/api/v1/documents.py`
- **All 63 existing backend tests** (`backend/tests/contract/*`, `backend/tests/integration/test_us*`, `backend/tests/unit/*`, `backend/tests/conftest.py`)
- `frontend/package.json`, `frontend/package-lock.json`
- `frontend/src/index.css`, `frontend/tailwind.config.ts`
- `frontend/src/main.tsx`, `frontend/src/auth/tokenStorage.ts`, `frontend/src/hooks/useMediaQuery.ts`
- `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/VaultPanelPage.tsx`
- `frontend/src/components/AppShell.tsx`, `SidebarNav.tsx`, `TopHeaderBar.tsx`, `MobileNavDrawer.tsx`, `BrandLogoSlot.tsx`, `VaultToolbar.tsx`, `VaultFilterBar.tsx`, `VaultDocumentsTable.tsx`, `DocumentInspectorDrawer.tsx`, `DocumentModals.tsx`, `DarkModalShell.tsx`, `DarkFileDropzone.tsx`, `DarkJalaliDateInput.tsx`, `ClassificationBadge.tsx`, `SystemTagChips.tsx`, `JalaliDateRangePicker.tsx`, `TabularDataGrid.tsx`
- `frontend/src/utils/jalali.ts`, `persian.ts`, `vaultPermissions.ts`, `inspectorFormatters.ts`, `modalValidation.ts`
- **All 6 existing frontend test files (`65` tests)**: `persian_jalali.test.ts` (`7`), `vault_panel.test.tsx` (`4`), `login_page.test.tsx` (`11`), `vault_workspace_shell.test.tsx` (`16`), `document_inspector_drawer.test.tsx` (`12`), `document_modals.test.tsx` (`15`).

---

## Testing & Verification Strategy

### 1. Backend Verification (`pytest` on Live PostgreSQL 16 + Alembic Upgrade/Downgrade)
- Run `alembic upgrade head` (applying `0002_unique_group_admin_per_user`), verify `alembic downgrade -1 && alembic upgrade head` cleanly drops and recreates `uq_groups_group_admin_user_id`.
- Execute **all 63 existing backend tests completely unmodified** (confirming `test_us6_openapi_and_security_redlines.py` 30/37 OpenAPI parity, `test_us1_users_groups_contract.py` exact key schemas, and `test_us1_users_groups_governance.py` `409 GROUP_ADMIN_REMOVAL_BLOCKED` guard all pass).
- Execute new `backend/tests/integration/test_slice5_admin_group_rules.py` verifying:
  - `R1` + `R2` + `R3`: Adding User U independently to Group A and Group B, listing members via `GET /api/v1/admin/groups/{id}/members` (`403` for non-Super-Admin, `404` for unknown group, `503` on audit fault), verifying `GET /api/v1/admin/users` includes `groups`, removing U from Group A (account preserved, Group B kept, Group A folder access revoked dynamically), and removing U from Group B (account preserved with `0` groups, Default Deny).
  - `R4`: Rejecting assignment of User U as Group Admin of Group B via both `POST /api/v1/admin/groups` and `PUT /api/v1/admin/groups/{B}/admin` with `409 GROUP_ADMIN_ALREADY_ASSIGNED` (`existing_group_id`, `existing_group_name`) + `DENIED` audit row; verifying direct DB violation of `uq_groups_group_admin_user_id` raises `IntegrityError`; verifying idempotent re-assign to Group A succeeds (`200`); verifying clearing Group A admin (`user_id: null`) unlocks assignment to Group B.
  - `Q2 = A`: Confirming `DELETE /api/v1/admin/groups/{A}/members/{U}` while U is Group Admin of A still returns `409 GROUP_ADMIN_REMOVAL_BLOCKED`.

### 2. Frontend Verification (`typecheck`, `vitest`, Offline `vite build`)
- `npm run typecheck` → `0` errors.
- `npm run test -- --run` → **65/65 unmodified existing tests** across all 6 existing test files + 100% of new `frontend/src/__tests__/admin_panels_redesign.test.tsx` tests covering:
  - Pure `adminPanelHelpers.ts` (`R4` occupancy & eligibility reasons, `R2` non-member filtering, Jalali leap-year & inverted audit date range blocking).
  - `GroupAdminPage`: dark two-column layout, zero legacy light classes, authorized folder selection updating the read-only member access matrix (`READ`/`WRITE`/`ADMIN`), `DarkModalShell` folder request submission (`POST /folder-requests`, busy lock, `Escape`, `409 DUPLICATE_FOLDER_NAME`), read-only member/activity/document views with zero mutation controls, and `401` dual-storage clear.
  - `SuperAdminPage`: 4 dark `Underline` tabs (**«کاربران سامانه»**, **«گروه‌ها و اعضا»**, **«گزارش‌های ممیزی»**, **«پوشه‌ها، مجوزها و درخواست‌ها»**), max `1` `.vault-cta-orange` per active tab & open modal, zero legacy light classes; Tab 1 search & `DarkModalShell` create/edit user (zero password inputs); Tab 2 `R1` independent remove + `Q2 = A` two-step Persian guidance on Group Admin, `R2` independent add, `R3` `0..N` badges, `R4` UI disabling/blocking of already-admin users + `409 GROUP_ADMIN_ALREADY_ASSIGNED` alert, zero move/transfer controls, and verified `{ user_id }` payload in `assignGroupAdmin`; Tab 3 Append-Only badge, Jalali date-range filtering, semantic outcome pills, and strictly `0` delete/edit buttons; Tab 4 dark folder/permission/request/document-move workflows; 4 operational states (skeleton, empty, error+retry, normal), stale-response guards, `401` dual-storage clear, and `320px` overflow containment classes.
- `npm run build` → `0` errors, 100% offline bundle (`0` external CDN URLs in `frontend/dist/`).

---

## Post-Phase 1 Constitution Re-Check

Re-verified after completing `research.md`, `data-model.md`, and `quickstart.md`:
- Zero new `npm` or Python packages, zero external CDN URLs, zero edits to `index.css`, `tailwind.config.ts`, `deploy/`, `specs/001-core-archival-vault/`, closed Slice 1–4 specs, or any of the 65 existing frontend tests and 63 existing backend tests.
- Full end-to-end UI + server + PostgreSQL enforcement of `R1`–`R4`, preserved `Q2 = A` guard, honest `Q3 = A` RBAC & 4-tab dark `Underline` architecture, and strictly Append-Only audit log verified across all planning artifacts.
- Zero third-party tool or system references appear in any Slice 5 planning artifact.
- Ready for explicit human review before generating `tasks.md`.
