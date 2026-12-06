/**
 * Client-side Bearer session token storage boundary for Slice 1 (FR-008, FR-014).
 *
 * Design rationale:
 * - Preserves the canonical `v0.1.0` storage key (`archive_vault_bearer_token`).
 * - Enforces single-tier authority: unchecked "remember me" writes exclusively to
 *   `sessionStorage` (clearing `localStorage`), whereas checked "remember me" writes
 *   exclusively to `localStorage` (clearing `sessionStorage`).
 * - Degrades gracefully to an in-memory RAM fallback whenever strict browser privacy
 *   modes throw `SecurityError` on storage access, without persisting invalid or empty tokens.
 * - Clears `sessionStorage`, `localStorage`, and the RAM fallback in independent
 *   `try/catch` blocks on explicit sign-out or `401` rejection so a failure in one
 *   storage tier never prevents clearing the others.
 */

export const ARCHIVE_TOKEN_STORAGE_KEY = "archive_vault_bearer_token";

export type TokenPersistenceMode = "session" | "local" | "none";

export interface StoredTokenSnapshot {
  token: string;
  persistence: TokenPersistenceMode;
}

/**
 * In-memory RAM fallback populated only when browser storage APIs are unavailable
 * or throw (e.g., `SecurityError` in strict privacy environments).
 */
let memoryFallbackToken = "";

function readStorageKey(getter: () => Storage): string | null {
  try {
    const raw = getter().getItem(ARCHIVE_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const cleaned = raw.trim();
    return cleaned.length > 0 ? cleaned : null;
  } catch {
    return null;
  }
}

function removeStorageKey(getter: () => Storage): void {
  try {
    getter().removeItem(ARCHIVE_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore restricted browser storage environments.
  }
}

/**
 * Reads the currently stored Bearer token, giving precedence to tab-scoped
 * `sessionStorage` over persistent `localStorage`, with RAM fallback when
 * browser storage cannot be used.
 */
export function readStoredToken(): StoredTokenSnapshot {
  if (typeof window !== "undefined") {
    const sessionToken = readStorageKey(() => window.sessionStorage);
    if (sessionToken) {
      return { token: sessionToken, persistence: "session" };
    }

    const localToken = readStorageKey(() => window.localStorage);
    if (localToken) {
      return { token: localToken, persistence: "local" };
    }
  }

  const fallback = memoryFallbackToken.trim();
  if (fallback) {
    return { token: fallback, persistence: "none" };
  }

  return { token: "", persistence: "none" };
}

/**
 * Persists a validated, non-empty Bearer token into the requested storage tier
 * (`localStorage` when `rememberMe === true`, `sessionStorage` otherwise) and
 * clears the opposite tier so only one authoritative copy exists.
 */
export function writeStoredToken(token: string, rememberMe: boolean): void {
  const cleaned = token.trim();
  if (!cleaned) {
    clearStoredToken();
    return;
  }

  if (typeof window === "undefined") {
    memoryFallbackToken = cleaned;
    return;
  }

  if (rememberMe) {
    try {
      window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, cleaned);
      memoryFallbackToken = "";
    } catch {
      memoryFallbackToken = cleaned;
    }
    removeStorageKey(() => window.sessionStorage);
  } else {
    try {
      window.sessionStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, cleaned);
      memoryFallbackToken = "";
    } catch {
      memoryFallbackToken = cleaned;
    }
    removeStorageKey(() => window.localStorage);
  }
}

/**
 * Removes stored Bearer tokens from both `sessionStorage` and `localStorage` as
 * well as the in-memory RAM fallback.
 */
export function clearStoredToken(): void {
  memoryFallbackToken = "";
  if (typeof window === "undefined") {
    return;
  }
  removeStorageKey(() => window.sessionStorage);
  removeStorageKey(() => window.localStorage);
}
