# Technical Research & Architectural Decisions: Core Archival Vault, Access Control & Audit Foundation (Feature 001)

**Feature Branch**: `001-core-archival-vault`
**Date**: 2026-11-29
**Status**: Phase 0 Complete — All Technical Decisions Resolved

This document justifies every technology and architectural decision for Feature 001 against
Constitution `v1.1.0` (Principles I–VII) and Feature 001 `spec.md` (`FR-001`–`FR-036`).

---

## 1. Backend Application Stack

- **Decision**: Python 3.12 + FastAPI + Pydantic v2 + SQLAlchemy 2.0 (async with `asyncpg`) + Alembic.
- **Rationale**:
  - Mature, open-standard, lock-in-free ecosystem (Principle III) with strong long-term support.
  - Pydantic v2 enforces strict, schema-driven server-side input validation (`FR-019`, Principle IV) before domain services execute.
  - FastAPI generates canonical OpenAPI 3.1 contracts natively, aligning directly with `contracts/openapi.yaml` and future Feature 005 external/AI contract boundaries.
  - SQLAlchemy 2.0 async + Alembic provides explicit transaction control for atomic ingestion/re-tagging, row-level locking for optimistic concurrency (`FR-022`), and repeatable versioned database migrations.
- **Alternatives Considered**:
  - *Django + DRF*: Strong ORM and admin, but heavier monolithic conventions and weaker native async/OpenAPI 3.1 contract-first ergonomics for an isolated custom archival core.
  - *Go (Gin/Echo)* or *Node.js (NestJS)*: Viable alternatives, but Python 3.12 aligns with the workspace baseline, offers mature `libmagic` and Jalali libraries, and provides clean readability and strong typing with Pydantic v2 / SQLAlchemy 2.0.

---

## 2. Primary Relational Database

- **Decision**: PostgreSQL 16.
- **Rationale**:
  - Open-standard relational engine with zero vendor lock-in and strong data portability (Principle III).
  - Full ACID transactions guarantee atomicity across multi-step operations (upload + version creation + tag assignment + fail-closed audit logging; folder move + closure rebuild + descendant re-tagging).
  - Native `UNIQUE INDEX ... NULLS NOT DISTINCT` (PostgreSQL 15+) enforces Persian/Arabic normalized duplicate-sibling folder prevention cleanly for **both** root folders (`parent_id IS NULL`) and nested folders (`FR-010`).
  - Supports **database-level `BEFORE UPDATE OR DELETE` triggers** on `audit_logs`, enforcing absolute immutability even against the Super Admin and application DB roles (`FR-002`, `FR-033`).
  - Native full-text search and `pg_trgm` readiness provide a zero-migration-shock path for Feature 003 (standalone authorized full-text search) without adding external search engines prematurely.
- **Alternatives Considered**:
  - *MySQL / MariaDB*: Lacks PostgreSQL's `NULLS NOT DISTINCT`, weaker transactional DDL, and less flexible trigger/index ergonomics for hierarchical archival workloads.
  - *Document NoSQL databases*: Weaker multi-entity ACID guarantees for atomic folder-tree re-tagging, optimistic version concurrency, and strict referential integrity.

---

## 3. Folder Hierarchy, Downward Permission Inheritance & Ancestor Re-Tagging

- **Decision**: Hybrid **Adjacency List (`folders.parent_id`) + Materialized Closure Table (`folder_closure`)** combined with **Folder-Linked `system_tags` (`source_folder_id`)** and join tables (`folder_system_tags`, `document_system_tags`).
- **Rationale**:
  - **Downward Inheritance & Multi-Group Union (`FR-014`, `FR-015`)**: Evaluating a user's effective permission (`NONE` / `READ` / `WRITE`) on any folder or document at arbitrary depth becomes a single indexed join (`folder_closure` → `group_folder_permissions` → `group_memberships`), taking the maximum rank (`WRITE > READ`) across all current groups.
  - **Cycle Prevention (`FR-008`)**: Moving folder `F` under `P` is rejected in O(1) if `(ancestor_id = F, descendant_id = P)` exists in `folder_closure`.
  - **Automatic Ancestor Re-Tagging (`FR-026`, `FR-028`)**:
    - Because each `system_tags` row is 1-to-1 with its `source_folder_id`, **renaming** a folder updates `system_tags.label` and `system_tags.label_normalized` in a single atomic statement and immediately reflects across all descendant folders and documents.
    - **Moving** a folder/file atomically updates `folder_closure` for the moved subtree and synchronizes `folder_system_tags` / `document_system_tags` from `folder_closure` (`depth > 0`) inside the same PostgreSQL ACID transaction.
  - **Unicode / Persian Safety**: Works cleanly with arbitrary Persian/Arabic/Unicode folder names and arbitrary nesting depth.
