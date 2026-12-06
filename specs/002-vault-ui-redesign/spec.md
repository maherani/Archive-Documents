# Feature Specification: Archival Vault UI Redesign — Slice 1: Login Page

**Feature Branch**: `002-vault-ui-redesign`

**Created**: 2026-12-05

**Status**: Approved (Tasks Analyzed — Implementing Slice 1)

**Scope**: Incremental page-by-page UI redesign starting exclusively with **Slice 1: Login Page**. All post-authentication workspace views, backend interfaces, and database structures from `v0.1.0` remain unchanged in this slice.

**Input**: User description: "Start incremental SDD feature `002-vault-ui-redesign` from `main` (`v0.1.0`) scoped strictly to Slice 1 (Login Page): deep dark visual identity (`#07090C` background, `#0E1116` rounded central card with subtle shadow, `#F26513`–`#EA580C` orange accent with soft glow behind logo and login button, `#1B212C` dark inputs), independent swappable 3D logo slot centered on the top edge of the card, 100% Persian RTL experience with exact title «ورود به سامانه بایگانی اسناد سازمانی», left-aligned show/hide secret toggle, right-aligned «مرا به خاطر بسپار» checkbox, full-width orange «ورود به سامانه» button with RTL icon, zero device-login or password-recovery links, strict compatibility with the existing `v0.1.0` authentication mechanism without backend/database changes, preservation of existing frontend tests, and full definition of loading, Persian authentication error, empty-input validation, and responsive desktop/mobile states."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Persian RTL Deep-Dark Login Presentation & Authentication Entry (Priority: P1)

An authorized enterprise user opens the unauthenticated archival vault portal and is presented with a full-viewport, 100% Persian, right-to-left (RTL) deep dark-theme Login Page—with no light-mode application header—featuring a centered dark card, an elevated 3D brand logo slot glowing on the top edge, a single dark masked token input surface, a right-aligned «مرا به خاطر بسپار» checkbox, and a prominent orange primary action button. Using a valid session token accepted by the existing `v0.1.0` authentication mechanism, the user enters the archival vault workspace seamlessly.

**Why this priority**: The Login Page is the sole entry gate of the application and the entire visual and functional core of Slice 1.

**Independent Test**: Open the unauthenticated portal in a clean browser session, verify all locked visual tokens, exact Persian RTL copy, absence of prohibited links, and complete sign-in with valid `v0.1.0` session credentials to confirm entry into the existing workspace.

**Acceptance Scenarios**:

1. **Given** an unauthenticated user navigates to the portal, **When** the Login Page finishes rendering, **Then** the existing `v0.1.0` light-mode application header is hidden and the full viewport renders in Persian (`fa`) language and native `RTL` directionality with a `#07090C` background, a centered `#0E1116` card with rounded corners and subtle depth shadow, a dedicated 3D logo slot centered on the top edge of the card with a diffused `#F26513`–`#EA580C` orange glow behind it, the exact heading «ورود به سامانه بایگانی اسناد سازمانی», a single `#1B212C` dark masked input field for the enterprise session token («توکن نشست سازمانی (OIDC / JWT)») with a left-side show/hide icon, a right-aligned «مرا به خاطر بسپار» checkbox (unchecked by default), and a full-width orange (`#F26513` to `#EA580C`) «ورود به سامانه» button with an ambient orange glow and an RTL-appropriate entry icon.
2. **Given** an unauthenticated user views the Login Page, **When** they inspect every link and interactive control on the page, **Then** no link or action for logging in with another device and no link or action for password recovery exists anywhere on the page.
3. **Given** an unauthenticated user enters a valid `v0.1.0` Bearer session token and activates «ورود به سامانه», **When** the existing `v0.1.0` identity verification succeeds without any backend or database changes, **Then** the user transitions directly into the existing authorized archival vault workspace (including its existing `v0.1.0` application header and role-appropriate views for Regular User, Group Admin, or Super Admin).

---

### User Story 2 - Secret Masking, Empty-Input Validation, Loading & Persian Error States (Priority: P1)

While entering authentication credentials, the user relies on masked input by default with an accessible left-side visibility toggle, immediate Persian validation feedback when attempting to submit empty input, a clear loading indicator during verification, and clear Persian error feedback if authentication is rejected or unreachable.

**Why this priority**: Clear validation, masking ergonomics, loading state, and Persian error communication directly govern security hygiene and login usability.

**Independent Test**: Interact with the Login Page without valid credentials—test secret masking/unmasking, empty and whitespace-only submission, simulated slow verification (loading state + duplicate-submit blocking), and simulated `401`/network failures—and confirm every state displays accurate Persian RTL feedback.

**Acceptance Scenarios**:

