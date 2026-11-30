# Implementation Plan: Core Archival Vault, Access Control & Audit Foundation (Feature 001)

**Branch**: `001-core-archival-vault` | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-core-archival-vault/spec.md` (clarified & finalized in commit `a62a154`) and Constitution `v1.1.0` (`.specify/memory/constitution.md`).

## Summary

Deliver the standalone, logically isolated Feature 001 vertical slice of **Archive-Documents** using
a clean, layered Python 3.12 / FastAPI backend backed by PostgreSQL 16 and an isolated local
filesystem storage backend behind an abstract `StorageBackend` port, paired with an RTL/Jalali
React + TypeScript + Tailwind CSS user/admin panel behind Nginx in isolated Docker Compose
networks. Every access path verifies signed `OIDC / JWT` tokens behind an abstract
`IdentityProvider` (with a fail-closed Dev/Test Local JWT Issuer refused at startup when
`APP_ENV=production`), enforces server-side `Default Deny` with downward `Read`/`Write` inheritance
and strict per-group `Group Admin` isolation, validates uploads atomically via `libmagic` + SHA-256
fingerprinting + optimistic version concurrency (`Version Conflict`), maintains deterministic
ancestor-path System Tags with automatic rename/move re-tagging, and records every event into a
fail-closed, PostgreSQL-trigger-protected append-only `audit_logs` table with zero sensitive data
leakage.

## Technical Context

**Language/Version**: Python 3.12 (backend), TypeScript 5.x / Node 20 LTS (frontend build)
**Primary Dependencies**: FastAPI, Pydantic v2, SQLAlchemy 2.0 (async + `asyncpg`), Alembic, `python-magic` (`libmagic`), `PyJWT` + `cryptography`, `jdatetime`; React 18+, Vite, Tailwind CSS, `jalaali-js`, `react-multi-date-picker`
**Storage**: PostgreSQL 16 (metadata, hierarchy closure, permissions, tags, append-only `audit_logs`) + `LocalIsolatedStorageBackend` behind abstract `StorageBackend` (isolated non-webroot Docker volume, UUID-sharded paths, SHA-256 integrity verification)
**Testing**: `pytest` + `pytest-asyncio` + `httpx` (backend unit/integration/contract/security/concurrency/DB-trigger suites), Vitest + React Testing Library (frontend RTL/Jalali/UI tests)
**Target Platform**: Linux containerized deployment via Docker + Docker Compose + Nginx reverse proxy (non-root containers, segmented internal Docker networks)
**Project Type**: Full-stack standalone web application (`backend/` + `frontend/` + `deploy/`)
**Performance Goals**: Interactive document upload/versioning/search/download under 5 seconds for standard office-sized payloads (up to 50 MB baseline); indexed O(1)-join permission and tag filtering via `folder_closure`
**Constraints**: Zero external systems or AI services required; zero hardcoded secrets; 50 MB default runtime-configured upload limit; `libmagic` strict content-type allowlist; fail-closed audit logging; fatal startup refusal if Dev/Test JWT Issuer enabled in `APP_ENV=production`
**Scale/Scope**: Enterprise standalone vault — arbitrary folder nesting depth, multi-group memberships, immutable version chains, append-only audit history, designed cleanly for Features 002–005 without breaking Feature 001 contracts

## Constitution Check

*GATE: Evaluated Pre-Design (Phase 0) and Re-Checked Post-Design (Phase 1) against Constitution `v1.1.0`.*

| Principle / Gate | Pre-Design | Post-Design | Verification Evidence & Compliance Notes |
|---|---|---|---|
| **I. Complete Architectural Independence** | PASS | PASS | Built from scratch with custom domain/service/repository layers; zero dependency on any off-the-shelf DMS or archiving platform. |
| **II. System Isolation, Contract Boundaries & Data Lifecycle Integrity** | PASS (Phased) | PASS (Phased) | Dedicated PostgreSQL 16 + non-webroot `LocalIsolatedStorageBackend` on `internal: true` Docker network; formal versioned `/api/v1` OpenAPI 3.1 contract; bit-for-bit immutable `document_versions` + SHA-256 verification on upload & download; 100% standalone without AI or external systems. Deferred retention/backup (`004`) and external/AI Box contracts (`005`) are unobstructed. |
| **III. Standard, Stable & Lock-In-Free Stack** | PASS | PASS | All chosen components (Python 3.12, FastAPI, PostgreSQL 16, React/TypeScript, Docker, Nginx, OIDC/JWT, SHA-256) are open-standard, mature, and portable. No unnecessary services (no MinIO, no Keycloak, no search cluster in Feature 001). Justified in [research.md](research.md). |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | PASS | PASS | Abstract `OIDC/JWT` boundary across UI API, programmatic API, and background workers; fatal startup guard blocks Dev/Test JWT Issuer when `APP_ENV=production`; server-side `Default Deny` + `Least Privilege`; zero existence leakage (`404` uniform denial); `libmagic` validation; zero hardcoded secrets (`.env.example` only); PostgreSQL trigger blocks `UPDATE`/`DELETE` on `audit_logs` even for Super Admin; fail-closed audit writes; log redaction filter strips tokens/secrets/payloads. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | PASS | PASS | Plan strictly implements clarified `spec.md` (`a62a154`); zero code written prior to plan/task approval; zero deferred Features 002–005 prematurely implemented. |
| **VI. Incremental Execution & Mandatory Testing** | PASS | PASS | Testing strategy defines mandatory unit, integration, contract, RBAC/Group Admin boundary, zero-leakage, optimistic concurrency, corruption, fail-closed audit, DB-trigger, Persian/Jalali, and offline regression suites; every task phase in `tasks.md` will enforce explicit human approval checkpoints. |
| **VII. Code Transparency & Synchronized Documentation** | PASS | PASS | Clean layered architecture, OpenAPI 3.1 contract, `data-model.md`, `quickstart.md`, and synchronized bilingual `PROJECT_STATE.md`. |
| **Governance — Artifact Language Policy** | PASS | PASS | `plan.md`, `research.md`, `data-model.md`, `contracts/openapi.yaml`, and `quickstart.md` authored strictly in English; `constitution.md` untouched; `PROJECT_STATE.md` synchronized in English and Persian. |
| **Phased Constitution Compliance (Features 002–005 Readiness)** | PASS | PASS | Extension points explicitly reserved without premature implementation (see Section "Extension Points for Features 002–005" below). |

**Gate Evaluation Result**: **PASS** (0 unjustified violations).

## Architecture Overview

### 1. Logical Isolation & Container Topology

```mermaid
flowchart LR
    Client["Browser / Programmatic Client"] -->|"HTTPS / HTTP"| Nginx["Nginx Reverse Proxy\n(edge_net)"]
    Nginx -->|"/ (static RTL SPA)"| Frontend["Frontend Static Bundle\n(non-root)"]
    Nginx -->|"/api/v1/*"| Backend["FastAPI Core Service\n(non-root, edge_net + internal_net)"]
    Backend -->|"SQL / ACID (internal_net: internal)"| PG["PostgreSQL 16\n(append-only audit trigger)"]
    Backend -->|"LocalIsolatedStorageBackend"| Vol["Isolated Blob Volume\n(non-webroot, UUID-sharded, 0o640)"]
