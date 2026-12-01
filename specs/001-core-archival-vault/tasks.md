---

description: "Dependency-ordered, incrementally verifiable task breakdown for Feature 001 — Core Archival Vault, Access Control & Audit Foundation"
---

# Tasks: Core Archival Vault, Access Control & Audit Foundation (Feature 001)

**Input**: Design documents from `specs/001-core-archival-vault/`

**Prerequisites**: `plan.md` (required), `spec.md` (required), `research.md`, `data-model.md`, `contracts/openapi.yaml`, `quickstart.md`, `.specify/memory/constitution.md` (`v1.1.0`)

**Tests**: MANDATORY per Constitution Principle VI & Gate 3. Every increment MUST execute scope-appropriate automated tests plus the full regression suite protecting previously accepted phases.

**Governance Gates**: Every phase MUST satisfy Constitution `v1.1.0` Gates 3, 4, and 5 before advancing:
- **Gate 3 (Incremental Verification, Regression & Human Approval)**: Scope-appropriate tests and full regression tests from all prior phases MUST pass and be reviewed; advancing to the next phase is strictly prohibited until explicit approval is granted by the project owner (human) (Principle VI).
- **Gate 4 (Security & Audit Verification)**: All new or modified access paths (UI API, programmatic API, background workers) MUST verify server-side Default Deny authorization, deterministic zero-existence-leakage semantics (`404 NOT_FOUND` whenever caller has zero visibility on a resource/group or non-Group-Admin calls `/group-admin/groups/{id}/*`; `403 FORBIDDEN` when caller already holds `Read`/`Write` visibility on the target resource but attempts a forbidden action, or non-Super-Admin calls `/admin/*`; exact internal `AUTHZ_DENIED` recorded in `audit_logs` in both cases), strict input validation, zero hardcoded secrets in source code, tracked configuration files, or Git history, fail-closed Audit Log recording (`503 AUDIT_UNAVAILABLE`), and sensitive-data-free logs (Principle IV).
- **Gate 5 (Documentation & State Sync)**: Affected documentation and bilingual `PROJECT_STATE.md` MUST be updated before every commit without contradicting approved specifications (Principle VII).

**Organization**: Tasks are organized into 8 incremental phases (Setup, Foundational, and User Stories 1–6 in priority order) so every phase delivers an independently verifiable vertical increment ending with an explicit Human Approval Checkpoint.

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks in the same phase)
- **[Story]**: User story label (`[US1]`–`[US6]`) applied strictly to User Story phases (Phases 3–8); omitted in Setup (Phase 1) and Foundational (Phase 2)
- Exact file paths and `data-model.md` (`Entity.field`) citations are included in implementing tasks

## Path Conventions

- **Backend**: `backend/app/`, `backend/alembic/`, `backend/tests/`
- **Frontend**: `frontend/src/`
- **Deployment & Runtime**: `deploy/`

---

## Phase 1: Setup & Isolated Runtime Skeleton

**Purpose**: Initialize isolated container runtime, network segmentation (`edge_net` + `internal_net` with `internal: true`), non-root images, Nginx reverse proxy, backend/frontend project scaffolds, and zero-hardcoded-secrets hygiene.

- [X] T001 Create modular repository directory skeleton (`backend/app/{domain/ports,application,infrastructure/{db/repositories,storage,auth},api/v1,cli}`, `backend/alembic/versions`, `backend/tests/{unit,integration,contract}`, `frontend/src/{api,utils,components,pages}`, `deploy/nginx`, `deploy/postgres`) matching `plan.md`
- [X] T002 [P] Initialize backend Python 3.12 package manifest and dev/test dependencies (FastAPI, Pydantic v2, SQLAlchemy 2.0, `asyncpg`, Alembic, `python-magic`, `PyJWT`, `cryptography`, `jdatetime`, `pytest`, `pytest-asyncio`, `httpx`, `ruff`) in `backend/pyproject.toml`
- [X] T003 [P] Initialize frontend React + TypeScript + Vite + Tailwind CSS + RTL/Jalali dependencies (`jalaali-js`, `react-multi-date-picker`, `vitest`, `@testing-library/react`) and RTL HTML entry (`dir="rtl" lang="fa"`) in `frontend/package.json`, `frontend/tsconfig.json`, `frontend/vite.config.ts`, `frontend/tailwind.config.ts`, and `frontend/index.html`
- [X] T004 [P] Author runtime configuration template with zero real secrets (DB DSNs for migration & runtime roles, `APP_ENV`, `OIDC_*`, `DEV_JWT_ISSUER_ENABLED`, `BOOTSTRAP_SUPER_ADMIN_SUBJECT`, `STORAGE_BACKEND`, `LOCAL_STORAGE_ROOT`, `MAX_UPLOAD_SIZE_BYTES=52428800`, `ALLOWED_CONTENT_TYPES`) in `deploy/.env.example` and add `.env` ignore guard in `.gitignore`
- [X] T005 [P] Author non-root container definitions (`backend.Dockerfile` with `libmagic` runtime and dedicated unprivileged UID/GID; `frontend.Dockerfile` multi-stage Vite build to non-root static bundle) in `deploy/backend.Dockerfile` and `deploy/frontend.Dockerfile`
- [X] T006 [P] Author Nginx reverse-proxy configuration routing `/` to the RTL SPA and `/api/v1/` to FastAPI with request body size limit alignment and zero storage volume exposure in `deploy/nginx/nginx.conf`
- [X] T007 Author isolated Docker Compose topology defining `edge_net`, `internal_net` (`internal: true`), PostgreSQL 16 (unexposed to host/external networks), isolated persistent blob volume mounted outside webroot, backend, frontend, and Nginx services in `deploy/docker-compose.yml`
- [X] T008 Run Phase 1 setup verification (validate `docker compose -f deploy/docker-compose.yml config`, backend/frontend manifest checks, and Security Gate 4 secret-hygiene check confirming zero hardcoded secrets in tracked files) and update bilingual `PROJECT_STATE.md` before commit (Gates 4 & 5)

**Human Approval Checkpoint (Gate 3 — Phase 1)**: STOP. Review Phase 1 setup validation results, network/non-root isolation checks, zero-secret scan, and `PROJECT_STATE.md` update. Advancing to Phase 2 is strictly prohibited until results are reviewed and explicit approval is granted by the project owner (human) (Constitution Principle VI).

---

## Phase 2: Foundational Core & Security Infrastructure (Blocking Prerequisites)

**Purpose**: Build all blocking core infrastructure required by every user story—DB role separation, full PostgreSQL 16 schema + immutability triggers, fail-closed `AuditService` & log redaction, `OIDC/JWT` boundary + fail-closed `APP_ENV=production` guard, `StorageBackend` + `LocalIsolatedStorageBackend`, Persian/Arabic normalization & Jalali calendar utilities, and idempotent audited Super Admin bootstrap.

**⚠️ CRITICAL**: No user story work (Phases 3–8) may begin until Phase 2 passes all tests, Gate 4/5 checks, and explicit human approval.

### Database Roles, Schema & Immutability Triggers

