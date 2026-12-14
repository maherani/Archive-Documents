# Feature Specification: Archival Vault UI Redesign — Slice 6: Unified Top-Bar Search

**Feature Branch**: `002-vault-ui-redesign`

**Created**: 2026-12-09

**Status**: Clarified (Ready for Plan)

**Baseline**: Stable Slice 5 commit `fb78670` — 83 frontend tests (7 files) and 68 backend tests (collected) green.

**Scope**: A focused change limited to the **top-bar search** of the authenticated application shell. It (1) removes the field-selector dropdown that currently sits inside the top-bar search box, leaving a single dark RTL free-text search box built only from the existing `Vault Dark Tokens`, and (2) replaces "search one chosen field" with **unified search across all canonical document metadata items and locked system tags** (Document Number, Document Source/Origin, Description, Classification Level, Document Date, and System Tags), driven by a minimal query grammar in which `+` is the **only** operator (logical `AND`) and whitespace is never an operator (`Q1 = A`, `Q2 = All Canonical Document Metadata + System Tags`, `Q3 = A`). Folder/group authorization stays exactly as it is today. The advanced filter bar inside the Vault Workspace (tags, document number, source, description, Jalali date range, classification pills) is **out of scope** and keeps its current behavior.

**Input**: User description: "On branch `002-vault-ui-redesign` after stable Slice 5 commit `fb78670`, specify `Slice 6: Unified Top-Bar Search`: `S1` remove the dropdown/selector next to the top-bar search box completely and show only one unified dark RTL search box using the existing `Vault Dark Tokens` with zero token-file changes; `S2` search across all searchable text items of documents (document number, title, subject, system tags, and all other real fields of the document model) without weakening folder/group authorization; `S3` users type any expression directly and results are filtered correctly; `S4` `+` is the only logical operator and means `AND` — a document must match every `+`-separated part across the union of its items, ignoring empty parts produced by leading/trailing/consecutive `+`; `S5` all spaces at the start/end of the input and around `+` (any count) are trimmed, spaces between words carry no operator meaning, and each part between two `+` is searched as one phrase; Clarify must decide whether consecutive internal spaces are normalized to a single space."

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - One Clean Search Box Without a Field Selector (Priority: P1) — `S1`

An authenticated user (regular user, Group Admin, Super Admin, or dual-role) looks at the top bar and sees a single dark RTL search box: a search icon, one free-text input, and (on desktop/tablet) the `Ctrl+K` hint. There is no dropdown, selector, or "field" chooser anywhere in or next to the box, on any viewport. The box keeps every existing behavior that is not related to the removed selector: `Ctrl+K` / `Cmd+K` focuses it (and never steals focus while a modal dialog is open), it exists exactly once in the DOM per viewport (desktop/tablet header vs. the compact mobile strip below `768px`), and submitting from an admin panel switches the user to the Vault Workspace.

**Why this priority**: The selector forces users to guess which field holds the text they remember and is the visible symptom the user asked to remove; every other story depends on the box no longer being field-bound.

**Independent Test**: Render the application shell for each persona at desktop and mobile widths; assert zero selector/listbox/combobox controls inside the search form, exactly one input labeled «جست‌وجوی سریع اسناد», a single generic Persian placeholder, the `Ctrl+K` hint on non-compact layouts, working `Ctrl+K` / `Cmd+K` focus, and no focus hijack while a modal dialog is open; confirm the two token definition files are byte-identical to the baseline.

**Acceptance Scenarios**:

1. **Given** an authenticated user on any view, **When** the top bar renders on desktop/tablet or the compact strip renders on mobile, **Then** the search form (`role="search"`, accessible name «جست‌وجوی یکپارچه مخزن») contains exactly one text input (accessible name «جست‌وجوی سریع اسناد») and zero dropdown/selector controls, and no control with the accessible name «فیلد جست‌وجوی سریع» exists.
2. **Given** the search box is visible, **When** it renders, **Then** it shows one generic Persian placeholder that does not mention any single field and hints that `+` combines conditions, and it uses only existing `Vault Dark Tokens` (elevated surface, divider border, muted icon/placeholder text, orange focus ring) with zero changes to the token definition files.
3. **Given** no modal dialog is open, **When** the user presses `Ctrl+K` or `Cmd+K`, **Then** focus moves to the search input (selecting any existing text); **Given** a modal dialog is open, **Then** focus does not move.

