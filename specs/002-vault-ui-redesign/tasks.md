---

description: "Actionable, dependency-ordered task list for Feature 002 Slice 1 (Login Page)"
---

# Tasks: Archival Vault UI Redesign — Slice 1: Login Page

**Input**: Design documents from `/specs/002-vault-ui-redesign/`

**Prerequisites**: `plan.md` (approved), `spec.md` (clarified `Q1 = A`, `Q2 = A`, `Q3 = A`), `research.md`, `data-model.md`, `quickstart.md`

**Scope Lock**: Strictly **Slice 1 (Login Page)** inside `frontend/`. Zero modifications are permitted to `backend/`, `deploy/`, `specs/001-core-archival-vault/`, or existing `v0.1.0` authenticated workspace pages (`VaultPanelPage.tsx`, `GroupAdminPage.tsx`, `SuperAdminPage.tsx`).

**Tests**: MANDATORY per Constitution Principle VI & Gate 3. Every increment MUST include scope-appropriate automated tests in `frontend/src/__tests__/login_page.test.tsx` plus full regression verification of unmodified `v0.1.0` tests (`frontend/src/__tests__/persian_jalali.test.ts` and `frontend/src/__tests__/vault_panel.test.tsx`).

**Governance Gates**: Every increment MUST satisfy Constitution Gates 3, 4, and 5 before advancing:
- **Gate 3 (Incremental Verification, Regression & Human Approval)**: Scope-appropriate tests and regression tests MUST pass and be reviewed; advancing to the next step or phase is strictly prohibited until explicit approval is granted by the project owner (human) (Principle VI).
- **Gate 4 (Security & Audit Verification)**: All new or modified access paths MUST verify server-side authorization preservation (`GET /api/v1/me`), Default Deny, strict input validation, zero hardcoded secrets in source code/tracked config/version control history, and sensitive-data-free error/audit handling (Principle IV).
- **Gate 5 (Documentation & State Sync)**: Affected technical/operational documentation and `PROJECT_STATE.md` MUST be updated before every commit without contradicting approved specifications (Principle VII).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label for story phases (`[US1]`, `[US2]`, `[US3]`, `[US4]`); omitted in Setup, Foundational, and Polish phases
- Exact file paths are included in every task description

## Path Conventions

- **Frontend source**: `frontend/src/`
- **Frontend tests**: `frontend/src/__tests__/`
- **Frontend configuration & manifest**: `frontend/package.json`, `frontend/package-lock.json`, `frontend/tailwind.config.ts`
- **Project state**: `PROJECT_STATE.md`

---

## Phase 1: Setup (Offline Persian Typography & Isolated Dark Design Tokens)

**Purpose**: Install the sole approved offline Persian font dependency and establish isolated `--vault-*` dark design tokens without altering existing `v0.1.0` light-theme surfaces.

- [x] T001 Install self-hosted offline Persian font package `@fontsource/vazirmatn` in `frontend/package.json` and update deterministic lockfile `frontend/package-lock.json` per `plan.md` and `research.md` Decision 1 (zero external CDN links; zero backend/deploy edits)
- [x] T002 [P] Import local `Vazirmatn` font weights (`400.css`, `500.css`, `600.css`, `700.css`) from `@fontsource/vazirmatn` in `frontend/src/main.tsx` so Vite bundles offline `.woff2` assets into `frontend/dist/assets/`
- [x] T003 [P] Define isolated `--vault-*` dark design tokens (`--vault-bg-canvas` `#07090C`, `--vault-surface-card` `#0E1116`, `--vault-surface-input` `#1B212C`, `--vault-border-card`, `--vault-border-input`, `--vault-border-checkbox`, `--vault-accent-orange-start` `#F26513`, `--vault-accent-orange-end` `#EA580C`, `--vault-text-primary`, `--vault-text-secondary`, `--vault-text-muted`, `--vault-error-bg`, `--vault-error-border`, `--vault-error-text`, `--vault-radius-card`, `--vault-radius-input`, `--vault-radius-button`) and scoped 3D logo bevel, ambient orange glow, card rim/shadow, and button halo utility classes in `frontend/src/index.css` while leaving existing `html`, `body`, and `.tabular-cell` rules untouched (`FR-002`, `FR-009`)
- [x] T004 [P] Add purely additive `vault` semantic color and border-radius mappings referencing `var(--vault-*)` CSS custom properties under `theme.extend` in `frontend/tailwind.config.ts` without modifying default Tailwind palettes (`FR-002`)

