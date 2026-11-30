# Relational Data Model: Core Archival Vault, Access Control & Audit Foundation (Feature 001)

**Feature Branch**: `001-core-archival-vault`
**Date**: 2026-11-29
**Database Engine**: PostgreSQL 16 (ACID transactions, `NULLS NOT DISTINCT`, `TIMESTAMPTZ`, `UUID`, `JSONB`, immutability triggers)

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
    users ||--o{ group_memberships : "belongs to"
    groups ||--o{ group_memberships : "contains"
    users ||--o{ groups : "administers (group_admin_user_id)"
    groups ||--o{ group_folder_permissions : "has grants"
    folders ||--o{ group_folder_permissions : "receives grants"
    folders ||--o{ folders : "parent_id"
    folders ||--o{ folder_closure : "ancestor_id / descendant_id"
    groups ||--o{ folder_creation_requests : "scoped to"
    folders ||--o{ folder_creation_requests : "parent_folder_id"
    users ||--o{ folder_creation_requests : "requested_by / reviewed_by"
    folders ||--o{ documents : "contains"
    documents ||--o{ document_versions : "has versions"
    folders ||--|| system_tags : "source_folder_id"
    folders ||--o{ folder_system_tags : "tagged with"
    system_tags ||--o{ folder_system_tags : "applied to folders"
    documents ||--o{ document_system_tags : "tagged with"
    system_tags ||--o{ document_system_tags : "applied to documents"
    users ||--o{ audit_logs : "actor_user_id (nullable)"
```

---

## 2. Canonical Normalization & Encoding Rules

- **Persian/Arabic Normalization (`normalize_fa(text)`)**:
  - Replace Arabic Yeh `ي` (`U+064A`) and Alef Maksura `ى` (`U+0649`) with Persian Yeh `ی` (`U+06CC`).
  - Replace Arabic Kaf `ك` (`U+0643`) with Persian Kaf `ک` (`U+06A9`).
  - Trim leading/trailing whitespace, collapse repeated internal whitespace to a single space, and apply Unicode NFC + lowercase for Latin characters.
  - Computed in the application domain service on every write and query, and persisted in `*_normalized` columns for deterministic indexing and uniqueness enforcement.
- **Canonical Timestamps**: All `*_at` columns use `TIMESTAMPTZ` stored in UTC. `documents.document_date` uses canonical ISO `DATE` (converted to/from Jalali Solar Hijri at the API/UI boundary).

---

## 3. Table Definitions

### 3.1 `users`

Represents enterprise actors synchronized/provisioned from the centralized enterprise identity boundary (zero passwords stored).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Immutable internal actor ID |
| `external_subject` | `VARCHAR(255)` | `NOT NULL UNIQUE` | Verified OIDC/JWT `sub` claim |
| `username` | `VARCHAR(150)` | `NOT NULL UNIQUE` | Normalized login/display handle |
| `display_name` | `VARCHAR(255)` | `NOT NULL` | Human-readable name (Persian/English) |
| `display_name_normalized` | `VARCHAR(255)` | `NOT NULL` | Normalized for search |
| `email` | `VARCHAR(255)` | `NULL UNIQUE` | Optional enterprise email |
| `is_super_admin` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Super Admin flag (`FR-002`) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Deactivated users denied server-side |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Canonical UTC timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Updated on profile/status change |

**Indexes**: `UNIQUE (external_subject)`, `UNIQUE (username)`, `INDEX idx_users_active (is_active)`.

---

### 3.2 `groups`

Organizational user groups managed exclusively by the Super Admin. Enforces **at most one dedicated Group Admin per group** via scalar FK `group_admin_user_id`.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Immutable Group ID |
| `name` | `VARCHAR(200)` | `NOT NULL` | Manual display name |
| `name_normalized` | `VARCHAR(200)` | `NOT NULL UNIQUE` | Normalized unique group name |
| `group_admin_user_id` | `UUID` | `NULL REFERENCES users(id) ON DELETE RESTRICT` | Dedicated Group Admin for this group (`FR-005`) |
| `created_by` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | Super Admin creator |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Business Invariants**:
- Assigning `group_admin_user_id = U` automatically ensures `(group_id, U)` exists in `group_memberships` inside the same transaction so the Group Admin inherits their group's folder permissions (`FR-006`).
- If `U` is also a member of another group `G2` where `G2.group_admin_user_id != U`, `U` is strictly a regular member of `G2` (`FR-005`, Q1).
- Removing `U` from `group_memberships` of `G` when `G.group_admin_user_id = U` requires first reassigning or clearing `G.group_admin_user_id` (preventing dangling Group Admin authority).

---

### 3.3 `group_memberships`

Many-to-many user-to-group assignments enabling concurrent multi-group membership and immediate dynamic permission inheritance (`FR-003`, `FR-004`).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `group_id` | `UUID` | `NOT NULL REFERENCES groups(id) ON DELETE CASCADE` | |
| `user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | |
| `assigned_by` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | Super Admin who granted membership |
| `assigned_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Primary Key & Indexes**: `PRIMARY KEY (group_id, user_id)`, `INDEX idx_group_memberships_user (user_id)`.

---

### 3.4 `folders`

Manual hierarchical folder tree (`FR-008`, `FR-010`, `FR-011`).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Immutable Folder ID |
| `parent_id` | `UUID` | `NULL REFERENCES folders(id) ON DELETE RESTRICT` | `NULL` for root-level folders |
| `name` | `VARCHAR(255)` | `NOT NULL CHECK (btrim(name) <> '')` | Manual display name |
| `name_normalized` | `VARCHAR(255)` | `NOT NULL CHECK (btrim(name_normalized) <> '')` | Normalized (`ي/ی`, `ك/ک`) |
| `created_by` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | Super Admin or requesting Group Admin |
| `approved_by` | `UUID` | `NULL REFERENCES users(id) ON DELETE RESTRICT` | Super Admin approver (if via request) |
| `source_request_id` | `UUID` | `NULL UNIQUE` | Link to originating `folder_creation_requests.id` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | *Reserved extension point for Feature 002 soft delete; always `NULL` in Feature 001* |

**Unique Constraint (Root + Non-Root Duplicate Sibling Prevention — `FR-010`)**:
```sql
CREATE UNIQUE INDEX uq_folders_parent_name_norm
    ON folders (parent_id, name_normalized)
    NULLS NOT DISTINCT;
```
- Prevents two root folders (`parent_id IS NULL`) or two sibling subfolders under the same `parent_id` from sharing a normalized name (e.g., `ك` vs `ک`, `ي` vs `ی`), while allowing identical folder names under *different* parents.

**Additional Indexes**: `INDEX idx_folders_parent (parent_id)`, `INDEX idx_folders_name_norm (name_normalized)`.

---

### 3.5 `folder_closure`

Materialized transitive closure of `folders` for O(1)-indexed downward inheritance, cycle prevention, and ancestor-path tag synchronization.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `ancestor_id` | `UUID` | `NOT NULL REFERENCES folders(id) ON DELETE CASCADE` | |
| `descendant_id` | `UUID` | `NOT NULL REFERENCES folders(id) ON DELETE CASCADE` | |
| `depth` | `INTEGER` | `NOT NULL CHECK (depth >= 0)` | `0` = self, `1` = direct child, `N` = ancestor at distance `N` |

**Primary Key & Indexes**:
- `PRIMARY KEY (ancestor_id, descendant_id)`
- `INDEX idx_folder_closure_descendant (descendant_id, depth)`
- `INDEX idx_folder_closure_ancestor_depth (ancestor_id, depth)`

**Invariants**:
- Every folder `F` has a self-link `(F, F, 0)`.
- **Cycle Prevention on Move (`FR-008`)**: Moving `F` under `new_parent_id` is rejected if `EXISTS (SELECT 1 FROM folder_closure WHERE ancestor_id = F AND descendant_id = new_parent_id)`.
- **Atomic Subtree Move**: Inside a single transaction, delete old cross-boundary closure rows for all descendants of `F`, insert new closure rows from `new_parent_id`'s ancestors to `F`'s descendants, then rebuild `folder_system_tags` and `document_system_tags` for the moved subtree.

---

### 3.6 `folder_creation_requests`

Workflow table for Group Admin folder creation proposals (`FR-009`, Q3).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Request ID |
| `group_id` | `UUID` | `NOT NULL REFERENCES groups(id) ON DELETE RESTRICT` | Administered group of requesting Group Admin |
| `requested_by` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | Group Admin user ID |
| `parent_folder_id` | `UUID` | `NOT NULL REFERENCES folders(id) ON DELETE RESTRICT` | `NOT NULL` enforces Q3: Group Admin can never target root level |
| `proposed_name` | `VARCHAR(255)` | `NOT NULL CHECK (btrim(proposed_name) <> '')` | Manual name proposed by Group Admin |
| `proposed_name_normalized` | `VARCHAR(255)` | `NOT NULL` | Normalized proposed name |
| `approved_name` | `VARCHAR(255)` | `NULL` | Final name confirmed/adjusted by Super Admin upon approval |
| `approved_name_normalized` | `VARCHAR(255)` | `NULL` | Normalized approved name |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'))` | |
| `reviewed_by` | `UUID` | `NULL REFERENCES users(id) ON DELETE RESTRICT` | Super Admin reviewer |
| `reviewed_at` | `TIMESTAMPTZ` | `NULL` | Decision timestamp |
| `decision_reason` | `TEXT` | `NULL` | Optional approval note or rejection reason |
| `created_folder_id` | `UUID` | `NULL UNIQUE REFERENCES folders(id) ON DELETE RESTRICT` | Populated atomically on `APPROVED` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**State Transitions**:
- `PENDING → APPROVED` (Super Admin only; validates `approved_name_normalized` uniqueness under `parent_folder_id`, creates folder, populates `folder_closure` & `folder_system_tags`, sets `created_folder_id`, logs audit).
- `PENDING → REJECTED` (Super Admin only; creates no folder, persists `decision_reason`, logs audit).
- Terminal states (`APPROVED`, `REJECTED`) MUST NOT transition again (`409 Conflict` if re-submitted).

**Indexes**: `INDEX idx_folder_requests_status (status, created_at DESC)`, `INDEX idx_folder_requests_group (group_id, created_at DESC)`.

---

### 3.7 `group_folder_permissions`

Super Admin-managed group access grants on folders with automatic downward inheritance (`FR-012`–`FR-016`).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Grant ID |
| `group_id` | `UUID` | `NOT NULL REFERENCES groups(id) ON DELETE CASCADE` | |
| `folder_id` | `UUID` | `NOT NULL REFERENCES folders(id) ON DELETE CASCADE` | |
| `permission_level` | `VARCHAR(10)` | `NOT NULL CHECK (permission_level IN ('READ', 'WRITE'))` | Unified two-level model (`FR-013`) |
| `granted_by` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | Super Admin |
| `granted_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Unique Constraint & Indexes**:
- `UNIQUE (group_id, folder_id)`
- `INDEX idx_gfp_folder (folder_id)`
- `INDEX idx_gfp_group (group_id)`

**Effective Permission Resolution Query (Downward Inheritance + Multi-Group Union)**:
```sql
SELECT MAX(CASE gfp.permission_level WHEN 'WRITE' THEN 2 WHEN 'READ' THEN 1 ELSE 0 END) AS effective_rank
FROM folder_closure fc
JOIN group_folder_permissions gfp ON gfp.folder_id = fc.ancestor_id
JOIN group_memberships gm ON gm.group_id = gfp.group_id
WHERE fc.descendant_id = :target_folder_id
  AND gm.user_id = :actor_user_id;
```
- `0` / `NULL` → **Default Deny** (`NONE`); `1` → `READ`; `2` → `WRITE` (`WRITE` supersedes `READ`, `FR-015`).
- Super Admin short-circuits to full administrative access (still obeying Audit Log immutability).
- Extension Point (Feature 002): Adding `break_inheritance` on `folders` or `effect = 'DENY'` on `group_folder_permissions` extends this exact query cleanly without breaking Feature 001 schemas.

---

### 3.8 `documents`

Logical archival document records with upload metadata, optimistic version counter, and extensible lifecycle placeholders (`FR-017`–`FR-022`, `FR-036`).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Immutable Document ID |
| `folder_id` | `UUID` | `NOT NULL REFERENCES folders(id) ON DELETE RESTRICT` | Containing folder |
| `document_number` | `VARCHAR(150)` | `NOT NULL CHECK (btrim(document_number) <> '')` | Mandatory upload metadata |
| `document_number_normalized` | `VARCHAR(150)` | `NOT NULL` | Normalized for Persian/Arabic search |
| `document_date` | `DATE` | `NOT NULL` | Mandatory upload metadata (canonical date) |
| `document_source` | `VARCHAR(255)` | `NOT NULL CHECK (btrim(document_source) <> '')` | Mandatory Source/Origin |
| `document_source_normalized` | `VARCHAR(255)` | `NOT NULL` | Normalized for search |
| `classification_level` | `VARCHAR(20)` | `NOT NULL CHECK (classification_level IN ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'))` | Informational & searchable label ONLY (`FR-018`) |
| `description` | `TEXT` | `NULL` | Optional upload metadata |
| `description_normalized` | `TEXT` | `NULL` | Normalized for search |
| `current_version_number` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK (current_version_number >= 1)` | Optimistic concurrency token (`FR-022`, Q6) |
| `latest_version_id` | `UUID` | `NULL REFERENCES document_versions(id) DEFERRABLE INITIALLY DEFERRED` | Points to current latest immutable version |
| `uploaded_by` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | Immutable original uploader/owner identity (`FR-017`, `FR-021`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Immutable canonical ingestion timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Updated on metadata edit or new version |
| `lifecycle_status` | `VARCHAR(30)` | `NOT NULL DEFAULT 'ACTIVE'` | *Reserved extension point for Feature 004 retention/legal hold/disposal* |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` | *Reserved extension point for Feature 002 soft delete; always `NULL` in Feature 001* |

**Indexes**:
- `INDEX idx_documents_folder_created (folder_id, created_at DESC, id ASC)` (deterministic pagination)
- `INDEX idx_documents_number_norm (document_number_normalized)`
- `INDEX idx_documents_source_norm (document_source_normalized)`
- `INDEX idx_documents_date (document_date)`
- `INDEX idx_documents_classification (classification_level)`
- `INDEX idx_documents_uploaded_by (uploaded_by)`

**Optimistic Concurrency Enforcement (`FR-022`, Q6)**:
- New-version service acquires a row lock (`SELECT current_version_number FROM documents WHERE id = :doc_id FOR UPDATE`) and checks `current_version_number == expected_version`. On mismatch, rolls back, deletes staged blob, writes a `VERSION_CONFLICT` Audit Log entry, and returns HTTP `409 Conflict`.

---

### 3.9 `document_versions`

Immutable point-in-time snapshots of binary archival payloads (`FR-021`, `FR-022`, `FR-025`).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Immutable Version ID |
| `document_id` | `UUID` | `NOT NULL REFERENCES documents(id) ON DELETE RESTRICT` | Parent Document |
| `version_number` | `INTEGER` | `NOT NULL CHECK (version_number >= 1)` | Monotonically incremented (`1, 2, 3, ...`) |
| `original_filename` | `VARCHAR(255)` | `NOT NULL` | Display/download metadata only — NEVER used in disk path |
| `detected_content_type` | `VARCHAR(150)` | `NOT NULL` | Real content type verified via `libmagic` (`FR-019`) |
| `size_bytes` | `BIGINT` | `NOT NULL CHECK (size_bytes > 0)` | Exact stored payload byte count |
| `sha256_digest` | `CHAR(64)` | `NOT NULL CHECK (sha256_digest ~ '^[0-9a-f]{64}$')` | Cryptographic integrity fingerprint (`FR-021`, `FR-025`) |
| `storage_key` | `VARCHAR(255)` | `NOT NULL UNIQUE` | Opaque UUID-sharded key for `StorageBackend` |
| `uploaded_by` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | Uploading actor identity |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Canonical ingestion timestamp |

**Unique Constraints & Indexes**:
- `UNIQUE (document_id, version_number)`
- `UNIQUE (storage_key)`
- `INDEX idx_document_versions_doc_num (document_id, version_number DESC)`

**Immutability Protection**:
- Application layer exposes zero update/delete operations on `document_versions`.
- A PostgreSQL trigger `prevent_document_version_mutation()` blocks `UPDATE` and `DELETE` on `document_versions` in Feature 001 (explicitly documented as replaceable only via an audited Feature 004 controlled-disposal migration when Feature 004 is ratified).

---

### 3.10 `system_tags`, `folder_system_tags`, `document_system_tags`

Deterministic, read-only hierarchical ancestor tags (`FR-026`–`FR-028`, `FR-030`, Q4).

#### `system_tags`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | System Tag ID |
| `source_folder_id` | `UUID` | `NOT NULL UNIQUE REFERENCES folders(id) ON DELETE CASCADE` | 1-to-1 with ancestor folder |
| `label` | `VARCHAR(255)` | `NOT NULL` | Matches `source_folder.name` |
| `label_normalized` | `VARCHAR(255)` | `NOT NULL` | Matches `source_folder.name_normalized` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Synchronized atomically on folder rename |

#### `folder_system_tags`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `folder_id` | `UUID` | `NOT NULL REFERENCES folders(id) ON DELETE CASCADE` | Tagged folder |
| `tag_id` | `UUID` | `NOT NULL REFERENCES system_tags(id) ON DELETE CASCADE` | Ancestor folder's tag (`depth >= 1`) |
| `ancestor_depth` | `INTEGER` | `NOT NULL CHECK (ancestor_depth >= 1)` | Distance to ancestor folder (root = highest depth) |

`PRIMARY KEY (folder_id, tag_id)`, `INDEX idx_fst_tag (tag_id)`.

#### `document_system_tags`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `document_id` | `UUID` | `NOT NULL REFERENCES documents(id) ON DELETE CASCADE` | Tagged document |
| `tag_id` | `UUID` | `NOT NULL REFERENCES system_tags(id) ON DELETE CASCADE` | Ancestor folder's tag (immediate parent `depth = 1` up to root) |
| `ancestor_depth` | `INTEGER` | `NOT NULL CHECK (ancestor_depth >= 1)` | Distance from document's parent folder up to root |

`PRIMARY KEY (document_id, tag_id)`, `INDEX idx_dst_tag (tag_id)`.

**Multi-Tag Logical `AND` Query (`FR-030`, Q4)**:
- Given normalized tag filter list `T = [t_1, ..., t_k]` (deduplicated):
```sql
SELECT dst.document_id
FROM document_system_tags dst
JOIN system_tags st ON st.id = dst.tag_id
WHERE st.label_normalized = ANY(:normalized_tags)
GROUP BY dst.document_id
HAVING COUNT(DISTINCT st.label_normalized) = :unique_tag_count;
```
- Combined with server-side folder authorization join before applying `COUNT(*)` and pagination, guaranteeing zero unauthorized document or total-count leakage.

---

### 3.11 `audit_logs`

Complete, immutable, append-only, sensitive-data-free accountability table (`FR-031`–`FR-034`).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY` | Unique Audit Event ID |
| `occurred_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Canonical UTC event timestamp |
| `actor_user_id` | `UUID` | `NULL REFERENCES users(id) ON DELETE RESTRICT` | `NULL` when unauthenticated or unknown subject |
| `actor_subject` | `VARCHAR(255)` | `NOT NULL` | Verified external subject or `'UNAUTHENTICATED'` |
| `actor_role_context` | `VARCHAR(40)` | `NOT NULL` | `SUPER_ADMIN`, `GROUP_ADMIN`, `USER`, or `UNAUTHENTICATED` |
| `action_type` | `VARCHAR(80)` | `NOT NULL` | Canonical action enum (see Section 4) |
| `target_type` | `VARCHAR(40)` | `NULL` | `USER`, `GROUP`, `FOLDER`, `FOLDER_REQUEST`, `PERMISSION`, `DOCUMENT`, `DOCUMENT_VERSION`, `AUDIT_LOG`, `SYSTEM` |
| `target_id` | `UUID` | `NULL` | Primary target entity ID |
| `secondary_target_id` | `UUID` | `NULL` | Secondary ID (e.g., `version_id` or `group_id`) |
| `scope_folder_id` | `UUID` | `NULL REFERENCES folders(id) ON DELETE RESTRICT` | Containing/target folder ID enabling strictly scoped Group Admin audit queries (`FR-006`) |
| `access_path` | `VARCHAR(30)` | `NOT NULL CHECK (access_path IN ('UI_API', 'PROGRAMMATIC_API', 'BACKGROUND_WORKER'))` | Access path category (`FR-032`) |
| `outcome` | `VARCHAR(20)` | `NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED', 'FAILED'))` | |
| `reason_code` | `VARCHAR(100)` | `NOT NULL` | Structured non-sensitive reason code (e.g., `OK`, `INVALID_TOKEN`, `DEFAULT_DENY`, `VERSION_CONFLICT`, `INTEGRITY_MISMATCH`) |
| `safe_details` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb` | Strictly allowlisted non-sensitive fields only (NEVER tokens, secrets, passwords, or file payloads) |

**Indexes**:
- `INDEX idx_audit_occurred_at (occurred_at DESC, id ASC)`
- `INDEX idx_audit_actor (actor_user_id, occurred_at DESC)`
- `INDEX idx_audit_action (action_type, occurred_at DESC)`
- `INDEX idx_audit_target (target_type, target_id, occurred_at DESC)`
- `INDEX idx_audit_scope_folder (scope_folder_id, occurred_at DESC)`

**Database-Level Immutability Trigger (Mandatory — `FR-002`, `FR-033`)**:
```sql
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is strictly append-only; UPDATE and DELETE are prohibited'
        USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_log_mutation();
```
- Additionally, the application PostgreSQL role is granted only `SELECT, INSERT` on `audit_logs` (no `UPDATE`, `DELETE`, or `TRUNCATE`).

---

## 4. Canonical `audit_logs.action_type` Enumeration

- `AUTH_FAILURE`
- `AUTHZ_DENIED`
- `USER_CREATE`, `USER_UPDATE`
- `GROUP_CREATE`, `GROUP_UPDATE`, `GROUP_ADMIN_ASSIGN`
- `GROUP_MEMBER_ADD`, `GROUP_MEMBER_REMOVE`
- `FOLDER_CREATE_DIRECT`, `FOLDER_RENAME`, `FOLDER_MOVE`, `FOLDER_RETAG`
- `FOLDER_REQUEST_SUBMIT`, `FOLDER_REQUEST_APPROVE`, `FOLDER_REQUEST_REJECT`
- `FOLDER_PERMISSION_SET`, `FOLDER_PERMISSION_REVOKE`
- `DOCUMENT_UPLOAD`, `DOCUMENT_METADATA_UPDATE`, `DOCUMENT_MOVE`, `DOCUMENT_VERSION_ADD`
  *(for `DOCUMENT_MOVE`, `scope_folder_id` MUST record the destination/affected folder ID consistently, with `safe_details` capturing non-sensitive `source_folder_id` and `target_folder_id`)*
- `DOCUMENT_VIEW`, `DOCUMENT_DOWNLOAD`, `DOCUMENT_LIST_SEARCH`
- `INTEGRITY_VERIFICATION_FAILURE`
- `AUDIT_LOG_INSPECT`, `GROUP_ACTIVITY_INSPECT`
