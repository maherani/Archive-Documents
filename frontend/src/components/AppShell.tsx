import React, { useCallback, useState } from "react";

import type { FolderResponse, MeResponse } from "../api/client";
import { MobileNavDrawer } from "./MobileNavDrawer";
import { SidebarNav, type ActiveView } from "./SidebarNav";
import { TopHeaderBar, type QuickSearchField } from "./TopHeaderBar";

export type { ActiveView } from "./SidebarNav";
export type { QuickSearchField } from "./TopHeaderBar";

export const SIDEBAR_COLLAPSED_STORAGE_KEY = "archive_vault_sidebar_collapsed";

function readSidebarCollapsedPreference(): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return false;
    }
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "true";
  } catch {
    // Graceful fallback when browser storage is blocked (e.g., SecurityError).
    return false;
  }
}

function writeSidebarCollapsedPreference(collapsed: boolean): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(
        SIDEBAR_COLLAPSED_STORAGE_KEY,
        collapsed ? "true" : "false",
      );
    }
  } catch {
    // Ignore storage persistence failures cleanly.
  }
}

export interface AppShellProps {
  me: MeResponse;
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  onSignOut: () => void;
  breadcrumbs: readonly FolderResponse[];
  onNavigateBreadcrumb: (index: number | null) => void;
  sidebarFolders: readonly FolderResponse[];
  activeFolderId: string | null;
  onSelectSidebarFolder: (folder: FolderResponse | null) => void;
  vaultTotalCount: number | null;
  quickSearchQuery: string;
  quickSearchField: QuickSearchField;
  onQuickSearchQueryChange: (value: string) => void;
  onQuickSearchFieldChange: (field: QuickSearchField) => void;
  onQuickSearchSubmit: (query: string, field: QuickSearchField) => void;
  children: React.ReactNode;
}

/**
 * Authenticated dark Application Shell (`#090B0F` workspace canvas, `dir="rtl"`, `lang="fa"`).
 * Composes collapsible desktop `SidebarNav` (256px <-> 72px), `60px` `TopHeaderBar`,
 * and overflow-contained `<main>` workspace region.
 */
export const AppShell: React.FC<AppShellProps> = ({
  me,
  activeView,
  onSelectView,
  onSignOut,
  breadcrumbs,
  onNavigateBreadcrumb,
  sidebarFolders,
  activeFolderId,
  onSelectSidebarFolder,
  vaultTotalCount,
  quickSearchQuery,
  quickSearchField,
  onQuickSearchQueryChange,
  onQuickSearchFieldChange,
  onQuickSearchSubmit,
  children,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() =>
    readSidebarCollapsedPreference(),
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);

  const handleToggleCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      writeSidebarCollapsedPreference(next);
      return next;
    });
  }, []);

  const handleSelectView = useCallback(
    (view: ActiveView) => {
      setMobileDrawerOpen(false);
      onSelectView(view);
    },
    [onSelectView],
  );

  const handleSelectFolder = useCallback(
    (folder: FolderResponse | null) => {
      setMobileDrawerOpen(false);
      onSelectSidebarFolder(folder);
    },
    [onSelectSidebarFolder],
  );

  return (
    <div
      dir="rtl"
      lang="fa"
      className="flex min-h-screen w-full overflow-x-hidden bg-[var(--vault-workspace-canvas)] text-[var(--vault-workspace-text-primary)]"
    >
      <SidebarNav
        me={me}
        activeView={activeView}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
        onSelectView={handleSelectView}
        sidebarFolders={sidebarFolders}
        activeFolderId={activeFolderId}
        onSelectSidebarFolder={handleSelectFolder}
        vaultTotalCount={vaultTotalCount}
      />

      {mobileDrawerOpen && (
        <MobileNavDrawer
          me={me}
          activeView={activeView}
          onSelectView={handleSelectView}
          sidebarFolders={sidebarFolders}
          activeFolderId={activeFolderId}
          onSelectSidebarFolder={handleSelectFolder}
          vaultTotalCount={vaultTotalCount}
          onClose={() => setMobileDrawerOpen(false)}
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <TopHeaderBar
          me={me}
          activeView={activeView}
          breadcrumbs={breadcrumbs}
          onNavigateBreadcrumb={onNavigateBreadcrumb}
          quickSearchQuery={quickSearchQuery}
          quickSearchField={quickSearchField}
          onQuickSearchQueryChange={onQuickSearchQueryChange}
          onQuickSearchFieldChange={onQuickSearchFieldChange}
          onQuickSearchSubmit={onQuickSearchSubmit}
          onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
          mobileDrawerOpen={mobileDrawerOpen}
          onSignOut={onSignOut}
        />

        <main className="min-w-0 flex-1 overflow-x-hidden px-3 py-4 sm:px-4 sm:py-5 lg:px-6 lg:py-6">
          {children}
        </main>
      </div>
    </div>
  );
};
