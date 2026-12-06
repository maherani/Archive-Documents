# Phase 1 Data & UI State Model: Slice 1 — Login Page

**Feature**: `002-vault-ui-redesign` (Slice 1: Login Page) | **Date**: 2026-12-05

> **Backend Invariance Note**: Slice 1 introduces **zero** backend entities, database tables, or API payload changes. All server-side identity structures (`MeResponse`, `UserResponse`, `MeGroupSummary`) remain unchanged from `v0.1.0` (`frontend/src/api/client.ts`). This document specifies only the client-side UI state, storage contract, and component interfaces for the Login Page.

## 1. Client-Side Entities & Interfaces

### `TokenPersistenceMode`
- **Values**: `"session" | "local" | "none"`
- **Semantics**:
  - `"session"`: Token resides in `window.sessionStorage` (`archive_vault_bearer_token`); cleared when browser session/tab closes (`rememberMe = false`).
  - `"local"`: Token resides in `window.localStorage` (`archive_vault_bearer_token`); persists across browser restarts (`rememberMe = true`).
  - `"none"`: No stored token found (or storage unavailable / cleared).

### `StoredTokenSnapshot`
| Field | Type | Constraints / Notes |
| --- | --- | --- |
| `token` | `string` | Trimmed Bearer JWT string (`""` if absent). Never logged or echoed in error alerts. |
| `persistence` | `TokenPersistenceMode` | Derived from which storage tier held the token (`sessionStorage` takes precedence over `localStorage`). |

### `LoginFormState` (Local UI State inside `LoginPage`)
| Field | Type | Default | Validation / Behavior |
| --- | --- | --- | --- |
| `tokenInput` | `string` | `""` | Trimmed on submit; empty/whitespace-only triggers inline Persian validation error without network call. |
| `showToken` | `boolean` | `false` | `false` renders `type="password"` (masked); `true` renders `type="text"`. Toggled via left-side eye icon button. |
| `rememberMe` | `boolean` | `false` | Right-aligned checkbox «مرا به خاطر بسپار»; unchecked by default (`FR-008`). |
| `validationError` | `string \| null` | `null` | Set to `"لطفاً توکن نشست سازمانی را وارد کنید."` on empty/whitespace submit; cleared automatically when user edits `tokenInput`. |

### `BrandLogoSlotProps` (`frontend/src/components/BrandLogoSlot.tsx`)
| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `size` | `"desktop" \| "mobile"` | `"desktop"` | Renders `72×72` (`desktop`) or `64×64` (`mobile`) 3D square tile. |
| `logoSrc` | `string \| undefined` | `undefined` | Optional path/URL to final brand logo image replacing the default vector emblem. |
| `logoAlt` | `string` | `"نشان سامانه بایگانی اسناد سازمانی"` | Accessible Persian alt text when `logoSrc` is provided. |
| `customEmblem` | `React.ReactNode \| undefined` | `undefined` | Optional custom SVG/React node replacing the default placeholder emblem. |
| `className` | `string \| undefined` | `undefined` | Optional positioning classes (e.g., centered top-edge card straddle). |

### `LoginPageProps` (`frontend/src/pages/LoginPage.tsx`)
| Prop | Type | Purpose |
| --- | --- | --- |
| `onSubmit` | `(token: string, rememberMe: boolean) => Promise<void> \| void` | Invoked only with non-empty trimmed token when not loading. |
| `loading` | `boolean` | Disables input, visibility toggle, checkbox, and submit button; shows loading spinner & «در حال بررسی هویت نشست...». |
| `authError` | `string \| null` | Server/network Persian error message from `App` (displayed inside dark error alert when no client validation error overrides it). |
| `onClearAuthError` | `() => void` | Optional callback invoked when user edits input so stale server errors clear cleanly. |

## 2. State Transitions (Unauthenticated ↔ Authenticated Shell)

```text
[App Mount]
   │
   ├── initialMe provided (test/pre-resolved) ──────────────► [Authenticated Workspace (v0.1.0 Header + Panels)]
   │
   ├── readStoredToken() returns token ──► [LoginPage (loading=true, no v0.1.0 Header)]
   │                                            │
   │                                            ├── GET /api/v1/me 200 OK ──► [Authenticated Workspace]
   │                                            └── 401 / Error ──► clearStoredToken() (both tiers)
   │                                                                ──► [LoginPage (loading=false, authError)]
   │
   └── no stored token ──► [LoginPage (idle, rememberMe=false, masked input, no v0.1.0 Header)]
                                │
                                ├── Empty/whitespace submit ──► [LoginPage (validationError, 0 network calls)]
                                │
                                └── Non-empty submit ──► [LoginPage (loading=true, controls disabled)]
                                                             │
                                                             ├── GET /api/v1/me 200 OK
                                                             │      ──► writeStoredToken(token, rememberMe)
                                                             │      ──► [Authenticated Workspace (v0.1.0 Header + Panels)]
                                                             │
                                                             └── 401 / Network Error
                                                                    ──► (if 401) clearStoredToken() (both tiers)
                                                                    ──► [LoginPage (loading=false, authError)]

[Authenticated Workspace] ──► User clicks «خروج» (Sign Out)
                                  ──► clearStoredToken() (both tiers)
                                  ──► reset token/me/activeView
                                  ──► [LoginPage (idle, no v0.1.0 Header)]
```