**Verification & Checkpoint (Gate 3)**: Run `npm run typecheck` and `npm run test -- --run` inside `frontend/` to confirm zero regressions to `v0.1.0` light styles and all 11 existing tests. Review results and obtain explicit human approval before proceeding to Phase 2 (Principle VI).

---

## Phase 2: Foundational (Blocking Client Storage, Inline Icons & Independent 3D Logo Slot)

**Purpose**: Build the framework-agnostic token storage boundary, offline inline SVG icon set, and single-point swappable 3D logo slot required by all Login Page user stories.

**⚠️ CRITICAL**: No user story phase can begin until Phase 2 tasks complete and pass verification.

- [x] T005 [P] Implement client-side Bearer token persistence module in `frontend/src/auth/tokenStorage.ts` using canonical key `archive_vault_bearer_token` with `TokenPersistenceMode` (`data-model.md`), `StoredTokenSnapshot.token` (`data-model.md`), and `StoredTokenSnapshot.persistence` (`data-model.md`): implement `readStoredToken()` (`sessionStorage` checked before `localStorage`, falling back to an in-memory RAM store when browser storage throws `SecurityError`), `writeStoredToken(token, rememberMe)` (validating non-empty trimmed token before write, writing to `sessionStorage` and removing `localStorage` when `rememberMe === false`, writing to `localStorage` and removing `sessionStorage` when `rememberMe === true`, and falling back to in-memory RAM storage if browser storage throws), and `clearStoredToken()` (clearing `sessionStorage`, `localStorage`, and in-memory RAM fallback in independent `try/catch` blocks) (`FR-008`, `FR-014`)
- [x] T006 [P] Implement self-contained offline inline SVG icon components (`EyeIcon`, `EyeOffIcon`, `LoginRtlIcon`, `AuthErrorIcon`, `LoadingSpinnerIcon`, each with `aria-hidden="true"`) in `frontend/src/components/LoginIcons.tsx` matching locked design frame geometry (`13:27`, `13:57`, `13:87`, `13:116`, `13:144`) per `research.md` Decision 4 (`FR-004`, `FR-006`, `FR-011`, `FR-012`)
- [x] T007 [P] Implement independent single-point swappable 3D brand logo slot component `BrandLogoSlot` in `frontend/src/components/BrandLogoSlot.tsx` matching locked design node `13:21`, implementing `BrandLogoSlotProps.size` (`data-model.md`), `BrandLogoSlotProps.logoSrc` (`data-model.md`), `BrandLogoSlotProps.logoAlt` (`data-model.md`), `BrandLogoSlotProps.customEmblem` (`data-model.md`), and `BrandLogoSlotProps.className` (`data-model.md`), encapsulating the beveled orange 3D tile surface, inner bevel shadows, outer elevation + orange glow shadows, and replaceable default archival shield-vault SVG emblem (`FR-003`)
- [x] T008 Verify Phase 2 modules compile cleanly via `npm run typecheck` inside `frontend/` and confirm zero hardcoded tokens/secrets or external asset URLs across `frontend/src/auth/tokenStorage.ts`, `frontend/src/components/LoginIcons.tsx`, and `frontend/src/components/BrandLogoSlot.tsx` (Gate 4)