- **Alternatives Considered**:
  - *PostgreSQL `ltree`*: Restricted to ASCII alphanumeric/underscore path labels—incompatible with Persian/Unicode manual folder names (`FR-010`).
  - *Adjacency List + Recursive CTE Only*: Works for small trees, but forces repeated recursive walks on every permission-filtered document listing/search (`FR-030`) and complicates index-backed Group Admin scoped audit queries (`FR-006`).
  - *Nested Sets*: Expensive full-tree renumbering locks on frequent folder inserts/moves.

---

## 4. Isolated File Storage & Atomic Write / Rollback Strategy

- **Decision**: Define an abstract `StorageBackend` protocol/interface in the core boundary, backed in Feature 001 by `LocalIsolatedStorageBackend` storing bit-for-bit payloads on an isolated persistent Docker volume strictly outside any webroot, using opaque UUID-sharded paths (`<storage_root>/blobs/<uuid[0:2]>/<uuid[2:4]>/<version_uuid>`), streaming SHA-256 verification, and atomic temp-file write + orphan cleanup on rollback.
- **Rationale**:
  - Satisfies Principle II & `FR-020` (logically isolated, security-protected storage with zero direct external access and zero path-traversal risk because user-supplied filenames are stored only as metadata, never used in disk paths).
  - Satisfies Principle III (keeps Feature 001 lean—no MinIO/S3 container overhead—while enabling future S3/MinIO or object-storage adapters behind `StorageBackend` with zero changes to domain or API logic).
  - **Atomicity (`FR-019`, `FR-021`)**:
    1. Stream upload directly into `<storage_root>/staging/<tmp_uuid>.tmp`, simultaneously enforcing the max size limit (default 50 MB), sniffing initial bytes via `libmagic`, and computing the streaming **SHA-256** digest.
    2. Validate metadata, size, and detected content type before opening/committing the DB transaction; if validation fails, immediately unlink the staging file and write a failed-upload Audit Log entry.
    3. `fsync` staging file and atomically move (`os.replace`) to the final opaque `storage_key` path (`0o640` permissions, non-root owner).
    4. Commit DB transaction (`documents` + `document_versions` + `document_system_tags` + `audit_logs`).
    5. If DB/audit commit fails for any reason, immediately unlink the newly written `storage_key` blob in the `except` handler (guaranteeing zero orphaned stored payloads).
  - **Download Integrity Verification (`FR-025`)**: Every download reads the blob while recomputing SHA-256 before/during verified delivery; to prevent streaming corrupted bytes to the client on mismatch, payloads up to the configured baseline (50 MB) are verified against `document_versions.sha256_digest` prior to committing the response headers/stream (or via pre-flight verification pass), ensuring zero corrupted bytes are ever served silently and an `INTEGRITY_VERIFICATION_FAILED` audit entry is committed immediately.
- **Alternatives Considered**:
  - *MinIO / S3 in Feature 001*: Adds unnecessary operational service complexity for the first vertical slice (Principle III YAGNI); cleanly deferred behind `StorageBackend`.
  - *PostgreSQL `BYTEA` / Large Objects*: Bloats primary database backups, WAL volume, and memory footprint; poor separation between metadata and binary archival storage.

---

## 5. Content Inspection (`libmagic`) & Runtime-Configured Upload Policy

