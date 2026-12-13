import React, { useCallback, useEffect, useRef, useState } from "react";

import {
  type AdminSetPasswordResponse,
  type ArchiveApiClient,
  type GroupResponse,
  type PaginationMeta,
  type UserResponse,
} from "../../api/client";
import {
  createRequestSequenceGuard,
  deriveUserGroupSummary,
  formatSafeAdminError,
  isUnauthorizedError,
} from "../../utils/adminPanelHelpers";
import { toPersianDigits } from "../../utils/persian";
import { DarkModalShell } from "../DarkModalShell";
import { AdminSetPasswordModal } from "../PasswordLifecycleModals";
import { KeyIcon, PlusIcon, SearchIcon, UserPlusIcon } from "../WorkspaceIcons";
import {
  ADMIN_TBODY_ROW_CLASS,
  ADMIN_TD_CLASS,
  ADMIN_TH_CLASS,
  ADMIN_THEAD_ROW_CLASS,
  AdminEmptyState,
  AdminErrorAlert,
  AdminNoticeBanner,
  AdminPaginationBar,
  AdminSemanticBadge,
  AdminSkeletonRows,
  AdminTableShell,
} from "./AdminUiPrimitives";

export interface SuperAdminUsersTabProps {
  client: ArchiveApiClient;
  groups: readonly GroupResponse[];
  onRefreshParent: () => Promise<void>;
  onUnauthorized?: (persianMessage?: string) => void;
}

const DEFAULT_PAGINATION: PaginationMeta = {
  page: 1,
  page_size: 20,
  total_items: 0,
  total_pages: 0,
};

/**
 * Super Admin Tab 1 — «کاربران سامانه» (`T021`).
 *
 * - Server-backed search (`GET /api/v1/admin/users?search=...`) with monotonic stale-response guard.
 * - Sole orange `#F26513` CTA opening `DarkModalShell` for user creation (strictly zero passwords).
 * - Secondary «ویرایش» action opening `DarkModalShell` for `PATCH /api/v1/admin/users/{id}`.
 * - Displays `0..N` group membership pills + exclusive `مدیر گروه` pill via `deriveUserGroupSummary`.
 */
