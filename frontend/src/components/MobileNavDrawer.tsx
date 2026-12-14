import React, { useEffect, useMemo, useState } from "react";

import type { FolderResponse, MeResponse } from "../api/client";
import {
  buildFolderBreadcrumbTrail,
  computeClampedIndentPx,
  formatFolderHierarchyPath,
  getVisibleTreeNodes,
  normalizeFolderTreeNodes,
  type FolderLike,
} from "../utils/folderTree";
import { toPersianDigits } from "../utils/persian";
import { isWritablePermission } from "../utils/vaultPermissions";
import { BrandLogoSlot } from "./BrandLogoSlot";
import type { ActiveView } from "./SidebarNav";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  CloseIcon,
  FolderIcon,
  FolderOpenIcon,
  GroupAdminIcon,
  SuperAdminIcon,
  VaultIcon,
} from "./WorkspaceIcons";

export interface MobileNavDrawerProps {
  me: MeResponse;
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  sidebarFolders: readonly FolderLike[];
  activeFolderId: string | null;
  onSelectSidebarFolder: (folder: FolderResponse | null) => void;
  vaultTotalCount: number | null;
  onClose: () => void;
}

/**
 * Conditionally mounted off-canvas right-side mobile navigation drawer (<1024px, locked node 26:27).
 *
 * Mounted ONLY when `mobileDrawerOpen === true` inside `AppShell` so zero duplicate
 * navigation buttons exist in the DOM when closed (`plan.md` DOM accessibility contract).
 * Dismisses cleanly via backdrop click, close button, `Escape` key, or nav/folder selection.
 */
