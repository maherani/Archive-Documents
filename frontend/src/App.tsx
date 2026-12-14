import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  ApiClientError,
  ArchiveApiClient,
  type ChangePasswordResponse,
  type FolderResponse,
  type FolderTreeNodeResponse,
  type MeResponse,
} from "./api/client";
import { clearStoredToken, readStoredToken, writeStoredToken } from "./auth/tokenStorage";
import { AppShell, type ActiveView } from "./components/AppShell";
import { LegacyAdminShellWrapper } from "./components/LegacyAdminShellWrapper";
import {
  MandatoryPasswordChangeScreen,
  SelfChangePasswordModal,
} from "./components/PasswordLifecycleModals";
import { GroupAdminPage } from "./pages/GroupAdminPage";
import { LoginPage } from "./pages/LoginPage";
import { SuperAdminPage } from "./pages/SuperAdminPage";
import { VaultPanelPage } from "./pages/VaultPanelPage";
import {
  formatAuthErrorMessage,
  SESSION_EXPIRED_MESSAGE,
} from "./utils/authPassword";
import { buildFolderBreadcrumbTrail, normalizeFolderTreeNodes } from "./utils/folderTree";
import { validateAndParseUnifiedSearch } from "./utils/unifiedSearch";

interface QuickSearchSignal {
  query: string;
  seq: number;
}

interface AppProps {
  /** Optional injected client for automated Vitest/RTL testing. */
  apiClient?: ArchiveApiClient;
  /** Optional pre-resolved identity for testing or SSR integration. */
  initialMe?: MeResponse | null;
}