1. **Given** the Login Page is displayed, **When** the user types or pastes into the secret field, **Then** characters are masked by default and an interactive show/hide icon positioned on the left side of the field toggles visibility between masked and plain text while updating its accessible Persian label.
2. **Given** the enterprise session token input is empty or contains only whitespace characters, **When** the user activates «ورود به سامانه» (or presses Enter), **Then** no authentication request is sent to the server and an inline Persian validation message appears clearly inside the form.
3. **Given** the user submits non-empty credentials and server verification is pending, **When** the verification request is in flight, **Then** the Login Page displays a Persian loading state, disables duplicate submission controls, and preserves visual stability inside the card.
4. **Given** the server rejects authentication (e.g., invalid, malformed, or expired credentials) or a connectivity error occurs, **When** verification fails, **Then** the loading state clears, the user remains on the Login Page, an accessible Persian error alert is shown inside the card, and no secret value is revealed in error messages or logs.

---

### User Story 3 - Remember-Me Control, Independent 3D Logo Slot & Responsive Layout (Priority: P2)

Users open the Login Page on both desktop monitors and mobile screens without layout distortion, can choose whether to enable «مرا به خاطر بسپار», and design/product owners can later replace the 3D brand logo asset inside its dedicated top-edge slot without modifying form logic or card geometry.

**Why this priority**: Responsive ergonomics, session persistence control, and clean asset swappability ensure the redesigned Login Page is production-ready across devices and brand updates.

**Independent Test**: Render the Login Page across mobile (`360px`) and desktop (`1280px+`) viewports, verify zero horizontal overflow and proper top-edge logo alignment, test the «مرا به خاطر بسپار» checkbox interaction, and verify the logo slot is decoupled from login form logic.

**Acceptance Scenarios**:

1. **Given** a user visits the Login Page on a mobile viewport (`360px` width) or a desktop viewport (`1280px` width), **When** the page renders, **Then** the central card scales responsively with balanced outer margins, zero horizontal overflow, legible text contrast on dark surfaces, and non-overlapping placement between the top-edge 3D logo and the heading «ورود به سامانه بایگانی اسناد سازمانی».
2. **Given** the user leaves «مرا به خاطر بسپار» unchecked (default) or checks it prior to sign-in, **When** authentication succeeds, **Then** an unchecked login stores the session token only in tab-scoped session storage (cleared when the browser session ends), whereas a checked login persists the session token in persistent browser storage across browser restarts; explicit sign-out or session rejection (`401`) clears the token from both storage locations.
3. **Given** the dedicated 3D logo container on the top edge of the login card, **When** the initial placeholder emblem is replaced with the final brand logo file, **Then** the centered top-edge placement, 3D visual elevation/depth, and soft orange ambient glow remain intact without modifying form inputs or authentication behavior.

---

### User Story 4 - Preservation of Existing `v0.1.0` Workspace & Automated Test Suite (Priority: P1)

Because Slice 1 modifies only the Login Page, all existing authenticated archival vault workflows, role-based navigation, Persian/Jalali behaviors, and automated frontend tests from `v0.1.0` continue operating with zero regression.

**Why this priority**: Constitution Principle VI mandates regression protection for previously accepted capabilities before advancing to subsequent slices.

**Independent Test**: Execute the complete existing frontend test suite and verify all pre-existing authenticated vault, Jalali calendar, version-conflict, and role-navigation tests pass unmodified alongside new Login Page tests.

**Acceptance Scenarios**:

1. **Given** an already authenticated session (or test harness providing a verified identity), **When** the application loads, **Then** the Login Page is not shown and all existing `v0.1.0` authenticated views operate identically to `v0.1.0`.
2. **Given** an authenticated user activates sign-out from the workspace, **When** sign-out finishes, **Then** stored session credentials are cleared and the user is returned to the redesigned dark Login Page.

### Edge Cases