**Human Approval Checkpoint (Gate 3)**: Phase 2 typecheck and security/hygiene verification MUST pass before advancing to User Story phases (Principle VI).

---

## Phase 3: User Story 1 — Persian RTL Deep-Dark Login Presentation & Authentication Entry (Priority: P1) 🎯 MVP

**Goal**: Deliver the full-viewport, 100% Persian RTL deep-dark Login Page (`#07090C` canvas, `#0E1116` card, `#1B212C` single masked token input, glowing orange primary button, top-edge `BrandLogoSlot`, zero prohibited links, and complete hiding of the `v0.1.0` light header when `me === null`) wired directly to the unmodified `v0.1.0` `GET /api/v1/me` authentication contract.

**Independent Test**: Render `<App />` unauthenticated with a mock `ArchiveApiClient`, confirm absence of `v0.1.0` light `<header>`, verify RTL/Persian attributes, exact copy («ورود به سامانه بایگانی اسناد سازمانی», «توکن نشست سازمانی (OIDC / JWT)», «مرا به خاطر بسپار», «ورود به سامانه»), presence of `BrandLogoSlot`, absence of device-login/password-recovery links, and verify successful single-submission sign-in transitions directly to the existing `v0.1.0` workspace.

### Implementation for User Story 1

- [x] T009 [US1] Create `LoginPage` component in `frontend/src/pages/LoginPage.tsx` implementing `LoginPageProps.onSubmit` (`data-model.md`), `LoginPageProps.loading` (`data-model.md`), `LoginPageProps.authError` (`data-model.md`), `LoginFormState.tokenInput` (`data-model.md`), `LoginFormState.showToken` (`data-model.md`), and `LoginFormState.rememberMe` (`data-model.md`) matching locked design frame `13:27`: render full-viewport `#07090C` canvas with ambient orange aura, centered `#0E1116` rounded `24px` card (`max-w-[440px]`) with subtle rim border and shadow, straddling top-edge `<BrandLogoSlot />` with diffused orange glow, exact heading «ورود به سامانه بایگانی اسناد سازمانی», single `#1B212C` masked token input (`id="enterprise-session-token"`, `autoComplete="off"`, `spellCheck={false}`) labeled «توکن نشست سازمانی (OIDC / JWT)», right-aligned unchecked «مرا به خاطر بسپار» checkbox, full-width glowing orange (`#F26513` → `#EA580C`) «ورود به سامانه» submit button with `LoginRtlIcon`, and strictly zero device-login or password-recovery links (`FR-002`, `FR-003`, `FR-004`, `FR-005`, `FR-007`)
- [x] T010 [US1] Update `frontend/src/App.tsx` to integrate `tokenStorage.ts` (`readStoredToken`, `writeStoredToken`, `clearStoredToken`) and `<LoginPage />` while enforcing `FR-009` shell isolation and `FR-001` backend invariance: keep root `<div dir="rtl" lang="fa">` unconditionally, switch root wrapper classes cleanly between `bg-[var(--vault-bg-canvas)] text-[var(--vault-text-primary)]` when `me === null` and `bg-slate-50 text-slate-900` when `me !== null`, completely omit the `v0.1.0` light `<header>` and `<main>` container whenever `me === null`, initialize `loadingMe` to `true` immediately on mount whenever `!initialMe` and `readStoredToken().token` is non-empty so initial `GET /api/v1/me` verification locks the Login Page form before rendering idle controls, verify submitted tokens via `ArchiveApiClient.getMe()` **before** calling `writeStoredToken(cleanedToken, rememberMe)`, and preserve `AppProps` (`apiClient`, `initialMe`) backward compatibility (`FR-001`, `FR-005`, `FR-008`, `FR-009`, `FR-011`)

### Tests for User Story 1 (MANDATORY — Principle VI & Gate 3)