```

- **Network Segmentation**:
  - `edge_net`: Connects Nginx to the frontend static assets and FastAPI backend.
  - `internal_net` (`internal: true`): Connects FastAPI to PostgreSQL 16; neither PostgreSQL nor the raw file volume is exposed on host ports in production or reachable from Nginx/external networks.
- **Non-Root & Externalized Secrets**: Every container runs as an unprivileged UID/GID. All runtime settings (DB DSN, OIDC issuer/audience/JWKS URI, `APP_ENV`, `MAX_UPLOAD_SIZE_BYTES`, allowed MIME list, storage root path) are injected via environment variables documented in `deploy/.env.example`.

### 2. Core Security, Authorization & Zero-Existence-Leakage Architecture

1. **Authentication Boundary (`backend/app/infrastructure/auth/`)**:
   - Abstract `TokenVerifier` verifies RS256/ES256 signed JWTs via JWKS on **every** access path (`UI_API`, `PROGRAMMATIC_API`, `BACKGROUND_WORKER`), extracting `sub` and mapping to an active `users` row.
   - `DevLocalJwtIssuer` lives in an isolated module and issues genuine RS256-signed JWTs verified by the exact same `TokenVerifier` pipeline.
   - **Fatal Fail-Closed Production Guard**: `Settings.validate_security_posture()` runs during FastAPI startup lifespan. If `APP_ENV == "production"` and `DEV_JWT_ISSUER_ENABLED` is true—or if `OIDC_JWKS_URI`, `OIDC_ISSUER`, or `OIDC_AUDIENCE` are missing—the process exits fatally before accepting requests.
2. **Server-Side Default Deny Authorization Engine (`backend/app/domain/authorization.py`)**:
   - Every service method requires an authenticated `ActorContext` (`user_id`, `is_super_admin`, active `group_ids`, `administered_group_ids`, `access_path`).
   - **Effective Folder Permission**: Resolved dynamically on every request via `folder_closure` → `group_folder_permissions` → `group_memberships` (`MAX(WRITE=2, READ=1)`, default `NONE=0`). Group reassignment takes effect immediately (`FR-004`).
   - **Group Admin Isolation (`FR-005`–`FR-007`, Q1, Q3)**:
     - Checked strictly per `group_id` against `groups.group_admin_user_id == actor.user_id`.
     - If a Group Admin is a member of another group `G2`, they receive zero Group Admin privileges on `G2`.
     - Group Admin activity reports and document metadata listings filter strictly through `folder_closure` joined with `group_folder_permissions` for their single administered `group_id`, eliminating any cross-group leakage of multi-group members' activity.
     - Folder creation requests validate that `parent_folder_id IS NOT NULL` and that the administered group holds `READ` or `WRITE` on `parent_folder_id`.
   - **Upload Metadata Editability (`FR-017`, Q2)**: Allowed solely when `actor.is_super_admin` OR (`document.uploaded_by == actor.user_id` AND effective folder permission is `WRITE`).
   - **Classification Level (`FR-018`)**: Never referenced by the authorization engine—strictly informational and searchable metadata.
   - **Zero Existence Leakage & Deterministic `404` vs `403` Policy (`FR-016`, `FR-030`)**:
     - Whenever an actor has **zero authorized visibility** on a target resource or group (including any non-Group-Admin calling `/group-admin/groups/{id}/*`, or any caller lacking `Read`/`Write` on a folder/document/version), direct lookups and mutations MUST return uniform `404 NOT_FOUND` (zero existence leakage).
     - Whenever an actor **already holds authorized visibility** (`Read`/`Write`) on the target resource but attempts a forbidden action (e.g., `Read`-only user attempting upload or new-version registration, or non-uploader `Write` user attempting metadata edit)—or whenever a non-Super-Admin calls `/admin/*`—the server MUST return `403 FORBIDDEN`.
     - In BOTH cases (`404` and `403`), the server MUST record the exact internal `AUTHZ_DENIED` reason code in `audit_logs`.
     - Listings and searches apply the authorization predicate inside the SQL `WHERE` clause before `COUNT(*)` and pagination.

### 3. Storage Integrity, Optimistic Concurrency & Hierarchical Auto-Tagging

- **`StorageBackend` Interface (`backend/app/domain/ports/storage.py`)**: Defines `stage_and_hash()`, `commit_staged()`, `open_verified_stream()`, and `delete_blob()` (used strictly for rollback orphan cleanup in Feature 001).
- **`LocalIsolatedStorageBackend`**: Writes incoming multipart chunks into `<storage_root>/staging/`, simultaneously enforcing `MAX_UPLOAD_SIZE_BYTES` (default 50 MB), sniffing magic bytes via `libmagic` (plus OOXML/ODF ZIP-manifest inspection), and computing SHA-256. Moves atomically (`os.replace`) into `<storage_root>/blobs/<h0:2>/<h2:4>/<version_uuid>` (`0o640`), then commits DB + Audit Log in one ACID transaction; any DB/audit failure unlinks the committed blob immediately.
- **Download Integrity Verification (`FR-025`)**: Before streaming bytes to the client, recomputes SHA-256 of the stored blob and compares against `document_versions.sha256_digest`. On mismatch, blocks delivery, commits a high-priority `INTEGRITY_VERIFICATION_FAILURE` Audit Log entry, and returns `500 INTEGRITY_VERIFICATION_FAILED`.
- **Optimistic Version Concurrency (`FR-022`, Q6)**: Locks `documents` row (`FOR UPDATE`), verifies `current_version_number == expected_version`, and rejects stale concurrent submissions atomically with `409 VERSION_CONFLICT` + Audit Log entry + staged blob cleanup.
- **Deterministic Ancestor-Path Auto-Tagging (`FR-026`–`FR-028`, Q4)**:
  - Every folder has a 1-to-1 `system_tags` record (`source_folder_id`).
  - Creating a folder or uploading a file populates `folder_system_tags` / `document_system_tags` from `folder_closure` (`depth >= 1`).
  - Renaming a folder updates `folders.name/name_normalized` and `system_tags.label/label_normalized` atomically.
  - Moving a folder validates zero cycle via `folder_closure`, updates `folder_closure` for the subtree, rebuilds descendant `folder_system_tags` and `document_system_tags`, and audits `FOLDER_MOVE` + `FOLDER_RETAG` in one ACID transaction.

### 4. Fail-Closed Audit Log & Sensitive-Data Scrubbing

- **Mutating Operations**: Insert `audit_logs` within the same ACID transaction as the domain write (rollback on audit failure).
- **Read / Download / Search / Denied / Auth-Failure Operations**: Commit `audit_logs` before returning data or error response; if audit commit fails, abort with `503 AUDIT_UNAVAILABLE`.
- **Immutability**: PostgreSQL `trg_audit_logs_immutable` trigger blocks `UPDATE` and `DELETE` (`ERRCODE 42501`), reinforced by least-privilege DB role (`SELECT, INSERT` only on `audit_logs`).
- **Sensitive-Data Scrubbing**: `AuditService` validates `safe_details` against a strict Pydantic allowlist; logging middleware strips `Authorization`, `Cookie`, `Set-Cookie`, JWT tokens, secret env vars, and raw binary/multipart bodies from all operational logs.

### 5. Extension Points for Features 002–005 (Reserved Without Premature Implementation)

| Future Slice | Structural Extension Point Preserved in Feature 001 |
|---|---|
| **Feature 002** (Productivity & Advanced Folder Governance) | Nullable `deleted_at` columns on `folders` and `documents` (soft delete/trash); `StorageBackend.open_verified_stream()` ready for sandboxed preview; `group_folder_permissions` + `folder_closure` cleanly extend to `break_inheritance` and `DENY` overrides; `system_tags` separated from future manual/controlled taxonomy tables; `sha256_digest` indexable for duplicate policy. |
| **Feature 003** (Full-Text Search & Operational Reporting) | PostgreSQL 16 supports native `tsvector`/GIN full-text indexes on an auxiliary content-index table bound to `document_versions.id` and joined through the exact same `folder_closure` authorization filter; `audit_logs` structured schema (`action_type`, `outcome`, `scope_folder_id`, `occurred_at`) directly powers future dashboards & register exports. |
| **Feature 004** (Lifecycle Governance, Backup/Export & Enterprise Controls) | `documents.lifecycle_status` (`DEFAULT 'ACTIVE'`) ready for retention/legal-hold/disposal state machine; `LocalIsolatedStorageBackend` + PostgreSQL metadata + SHA-256 digests form a self-contained, open-format verifiable export/backup bundle; `AuthorizationService` cleanly accepts future time-bound grants, check-out locks, and dynamic watermark decorators. |
| **Feature 005** (External System & AI Box Contracts) | Versioned `/api/v1` OpenAPI 3.1 boundary + layered service/port architecture ready for an ACID transactional outbox table emitting asynchronous domain events to external systems and the separate AI Box, with zero direct DB or blob-volume access ever granted outside Archive-Documents. |

## Testing & Verification Plan

Every increment in `tasks.md` MUST pass mandatory scope-appropriate tests, full regression tests,
Security & Audit Verification (Gate 4), `PROJECT_STATE.md` sync (Gate 5), and explicit human
approval (Gate 3):

1. **Unit Tests (`backend/tests/unit/`)**: Persian/Arabic normalization (`ي/ی`, `ك/ک`, whitespace), Jalali ↔ UTC conversion including leap/non-leap Esfand 30 edge cases, `libmagic` content-type allowlist/denylist classification, authorization rule matrix, and log-redaction scrubber.
2. **Integration & Database Tests (`backend/tests/integration/`)**:
   - Super Admin user/group/membership lifecycle and immediate permission update upon moving/removing a user (verifying prior uploads and audit records remain intact).
   - Group Admin strict boundary matrix: allowed actions (request folder, view own group members, view strictly group-folder-scoped activity/metadata) vs denied actions (add/remove members, edit others' metadata, edit permissions, approve requests, cross-group leakage when a Group Admin or member belongs to two groups).
   - Folder hierarchy: direct creation, Group Admin request/approve (with & without name adjustment)/reject, Persian/Arabic normalized duplicate-sibling rejection (both root and nested), cycle prevention on move, and structural lock blocking non-Super-Admin rename/move/delete.
   - Unified `Read`/`Write` downward inheritance at depth 4+, multi-group union (`Write` supersedes `Read`), zero existence leakage across listings, total counts, and direct ID lookups, and zero file deletion for regular users.
   - Atomic upload validation (empty, oversized >50 MB, spoofed executable extension, missing metadata → zero DB rows and zero orphaned disk blobs), metadata edit permissions (original uploader with active `Write` vs removed `Write` vs other users vs Super Admin), and Classification Level non-interference with access control.
   - Optimistic concurrency (`expected_version`): concurrent version uploads produce one `201` (`v2`) and one `409 VERSION_CONFLICT` with zero orphaned blobs and an Audit Log entry.
   - Bit-for-bit download and simulated disk blob corruption → blocked delivery (`500 INTEGRITY_VERIFICATION_FAILED`) + `INTEGRITY_VERIFICATION_FAILURE` Audit Log entry.
   - Deterministic ancestor-path auto-tagging across depth 4+, locked tag rejection for regular users/Group Admins, automatic descendant re-tagging on folder rename and subtree move, and multi-tag `AND` search.
   - Audit Log immutability: direct SQL `UPDATE` and `DELETE` on `audit_logs` fail with PostgreSQL trigger error (`42501`); fail-closed test proving guarded read/write operations return `503 AUDIT_UNAVAILABLE` if audit persistence fails; automated scan asserting zero JWT tokens, secrets, or payload bytes appear in `audit_logs` or app logs.
   - Fail-closed startup guard test: setting `APP_ENV=production` + `DEV_JWT_ISSUER_ENABLED=true` causes fatal startup refusal.
3. **Contract Tests (`backend/tests/contract/`)**: OpenAPI 3.1 schema conformance against [contracts/openapi.yaml](contracts/openapi.yaml) for status codes, payloads, and error envelopes (`401`, `403`, `404`, `409 VERSION_CONFLICT`, `413`, `415`, `422`, `500`, `503`).
4. **Frontend Tests (`frontend/src/**/*.test.tsx`)**: RTL layout direction, Persian/Arabic search normalization, Jalali calendar rendering & date-range filtering, tabular folder/document/version/audit views, role-aware UI controls, and API error handling (`409 VERSION_CONFLICT`, `404`, `500`).
5. **Standalone Offline Verification**: Full test suite and Docker Compose validation executed with zero external internet, IdP, MinIO, or AI Box connectivity (`SC-009`).

## Project Structure

### Documentation (this feature)

```text
specs/001-core-archival-vault/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0 technical decisions & rationale
├── data-model.md        # Phase 1 PostgreSQL 16 relational schema, indexes & triggers
├── quickstart.md        # Phase 1 reproducible local setup & validation guide
├── contracts/
│   └── openapi.yaml     # Phase 1 formal OpenAPI 3.1 REST contract (/api/v1)
├── checklists/
│   └── requirements.md  # Specification quality checklist (16/16 passing)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created yet)
```

### Source Code (repository root)

```text
backend/
├── pyproject.toml
├── alembic.ini
├── alembic/
│   └── versions/                 # Versioned PostgreSQL 16 migrations + audit_logs trigger
├── app/
│   ├── main.py                   # FastAPI entrypoint + fail-closed startup security guard
│   ├── config.py                 # Runtime-only env config (Pydantic Settings; zero hardcoded secrets)
│   ├── domain/
│   │   ├── models.py             # Core domain value objects & enums
│   │   ├── normalization.py      # Persian/Arabic (ي/ی, ك/ک) normalizer
│   │   ├── jalali.py             # Strict Jalali <-> canonical UTC/date conversion
│   │   ├── authorization.py      # Server-side Default Deny RBAC/ABAC & Group Admin rules
│   │   └── ports/
│   │       ├── storage.py        # Abstract StorageBackend interface
│   │       └── identity.py       # Abstract TokenVerifier / IdentityProvider interface
│   ├── application/
│   │   ├── audit_service.py      # Fail-closed append-only AuditService + safe_details allowlist
│   │   ├── audit_query_service.py # Super Admin global & Group Admin folder-scoped audit/activity queries
│   │   ├── bootstrap_service.py  # Idempotent, audited Super Admin bootstrap via BOOTSTRAP_SUPER_ADMIN_SUBJECT
│   │   ├── user_group_service.py # Super Admin user/group/membership & Group Admin services
│   │   ├── folder_service.py     # Direct folder CRUD, closure maintenance, requests, re-tagging
│   │   ├── permission_service.py # Group-to-folder READ/WRITE grants & effective inheritance
│   │   ├── system_tag_service.py # Deterministic ancestor-path System Tag assignment & atomic re-tagging
│   │   └── document_service.py   # Atomic upload, libmagic/SHA-256, metadata edit, move, versioning, search, download
│   ├── cli/
│   │   └── bootstrap_super_admin.py # Safe idempotent Super Admin bootstrap CLI command
│   ├── infrastructure/
│   │   ├── db/
│   │   │   ├── session.py        # Async SQLAlchemy 2.0 engine & session factory
│   │   │   ├── orm_models.py     # PostgreSQL 16 ORM mappings (13 tables across 11 schema groups)
│   │   │   └── repositories/     # Scoped repositories (user_group, folder_permission, document, system_tag, audit)
│   │   ├── storage/
│   │   │   └── local_isolated.py # LocalIsolatedStorageBackend (non-webroot, UUID-sharded, atomic)
│   │   ├── auth/
│   │   │   ├── oidc_verifier.py  # Production OIDC/JWT JWKS verifier
│   │   │   └── dev_issuer.py     # Isolated Dev/Test Local JWT Issuer (blocked in production)
│   │   ├── content_inspection.py # libmagic + OOXML/ODF strict allowlist validator
│   │   └── logging_redaction.py  # Structured log scrubber (zero tokens/secrets/payloads)
│   └── api/
│       ├── deps.py               # Auth dependency, ActorContext, access_path tagging
│       ├── errors.py             # Standard ErrorResponse & deterministic 404/403 zero-leakage handlers
│       └── v1/
│           ├── router.py         # /api/v1 router assembly
│           ├── schemas_*.py      # Pydantic v2 schemas (identity_groups, folders, documents)
│           ├── health.py
│           ├── identity.py       # /me (+ non-prod dev issuer route mounted only when non-prod)
│           ├── admin_users.py
│           ├── admin_groups.py
│           ├── group_admin.py
│           ├── folders.py
│           ├── folder_requests.py
│           ├── permissions.py
│           ├── documents.py
│           └── audit_logs.py
└── tests/
    ├── conftest.py               # Isolated test DB, temp storage volume, DevLocalJwtIssuer fixtures
    ├── unit/
    ├── integration/
    └── contract/