- [X] T009 Create PostgreSQL 16 role-separation initialization script defining dedicated Migration/Admin role and least-privilege Runtime DB role (granted `SELECT, INSERT` ONLY on `audit_logs`—no `UPDATE`/`DELETE`/`TRUNCATE`—and restricted write privileges on application tables) in `deploy/postgres/init-roles.sql`
- [X] T010 Implement runtime-only Pydantic settings loader (`APP_ENV`, separate migration/runtime DB URLs, OIDC JWKS/issuer/audience, `DEV_JWT_ISSUER_ENABLED`, `BOOTSTRAP_SUPER_ADMIN_SUBJECT`, storage path, `MAX_UPLOAD_SIZE_BYTES`, `ALLOWED_CONTENT_TYPES`) with mandatory fail-closed production guard refusing startup whenever `APP_ENV=production` has `DEV_JWT_ISSUER_ENABLED=true` or missing OIDC settings in `backend/app/config.py`
- [X] T011 Configure async SQLAlchemy 2.0 engine/session factory and Alembic environment (using Migration DB role for migrations and Runtime DB role for app sessions) in `backend/app/infrastructure/db/session.py`, `backend/alembic.ini`, and `backend/alembic/env.py`
- [X] T012 Define SQLAlchemy 2.0 ORM models for all 13 tables (across 11 schema groups in `data-model.md`) encoding canonical constraints from `data-model.md`: `users` (`users.id`, `users.external_subject`, `users.username`, `users.display_name`, `users.display_name_normalized`, `users.email`, `users.is_super_admin`, `users.is_active`, `users.created_at`, `users.updated_at`), `groups` (`groups.id`, `groups.name`, `groups.name_normalized`, `groups.group_admin_user_id`, `groups.created_by`, `groups.created_at`, `groups.updated_at`), `group_memberships` (`group_memberships.group_id`, `group_memberships.user_id`, `group_memberships.assigned_by`, `group_memberships.assigned_at`), `folders` (`folders.id`, `folders.parent_id`, `folders.name`, `folders.name_normalized`, `folders.created_by`, `folders.approved_by`, `folders.source_request_id`, `folders.created_at`, `folders.updated_at`, `folders.deleted_at`), `folder_closure` (`folder_closure.ancestor_id`, `folder_closure.descendant_id`, `folder_closure.depth`), `folder_creation_requests` (`folder_creation_requests.id`, `folder_creation_requests.group_id`, `folder_creation_requests.requested_by`, `folder_creation_requests.parent_folder_id`, `folder_creation_requests.proposed_name`, `folder_creation_requests.proposed_name_normalized`, `folder_creation_requests.approved_name`, `folder_creation_requests.approved_name_normalized`, `folder_creation_requests.status`, `folder_creation_requests.reviewed_by`, `folder_creation_requests.reviewed_at`, `folder_creation_requests.decision_reason`, `folder_creation_requests.created_folder_id`, `folder_creation_requests.created_at`), `group_folder_permissions` (`group_folder_permissions.id`, `group_folder_permissions.group_id`, `group_folder_permissions.folder_id`, `group_folder_permissions.permission_level`, `group_folder_permissions.granted_by`, `group_folder_permissions.granted_at`, `group_folder_permissions.updated_at`), `documents` (`documents.id`, `documents.folder_id`, `documents.document_number`, `documents.document_number_normalized`, `documents.document_date`, `documents.document_source`, `documents.document_source_normalized`, `documents.classification_level`, `documents.description`, `documents.description_normalized`, `documents.current_version_number`, `documents.latest_version_id`, `documents.uploaded_by`, `documents.created_at`, `documents.updated_at`, `documents.lifecycle_status`, `documents.deleted_at`), `document_versions` (`document_versions.id`, `document_versions.document_id`, `document_versions.version_number`, `document_versions.original_filename`, `document_versions.detected_content_type`, `document_versions.size_bytes`, `document_versions.sha256_digest`, `document_versions.storage_key`, `document_versions.uploaded_by`, `document_versions.created_at`), `system_tags` / `folder_system_tags` / `document_system_tags` (`system_tags.id`, `system_tags.source_folder_id`, `system_tags.label`, `system_tags.label_normalized`, `system_tags.updated_at`, `folder_system_tags.folder_id`, `folder_system_tags.tag_id`, `folder_system_tags.ancestor_depth`, `document_system_tags.document_id`, `document_system_tags.tag_id`, `document_system_tags.ancestor_depth`), and `audit_logs` (`audit_logs.id`, `audit_logs.occurred_at`, `audit_logs.actor_user_id`, `audit_logs.actor_subject`, `audit_logs.actor_role_context`, `audit_logs.action_type`, `audit_logs.target_type`, `audit_logs.target_id`, `audit_logs.secondary_target_id`, `audit_logs.scope_folder_id`, `audit_logs.access_path`, `audit_logs.outcome`, `audit_logs.reason_code`, `audit_logs.safe_details`) in `backend/app/infrastructure/db/orm_models.py`
- [X] T013 Create initial Alembic migration creating all 13 tables (across 11 schema groups in `data-model.md`), all indexes, `uq_folders_parent_name_norm` (`NULLS NOT DISTINCT`), deferred FK `documents.latest_version_id`, deferred/post-table-creation FK ordering for the mutual reference between `folders.source_request_id` and `folder_creation_requests.created_folder_id`, `trg_audit_logs_immutable` (`BEFORE UPDATE OR DELETE` raising SQLSTATE `42501`), `trg_document_versions_immutable` (`BEFORE UPDATE OR DELETE`), and least-privilege grants for the Runtime DB role in `backend/alembic/versions/0001_initial_core_vault.py`

### Core Domain Utilities, Ports & Security Services

- [X] T014 [P] Implement domain value objects, canonical enums (`PermissionLevel`, `ClassificationLevel`, `FolderRequestStatus`, `AccessPath`, `AuditOutcome`, `AuditActionType`), and `ActorContext` in `backend/app/domain/models.py`
- [X] T015 [P] Implement deterministic Persian/Arabic character normalization (`ي/ى` → `ی`, `ك` → `ک`, trim/whitespace collapse, NFC/lowercase Latin) in `backend/app/domain/normalization.py`
- [X] T016 [P] Implement strict ISO ↔ Jalali (Solar Hijri) conversion and validation (`jdatetime`, rejecting non-leap Esfand 30 dates and inverted date ranges, returning canonical `YYYY-MM-DD` and display `YYYY/MM/DD`) in `backend/app/domain/jalali.py`
- [X] T017 [P] Define abstract `StorageBackend` and `TokenVerifier` / `IdentityProvider` port interfaces in `backend/app/domain/ports/storage.py` and `backend/app/domain/ports/identity.py`
- [X] T018 [P] Implement structured log-redaction filter scrubbing `Authorization`, `Cookie`, `Set-Cookie`, JWT tokens, secret env values, and raw binary/multipart bodies from all operational logs in `backend/app/infrastructure/logging_redaction.py`
- [X] T019 Implement `LocalIsolatedStorageBackend` (non-webroot persistent root, opaque UUID-sharded paths `<root>/blobs/<h0:2>/<h2:4>/<version_uuid>` never using user filenames, `0o640` permissions, streaming stage+SHA-256+size cap, `fsync` + atomic `os.replace`, rollback orphan unlink, and mandatory pre-flight SHA-256 verification before returning stream) in `backend/app/infrastructure/storage/local_isolated.py`
- [X] T020 Implement `OidcJwtTokenVerifier` (RS256/ES256 JWKS verification validating signature, `iss`, `aud`, `exp`, `nbf`, `sub`) and isolated `DevLocalJwtIssuer` (ephemeral/dev RSA keypair strictly blocked when `APP_ENV=production`) in `backend/app/infrastructure/auth/oidc_verifier.py` and `backend/app/infrastructure/auth/dev_issuer.py`
- [X] T021 Implement fail-closed `AuditService` with strict allowlisted `safe_details` Pydantic validation (in-transaction recording for mutations; pre-response commit for reads/denials/auth failures raising `AuditUnavailableError` → `503 AUDIT_UNAVAILABLE`) and `AuditRepository` in `backend/app/application/audit_service.py` and `backend/app/infrastructure/db/repositories/audit_repo.py`
- [X] T022 Implement server-side `Default Deny` authorization engine (`AuthorizationService` evaluating Super Admin, Group Admin strict per-group scoping, `folder_closure` downward `Read`/`Write` inheritance, multi-group union, upload metadata editability, and deterministic `404` vs `403` error semantics: `404 NOT_FOUND` when caller has zero authorized visibility on the target resource/group or non-Group-Admin calls `/group-admin/groups/{id}/*`; `403 FORBIDDEN` when caller already holds `Read`/`Write` visibility on the target resource but attempts a forbidden action, or non-Super-Admin calls `/admin/*`; ALWAYS auditing exact internal `AUTHZ_DENIED` reason) in `backend/app/domain/authorization.py`
- [X] T023 Implement idempotent, conditional, audited Super Admin bootstrap service and CLI entrypoint (`BOOTSTRAP_SUPER_ADMIN_SUBJECT` external `sub` only—zero passwords/secrets—only creating when no active Super Admin exists or invoked safely without duplicating/overwriting existing admins, recording an immutable `Audit Log` entry) in `backend/app/application/bootstrap_service.py` and `backend/app/cli/bootstrap_super_admin.py`
- [X] T024 Wire FastAPI application entrypoint (`main.py` lifespan invoking fail-closed production security guard and conditional non-prod dev issuer setup), auth/actor dependencies (`access_path` tagging for `UI_API` / `PROGRAMMATIC_API` / `BACKGROUND_WORKER`), and standard zero-leakage error handlers (`ErrorResponse`, `401`, `403`, `404`, `409`, `413`, `415`, `422`, `500`, `503`) in `backend/app/main.py`, `backend/app/api/deps.py`, `backend/app/api/errors.py`, and `backend/app/api/v1/router.py`

