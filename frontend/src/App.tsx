import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ApiClientError, ArchiveApiClient, type MeResponse } from "./api/client";
import { clearStoredToken, readStoredToken, writeStoredToken } from "./auth/tokenStorage";
import { GroupAdminPage } from "./pages/GroupAdminPage";
import { LoginPage } from "./pages/LoginPage";
import { SuperAdminPage } from "./pages/SuperAdminPage";
import { VaultPanelPage } from "./pages/VaultPanelPage";

type ActiveView = "vault" | "group_admin" | "super_admin";

interface AppProps {
  /** Optional injected client for automated Vitest/RTL testing. */
  apiClient?: ArchiveApiClient;
  /** Optional pre-resolved identity for testing or SSR integration. */
  initialMe?: MeResponse | null;
}

const DEFAULT_AUTH_ERROR_MESSAGE = "خطا در برقراری نشست احراز هویت.";

export const App: React.FC<AppProps> = ({ apiClient, initialMe = null }) => {
  // Capture any previously stored token once on mount when no pre-resolved identity is supplied.
  const initialStoredToken = useMemo(
    () => (initialMe ? "" : readStoredToken().token),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [token, setToken] = useState<string>(initialStoredToken);
  const tokenRef = useRef<string>(initialStoredToken);
  const [me, setMe] = useState<MeResponse | null>(initialMe);
  const [authError, setAuthError] = useState<string | null>(null);
  // Enter loading immediately when a stored token must be verified on mount so LoginPage
  // locks its form and submit button before any duplicate user interaction can occur (FR-011).
  const [loadingMe, setLoadingMe] = useState<boolean>(
    () => !initialMe && initialStoredToken.length > 0,
  );
  const [activeView, setActiveView] = useState<ActiveView>("vault");
  const verifyingRef = useRef<boolean>(false);

  tokenRef.current = token;

  const client = useMemo(
    () =>
      apiClient ??
      new ArchiveApiClient({
        baseUrl: "/api/v1",
        getToken: () => tokenRef.current || null,
      }),
    [apiClient],
  );

  // Verify an existing stored token once on initial mount (FR-008, FR-011).
  useEffect(() => {
    if (initialMe || !initialStoredToken) {
      return;
    }

    let cancelled = false;
    verifyingRef.current = true;
    setLoadingMe(true);
    setAuthError(null);

    const verifyClient =
      apiClient ??
      new ArchiveApiClient({
        baseUrl: "/api/v1",
        getToken: () => initialStoredToken,
      });

    void verifyClient
      .getMe()
      .then((identity) => {
        if (cancelled) return;
        tokenRef.current = initialStoredToken;
        setToken(initialStoredToken);
        setMe(identity);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 401) {
          clearStoredToken();
          tokenRef.current = "";
          setToken("");
        }
        setMe(null);
        setAuthError(
          err instanceof ApiClientError ? err.persianMessage : DEFAULT_AUTH_ERROR_MESSAGE,
        );
      })
      .finally(() => {
        if (cancelled) return;
        verifyingRef.current = false;
        setLoadingMe(false);
      });

    return () => {
      cancelled = true;
      verifyingRef.current = false;
    };
  }, [apiClient, initialMe, initialStoredToken]);

  const handleLoginSubmit = useCallback(
    async (cleanedToken: string, rememberMe: boolean) => {
      if (verifyingRef.current || loadingMe) {
        return;
      }

      verifyingRef.current = true;
      setLoadingMe(true);
      setAuthError(null);

      // Verify submitted Bearer token via GET /api/v1/me BEFORE persisting so invalid
      // or rejected tokens are never written to sessionStorage/localStorage.
      const verifyClient =
        apiClient ??
        new ArchiveApiClient({
          baseUrl: "/api/v1",
          getToken: () => cleanedToken,
        });

      try {
        const identity = await verifyClient.getMe();
        writeStoredToken(cleanedToken, rememberMe);
        tokenRef.current = cleanedToken;
        setToken(cleanedToken);
        setMe(identity);
        setAuthError(null);
      } catch (err: unknown) {
        if (err instanceof ApiClientError && err.status === 401) {
          clearStoredToken();
          tokenRef.current = "";
          setToken("");
        }
        setMe(null);
        setAuthError(
          err instanceof ApiClientError ? err.persianMessage : DEFAULT_AUTH_ERROR_MESSAGE,
        );
      } finally {
        verifyingRef.current = false;
        setLoadingMe(false);
      }
    },
    [apiClient, loadingMe],
  );

  const handleClearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const handleSignOut = () => {
    clearStoredToken();
    tokenRef.current = "";
    setToken("");
    setMe(null);
    setAuthError(null);
    setActiveView("vault");
  };

  // FR-009: Isolate the v0.1.0 light-mode application header completely while unauthenticated
  // (including while verifying an initial saved session prior to establishing identity).
  if (!me) {
    return (
      <div
        dir="rtl"
        lang="fa"
        className="min-h-screen bg-[var(--vault-bg-canvas)] text-[var(--vault-text-primary)]"
      >
        <LoginPage
          onSubmit={handleLoginSubmit}
          loading={loadingMe}
          authError={authError}
          onClearAuthError={handleClearAuthError}
        />
      </div>
    );
  }

  const isGroupAdmin = me.administered_group_ids.length > 0;
  const isSuperAdmin = me.user.is_super_admin;

  return (
    <div dir="rtl" lang="fa" className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
              آ
            </span>
            <div>
              <div className="text-base font-bold text-slate-900">سامانه آرشیو اسناد</div>
              <div className="text-xs text-slate-500">جعبه آرشیو مستقل • تاریخ شمسی و برچسب‌گذاری قطعی</div>
            </div>
          </div>

          <nav aria-label="ناوبری اصلی" className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveView("vault")}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
                activeView === "vault"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              مخزن اسناد
            </button>
            {isGroupAdmin && (
              <button
                type="button"
                onClick={() => setActiveView("group_admin")}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
                  activeView === "group_admin"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                پنل مدیر گروه
              </button>
            )}
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setActiveView("super_admin")}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
                  activeView === "super_admin"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                پنل مدیر ارشد
              </button>
            )}
          </nav>

          <div className="flex items-center gap-3 text-xs">
            <div className="text-left">
              <div className="font-semibold text-slate-900">{me.user.display_name}</div>
              <div className="text-slate-500">
                {isSuperAdmin ? "مدیر ارشد" : isGroupAdmin ? "مدیر گروه" : "کاربر مجاز"}
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
            >
              خروج
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {activeView === "super_admin" && isSuperAdmin ? (
          <SuperAdminPage client={client} />
        ) : activeView === "group_admin" && isGroupAdmin ? (
          <GroupAdminPage client={client} me={me} />
        ) : (
          <VaultPanelPage client={client} me={me} />
        )}
      </main>
    </div>
  );
};

export default App;
