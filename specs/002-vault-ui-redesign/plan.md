# Implementation Plan: Archival Vault UI Redesign — Slice 1: Login Page

**Branch**: `002-vault-ui-redesign` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-vault-ui-redesign/spec.md` (Clarified `Q1 = A`, `Q2 = A`, `Q3 = A`) and the formally approved Design Lock frames for Slice 1 (Login Page).

## Summary

Slice 1 of `002-vault-ui-redesign` replaces the unauthenticated login section inside the existing `v0.1.0` React + TypeScript + Tailwind CSS frontend with a full-viewport, 100% Persian right-to-left (RTL), deep dark-theme Login Page (`#07090C` canvas, `#0E1116` rounded card, `#1B212C` dark token input, `#F26513`–`#EA580C` orange accent with ambient glow, and an independent swappable 3D brand logo slot `BrandLogoSlot` centered on the top edge of the card).

The Login Page sits directly on top of the unmodified `v0.1.0` centralized Bearer-token verification contract (`GET /api/v1/me` with `Authorization: Bearer <token>` and `X-Access-Path: UI_API`), adding:
- A single masked Persian token field («توکن نشست سازمانی (OIDC / JWT)») with a left-side show/hide visibility toggle (`FR-005`, `FR-006`).
- Client-side empty/whitespace validation, accessible Persian loading state with duplicate-submission guard, and dark-harmonious Persian error alerts (`FR-010`, `FR-011`, `FR-012`).
- Dual-tier client storage controlled by the right-aligned «مرا به خاطر بسپار» checkbox (`sessionStorage` when unchecked, `localStorage` when checked) with deterministic dual-storage clearing on explicit sign-out or `401` rejection (`FR-008`).
- Full unauthenticated shell isolation hiding the light-mode `v0.1.0` top header until authentication succeeds (`FR-009`), while keeping all `v0.1.0` authenticated views, backend endpoints, database schema, and existing automated tests 100% untouched.
- Local offline bundling of the `Vazirmatn` Persian typeface so enterprise air-gapped deployments render identically without external CDN dependencies.

---

## Official Design Lock Reference & Extracted Tokens

The following locked design frames serve as the single authoritative visual reference for Slice 1 implementation:

| View / Artifact | Dimensions | Node ID | Official Design Lock Reference |
| --- | --- | --- | --- |
| Desktop Login Page | `1440 × 900` | `13:27` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=13-27 |
| Mobile Login Page | `390 × 844` | `13:57` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=13-57 |
| UI States Showcase (Error & Loading) | `1020 × 900` | `13:87` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=13-87 |
| — Error State Card | `440 × 454` | `13:116` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=13-116 |
| — Loading State Card | `440 × 370` | `13:144` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=13-144 |
| Swappable 3D Logo Component | `72 × 72` (Desktop) / `64 × 64` (Mobile) | `13:21` | https://www.figma.com/design/r13cy7ANPhHrrihbM710o6/Untitled?node-id=13-21 |

### Extracted `Vault Dark Tokens` & Visual Measurements