### Foundational Automated Tests & Verification (MANDATORY — Gates 3, 4, 5)

- [X] T025 Build isolated `pytest` fixtures (Migration DB role for schema setup/teardown, Runtime DB role for app sessions, isolated temp blob volume, `DevLocalJwtIssuer` signed token fixtures) in `backend/tests/conftest.py`
- [X] T026 [P] Write unit tests for Persian/Arabic normalization (`ي/ی`, `ك/ک`, whitespace), Jalali leap/non-leap Esfand 30 & inverted date-range validation, and sensitive-data log redaction in `backend/tests/unit/test_normalization_jalali_redaction.py`
- [X] T027 [P] Write unit & integration tests for `LocalIsolatedStorageBackend` (opaque UUID paths, path-traversal immunity, atomic commit, rollback orphan cleanup, pre-flight SHA-256 verification and corruption rejection) in `backend/tests/integration/test_local_storage.py`
- [X] T028 [P] Write security & DB-trigger integration tests verifying: (a) `APP_ENV=production` + `DEV_JWT_ISSUER_ENABLED=true` fatal startup refusal, (b) direct Runtime DB role `UPDATE`/`DELETE` on `audit_logs` fails with SQLSTATE `42501` / privilege error, (c) `document_versions` mutation trigger blocks edits/deletes, (d) idempotent audited Super Admin bootstrap (first run creates + logs audit; second run is safe no-op without duplicating/overwriting), and (e) `BACKGROUND_WORKER` access path exercised through the exact same `TokenVerifier` + `AuthorizationService` pipeline (both unauthenticated rejection with `AUTH_FAILURE` audit and verified-identity execution with `access_path=BACKGROUND_WORKER`) in `backend/tests/integration/test_foundational_security_and_bootstrap.py`
- [X] T029 Run full Phase 2 `pytest` suite (`backend/tests/unit/` + `backend/tests/integration/`), verify Gate 4 (zero hardcoded secrets, DB role separation, triggers, fail-closed startup guard), and update bilingual `PROJECT_STATE.md` before commit (Gates 3, 4 & 5)

**Human Approval Checkpoint (Gate 3 — Phase 2)**: STOP. Review Phase 2 foundational test results, DB role/trigger enforcement proofs, fail-closed production guard test, and `PROJECT_STATE.md` update. Advancing to Phase 3 (User Story 1) is strictly prohibited until results are reviewed and explicit approval is granted by the project owner (human) (Constitution Principle VI).

---

## Phase 3: User Story 1 (P1) — Users, Groups, Role Governance & Centralized Identity Boundary

**Goal**: Deliver verified `OIDC/JWT` identity boundary across all access paths, Super Admin user/group/membership and Group Admin administration (with auto-membership & removal guard), dynamic group reassignment preserving historical documents/audits, and Group Admin view-only own-group member inspection (`FR-001`–`FR-007`).

**Independent Test**: Verify unauthenticated rejection + `AUTH_FAILURE` audit logging, `/health` and `/me`, Super Admin CRUD for users/groups/memberships/Group Admins, Group Admin auto-membership & removal guard, immediate effective permission update upon user move/removal without affecting prior uploads/audits, Group Admin view-only member listing (`200` on own group, `404` on other groups even if regular member), and `403` when non-Super-Admin invokes `/admin/*`.

### Tests for User Story 1 (MANDATORY — Principle VI & Gate 3)

