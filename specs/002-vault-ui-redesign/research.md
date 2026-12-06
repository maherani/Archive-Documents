# Phase 0 Research: Archival Vault UI Redesign — Slice 1: Login Page

**Feature**: `002-vault-ui-redesign` (Slice 1: Login Page) | **Date**: 2026-12-05

## Decision 1: Offline Persian Font Bundling (`Vazirmatn`)

- **Decision**: Add `@fontsource/vazirmatn` (open-source OFL-licensed self-hosted font package) to `frontend/package.json` and import weights `400.css`, `500.css`, `600.css`, and `700.css` directly in `frontend/src/main.tsx`.
- **Rationale**:
  - `frontend/tailwind.config.ts` and `frontend/src/index.css` already specify `"Vazirmatn"` as the primary UI typeface, and 100% of text layers in the locked Slice 1 designs use `Vazirmatn` (`Regular`, `Medium`, `SemiBold`, `Bold`).
  - `deploy/frontend.Dockerfile` executes `npm ci` and copies `frontend/src` (not `frontend/public`) before running `npm run build`. Importing `@fontsource/vazirmatn` CSS inside `src/main.tsx` lets Vite automatically bundle `.woff2` files into `dist/assets/` with zero changes to `deploy/frontend.Dockerfile` and zero runtime calls to external font CDNs—fully compatible with offline/air-gapped enterprise environments.
- **Alternatives Considered**:
  - *External font CDN `<link>` in `index.html`*: Rejected — breaks in offline/intranet enterprise deployments and introduces external runtime dependency.
  - *Manual `.woff2` files in `frontend/public/fonts/`*: Rejected — `deploy/frontend.Dockerfile` does not copy `frontend/public`, which would require modifying `deploy/frontend.Dockerfile` and manual font file maintenance.
  - *System fallback only (`Tahoma`)*: Rejected — fails visual parity with the locked `Vazirmatn` typography scale and weights (`Medium`/`SemiBold`).

## Decision 2: Scoped Dark Design Tokens Coexisting with `v0.1.0` Light Panels

- **Decision**: Define `Vault Dark Tokens` as `--vault-*` CSS custom properties in `frontend/src/index.css` (with optional additive Tailwind color/radius mappings in `frontend/tailwind.config.ts`) and apply them exclusively to `LoginPage`, `BrandLogoSlot`, and the unauthenticated root wrapper in `App.tsx`.
- **Rationale**:
  - Slice 1 redesigns **only** the Login Page; authenticated panels (`VaultPanelPage`, `GroupAdminPage`, `SuperAdminPage`) remain in their `v0.1.0` light theme (`bg-slate-50`, `bg-white`, `bg-indigo-600`) until future approved slices.
  - Namespaced `--vault-*` variables match the locked `Vault Dark Tokens` 1:1 while guaranteeing zero visual side effects on `v0.1.0` light panels and providing a reusable foundation for Slices 2+.
- **Alternatives Considered**:
  - *Replacing global `body` background with `#07090C`*: Rejected — causes dark background bleed/flash on authenticated `v0.1.0` light pages.
  - *Hardcoded arbitrary Tailwind hex classes everywhere without CSS variables*: Rejected — undermines token reuse across subsequent redesign slices and deviates from `Vault Dark Tokens` traceability.

## Decision 3: Dual-Tier Token Persistence (`FR-008`) & `401` Race-Condition Prevention

- **Decision**: Encapsulate all client-side Bearer token persistence in a dedicated `frontend/src/auth/tokenStorage.ts` module using canonical key `archive_vault_bearer_token`, verify submitted tokens via `GET /api/v1/me` **before** persisting to storage, and clear both `sessionStorage` and `localStorage` on explicit sign-out or any `401` response.
- **Rationale**:
  - In `v0.1.0` (`App.tsx`), `handleTokenSubmit` wrote the token to `sessionStorage` before verification and relied on a `useEffect` tied to `token` state. With dual-tier storage (`sessionStorage` for unchecked «مرا به خاطر بسپار» vs. `localStorage` for checked), verifying first via an explicit async login handler prevents invalid tokens from ever being persisted and avoids a secondary `useEffect` run wiping `authError` when stale tokens are cleared after `401`.
  - Wrapping each `sessionStorage`/`localStorage` access in independent `try/catch` blocks guarantees graceful degradation to in-memory sessions in strict browser privacy environments (`SecurityError`).
- **Alternatives Considered**:
  - *Persisting token immediately on submit before `getMe()` resolves*: Rejected — risks leaving invalid tokens in `localStorage` if the user refreshes mid-request.
  - *Storing token in cookies*: Rejected — requires backend cookie-auth changes, explicitly forbidden by Slice 1 backend invariance (`FR-001`).

## Decision 4: Self-Contained Inline SVG Icons & Swappable `BrandLogoSlot`

- **Decision**: Implement all Login Page icons (`EyeIcon`, `EyeOffIcon`, `LoginRtlIcon`, `AuthErrorIcon`, `LoadingSpinnerIcon`) as lightweight inline SVG React components in `frontend/src/components/LoginIcons.tsx`, and isolate the top-edge 3D square brand emblem in `frontend/src/components/BrandLogoSlot.tsx` with `logoSrc` and `customEmblem` override props.
- **Rationale**:
  - Avoids adding an unnecessary icon-library dependency for just 5 icons (Constitution Principle III: justify every dependency).
  - Guarantees 100% offline operation with zero temporary or external asset URLs.
  - Keeps the 3D orange tile styling, bevel shadows, and ambient glow decoupled from the inner emblem graphic so replacing the placeholder with the final organizational logo file is a single-point swap (`FR-003`).
- **Alternatives Considered**:
  - *Adding an external icon library package*: Rejected — unnecessary dependency overhead for 5 simple vectors in Slice 1.
  - *Referencing external image URLs*: Rejected — temporary/external URLs break offline enterprise operation.