| Token / Property | Locked Value | CSS Custom Property (`--vault-*`) | Usage |
| --- | --- | --- | --- |
| `bg/canvas` | `#07090C` | `--vault-bg-canvas` | Full-viewport unauthenticated background |
| `surface/card` | `#0E1116` | `--vault-surface-card` | Centered login card background |
| `surface/input` | `#1B212C` | `--vault-surface-input` | Token input field & unchecked checkbox surface |
| `border/card` | `rgba(255, 255, 255, 0.11)` top rim (`#202734` fallback) | `--vault-border-card` | Subtle 1px card rim border |
| `border/input` | `#2B3445` | `--vault-border-input` | Default 1px input border |
| `border/checkbox` | `#3E4A5E` | `--vault-border-checkbox` | Unchecked checkbox 1.5px border (`18×18`, `5px` radius) |
| `accent/orange-start` | `#F26513` | `--vault-accent-orange-start` | Primary button gradient start, glows, 3D logo core |
| `accent/orange-end` | `#EA580C` | `--vault-accent-orange-end` | Primary button gradient end, glows |
| `text/primary` | `#F3F6FA` | `--vault-text-primary` | Heading & masked input value |
| `text/secondary` | `#CBD5E1` | `--vault-text-secondary` | Field label & «مرا به خاطر بسپار» label |
| `text/muted` | `#7D8B9F` | `--vault-text-muted` | Input placeholder text |
| `status/error-bg` | `#241216` | `--vault-error-bg` | Dark-theme auth/validation alert surface |
| `status/error-border` | `#7F1D1D` | `--vault-error-border` | Alert border & error-state input border (`1.25px`) |
| `status/error-text` | `#FCA5A5` | `--vault-error-text` | High-contrast Persian error text |
| `radius/card` | `24px` | `--vault-radius-card` | Login card corner radius |
| `radius/input` | `12px` | `--vault-radius-input` | Token input corner radius (`48px` height) |
| `radius/button` | `12px` | `--vault-radius-button` | Primary login button corner radius (`48px` height) |
| 3D Logo Slot Surface | `linear-gradient(121.46deg, #FF7E2E 0%, #F26513 35%, #C84406 73%)` + `1.25px` border `rgba(255,179,128,0.65)`, `18px` radius | Component styles in `BrandLogoSlot` | Swappable 3D top-edge square tile (`72×72` desktop, `64×64` mobile) |
| 3D Logo Elevation & Glow | Outer shadows: `0 8px 16px rgba(0,0,0,0.65)`, `0 10px 28px rgba(242,101,19,0.48)`; Inner bevels: `inset 0 2px 3px rgba(255,255,255,0.36)`, `inset 0 -4px 4px rgba(108,31,2,0.65)`; Ambient radial glow (`250×126` desktop / `210×110` mobile, blurred `#F26513` `0.44` → `#EA580C` `0`) | Scoped CSS utility | Tactile 3D depth & soft orange halo behind logo |
| Card Shadow & Canvas Aura | Card: `0 24px 56px -8px rgba(0,0,0,0.65), 0 -2px 28px rgba(242,101,19,0.08)`; Subtle canvas backdrop radial aura (`#F26513` at `0.10`) | Scoped CSS utility | Soft atmospheric depth on `#07090C` canvas |
| Primary Button Glow | Active: `0 10px 26px -2px rgba(242,101,19,0.42), 0 0 18px rgba(234,88,12,0.26), inset 0 1px 1.5px rgba(255,255,255,0.24)`; Loading: `65%` gradient opacity + `0 8px 20px -2px rgba(242,101,19,0.22)` | Scoped CSS utility | Warm unclipped orange glow behind «ورود به سامانه» |
| Layout & Spacing | Desktop card: `max-w-[440px]`, `pt-[60px] pb-[36px] px-[36px]`, vertical gap `24px` (card) / `18px` (form) / `8px` (field); Mobile (`<640px`): `w-full max-w-[342px]` with `px-6` viewport margin, `pt-[54px] pb-[28px] px-[24px]`, gap `20px` (card) / `16px` (form) | Responsive Tailwind classes | Exact parity across Desktop (`1440×900`) and Mobile (`390×844`) |
| Typography (`Vazirmatn`) | Heading: `Bold 19px / 32px` (Desktop), `17px / 28px` (Mobile); Label: `Medium 13px / 20px`; Placeholder: `Regular 13px / 22px`; Masked value: `Regular 15px / 22px`; Checkbox: `Regular 13px / 20px`; Button: `SemiBold 15px / 24px`; Error alert: `Medium 12px / 20px` | Self-hosted `Vazirmatn` (`400`, `500`, `600`, `700`) | Crisp Persian RTL shaping offline |

---

## Technical Context

**Language/Version**: TypeScript `5.5.4` (strict mode: `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`) + React `18.3.1`

**Primary Dependencies**: Tailwind CSS `3.4.10`, Vite `5.4.2`, `@fontsource/vazirmatn` (self-hosted OFL-licensed Persian font package — sole new frontend dependency, zero runtime CDN dependency). Existing dependencies (`jalaali-js`, `react-date-object`, `react-multi-date-picker`) remain untouched.

**Storage**: Client-side browser storage only (`window.sessionStorage` and `window.localStorage` under canonical key `archive_vault_bearer_token`, with graceful in-memory fallback when browser storage throws `SecurityError`). **Zero** database or server storage changes.

**Testing**: Vitest `2.0.5` + `@testing-library/react` `16.0.0` + `@testing-library/user-event` `14.5.2` + `@testing-library/jest-dom` `6.4.8` + `jsdom` `24.1.1`; plus TypeScript strict typecheck (`npm run typecheck`) and production bundle build (`npm run build`).