---

### User Story 2 - Free-Text Search Across All Metadata & System Tags of Authorized Documents (Priority: P1) — `S2`, `S3`

A user remembers only a fragment — part of a document number, a word from the source/issuer, a phrase from the description, a classification label (such as «محرمانه»), a Jalali document date (such as `۱۴۰۳/۰۶` or `1403/06`), or the name of a folder (system tag) — and types it directly into the box. On submit, the Vault Workspace shows every document **the user is authorized to see** in which that fragment appears in **any** searchable metadata item or system tag, without the user choosing a field first.

**Why this priority**: This is the core value of the slice: one input that "just finds" documents across all recognized document metadata and locked system tags, while the archive's access-control guarantees remain intact.

**Independent Test**: Seed documents in folders visible and not visible to a regular user, with a distinct fragment placed in a different searchable item of each document (document number, source, description, classification level, document date, and system tag); search each fragment as that user and as a Super Admin; verify each authorized document is found regardless of which item holds the fragment, unauthorized documents never appear, and totals/pagination reflect only authorized matches.

**Acceptance Scenarios**:

1. **Given** a regular user with `READ` on folder F, **When** they search a fragment that appears only in the source of document D (in F), **Then** D is listed; the same holds when the fragment appears only in D's document number, description, classification level (Persian label or canonical code), document date (Jalali `YYYY/MM/DD` in Persian or Latin digits, or canonical Gregorian `YYYY-MM-DD`), or one of D's locked system tags.
2. **Given** a matching document lives in a folder the user cannot read, **When** they search, **Then** that document is absent from results and from the total count (zero existence leakage), exactly as with today's search.
3. **Given** a Super Admin, **When** they search the same fragment, **Then** matches in all folders are returned.
4. **Given** Persian/Arabic character variants (`ي`/`ی`, `ك`/`ک`) or Latin letter case differ between the query and the stored value, **When** the user searches, **Then** the document still matches.
5. **Given** an active folder scope, classification pill, or advanced filter in the Vault Workspace, **When** the user submits a unified search, **Then** results satisfy the unified search **and** all active scopes/filters, starting from page 1.

---

### User Story 3 - `+` as the Only `AND` Operator, Whitespace Never an Operator (Priority: P1) — `S4`, `S5`

A user narrows results by joining conditions with `+`, e.g. `بانک + مسکن`. Each `+`-separated part is a required condition; a document is returned only if **every** part is found somewhere in its items (parts may be found in different items). Spaces around `+`, at the start, or at the end are irrelevant, and spaces between words never mean `AND`/`OR`: everything between two `+` signs is one phrase.

**Why this priority**: Without a predictable combination rule, free-text search over many items returns too many results; the user mandated `+` as the sole operator with these exact whitespace rules.

**Independent Test**: Against a fixed seed, submit each grammar example below and compare the derived term list and the returned document set to the expected values.

**Acceptance Scenarios**:

1. **Given** the input `بانک        +      مسکن`, **When** submitted, **Then** it is evaluated as two `AND` terms `["بانک", "مسکن"]`; a document whose description contains «بانک» and whose system tag contains «مسکن» matches; a document containing only one of them does not.
2. **Given** the input `بانک    مسکن       +        گزارش`, **When** submitted, **Then** it is evaluated as two `AND` terms: the single-space normalized phrase `بانک مسکن` (`Q1 = A`) and `گزارش`; a document containing «بانک» and «مسکن» only as separate, non-adjacent words does not satisfy the first term.
3. **Given** the input `بانک مسکن` (no `+`), **When** submitted, **Then** it is evaluated as one phrase term, never as two independent words.
4. **Given** inputs with leading, trailing, or consecutive `+` such as `+بانک`, `بانک+`, `بانک ++ مسکن`, or `+ + بانک + +`, **When** submitted, **Then** empty parts are ignored and the result equals the input with those empty parts removed.
5. **Given** an input that is empty, whitespace-only, or made only of `+` and spaces, **When** submitted, **Then** no text condition is applied (the workspace shows the listing defined by the remaining scopes/filters) and no error is shown.

---

### Edge Cases