- **Whitespace-Only Submission**: Entering spaces, tabs, or line breaks only in a required field MUST be treated as empty and blocked by inline Persian validation rather than dispatching a doomed request or silently ignoring the click.
- **Duplicate Submission During Loading**: Repeatedly clicking «ورود به سامانه» or pressing Enter while verification is in progress MUST NOT trigger parallel authentication calls.
- **Long Secret Values in RTL Input**: Pasting a long authentication token into the masked `#1B212C` input field MUST NOT expand the card width, overlap the left-side visibility toggle icon, or induce horizontal scrolling.
- **Restricted Browser Storage**: If client browser storage is blocked or throws an exception (such as strict privacy modes), the Login Page MUST degrade gracefully to in-memory session state for the current visit without crashing.
- **Stale Saved Session on Reload**: If a previously stored credential (from either tab-scoped session storage or persistent browser storage) fails verification (`401`) on initial load, the stale credential MUST be cleared from both storage locations so the user is not trapped in a retry loop, and a clear Persian error message MUST be shown on the Login Page.
- **Short or Narrow Viewports**: On very narrow screens (`320px`) or short vertical viewports (mobile landscape or open virtual keyboard), vertical scrolling MUST remain available so the top-edge 3D logo, inputs, error alert, and submit button are never clipped out of reach.
- **Zero Hardcoded Secrets**: No default token, password, or credential may ever be pre-populated or embedded in source artifacts (Constitution Principle IV).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001 (Strict Slice Boundary & Backend Invariance)**: Slice 1 MUST redesign exclusively the Login Page. Zero modifications are permitted to `v0.1.0` backend endpoints, authentication verification contracts, database schema, or post-authentication workspace views.
- **FR-002 (Locked Dark Visual Identity)**: The Login Page MUST render with the following locked color and surface specifications:
  - Page background: deep dark `#07090C`
  - Central login card: dark surface `#0E1116` with rounded corners and subtle depth shadow
  - Input fields: dark surface `#1B212C` with clear focus indication and readable contrast
  - Primary brand accent: orange `#F26513` to `#EA580C` applied to the primary submit button and soft diffused ambient glow effects behind both the top-edge logo and the submit button
- **FR-003 (Independent 3D Logo Slot)**: The Login Page MUST include an isolated, independent 3D logo slot centered on the top edge of the login card with visual depth/elevation and a soft orange ambient glow behind it. The slot MUST accept a swappable standalone graphic asset so replacing the placeholder with the final logo file requires no changes to card layout or authentication logic.
- **FR-004 (100% Persian RTL Experience)**: The Login Page MUST render entirely in Persian (`fa`) with native right-to-left (`RTL`) directionality, containing:
  - Exact heading: «ورود به سامانه بایگانی اسناد سازمانی»
  - Persian field label («توکن نشست سازمانی (OIDC / JWT)») and clear Persian/token placeholder
  - Right-aligned checkbox labeled «مرا به خاطر بسپار» (unchecked by default)
  - Full-width orange submit button labeled «ورود به سامانه» paired with an RTL-aligned entry icon
- **FR-005 (Single Masked Token Field Matching `v0.1.0`)**: The login form MUST present a single primary masked secret input field («توکن نشست سازمانی (OIDC / JWT)») with strict 1:1 parity to the existing `v0.1.0` centralized Bearer-token identity verification mechanism, with zero unused or decorative credential fields and zero backend API changes.
- **FR-006 (Secret Masking & Left-Side Visibility Toggle)**: The session token input field MUST mask its contents by default and MUST display an interactive show/hide visibility toggle icon anchored on the left side of the input field (consistent with RTL reading order), toggling masked/visible state with an accessible Persian label.
- **FR-007 (Prohibited Secondary Links)**: The Login Page MUST NOT include any link, button, or text for signing in with another device or for recovering/resetting a password.
- **FR-008 (Remember-Me Dual-Tier Storage Behavior)**: The right-aligned «مرا به خاطر بسپار» checkbox MUST default to unchecked and govern client-side session token retention as follows:
  - **Unchecked**: Store the submitted Bearer token exclusively in tab-scoped session storage (clearing any previously persisted token in persistent browser storage) so the session ends when the tab/browser closes, matching `v0.1.0` default behavior.
  - **Checked**: Persist the submitted Bearer token in persistent browser storage across browser restarts (and mirror or read consistently on startup) until explicit sign-out or session expiration/rejection (`401`).
  - **Startup & Clearing**: On startup, the application MUST restore an existing token if present in tab-scoped or persistent browser storage; upon explicit sign-out or `401` authentication rejection, the application MUST remove the token from both storage locations.
- **FR-009 (Full-Viewport Unauthenticated Shell Framing)**: Whenever the user is unauthenticated (including while verifying an initial saved session prior to establishing identity), the existing light-mode `v0.1.0` top application header MUST be completely hidden so the Login Page occupies the full `#07090C` viewport cleanly; the existing `v0.1.0` application header and workspace views MUST appear only after authentication succeeds.
- **FR-010 (Empty-Input Validation)**: Upon submission, the Login Page MUST verify that the session token input is non-empty after trimming whitespace; if empty, it MUST block network submission and render an accessible inline Persian validation message.
- **FR-011 (Loading State)**: During active identity verification (both upon form submission and during initial saved-session check), the Login Page MUST present a clear Persian loading state, disable duplicate form submissions, and prevent interactive flicker.
- **FR-012 (Persian Authentication Error Handling)**: When identity verification fails (unauthorized/expired session, forbidden access, or server/network failure), the Login Page MUST present a clear, accessible Persian error alert inside the login card consistent with `v0.1.0` error messaging, without leaking sensitive input values or raw technical internals.
- **FR-013 (Responsive Desktop & Mobile Support)**: The Login Page MUST render cleanly on desktop and mobile viewports (minimum `320px` width upward) with centered card layout, comfortable padding, touch-friendly controls, no horizontal overflow, and accessible vertical scrolling on short screens.
- **FR-014 (Security Hygiene & Non-Regression)**: The Login Page MUST uphold Constitution Principles IV and VI: zero hardcoded secrets or credentials, complete clearing of stored session credentials on sign-out, server-side authorization preservation, and 100% compatibility with existing `v0.1.0` authenticated views and automated frontend tests.