export const MobileNavDrawer: React.FC<MobileNavDrawerProps> = ({
  me,
  activeView,
  onSelectView,
  sidebarFolders,
  activeFolderId,
  onSelectSidebarFolder,
  vaultTotalCount,
  onClose,
}) => {
  const isGroupAdmin = me.administered_group_ids.length > 0;
  const isSuperAdmin = me.user.is_super_admin;
  const hasAdminAccess = isGroupAdmin || isSuperAdmin;

  const normalizedFolders = useMemo(
    () => normalizeFolderTreeNodes(sidebarFolders),
    [sidebarFolders],
  );
  const hasNestedFolders = useMemo(
    () => normalizedFolders.some((node) => node.child_count > 0 || node.depth > 0),
    [normalizedFolders],
  );
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!activeFolderId || normalizedFolders.length === 0) {
      return;
    }
    const trail = buildFolderBreadcrumbTrail(normalizedFolders, activeFolderId);
    if (trail.length <= 1) {
      return;
    }
    setCollapsedFolderIds((prev) => {
      if (prev.size === 0) {
        return prev;
      }
      let changed = false;
      const next = new Set(prev);
      for (let i = 0; i < trail.length - 1; i += 1) {
        if (next.delete(trail[i].id)) {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activeFolderId, normalizedFolders]);

  const visibleFolders = useMemo(
    () => getVisibleTreeNodes(normalizedFolders, collapsedFolderIds),
    [collapsedFolderIds, normalizedFolders],
  );

  const toggleFolderCollapse = (folderId: string) => {
    setCollapsedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const navItemClass = (isActive: boolean) =>
    `relative flex h-[40px] w-full items-center justify-between gap-2 rounded-[9px] px-3 transition-colors vault-focus-ring ${
      isActive
        ? "bg-[var(--vault-accent-orange-tint-10)] font-semibold text-[var(--vault-workspace-text-primary)]"
        : "font-medium text-[var(--vault-workspace-text-secondary)] hover:bg-[var(--vault-surface-elevated)] hover:text-[var(--vault-workspace-text-primary)]"
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-start lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="منوی ناوبری موبایل"
      data-testid="mobile-nav-drawer"
    >
      {/* Dimmed Backdrop */}
      <div
        data-testid="mobile-nav-backdrop"
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-[1px]"
      />

      {/* Right-Anchored Off-Canvas Drawer Panel (RTL start edge = right) */}
      <div className="relative z-10 flex h-full w-[272px] max-w-[85vw] flex-col gap-4 border-l border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3 pb-5 pt-4 shadow-2xl">
        {/* Header with Brand Logo & Close Button */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--vault-border-divider)] pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandLogoSlot size="sidebar" />
            <div className="min-w-0">
              <div className="truncate text-[13px] font-bold leading-5 text-[var(--vault-workspace-text-primary)]">
                سامانه آرشیو اسناد
              </div>
              <div className="truncate text-[10px] text-[var(--vault-workspace-text-muted)]">
                مخزن مستقل و امن سازمانی
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن منوی ناوبری"
            title="بستن منوی ناوبری"
            className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <nav
          aria-label="ناوبری موبایل"
          className="flex flex-1 flex-col gap-4 overflow-y-auto"
        >
          {/* Primary Navigation */}
          <div className="space-y-1.5">
            <div className="px-2 text-[10px] font-semibold tracking-wide text-[var(--vault-workspace-text-muted)]">
              فضای کاری
            </div>

            <button
              type="button"
              aria-label="مخزن اسناد"
              aria-current={activeView === "vault" ? "page" : undefined}
              onClick={() => onSelectView("vault")}
              className={navItemClass(activeView === "vault")}
            >
              {activeView === "vault" && (
                <span
                  aria-hidden="true"
                  className="absolute right-0 top-1/2 h-[24px] w-[3px] -translate-y-1/2 rounded-[2px] bg-[#F26513]"
                />
              )}
              <span className="flex min-w-0 items-center gap-2.5">
                <VaultIcon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    activeView === "vault"
                      ? "text-[#F26513]"
                      : "text-[var(--vault-workspace-text-secondary)]"
                  }`}
                />
                <span className="truncate text-[13px]">مخزن اسناد</span>
              </span>
              {vaultTotalCount !== null && (
                <span
                  aria-hidden="true"
                  className="tabular-cell shrink-0 rounded-full bg-[var(--vault-accent-orange-tint-12)] px-2 py-0.5 text-[10px] font-semibold text-[#F26513]"
                >
                  {toPersianDigits(vaultTotalCount)}
                </span>
              )}
            </button>
          </div>

          {/* Authorized Folder Tree */}
          <div className="space-y-1.5">
            <div className="px-2 text-[10px] font-semibold tracking-wide text-[var(--vault-workspace-text-muted)]">
              پوشه‌های مجاز
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => onSelectSidebarFolder(null)}
                className={`flex h-[34px] w-full items-center gap-2 rounded-[8px] px-2 text-right text-[12px] transition vault-focus-ring ${
                  activeView === "vault" && activeFolderId === null
                    ? "bg-[var(--vault-surface-active-pill)] font-semibold text-[var(--vault-workspace-text-primary)]"
                    : "font-medium text-[var(--vault-workspace-text-secondary)] hover:bg-[var(--vault-surface-elevated)] hover:text-[var(--vault-workspace-text-primary)]"
                }`}
              >
                <FolderOpenIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-workspace-text-muted)]" />
                <span className="truncate">ریشه پوشه‌های مجاز</span>
              </button>

              {visibleFolders.map((folder) => {
                const isSelected = activeView === "vault" && activeFolderId === folder.id;
                const writable = isWritablePermission(folder.effective_permission);
                const fullPath = formatFolderHierarchyPath(folder);

                if (!hasNestedFolders) {
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => onSelectSidebarFolder(folder)}
                      title={fullPath}
                      className={`flex h-[34px] w-full items-center justify-between gap-2 rounded-[8px] pl-2 pr-[18px] text-right text-[12px] transition vault-focus-ring ${
                        isSelected
                          ? "bg-[var(--vault-surface-active-pill)] font-semibold text-[var(--vault-workspace-text-primary)]"
                          : "text-[var(--vault-workspace-text-secondary)] hover:bg-[var(--vault-surface-elevated)] hover:text-[var(--vault-workspace-text-primary)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {isSelected ? (
                          <FolderOpenIcon className="h-3.5 w-3.5 shrink-0 text-[#F26513]" />
                        ) : (
                          <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-workspace-text-muted)]" />
                        )}
                        <span className="truncate">{folder.name}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-medium ${
                          writable
                            ? "bg-[var(--vault-semantic-success-tint)] text-[var(--vault-semantic-success)]"
                            : "bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-muted)]"
                        }`}
                      >
                        {writable ? "نوشتن" : "خواندن"}
                      </span>
                    </button>
                  );
                }

                const isCollapsed = collapsedFolderIds.has(folder.id);
                const indentPx = computeClampedIndentPx(folder.depth, true);

                return (
                  <div
                    key={folder.id}
                    className="flex min-w-0 items-center gap-0.5"
                    style={{ paddingRight: `${indentPx}px` }}
                  >
                    {folder.child_count > 0 ? (
                      <button
                        type="button"
                        aria-label={isCollapsed ? "باز کردن زیرپوشه‌ها" : "بستن زیرپوشه‌ها"}
                        aria-expanded={!isCollapsed}
                        onClick={() => toggleFolderCollapse(folder.id)}
                        className="flex h-6 w-5 shrink-0 items-center justify-center rounded-[6px] text-[var(--vault-workspace-text-muted)] transition hover:bg-[var(--vault-surface-elevated)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                      >
                        {isCollapsed ? (
                          <ChevronLeftIcon className="h-3 w-3" />
                        ) : (
                          <ChevronDownIcon className="h-3 w-3" />
                        )}
                      </button>
                    ) : (
                      <span aria-hidden="true" className="h-6 w-5 shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectSidebarFolder(folder)}
                      title={fullPath}
                      className={`flex h-[34px] min-w-0 flex-1 items-center justify-between gap-1.5 rounded-[8px] px-2 text-right text-[12px] transition vault-focus-ring ${
                        isSelected
                          ? "bg-[var(--vault-surface-active-pill)] font-semibold text-[var(--vault-workspace-text-primary)]"
                          : "text-[var(--vault-workspace-text-secondary)] hover:bg-[var(--vault-surface-elevated)] hover:text-[var(--vault-workspace-text-primary)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {isSelected ? (
                          <FolderOpenIcon className="h-3.5 w-3.5 shrink-0 text-[#F26513]" />
                        ) : (
                          <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-workspace-text-muted)]" />
                        )}
                        <span className="truncate">{folder.name}</span>
                      </span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-medium ${
                          writable
                            ? "bg-[var(--vault-semantic-success-tint)] text-[var(--vault-semantic-success)]"
                            : "bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-muted)]"
                        }`}
                      >
                        {writable ? "نوشتن" : "خواندن"}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Conditional RBAC Administration Section */}
          {hasAdminAccess && (
            <div className="space-y-1.5">
              <div
                role="separator"
                className="my-1 h-px w-full bg-[var(--vault-border-divider)]"
              />
              <div className="px-2 pt-1 text-[10px] font-semibold tracking-wide text-[var(--vault-workspace-text-muted)]">
                مدیریت و حاکمیت
              </div>

              {isGroupAdmin && (
                <button
                  type="button"
                  aria-label="پنل مدیر گروه"
                  aria-current={activeView === "group_admin" ? "page" : undefined}
                  onClick={() => onSelectView("group_admin")}
                  className={navItemClass(activeView === "group_admin")}
                >
                  {activeView === "group_admin" && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-1/2 h-[24px] w-[3px] -translate-y-1/2 rounded-[2px] bg-[#F26513]"
                    />
                  )}
                  <span className="flex min-w-0 items-center gap-2.5">
                    <GroupAdminIcon
                      className={`h-[18px] w-[18px] shrink-0 ${
                        activeView === "group_admin"
                          ? "text-[#F26513]"
                          : "text-[var(--vault-workspace-text-secondary)]"
                      }`}
                    />
                    <span className="truncate text-[13px]">پنل مدیر گروه</span>
                  </span>
                </button>
              )}

              {isSuperAdmin && (
                <button
                  type="button"
                  aria-label="پنل مدیر ارشد"
                  aria-current={activeView === "super_admin" ? "page" : undefined}
                  onClick={() => onSelectView("super_admin")}
                  className={navItemClass(activeView === "super_admin")}
                >
                  {activeView === "super_admin" && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-1/2 h-[24px] w-[3px] -translate-y-1/2 rounded-[2px] bg-[#F26513]"
                    />
                  )}
                  <span className="flex min-w-0 items-center gap-2.5">
                    <SuperAdminIcon
                      className={`h-[18px] w-[18px] shrink-0 ${
                        activeView === "super_admin"
                          ? "text-[#F26513]"
                          : "text-[var(--vault-workspace-text-secondary)]"
                      }`}
                    />
                    <span className="truncate text-[13px]">پنل مدیر ارشد</span>
                  </span>
                </button>
              )}
            </div>
          )}
        </nav>
      </div>
    </div>
  );
};
