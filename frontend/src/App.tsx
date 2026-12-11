import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  ApiClientError,
  ArchiveApiClient,
  type FolderResponse,
  type MeResponse,
} from "./api/client";
import { clearStoredToken, readStoredToken, writeStoredToken } from "./auth/tokenStorage";
import { AppShell, type ActiveView } from "./components/AppShell";
import { LegacyAdminShellWrapper } from "./components/LegacyAdminShellWrapper";
import { GroupAdminPage } from "./pages/GroupAdminPage";
import { LoginPage } from "./pages/LoginPage";
import { SuperAdminPage } from "./pages/SuperAdminPage";
import { VaultPanelPage } from "./pages/VaultPanelPage";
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

const DEFAULT_AUTH_ERROR_MESSAGE = "خطا در برقراری نشست احراز هویت.";
const DEFAULT_UNAUTHORIZED_MESSAGE =
  "احراز هویت نامعتبر یا منقضی است. لطفاً توکن نشست معتبر ارائه دهید.";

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
  const [breadcrumbs, setBreadcrumbs] = useState<FolderResponse[]>([]);
  const [sidebarFolders, setSidebarFolders] = useState<FolderResponse[]>([]);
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

  const handleSignOut = useCallback(() => {
    clearStoredToken();
    tokenRef.current = "";
    setToken("");
    setMe(null);
    setAuthError(null);
    resetWorkspaceShellState();
  }, [resetWorkspaceShellState]);

  const handleUnauthorized = useCallback(
    (persianMessage?: string) => {
      clearStoredToken();
      tokenRef.current = "";
      setToken("");
      setMe(null);
      setAuthError(persianMessage || DEFAULT_UNAUTHORIZED_MESSAGE);
      resetWorkspaceShellState();
    },
    [resetWorkspaceShellState],
  );

  const handleNavigateBreadcrumb = useCallback((index: number | null) => {
    setActiveView("vault");
    if (index === null) {
      setBreadcrumbs([]);
      return;
    }
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  }, []);

  const handleSelectSidebarFolder = useCallback((folder: FolderResponse | null) => {
    setActiveView("vault");
    setBreadcrumbs(folder ? [folder] : []);
  }, []);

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

  // FR-009: Isolate the authenticated application chrome completely while unauthenticated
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
  const activeFolderId =
    breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1].id : null;

  return (
    <AppShell
      me={me}
      activeView={activeView}
      onSelectView={setActiveView}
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
  );
};

export default App;