export const App: React.FC<AppProps> = ({ apiClient, initialMe = null }) => {
  // Capture any previously stored token once on mount when no pre-resolved identity is supplied.
  const initialStoredSnapshot = useMemo(
    () => (initialMe ? { token: "", persistence: "none" as const } : readStoredToken()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const initialStoredToken = initialStoredSnapshot.token;

  const [token, setToken] = useState<string>(initialStoredToken);
  const tokenRef = useRef<string>(initialStoredToken);
  const rememberMeRef = useRef<boolean>(initialStoredSnapshot.persistence === "local");
  const [me, setMe] = useState<MeResponse | null>(initialMe);
  const [mustChangePassword, setMustChangePassword] = useState<boolean>(false);
  const [showSelfChangePasswordModal, setShowSelfChangePasswordModal] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  // Enter loading immediately when a stored token must be verified on mount so LoginPage
  // locks its form and submit button before any duplicate user interaction can occur.
  const [loadingMe, setLoadingMe] = useState<boolean>(
    () => !initialMe && initialStoredToken.length > 0,
  );
  const [activeView, setActiveView] = useState<ActiveView>("vault");
  const [breadcrumbs, setBreadcrumbs] = useState<FolderResponse[]>([]);
  const [sidebarFolders, setSidebarFolders] = useState<
    Array<FolderResponse | FolderTreeNodeResponse>
  >([]);
  const [vaultTotalCount, setVaultTotalCount] = useState<number | null>(null);
  const [quickSearchQuery, setQuickSearchQuery] = useState<string>("");
  const [quickSearchError, setQuickSearchError] = useState<string | null>(null);
  const [quickSearchSignal, setQuickSearchSignal] =
    useState<QuickSearchSignal | null>(null);
  const quickSearchSeqRef = useRef<number>(0);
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

  // Verify an existing stored token once on initial mount.
  // For opaque local `avs_*` sessions, call GET /api/v1/auth/status when available to hydrate
  // `must_change_password`; otherwise fall back cleanly to GET /api/v1/me for OIDC/legacy mocks.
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

    const useAuthStatus =
      initialStoredToken.startsWith("avs_") && typeof verifyClient.getAuthStatus === "function";

    const hydratePromise = useAuthStatus
      ? verifyClient.getAuthStatus().then((status) => ({
          me: status.me,
          mustChange: Boolean(status.must_change_password),
        }))
      : verifyClient.getMe().then((identity) => ({
          me: identity,
          mustChange: false,
        }));

    void hydratePromise
      .then(({ me: identity, mustChange }) => {
        if (cancelled) return;
        tokenRef.current = initialStoredToken;
        setToken(initialStoredToken);
        setMe(identity);
        setMustChangePassword(mustChange);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 401) {
          clearStoredToken();
          tokenRef.current = "";
          setToken("");
        }
        setMe(null);
        setMustChangePassword(false);
        setAuthError(formatAuthErrorMessage(err, "session"));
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
    async (username: string, password: string, rememberMe: boolean) => {
      if (verifyingRef.current || loadingMe) {
        return;
      }

      verifyingRef.current = true;
      setLoadingMe(true);
      setAuthError(null);
      setSignOutError(null);

      try {
        const result = await client.login({
          username,
          password,
          remember_me: rememberMe,
        });
        rememberMeRef.current = rememberMe;
        writeStoredToken(result.access_token, rememberMe);
        tokenRef.current = result.access_token;
        setToken(result.access_token);
        setMe(result.me);
        setMustChangePassword(Boolean(result.must_change_password));
        setAuthError(null);
      } catch (err: unknown) {
        if (err instanceof ApiClientError && err.status === 401) {
          clearStoredToken();
          tokenRef.current = "";
          setToken("");
        }
        setMe(null);
        setMustChangePassword(false);
        setAuthError(formatAuthErrorMessage(err, "login"));
      } finally {
        verifyingRef.current = false;
        setLoadingMe(false);
      }
    },
    [client, loadingMe],
  );

  const handleClearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const resetWorkspaceShellState = useCallback(() => {
    setActiveView("vault");
    setBreadcrumbs([]);
    setSidebarFolders([]);
    setVaultTotalCount(null);
    setQuickSearchQuery("");
    setQuickSearchError(null);
    setQuickSearchSignal(null);
    quickSearchSeqRef.current = 0;
  }, []);

  const clearLocalSessionState = useCallback(
    (nextAuthError: string | null) => {
      clearStoredToken();
      tokenRef.current = "";
      setToken("");
      setMe(null);
      setMustChangePassword(false);
      setShowSelfChangePasswordModal(false);
      setSignOutError(null);
      setAuthError(nextAuthError);
      resetWorkspaceShellState();
    },
    [resetWorkspaceShellState],
  );

  const handleSignOut = useCallback(() => {
    const activeToken = tokenRef.current;
    if (typeof client.logout !== "function" || !activeToken) {
      clearLocalSessionState(null);
      return;
    }

    setSignOutError(null);
    void client
      .logout()
      .then(() => {
        clearLocalSessionState(null);
      })
      .catch((err: unknown) => {
        if (
          err instanceof ApiClientError &&
          err.status === 503 &&
          err.code === "AUDIT_UNAVAILABLE"
        ) {
          setSignOutError(formatAuthErrorMessage(err, "logout"));
          return;
        }
        // On 401 (already expired/revoked) or transient network failure, clear local storage cleanly.
        clearLocalSessionState(null);
      });
  }, [clearLocalSessionState, client]);

  const handlePasswordChanged = useCallback((response: ChangePasswordResponse) => {
    writeStoredToken(response.access_token, rememberMeRef.current);
    tokenRef.current = response.access_token;
    setToken(response.access_token);
    setMustChangePassword(false);
    setShowSelfChangePasswordModal(false);
    setSignOutError(null);
  }, []);

  const handleUnauthorized = useCallback(
    (persianMessage?: string) => {
      clearLocalSessionState(persianMessage || SESSION_EXPIRED_MESSAGE);
    },
    [clearLocalSessionState],
  );

  const handleNavigateBreadcrumb = useCallback((index: number | null) => {
    setActiveView("vault");
    if (index === null) {
      setBreadcrumbs([]);
      return;
    }
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  }, []);

  const handleSelectSidebarFolder = useCallback(
    (folder: FolderResponse | null) => {
      setActiveView("vault");
      if (!folder) {
        setBreadcrumbs([]);
        return;
      }
      const normalized = normalizeFolderTreeNodes(sidebarFolders);
      const trail = buildFolderBreadcrumbTrail(normalized, folder.id);
      setBreadcrumbs(trail.length > 0 ? trail : [folder]);
    },
    [sidebarFolders],
  );

  const handleQuickSearchQueryChange = useCallback((value: string) => {
    setQuickSearchQuery(value);
    setQuickSearchError(null);
  }, []);

  const handleQuickSearchSubmit = useCallback((rawQuery: string) => {
    const validation = validateAndParseUnifiedSearch(rawQuery);
    if (!validation.ok) {
      setQuickSearchError(validation.error);
      return;
    }
    setQuickSearchError(null);
    setActiveView("vault");
    const nextSeq = ++quickSearchSeqRef.current;
    setQuickSearchSignal({
      query: validation.effectiveQuery,
      seq: nextSeq,
    });
  }, []);

  const handleQuickSearchClear = useCallback(() => {
    setQuickSearchQuery("");
    setQuickSearchError(null);
    if (activeView !== "vault") {
      setQuickSearchSignal(null);
      return;
    }
    if (quickSearchSignal && quickSearchSignal.query !== "") {
      const nextSeq = ++quickSearchSeqRef.current;
      setQuickSearchSignal({
        query: "",
        seq: nextSeq,
      });
    }
  }, [activeView, quickSearchSignal]);

  const handleQuickSearchReset = useCallback(() => {
    setQuickSearchQuery("");
    setQuickSearchError(null);
    setQuickSearchSignal(null);
  }, []);

  // Isolate the authenticated application chrome completely while unauthenticated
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

  // Enforce mandatory password rotation screen completely hiding AppShell & operational views
  if (mustChangePassword) {
    return (
      <MandatoryPasswordChangeScreen
        client={client}
        me={me}
        onPasswordChanged={handlePasswordChanged}
        onSignOut={handleSignOut}
        onUnauthorized={handleUnauthorized}
        signOutError={signOutError}
      />
    );
  }

  const isGroupAdmin = me.administered_group_ids.length > 0;
  const isSuperAdmin = me.user.is_super_admin;
  const activeFolderId =
    breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1].id : null;

  return (
    <>
      <AppShell
        me={me}
        activeView={activeView}
        onSelectView={setActiveView}
        onOpenChangePassword={() => {
          setSignOutError(null);
          setShowSelfChangePasswordModal(true);
        }}
        onSignOut={handleSignOut}
        breadcrumbs={breadcrumbs}
        onNavigateBreadcrumb={handleNavigateBreadcrumb}
        sidebarFolders={sidebarFolders}
        activeFolderId={activeFolderId}
        onSelectSidebarFolder={handleSelectSidebarFolder}
        vaultTotalCount={vaultTotalCount}
        quickSearchQuery={quickSearchQuery}
        quickSearchError={quickSearchError}
        onQuickSearchQueryChange={handleQuickSearchQueryChange}
        onQuickSearchSubmit={handleQuickSearchSubmit}
        onQuickSearchClear={handleQuickSearchClear}
      >
        {signOutError && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-2 rounded-[10px] border border-[var(--vault-error-border)] bg-[var(--vault-error-bg)] px-3.5 py-2.5 text-[12px] font-medium text-[var(--vault-error-text)]"
          >
            <span className="min-w-0 break-words">{signOutError}</span>
            <button
              type="button"
              onClick={() => setSignOutError(null)}
              className="shrink-0 rounded-[6px] border border-[var(--vault-error-border)] px-2 py-0.5 text-[11px] hover:opacity-80"
            >
              بستن
            </button>
          </div>
        )}

        {activeView === "super_admin" && isSuperAdmin ? (
          <LegacyAdminShellWrapper
            title="پنل مدیر ارشد"
            subtitle="مدیریت کاربران، گروه‌ها، درخواست‌های پوشه و ممیزی سامانه"
            roleScopeLabel="حاکمیت ارشد"
          >
            <SuperAdminPage client={client} onUnauthorized={handleUnauthorized} />
          </LegacyAdminShellWrapper>
        ) : activeView === "group_admin" && isGroupAdmin ? (
          <LegacyAdminShellWrapper
            title="پنل مدیر گروه"
            subtitle="پایش اعضا، اسناد مجاز و گزارش فعالیت‌های گروه"
            roleScopeLabel="مدیریت گروه"
          >
            <GroupAdminPage client={client} me={me} onUnauthorized={handleUnauthorized} />
          </LegacyAdminShellWrapper>
        ) : (
          <VaultPanelPage
            client={client}
            me={me}
            breadcrumbs={breadcrumbs}
            onBreadcrumbsChange={setBreadcrumbs}
            onSidebarFoldersChange={setSidebarFolders}
            onVaultTotalCountChange={setVaultTotalCount}
            quickSearchSignal={quickSearchSignal}
            onQuickSearchReset={handleQuickSearchReset}
            onUnauthorized={handleUnauthorized}
          />
        )}
      </AppShell>

      {showSelfChangePasswordModal && (
        <SelfChangePasswordModal
          client={client}
          username={me.user.username}
          onClose={() => setShowSelfChangePasswordModal(false)}
          onSuccess={handlePasswordChanged}
          onUnauthorized={handleUnauthorized}
        />
      )}
    </>
  );
};

export default App;