**Target Platform**: Modern evergreen desktop & mobile web browsers served statically via the existing non-root Nginx frontend container (`deploy/frontend.Dockerfile`), designed for offline/intranet enterprise environments.

**Project Type**: Web application (frontend-only vertical UI slice inside monorepo `frontend/`; `backend/` and `deploy/` remain untouched).

**Performance Goals**: Instant first paint of the Login Page with locally bundled `.woff2` Persian font subsets (zero external font blocking), smooth GPU-friendly CSS glow/shadow rendering, zero layout shift between idle, loading, and error states.

**Constraints**:
- Zero changes to `specs/001-core-archival-vault/`, `backend/`, `deploy/`, or database schema.
- 100% offline-capable runtime (zero external font/icon/asset CDN URLs at runtime).
- 100% Persian RTL copy on Login Page; zero prohibited secondary links (no device sign-in or password recovery).
- Zero visual leakage of dark-theme tokens onto existing `v0.1.0` light-mode authenticated panels.
- All 11 pre-existing frontend tests (`persian_jalali.test.ts` + `vault_panel.test.tsx`) must pass unchanged.

**Scale/Scope**: Strictly Slice 1 (Login Page + session token persistence helper + swappable 3D logo slot + Login Page automated test suite).

---

## Constitution Check

*GATE: Evaluated before Phase 0 research and re-verified post-Phase 1 design.*

| Principle | Gate Requirement | Status | Verification Evidence |
| --- | --- | --- | --- |
| **I. Complete Architectural Independence** | Custom standalone UI built from open standards without inheriting any off-the-shelf archiving platform core or external vendor platform. | **PASS** | Pure custom React/TypeScript/Tailwind components and local SVG assets inside `frontend/src/`. |
| **II. System Isolation, Contract Boundaries & Data Lifecycle Integrity** | Zero direct database/storage coupling; strictly uses existing versioned `/api/v1/me` contract. | **PASS** | `ArchiveApiClient.getMe()` remains the sole authentication boundary; zero backend/DB modifications. |
| **III. Standard, Stable & Lock-In-Free Stack** | Open-standard technologies only; every new dependency justified with clear technical necessity. | **PASS** | Reuses existing `v0.1.0` frontend stack; adds only `@fontsource/vazirmatn` (OFL open-source self-hosted `.woff2` font) to guarantee offline enterprise Persian typography without CDN lock-in. |
| **IV. Enterprise Security, Authentication & Auditability (NON-NEGOTIABLE)** | Server-side auth/RBAC preserved; strict input validation; zero hardcoded tokens/secrets; no secrets logged; clean token clearing on sign-out and `401`. | **PASS** | Backend verification & audit logging unchanged; empty/whitespace client validation precedes network call; token masked by default (`type="password"`); dual-storage clear enforced on sign-out and `401`; zero hardcoded tokens or secrets. |
| **V. Strict Spec-Driven Development (NON-NEGOTIABLE)** | Plan strictly traces to clarified `spec.md` (`FR-001`–`FR-014`) and approved Design Lock frames without scope creep. | **PASS** | Every planned file maps directly to Slice 1 Login Page requirements; post-login views explicitly excluded. |
| **VI. Incremental Execution & Mandatory Testing** | Small verifiable increment backed by new automated tests + full regression protection of `v0.1.0` tests. | **PASS** | Dedicated `login_page.test.tsx` covers every Slice 1 requirement while preserving all 11 existing Vitest tests and `AppProps` testability hooks. |
| **VII. Code Transparency & Synchronized Documentation** | Clean readable code, rationale comments for non-obvious storage/auth transitions, and synchronized `PROJECT_STATE.md` upon implementation commits. | **PASS** | Modular file separation (`tokenStorage.ts`, `BrandLogoSlot.tsx`, `LoginIcons.tsx`, `LoginPage.tsx`); `PROJECT_STATE.md` update scheduled as part of implementation commit gate. |

**Gate Decision**: **PASSED** — Zero violations; no complexity waivers required.

---

## Architecture & Design Decisions

### 1. Component & File Mapping in `frontend/src/`

