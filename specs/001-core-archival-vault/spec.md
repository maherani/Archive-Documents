# Feature Specification: Core Archival Vault, Access Control & Audit Foundation

**Feature Branch**: `001-core-archival-vault`

**Created**: 2026-11-28

**Updated**: 2026-11-29

**Status**: Draft

**Input**: Finalized Feature 001 business requirements — standalone, logically isolated core archival vault featuring Super Admin / Group Admin / Group-based hierarchical Read/Write access control, folder hierarchy and approval workflow, atomic integrity-verified file upload and immutable versioning, deterministic ancestor-path auto-tagging, RTL/Jalali tabular user panel with metadata and tag search, and complete immutable sensitive-data-free audit logging, operating 100% independently of external systems or AI services.

## Clarifications

### Session 2026-11-29

- Q: How is a Group Admin's view-only oversight and role boundary scoped when a user or Group Admin belongs to multiple groups or folders are shared across groups? → A: Group Admin elevated privileges apply strictly to the specific group they administer; if added to any other group, the Group Admin is treated strictly as a regular member of that other group. Group Admin view-only activity reports, audit summaries, and document metadata inspection are strictly scoped to folders authorized for their administered group (covering actions within those folders), preventing any cross-group activity or metadata leakage.
- Q: Who is authorized to edit a document's upload metadata after ingestion? → A: Only the original uploader (strictly while retaining current `Write` permission on the containing folder) and the Super Admin may edit upload metadata (Document Number, Document Date, Document Source/Origin, Classification Level, and Description), with strict server-side validation and mandatory Audit Log recording; other users and Group Admins remain prohibited from editing another user's document metadata, and immutable identifiers, uploader/creation history, versions, and locked System Tags cannot be altered.
- Q: Which parent folders may a Group Admin target when submitting a folder creation request, and may the Super Admin adjust the proposed folder name during approval? → A: A Group Admin may target only existing parent folders to which their administered group currently holds `Read` or `Write` access (never root level and never folders outside their group's access). During approval, the Super Admin may confirm or adjust the proposed folder name (subject to Persian/Arabic normalization and duplicate-sibling validation), recording both the proposed name and final approved name in the request record and Audit Log.
- Q: Does Feature 001 include manual user-entered tags alongside hierarchical System Tags, and what logical operator governs multi-tag filtering? → A: Feature 001 includes exclusively locked, system-generated hierarchical ancestor System Tags (no manual user-entered tags; manual/controlled tagging is deferred to Feature 002). Multi-tag search and filtering MUST use logical `AND` (returning only authorized items carrying every specified tag).
- Q: What standard Classification Level label set and default server-side upload size/format baselines apply in Feature 001? → A: Four canonical informational Classification Level labels (`Public` / `عادی`, `Internal` / `داخلی`, `Confidential` / `محرمانه`, `Restricted` / `خیلی محرمانه`), paired with runtime-configured server-side upload policy defaults of 50 MB maximum payload size and a strict content-inspected allowlist permitting standard portable documents, office documents, scanned images, and plain text while blocking executable binaries, scripts, and unrecognized/disallowed archives or formats.
- Q: How should concurrent new-version uploads to the same document be handled? → A: Enforce optimistic concurrency control: every new-version submission MUST include the caller's expected current version number; the first valid submission advances the version, while any stale concurrent submission MUST be rejected atomically with an explicit `Version Conflict` outcome (persisting zero payload or version artifacts) and recorded in the Audit Log.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Users, Groups, Role Governance & Centralized Identity Boundary (Priority: P1)

Every request entering Archive-Documents—through an interactive user interface, a programmatic
service interface, or a background process—passes through an abstract centralized enterprise
authentication boundary providing a verified actor identity. The Super Admin manages user accounts,
user groups, multi-group memberships, and Group Admin assignments. Users dynamically inherit the
effective permissions of their current group(s); moving or removing a user from a group immediately
recalculates their effective access while keeping their previously uploaded documents and
historical audit records intact. Each group's Group Admin receives strictly bounded, view-only
oversight over their own group plus the ability to request new folders.

**Why this priority**: Constitution Principle IV designates enterprise authentication, server-side
Default Deny, and Least Privilege as non-negotiable foundations; every folder, upload, search, and
audit workflow depends on accurate identity, group membership, and role separation.

**Independent Test**: Can be fully tested by exercising unauthenticated requests across all access
paths, creating/updating users and groups as Super Admin, assigning a user to multiple groups and
later moving/removing them, verifying immediate access recalculation without disturbing prior
uploads or audit trails, and testing all Group Admin permission boundaries (both allowed and
forbidden actions).

**Acceptance Scenarios**:

1. **Given** a request arriving via any access path (interactive user interface, programmatic
   service interface, or background process) lacking a valid verified identity from the centralized
   enterprise authentication boundary, **When** any operation is attempted, **Then** the system
   rejects the request on the server before touching archival resources and records an
   authentication-failure Audit Log entry with an explicit unauthenticated marker.
2. **Given** a Super Admin and an active user assigned to Group A and Group B concurrently, **When**
   the Super Admin removes the user from Group A or reassigns the user to Group C, **Then** the
   user's effective access immediately reflects only their current group memberships, all documents
   previously uploaded by that user remain intact with original ownership/uploader history, all
   historical Audit Log entries remain intact, and the membership change is recorded in the Audit
   Log.
3. **Given** a Group Admin assigned to Group A, **When** the Group Admin inspects Group A's member
   list or Group A's activity reports, audit summaries, and document metadata, **Then** the system
   grants view-only access scoped strictly to Group A; **And When** the same Group Admin attempts
   to add/remove group members, edit another member's document metadata, or assign/modify
   group-to-folder permissions, **Then** the system denies the action on the server under Default
   Deny and logs an authorization denial.

---

### User Story 2 - Folder Hierarchy, Approval Workflow & Inherited Group-to-Folder Access Control (Priority: P1)

The Super Admin creates folders directly at any nesting depth and manages group-to-folder
permissions under a unified two-level hierarchical model (`Read` and `Write`). Group Admins propose
new folders via a formal folder creation request workflow requiring explicit Super Admin approval.
Folder names are entered manually, normalized for Persian/Arabic character variants, and checked
against duplicate siblings within the same parent. Granting a group `Read` or `Write` on a folder
automatically propagates that permission to every nested subfolder and file at any depth, with
multi-group union (`Write` supersedes `Read`) and strict server-side Default Deny preventing any
existence leakage of unauthorized folders or files.

**Why this priority**: The folder hierarchy and inherited group-to-folder permission model define
the primary structural and security boundary for storing, navigating, and protecting organizational
documents.

**Independent Test**: Can be fully tested by creating nested folder trees directly as Super Admin,
submitting/approving/rejecting folder creation requests as Group Admin and Super Admin, testing
Persian/Arabic duplicate sibling rejection, assigning `Read` and `Write` across multiple groups at
different depths, verifying downward inheritance and multi-group union, confirming regular users
and Group Admins cannot rename/move/delete folders, and verifying zero existence leakage.

**Acceptance Scenarios**:

1. **Given** a Group Admin submitting a folder creation request with a proposed manual folder name
   and target parent folder, **When** the Super Admin explicitly approves the request, **Then** the
   system creates the folder under the target parent, applies hierarchical ancestor tags, and
   audits both request submission and approval; **And When** the Super Admin rejects a request with
   a reason, **Then** no folder is created and the rejection outcome and reason are persisted and
   audited.
2. **Given** an existing folder named using Arabic letter forms (such as `ك` or `ي`) inside Parent
   Folder X, **When** a Super Admin attempts to create or approve a sibling folder inside Parent
   Folder X whose name differs only by Persian/Arabic character normalization (`ي/ی` or `ك/ک`),
   **Then** the system rejects the duplicate sibling name on the server without creating a folder.
3. **Given** Group A holds `Read` on `Fold A` and Group B holds `Write` on `Fold A`, **When** a
   user belonging only to Group A accesses nested subfolder `Fold A / Fold B` and files within it,
   **Then** the user inherits `Read` (view, inspect metadata/tags, search, view version history,
   download) and is denied upload/versioning; **And When** a user belonging to both Group A and
   Group B accesses `Fold A / Fold B`, **Then** multi-group union grants `Write` (implicitly
   including all `Read` capabilities plus upload and new version registration), while file deletion
   remains denied for regular users.
4. **Given** a folder or nested file not granted to any of a user's current groups, **When** that
   user browses, searches, or requests the folder or file directly by identifier, **Then** the
   system enforces server-side Default Deny and returns zero existence leakage in tables, search
   results, total counts, or error disclosures.
5. **Given** a regular user or Group Admin attempting to rename, move, or delete an existing
   folder, **When** the action is invoked through any access path, **Then** the system rejects the
   action on the server under the structural lock and logs an authorization denial.

---

### User Story 3 - Authorized File Upload, Secure Isolated Storage, Immutable Versioning & Integrity-Verified Download (Priority: P1)

Users holding `Write` access on a folder upload files together with mandatory upload metadata
(Document Number, Document Date, Document Source/Origin, Classification Level) and optional
Description, and can register new immutable versions of existing documents in authorized folders.
Every submission undergoes strict atomic server-side validation—including real payload content/type
inspection rather than filename extension alone—and is stored bit-for-bit in isolated persistent
storage with immutable unique identifiers and a tamper-evident cryptographic integrity fingerprint.
Classification Level serves strictly as an informational, searchable label and never alters access
control. Users holding `Read` or `Write` download latest or historical versions with mandatory
integrity verification on every download.

**Why this priority**: Atomic, tamper-evident ingestion, immutable versioning, and integrity-verified
retrieval are the core archival guarantees required for organizational and evidentiary trust.

**Independent Test**: Can be fully tested by uploading valid files with complete upload metadata,
submitting empty/corrupted/oversized/disallowed-content-type/metadata-incomplete uploads to verify
atomic rejection with zero orphans, uploading sequential versions while confirming prior versions
remain bit-for-bit unchanged, testing that Classification Level never blocks authorized `Read`/`Write`
access, and simulating storage corruption to confirm download blocking and audit logging.

**Acceptance Scenarios**:

1. **Given** a user with `Write` access on Folder X, **When** the user uploads a valid file with
   mandatory Document Number, Document Date, Document Source/Origin, Classification Level, and
   optional Description, **Then** the system validates payload content/type, size, and metadata
   strictly on the server, stores the payload bit-for-bit in isolated storage, assigns immutable
   unique Document ID and Version 1 ID, records timestamp, uploader identity, and cryptographic
   integrity fingerprint, attaches hierarchical ancestor tags, and records an upload Audit Log
   entry.
2. **Given** a user with `Write` access submitting an empty file, corrupted stream, oversized
   payload exceeding runtime-configured limits, disallowed actual payload format (even if renamed
   with a benign extension), or missing any mandatory metadata field, **When** the upload is
   processed, **Then** the system rejects the submission atomically on the server with zero partial
   document records, zero version records, and zero orphaned payload artifacts, and logs the failed
   upload attempt.
3. **Given** an existing document at Version 1 inside Folder X and a user with `Write` access on
   Folder X, **When** the user uploads a valid new version, **Then** Version 1 remains bit-for-bit
   intact and unaltered, Version 2 is created with a new immutable Version ID, incremented version
   number, timestamp, uploader identity, and independent cryptographic integrity fingerprint, and
   the event is audited.
4. **Given** a document labeled with any Classification Level (for example, Confidential) inside a
   folder where User U holds `Read` or `Write` access, **When** User U views or downloads the
   latest version or any historical version, **Then** access succeeds regardless of the
   informational Classification Level label, the system verifies the payload against its persisted
   cryptographic integrity fingerprint prior to delivery, delivers the intact original file, and
   records a download Audit Log entry.
5. **Given** a stored version whose payload fails integrity verification against its persisted
   cryptographic fingerprint, **When** an authorized user attempts to download that version,
   **Then** the system detects the mismatch, blocks silent delivery of corrupted content, returns
   an explicit integrity failure outcome, and records a high-priority integrity-verification-failure
   Audit Log entry.

---

### User Story 4 - Deterministic Hierarchical Auto-Tagging & Automatic Re-Tagging (Priority: P1)

Whenever a folder is created (directly by the Super Admin or via an approved Group Admin request)
or a file is uploaded, the system automatically assigns locked, deterministic system tags matching
the names of all ancestor folders up to the root (zero AI involvement). Regular users cannot alter
or remove system-generated hierarchical tags. Whenever the Super Admin renames a folder or moves a
folder or file to a new parent path, the system automatically recalculates and synchronizes
hierarchical tags for all affected descendant folders and files.

**Why this priority**: Deterministic ancestor-path tagging provides immediate, zero-AI structural
classification and path-aware searchability across deep organizational folder hierarchies from day
one.

**Independent Test**: Can be fully tested by building multi-level folder chains (`Fold A` →
`Fold B` → `Fold C` → `File C`), verifying automatic ancestor tag sets at each level, confirming
regular users cannot edit/remove system tags, then renaming `Fold A` or moving `Fold B` under a
different parent as Super Admin and verifying complete automatic tag recalculation across all
descendant folders and files plus Audit Log recording.

**Acceptance Scenarios**:

1. **Given** root folder `Fold A`, **When** subfolder `Fold B` or `File B` is created/uploaded
   directly inside `Fold A`, **Then** `Fold B` or `File B` automatically receives system tag
   `Fold A`; **And When** `Fold C` or `File C` is created/uploaded inside `Fold B`, **Then** it
   automatically receives system tags `Fold A` and `Fold B`, continuing recursively to arbitrary
   nesting depth.
2. **Given** a file or folder carrying system-generated hierarchical tags, **When** a regular user
   or Group Admin attempts to modify or remove any system tag, **Then** the system rejects the
   modification on the server and records an authorization denial.
3. **Given** a populated subtree under `Fold A` → `Fold B` → `Fold C` (with files at multiple
   depths), **When** the Super Admin renames `Fold A` to `Fold A-Renamed` or moves `Fold B` under
   `Fold X`, **Then** the system automatically recalculates and synchronizes hierarchical tags for
   all affected descendant folders and files to reflect the new ancestor chain and records the
   rename/move and tag-recalculation event in the Audit Log.

---

### User Story 5 - RTL/Jalali Tabular User Panel & Core Metadata/Tag Search (Priority: P2)

Authorized users view their permitted folders and files in a structured tabular user panel with
native Persian (`RTL`) layout support, Persian/Arabic character normalization (`ي/ی`, `ك/ک`) in
display and filtering, and Jalali (Solar Hijri) calendar display and date filtering (while storing
canonical timestamps internally). Users can search and filter across hierarchical tags and all
upload metadata fields (Document Number, Document Date, Document Source/Origin, Classification
Level, and Description) with deterministic ordering, bounded pagination, and zero existence leakage
of unauthorized items or counts.

**Why this priority**: After secure storage, permissions, and deterministic auto-tagging are
operational, organizational users require an ergonomic Persian/Jalali tabular panel and fast
metadata/tag search to locate records in daily workflows without leaking restricted content.

**Independent Test**: Can be fully tested by seeding folders and documents across multiple groups
with Persian/Arabic character variants and Jalali dates, executing panel listing and combined
tag/metadata searches under different group memberships and `Read`/`Write` scopes, verifying
Persian/Arabic normalization matching, Jalali date range accuracy, deterministic pagination, zero
unauthorized item/count leakage, and search Audit Log coverage.

**Acceptance Scenarios**:

1. **Given** an authorized user opening their user panel, **When** the user views the tabular
   listing of folders and files, **Then** the panel renders with native Persian (`RTL`) layout,
   displays dates in Jalali (Solar Hijri) format derived from canonical stored timestamps, shows
   only folders and files authorized through the user's current group memberships, and presents
   deterministic ordering and bounded pagination.
2. **Given** documents indexed by hierarchical ancestor tags and upload metadata (Document Number,
   Document Date, Document Source/Origin, Classification Level, and Description) containing Persian
   and Arabic character variants (`ي/ی`, `ك/ک`), **When** an authorized user searches or filters
   using any combination of tags, upload metadata fields, or Jalali date ranges, **Then** the
   system normalizes Persian/Arabic characters consistently, returns exclusively authorized matching
   items with accurate authorized-only total counts, and records a search/listing Audit Log entry.
3. **Given** matching documents located inside folders to which Actor U lacks `Read` or `Write`
   access, **When** Actor U searches by tag, Document Number, or any metadata field matching those
   documents, **Then** the system returns zero unauthorized items, excludes them from total counts,
   and discloses no indication that matching unauthorized documents exist.

---

### User Story 6 - Complete Immutable Audit Log, Security Redlines & Standalone Independence (Priority: P2)

Every security-relevant and operational event across the entire vault—both successful and
failed/denied—produces an immutable, append-only, reportable Audit Log record free of credentials,
secrets, tokens, or protected file payload contents. The Super Admin can inspect all Audit Log
records across the system, while each Group Admin can inspect view-only activity reports and audit
summaries scoped strictly to their own group. Even the Super Admin cannot edit or delete any Audit
Log entry. Mandatory audit persistence operates fail-closed, zero hardcoded secrets exist in code
or tracked configuration, and every Feature 001 capability runs 100% independently without external
systems or AI services.

**Why this priority**: Verifiable, tamper-resistant accountability and standalone operational
resilience are foundational enterprise guarantees mandated by Constitution Principles II and IV.

**Independent Test**: Can be fully tested by triggering every auditable event category (both
success and failure/denial), verifying immutable persistence of all mandatory fields, attempting
Audit Log modification/deletion as Super Admin and confirming rejection, verifying fail-closed
behavior on audit-log unavailability, verifying zero sensitive data in audit and operational logs,
verifying Group Admin scoped-only audit summary access, and running full end-to-end verification
with zero external or AI services connected.

**Acceptance Scenarios**:

1. **Given** any security-relevant or operational event occurs—authentication failure, authorization
   denial, user/group/membership change, Group Admin assignment, direct folder creation, folder
   request submission/approval/rejection, folder rename/move and tag recalculation, group-to-folder
   permission change, file upload, new version registration, download, search/listing, integrity
   verification failure, or audit log inspection—**When** the event completes or is rejected,
   **Then** the system records an immutable Audit Log entry capturing unique event ID, canonical
   timestamp, verified actor identity (or explicit unauthenticated marker), action type, target
   folder/document/version/group/request identifier (as applicable), access path category, outcome,
   and non-sensitive reason code.
2. **Given** any actor—including the Super Admin—attempting to modify or delete an existing Audit
   Log entry through any access path, **When** the attempt is made, **Then** the system strictly
   rejects the mutation and preserves the Audit Log unchanged.
3. **Given** any normal or error flow involving credentials, tokens, secrets, or protected document
   payloads, **When** Audit Logs and operational logs are inspected, **Then** zero credentials,
   secrets, tokens, or protected file payload bytes appear in any log.
4. **Given** a failure in the Audit Log persistence path while a guarded operation is invoked,
   **When** the operation executes, **Then** the system fails closed and aborts the guarded
   operation rather than completing without a persisted Audit Log record.

---

### Edge Cases

- **Duplicate sibling folder name across Persian/Arabic variants**: Creating or approving a folder
  whose name matches an existing sibling in the same parent after `ي/ی` and `ك/ک` normalization
  (and whitespace trimming) MUST be rejected on the server; identically named folders under
  *different* parent folders remain allowed.
- **Disguised or malformed file upload**: Submitting a file whose filename extension appears
  allowed while actual payload content inspection reveals a disallowed or corrupted format, or
  submitting an empty/oversized payload, MUST fail atomically with zero stored payload or metadata
  records.
- **Partial failure atomicity during upload, versioning, or folder rename/move**: If payload
  storage, integrity fingerprinting, metadata persistence, hierarchical tag recalculation, or
  mandatory Audit Log persistence fails midway, the operation MUST roll back cleanly with zero
  orphaned payloads, inconsistent tags, or partial version pointers.
- **Deep or large subtree rename/move re-tagging consistency**: When the Super Admin renames or
  moves a folder containing deeply nested subfolders and files, descendant hierarchical tags MUST
  stay consistent with the new ancestor chain, and moving a folder into one of its own descendants
  (cycle creation) MUST be rejected.
- **User moved between groups mid-session**: When the Super Admin removes a user from a group or
  moves them to another group, the very next server-side request from that user MUST enforce the
  updated group membership immediately, without deleting or altering their previously uploaded
  documents or historical audit records.
- **Multi-group permission overlap (`Read` + `Write`)**: When a user belongs to Group A (`Read` on
  `Fold A`) and Group B (`Write` on `Fold A` or on a subfolder `Fold A / Fold B`), the user
  receives `Write` wherever `Write` applies via direct grant or downward inheritance, and `Read`
  only on folders covered solely by `Read`.
- **Group Admin boundary enforcement**: A Group Admin attempting to approve their own folder
  request, inspect another group's members/activity, add/remove members in their own group, edit
  another member's document metadata, modify group-to-folder permissions, or rename/move/delete
  folders MUST be denied server-side and audited.
- **Pending folder request collision**: If two Group Admins propose the same normalized folder name
  under the same parent while requests are pending, approving the first creates the folder and
  attempting to approve the second MUST fail cleanly due to the duplicate-sibling rule.
- **Existence leakage on direct ID lookup or search**: Requests targeting unauthorized folders,
  documents, or versions by direct ID or metadata/tag query MUST NOT distinguish between
  "does not exist" and "unauthorized" in external responses, while internally auditing the exact
  denial reason.
- **Integrity mismatch on latest or historical version**: If payload corruption is detected during
  download of either the latest version or an older version, the system MUST block delivery of
  corrupted bytes, report an explicit integrity failure, and record a high-priority Audit Log entry.
- **Concurrent version uploads**: Every new-version submission MUST declare the expected current
  version number under optimistic concurrency control; if two `Write` users upload concurrently
  against the same base version, the first valid submission advances the document version while the
  stale concurrent submission MUST be rejected atomically with an explicit `Version Conflict`
  outcome (creating zero version or payload records) and recorded in the Audit Log.
- **Invalid Jalali date inputs**: Leap-year edge dates (such as Esfand 30 in non-leap Jalali years)
  or inverted date filter ranges (start date after end date) MUST be rejected cleanly by server-side
  validation.
- **Audit log unavailability (fail-closed)**: If mandatory audit persistence fails, guarded
  operations MUST fail closed rather than succeeding unaudited.
- **Zero external/AI dependency**: All Feature 001 workflows MUST operate at full functionality with
  zero external systems or AI services reachable.

## Requirements *(mandatory)*

### Functional Requirements

#### Users, Roles, Group Management & Identity Boundary

- **FR-001**: The system MUST enforce an abstract centralized enterprise authentication boundary
  across every access path (interactive user interface, programmatic service interfaces, and
  background processes), rejecting any request lacking a valid verified actor identity on the server
  prior to accessing archival resources and recording an authentication-failure Audit Log entry.
- **FR-002**: The system MUST support a **Super Admin** role with full administrative authority
  over user accounts, user groups, group memberships, Group Admin assignments, direct folder
  creation, folder creation request approval/rejection, folder rename/move, group-to-folder
  permission administration, and full visibility into all documents and Audit Logs—subject to the
  absolute exception that even the Super Admin MUST NOT modify or delete recorded Audit Log entries.
- **FR-003**: The system MUST allow the Super Admin to create and manage user groups and assign
  any user to one or multiple user groups concurrently.
- **FR-004**: Users MUST dynamically inherit the effective folder permissions of their currently
  assigned group(s); moving a user between groups or removing them from a group MUST immediately
  update their effective access to reflect only their current membership(s), while leaving all
  previously uploaded documents and historical Audit Log records intact and unaffected.
- **FR-005**: The system MUST allow the Super Admin to designate a dedicated **Group Admin** for
  each user group. A Group Admin's elevated privileges apply strictly to the specific group they
  administer; if a Group Admin is also assigned as a member of any other group, the system MUST
  treat them strictly as a regular member of that other group with zero Group Admin privileges
  there.
- **FR-006**: In addition to their group's folder permissions, a Group Admin MUST hold exclusively
  these three elevated privileges scoped strictly to their administered group: (a) submit folder
  creation requests (proposed folder name and target parent path) to the Super Admin; (b) view-only
  inspection of the member list of their own group; and (c) view-only inspection of activity
  reports/audit summaries and document metadata restricted strictly to folders authorized for their
  administered group (excluding any activity or metadata of multi-group members occurring inside
  other groups' folders, preventing cross-group leakage).
- **FR-007**: A Group Admin MUST be strictly prohibited on the server from adding or removing group
  members, editing other members' document metadata, assigning or modifying group-to-folder
  permissions, exercising Group Admin privileges in any other group they belong to, or
  approving/rejecting folder creation requests.

#### Folder Hierarchy & Creation Workflow

- **FR-008**: The system MUST allow the Super Admin to create folders and nested subfolders directly
  at any depth in the folder hierarchy, and to rename or move folders (rejecting cyclic moves into
  descendant folders).
- **FR-009**: The system MUST allow a Group Admin to submit a folder creation request specifying a
  manual proposed folder name and a target parent folder strictly within the folders to which their
  administered group currently holds `Read` or `Write` access (requests targeting root level or
  folders outside their administered group's access MUST be rejected server-side without leaking
  folder existence). The folder MUST be created only upon explicit Super Admin approval; during
  approval, the Super Admin MAY accept the proposed name or adjust it to a revised manual name
  (subject to `FR-010` normalization and duplicate-sibling validation), with both the proposed name
  and final approved name preserved in the request record and Audit Log. If rejected by the Super
  Admin, no folder MUST be created and the rejection outcome and reason MUST be recorded and
  audited.
- **FR-010**: Folder names MUST be entered manually (never auto-generated), MUST undergo
  Persian/Arabic character normalization (unifying `ي/ی` and `ك/ک`) for comparison and search, and
  MUST be validated to prevent duplicate sibling folder names within the same parent folder.
- **FR-011**: Regular users and Group Admins MUST be strictly prohibited on the server from
  renaming, moving, or deleting existing folders.

#### Group-to-Folder Access Control & Inheritance

- **FR-012**: Granting, modifying, and revoking group access permissions on folders MUST be
  exclusively restricted to the Super Admin.
- **FR-013**: The system MUST enforce a unified two-level hierarchical permission model on folders:
    - **`Read`** (unified View + Read): View authorized folders and files in the user panel table,
      inspect document metadata and tags, search across tags and upload metadata, view document
      version history, and download original files; MUST NOT allow uploading files or registering
      new versions.
    - **`Write`** (Read + Upload): Implicitly includes all `Read` capabilities plus uploading new
      files into authorized folders and registering new versions for documents within those folders;
      MUST NOT allow regular users to delete files in Feature 001.
- **FR-014**: Assigning a group permission (`Read` or `Write`) to a folder MUST automatically
  propagate that exact permission level downward to all nested subfolders and files at any depth.
- **FR-015**: When a user belongs to multiple groups carrying different permission levels on the
  same folder or inherited path, the system MUST apply the highest granted permission level
  (`Write` supersedes `Read`).
- **FR-016**: For any folder, file, or operation not explicitly authorized by the actor's role and
  current group memberships, the system MUST enforce strict server-side Default Deny and Principle
  of Least Privilege across all access paths, guaranteeing zero existence leakage in tables, search
  results, total counts, and error responses.

#### File Upload, Secure Isolated Storage, Immutable Versioning & Download

- **FR-017**: The system MUST allow actors holding `Write` access on a folder (and Super Admin) to
  upload files into that folder together with upload metadata: mandatory **Document Number**,
  **Document Date**, **Document Source/Origin**, and **Classification Level**, plus optional
  **Description**. After upload, editing a document's upload metadata MUST be permitted exclusively
  for (a) the original uploader while they retain active `Write` permission on the document's
  containing folder, and (b) the Super Admin—subject to strict server-side validation, preservation
  of all immutable fields (Document Identifier, original uploader identity, creation timestamp,
  historical versions, and locked System Tags), and mandatory Audit Log recording. Other users and
  Group Admins MUST be denied server-side from editing another user's document metadata.
- **FR-018**: **Classification Level** MUST be selected from the four canonical informational
  labels (`Public` / `عادی`, `Internal` / `داخلی`, `Confidential` / `محرمانه`, and `Restricted` /
  `خیلی محرمانه`), MUST serve strictly as an informational and searchable metadata label, and MUST
  NOT restrict, override, or alter access control decisions.
- **FR-019**: All uploaded payloads and metadata MUST undergo strict atomic server-side validation;
  empty files, corrupted streams, payloads exceeding runtime-configured size limits (default
  baseline: 50 MB), disallowed actual file formats (verified via real payload content/type
  inspection against a strict runtime-configured allowlist—default baseline permitting standard
  portable documents, office documents, scanned images, and plain text while strictly blocking
  executable binaries, scripts, and unrecognized/disallowed formats—rather than filename extension
  alone), or submissions missing any mandatory metadata field MUST be rejected atomically with zero
  partial metadata records or orphaned stored payloads.
- **FR-020**: Original file payloads MUST be stored bit-for-bit in logically isolated,
  security-protected persistent storage with zero direct external access.
- **FR-021**: Upon valid upload, the system MUST assign an immutable globally unique Document
  Identifier and initial Version Identifier (version number `1`), record the canonical ingestion
  timestamp and verified uploader identity, and compute and persist a tamper-evident cryptographic
  integrity fingerprint over the exact stored payload.
- **FR-022**: Actors holding `Write` access on a document's containing folder MUST be able to
  register a new version of an existing document without overwriting, altering, or deleting any
  previous version. New-version registration MUST enforce optimistic concurrency control requiring
  the caller to supply the expected current version number; if a newer version has already been
  committed, the system MUST reject the stale concurrent submission atomically with an explicit
  `Version Conflict` outcome (persisting zero payload or version artifacts) and emit an Audit Log
  entry. Each accepted version MUST receive an immutable unique Version Identifier, monotonically
  incremented version number, canonical timestamp, verified uploading actor identity, and
  independent cryptographic integrity fingerprint.
- **FR-023**: Regular users MUST NOT be permitted to delete uploaded files or historical versions
  in Feature 001.
- **FR-024**: Actors holding `Read` or `Write` access on a document's containing folder (and Super
  Admin) MUST be able to inspect document metadata, view complete ordered version history, and
  download either the latest version or any historical version (including files they uploaded).
- **FR-025**: Every file or version download MUST verify the stored payload against its persisted
  cryptographic integrity fingerprint before completing delivery; any mismatch MUST block silent
  delivery of corrupted content, return an explicit integrity failure outcome, and record a
  high-priority integrity-verification-failure Audit Log entry.

#### Rule-Based Hierarchical Auto-Tagging (100% Deterministic, Zero AI)

- **FR-026**: Upon every folder creation (direct creation or approved folder request) and every
  file upload, the system MUST automatically assign deterministic system tags matching the names of
  all ancestor folders from the immediate parent up to the root folder, recursively to arbitrary
  nesting depth (with zero AI involvement).
- **FR-027**: Feature 001 MUST support exclusively system-generated hierarchical ancestor tags (no
  manual user-entered tags; manual/controlled tagging is deferred to Feature 002), and those System
  Tags MUST be locked/read-only for regular users and Group Admins (cannot be edited or removed by
  them).
- **FR-028**: Whenever the Super Admin renames a folder or moves a folder or file to a new parent
  path, the system MUST automatically recalculate and synchronize hierarchical ancestor tags for
  all affected descendant folders and files atomically or with verified consistency, and record the
  event in the Audit Log.

#### User Panel, Tabular View & Core Metadata/Tag Search

- **FR-029**: The system MUST provide a structured tabular user panel displaying authorized folders
  and files with native Persian (`RTL`) support, Persian/Arabic character normalization (`ي/ی`,
  `ك/ک`) in display and filtering, and Jalali (Solar Hijri) calendar display and date filtering
  backed by canonical internal timestamps.
- **FR-030**: Authorized users MUST be able to search and filter across system tags (including
  hierarchical ancestor tags, combining multiple selected tags with logical `AND` so results carry
  all specified tags) and all upload metadata fields (Document Number, Document Date, Document
  Source/Origin, Classification Level, and Description) with Persian/Arabic normalization,
  deterministic ordering, bounded pagination, and strict server-side authorization filtering
  ensuring zero existence or count leakage of unauthorized items.

#### Complete Immutable Audit Log, Security Redlines & Standalone Independence

- **FR-031**: Every security-relevant and operational event—both successful and failed/denied—MUST
  produce an immutable, append-only, reportable Audit Log record covering: authentication failures,
  authorization denials, user/group/membership changes, Group Admin assignments, direct folder
  creation, folder request submission/approval/rejection, folder rename/move and tag recalculation,
  group-to-folder permission changes, file uploads, upload metadata edits, new version
  registrations, downloads, searches/listings, integrity verification failures, and audit log
  inspections.
- **FR-032**: Each Audit Log record MUST capture: unique audit event identifier, canonical
  timestamp, verified actor identity (or explicit unauthenticated marker), action type, relevant
  target identifier(s) (folder, document, version, group, or request), access path category,
  outcome (success/denied/failed), and non-sensitive reason code.
- **FR-033**: Audit Log records MUST be strictly immutable after creation; NO actor—including the
  Super Admin—may edit or delete recorded Audit Log entries. Mandatory audit persistence MUST
  operate fail-closed.
- **FR-034**: Credentials, secrets, tokens, and protected document payload contents MUST NEVER be
  written to Audit Logs or operational logs, and storing hardcoded secrets, credentials, passwords,
  keys, or tokens in source code, tracked configuration files, or version control history is
  strictly prohibited.
- **FR-035**: All Feature 001 capabilities MUST operate 100% independently with zero external
  systems or AI services connected, and without permitting any external system direct access to
  internal archival data or isolated primary storage.
- **FR-036**: The Feature 001 domain model, folder/document/tag entities, permission model, and
  audit boundaries MUST preserve clean extension points so Features 002 through 005 can be delivered
  without breaking Feature 001 contracts or compromising logical isolation.

### Key Entities *(include if feature involves data)*

- **User Account**: Represents an enterprise actor interacting with Archive-Documents; linked to
  the verified identity assertion from the centralized enterprise authentication boundary, holding
  unique Actor ID, active status, system role flag (Super Admin vs standard user), and zero or more
  active Group Memberships.
- **User Group**: An organizational access-control grouping managed by the Super Admin; carries
  unique Group ID, normalized name, designated Group Admin reference, member associations, and
  folder permission grants.
- **Folder**: A node in the manual archival folder hierarchy; carries immutable unique Folder ID,
  manual display name, normalized comparison name (`ي/ی`, `ك/ک`), optional parent Folder ID (null
  for root folders), creator/approver metadata, creation timestamp, and locked hierarchical
  ancestor System Tags.
- **Folder Creation Request**: A workflow record submitted by a Group Admin proposing a new folder;
  carries unique Request ID, requesting Group Admin ID, group ID, proposed manual folder name,
  final approved folder name (when approved, capturing any Super Admin name adjustment), target
  parent Folder ID (scoped to folders accessible by the requesting group), status (`Pending`,
  `Approved`, `Rejected`), reviewer (Super Admin) ID, decision timestamp, and optional
  rejection/decision reason.
- **Group-to-Folder Permission**: A Super Admin-managed grant associating one User Group with one
  Folder at permission level `Read` or `Write`, propagating automatically to all nested descendants.
- **Document**: A logical archived file residing within a parent Folder; carries immutable unique
  Document ID, parent Folder ID, original uploader Actor ID, creation timestamp, upload metadata
  (mandatory Document Number, Document Date, Document Source/Origin, Classification Level; optional
  Description), locked hierarchical ancestor System Tags, reference to the latest Document Version,
  and extensible lifecycle placeholder reserved for Feature 004.
- **Document Version**: An immutable point-in-time binary snapshot belonging to one Document;
  carries immutable unique Version ID, parent Document ID, monotonically incremented version number
  (starting at `1`), payload byte size, verified content format descriptor, tamper-evident
  cryptographic integrity fingerprint, canonical ingestion timestamp, and uploading Actor ID.
- **System Tag**: A deterministic, read-only hierarchical tag derived automatically from ancestor
  folder names along a folder's or document's path up to the root, normalized for Persian/Arabic
  search consistency and automatically recalculated on ancestor rename or move.
- **Audit Log Record**: An immutable, append-only accountability record capturing unique Event ID,
  canonical timestamp, verified Actor ID (or unauthenticated marker), action type, target entity
  identifier(s), access path category, outcome, and structured non-sensitive reason code.

## Out of Scope & Phased Constitution Compliance

### Explicitly Out of Scope for Feature 001

The following capabilities and technical decisions are explicitly excluded from Feature 001 and
deferred to subsequent vertical slices or planning phases:

- **Feature 002 (Deferred)**: Operational productivity and advanced folder governance — secure
  in-browser preview, reusable folder structure templates, bulk upload with shared metadata,
  folder-to-file metadata inheritance, structured Archive Code, soft delete/trash recovery,
  breaking inheritance and explicit deny overrides, controlled taxonomies, and duplicate-file
  handling policy.
- **Feature 003 (Deferred)**: Authorized full-text content indexing and search (standalone,
  non-AI), advanced audit dashboard and reporting, document register export, and operational
  notifications.
- **Feature 004 (Deferred)**: Lifecycle governance (retention schedules, legal hold, controlled
  disposal), verifiable lock-in-free backup/recovery/export workflows, and supplementary enterprise
  controls (time-bound access, dynamic watermarks, document approval workflow, edit check-out
  locking, inter-document linking).
- **Feature 005 (Deferred)**: Formal versioned external system and AI Box integration contracts
  (synchronous immediate operations and exclusively asynchronous event/heavy-processing pipelines;
  AI-based content analysis and smart content tagging live exclusively inside the separate AI Box).
- **Planning Phase (`plan.md`, Deferred per Constitution Principle III)**: All concrete technology
  stack choices, programming languages, frameworks, persistence engines, storage mechanisms,
  authentication protocols, messaging infrastructure, UI libraries, and deployment topology.

### Phased Constitution Compliance Rule

Constitution checks for Feature 001 across `spec.md`, `plan.md`, `tasks.md`, and all reviews MUST
evaluate compliance strictly within Feature 001's declared scope, while verifying that Feature 001's
domain model, isolation boundaries, and contracts do NOT obstruct, foreclose, or contradict the
deferred capabilities of Features 002 through 005. Deferred capabilities MUST NOT be prematurely
implemented inside Feature 001.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of unauthenticated requests and unauthorized actions across all roles (regular
  user, Group Admin, multi-group user) and all access paths are denied on the server under Default
  Deny, with 0% existence leakage of unauthorized folders or files in panel tables, search results,
  total counts, or error responses.
- **SC-002**: 100% of group membership changes (user added, moved, or removed) take effect
  immediately on subsequent authorization checks while preserving 100% of previously uploaded
  documents and historical Audit Log records intact.
- **SC-003**: 100% of downward permission inheritance (`Read` and `Write`) and multi-group union
  (`Write` supersedes `Read`) evaluations produce exact expected access outcomes at arbitrary
  folder nesting depths, with 0% unauthorized access to sibling or outside branches and 0% file
  deletions permitted for regular users.
- **SC-004**: 100% of valid file uploads and new version registrations store payloads bit-for-bit
  with immutable identifiers and verifiable cryptographic integrity fingerprints, while 100% of
  empty, corrupted, oversized, disallowed-content-type (including spoofed extensions), or
  metadata-incomplete submissions are rejected atomically with zero orphaned records or payloads.
- **SC-005**: 100% of historical versions remain bit-for-bit intact after subsequent version
  uploads, and 100% of simulated or real payload integrity mismatches are detected during download,
  blocked from silent delivery, reported explicitly, and recorded in the Audit Log.
- **SC-006**: 100% of newly created folders (direct or approved requests) and uploaded files
  receive exact ancestor-path System Tags matching all ancestor folders up to root, and 100% of
  affected descendant folders and files are accurately re-tagged after any Super Admin folder
  rename or move, with 0% unauthorized modification of system tags by non-Super-Admin actors.
- **SC-007**: 100% of Persian/Arabic character normalization (`ي/ی`, `ك/ک`) checks accurately
  prevent duplicate sibling folder names and match equivalent queries across tags and upload
  metadata, with Jalali (Solar Hijri) dates displayed and filtered consistently in the RTL user
  panel.
- **SC-008**: 100% of security-relevant and operational events (both successful and failed/denied)
  produce immutable Audit Log records containing all mandatory fields, 0% of Audit Log edit or
  delete attempts succeed (including by Super Admin), 0% of audit or operational logs contain
  credentials, secrets, tokens, or protected payloads, and 100% of guarded operations fail closed
  when audit persistence is unavailable.
- **SC-009**: 100% of Feature 001 functional requirements execute end-to-end with zero external
  systems or AI services connected, and architectural review confirms zero structural barriers to
  delivering Features 002 through 005 in subsequent slices.

## Assumptions

- **Single Group Admin per Group**: Each user group has one designated Group Admin at a time
  (assigned or changed by the Super Admin); a user may still hold standard membership in other
  groups if assigned by the Super Admin.
- **Folder Creation Request Visibility & Review**: Pending, approved, and rejected folder creation
  requests are visible to the submitting Group Admin and to the Super Admin; only the Super Admin
  can approve or reject them.
- **Canonical Timestamps & Jalali Conversion**: All timestamps are persisted internally in a single
  canonical time reference and converted deterministically to/from Jalali (Solar Hijri) calendar
  dates for user-panel display and date-range filtering.
- **Root-Level Folder Scope**: Root folders have no ancestor folders and therefore carry an empty
  ancestor System Tag set; their direct children receive the root folder's name as their first
  System Tag.