- [x] T011 [US1] Create `frontend/src/__tests__/login_page.test.tsx` with User Story 1 test cases verifying: native `dir="rtl"` and `lang="fa"`, absence of `v0.1.0` light `<header>` while unauthenticated, exact Persian heading/label/checkbox/button copy, single masked `#1B212C` token input (`type="password"`), default unchecked «مرا به خاطر بسپار» checkbox, zero device-login or password-recovery links/buttons (`SC-001`, `SC-002`), and successful `GET /api/v1/me` authentication transitioning into the `v0.1.0` authenticated workspace (`SC-003`, `SC-006`)

**Verification & Checkpoint (Gate 3)**: Execute `npm run typecheck` and `npm run test -- --run` in `frontend/` (verifying US1 tests plus all 11 pre-existing `v0.1.0` tests pass) and confirm Gate 4 checks. Obtain explicit human approval before proceeding to Phase 4 (Principle VI).

---

## Phase 4: User Story 2 — Secret Masking, Empty-Input Validation, Loading & Persian Error States (Priority: P1)

**Goal**: Complete and verify all interactive security/usability states of the Login Page: left-side masked/plain visibility toggle, deterministic empty/whitespace inline Persian validation with zero network dispatch, loading state blocking duplicate submission during both form submit and initial saved-session verification (`13:144`), and accessible dark-theme Persian error banner (`13:116`) with `401` dual-storage cleanup and zero secret leakage.

**Independent Test**: Exercise visibility toggle, empty and whitespace-only submission, deferred slow `getMe()` verification (both on manual submit and on startup reload with a stored token), and rejected `401`/network responses inside `frontend/src/__tests__/login_page.test.tsx` and confirm accurate Persian RTL feedback and zero leaked token strings.

### Implementation for User Story 2

- [x] T012 [US2] Complete interactive masking, validation, loading, and error-banner states in `frontend/src/pages/LoginPage.tsx` matching locked design frames `13:87`, `13:116`, and `13:144`, referencing `LoginFormState.tokenInput` (`data-model.md`), `LoginFormState.showToken` (`data-model.md`), `LoginFormState.validationError` (`data-model.md`), `LoginPageProps.onSubmit` (`data-model.md`), `LoginPageProps.loading` (`data-model.md`), `LoginPageProps.authError` (`data-model.md`), and `LoginPageProps.onClearAuthError` (`data-model.md`): wire left-side toggle button (`EyeIcon`/`EyeOffIcon`) with accessible Persian `aria-label` («نمایش توکن نشست» / «مخفی کردن توکن نشست») and `aria-pressed`; enforce `noValidate` client trim check blocking empty/whitespace submission with inline alert «لطفاً توکن نشست سازمانی را وارد کنید.» and auto-clearing errors via `onClearAuthError` on edit; disable input, toggle, checkbox, and submit button while `loading === true` with `aria-busy="true"`, `LoadingSpinnerIcon`, and «در حال بررسی هویت نشست...»; render dark error banner (`role="alert"`, `#241216` surface, `#7F1D1D` border, `#FCA5A5` text, `AuthErrorIcon`) and `#7F1D1D` error input border without ever echoing the token value (`FR-006`, `FR-010`, `FR-011`, `FR-012`)
- [x] T013 [US2] Harden authentication error and concurrency transitions in `frontend/src/App.tsx`: guard `handleLoginSubmit` against concurrent calls while `loadingMe === true`, ensure initial mount with a stored token keeps `LoginPage` in `loading={true}` (disabled form/button) until `getMe()` settles, map `ApiClientError` to `err.persianMessage` (or fallback `"خطا در برقراری نشست احراز هویت."`) without logging or interpolating secret token values, and call `clearStoredToken()` on any `401` response (both during initial reload check and during manual login) while keeping `authError` visible on `LoginPage` without triggering a secondary fetch loop (`FR-008`, `FR-011`, `FR-012`, `FR-014`)

### Tests for User Story 2 (MANDATORY — Principle VI & Gate 3)