- **Decision**: Real payload inspection via `libmagic` (`python-magic`) paired with strict runtime-configured allowlist and size cap (default baseline: `MAX_UPLOAD_SIZE_BYTES=52428800` [50 MB]), rejecting empty payloads (`0` bytes), oversized payloads, spoofed extensions, executable binaries, scripts, HTML/SVG active content, and unrecognized archives.
- **Rationale**:
  - Enforces `FR-019` (clarified Q5): real payload content/type verification rather than trusting client-supplied `Content-Type` headers or filename extensions.
  - Default allowlist categories (configurable via environment variables, never hardcoded as immutable constants):
    - Portable documents: `application/pdf`
    - Office documents: OOXML/ODF formats (`application/vnd.openxmlformats-officedocument.*`, `application/vnd.oasis.opendocument.*`, legacy `application/msword`, `application/vnd.ms-excel`, `application/vnd.ms-powerpoint`), verifying ZIP-container Office documents by inspecting internal manifest entries rather than accepting arbitrary `application/zip` files.
    - Scanned/raster images: `image/jpeg`, `image/png`, `image/tiff` (explicitly excluding `image/svg+xml` due to embedded script XSS risk).
    - Plain text: `text/plain` (excluding `text/html`, `text/javascript`, `text/x-shellscript`, `application/x-executable`, `application/x-dosexec`, `application/x-elf`, `application/x-mach-binary`).
- **Alternatives Considered**:
  - *Filename extension / client `Content-Type` header only*: Trivially spoofed; violates `FR-019` and Principle IV.
  - *External antivirus daemon in Feature 001*: Deferred to future operational hardening; `UploadContentScanner` hook leaves a clean extension point without adding extra containers now.

---

## 6. Centralized Enterprise Identity Boundary (`OIDC / JWT`) & Fail-Closed Dev/Test Guard

- **Decision**: Abstract `IdentityProvider` / `TokenVerifier` interface validating signed `OIDC / JWT` tokens (RS256/ES256 via JWKS, verifying signature, `iss`, `aud`, `exp`, `nbf`, `sub`) across every access path (UI API, programmatic API, background workers), storing zero user passwords in Archive-Documents. Provide an isolated **Dev/Test Local JWT Issuer** strictly for local development and automated testing, guarded by a **fatal fail-closed startup check** whenever `APP_ENV=production`.
- **Rationale**:
  - Satisfies `FR-001` and Principle IV (centralized enterprise authentication boundary, zero local passwords, uniform verification across all access paths).
  - Keeps Feature 001 lean (no Keycloak container overhead) while exercising the exact same cryptographic JWT verification middleware in tests and local runs.
  - **Mandatory Fail-Closed Guard**: On application boot, configuration validation checks `APP_ENV`. If `APP_ENV == "production"` and `DEV_JWT_ISSUER_ENABLED` is truthy (or `OIDC_JWKS_URI` / `OIDC_ISSUER` / `OIDC_AUDIENCE` are missing), the process terminates immediately with a non-zero exit code before binding any network port. Furthermore, dev token routes are conditionally excluded from the router in production and no auth-bypass flag exists anywhere in the codebase.
  - **User Identity Mapping**: Verified JWT `sub` maps to `users.external_subject`. Authorization roles (`is_super_admin`, `groups.group_admin_user_id`, `group_memberships`, `group_folder_permissions`) are resolved dynamically from PostgreSQL on every request so Super Admin group reassignments take effect immediately (`FR-004`).
- **Alternatives Considered**:
  - *Bundling Keycloak in Feature 001*: Heavy operational footprint unnecessary for Feature 001 core validation; any standard OIDC IdP plugs directly into `OIDC_JWKS_URI` without code changes.
  - *Mock header auth (`X-User-Id`) in dev/test*: Creates dangerous auth-bypass paths that diverge from production token verification; rejected in favor of real signed JWTs through the identical verifier.

---

## 7. Fail-Closed, Append-Only Audit Log & Sensitive-Data Scrubbing

