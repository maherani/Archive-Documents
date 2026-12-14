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
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  FolderIcon,
  FolderOpenIcon,
  GroupAdminIcon,
  SidebarCollapseIcon,
  SidebarExpandIcon,
  SuperAdminIcon,
  VaultIcon,
} from "./WorkspaceIcons";

export type ActiveView = "vault" | "group_admin" | "super_admin";

export interface SidebarNavProps {
  me: MeResponse;
  activeView: ActiveView;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectView: (view: ActiveView) => void;
  sidebarFolders: readonly FolderLike[];
  activeFolderId: string | null;
  onSelectSidebarFolder: (folder: FolderResponse | null) => void;
  vaultTotalCount: number | null;
}

/**
 * Collapsible right-side navigation sidebar (256px expanded <-> 72px icon rail).
 *
 * Accessibility & RBAC contracts:
 * - Navigation buttons expose exact Persian accessible names (`مخزن اسناد`,
 *   `پنل مدیر گروه`, `پنل مدیر ارشد`) with `aria-hidden="true"` on numeric count pills
 *   and collapsed tooltips so screen readers and automated queries remain deterministic.
 * - The RBAC divider and admin navigation items render strictly according to server-verified
 *   `MeResponse` flags (`administered_group_ids.length > 0` / `user.is_super_admin`).
 */