#### New Files (Created during Implementation)
1. **`frontend/src/auth/tokenStorage.ts`**
   - Pure, framework-agnostic client storage module encapsulating `FR-008`:
     - Canonical key: `ARCHIVE_TOKEN_STORAGE_KEY = "archive_vault_bearer_token"` (preserves exact `v0.1.0` key name).
     - `readStoredToken(): { token: string; persistence: "session" | "local" | "none" }` — checks `window.sessionStorage` first, then `window.localStorage`; catches `SecurityError`/restricted storage errors gracefully.
     - `writeStoredToken(token: string, rememberMe: boolean): void` — trims token; when `rememberMe === false`, writes to `sessionStorage` and removes from `localStorage`; when `rememberMe === true`, writes to `localStorage` and removes from `sessionStorage` so a single authoritative storage tier holds the active credential.
     - `clearStoredToken(): void` — removes the key from **both** `sessionStorage` and `localStorage` (wrapped in independent `try/catch` blocks so failure of one never skips clearing the other).
2. **`frontend/src/components/BrandLogoSlot.tsx`**
   - Completely decoupled, reusable 3D brand logo slot component (`FR-003`) matching locked node `13:21`:
     - Props: `size?: "desktop" | "mobile"` (`72×72` / `64×64`), `logoSrc?: string`, `logoAlt?: string`, `customEmblem?: React.ReactNode`, `className?: string`.
     - Renders the 3D orange beveled square tile (`linear-gradient(121.46deg, #FF7E2E, #F26513, #C84406)`, inner bevel shadows, outer contact + orange glow shadows) and defaults to the clean replaceable geometric archival shield-vault SVG emblem.
     - Replacing the placeholder with a final brand asset in the future requires only supplying `logoSrc` (e.g., an imported local SVG/PNG) or swapping the default asset inside `BrandLogoSlot.tsx`—zero edits to `LoginPage.tsx` or `App.tsx`.
3. **`frontend/src/components/LoginIcons.tsx`**
   - Clean, self-contained inline SVG React icon components (`aria-hidden="true"`) matching locked vector geometry with zero external runtime dependencies:
     - `EyeIcon` (show token — masked state) & `EyeOffIcon` (hide token — visible state)
     - `LoginRtlIcon` (RTL door-left + arrow-pointing-left entry icon)
     - `AuthErrorIcon` (alert circle icon for dark error banner)
     - `LoadingSpinnerIcon` (animated circular spinner for loading button)
4. **`frontend/src/pages/LoginPage.tsx`**
   - Full-viewport dark RTL Login Page matching locked frames `13:27` (Desktop), `13:57` (Mobile), `13:116` (Error), and `13:144` (Loading):
     - Renders the `#07090C` canvas, subtle ambient orange canvas aura, top-edge blurred orange logo glow, centered `#0E1116` rounded card (`max-w-[440px]` desktop / `max-w-[342px]` mobile with responsive viewport padding and vertical scroll safety on short screens), and straddling `<BrandLogoSlot />`.
     - Exact heading: `ورود به سامانه بایگانی اسناد سازمانی`.
     - Single dark `#1B212C` input (`id="enterprise-session-token"`, `type={showToken ? "text" : "password"}`, `autoComplete="off"`, `spellCheck={false}`, right-aligned Persian placeholder, left-side visibility toggle button with accessible Persian `aria-label` toggling «نمایش توکن نشست» / «مخفی کردن توکن نشست» and `aria-pressed`).
     - Inline Persian empty/whitespace validation (`noValidate` on `<form>` so custom Persian alert renders deterministically in all browsers and tests: «لطفاً توکن نشست سازمانی را وارد کنید.» without dispatching any network call).
     - Dark-harmonious error alert container (`role="alert"`, `#241216` surface, `#7F1D1D` border, `#FCA5A5` text + right-aligned `AuthErrorIcon`) displaying either validation error or server authentication error (`authError`).
     - Right-aligned «مرا به خاطر بسپار» checkbox (default unchecked, interactive label association, accessible focus ring, disabled during loading).
     - Full-width glowing orange button (`#F26513` → `#EA580C`) with «ورود به سامانه» + `LoginRtlIcon` in idle/error state, switching to dimmed button with `LoadingSpinnerIcon` + «در حال بررسی هویت نشست...» and `disabled` / `aria-busy="true"` during loading.
     - Strictly zero secondary links (`FR-007`).
5. **`frontend/src/__tests__/login_page.test.tsx`**
   - Comprehensive automated Vitest + React Testing Library test suite for Slice 1 (details in Testing Strategy below).