- [x] T014 [US2] Add User Story 2 test cases to `frontend/src/__tests__/login_page.test.tsx` verifying: left-side visibility toggle switches `type="password"` ↔ `type="text"` with updated Persian `aria-label` and `aria-pressed`; empty and whitespace-only (`"   \t\n  "`) submission displays inline Persian `role="alert"` and calls `getMe()` 0 times; editing input clears inline validation/server error; deferred `getMe()` on form submission AND during initial startup check with a stored token keeps `loading={true}` («در حال بررسی هویت نشست...», disabled input/toggle/checkbox/submit button) and blocks duplicate submissions; `401` and network errors clear loading, display Persian `role="alert"` inside card without echoing the submitted token, and wipe stale tokens from both `sessionStorage` and `localStorage` (`SC-003`)

**Verification & Checkpoint (Gate 3)**: Execute `npm run typecheck` and `npm run test -- --run` in `frontend/` and confirm Gate 4 input-validation and sensitive-data-free error checks. Obtain explicit human approval before proceeding to Phase 5 (Principle VI).

---

## Phase 5: User Story 4 — Preservation of Existing `v0.1.0` Workspace & Automated Test Suite (Priority: P1)

**Goal**: Guarantee 100% backward compatibility with the existing `v0.1.0` authenticated workspace (Regular User, Group Admin, Super Admin views, light-theme header, Jalali calendar, and optimistic version-conflict handling) and verify clean sign-out transition back to the redesigned dark Login Page.

**Independent Test**: Run unmodified `frontend/src/__tests__/persian_jalali.test.ts` and `frontend/src/__tests__/vault_panel.test.tsx` plus authenticated/sign-out lifecycle tests in `frontend/src/__tests__/login_page.test.tsx`, confirming 100% pass rate and zero edits to post-authentication pages.

### Implementation & Verification for User Story 4

- [x] T015 [US4] Audit and finalize authenticated workspace rendering and sign-out lifecycle in `frontend/src/App.tsx`: confirm that when `initialMe` is provided (or after `getMe()` succeeds), `<LoginPage />` is not rendered, the exact `v0.1.0` light `<header>`, role-aware tabs (`VaultPanelPage`, `GroupAdminPage`, `SuperAdminPage`), and user badge render with zero style leakage from `--vault-*` tokens, and clicking «خروج» invokes `clearStoredToken()`, resets `token`, `me`, `authError`, and `activeView = "vault"`, and returns immediately to the full-viewport dark `<LoginPage />` without the light header (`FR-001`, `FR-008`, `FR-009`, `FR-014`)
- [x] T016 [US4] Add User Story 4 non-regression and sign-out lifecycle tests to `frontend/src/__tests__/login_page.test.tsx` verifying: rendering `<App apiClient={mockClient} initialMe={...} />` bypasses `<LoginPage />` and shows the `v0.1.0` authenticated header/workspace, and activating «خروج» clears tokens from both `sessionStorage` and `localStorage`, hides the `v0.1.0` light header, and renders the dark Login Page (`SC-003`, `SC-004`)
- [x] T017 [US4] Execute unmodified `frontend/src/__tests__/persian_jalali.test.ts` and `frontend/src/__tests__/vault_panel.test.tsx` alongside `frontend/src/__tests__/login_page.test.tsx` via `npm run test -- --run` inside `frontend/` to confirm 0 regressions across all 11 pre-existing `v0.1.0` tests (`SC-004`)

**Human Approval Checkpoint (Gate 3)**: Full existing `v0.1.0` regression suite plus US1/US2/US4 tests MUST pass with zero modifications to `v0.1.0` workspace pages or existing test files. Obtain explicit human approval before proceeding to Phase 6 (Principle VI).

---

## Phase 6: User Story 3 — Remember-Me Control, Independent 3D Logo Slot & Responsive Layout (Priority: P2)

