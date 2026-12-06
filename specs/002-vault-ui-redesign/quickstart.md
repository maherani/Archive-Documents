# Quickstart & Validation Guide: Slice 1 — Login Page (`002-vault-ui-redesign`)

**Feature**: `002-vault-ui-redesign` (Slice 1: Login Page) | **Date**: 2026-12-05

This guide defines the verification steps to execute once Slice 1 implementation is complete. No backend or database changes are required.

## Prerequisites

- Node.js 20+ and npm available in `frontend/`.
- Branch `002-vault-ui-redesign` checked out.
- (Optional for live manual smoke test) Running `v0.1.0` backend stack (`http://localhost:8000` or Docker Compose stack on `http://localhost:8080`) with a valid non-production Bearer token issued via `POST /api/v1/dev/token`.

## 1. Automated Verification Commands

Run all commands from the `frontend/` directory:

```bash
# 1. Strict TypeScript type-check (zero errors required)
npm run typecheck

# 2. Full Vitest suite (all 11 existing v0.1.0 tests + new Slice 1 Login Page tests)
npm run test -- --run

# 3. Production bundle build (verifies Vite bundling and offline Vazirmatn font assets)
npm run build
```

### Expected Outcomes
- `npm run typecheck`: Exits `0` with zero compiler errors or unused symbol warnings.
- `npm run test -- --run`:
  - `src/__tests__/persian_jalali.test.ts` — all existing tests pass unchanged.
  - `src/__tests__/vault_panel.test.tsx` — all existing tests pass unchanged.
  - `src/__tests__/login_page.test.tsx` — all new Slice 1 tests pass (RTL structure, masked input + left visibility toggle, empty/whitespace validation, loading state + duplicate-submit prevention, `401` error alert + dual-storage clear, Remember-Me `sessionStorage` vs `localStorage`, sign-out clearing, restricted storage fallback, and `BrandLogoSlot` swappability).
- `npm run build`: Exits `0` and emits local `vazirmatn-*.woff2` files under `frontend/dist/assets/` with zero external font CDN URLs in `frontend/dist/index.html` or CSS bundles.

## 2. Manual Visual & Offline Smoke Test Checklist

Start the local dev server (`npm run dev` in `frontend/`) or serve the built bundle:

1. **Desktop (`1440×900`) & Mobile (`390×844`) Visual Parity**:
   - Confirm full-viewport `#07090C` background with **no** `v0.1.0` light header visible prior to authentication.
   - Confirm centered `#0E1116` rounded card (`24px` radius), subtle rim border and shadow, straddling 3D orange top-edge logo slot with warm ambient orange glow, and centered heading «ورود به سامانه بایگانی اسناد سازمانی».
   - Confirm exact single `#1B212C` token field with right-aligned label «توکن نشست سازمانی (OIDC / JWT)» and left-side eye toggle icon.
   - Confirm right-aligned unchecked «مرا به خاطر بسپار» checkbox, glowing full-width orange «ورود به سامانه» button with RTL entry icon, and zero device-login or password-recovery links.
   - Confirm zero horizontal scrolling at `360px`–`390px` mobile width.
2. **Offline Font Verification**:
   - Open browser DevTools Network tab (offline/intranet mode): confirm zero failed external font requests and `Vazirmatn` loaded locally from `/assets/*.woff2`.
3. **Authentication & Remember-Me Lifecycle**:
   - Submit empty/spaces → inline Persian validation alert, zero network requests.
   - Submit invalid token → loading state appears, then dark Persian `401` error alert renders inside card and both `sessionStorage` and `localStorage` contain no token.
   - Submit valid `v0.1.0` token with «مرا به خاطر بسپار» **unchecked** → enters existing `v0.1.0` light workspace; token exists only in `sessionStorage`.
   - Sign out → both `sessionStorage` and `localStorage` cleared; dark Login Page returns without light header.
   - Submit valid `v0.1.0` token with «مرا به خاطر بسپار» **checked** → token persisted in `localStorage`; page reload restores authenticated workspace seamlessly; sign-out clears `localStorage` completely.