- [X] T030 [P] [US1] Write contract tests for `/api/v1/health`, `/api/v1/me`, `/api/v1/admin/users*`, `/api/v1/admin/groups*`, and `/api/v1/group-admin/groups/{group_id}/members` against `contracts/openapi.yaml` in `backend/tests/contract/test_us1_users_groups_contract.py`
- [X] T031 [P] [US1] Write integration tests covering unauthenticated/expired JWT rejection across access paths (`AUTH_FAILURE`), Super Admin user/group/multi-group membership CRUD, dynamic group move/removal preserving historical records, Group Admin auto-membership on assignment + `409` removal guard while Group Admin, Group Admin treated strictly as regular member in second group (`404` zero leakage on other group's `/group-admin/` endpoint), and `403` on `/admin/*` for non-Super-Admins in `backend/tests/integration/test_us1_users_groups_governance.py`

### Implementation for User Story 1

- [X] T032 [P] [US1] Implement `UserRepository` and `GroupRepository` enforcing `data-model.md` constraints (`users.external_subject`, `users.username`, `users.display_name_normalized`, `groups.name_normalized`, `groups.group_admin_user_id`, `group_memberships.(group_id, user_id)`) in `backend/app/infrastructure/db/repositories/user_group_repo.py`
- [X] T033 [US1] Implement `UserGroupService` covering user creation/updates (zero passwords), group CRUD, concurrent multi-group membership add/remove, atomic Group Admin assignment auto-ensuring `group_memberships` entry, removal guard rejecting `DELETE` membership while user remains `groups.group_admin_user_id`, Group Admin view-only member listing scoped strictly to administered group, and mandatory fail-closed Audit Log recording (`USER_CREATE`, `USER_UPDATE`, `GROUP_CREATE`, `GROUP_UPDATE`, `GROUP_ADMIN_ASSIGN`, `GROUP_MEMBER_ADD`, `GROUP_MEMBER_REMOVE`, `AUTHZ_DENIED`) in `backend/app/application/user_group_service.py`
- [X] T034 [P] [US1] Implement Pydantic request/response schemas matching `contracts/openapi.yaml` for `/health`, `/me`, `/admin/users*`, `/admin/groups*`, and `/group-admin/groups/{group_id}/members` in `backend/app/api/v1/schemas_identity_groups.py`
- [X] T035 [P] [US1] Implement `/api/v1/health` and `/api/v1/me` (plus non-production-only dev token helper route guarded by `APP_ENV != "production"`) in `backend/app/api/v1/health.py` and `backend/app/api/v1/identity.py`
- [X] T036 [US1] Implement Super Admin `/api/v1/admin/users*`, `/api/v1/admin/groups*` (including `PUT /admin/groups/{group_id}/admin`, `POST/DELETE /admin/groups/{group_id}/members*`) and Group Admin view-only `GET /api/v1/group-admin/groups/{group_id}/members` routers enforcing uniform `403` on `/admin/*` and `404` on `/group-admin/*` in `backend/app/api/v1/admin_users.py`, `backend/app/api/v1/admin_groups.py`, and `backend/app/api/v1/group_admin.py`

### Verification & Sync for User Story 1 (MANDATORY — Gates 3, 4, 5)

- [X] T037 [US1] Execute US1 contract/integration tests plus full Phase 2 regression suite via `pytest`, verify Gate 4 (server-side Default Deny, zero leakage on Group Admin boundaries, zero passwords/secrets, fail-closed Audit Log coverage), and update bilingual `PROJECT_STATE.md` before commit (Gates 3, 4 & 5)

**Human Approval Checkpoint (Gate 3 — Phase 3 / US1)**: STOP. Review US1 test results, regression pass status, Security & Audit Verification checks, and `PROJECT_STATE.md` update. Advancing to Phase 4 (User Story 2) is strictly prohibited until results are reviewed and explicit approval is granted by the project owner (human) (Constitution Principle VI).

---

## Phase 4: User Story 2 (P1) — Folder Hierarchy, Approval Workflow & Inherited Group-to-Folder Access Control

**Goal**: Deliver manual folder hierarchy (`folders` + `folder_closure`), Persian/Arabic normalized duplicate-sibling prevention (root & nested), cycle-safe Super Admin rename/move, Group Admin folder creation request workflow with Super Admin approve (optional name adjustment) / reject, unified `Read`/`Write` downward inheritance, multi-group union (`Write` supersedes `Read`), structural lock, and uniform `404` zero-existence-leakage enforcement (`FR-008`–`FR-016`).

**Independent Test**: Verify direct root/nested folder creation, Persian/Arabic duplicate-sibling rejection (`ك/ک`, `ي/ی`) at both root and child levels, cyclic move rejection, Group Admin folder request submission (accepted under `Read`/`Write` group folder, rejected at root or unauthorized parent with `404` zero leakage), Super Admin approve (with & without name adjustment) and reject with reason, downward `Read`/`Write` inheritance at depth 4+, multi-group union, structural lock denying regular/Group Admin rename/move/delete, and immediate permission revocation when moving/removing a user from a group.

### Tests for User Story 2 (MANDATORY — Principle VI & Gate 3)

- [ ] T038 [P] [US2] Write contract tests for `/api/v1/folders*`, `/api/v1/admin/folders*`, `/api/v1/folder-requests*`, `/api/v1/admin/folder-requests/*`, and `/api/v1/admin/folders/{folder_id}/permissions*` against `contracts/openapi.yaml` (asserting ONLY structural type `isinstance(system_tags, list)`—never `== []` and never specific tag contents—to prevent Phase 6 false regressions) in `backend/tests/contract/test_us2_folders_permissions_contract.py`
- [ ] T039 [P] [US2] Write integration tests covering manual folder creation, Persian/Arabic (`ي/ی`, `ك/ک`) duplicate-sibling prevention (root `parent_id IS NULL` + nested), cycle rejection on move, pending-request duplicate collision on approval, Group Admin request scoping (never root, never unauthorized parent → `404`), Super Admin name adjustment on approval & rejection reason audit, downward `Read`/`Write` inheritance across depth 4+, multi-group union (`Write` supersedes `Read`), immediate access change on group reassignment, structural lock, and zero existence leakage (asserting ONLY `isinstance(system_tags, list)`—never `== []` or tag values—leaving exact ancestor tag content assertions exclusively to Phase 6 `T053`) in `backend/tests/integration/test_us2_folders_and_inheritance.py`

### Implementation for User Story 2

- [ ] T040 [P] [US2] Implement `FolderRepository` and `PermissionRepository` managing `folders` (`folders.parent_id`, `folders.name`, `folders.name_normalized`, `folders.approved_by`, `folders.source_request_id`, `folders.deleted_at`), `folder_closure` (`folder_closure.ancestor_id`, `folder_closure.descendant_id`, `folder_closure.depth`), `folder_creation_requests` (`folder_creation_requests.group_id`, `folder_creation_requests.parent_folder_id`, `folder_creation_requests.proposed_name`, `folder_creation_requests.proposed_name_normalized`, `folder_creation_requests.approved_name`, `folder_creation_requests.approved_name_normalized`, `folder_creation_requests.status`, `folder_creation_requests.decision_reason`, `folder_creation_requests.created_folder_id`), and `group_folder_permissions` (`group_folder_permissions.group_id`, `group_folder_permissions.folder_id`, `group_folder_permissions.permission_level`) in `backend/app/infrastructure/db/repositories/folder_permission_repo.py`
- [ ] T041 [US2] Implement `FolderService` (Super Admin direct creation, rename, cycle-checked subtree move updating `folder_closure`, Persian/Arabic duplicate-sibling validation, Group Admin folder creation request submission scoped strictly to group's `Read`/`Write` folders with `parent_folder_id IS NOT NULL`, Super Admin approve with optional adjusted `approved_name` and reject transitions, structural lock enforcement, and fail-closed Audit Log recording) in `backend/app/application/folder_service.py`
- [ ] T042 [US2] Implement `PermissionService` (Super Admin-only grant/update/revoke on `group_folder_permissions`, effective permission resolution via `folder_closure` downward inheritance + multi-group union `MAX(WRITE, READ)`, Default Deny, and fail-closed Audit Log recording) in `backend/app/application/permission_service.py`
- [ ] T043 [P] [US2] Implement Pydantic schemas and routers for `/api/v1/folders*`, `/api/v1/admin/folders*`, `/api/v1/folder-requests*`, `/api/v1/admin/folder-requests/{request_id}/approve|reject`, and `/api/v1/admin/folders/{folder_id}/permissions*` enforcing uniform `404` zero-existence-leakage on resource endpoints and `403` on `/admin/*` in `backend/app/api/v1/schemas_folders.py`, `backend/app/api/v1/folders.py`, `backend/app/api/v1/folder_requests.py`, and `backend/app/api/v1/permissions.py`

### Verification & Sync for User Story 2 (MANDATORY — Gates 3, 4, 5)

- [ ] T044 [US2] Execute US2 contract/integration tests plus full Phases 2–3 regression suite via `pytest`, verify Gate 4 (Default Deny, downward inheritance, structural lock, uniform `404` anti-leakage, fail-closed Audit Log), and update bilingual `PROJECT_STATE.md` before commit (Gates 3, 4 & 5)

**Human Approval Checkpoint (Gate 3 — Phase 4 / US2)**: STOP. Review US2 test results, regression pass status, Security & Audit Verification checks, and `PROJECT_STATE.md` update. Advancing to Phase 5 (User Story 3) is strictly prohibited until results are reviewed and explicit approval is granted by the project owner (human) (Constitution Principle VI).

---

## Phase 5: User Story 3 (P1) — Authorized File Upload, Secure Isolated Storage, Immutable Versioning & Integrity-Verified Download

**Goal**: Deliver atomic multipart file upload with `libmagic` real-content allowlist validation (50 MB runtime default, blocking executables/scripts/SVG/spoofed extensions), 4 canonical informational Classification Level labels verified non-restrictive, post-upload metadata editing (original uploader with active `Write` + Super Admin only), immutable versioning with optimistic concurrency (`expected_version` → `409 VERSION_CONFLICT`), and pre-flight SHA-256 download verification blocking bit-rot/tampering (`FR-017`–`FR-025`).

**Independent Test**: Verify valid upload (`201`, bit-for-bit disk storage, SHA-256 digest, `document_date` ISO & Jalali round-trip), atomic rejection of empty/oversized/spoofed-executable/incomplete-metadata uploads with zero DB rows and zero orphaned blobs, `Read`-only user downloading `RESTRICTED`-labeled document (`200 OK` proving Classification Level is informational only), metadata edit matrix (original uploader with active `Write` succeeds; removed `Write` or other user/Group Admin denied; Super Admin succeeds), concurrent version upload producing one `201` (`v2`) and one `409 VERSION_CONFLICT` with zero orphaned blobs, historical version download, and simulated disk byte-flip returning `500 INTEGRITY_VERIFICATION_FAILED` with zero corrupted bytes streamed plus Audit Log record.

### Tests for User Story 3 (MANDATORY — Principle VI & Gate 3)

- [ ] T045 [P] [US3] Write unit tests for `libmagic` content-type inspection (valid PDF, OOXML/ODF verified ZIP manifests, JPEG/PNG/TIFF, plain text vs spoofed executable/script/HTML/SVG/arbitrary ZIP) in `backend/tests/unit/test_content_inspection.py`
- [ ] T046 [P] [US3] Write contract tests for `POST /api/v1/folders/{folder_id}/documents`, `GET /api/v1/documents/{document_id}`, `PATCH /api/v1/documents/{document_id}/metadata`, `GET/POST /api/v1/documents/{document_id}/versions`, and download endpoints against `contracts/openapi.yaml` (asserting ONLY structural type `isinstance(system_tags, list)`—never `== []` and never specific tag contents—to prevent Phase 6 false regressions) in `backend/tests/contract/test_us3_documents_contract.py`
- [ ] T047 [P] [US3] Write integration tests covering atomic upload validation & zero-orphan rollback cleanup, dual ISO/Jalali `document_date` validation (including leap/non-leap Esfand 30), informational Classification Level non-interference with `Read`/`Write` access, deterministic `403` (for `READ`-only actor attempting upload/versioning or non-uploader `WRITE` actor attempting metadata edit) vs `404` (zero visibility) error semantics (`FR-016`/`FR-017` Q2), optimistic concurrency `409 VERSION_CONFLICT` on simultaneous version uploads (`FR-022` Q6), zero file deletion for regular users, historical version bit-for-bit immutability, and simulated disk corruption triggering pre-flight `500 INTEGRITY_VERIFICATION_FAILED` + high-priority Audit Log entry (`FR-025`) (asserting ONLY `isinstance(system_tags, list)`—never `== []` or tag values—leaving exact ancestor tag content assertions exclusively to Phase 6 `T053`) in `backend/tests/integration/test_us3_documents_versioning_integrity.py`

### Implementation for User Story 3

- [ ] T048 [P] [US3] Implement `ContentInspector` using `python-magic` (`libmagic`) + OOXML/ODF internal manifest check against runtime-configured `ALLOWED_CONTENT_TYPES` (blocking executables, scripts, HTML, SVG, and unrecognized archives) in `backend/app/infrastructure/content_inspection.py`
- [ ] T049 [P] [US3] Implement `DocumentRepository` enforcing `data-model.md` constraints (`documents.folder_id`, `documents.document_number`, `documents.document_number_normalized`, `documents.document_date`, `documents.document_source`, `documents.document_source_normalized`, `documents.classification_level`, `documents.description`, `documents.description_normalized`, `documents.current_version_number`, `documents.latest_version_id`, `documents.uploaded_by`, `documents.lifecycle_status`, `documents.deleted_at`; `document_versions.version_number`, `document_versions.original_filename`, `document_versions.detected_content_type`, `document_versions.size_bytes`, `document_versions.sha256_digest`, `document_versions.storage_key`) including `SELECT ... FOR UPDATE` row locking for optimistic concurrency in `backend/app/infrastructure/db/repositories/document_repo.py`
- [ ] T050 [US3] Implement `DocumentService` orchestrating streaming stage+validate+SHA-256 via `StorageBackend` + `ContentInspector`, atomic DB commit + orphan unlink on rollback, dual ISO/Jalali `document_date` parsing/formatting, post-upload metadata edit strictly for original uploader with active `Write` or Super Admin (preserving immutable fields), optimistic concurrency new-version registration (`expected_version` check → `409 VERSION_CONFLICT`), ordered version history, pre-flight SHA-256 verified downloads (`500 INTEGRITY_VERIFICATION_FAILED` on mismatch with zero corrupted bytes streamed), and fail-closed Audit Log recording in `backend/app/application/document_service.py`
- [ ] T051 [US3] Implement Pydantic schemas and FastAPI router for document upload, metadata retrieval, metadata edit, version history, new-version registration, and latest/historical integrity-verified download (no delete route for regular users; enforcing deterministic `404` when caller has zero visibility and `403` when caller holds `Read`/`Write` visibility but lacks permission for the attempted action, with `503 AUDIT_UNAVAILABLE` on audit failure) in `backend/app/api/v1/schemas_documents.py` and `backend/app/api/v1/documents.py`

### Verification & Sync for User Story 3 (MANDATORY — Gates 3, 4, 5)

- [ ] T052 [US3] Execute US3 unit/contract/integration tests plus full Phases 2–4 regression suite via `pytest`, verify Gate 4 (real content inspection, zero orphaned blobs, zero corrupted bytes streamed, zero leakage, zero hardcoded secrets/limits, fail-closed Audit Log), and update bilingual `PROJECT_STATE.md` before commit (Gates 3, 4 & 5)

**Human Approval Checkpoint (Gate 3 — Phase 5 / US3)**: STOP. Review US3 test results, tamper/concurrency verification proofs, regression pass status, Security & Audit Verification checks, and `PROJECT_STATE.md` update. Advancing to Phase 6 (User Story 4) is strictly prohibited until results are reviewed and explicit approval is granted by the project owner (human) (Constitution Principle VI).

---

## Phase 6: User Story 4 (P1) — Deterministic Hierarchical Auto-Tagging & Automatic Re-Tagging

**Goal**: Deliver 100% deterministic, zero-AI ancestor-path System Tagging on every folder creation (direct & approved request) and file upload, strict read-only lock preventing non-Super-Admin tag edits/removals, and atomic automatic descendant re-tagging whenever the Super Admin renames a folder or moves a folder/file (`FR-026`–`FR-028`).

**Independent Test**: Build a 4-level folder tree (`Fold A` → `Fold B` → `Fold C` → `Fold D` + files at each level), verify exact ancestor tag sets (`[]`, `["Fold A"]`, `["Fold A", "Fold B"]`, etc.) on folders and files, verify regular users and Group Admins cannot modify/remove System Tags (and cannot submit manual tags), then rename `Fold A` and move `Fold B` under `Fold X` as Super Admin and verify 100% atomic tag synchronization across all descendant folders and files plus `FOLDER_RETAG` Audit Log entries.

### Tests for User Story 4 (MANDATORY — Principle VI & Gate 3)

- [ ] T053 [P] [US4] Write unit, contract, and integration tests covering deterministic ancestor-path System Tag assignment on direct folder creation, approved folder requests, and file uploads across depth 4+ (asserting exact ancestor tag contents exclusively here in Phase 6), empty tag set for root folders, read-only System Tag lock rejecting non-Super-Admin mutation attempts, atomic tag update on Super Admin folder rename, atomic descendant re-tagging on Super Admin subtree move (including rollback atomicity check), Super Admin single-document move via `PATCH /api/v1/admin/documents/{document_id}/move` (updating `documents.folder_id`, atomically recalculating `document_system_tags` to match destination folder's ancestor chain, denying non-Super-Admin with `403`, and recording `DOCUMENT_MOVE` + `FOLDER_RETAG` with consistent `scope_folder_id` in `audit_logs`) in `backend/tests/integration/test_us4_hierarchical_auto_tagging.py`

### Implementation for User Story 4

- [ ] T054 [US4] Implement `SystemTagRepository` managing `system_tags` (`system_tags.source_folder_id`, `system_tags.label`, `system_tags.label_normalized`, `system_tags.updated_at`), `folder_system_tags` (`folder_system_tags.folder_id`, `folder_system_tags.tag_id`, `folder_system_tags.ancestor_depth`), and `document_system_tags` (`document_system_tags.document_id`, `document_system_tags.tag_id`, `document_system_tags.ancestor_depth`) with set-based rebuild queries derived from `folder_closure` in `backend/app/infrastructure/db/repositories/system_tag_repo.py`
- [ ] T055 [US4] Implement `SystemTagService` and wire automatic ancestor-path tagging into `FolderService` (direct create, approved request create, rename tag sync, subtree move atomic descendant re-tagging + `FOLDER_RETAG` audit) and `DocumentService` (upload ancestor tag attachment, Super Admin single-document move updating `documents.folder_id` + atomic `document_system_tags` recalculation + `DOCUMENT_MOVE` audit with `scope_folder_id`; strictly locking System Tags read-only and rejecting any manual tag fields in metadata edits) in `backend/app/application/system_tag_service.py`, `backend/app/application/folder_service.py`, and `backend/app/application/document_service.py`
- [ ] T056 [US4] Expose locked `system_tags` arrays on folder and document API responses (`GET /api/v1/folders*`, `GET /api/v1/documents*`, `POST /api/v1/folders/{folder_id}/documents`) and implement Super Admin `PATCH /api/v1/admin/documents/{document_id}/move` (`DocumentMoveRequest` with `target_folder_id`, returning updated `DocumentResponse`, `403` for non-Super-Admin, `404` for unknown document/folder, `503 AUDIT_UNAVAILABLE`), verifying zero manual-tag mutation endpoints exist in `backend/app/api/v1/folders.py`, `backend/app/api/v1/schemas_documents.py`, and `backend/app/api/v1/documents.py`

### Verification & Sync for User Story 4 (MANDATORY — Gates 3, 4, 5)

- [ ] T057 [US4] Execute US4 tests plus full Phases 2–5 regression suite via `pytest`, verify Gate 4 (locked System Tags, atomic rename/move re-tagging, zero AI/external calls, fail-closed Audit Log), and update bilingual `PROJECT_STATE.md` before commit (Gates 3, 4 & 5)

**Human Approval Checkpoint (Gate 3 — Phase 6 / US4)**: STOP. Review US4 auto-tagging & re-tagging verification results, regression pass status, Security & Audit Verification checks, and `PROJECT_STATE.md` update. Advancing to Phase 7 (User Story 5) is strictly prohibited until results are reviewed and explicit approval is granted by the project owner (human) (Constitution Principle VI).

---

## Phase 7: User Story 5 (P2) — RTL/Jalali Tabular User Panel & Core Metadata/Tag Search

**Goal**: Deliver backend authorized listing & search across System Tags (logical `AND`), all upload metadata fields, Persian/Arabic normalization, and Jalali/ISO date ranges with deterministic pagination and zero unauthorized item/count leakage (`FR-029`–`FR-030`), plus the full React + TypeScript + Tailwind RTL/Jalali user, Group Admin, and Super Admin tabular panels.

**Independent Test**: Seed folders/documents across multiple groups with Persian/Arabic character variants (`ي/ی`, `ك/ک`) and Jalali dates; verify `GET /api/v1/documents` returns exact authorized-only results and total counts across combined `tags[]` (`AND`), `document_number`, `document_source`, `classification_level`, `description`, and `document_date_from`/`to` (`calendar=jalali` and `gregorian`) with stable pagination and `DOCUMENT_LIST_SEARCH` Audit Log entries; verify frontend RTL rendering, Jalali date display/picker, tabular views, role-scoped navigation, and error handling via Vitest + React Testing Library.

### Backend Search Tests & Implementation (MANDATORY — Principle VI & Gate 3)

- [ ] T058 [P] [US5] Write contract and integration tests for `GET /api/v1/documents` covering multi-tag logical `AND` filtering, Persian/Arabic normalized matching across tags and all 5 upload metadata fields, Jalali (`calendar=jalali`) & ISO date-range filtering (including invalid Esfand 30 & inverted range `422` rejection), deterministic pagination stability, zero unauthorized item or total-count leakage, and `DOCUMENT_LIST_SEARCH` Audit Log recording in `backend/tests/integration/test_us5_search_and_filtering.py`
- [ ] T059 [US5] Implement authorized document search & listing query in `DocumentRepository` and `DocumentService` joining `folder_closure` → `group_folder_permissions` → `group_memberships` BEFORE `COUNT(*)` and pagination, supporting multi-tag `AND` (`HAVING COUNT(DISTINCT st.label_normalized) = :tag_count`), normalized metadata filters, Jalali/ISO date ranges, deterministic ordering (`created_at DESC, id ASC`), and `DOCUMENT_LIST_SEARCH` fail-closed audit logging in `backend/app/infrastructure/db/repositories/document_repo.py`, `backend/app/application/document_service.py`, and `backend/app/api/v1/documents.py`

### Frontend RTL/Jalali Panel Implementation & Tests

- [ ] T060 [P] [US5] Implement frontend Persian/Arabic normalizer (`ي/ی`, `ك/ک`), Jalali display/input converter (`jalaali-js`), self-hosted Persian RTL typography/Tailwind styles, and typed `/api/v1` HTTP client with bearer JWT handling and standard error mapping (`401`, `403`, `404`, `409 VERSION_CONFLICT`, `500`, `503`) in `frontend/src/utils/persian.ts`, `frontend/src/utils/jalali.ts`, `frontend/src/index.css`, and `frontend/src/api/client.ts`
- [ ] T061 [P] [US5] Build reusable RTL UI components: tabular folder/document data grid, locked System Tag chips, Jalali date-range picker, Classification Level badge/selector (`عادی` / `داخلی` / `محرمانه` / `خیلی محرمانه`), file upload & metadata edit modal, and new-version modal (carrying `expected_version` and surfacing `VERSION_CONFLICT`) in `frontend/src/components/`
- [ ] T062 [US5] Implement `VaultPanelPage` (tabular folder browser, multi-tag `AND` + upload-metadata + Jalali date-range filter bar, deterministic pagination, version history drawer, integrity-verified download trigger, upload/edit/version actions gated visually by `effective_permission` while relying on server-side enforcement) in `frontend/src/pages/VaultPanelPage.tsx`
- [ ] T063 [P] [US5] Implement `GroupAdminPage` (folder creation request submission & status table, strictly view-only own-group member list, group-scoped activity report, and group-scoped document metadata table) in `frontend/src/pages/GroupAdminPage.tsx`
- [ ] T064 [P] [US5] Implement `SuperAdminPage` (user/group/membership & Group Admin management, direct folder create/rename/move, folder request approval with optional name adjustment & rejection queue, group-to-folder `Read`/`Write` permission matrix, and global Audit Log viewer) and wire top-level RTL app routing/shell in `frontend/src/pages/SuperAdminPage.tsx` and `frontend/src/App.tsx`
- [ ] T065 [US5] Write frontend automated tests (Vitest + React Testing Library) verifying RTL direction, Persian/Arabic search normalization, Jalali calendar rendering & leap-year validation, tabular filtering/pagination, `409 VERSION_CONFLICT` UI handling, and role-aware panel views in `frontend/src/__tests__/vault_panel.test.tsx` and `frontend/src/__tests__/persian_jalali.test.ts`

### Verification & Sync for User Story 5 (MANDATORY — Gates 3, 4, 5)

- [ ] T066 [US5] Execute US5 backend (`pytest`) and frontend (`npm test -- --run` + production `npm run build`) test suites plus full Phases 2–6 backend regression suite, verify Gate 4 (zero leakage in search/totals, server-side enforcement independent of UI, zero hardcoded tokens/secrets), and update bilingual `PROJECT_STATE.md` before commit (Gates 3, 4 & 5)

**Human Approval Checkpoint (Gate 3 — Phase 7 / US5)**: STOP. Review US5 backend search & frontend RTL/Jalali test results, regression pass status, Security & Audit Verification checks, and `PROJECT_STATE.md` update. Advancing to Phase 8 (User Story 6 & Final Verification) is strictly prohibited until results are reviewed and explicit approval is granted by the project owner (human) (Constitution Principle VI).

---

## Phase 8: User Story 6 (P2) — Complete Audit Log Visibility, Security Redlines, Full Regression & Standalone E2E Verification

**Goal**: Deliver Super Admin global Audit Log query endpoint (`/api/v1/admin/audit-logs`), Group Admin strictly scoped activity & document metadata endpoints (`/api/v1/group-admin/groups/{group_id}/activity` & `/documents`) with zero cross-group leakage, full OpenAPI 3.1 contract conformance, fail-closed `503 AUDIT_UNAVAILABLE` verification, sensitive-data log scrubbing audit, and full standalone zero-external/zero-AI Docker Compose E2E validation (`FR-031`–`FR-036`, `SC-001`–`SC-009`).

**Independent Test**: Verify Super Admin queries all immutable Audit Log events (with self-auditing `AUDIT_LOG_INSPECT`), verify Group Admin sees ONLY activity and document metadata within folders authorized for their administered group (zero cross-group leakage for multi-group members), verify even Super Admin cannot modify/delete `audit_logs` via API or Runtime DB role, verify fail-closed `503 AUDIT_UNAVAILABLE` when audit persistence is fault-injected on both read and write operations, verify automated scan finds zero JWTs/credentials/payloads in `audit_logs` or operational logs, validate OpenAPI schema conformance against `contracts/openapi.yaml`, and execute the full standalone `quickstart.md` E2E suite offline.

### Tests for User Story 6 (MANDATORY — Principle VI & Gate 3)

- [ ] T067 [P] [US6] Write contract and integration tests for `GET /api/v1/admin/audit-logs`, `GET /api/v1/group-admin/groups/{group_id}/activity`, and `GET /api/v1/group-admin/groups/{group_id}/documents` verifying Super Admin global filtering + self-audit (`AUDIT_LOG_INSPECT`), Group Admin strict single-group folder-scoped isolation (proving zero leakage of a shared member's activity in Group B when Group Admin A queries Group A), and `404` on other groups' endpoints in `backend/tests/integration/test_us6_audit_visibility_and_isolation.py`
- [ ] T068 [P] [US6] Write security redline & fail-closed tests verifying: (a) fault-injected audit persistence failure returns `503 AUDIT_UNAVAILABLE` across guarded endpoints and rolls back mutations / blocks downloads and listings, (b) zero tokens, secrets, passwords, or protected file payload bytes appear in `audit_logs` or captured operational logs across normal and error flows, (c) zero `UPDATE`/`DELETE` routes exist for `audit_logs` and DB trigger rejects direct mutations, and (d) exported FastAPI OpenAPI schema conforms to `specs/001-core-archival-vault/contracts/openapi.yaml` (all 30 paths / 37 operations, deterministic `404`/`403` schemas, and `503 AuditUnavailableError` on all guarded endpoints) in `backend/tests/contract/test_us6_openapi_and_security_redlines.py`

### Implementation for User Story 6

- [ ] T069 [US6] Implement `AuditQueryService` (Super Admin global filtered paginated query emitting `AUDIT_LOG_INSPECT`; Group Admin strictly scoped activity report & document metadata queries joining `folder_closure` + `group_folder_permissions` for the single administered `group_id` emitting `GROUP_ACTIVITY_INSPECT`) in `backend/app/application/audit_query_service.py` and `backend/app/infrastructure/db/repositories/audit_repo.py`
- [ ] T070 [US6] Implement FastAPI routers for `GET /api/v1/admin/audit-logs`, `GET /api/v1/group-admin/groups/{group_id}/activity`, and `GET /api/v1/group-admin/groups/{group_id}/documents` (enforcing `403` on `/admin/*`, uniform `404` on `/group-admin/*`, and zero `PUT`/`PATCH`/`DELETE` audit routes) in `backend/app/api/v1/audit_logs.py` and `backend/app/api/v1/group_admin.py`

### Final Polish, Standalone E2E Verification & Documentation Sync (MANDATORY — Gates 3, 4, 5)

- [ ] T071 [P] [US6] Review code readability, docstrings, and rationale comments across `backend/app/` and `frontend/src/` (Constitution Principle VII) and run static lint/type checks (`ruff`, `mypy`/`tsc --noEmit`) without altering approved specification behavior
- [ ] T072 [US6] Execute full standalone offline E2E verification following `specs/001-core-archival-vault/quickstart.md` via Docker Compose (verifying zero external/AI/IdP/MinIO dependencies, `APP_ENV=production` fail-closed startup refusal, all 7 E2E walkthrough scenarios including single-document move re-tagging, a lightweight latency check confirming standard office-sized document upload + verified download completes under 5 seconds per `plan.md`, full backend `pytest -v` regression suite, and full frontend `npm test -- --run` suite)
- [ ] T073 [US6] Perform final Gate 4 Security & Audit Verification checklist across all access paths (`UI_API`, `PROGRAMMATIC_API`, `BACKGROUND_WORKER`), verify zero hardcoded secrets across the entire repository, align `specs/001-core-archival-vault/quickstart.md` if any command flags changed, and update bilingual `PROJECT_STATE.md` (recording Feature 001 completion readiness and remembering to prune slice `001` from the temporary roadmap ONLY upon explicit final acceptance by the project owner per the Mandatory Pruning Rule) (Gates 4 & 5)

**Human Approval Checkpoint (Gate 3 — Phase 8 / Feature 001 Final Sign-Off)**: STOP. Review full E2E results, complete backend/frontend regression pass report, OpenAPI contract conformance, Security & Audit Verification proof, and `PROJECT_STATE.md` update. Finalizing Feature 001 commit, pruning roadmap entry `001`, or starting any subsequent feature is strictly prohibited until explicit approval is granted by the project owner (human) (Constitution Principle VI).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: Starts immediately after human approval of `tasks.md`; blocks Phase 2 until verified and explicitly approved.
- **Phase 2 (Foundational)**: Depends on Phase 1 approval; **BLOCKS all User Stories (Phases 3–8)** until migrations, DB role separation, triggers, `AuditService`, `OIDC/JWT` guard, `StorageBackend`, and Super Admin bootstrap pass all tests and human approval.
- **Phase 3 (US1 — Users, Groups & Identity)**: Depends on Phase 2 approval. Forms the MVP identity/governance slice.
- **Phase 4 (US2 — Folders, Approval Workflow & Inheritance)**: Depends on Phase 3 approval (requires users, groups, Group Admins, and memberships).
- **Phase 5 (US3 — Upload, Storage, Versioning & Integrity Download)**: Depends on Phase 4 approval (requires folders and inherited `Read`/`Write` permissions).
- **Phase 6 (US4 — Deterministic Hierarchical Auto-Tagging & Re-Tagging)**: Depends on Phase 5 approval (wires ancestor tagging into both folder lifecycle and document upload/rename/move).
- **Phase 7 (US5 — RTL/Jalali Tabular Panel & Tag/Metadata Search)**: Depends on Phase 6 approval (searches across locked System Tags + upload metadata and wires all APIs into the RTL React UI).
- **Phase 8 (US6 — Audit Visibility, Security Redlines & Standalone E2E)**: Depends on Phase 7 approval (audits and validates every completed access path and full standalone Docker Compose E2E flow).

### Parallel Opportunities

- **Phase 1**: `T002`, `T003`, `T004`, `T005`, `T006` can run in parallel after `T001`.
- **Phase 2**: `T014`, `T015`, `T016`, `T017`, `T018` can run in parallel; foundational test files `T026`, `T027`, `T028` can run in parallel after `T025`.
- **Phase 3 (US1)**: `T030` + `T031` (tests); `T032` + `T034` + `T035` (repo/schemas/health-identity).
- **Phase 4 (US2)**: `T038` + `T039` (tests); `T040` + `T043` (repo/schemas).
- **Phase 5 (US3)**: `T045` + `T046` + `T047` (tests); `T048` + `T049` (content inspector + repo).
- **Phase 7 (US5)**: `T060` + `T061` (frontend utils/API client + reusable components); `T063` + `T064` (Group Admin & Super Admin pages).
- **Phase 8 (US6)**: `T067` + `T068` (audit isolation + security redline/OpenAPI contract tests).
- **Rule**: Parallel execution within a phase MUST NEVER bypass any phase's **Human Approval Checkpoint (Gate 3)**.

---

## Parallel Example: User Story 3 (Phase 5)

```text
# Launch all mandatory tests for User Story 3 in parallel:
Task: "T045 [P] [US3] Write unit tests for libmagic content-type inspection in backend/tests/unit/test_content_inspection.py"
Task: "T046 [P] [US3] Write contract tests for document/version/download endpoints in backend/tests/contract/test_us3_documents_contract.py"
Task: "T047 [P] [US3] Write integration tests for atomic upload, metadata edit, 409 VERSION_CONFLICT, and SHA-256 tamper detection in backend/tests/integration/test_us3_documents_versioning_integrity.py"

# Launch independent US3 backend components in parallel:
Task: "T048 [P] [US3] Implement ContentInspector (libmagic + OOXML/ODF allowlist) in backend/app/infrastructure/content_inspection.py"
Task: "T049 [P] [US3] Implement DocumentRepository with FOR UPDATE concurrency locking in backend/app/infrastructure/db/repositories/document_repo.py"
```

---

## Implementation Strategy

### Phased Incremental Delivery (Strict SDD — Constitution Principles V & VI)

1. **Phase 1 (Setup)** → validate Docker/Nginx isolation + secret hygiene → sync `PROJECT_STATE.md` → **STOP & obtain explicit human approval**.
2. **Phase 2 (Foundational)** → validate DB role separation, immutability triggers, fail-closed prod JWT guard, `LocalIsolatedStorageBackend`, bootstrap → sync `PROJECT_STATE.md` → **STOP & obtain explicit human approval**.
3. **Phase 3 (US1 — MVP Governance Slice)** → verify identity/users/groups/Group Admin isolation + regression → sync `PROJECT_STATE.md` → **STOP & obtain explicit human approval**.
4. **Phase 4 (US2)** → verify folders/requests/inheritance/anti-leakage + full regression → sync `PROJECT_STATE.md` → **STOP & obtain explicit human approval**.
5. **Phase 5 (US3)** → verify atomic upload/versioning/optimistic concurrency/pre-flight SHA-256 tamper protection + full regression → sync `PROJECT_STATE.md` → **STOP & obtain explicit human approval**.
6. **Phase 6 (US4)** → verify deterministic ancestor auto-tagging & rename/move re-tagging + full regression → sync `PROJECT_STATE.md` → **STOP & obtain explicit human approval**.
7. **Phase 7 (US5)** → verify backend tag `AND`/metadata/Jalali search + RTL React UI + full regression → sync `PROJECT_STATE.md` → **STOP & obtain explicit human approval**.
8. **Phase 8 (US6 & Final Sign-Off)** → verify audit endpoints, fail-closed `503`, log scrubbing, OpenAPI contract conformance, and offline Docker Compose E2E → sync `PROJECT_STATE.md` → **STOP & obtain explicit human approval** before Feature 001 final acceptance and roadmap pruning.

---

## Requirements & Locked Decisions Traceability Matrix

| Requirement / Decision | Covering Task IDs |
|---|---|
| `FR-001` (Centralized OIDC/JWT boundary across all access paths, `AUTH_FAILURE`) | `T010`, `T017`, `T020`, `T024`, `T028`, `T031`, `T035` |
| `FR-002` (Super Admin authority + absolute Audit Log immutability exception) | `T009`, `T013`, `T023`, `T028`, `T033`, `T036`, `T068`, `T070` |
| `FR-003`–`FR-004` (User groups, multi-group membership, immediate dynamic inheritance) | `T012`, `T022`, `T031`, `T032`, `T033`, `T036`, `T039`, `T042` |
| `FR-005`–`FR-007` (Single Group Admin per group, regular member in other groups, strict 3 view-only/request privileges) | `T012`, `T022`, `T031`, `T033`, `T036`, `T039`, `T041`, `T063`, `T067`, `T069`, `T070` |
| `FR-008`–`FR-011` (Manual folders, cycle-safe rename/move, Group Admin request & Super Admin approve/name-adjust/reject, `ي/ی` `ك/ک` sibling uniqueness, structural lock) | `T012`, `T013`, `T015`, `T038`, `T039`, `T040`, `T041`, `T043` |
| `FR-012`–`FR-016` (Super Admin-only permissions, unified `Read`/`Write` downward inheritance, multi-group union, Default Deny, zero existence leakage) | `T012`, `T022`, `T024`, `T038`, `T039`, `T040`, `T042`, `T043`, `T058`, `T059` |
| `FR-017`–`FR-025` (Upload metadata, informational Classification Level, `libmagic` 50 MB atomic validation, isolated storage, SHA-256 fingerprinting, metadata editability Q2, optimistic concurrency `409 VERSION_CONFLICT` Q6, no user delete, pre-flight SHA-256 download) | `T016`, `T019`, `T027`, `T045`, `T046`, `T047`, `T048`, `T049`, `T050`, `T051` |
| `FR-026`–`FR-028` (Deterministic ancestor-path System Tags only, locked read-only, atomic folder rename/move & single-document move re-tagging via `PATCH /api/v1/admin/documents/{document_id}/move`) | `T012`, `T013`, `T053`, `T054`, `T055`, `T056`, `T072` |
| `FR-029`–`FR-030` (RTL Persian tabular panel, Jalali display/filtering, tag `AND` + upload-metadata search, zero count/existence leakage) | `T015`, `T016`, `T058`, `T059`, `T060`, `T061`, `T062`, `T063`, `T064`, `T065` |
| `FR-031`–`FR-034` (Complete append-only Audit Log, DB immutability, fail-closed `503`, zero sensitive data in logs, zero hardcoded secrets) | `T004`, `T008`, `T009`, `T013`, `T018`, `T021`, `T028`, `T067`, `T068`, `T069`, `T070`, `T073` |
| `FR-035`–`FR-036` (100% standalone offline operation + clean extension points for Features 002–005) | `T007`, `T012`, `T017`, `T019`, `T020`, `T072` |
| **Locked Decision 1** (DB Role Separation + `audit_logs` & `document_versions` triggers) | `T009`, `T011`, `T013`, `T025`, `T028`, `T068` |
| **Locked Decision 2** (Idempotent, audited Super Admin bootstrap via `BOOTSTRAP_SUPER_ADMIN_SUBJECT`) | `T004`, `T010`, `T023`, `T028` |
| **Locked Decision 3** (Group Admin auto-membership & removal guard) | `T031`, `T033`, `T036` |
| **Locked Decision 4** (Deterministic `404` on zero-visibility resource/Group Admin endpoints vs `403` on authorized-visibility forbidden actions and `/admin/*` + exact internal `AUTHZ_DENIED` audit) | `T022`, `T024`, `T031`, `T036`, `T039`, `T043`, `T047`, `T051`, `T067`, `T068`, `T070` |
| **Locked Decision 5** (Pre-flight SHA-256 download check + tamper test → `500 INTEGRITY_VERIFICATION_FAILED`) | `T019`, `T027`, `T047`, `T050`, `T051` |
| **Locked Decision 6** (Dual ISO/Jalali `document_date` with leap-year & inverted-range validation + RTL/Jalali UI) | `T016`, `T026`, `T047`, `T050`, `T058`, `T060`, `T061`, `T062`, `T065` |
| **Locked Decision 7** (Fail-closed `APP_ENV=production` startup refusal on Dev/Test Local JWT Issuer) | `T010`, `T020`, `T024`, `T028`, `T072` |

## Notes

- Every task follows `- [ ] T### [P?] [Story?] Description with exact file path` and cites `data-model.md` (`Entity.field`) on implementing tasks.
- Do NOT execute `git commit` or advance past any phase checkpoint without explicit project-owner (human) approval (Constitution Principle VI & Gate 3).
- Recommended validation before implementation: run `/speckit.analyze` to verify cross-artifact consistency across `constitution.md`, `spec.md`, `plan.md`, `data-model.md`, `contracts/openapi.yaml`, and `tasks.md`.