**Goal**: Finalize and verify «مرا به خاطر بسپار» dual-tier persistence (`sessionStorage` vs. `localStorage`, reload restoration, restricted-storage RAM fallback), responsive Desktop (`1440×900`, `13:27`) and Mobile (`390×844`, `13:57`, down to `320px`) geometry with long-token and short-viewport safety, and one-point `BrandLogoSlot` asset swappability (`13:21`).

**Independent Test**: Verify via automated tests in `frontend/src/__tests__/login_page.test.tsx` that unchecked login writes only to `sessionStorage`, checked login writes only to `localStorage`, reload restores from either tier, restricted browser storage falls back cleanly to RAM without throwing, `BrandLogoSlot` swaps cleanly via `logoSrc`/`customEmblem`, and responsive classes guarantee zero horizontal overflow across desktop/mobile viewports.

### Implementation for User Story 3

- [x] T018 [P] [US3] Refine responsive Desktop (`1440×900`, node `13:27`) and Mobile (`390×844`, node `13:57`, safe down to `320px`) layout, spacing, and overflow protections in `frontend/src/pages/LoginPage.tsx` and `frontend/src/components/BrandLogoSlot.tsx`: enforce responsive card sizing (`w-full max-w-[342px] sm:max-w-[440px]`), balanced viewport padding (`px-6 py-12`), responsive top-edge `BrandLogoSlot` sizing (`64×64` mobile / `72×72` desktop) and ambient glow dimensions without heading overlap, RTL input left-padding clearance so long pasted tokens never collide with the left-side visibility toggle or widen the card, and `overflow-y-auto` / vertical scroll accessibility on short landscape viewports (`FR-003`, `FR-013`)
- [x] T019 [US3] Verify end-to-end Remember-Me dual-tier persistence and restricted-storage RAM fallback behavior across `frontend/src/auth/tokenStorage.ts` and `frontend/src/App.tsx`: confirm unchecked login saves exclusively to `sessionStorage` (removing any stale `localStorage` entry), checked login saves exclusively to `localStorage` (removing any stale `sessionStorage` entry), startup reload restores from either tier, and throwing `SecurityError` from browser storage APIs degrades gracefully to in-memory RAM session state for the active visit (`FR-008`, `FR-014`)

### Tests for User Story 3 (MANDATORY — Principle VI & Gate 3)

- [x] T020 [US3] Add User Story 3 test cases to `frontend/src/__tests__/login_page.test.tsx` verifying: unchecked «مرا به خاطر بسپار» login persists token only in `sessionStorage` and clears `localStorage`; checked «مرا به خاطر بسپار» login persists token only in `localStorage` and clears `sessionStorage`; startup mount restores session from `sessionStorage` and from `localStorage` independently; throwing `SecurityError` from `sessionStorage`/`localStorage` allows in-memory login without unhandled errors; `BrandLogoSlot` renders default placeholder emblem and cleanly swaps to `logoSrc` (with Persian `logoAlt`) or `customEmblem` without altering form logic; responsive card/input container classes guard against overflow on narrow screens (`SC-003`, `SC-005`)

**Verification & Checkpoint (Gate 3)**: Execute `npm run typecheck` and `npm run test -- --run` in `frontend/` confirming all US1–US4 tests and all 11 pre-existing `v0.1.0` tests pass. Obtain explicit human approval before proceeding to Phase 7 (Principle VI).

---

## Phase 7: Polish, Final Verification Gates & Documentation Sync

**Purpose**: Execute final code transparency review, Constitution Gate 4 security/scope audit, full automated verification gates (`typecheck`, `test`, `build`), offline bundle asset check, `quickstart.md` verification, and `PROJECT_STATE.md` synchronization.