frontend/
├── package.json
├── tsconfig.json
├── vite.config.ts
├── tailwind.config.ts
├── index.html                    # dir="rtl" lang="fa"
└── src/
    ├── main.tsx
    ├── api/                      # Typed OpenAPI client + bearer JWT session manager
    ├── utils/
    │   ├── persian.ts            # ي/ی, ك/ک normalization & RTL helpers
    │   └── jalali.ts             # Solar Hijri display & date-range conversion
    ├── components/               # Reusable RTL tables, Jalali date picker, upload modal, tag badges
    └── pages/
        ├── VaultPanelPage.tsx    # Tabular folder/document browser, metadata/tag search, version history, download
        ├── GroupAdminPage.tsx    # Folder requests + view-only group members/activity/documents
        └── SuperAdminPage.tsx    # Users, groups, Group Admins, folder tree/requests, permissions, global audit logs

deploy/
├── .env.example                  # Documented runtime configuration template (zero real secrets)
├── docker-compose.yml            # Isolated edge_net + internal_net (internal: true), non-root services
├── backend.Dockerfile            # Non-root Python 3.12 + libmagic runtime
├── frontend.Dockerfile           # Multi-stage Vite build -> non-root static bundle
├── postgres/
│   └── init-roles.sql            # Migration/Admin DB role vs least-privilege Runtime DB role grants
└── nginx/
    └── nginx.conf                # Reverse proxy (/ -> SPA, /api/v1 -> FastAPI; zero storage exposure)
```

**Structure Decision**: Full-stack modular separation (`backend/`, `frontend/`, `deploy/`) matching
Option 2 of the Spec Kit plan template, with clean hexagonal boundaries (`domain/ports/`) inside
`backend/app/` to decouple storage and identity providers without introducing unnecessary
microservices or extra containers.

## Complexity Tracking

| Addition | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Materialized `folder_closure` table alongside `folders.parent_id` | Enables indexed O(1)-join downward `Read`/`Write` permission checks, multi-group union, cycle prevention, and Group Admin scoped audit queries across arbitrary nesting depth (`FR-006`, `FR-008`, `FR-014`, `FR-015`). | Pure recursive CTEs run repeated tree walks on every permission-checked search/count query; PostgreSQL `ltree` forbids Persian/Unicode labels (`FR-010`). |
| Abstract `StorageBackend` + `TokenVerifier` port interfaces | Guarantees Principle II/III lock-in-free portability so S3/MinIO or enterprise OIDC IdPs plug in later with zero core domain rewrites while keeping Feature 001 lean (no MinIO or Keycloak container). | Hard-coupling local file paths or mock dev auth headers into services creates vendor lock-in and dangerous auth-bypass regressions. |
