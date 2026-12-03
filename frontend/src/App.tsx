import React, { useCallback, useEffect, useMemo, useState } from "react";

import { ApiClientError, ArchiveApiClient, type MeResponse } from "./api/client";
import { GroupAdminPage } from "./pages/GroupAdminPage";
import { SuperAdminPage } from "./pages/SuperAdminPage";
import { VaultPanelPage } from "./pages/VaultPanelPage";

type ActiveView = "vault" | "group_admin" | "super_admin";

interface AppProps {
  /** Optional injected client for automated Vitest/RTL testing. */
  apiClient?: ArchiveApiClient;
  /** Optional pre-resolved identity for testing or SSR integration. */
  initialMe?: MeResponse | null;
}

const SESSION_TOKEN_KEY = "archive_vault_bearer_token";

export const App: React.FC<AppProps> = ({ apiClient, initialMe = null }) => {
  const [token, setToken] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem(SESSION_TOKEN_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [tokenInput, setTokenInput] = useState("");
  const [me, setMe] = useState<MeResponse | null>(initialMe);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadingMe, setLoadingMe] = useState(false);
  const [activeView, setActiveView] = useState<ActiveView>("vault");

  const client = useMemo(
    () =>
      apiClient ??
      new ArchiveApiClient({
        baseUrl: "/api/v1",
        getToken: () => token || null,
      }),
    [apiClient, token],
  );

  const loadIdentity = useCallback(async () => {
    if (initialMe) return;
    if (!apiClient && !token.trim()) {
      setMe(null);
      return;
    }
    setLoadingMe(true);
    setAuthError(null);
    try {
      const identity = await client.getMe();
      setMe(identity);
    } catch (err) {
      setMe(null);
      setAuthError(
        err instanceof ApiClientError ? err.persianMessage : "خطا در برقراری نشست احراز هویت.",
      );
    } finally {
      setLoadingMe(false);
    }
  }, [apiClient, client, initialMe, token]);

  useEffect(() => {
    void loadIdentity();
  }, [loadIdentity]);

  const handleTokenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) return;
    try {
      window.sessionStorage.setItem(SESSION_TOKEN_KEY, cleaned);
    } catch {
      // ignore restricted storage environments
    }
    setToken(cleaned);
    setTokenInput("");
  };

  const handleSignOut = () => {
    try {
      window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } catch {
      // ignore
    }
    setToken("");
    setMe(null);
    setActiveView("vault");
  };

  const isGroupAdmin = (me?.administered_group_ids.length ?? 0) > 0;
  const isSuperAdmin = me?.user.is_super_admin ?? false;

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

          {me && (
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
          )}

          {me && (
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
          )}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {loadingMe ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            در حال بررسی هویت نشست OIDC...
          </div>
        ) : !me ? (
          <section
            aria-label="ورود با توکن OIDC"
            className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <h1 className="mb-2 text-lg font-bold text-slate-900">ورود به سامانه آرشیو اسناد</h1>
            <p className="mb-4 text-xs leading-6 text-slate-600">
              احراز هویت منحصراً از طریق توکن معتبر سامانه هویت مرکزی (OIDC/JWT) انجام می‌شود. هیچ
              رمز عبور یا کلیدی درون رابط کاربری ذخیره نمی‌گردد.
            </p>
            <form onSubmit={handleTokenSubmit} className="space-y-3">
              <div>
                <label htmlFor="oidc-token-input" className="mb-1 block text-xs font-medium text-slate-700">
                  توکن Bearer (JWT)
                </label>
                <textarea
                  id="oidc-token-input"
                  rows={3}
                  dir="ltr"
                  required
                  placeholder="eyJhbGciOiJSUzI1NiIs..."
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs"
                />
              </div>
              {authError && (
                <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  {authError}
                </div>
              )}
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                تأیید نشست و ورود
              </button>
            </form>
          </section>
        ) : activeView === "super_admin" && isSuperAdmin ? (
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