- [x] T021 [P] Review code readability, TypeScript strictness, and rationale comments across `frontend/src/auth/tokenStorage.ts`, `frontend/src/components/BrandLogoSlot.tsx`, `frontend/src/components/LoginIcons.tsx`, `frontend/src/pages/LoginPage.tsx`, and `frontend/src/App.tsx` per Constitution Principle VII
- [x] T022 Perform Constitution Gate 4 Security, Audit & Scope-Boundary Verification: verify zero hardcoded secrets/tokens in `frontend/`, zero external font/icon CDN URLs, zero prohibited device-login/password-recovery links, zero modifications to `backend/`, `deploy/`, `specs/001-core-archival-vault/`, or `v0.1.0` authenticated workspace pages, and verify server-side authorization (`GET /api/v1/me`) remains the sole auth gate (`FR-001`, `FR-007`, `FR-014`, `SC-002`, `SC-004`)
- [x] T023 Execute final automated verification gates inside `frontend/`: run `npm run typecheck`, `npm run test -- --run`, and `npm run build`, and verify `frontend/dist/assets/` contains locally bundled `vazirmatn-*.woff2` files with zero external font URLs in `frontend/dist/index.html` or emitted CSS bundles per `specs/002-vault-ui-redesign/quickstart.md` (`SC-001`, `SC-003`, `SC-004`, `SC-005`, `SC-006`)
- [x] T024 Complete `specs/002-vault-ui-redesign/quickstart.md` visual/responsive/offline smoke verification checklist (Desktop `1440×900` & Mobile `390×844` parity, offline font loading, remember-me & sign-out flow) and update `PROJECT_STATE.md` with Slice 1 implementation status, verified test/build results, and next steps before commit (Constitution Gate 5 & Principle VII)

**Final Human Approval Checkpoint (Gate 3)**: All verification gates (`npm run typecheck`, `npm run test -- --run`, `npm run build`), Security & Audit Verification (Gate 4), `quickstart.md` smoke checklist, and `PROJECT_STATE.md` sync (Gate 5) MUST pass and be reviewed by the project owner (human) before committing Slice 1 or opening Slice 2 (Principle VI).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup — T001–T004)**: Starts immediately after Tasks/Analyze approval. T001 installs `@fontsource/vazirmatn` before T002 imports it; T003 (`index.css`) and T004 (`tailwind.config.ts`) can run in parallel with T001/T002. Blocks Phase 2 until verified and approved.
- **Phase 2 (Foundational — T005–T008)**: Depends on Phase 1. T005 (`tokenStorage.ts`), T006 (`LoginIcons.tsx`), and T007 (`BrandLogoSlot.tsx`) are fully independent and run in parallel `[P]`, followed by T008 verification. Blocks all user story phases until verified and approved.
- **Phase 3 (User Story 1, P1 — T009–T011)**: Depends on Phase 2. Sequential inside story: T009 (`LoginPage.tsx`) → T010 (`App.tsx`) → T011 (`login_page.test.tsx`). Delivers MVP.
- **Phase 4 (User Story 2, P1 — T012–T014)**: Depends on Phase 3 (`LoginPage.tsx` and `App.tsx` baseline). Sequential: T012 → T013 → T014.
- **Phase 5 (User Story 4, P1 — T015–T017)**: Depends on Phase 4 (full auth/sign-out/loading lifecycle in `App.tsx`). Sequential: T015 → T016 → T017.
- **Phase 6 (User Story 3, P2 — T018–T020)**: Depends on Phase 5 (preserves green regression baseline while completing responsive polish, dual-tier storage edge cases, and `BrandLogoSlot` swap verification). T018 and T019 converge into T020.
- **Phase 7 (Polish & Final Gates — T021–T024)**: Depends on all User Stories (Phases 3–6) passing. T021 and T022 precede T023 (`typecheck`, `test`, `build`) and T024 (`quickstart.md` + `PROJECT_STATE.md`).

### User Story Dependencies