- **Decision**: Dedicated append-only `audit_logs` table protected by a PostgreSQL `BEFORE UPDATE OR DELETE` trigger + DB-role privilege restriction (`INSERT, SELECT` only) + fail-closed execution wrappers + allowlisted `safe_details` JSONB schema + redacting log formatter.
- **Rationale**:
  - **Absolute Immutability (`FR-002`, `FR-033`)**: Trigger blocks any `UPDATE` or `DELETE` at the PostgreSQL engine layer regardless of whether the request originates from Super Admin or application code.
  - **Fail-Closed Semantics (`FR-033`)**:
    - Mutating operations write their `audit_logs` row inside the **same DB transaction**; audit failure rolls back the entire mutation and triggers blob cleanup.
    - Read/download/list/search operations commit their `audit_logs` row **before** returning results or streaming file bytes; audit failure aborts the response with `503 AUDIT_UNAVAILABLE`.
    - Authentication failures and authorization denials write an `audit_logs` row in an independent short transaction prior to returning `401`/`404`/`403`; if audit persistence fails, return `503 AUDIT_UNAVAILABLE`.
  - **Group Admin Scoped Audit Queries (`FR-006`)**: Storing `scope_folder_id` (and `target_id` / `secondary_target_id`) on `audit_logs` allows Group Admin audit summary queries to join strictly against `folder_closure` + `group_folder_permissions` for their single administered `group_id`—guaranteeing zero cross-group activity or metadata leakage for multi-group members.
  - **Zero Sensitive Data (`FR-034`)**: `safe_details` accepts only strictly typed, allowlisted fields (e.g., `changed_fields`, `proposed_name`, `approved_name`, `version_number`, `expected_version`, `retagged_count`). Structured application logs pass through a redaction filter scrubbing `Authorization`, `Cookie`, `Set-Cookie`, bearer tokens, secrets, and raw multipart/binary bodies.
- **Alternatives Considered**:
  - *Async fire-and-forget audit queue*: Violates fail-closed requirement (`FR-033`) because operations could succeed without persisted audit proof.

---

## 8. Persian/Arabic Normalization & Jalali (Solar Hijri) Calendar Conversion

- **Decision**: Shared deterministic normalization rule (`ي`/`ى` → `ی`, `ك` → `ک`, trim + collapse internal whitespace, lowercase Latin characters for comparison) implemented identically on backend (`app/domain/normalization.py`) and frontend (`src/utils/persian.ts`); Jalali ↔ Gregorian/UTC conversion via `jdatetime` on backend and `jalaali-js` (with `react-multi-date-picker` + Persian calendar locale) on frontend, exchanging canonical ISO-8601 UTC timestamps (`TIMESTAMPTZ`) and ISO `YYYY-MM-DD` dates over `/api/v1/`.
- **Rationale**:
  - Guarantees identical normalization for duplicate-sibling folder enforcement (`FR-010`), tag searches (`FR-030`), and metadata searches (`FR-029`).
  - Backend validates Jalali date inputs strictly (rejecting invalid non-leap Esfand 30 dates such as `1402-12-30` while accepting leap `1403-12-30`) when Jalali query parameters are accepted or converted, while storing canonical UTC timestamps internally for deterministic ordering and timezone-independent audit records.
- **Alternatives Considered**:
  - *Storing Jalali date strings as primary DB timestamps*: Breaks standard chronological sorting, timezone math, and international interoperability; rejected in favor of canonical UTC `TIMESTAMPTZ` / `DATE` with deterministic Jalali conversion.

---

## 9. Frontend Architecture & Isolated Container Deployment

- **Decision**: React + TypeScript (Vite) + Tailwind CSS (`dir="rtl"`, logical CSS spacing, Vazirmatn/self-hosted Persian font asset for offline/standalone operation) served behind Nginx reverse proxy in Docker Compose with segmented internal networks (`edge_net` and `internal_net` with `internal: true`).
- **Rationale**:
  - **100% Standalone Offline Operation (`FR-035`)**: Bundling fonts and static assets locally ensures the RTL Persian UI works with zero internet or CDN dependencies.
  - **Network Isolation (Principle II)**: Only Nginx exposes the application HTTP/HTTPS entrypoint; FastAPI, PostgreSQL 16, and the isolated blob volume are unreachable from outside the internal Docker networks.
  - **Non-Root & Zero Hardcoded Secrets (Principle IV)**: All containers run under dedicated non-root UID/GID; all secrets, DB credentials, OIDC settings, and upload policy limits come exclusively from runtime environment variables (`.env.example` template only).
- **Alternatives Considered**:
  - *Exposing FastAPI or PostgreSQL ports publicly by default*: Weakens logical/network isolation; rejected.
