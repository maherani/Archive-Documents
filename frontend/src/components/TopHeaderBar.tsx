import React, { useEffect, useRef } from "react";

import type { FolderResponse, MeResponse } from "../api/client";
import { useIsMobileViewport } from "../hooks/useMediaQuery";
import { UNIFIED_SEARCH_PLACEHOLDER } from "../utils/unifiedSearch";
import { BrandLogoSlot } from "./BrandLogoSlot";
import type { ActiveView } from "./SidebarNav";
import {
  ChevronLeftIcon,
  CloseIcon,
  KeyIcon,
  LogoutIcon,
  MenuIcon,
  SearchIcon,
} from "./WorkspaceIcons";

export interface TopHeaderBarProps {
  me: MeResponse;
  activeView: ActiveView;
  breadcrumbs: readonly FolderResponse[];
  onNavigateBreadcrumb: (index: number | null) => void;
  quickSearchQuery: string;
  quickSearchError: string | null;
  onQuickSearchQueryChange: (value: string) => void;
  onQuickSearchSubmit: (rawQuery: string) => void;
  onQuickSearchClear: () => void;
  onOpenMobileDrawer: () => void;
  mobileDrawerOpen: boolean;
  onOpenChangePassword?: () => void;
  onSignOut: () => void;
}

/**
 * Minimal 60px top header bar (`#0E1116`, `1px` `#232A36` bottom border).
 *
 * Organized right-to-left:
 * - Right: Mobile drawer menu button (<1024px) + clickable Persian breadcrumb.
 * - Center: Unified dark RTL search bar supporting `+` AND queries and `Ctrl+K` / `Cmd+K` focus shortcut.
 * - Left: Display name, primary group, semantic Persian role badge (non-orange), and Sign-Out.
 */