#### Modified Files (Edited during Implementation)
1. **`frontend/src/App.tsx`**
   - Replace inline `window.sessionStorage` calls with `tokenStorage.ts` (`readStoredToken`, `writeStoredToken`, `clearStoredToken`).
   - Refactor authentication orchestration to eliminate race conditions and preserve error messages cleanly:
     - On initial mount (when `!initialMe && readStoredToken().token`), enter `loadingMe = true` immediately and verify via `client.getMe()`.
     - On `LoginPage` submit (`handleLoginSubmit(cleanedToken, rememberMe)`): invoke identity verification via `GET /api/v1/me` cleanly with `loadingMe = true`, and persist via `writeStoredToken(cleanedToken, rememberMe)` + update in-memory `token` state only **after** verification succeeds (preventing invalid tokens from ever being persisted).
     - On `401` (`ApiClientError` with `status === 401`): call `clearStoredToken()`, clear active in-memory `token`, set `me = null`, and preserve `authError = err.persianMessage` without triggering a re-fetch or clearing the alert.
     - On explicit sign-out (`handleSignOut`): call `clearStoredToken()`, reset `token`, `me`, `authError`, and `activeView = "vault"`.
   - Implement **Shell Isolation (`FR-009`)**:
     - Preserve root `<div dir="rtl" lang="fa" ...>` unconditionally so all existing `v0.1.0` tests asserting `container.firstElementChild` attributes pass without modification.
     - When `!me`: render `<LoginPage ... />` directly inside the root wrapper (with dark `#07090C` wrapper background) and **do not render** the light-mode `<header>` or `<main className="mx-auto max-w-7xl ...">` container—including while `loadingMe === true` during initial saved-session check or form submission.
     - When `me !== null`: render the exact existing `v0.1.0` light-mode wrapper (`bg-slate-50 text-slate-900`), `<header>`, navigation tabs, user badge/sign-out button, and `<main>` panels (`VaultPanelPage` / `GroupAdminPage` / `SuperAdminPage`) untouched.
   - Keep `AppProps` (`apiClient?: ArchiveApiClient; initialMe?: MeResponse | null`) 100% backward-compatible.
2. **`frontend/src/index.css`**
   - Define scoped `Vault Dark Tokens` CSS custom properties (`--vault-bg-canvas`, `--vault-surface-card`, `--vault-surface-input`, `--vault-border-card`, `--vault-border-input`, `--vault-border-checkbox`, `--vault-accent-orange-start`, `--vault-accent-orange-end`, `--vault-text-primary`, `--vault-text-secondary`, `--vault-text-muted`, `--vault-error-bg`, `--vault-error-border`, `--vault-error-text`, `--vault-radius-card`, `--vault-radius-input`, `--vault-radius-button`) plus dedicated utility classes for the 3D logo bevels, ambient orange glows, card rim/shadow, and button halo.
   - Keep existing `html`, `body`, and `.tabular-cell` rules intact so authenticated `v0.1.0` light panels experience zero color or typography shift.
3. **`frontend/tailwind.config.ts`**
   - Purely additive `theme.extend` mapping for `vault` semantic tokens referencing the `--vault-*` CSS custom properties (leaving all default Tailwind `slate`/`indigo`/`rose` palettes untouched).
4. **`frontend/src/main.tsx`**, **`frontend/package.json`**, **`frontend/package-lock.json`**
   - Install `@fontsource/vazirmatn` and import weights `400.css`, `500.css`, `600.css`, and `700.css` in `frontend/src/main.tsx` so Vite bundles all `.woff2` font files directly into `dist/assets/` for 100% offline enterprise rendering.

### 2. Offline Persian Font & Scoped Dark Tokens Strategy

- **Why `@fontsource/vazirmatn` (self-hosted npm package)**:
  - `deploy/frontend.Dockerfile` runs `npm ci --no-audit --no-fund` from `frontend/package*.json` and copies `frontend/src` into the container before `npm run build` (note: `frontend/public` is **not** copied by the current Dockerfile).
  - Importing `@fontsource/vazirmatn/{400,500,600,700}.css` inside `frontend/src/main.tsx` lets Vite resolve, hash, and emit the local `.woff2` files directly into `dist/assets/`, served by the existing non-root Nginx container with **zero** changes to `deploy/frontend.Dockerfile` and **zero** external network/CDN requests at runtime.
  - Because `frontend/tailwind.config.ts` and `frontend/src/index.css` already declare `font-family: "Vazirmatn", "Tahoma", system-ui, ...`, bundling `@fontsource/vazirmatn` immediately fixes font consistency across both the redesigned Login Page and the existing `v0.1.0` workspace offline.