export const SuperAdminUsersTab: React.FC<SuperAdminUsersTabProps> = ({
  client,
  groups,
  onRefreshParent,
  onUnauthorized,
}) => {
  const [users, setUsers] = useState<UserResponse[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(DEFAULT_PAGINATION);
  const [searchDraft, setSearchDraft] = useState<string>("");
  const [appliedSearch, setAppliedSearch] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create User Modal (`DarkModalShell` — strictly zero local password fields)
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [extSub, setExtSub] = useState<string>("");
  const [username, setUsername] = useState<string>("");
  const [displayName, setDisplayName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(false);
  const [createBusy, setCreateBusy] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit User Modal (`DarkModalShell` — PATCH /admin/users/{id})
  const [editingUser, setEditingUser] = useState<UserResponse | null>(null);
  const [editDisplayName, setEditDisplayName] = useState<string>("");
  const [editEmail, setEditEmail] = useState<string>("");
  const [editIsActive, setEditIsActive] = useState<boolean>(true);
  const [editIsSuperAdmin, setEditIsSuperAdmin] = useState<boolean>(false);
  const [editBusy, setEditBusy] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Set / Reset User Password Modal (Q2 = A — separate from locked create-user-modal)
  const [passwordTargetUser, setPasswordTargetUser] = useState<UserResponse | null>(null);
  const [passwordModalMode, setPasswordModalMode] = useState<"initial" | "reset">("reset");
  const [recentlyCreatedUser, setRecentlyCreatedUser] = useState<UserResponse | null>(null);

  const loadGuardRef = useRef(createRequestSequenceGuard());

  const loadUsers = useCallback(async () => {
    const seq = loadGuardRef.current.next();
    setLoading(true);
    setError(null);
    try {
      const res =
        typeof client.listUsers === "function"
          ? await client.listUsers({
              page,
              page_size: 20,
              search: appliedSearch || undefined,
            })
          : { items: [], pagination: DEFAULT_PAGINATION };

      if (!loadGuardRef.current.isLatest(seq)) return;
      setUsers(res.items);
      setPagination(res.pagination ?? DEFAULT_PAGINATION);
    } catch (err) {
      if (!loadGuardRef.current.isLatest(seq)) return;
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در بارگذاری فهرست کاربران سامانه."));
    } finally {
      if (loadGuardRef.current.isLatest(seq)) {
        setLoading(false);
      }
    }
  }, [appliedSearch, client, onUnauthorized, page]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchDraft.trim());
  };

  const handleResetSearch = () => {
    setSearchDraft("");
    setAppliedSearch("");
    setPage(1);
  };

  const handleOpenCreateModal = () => {
    setExtSub("");
    setUsername("");
    setDisplayName("");
    setEmail("");
    setIsSuperAdmin(false);
    setCreateError(null);
    setShowCreateModal(true);
  };

  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createBusy) return;
    setCreateError(null);
    setNotice(null);

    const cleanedSub = extSub.trim();
    const cleanedUsername = username.trim();
    const cleanedDisplay = displayName.trim();
    const cleanedEmail = email.trim();

    if (!cleanedSub || !cleanedUsername || !cleanedDisplay) {
      setCreateError("وارد کردن شناسه بیرونی (OIDC sub)، نام کاربری و نام نمایشی الزامی است.");
      return;
    }

    setCreateBusy(true);
    try {
      const createdUser = await client.createUser({
        external_subject: cleanedSub,
        username: cleanedUsername,
        display_name: cleanedDisplay,
        email: cleanedEmail || null,
        is_super_admin: isSuperAdmin,
      });
      setShowCreateModal(false);
      setRecentlyCreatedUser(createdUser && createdUser.id ? createdUser : null);
      setNotice("حساب کاربری جدید با موفقیت ایجاد شد.");
      await Promise.all([loadUsers(), onRefreshParent()]);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        setShowCreateModal(false);
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setCreateError(formatSafeAdminError(err, "خطا در ایجاد کاربر جدید."));
    } finally {
      setCreateBusy(false);
    }
  };

  const handleOpenPasswordModal = (user: UserResponse, mode: "initial" | "reset") => {
    setPasswordModalMode(mode);
    setPasswordTargetUser(user);
  };

  const handlePasswordSetSuccess = (
    result: AdminSetPasswordResponse,
    targetUser: UserResponse,
  ) => {
    setPasswordTargetUser(null);
    if (recentlyCreatedUser && recentlyCreatedUser.id === targetUser.id) {
      setRecentlyCreatedUser(null);
    }
    const revokedNote =
      result.sessions_revoked_count > 0
        ? ` (${toPersianDigits(result.sessions_revoked_count)} نشست فعال قبلی ابطال شد)`
        : "";
    setNotice(
      `رمز عبور کاربر «${targetUser.display_name}» با موفقیت ثبت شد${revokedNote}.`,
    );
  };

  const handleOpenEditModal = (user: UserResponse) => {
    setEditingUser(user);
    setEditDisplayName(user.display_name);
    setEditEmail(user.email ?? "");
    setEditIsActive(user.is_active);
    setEditIsSuperAdmin(user.is_super_admin);
    setEditError(null);
  };

  const handleEditUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || editBusy) return;
    setEditError(null);
    setNotice(null);

    const cleanedDisplay = editDisplayName.trim();
    if (!cleanedDisplay) {
      setEditError("نام نمایشی نمی‌تواند خالی باشد.");
      return;
    }

    setEditBusy(true);
    try {
      await client.updateUser(editingUser.id, {
        display_name: cleanedDisplay,
        email: editEmail.trim() || null,
        is_active: editIsActive,
        is_super_admin: editIsSuperAdmin,
      });
      setEditingUser(null);
      setNotice("مشخصات کاربر با موفقیت به‌روزرسانی شد.");
      await Promise.all([loadUsers(), onRefreshParent()]);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        setEditingUser(null);
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setEditError(formatSafeAdminError(err, "خطا در ویرایش اطلاعات کاربر."));
    } finally {
      setEditBusy(false);
    }
  };

  return (
    <div data-testid="super-admin-users-tab" className="min-w-0 space-y-4">
      {/* Toolbar: Server-Backed Search + Sole Orange #F26513 Primary CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-3.5">
        <form
          onSubmit={handleSearchSubmit}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
        >
          <div className="relative min-w-[200px] flex-1">
            <SearchIcon className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--vault-workspace-text-muted)]" />
            <input
              type="search"
              aria-label="جست‌وجوی کاربران سامانه"
              placeholder="جست‌وجو بر اساس نام، نام کاربری، شناسه OIDC یا ایمیل..."
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              className="h-[36px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] pl-3 pr-9 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
            />
          </div>

          <button
            type="submit"
            className="h-[36px] shrink-0 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3.5 text-[12px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:bg-[var(--vault-surface-active-pill)] vault-focus-ring"
          >
            جست‌وجو
          </button>

          {(searchDraft || appliedSearch) && (
            <button
              type="button"
              onClick={handleResetSearch}
              className="h-[36px] shrink-0 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3 text-[12px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            >
              پاک‌سازی
            </button>
          )}
        </form>

        {/* Sole Orange Primary CTA for Tab 1 */}
        <button
          type="button"
          data-primary-cta="true"
          onClick={handleOpenCreateModal}
          className="vault-cta-orange inline-flex h-[36px] shrink-0 items-center gap-1.5 rounded-[10px] px-3.5 text-[12px] font-bold text-[var(--vault-workspace-text-primary)] transition vault-focus-ring"
        >
          <PlusIcon className="h-3.5 w-3.5 shrink-0" />
          <span>+ ایجاد کاربر جدید</span>
        </button>
      </div>

      {error && <AdminErrorAlert message={error} onRetry={() => void loadUsers()} />}
      {notice && (
        <div className="space-y-2">
          <AdminNoticeBanner message={notice} />
          {recentlyCreatedUser && (
            <div
              data-testid="post-create-password-step"
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3.5 py-2.5 text-[12px] text-[var(--vault-workspace-text-secondary)]"
            >
              <span className="min-w-0 break-words">
                گام دوم اختیاری: تنظیم رمز عبور اولیه برای «{recentlyCreatedUser.display_name}» (
                <span dir="ltr" className="font-mono text-[11px]">
                  {recentlyCreatedUser.username}
                </span>
                )
              </span>
              <button
                type="button"
                onClick={() => handleOpenPasswordModal(recentlyCreatedUser, "initial")}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3 py-1.5 text-[11px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:bg-[var(--vault-surface-active-pill)] vault-focus-ring"
              >
                <KeyIcon className="h-3.5 w-3.5 shrink-0" />
                <span>تنظیم رمز عبور اولیه</span>
              </button>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <AdminSkeletonRows rows={5} label="در حال بارگذاری کاربران سامانه..." />
      ) : users.length === 0 ? (
        <AdminEmptyState
          title="کاربری با معیار فعلی یافت نشد."
          description="می‌توانید عبارت جست‌وجو را تغییر دهید یا از دکمه «+ ایجاد کاربر جدید» یک شناسه سازمانی جدید ثبت کنید."
        />
      ) : (
        <div className="min-w-0 space-y-3">
          <AdminTableShell ariaLabel="جدول کاربران سامانه">
            <thead>
              <tr className={ADMIN_THEAD_ROW_CLASS}>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  نام نمایشی
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  نام کاربری
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  شناسه OIDC
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  وضعیت و نقش
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  عضویت گروه‌ها (0..N)
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  عملیات
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => {
                const { administeredGroup, memberGroups } = deriveUserGroupSummary(user, groups);
                return (
                  <tr key={user.id} className={ADMIN_TBODY_ROW_CLASS}>
                    <td className={ADMIN_TD_CLASS}>
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-[var(--vault-workspace-text-primary)]">
                          {user.display_name}
                        </div>
                        {user.email && (
                          <div
                            dir="ltr"
                            className="tabular-cell truncate text-[10px] text-[var(--vault-workspace-text-muted)]"
                          >
                            {user.email}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <span dir="ltr" className="tabular-cell font-mono text-[11px]">
                        {user.username}
                      </span>
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <span
                        dir="ltr"
                        title={user.external_subject}
                        className="tabular-cell inline-block max-w-[160px] truncate font-mono text-[11px] text-[var(--vault-workspace-text-secondary)]"
                      >
                        {user.external_subject}
                      </span>
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <AdminSemanticBadge
                          label={user.is_active ? "فعال" : "غیرفعال"}
                          tone={user.is_active ? "success" : "danger"}
                        />
                        {user.is_super_admin && (
                          <AdminSemanticBadge label="مدیر ارشد" tone="info" />
                        )}
                        {administeredGroup && (
                          <AdminSemanticBadge
                            label={`مدیر گروه: ${administeredGroup.name}`}
                            tone="warning"
                          />
                        )}
                      </div>
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      {memberGroups.length === 0 ? (
                        <span className="text-[11px] text-[var(--vault-workspace-text-muted)]">
                          بدون گروه (۰)
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {memberGroups.map((g) => (
                            <AdminSemanticBadge
                              key={g.id}
                              label={g.is_group_admin ? `${g.name} (مدیر)` : g.name}
                              tone={g.is_group_admin ? "info" : "neutral"}
                            />
                          ))}
                        </div>
                      )}
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(user)}
                          className="rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                        >
                          ویرایش
                        </button>
                        <button
                          type="button"
                          aria-label={`تنظیم / بازنشانی رمز عبور ${user.display_name}`}
                          onClick={() => handleOpenPasswordModal(user, "reset")}
                          className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                        >
                          <KeyIcon className="h-3 w-3 shrink-0" />
                          <span>تنظیم / بازنشانی رمز</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </AdminTableShell>

          {pagination.total_items > 0 && (
            <AdminPaginationBar
              pagination={pagination}
              onPageChange={(nextPage) => setPage(nextPage)}
              disabled={loading}
            />
          )}
        </div>
      )}

      {/* Create User Modal (DarkModalShell — strictly zero password inputs) */}
      {showCreateModal && (
        <DarkModalShell
          ariaLabel="ایجاد کاربر جدید سامانه"
          title="ایجاد کاربر جدید سامانه"
          subtitle={
            <span className="text-[11px] text-[var(--vault-workspace-text-secondary)]">
              احراز هویت از طریق ارائه‌دهنده هویت سازمانی (OIDC/SSO) انجام می‌شود و رمز عبور محلی ذخیره نمی‌گردد.
            </span>
          }
          headerIcon={<UserPlusIcon className="h-4 w-4" />}
          busy={createBusy}
          submitLabel="ثبت کاربر جدید"
          submittingLabel="در حال ثبت کاربر..."
          onSubmit={handleCreateUserSubmit}
          onClose={() => {
            if (!createBusy) setShowCreateModal(false);
          }}
          testId="create-user-modal"
        >
          {createError && <AdminErrorAlert message={createError} />}

          <div className="space-y-1.5">
            <label
              htmlFor="sa-create-ext-sub"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              شناسه بیرونی (OIDC sub) *
            </label>
            <input
              id="sa-create-ext-sub"
              type="text"
              dir="ltr"
              placeholder="oidc-sub-user-01"
              value={extSub}
              onChange={(e) => setExtSub(e.target.value)}
              className="tabular-cell h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="sa-create-username"
                className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
              >
                نام کاربری *
              </label>
              <input
                id="sa-create-username"
                type="text"
                dir="ltr"
                placeholder="m_ahmadi"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="sa-create-display-name"
                className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
              >
                نام نمایشی *
              </label>
              <input
                id="sa-create-display-name"
                type="text"
                placeholder="مریم احمدی"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="sa-create-email"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              نشانی ایمیل (اختیاری)
            </label>
            <input
              id="sa-create-email"
              type="email"
              dir="ltr"
              placeholder="user@organization.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3.5 py-2.5 text-[12px] text-[var(--vault-workspace-text-primary)]">
            <input
              type="checkbox"
              checked={isSuperAdmin}
              onChange={(e) => setIsSuperAdmin(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] accent-[#F26513]"
            />
            <span>اعطای نقش مدیر ارشد سامانه (Super Admin)</span>
          </label>
        </DarkModalShell>
      )}

      {/* Edit User Modal (DarkModalShell — PATCH /admin/users/{id}) */}
      {editingUser && (
        <DarkModalShell
          ariaLabel={`ویرایش کاربر ${editingUser.display_name}`}
          title="ویرایش مشخصات و وضعیت کاربر"
          subtitle={
            <span dir="ltr" className="tabular-cell font-mono text-[11px] text-[var(--vault-workspace-text-secondary)]">
              {editingUser.username} · {editingUser.external_subject}
            </span>
          }
          busy={editBusy}
          submitLabel="ذخیره تغییرات"
          submittingLabel="در حال ذخیره..."
          onSubmit={handleEditUserSubmit}
          onClose={() => {
            if (!editBusy) setEditingUser(null);
          }}
          testId="edit-user-modal"
        >
          {editError && <AdminErrorAlert message={editError} />}

          <div className="space-y-1.5">
            <label
              htmlFor="sa-edit-display-name"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              نام نمایشی *
            </label>
            <input
              id="sa-edit-display-name"
              type="text"
              value={editDisplayName}
              onChange={(e) => setEditDisplayName(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="sa-edit-email"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              نشانی ایمیل (اختیاری)
            </label>
            <input
              id="sa-edit-email"
              type="email"
              dir="ltr"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3.5 py-2.5 text-[12px] text-[var(--vault-workspace-text-primary)]">
              <input
                type="checkbox"
                checked={editIsActive}
                onChange={(e) => setEditIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] accent-[#F26513]"
              />
              <span>حساب کاربری فعال است</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3.5 py-2.5 text-[12px] text-[var(--vault-workspace-text-primary)]">
              <input
                type="checkbox"
                checked={editIsSuperAdmin}
                onChange={(e) => setEditIsSuperAdmin(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] accent-[#F26513]"
              />
              <span>نقش مدیر ارشد (Super Admin)</span>
            </label>
          </div>
        </DarkModalShell>
      )}

      {/* Set / Reset User Password Modal (DarkModalShell — Q2 = A, POST /admin/users/{id}/password) */}
      {passwordTargetUser && (
        <AdminSetPasswordModal
          client={client}
          targetUser={passwordTargetUser}
          mode={passwordModalMode}
          onClose={() => setPasswordTargetUser(null)}
          onSuccess={handlePasswordSetSuccess}
          onUnauthorized={onUnauthorized}
        />
      )}
    </div>
  );
};