- **Duplicate terms**: `بانک + بانک` (or variants equal after normalization) behaves like `بانک`.
- **Literal `+` in data**: Because `+` is reserved as the operator, a literal plus sign cannot be searched; this is an accepted limitation.
- **Term spanning two items**: A phrase term must be found inside a single item; `بانک مسکن` does not match a document whose source ends with «بانک» and whose description starts with «مسکن».
- **Wildcard-like characters**: `%`, `_`, and `\` in a term are matched literally, never as wildcards (current escaping behavior preserved).
- **Over-long input**: An input longer than 500 characters or yielding more than 10 non-empty terms is blocked client-side with an inline dark Persian `role="alert"` and zero network calls; the server independently rejects the same limits with `422`.
- **Persian vs. Latin digits**: For Document Date matching, Persian/Arabic-Indic digits (`۱۴۰۳/۰۶/۱۵`) and Latin digits (`1403/06/15`) are treated as equivalent (matching existing Jalali date input handling). For free-text metadata items (document number, source, description, system tags), Persian/Arabic-Indic and Latin digits are not folded into each other (preserving existing stored normalization).
- **Internal whitespace runs & zero-width non-joiner (نیم‌فاصله) (`Q1 = A`)**: Consecutive whitespace runs inside a term collapse to a single space (`بانک    مسکن` → `بانک مسکن`), matching stored normalized mirrors. Zero-width non-joiner (U+200C) remains a distinct character and is neither stripped nor folded into a space (e.g., `می‌شود` does not fold into `می شود` or `میشود`).
- **Classification label substring overlap**: Because unified matching is substring-based, searching «محرمانه» matches both «محرمانه» (`CONFIDENTIAL`) and «خیلی محرمانه» (`RESTRICTED`), whereas searching «خیلی محرمانه» matches only `RESTRICTED`. Exact single-level filtering remains available via the existing classification pills.
- **Stale responses**: Rapid successive submissions must never let an older response overwrite a newer one (existing monotonic request guard preserved).
- **Reset**: «پاک کردن فیلترها» clears the top-bar input and the unified search condition together with all other filters.
- **Switching from admin panels**: Submitting from «پنل مدیر گروه» or «پنل مدیر ارشد» switches to the Vault Workspace and applies the search there.
- **`401` during search**: Credentials are cleared from all storage tiers and the user returns to the Login Page (existing behavior preserved).
- **Audit unavailable**: If the search audit entry cannot be written, the request fails closed with `503 AUDIT_UNAVAILABLE` and a Persian error (existing behavior preserved).

---

## Current Implementation Parity & Gap Audit (read-only inspection at `fb78670`)

Sources inspected: `frontend/src/components/TopHeaderBar.tsx`, `frontend/src/components/AppShell.tsx`, `frontend/src/App.tsx`, `frontend/src/pages/VaultPanelPage.tsx`, `frontend/src/api/client.ts`, `frontend/src/utils/persian.ts`, all 7 frontend test files; `backend/app/api/v1/documents.py`, `backend/app/application/document_service.py`, `backend/app/infrastructure/db/repositories/document_repo.py`, `backend/app/infrastructure/db/orm_models.py`, `backend/app/domain/normalization.py`, `backend/tests/contract/*`, `backend/tests/integration/test_us5_search_and_filtering.py`, and `specs/001-core-archival-vault/contracts/openapi.yaml`.

| Req | Current behavior | Gap |
| :--- | :--- | :--- |
| **S1** | `TopHeaderBar.tsx:139–158` renders a native selector (accessible name «فیلد جست‌وجوی سریع») **inside** the search box with 4 options from `QUICK_SEARCH_FIELD_LABELS` (`document_number` «شماره سند», `document_source` «مرجع / مبدا», `description` «توضیحات», `tags` «برچسب سیستمی»); the placeholder changes per field. The `QuickSearchField` type and `quickSearchField` / `onQuickSearchFieldChange` props are threaded through `AppShell.tsx`, `App.tsx` (default `"document_number"`), and `VaultPanelPage.tsx` (`VaultQuickSearchSignal.field`). | Remove the selector, the field type/props, and per-field placeholders; keep input label, `role="search"` form label, `Ctrl+K` hint, single-instance rendering, and `mobile-quick-search-bar`. |
| **S2** | Top-bar search is single-field: `VaultPanelPage.tsx:297–341` maps the query to exactly one of `document_number` / `document_source` / `description` (substring, normalized) or appends it to the tag-chip list (`tags`, **exact** normalized label equality, AND). `GET /api/v1/documents` accepts `folder_id`, `include_subfolders`, `tags[]`, `document_number`, `document_source`, `classification_level`, `description`, `document_date_from`, `document_date_to`, `date_calendar`, `page`, `page_size`; all supplied filters are combined with `AND`. Authorization: Super Admin path vs. per-user authorized path in `document_repo.py`. | No input expresses "term found in **any** metadata item or system tag" (OR across items); the real document model has **no separate title or subject field** — canonical document metadata consists of `document_number`, `document_source` («مرجع / مبدا»), `description` («توضیحات»), `classification_level` («سطح طبقه‌بندی»), and `document_date` («تاریخ سند»), plus locked `system_tags` («برچسب‌های سیستمی»). |
| **S3** | Free text is accepted but bound to the selected field. | Bind to the unified condition. |
| **S4** | No operator grammar; `+` is searched literally. | Server-authoritative `+` split into `AND` terms, empty parts dropped. |
| **S5** | Only outer `trim()` (`TopHeaderBar.tsx:112`, `client.ts`). Backend `normalize_fa` already collapses internal whitespace runs to one space and stored `*_normalized` mirrors are already collapsed; zero-width non-joiner is **not** treated as whitespace on either side. | Trim around every `+`; retain internal whitespace collapse and distinct ZWNJ behavior (`Q1 = A`). |
| **Contract** | `test_us6_openapi_and_security_redlines.py` asserts exactly 30 paths / 37 operations match between app and `openapi.yaml`; `test_us5_search_and_filtering.py:74–101` asserts the 12 query parameters are a **subset** of the live parameters; `test_us3_documents_contract.py` asserts method subsets only. | An **additive optional** query input on the existing operation passes all three; repurposing an existing parameter would change frozen semantics and risks `test_us5` integration assertions. The frozen `specs/001-core-archival-vault/contracts/openapi.yaml` cannot be edited in this slice (see FR-009). |

Frontend tests coupled to the removed selector (1 of 83): `vault_workspace_shell.test.tsx` → *"focuses centered top-bar search on Ctrl+K / Cmd+K unless a modal dialog is open, and dispatches field-switched queries"* (lines 427–511). It asserts the default-field dispatch `document_number: "DOC-99"` (441–450) and uses `getByLabelText("فیلد جست‌وجوی سریع")` + `selectOptions` for `document_source`, `description`, `tags` (457–497). Its `Ctrl+K` / `Cmd+K` / modal non-hijack assertions (434–439, 452–455, 499–510) remain valid. Other references are preserved by design: input label «جست‌وجوی سریع اسناد» (`vault_workspace_shell.test.tsx:143,1234`, `document_inspector_drawer.test.tsx:433`, `document_modals.test.tsx:1009`), the `Ctrl+K` hint (`vault_workspace_shell.test.tsx:144`), and `mobile-quick-search-bar`. `vault_panel.test.tsx` exercises only the Vault filter bar, not the top-bar box.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001 (`S1` — Selector Removal)**: The top-bar search MUST present exactly one free-text input and zero field-selector, dropdown, listbox, or combobox controls on every viewport, and MUST NOT expose any "search field" concept in its state or props. It MUST preserve: input accessible name «جست‌وجوی سریع اسناد»; form `role="search"` with accessible name «جست‌وجوی یکپارچه مخزن»; `Ctrl+K` / `Cmd+K` focus with modal non-hijack; the `Ctrl+K` hint on non-compact layouts; exactly one input instance per viewport; and the compact mobile strip below `768px` with zero horizontal overflow down to `320px`.
- **FR-002 (`S1` — Visual System)**: The box MUST use only existing `Vault Dark Tokens`, Persian RTL text, and a single generic Persian placeholder that names no single field and mentions `+` for combining conditions. Zero changes are permitted to the global stylesheet (`frontend/src/index.css`), the frontend theme configuration file, frontend dependencies, or external asset links.
- **FR-003 (`S2` — Searchable Items, `Q2`)**: Each search term MUST be matched against the union of all canonical document metadata items and locked system tags of the document — specifically and exclusively these 6 item groups:
  1. **Document Number** («شماره سند»)
  2. **Document Source / Origin** («مرجع / مبدا»)
  3. **Description** («توضیحات»)
  4. **Classification Level** («سطح طبقه‌بندی») — matched against both its canonical Persian display labels (`عادی`, `داخلی`, `محرمانه`, `خیلی محرمانه`) and its canonical level codes (`PUBLIC`, `INTERNAL`, `CONFIDENTIAL`, `RESTRICTED`)
  5. **Document Date** («تاریخ سند») — matched against its Solar Hijri (Jalali) `YYYY/MM/DD` representation (supporting full dates and partial fragments such as year or year/month) and its canonical Gregorian `YYYY-MM-DD` representation
  6. **System Tags** («برچسب‌های سیستمی») — every locked hierarchical ancestor tag label attached to the document
  Non-metadata record attributes (version file names, detected MIME types, integrity digests, file sizes, uploader identity, and internal identifiers) MUST NOT be searched.
- **FR-004 (`S2`, `S3` — Matching Semantics)**: A term matches a document when, after normalization, it is contained as a substring within at least one single searchable item listed in FR-003. Matching MUST be insensitive to Unicode composition, Persian/Arabic `ي`/`ی`/`ى` and `ك`/`ک` variants, and Latin letter case, and MUST treat `%`, `_`, `\` literally. For **Document Date** matching specifically, Persian/Arabic-Indic numerals (`۰`–`۹`, `٠`–`٩`) and Latin numerals (`0`–`9`) MUST be normalized to an equivalent digit form so both `۱۴۰۳/۰۶/۱۵` and `1403/06/15` (and partial fragments like `۱۴۰۳` / `1403`) match identically; general text items retain existing digit preservation.
- **FR-005 (`S4` — Operator Grammar)**: The input MUST be split on every `+`; each part is trimmed; empty parts are discarded; remaining parts form the term list, and a document is returned only if **all** terms match (each possibly in a different item). Equal terms after normalization are deduplicated. No other character, keyword, or whitespace pattern is an operator. An empty term list applies no text condition.
- **FR-006 (`S5` — Whitespace, `Q1 = A`)**: All whitespace at the start/end of the input and on either side of every `+` MUST be ignored regardless of count. Whitespace inside a part never acts as an operator; the part is matched as one phrase. Consecutive internal whitespace runs within a term MUST be collapsed to a single ASCII space (e.g., `بانک    مسکن` → `بانک مسکن`) to match stored normalized values, while the Persian zero-width non-joiner (U+200C, نیم‌فاصله) MUST remain a distinct character and MUST NOT be stripped or folded into space.
- **FR-007 (Authorization Invariance)**: Unified search MUST only ever return documents the actor is authorized to read through the existing group/folder permission and inheritance rules (Default Deny; Super Admin sees all), with zero existence leakage in items, totals, or pagination, and MUST continue to record the fail-closed document search audit entry (`503 AUDIT_UNAVAILABLE` on audit failure) without logging any raw credential or file content.
- **FR-008 (Composition, Submission & Reset)**: The search is applied on submit (Enter / mobile search key), resets to page 1, is evaluated server-side so that pagination and totals are exact, and is combined with `AND` with the active folder scope, classification pill, and advanced filter bar values. The unified condition is held independently: submitting it MUST NOT write into the tag chips or the advanced filter fields. «پاک کردن فیلترها» MUST clear the top-bar input and the unified condition. Input over 500 characters or over 10 non-empty terms MUST be rejected client-side (inline Persian alert, zero requests) and server-side (`422`).
- **FR-009 (Contract Compatibility)**: The unified condition MUST be carried by a single **additive, optional** query input on the existing document list/search operation. All 12 existing query parameters MUST keep their names and semantics; zero new paths or operations may be added (30 paths / 37 operations preserved). Because `specs/001-core-archival-vault/` is frozen, the contract delta MUST be recorded as a slice-local contract artifact under `specs/002-vault-ui-redesign/slice-6-unified-search/` during Plan.
- **FR-010 (Regression Protection, `Q3 = A`)**: All 68 backend tests MUST pass 100% unmodified. Out of the 83 existing frontend tests, 82 MUST pass 100% unmodified; strictly the single selector-coupled test in `frontend/src/__tests__/vault_workspace_shell.test.tsx` (lines 427–511) MAY be updated, limited solely to replacing its field-selector switching assertions (lines 441–497) with unified free-text and `+`-combined search dispatch assertions while preserving its `Ctrl+K`, `Cmd+K`, and modal non-hijack assertions intact (keeping the 83-test baseline count unchanged). Dedicated new Slice 6 frontend and backend test files MUST be added covering FR-001–FR-008.

### Key Entities

- **Unified Search Input**: The raw text typed in the top-bar box (≤ 500 characters).
- **Search Term**: One non-empty, trimmed, normalized part of the input between `+` separators (≤ 10 per input); internal whitespace runs collapsed to one space, matched as a single phrase.
- **Searchable Item**: One of the 6 canonical metadata and system-tag item groups of a document: Document Number, Document Source/Origin, Description, Classification Level (Persian label & canonical code), Document Date (Jalali `YYYY/MM/DD` & canonical Gregorian `YYYY-MM-DD`), and each locked System Tag label.
- **Authorized Document Set**: The documents the actor may read under existing permission rules; unified search only ever filters within this set.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On every persona and viewport (`320px`–desktop), the top-bar search exposes 0 field-selector controls and exactly 1 search input.
- **SC-002**: For a seeded fixture in which a unique fragment is placed in each of the 6 searchable item groups (document number, source, description, classification level, document date, and system tag), 100% of authorized documents are found by a single-fragment search, with 0 unauthorized documents in items or totals for every non-Super-Admin persona.
- **SC-003**: All grammar examples in User Story 3 and the Edge Cases produce exactly the expected term lists and result sets (100% pass).
- **SC-004**: Users locate a known document from a remembered metadata fragment in one submission, without choosing a field, in under 10 seconds.
- **SC-005**: Search results for a typical archive page (20 items) appear within 2 seconds of submission for 95% of searches.
- **SC-006**: 68/68 existing backend tests and 82/83 existing frontend tests pass 100% unmodified, the single updated selector-coupled test passes under `Q3 = A` (maintaining 83/83 baseline frontend tests), all new Slice 6 frontend and backend tests pass, and the two token definition files are byte-identical to `fb78670`.

---

## Assumptions

- The real document model has no dedicated "title" or "subject" field; the user's "title/subject" intent is served by Document Source («مرجع / مبدا») and Description («توضیحات»), while all 5 canonical Feature 001 upload metadata fields plus locked System Tags constitute the complete metadata search surface (`Q2`).
- Search is triggered on submit (Enter), as today; no live search-as-you-type is introduced.
- System tag matching in unified search is substring-based (unlike the exact-label tag chips in the advanced filter bar, which remain unchanged).
- Persian/Arabic-Indic and Latin digits are normalized to equivalent digits specifically when matching Document Date (aligned with existing Jalali date handling), and are not folded in general free-text metadata items so existing stored normalization mirrors remain unchanged.
- Existing escaping, request-sequence guards, `401` handling, and fail-closed auditing are reused unchanged.
- The advanced filter bar, classification pills, Document Inspector, modals, and admin panels are unchanged except that the admin panels' top bar shows the new box.
- `+` is reserved; searching a literal plus sign is unsupported.
- Limits of 500 characters and 10 terms are protective defaults and may be tuned in Plan without changing the grammar.

---

## Clarifications

### Session 2026-12-11

- Q: Should consecutive internal spaces inside a phrase term collapse to a single space or compare verbatim, and how should the Persian zero-width non-joiner (نیم‌فاصله) be treated? → A: **Option A (`Q1 = A`)** — Collapse consecutive internal whitespace runs to a single space (`بانک    مسکن` → `بانک مسکن`, aligned with existing stored normalization) and keep zero-width non-joiner (U+200C) as a distinct character (neither stripped nor folded into space).
- Q: Which exact document fields are included in "all items" (`S2`)? → A: **All canonical document metadata + locked system tags (`Q2`)** — Every field recognized as document metadata in the archive (all 5 upload metadata fields: Document Number, Document Source/Origin, Description, Classification Level [both Persian labels and canonical codes], and Document Date [Jalali `YYYY/MM/DD` accepting Persian/Arabic-Indic and Latin digits, plus canonical Gregorian `YYYY-MM-DD`]) together with all locked System Tag labels; non-metadata attributes (version file names/digests/sizes, uploader identity, internal identifiers) remain excluded.
- Q: How should the single existing frontend test coupled to the removed field-selector dropdown be handled? → A: **Option A (`Q3 = A`)** — Update only the field-switching portion (lines 441–497) of that single test in `frontend/src/__tests__/vault_workspace_shell.test.tsx` to assert unified free-text and `+` search dispatch while preserving its `Ctrl+K`, `Cmd+K`, and modal non-hijack assertions intact (keeping all 68 backend tests and the other 82 frontend tests 100% unmodified, and adding new Slice 6 tests in dedicated new files).