- **Dark Token Isolation**:
  - All dark-theme tokens live under `--vault-*` custom properties and are consumed solely inside `LoginPage` and `BrandLogoSlot`.
  - No global `body` background overwrite is made; instead, `App.tsx` switches the root container background class cleanly between `bg-[var(--vault-bg-canvas)] text-[var(--vault-text-primary)]` when unauthenticated (`!me`) and `bg-slate-50 text-slate-900` when authenticated (`me !== null`), preventing any dark-on-light or light-on-dark flash on authenticated pages.

### 3. Authentication & Session Lifecycle (`FR-005` & `FR-008`)

1. **Initial Mount (`!initialMe`)**:
   - `App` initializes `token` via `readStoredToken()` (checks `sessionStorage` first, falls back to `localStorage`).
   - If a stored token exists, `App` immediately enters `loadingMe = true` inside the full-viewport dark `LoginPage` (so the light `v0.1.0` header never flashes!) and calls `client.getMe()`.
   - If `getMe()` succeeds, `me` is populated and `App` transitions to the `v0.1.0` authenticated workspace.
   - If `getMe()` rejects with `401`, `clearStoredToken()` wipes both `sessionStorage` and `localStorage`, in-memory `token` is reset to `""`, `authError` is set to the canonical Persian `401` message, and `LoginPage` stays visible ready for fresh token input.
2. **Form Submission (`LoginPage` → `App`)**:
   - User enters/pastes token into the masked input («توکن نشست سازمانی (OIDC / JWT)») and optionally checks «مرا به خاطر بسپار».
   - `LoginPage` trims whitespace; if empty, sets local inline validation error («لطفاً توکن نشست سازمانی را وارد کنید.») and returns without calling `onSubmit`.
   - If non-empty and not currently loading, `LoginPage` invokes `onSubmit(cleanedToken, rememberMe)`.
   - `App` verifies the token via `ArchiveApiClient` (`GET /api/v1/me` with `Authorization: Bearer <cleanedToken>` and `X-Access-Path: UI_API`):
     - On **success**: calls `writeStoredToken(cleanedToken, rememberMe)` (so invalid tokens are never persisted!), sets `token` and `me`, clears `authError`, and renders the authenticated workspace.
     - On **failure**: if `status === 401`, calls `clearStoredToken()` (wiping any prior stored token from both tiers); keeps user on `LoginPage` with `authError = err.persianMessage` (or fallback `"خطا در برقراری نشست احراز هویت."`).
3. **Explicit Sign-Out**:
   - `handleSignOut()` invokes `clearStoredToken()` (removing key from both `sessionStorage` and `localStorage`), clears `token`, `me`, and `authError`, resets `activeView = "vault"`, and returns immediately to the dark `LoginPage`.

*(Bonus security improvement over `v0.1.0`: persisting the token via `writeStoredToken` only AFTER `getMe()` verifies it ensures rejected/malformed tokens are never written to browser storage, while still clearing any stale pre-existing token on `401`!)*

---

## Project Structure

### Documentation (this feature)

```text
specs/002-vault-ui-redesign/
├── spec.md                    # Clarified Slice 1 specification (complete)
├── checklists/
│   └── requirements.md        # Specification quality checklist (16/16 passed)
├── plan.md                    # This file (Plan phase output)
├── research.md                # Phase 0 technical research & decision log
├── data-model.md              # Phase 1 UI state model & auth transitions
├── quickstart.md              # Phase 1 verification & validation guide
└── tasks.md                   # Phase 2 output (created and analyzed — implementing Slice 1)
```

### Source Code (repository root)