- **US1 (P1)**: Depends on Phase 2 Foundational only.
- **US2 (P1)**: Extends `LoginPage.tsx` and `App.tsx` created/updated in US1 while remaining independently testable via interaction state tests.
- **US4 (P1)**: Validates `v0.1.0` non-regression and sign-out return flow after US1/US2 auth integration.
- **US3 (P2)**: Completes remember-me dual-tier storage verification, responsive hardening (`320px`–`1440px`), and `BrandLogoSlot` swappability verification.

### Parallel Opportunities

- **Phase 1**: After T001 updates `frontend/package.json`, run T002 (`main.tsx`), T003 (`index.css`), and T004 (`tailwind.config.ts`) in parallel.
- **Phase 2**: Run T005 (`tokenStorage.ts`), T006 (`LoginIcons.tsx`), and T007 (`BrandLogoSlot.tsx`) in parallel (three disjoint new files).
- **Phase 6**: T018 (`LoginPage.tsx` + `BrandLogoSlot.tsx` responsive polish) and T019 (`tokenStorage.ts` + `App.tsx` dual-tier/RAM fallback check) touch distinct concerns and can be coordinated before T020 tests.
- **Phase 7**: T021 (code readability review) can run alongside T022 (Gate 4 security/scope audit) before T023 final build/test gates.

---

## Parallel Example: Phase 2 (Foundational)

```text
# Create all three foundational Slice 1 modules concurrently (zero file overlap):
Task T005: Implement dual-tier + RAM fallback storage in frontend/src/auth/tokenStorage.ts
Task T006: Implement offline inline SVG icons in frontend/src/components/LoginIcons.tsx
Task T007: Implement independent swappable 3D logo slot in frontend/src/components/BrandLogoSlot.tsx
```

---

## Implementation Strategy

### MVP First (Phases 1–3: Setup + Foundational + User Story 1)

1. Complete Phase 1 (offline `Vazirmatn` + isolated `--vault-*` tokens) → verify & obtain human approval.
2. Complete Phase 2 (`tokenStorage.ts`, `LoginIcons.tsx`, `BrandLogoSlot.tsx`) → verify & obtain human approval.
3. Complete Phase 3 (US1: full-viewport Persian RTL dark `LoginPage.tsx` + `App.tsx` shell isolation + US1 tests) → run tests & obtain human approval (MVP complete!).

### Incremental Completion (Phases 4–7)

4. Add Phase 4 (US2: visibility toggle, empty/whitespace validation, loading duplicate-submit lock including initial stored-token check, dark Persian error banner, `401` dual-clear) → verify & approve.
5. Add Phase 5 (US4: `v0.1.0` authenticated workspace non-regression & sign-out lifecycle) → verify all 11 pre-existing tests remain green & approve.
6. Add Phase 6 (US3: remember-me `sessionStorage`/`localStorage`/RAM fallback tests, responsive `320px`–`1440px` hardening, `BrandLogoSlot` swappability tests) → verify & approve.
7. Execute Phase 7 (Gate 4 security/scope check, `npm run typecheck`, `npm run test -- --run`, `npm run build`, `quickstart.md` smoke check, `PROJECT_STATE.md` sync) → final human approval before commit.

---

## Notes

- `[P]` tasks operate on separate files with no unfinished dependencies.
- `[US1]`–`[US4]` labels map every story task directly back to `specs/002-vault-ui-redesign/spec.md`.
- Every `data-model.md` constrained entity/field (`TokenPersistenceMode`, `StoredTokenSnapshot.*`, `BrandLogoSlotProps.*`, `LoginFormState.*`, `LoginPageProps.*`) is explicitly cited in its implementing task.
- Strictly zero modifications to `backend/`, `deploy/`, `specs/001-core-archival-vault/`, or `v0.1.0` authenticated workspace views (`FR-001`).
- STOP at every Human Approval Checkpoint (Gate 3) and update `PROJECT_STATE.md` before committing (Gate 5).