export const TopHeaderBar: React.FC<TopHeaderBarProps> = ({
  me,
  activeView,
  breadcrumbs,
  onNavigateBreadcrumb,
  quickSearchQuery,
  quickSearchError,
  onQuickSearchQueryChange,
  onQuickSearchSubmit,
  onQuickSearchClear,
  onOpenMobileDrawer,
  mobileDrawerOpen,
  onOpenChangePassword,
  onSignOut,
}) => {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const isMobileViewport = useIsMobileViewport();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") {
        return;
      }
      // Do not hijack Ctrl+K/Cmd+K while a modal dialog is open.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        return;
      }
      event.preventDefault();
      if (searchInputRef.current) {
        searchInputRef.current.focus();
        if (searchInputRef.current.value.length > 0) {
          searchInputRef.current.select();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const isSuperAdmin = me.user.is_super_admin;
  const isGroupAdmin = me.administered_group_ids.length > 0;
  const roleLabel = isSuperAdmin
    ? "مدیر ارشد"
    : isGroupAdmin
      ? "مدیر گروه"
      : "کاربر مجاز";
  const primaryGroupName = me.groups[0]?.name ?? null;

  const roleBadgeClass =
    isSuperAdmin || isGroupAdmin
      ? "border-[#38BDF8]/25 bg-[var(--vault-semantic-info-tint)] text-[var(--vault-semantic-info)]"
      : "border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)]";

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onQuickSearchSubmit(quickSearchQuery);
  };

  const handleClear = () => {
    onQuickSearchClear();
    searchInputRef.current?.focus();
  };

  const renderSearchForm = (compact: boolean) => (
    <form
      onSubmit={handleSubmit}
      role="search"
      aria-label="جست‌وجوی یکپارچه مخزن"
      className={
        compact
          ? "flex w-full min-w-0 items-center"
          : "hidden max-w-[480px] min-w-0 flex-1 items-center md:flex"
      }
    >
      <div
        className={`flex h-[38px] w-full min-w-0 items-center gap-2 rounded-[10px] border bg-[var(--vault-surface-elevated)] pl-[8px] pr-[12px] transition ${
          quickSearchError
            ? "border-[#EF4444]/60 focus-within:border-[#EF4444] focus-within:ring-2 focus-within:ring-[#EF4444]/25"
            : "border-[var(--vault-border-divider)] focus-within:border-[#F26513]/70 focus-within:ring-2 focus-within:ring-[#F26513]/25"
        }`}
      >
        <SearchIcon className="h-4 w-4 shrink-0 text-[var(--vault-workspace-text-muted)]" />

        <input
          ref={searchInputRef}
          type="search"
          aria-label="جست‌وجوی سریع اسناد"
          aria-invalid={quickSearchError ? true : undefined}
          aria-describedby={
            quickSearchError ? "topbar-unified-search-error" : undefined
          }
          placeholder={UNIFIED_SEARCH_PLACEHOLDER}
          value={quickSearchQuery}
          onChange={(e) => onQuickSearchQueryChange(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[12px] font-normal text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />

        {quickSearchQuery.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="پاک کردن جست‌وجو"
            title="پاک کردن جست‌وجو"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--vault-workspace-text-muted)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-secondary)] vault-focus-ring"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        )}

        {!compact && (
          <kbd
            dir="ltr"
            aria-hidden="true"
            className="tabular-cell shrink-0 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-[7px] py-[2px] text-[10px] font-medium text-[var(--vault-workspace-text-muted)]"
          >
            Ctrl+K
          </kbd>
        )}
      </div>
    </form>
  );

  return (
    <>
      <header className="flex h-[60px] shrink-0 items-center justify-between gap-2 border-b border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-[14px] sm:gap-3 lg:px-[24px]">
        {/* Right: Mobile drawer trigger + Breadcrumb */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="باز کردن منوی ناوبری"
            aria-expanded={mobileDrawerOpen}
            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring lg:hidden"
          >
            <MenuIcon className="h-[18px] w-[18px]" />
          </button>

          <BrandLogoSlot size="topbar" className="lg:hidden" />

          <nav
            aria-label="مسیر جاری"
            data-testid="topbar-breadcrumb"
            className="flex min-w-0 items-center gap-1 overflow-hidden text-[12px] sm:gap-1.5 sm:text-[13px]"
          >
            {activeView === "vault" ? (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateBreadcrumb(null)}
                  className={`truncate rounded-[6px] px-1.5 py-1 transition vault-focus-ring ${
                    breadcrumbs.length === 0
                      ? "font-semibold text-[var(--vault-workspace-text-primary)]"
                      : "font-normal text-[var(--vault-workspace-text-secondary)] hover:text-[var(--vault-workspace-text-primary)]"
                  }`}
                >
                  ریشه پوشه‌های مجاز
                </button>
                {breadcrumbs.map((crumb, index) => {
                  const isLast = index === breadcrumbs.length - 1;
                  return (
                    <React.Fragment key={crumb.id}>
                      <ChevronLeftIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-workspace-text-muted)]" />
                      <button
                        type="button"
                        onClick={() => onNavigateBreadcrumb(index)}
                        title={crumb.name}
                        className={`max-w-[120px] truncate rounded-[6px] px-1.5 py-1 transition vault-focus-ring sm:max-w-[160px] ${
                          isLast
                            ? "font-semibold text-[var(--vault-workspace-text-primary)]"
                            : "font-normal text-[var(--vault-workspace-text-secondary)] hover:text-[var(--vault-workspace-text-primary)]"
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </React.Fragment>
                  );
                })}
              </>
            ) : (
              <span className="truncate font-semibold text-[var(--vault-workspace-text-primary)]">
                {activeView === "super_admin" ? "پنل مدیر ارشد" : "پنل مدیر گروه"}
              </span>
            )}
          </nav>
        </div>

        {/* Center: Desktop/Tablet Ctrl+K Unified Search Bar (single DOM instance) */}
        {!isMobileViewport && renderSearchForm(false)}

        {/* Left: User Identity, Role Badge & Sign-Out */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          <div className="hidden text-left sm:block">
            <div className="max-w-[160px] truncate text-[12px] font-semibold leading-4 text-[var(--vault-workspace-text-primary)]">
              {me.user.display_name}
            </div>
            {primaryGroupName && (
              <div className="max-w-[160px] truncate text-[10px] leading-4 text-[var(--vault-workspace-text-muted)]">
                {primaryGroupName}
              </div>
            )}
          </div>

          <span
            data-testid="topbar-role-badge"
            className={`inline-flex shrink-0 items-center rounded-full border px-[8px] py-[4px] text-[10px] font-semibold sm:px-[10px] sm:text-[11px] ${roleBadgeClass}`}
          >
            {roleLabel}
          </span>

          {onOpenChangePassword && (
            <button
              type="button"
              aria-label="تغییر رمز عبور"
              title="تغییر رمز عبور"
              onClick={onOpenChangePassword}
              className="inline-flex h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 text-[12px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring sm:h-auto sm:px-[10px] sm:py-[6px]"
            >
              <KeyIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden md:inline">تغییر رمز عبور</span>
            </button>
          )}

          <button
            type="button"
            aria-label="خروج"
            title="خروج از سامانه"
            onClick={onSignOut}
            className="inline-flex h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 text-[12px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring sm:h-auto sm:px-[10px] sm:py-[6px]"
          >
            <LogoutIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">خروج</span>
          </button>
        </div>
      </header>

      {/* Mobile (<768px) compact unified search strip (single DOM input per viewport) */}
      {isMobileViewport && (
        <div
          data-testid="mobile-quick-search-bar"
          className="border-b border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-[14px] py-2"
        >
          {renderSearchForm(true)}
        </div>
      )}

      {/* Client-side unified search validation alert rendered below header/mobile strip without overflowing 320px */}
      {quickSearchError && (
        <div
          id="topbar-unified-search-error"
          role="alert"
          data-testid="topbar-unified-search-error"
          className="w-full min-w-0 break-words border-b border-[#EF4444]/30 bg-[var(--vault-semantic-danger-tint)] px-[14px] py-2 text-[12px] font-medium text-[var(--vault-error-text)] lg:px-[24px]"
        >
          {quickSearchError}
        </div>
      )}
    </>
  );
};