```text
backend/                       # UNCHANGED in Slice 1 (zero modifications)
deploy/                        # UNCHANGED in Slice 1 (zero modifications)
specs/001-core-archival-vault/ # UNCHANGED in Slice 1 (zero modifications)

frontend/
├── package.json               # MODIFIED: add @fontsource/vazirmatn
├── package-lock.json          # MODIFIED: deterministic lockfile update
├── tailwind.config.ts         # MODIFIED: additive vault dark token mappings
└── src/
    ├── main.tsx               # MODIFIED: import local Vazirmatn weights (400/500/600/700)
    ├── index.css              # MODIFIED: scoped --vault-* CSS tokens & glow/3D utilities
    ├── App.tsx                # MODIFIED: FR-008 dual storage + FR-009 shell isolation + LoginPage mount
    ├── auth/
    │   └── tokenStorage.ts    # NEW: sessionStorage/localStorage persistence + dual clear + safe fallback
    ├── components/
    │   ├── BrandLogoSlot.tsx  # NEW: independent swappable 3D top-edge logo slot (node 13:21)
    │   └── LoginIcons.tsx     # NEW: offline inline SVG icons (Eye, EyeOff, LoginRTL, Error, Spinner)
    ├── pages/
    │   └── LoginPage.tsx      # NEW: Slice 1 dark RTL Login Page (nodes 13:27, 13:57, 13:87)
    └── __tests__/
        ├── login_page.test.tsx    # NEW: comprehensive Slice 1 Login Page & tokenStorage tests
        ├── persian_jalali.test.ts # UNCHANGED: existing regression tests (must stay green)
        └── vault_panel.test.tsx   # UNCHANGED: existing regression tests (must stay green)
```

**Structure Decision**: Frontend-only incremental extension within the existing `frontend/src/` Vite + React + TypeScript layout, introducing a clean `frontend/src/auth/` boundary for client storage logic and isolating all Slice 1 UI in `LoginPage.tsx`, `BrandLogoSlot.tsx`, and `LoginIcons.tsx` so future slices (`002` Slice 2+) can reuse the exact same `--vault-*` token layer without disturbing `v0.1.0` authenticated views.

---

## Testing & Verification Strategy

1. **New Automated Tests (`frontend/src/__tests__/login_page.test.tsx`)**:
   - **Visual/Semantic & RTL Structure**: Verifies `dir="rtl"`, `lang="fa"`, exact heading «ورود به سامانه بایگانی اسناد سازمانی», single masked input (`type="password"`) labeled «توکن نشست سازمانی (OIDC / JWT)», right-aligned unchecked «مرا به خاطر بسپار» checkbox, «ورود به سامانه» submit button, absence of `v0.1.0` light `<header>` when unauthenticated, and zero forbidden device-login or password-recovery links.
   - **Secret Visibility Toggle**: Clicking the left-side visibility toggle switches `type="password"` → `type="text"` → `type="password"` and updates accessible Persian `aria-label` and `aria-pressed`.
   - **Empty & Whitespace Validation**: Submitting empty or `"   \t  "` input shows inline Persian `role="alert"` validation message and does NOT invoke `getMe()`.
   - **Loading State & Duplicate Submit Guard**: With a deferred `getMe()` promise, submitting displays «در حال بررسی هویت نشست...», disables input/checkbox/submit button, and ignores extra clicks until settled.
   - **Authentication Error (`401`) & Network Failure**: Rejected `401` displays canonical Persian error alert inside card, clears stale tokens from **both** `sessionStorage` and `localStorage`, and remains on Login Page without leaking the entered token in the alert text.
   - **Remember-Me Dual-Tier Storage (`FR-008`)**:
     - Unchecked submit → token saved to `sessionStorage` only (`localStorage` empty).
     - Checked submit → token saved to `localStorage` only (`sessionStorage` cleared).
     - Startup reload restores session from either `sessionStorage` or `localStorage`.
     - Explicit sign-out removes token from **both** `sessionStorage` and `localStorage` and returns user to dark Login Page (hiding `v0.1.0` header again).
   - **Restricted Browser Storage Fallback**: Mocking storage methods to throw `SecurityError` confirms login still succeeds in-memory without throwing unhandled exceptions.
   - **Swappable `BrandLogoSlot`**: Verifies default placeholder emblem renders cleanly AND passing `logoSrc` or `customEmblem` swaps the emblem without altering surrounding slot structure.
2. **Existing Regression Suite & Build Gates**:
   - `npm run test -- --run` inside `frontend/` — all 11 existing tests (`persian_jalali.test.ts` + `vault_panel.test.tsx`) plus all new `login_page.test.tsx` tests pass 100%.
   - `npm run typecheck` (`tsc --noEmit`) — zero TypeScript errors under strict compiler settings.
   - `npm run build` (`tsc --noEmit && vite build`) — clean production bundle emitting local `vazirmatn-*.woff2` assets into `frontend/dist/assets/` with zero external font URLs.

---

## Complexity Tracking

No Constitution violations or complexity exceptions exist for Slice 1.