export const SidebarNav: React.FC<SidebarNavProps> = ({
  me,
  activeView,
  collapsed,
  onToggleCollapse,
  onSelectView,
  sidebarFolders,
  activeFolderId,
  onSelectSidebarFolder,
  vaultTotalCount,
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

  // Automatically reveal collapsed ancestors when navigating directly to a deep active folder.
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

  const toggleLabel = collapsed ? "باز کردن نوار کناری" : "جمع کردن نوار کناری";

  const renderCollapsedTooltip = (label: string, extraCount?: string) => (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute right-[calc(100%+10px)] top-1/2 z-40 -translate-y-1/2 whitespace-nowrap rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-[10px] py-[6px] text-[11px] font-semibold text-[var(--vault-workspace-text-primary)] opacity-0 shadow-[0_6px_14px_rgba(0,0,0,0.45)] transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 tabular-cell"
    >
      {label}
      {extraCount ? ` (${extraCount})` : ""}
    </span>
  );

  const navItemClass = (isActive: boolean) =>
    collapsed
      ? `group relative flex h-[40px] w-[48px] items-center justify-center rounded-[9px] transition-colors vault-focus-ring ${
          isActive
            ? "bg-[var(--vault-accent-orange-tint-10)] text-[var(--vault-workspace-text-primary)]"
            : "text-[var(--vault-workspace-text-secondary)] hover:bg-[var(--vault-surface-elevated)] hover:text-[var(--vault-workspace-text-primary)]"
        }`
      : `group relative flex h-[40px] w-full items-center justify-between gap-2 rounded-[9px] px-3 transition-colors vault-focus-ring ${
          isActive
            ? "bg-[var(--vault-accent-orange-tint-10)] font-semibold text-[var(--vault-workspace-text-primary)]"
            : "font-medium text-[var(--vault-workspace-text-secondary)] hover:bg-[var(--vault-surface-elevated)] hover:text-[var(--vault-workspace-text-primary)]"
        }`;

  return (
    <aside
      data-testid="sidebar-nav"
      data-collapsed={collapsed ? "true" : "false"}
      aria-label="نوار کناری ناوبری"
      className={`hidden shrink-0 flex-col border-l border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] transition-[width] duration-200 ease-out lg:flex ${
        collapsed
          ? "w-[72px] items-center gap-[12px] py-[12px]"
          : "w-[256px] gap-[16px] px-[12px] pb-[16px] pt-[14px]"
      }`}
    >
      {/* Top Brand Header + Collapse/Expand Toggle */}
      <div
        className={
          collapsed
            ? "flex flex-col items-center gap-2.5"
            : "flex items-center justify-between gap-2 px-1"
        }
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandLogoSlot size="sidebar" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-[13px] font-bold leading-5 text-[var(--vault-workspace-text-primary)]">
                سامانه آرشیو اسناد
              </div>
              <div className="truncate text-[10px] text-[var(--vault-workspace-text-muted)]">
                مخزن مستقل و امن سازمانی
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={toggleLabel}
          aria-expanded={!collapsed}
          title={toggleLabel}
          className={`flex shrink-0 items-center justify-center rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring ${
            collapsed ? "h-[32px] w-[32px]" : "h-[30px] w-[30px]"
          }`}
        >
          {collapsed ? (
            <SidebarExpandIcon className="h-4 w-4" />
          ) : (
            <SidebarCollapseIcon className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Primary Navigation */}
      <nav
        aria-label="ناوبری اصلی"
        className={`flex flex-1 flex-col overflow-y-auto ${
          collapsed ? "w-full items-center gap-2" : "gap-4"
        }`}
      >
        <div className={collapsed ? "flex flex-col items-center gap-1.5" : "space-y-1.5"}>
          {!collapsed && (
            <div className="px-2 text-[10px] font-semibold tracking-wide text-[var(--vault-workspace-text-muted)]">
              فضای کاری
            </div>
          )}

          <button
            type="button"
            aria-label="مخزن اسناد"
            aria-current={activeView === "vault" ? "page" : undefined}
            title="مخزن اسناد"
            onClick={() => onSelectView("vault")}
            className={navItemClass(activeView === "vault")}
          >
            {activeView === "vault" && (
              <span
                aria-hidden="true"
                data-testid="sidebar-active-indicator"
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
              {!collapsed && <span className="truncate text-[13px]">مخزن اسناد</span>}
            </span>
            {!collapsed && vaultTotalCount !== null && (
              <span
                aria-hidden="true"
                className="tabular-cell shrink-0 rounded-full bg-[var(--vault-accent-orange-tint-12)] px-2 py-0.5 text-[10px] font-semibold text-[#F26513]"
              >
                {toPersianDigits(vaultTotalCount)}
              </span>
            )}
            {collapsed &&
              renderCollapsedTooltip(
                "مخزن اسناد",
                vaultTotalCount !== null ? toPersianDigits(vaultTotalCount) : undefined,
              )}
          </button>
        </div>

        {/* Authorized Folder Tree (Expanded Desktop Mode) */}
        {!collapsed && (
          <div className="space-y-1.5">
            <div className="px-2 text-[10px] font-semibold tracking-wide text-[var(--vault-workspace-text-muted)]">
              پوشه‌های مجاز
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => onSelectSidebarFolder(null)}
                className={`flex h-[34px] w-full items-center justify-between gap-2 rounded-[8px] px-2 text-right text-[12px] transition vault-focus-ring ${
                  activeView === "vault" && activeFolderId === null
                    ? "bg-[var(--vault-surface-active-pill)] font-semibold text-[var(--vault-workspace-text-primary)]"
                    : "font-medium text-[var(--vault-workspace-text-secondary)] hover:bg-[var(--vault-surface-elevated)] hover:text-[var(--vault-workspace-text-primary)]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <FolderOpenIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-workspace-text-muted)]" />
                  <span className="truncate">ریشه پوشه‌های مجاز</span>
                </span>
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
        )}

        {/* Conditional RBAC Administration Section (strictly hidden for Regular Users) */}
        {hasAdminAccess && (
          <div className={collapsed ? "flex flex-col items-center gap-1.5" : "space-y-1.5"}>
            <div
              data-testid="sidebar-rbac-divider"
              role="separator"
              className={
                collapsed
                  ? "my-1 h-px w-[40px] bg-[var(--vault-border-divider)]"
                  : "my-1 h-px w-full bg-[var(--vault-border-divider)]"
              }
            />

            {!collapsed && (
              <div className="px-2 pt-1 text-[10px] font-semibold tracking-wide text-[var(--vault-workspace-text-muted)]">
                مدیریت و حاکمیت
              </div>
            )}

            {isGroupAdmin && (
              <button
                type="button"
                aria-label="پنل مدیر گروه"
                aria-current={activeView === "group_admin" ? "page" : undefined}
                title="پنل مدیر گروه"
                onClick={() => onSelectView("group_admin")}
                className={navItemClass(activeView === "group_admin")}
              >
                {activeView === "group_admin" && (
                  <span
                    aria-hidden="true"
                    data-testid="sidebar-active-indicator"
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
                  {!collapsed && <span className="truncate text-[13px]">پنل مدیر گروه</span>}
                </span>
                {collapsed && renderCollapsedTooltip("پنل مدیر گروه")}
              </button>
            )}

            {isSuperAdmin && (
              <button
                type="button"
                aria-label="پنل مدیر ارشد"
                aria-current={activeView === "super_admin" ? "page" : undefined}
                title="پنل مدیر ارشد"
                onClick={() => onSelectView("super_admin")}
                className={navItemClass(activeView === "super_admin")}
              >
                {activeView === "super_admin" && (
                  <span
                    aria-hidden="true"
                    data-testid="sidebar-active-indicator"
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
                  {!collapsed && <span className="truncate text-[13px]">پنل مدیر ارشد</span>}
                </span>
                {collapsed && renderCollapsedTooltip("پنل مدیر ارشد")}
              </button>
            )}
          </div>
        )}
      </nav>
    </aside>
  );
};