### Key Entities

- **Login Form State**: Captures the user-entered session token value, masked/visible state of the token input, «مرا به خاطر بسپار» persistence toggle state (default unchecked), inline empty-input validation message, active loading state, and server authentication error alert.
- **Verified Session Identity**: Existing `v0.1.0` authenticated user identity (display name, active status, role flags, and group memberships) returned by the backend identity check upon successful login.
- **3D Brand Emblem Slot**: Independent presentation slot mounted at the center of the card's top edge, encapsulating 3D depth styling, ambient orange glow, and the swappable logo asset.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of locked visual design requirements (`#07090C` background, `#0E1116` central card, `#1B212C` input surfaces, `#F26513`–`#EA580C` orange accent and diffused glow behind both the logo and submit button, independent top-edge 3D logo slot) and exact Persian RTL labels («ورود به سامانه بایگانی اسناد سازمانی», «مرا به خاطر بسپار», «ورود به سامانه») are verified present on the Login Page.
- **SC-002**: 0 prohibited links (device sign-in or password recovery) and 0 untranslated English user-facing labels appear anywhere on the Login Page.
- **SC-003**: 100% of required Login Page interaction states (full-viewport unauthenticated rendering without the light-mode header, default masked token input, left-side visibility toggle, «مرا به خاطر بسپار» tab-scoped vs. persistent storage and dual-storage clear on sign-out/`401`, empty/whitespace-only inline Persian validation, loading state with duplicate-submit prevention, Persian authentication failure alert, and successful transition to the workspace) are verified by automated tests.
- **SC-004**: 100% of pre-existing `v0.1.0` automated frontend tests continue to pass with zero regressions, and 0 modifications are made to `v0.1.0` backend endpoints or database tables.
- **SC-005**: The Login Page displays with 0 horizontal overflow across mobile (`360px`) and desktop (`1280px+`) viewports, and replacing the 3D logo graphic affects only the dedicated logo slot asset without altering form functionality.
- **SC-006**: An authorized user with valid `v0.1.0` credentials completes sign-in and enters the vault workspace in a single form submission under clear Persian RTL visual feedback.

## Assumptions

- **Incremental Page-by-Page Scope**: Feature `002-vault-ui-redesign` is delivered incrementally by page; Slice 1 is strictly limited to the Login Page, while post-authentication screens remain in their `v0.1.0` design until future approved slices.
- **Typography & Localization**: The Login Page inherits the application's existing Persian RTL font family and localization conventions from `v0.1.0`.
- **Placeholder 3D Emblem**: Until the final brand logo file is supplied by the project owner, the dedicated top-edge 3D logo slot renders a clean, self-contained geometric archival emblem styled with 3D elevation and soft orange glow, structured for effortless one-file replacement.
- **Clean Domain Naming**: All specification documents, UI labels, and identifiers avoid any references to third-party products, tools, or external systems.
- **Existing Security & Audit Guarantees**: All authentication verification, RBAC/ABAC enforcement, and immutable audit logging continue to be enforced server-side by the unmodified `v0.1.0` backend.

## Clarifications

### Session 2026-12-05

- **Q1 (Form Field Mapping to `v0.1.0` — `FR-005`)**: Selected **Option A** — Single masked Persian input field for the enterprise OIDC/JWT session token («توکن نشست سازمانی (OIDC / JWT)») with a left-side show/hide visibility toggle icon, maintaining strict 1:1 parity with `v0.1.0` Bearer-token verification and zero decorative fields.
- **Q2 («مرا به خاطر بسپار» Storage Policy — `FR-008`)**: Selected **Option A** — Unchecked (default) stores the Bearer token only in tab-scoped session storage; checked persists the Bearer token in persistent browser storage across restarts; explicit sign-out or `401` rejection clears both storage locations.
- **Q3 (Unauthenticated Header Framing — `FR-009`)**: Selected **Option A** — Hide the existing light-mode `v0.1.0` top application header while unauthenticated so the Login Page occupies the full `#07090C` dark viewport; display the existing `v0.1.0` application header only after successful authentication.
