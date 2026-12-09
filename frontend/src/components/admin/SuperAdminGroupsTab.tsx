import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  type ArchiveApiClient,
  type GroupMemberResponse,
  type GroupResponse,
  type PaginationMeta,
  type UserResponse,
} from "../../api/client";
import {
  buildGroupAdminOccupancyMap,
  createRequestSequenceGuard,
  evaluateGroupAdminEligibility,
  filterEligibleUsersToAdd,
  formatSafeAdminError,
  GROUP_ADMIN_REMOVAL_GUIDANCE,
  isUnauthorizedError,
} from "../../utils/adminPanelHelpers";
import { formatJalaliDateTimeFromIso } from "../../utils/jalali";
import { DarkModalShell } from "../DarkModalShell";
import {
  GroupAdminIcon,
  PlusIcon,
  ShieldLockIcon,
  UserPlusIcon,
  UserRemoveIcon,
} from "../WorkspaceIcons";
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
  AdminWarningBanner,
} from "./AdminUiPrimitives";

export interface SuperAdminGroupsTabProps {
  client: ArchiveApiClient;
  groups: readonly GroupResponse[];
  allUsers: readonly UserResponse[];
  parentLoading: boolean;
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
 * Super Admin Tab 2 — «گروه‌ها و اعضا» (`T022`, enforcing `R1`–`R4` & `Q2 = A`).
 *
 * Business rule guarantees:
 * - `R1`: Independent removal of any user from a chosen group (`DELETE .../members/{uid}`);
 *   user account stays intact (`0..N` remaining groups). Preserves `Q2 = A` two-step Persian
 *   guidance when removing the active Group Admin (`409 GROUP_ADMIN_REMOVAL_BLOCKED`).
 * - `R2`: Independent addition of any eligible non-member (`POST .../members`).
 * - `R3`: `0..N` simultaneous memberships across groups; strictly ZERO move/transfer flows.
 * - `R4`: Exclusive single-group admin cardinality (max 1 administered group per user) blocked
 *   both in the UI (disabled options + Persian reason naming existing group) and on the server
 *   (`409 GROUP_ADMIN_ALREADY_ASSIGNED`), with clean clear (`user_id: null`) restoring eligibility.
 */
export const SuperAdminGroupsTab: React.FC<SuperAdminGroupsTabProps> = ({
  client,
  groups,
  allUsers,
  parentLoading,
  onRefreshParent,
  onUnauthorized,
}) => {
  const [selectedGroupId, setSelectedGroupId] = useState<string>(groups[0]?.id ?? "");
  const [members, setMembers] = useState<GroupMemberResponse[]>([]);
  const [membersPagination, setMembersPagination] = useState<PaginationMeta>(DEFAULT_PAGINATION);
  const [membersPage, setMembersPage] = useState<number>(1);
  const [membersLoading, setMembersLoading] = useState<boolean>(false);
  const [membersError, setMembersError] = useState<string | null>(null);

  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Independent R2 add-member & R4 assign-admin controls
  const [addMemberUserId, setAddMemberUserId] = useState<string>("");
  const [assignAdminUserId, setAssignAdminUserId] = useState<string>("");

  // Create Group Modal (`DarkModalShell`)
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newGroupName, setNewGroupName] = useState<string>("");
  const [newGroupAdminId, setNewGroupAdminId] = useState<string>("");
  const [createBusy, setCreateBusy] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Rename Group Modal (`DarkModalShell`)
  const [renamingGroup, setRenamingGroup] = useState<GroupResponse | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>("");
  const [renameBusy, setRenameBusy] = useState<boolean>(false);
  const [renameError, setRenameError] = useState<string | null>(null);

  const membersGuardRef = useRef(createRequestSequenceGuard());

  // Keep selectedGroupId valid whenever groups reload
  useEffect(() => {
    setSelectedGroupId((prev) => {
      if (prev && groups.some((g) => g.id === prev)) return prev;
      return groups[0]?.id ?? "";
    });
  }, [groups]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId],
  );

  const occupancyMap = useMemo(() => buildGroupAdminOccupancyMap(groups), [groups]);

  const usersById = useMemo(() => {
    const map = new Map<string, UserResponse>();
    for (const u of allUsers) {
      map.set(u.id, u);
    }
    return map;
  }, [allUsers]);

  const eligibleUsersToAdd = useMemo(
    () => filterEligibleUsersToAdd(allUsers, members),
    [allUsers, members],
  );

  const loadGroupMembers = useCallback(async () => {
    if (!selectedGroupId) {
      setMembers([]);
      setMembersPagination(DEFAULT_PAGINATION);
      return;
    }
    const seq = membersGuardRef.current.next();
    setMembersLoading(true);
    setMembersError(null);
    try {
      const res =
        typeof client.listAdminGroupMembers === "function"
          ? await client.listAdminGroupMembers(selectedGroupId, {
              page: membersPage,
              page_size: 20,
            })
          : { items: [], pagination: DEFAULT_PAGINATION };

      if (!membersGuardRef.current.isLatest(seq)) return;
      setMembers(res.items);
      setMembersPagination(res.pagination ?? DEFAULT_PAGINATION);
    } catch (err) {
      if (!membersGuardRef.current.isLatest(seq)) return;
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setMembersError(formatSafeAdminError(err, "خطا در بارگذاری فهرست اعضای گروه."));
    } finally {
      if (membersGuardRef.current.isLatest(seq)) {
        setMembersLoading(false);
      }
    }
  }, [client, membersPage, onUnauthorized, selectedGroupId]);

  useEffect(() => {
    void loadGroupMembers();
  }, [loadGroupMembers]);

  // Reset inline selectors when switching groups
  useEffect(() => {
    setMembersPage(1);
    setAddMemberUserId("");
    setAssignAdminUserId("");
    setError(null);
    setNotice(null);
  }, [selectedGroupId]);

  const handleCreateGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createBusy) return;
    setCreateError(null);
    setNotice(null);

    const cleanedName = newGroupName.trim();
    if (!cleanedName) {
      setCreateError("وارد کردن نام گروه الزامی است.");
      return;
    }

    if (newGroupAdminId) {
      const eligibility = evaluateGroupAdminEligibility(newGroupAdminId, null, occupancyMap);
      if (!eligibility.eligible) {
        setCreateError(eligibility.reason);
        return;
      }
    }

    setCreateBusy(true);
    try {
      const created = await client.createGroup({
        name: cleanedName,
        group_admin_user_id: newGroupAdminId || null,
      });
      setShowCreateModal(false);
      setNewGroupName("");
      setNewGroupAdminId("");
      setSelectedGroupId(created.id);
      setNotice(`گروه «${created.name}» با موفقیت ایجاد شد.`);
      await onRefreshParent();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        setShowCreateModal(false);
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setCreateError(formatSafeAdminError(err, "خطا در ایجاد گروه جدید."));
    } finally {
      setCreateBusy(false);
    }
  };

  const handleRenameGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingGroup || renameBusy) return;
    setRenameError(null);
    setNotice(null);

    const cleanedName = renameDraft.trim();
    if (!cleanedName) {
      setRenameError("نام جدید گروه نمی‌تواند خالی باشد.");
      return;
    }

    setRenameBusy(true);
    try {
      await client.updateGroup(renamingGroup.id, { name: cleanedName });
      setRenamingGroup(null);
      setNotice("نام گروه با موفقیت تغییر یافت.");
      await onRefreshParent();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        setRenamingGroup(null);
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setRenameError(formatSafeAdminError(err, "خطا در تغییر نام گروه."));
    } finally {
      setRenameBusy(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !addMemberUserId || actionBusy) return;
    setError(null);
    setNotice(null);
    setActionBusy(true);
    try {
      await client.addGroupMember(selectedGroup.id, addMemberUserId);
      setAddMemberUserId("");
      setNotice("کاربر به‌صورت مستقل به گروه افزوده شد.");
      await Promise.all([loadGroupMembers(), onRefreshParent()]);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در افزودن کاربر به گروه."));
    } finally {
      setActionBusy(false);
    }
  };

  const handleRemoveMember = async (member: GroupMemberResponse) => {
    if (!selectedGroup || actionBusy) return;
    setError(null);
    setNotice(null);
    setActionBusy(true);
    try {
      await client.removeGroupMember(selectedGroup.id, member.user_id);
      setNotice(
        `عضویت «${member.display_name}» از گروه «${selectedGroup.name}» حذف شد (حساب کاربری و سایر عضویت‌های کاربر حفظ شده است).`,
      );
      await Promise.all([loadGroupMembers(), onRefreshParent()]);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در حذف عضو از گروه."));
    } finally {
      setActionBusy(false);
    }
  };

  const handleAssignGroupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !assignAdminUserId || actionBusy) return;
    setError(null);
    setNotice(null);

    const eligibility = evaluateGroupAdminEligibility(
      assignAdminUserId,
      selectedGroup.id,
      occupancyMap,
    );
    if (!eligibility.eligible) {
      setError(eligibility.reason);
      return;
    }

    setActionBusy(true);
    try {
      await client.assignGroupAdmin(selectedGroup.id, assignAdminUserId);
      setAssignAdminUserId("");
      setNotice(`مدیر یکتای گروه «${selectedGroup.name}» با موفقیت منصوب شد.`);
      await Promise.all([loadGroupMembers(), onRefreshParent()]);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در انتصاب مدیر گروه."));
    } finally {
      setActionBusy(false);
    }
  };

  const handleClearGroupAdmin = async () => {
    if (!selectedGroup || !selectedGroup.group_admin_user_id || actionBusy) return;
    setError(null);
    setNotice(null);
    setActionBusy(true);
    try {
      await client.assignGroupAdmin(selectedGroup.id, null);
      setNotice(
        `مدیریت گروه «${selectedGroup.name}» لغو شد. کاربر پیشین اکنون می‌تواند از گروه حذف یا مدیر گروه دیگری شود.`,
      );
      await Promise.all([loadGroupMembers(), onRefreshParent()]);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در لغو مدیریت گروه."));
    } finally {
      setActionBusy(false);
    }
  };

  const currentAdminUser = selectedGroup?.group_admin_user_id
    ? usersById.get(selectedGroup.group_admin_user_id) ?? null
    : null;

  const hasCurrentGroupAdminInRoster = members.some((m) => m.is_group_admin);

  return (
    <div data-testid="super-admin-groups-tab" className="min-w-0 space-y-4">
      {/* Top Action Bar: R1–R4 Governance Summary + Sole Orange Primary CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-4 py-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]">
            مدیریت مستقل گروه‌ها، عضویت‌های چندگانه (۰ تا N) و مدیر یکتای هر گروه
          </p>
          <p className="text-[11px] text-[var(--vault-workspace-text-muted)]">
            افزودن و حذف عضو در هر گروه کاملاً مستقل است و هر کاربر حداکثر می‌تواند مدیر یک گروه باشد.
          </p>
        </div>

        {/* Sole Orange #F26513 Primary CTA for Tab 2 */}
        <button
          type="button"
          data-primary-cta="true"
          onClick={() => {
            setNewGroupName("");
            setNewGroupAdminId("");
            setCreateError(null);
            setShowCreateModal(true);
          }}
          className="vault-cta-orange inline-flex h-[36px] shrink-0 items-center gap-1.5 rounded-[10px] px-3.5 text-[12px] font-bold text-[var(--vault-workspace-text-primary)] transition vault-focus-ring"
        >
          <PlusIcon className="h-3.5 w-3.5 shrink-0" />
          <span>+ ایجاد گروه جدید</span>
        </button>
      </div>

      {error && <AdminErrorAlert message={error} />}
      {notice && <AdminNoticeBanner message={notice} />}

      {parentLoading ? (
        <AdminSkeletonRows rows={4} label="در حال بارگذاری فهرست گروه‌ها..." />
      ) : groups.length === 0 ? (
        <AdminEmptyState
          title="هنوز گروهی در سامانه ایجاد نشده است."
          description="برای تعریف اولین گروه کاری، از دکمه «+ ایجاد گروه جدید» استفاده کنید."
        />
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Column 1: Groups Roster */}
          <section
            aria-label="فهرست گروه‌های سامانه"
            className="flex min-w-0 flex-col gap-2.5 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-3.5 xl:col-span-4"
          >
            <div className="flex items-center gap-2 border-b border-[var(--vault-border-divider)] pb-2.5">
              <GroupAdminIcon className="h-4 w-4 shrink-0 text-[var(--vault-workspace-text-secondary)]" />
              <h2 className="text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
                گروه‌های سامانه
              </h2>
            </div>

            <ul className="min-w-0 space-y-2">
              {groups.map((group) => {
                const isSelected = group.id === selectedGroup?.id;
                const adminInfo = group.group_admin_user_id
                  ? usersById.get(group.group_admin_user_id)
                  : null;
                return (
                  <li
                    key={group.id}
                    className={`flex min-w-0 items-center justify-between gap-2 rounded-[10px] border p-2.5 transition ${
                      isSelected
                        ? "border-[var(--vault-accent-orange-start)]/60 bg-[var(--vault-surface-active-pill)]"
                        : "border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] hover:bg-[var(--vault-surface-active-pill)]/60"
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedGroupId(group.id)}
                      className="min-w-0 flex-1 text-right vault-focus-ring"
                    >
                      <div className="truncate text-[13px] font-semibold text-[var(--vault-workspace-text-primary)]">
                        {group.name}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-[var(--vault-workspace-text-muted)]">
                        {adminInfo
                          ? `مدیر گروه: ${adminInfo.display_name}`
                          : group.group_admin_user_id
                            ? "دارای مدیر گروه"
                            : "بدون مدیر گروه"}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRenamingGroup(group);
                        setRenameDraft(group.name);
                        setRenameError(null);
                      }}
                      className="shrink-0 rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2 py-1 text-[10px] font-semibold text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                    >
                      تغییر نام
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Column 2: Selected Group Governance (R4 Exclusive Admin + R2 Add + R1 Remove) */}
          <section
            aria-label="جزئیات و اعضای گروه انتخاب‌شده"
            className="flex min-w-0 flex-col gap-4 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-4 xl:col-span-8"
          >
            {!selectedGroup ? (
              <AdminEmptyState title="یک گروه را برای مدیریت اعضا و مدیر گروه انتخاب کنید." />
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vault-border-divider)] pb-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-[14px] font-bold text-[var(--vault-workspace-text-primary)]">
                      گروه «{selectedGroup.name}»
                    </h2>
                    <p className="mt-0.5 text-[11px] text-[var(--vault-workspace-text-secondary)]">
                      {currentAdminUser ? (
                        <>
                          مدیر فعلی گروه:{" "}
                          <strong className="text-[var(--vault-workspace-text-primary)]">
                            {currentAdminUser.display_name}
                          </strong>{" "}
                          <span dir="ltr" className="font-mono text-[10px]">
                            ({currentAdminUser.username})
                          </span>
                        </>
                      ) : selectedGroup.group_admin_user_id ? (
                        "دارای مدیر گروه منصوب"
                      ) : (
                        "این گروه در حال حاضر مدیر گروه ندارد."
                      )}
                    </p>
                  </div>

                  {selectedGroup.group_admin_user_id && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleClearGroupAdmin()}
                      className="rounded-[8px] border border-[#F59E0B]/35 bg-[var(--vault-semantic-warning-tint)] px-3 py-1.5 text-[11px] font-semibold text-[var(--vault-semantic-warning)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 vault-focus-ring"
                    >
                      لغو مدیریت گروه
                    </button>
                  )}
                </div>

                {/* Controls Grid: R4 Exclusive Group Admin Assignment + R2 Independent Add Member */}
                <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
                  {/* R4: Exclusive Single-Group Admin Assignment */}
                  <form
                    onSubmit={handleAssignGroupAdmin}
                    className="space-y-2.5 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] p-3"
                  >
                    <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]">
                      <ShieldLockIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-semantic-info)]" />
                      <span>تعیین مدیر یکتای گروه (حداکثر ۱ گروه برای هر کاربر)</span>
                    </div>

                    <select
                      aria-label="انتخاب مدیر گروه"
                      value={assignAdminUserId}
                      onChange={(e) => setAssignAdminUserId(e.target.value)}
                      disabled={actionBusy}
                      className="h-[36px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                    >
                      <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                        انتخاب کاربر برای مدیریت این گروه...
                      </option>
                      {allUsers.map((u) => {
                        const eligibility = evaluateGroupAdminEligibility(
                          u.id,
                          selectedGroup.id,
                          occupancyMap,
                        );
                        return (
                          <option
                            key={u.id}
                            value={u.id}
                            disabled={!eligibility.eligible}
                            className="bg-[#151A23] text-[#F1F5F9]"
                          >
                            {eligibility.eligible
                              ? `${u.display_name} (${u.username})`
                              : `${u.display_name} (${u.username}) — مدیر گروه «${eligibility.existingGroup.name}» (غیرمجاز)`}
                          </option>
                        );
                      })}
                    </select>

                    <button
                      type="submit"
                      disabled={!assignAdminUserId || actionBusy}
                      className="w-full rounded-[8px] border border-[#38BDF8]/30 bg-[var(--vault-semantic-info-tint)] px-3 py-1.5 text-[12px] font-semibold text-[var(--vault-semantic-info)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 vault-focus-ring"
                    >
                      انتصاب مدیر گروه
                    </button>
                  </form>

                  {/* R2: Independent Add Member */}
                  <form
                    onSubmit={handleAddMember}
                    className="space-y-2.5 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] p-3"
                  >
                    <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]">
                      <UserPlusIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-semantic-success)]" />
                      <span>افزودن مستقل عضو به گروه</span>
                    </div>

                    <select
                      aria-label="انتخاب کاربر برای افزودن به گروه"
                      value={addMemberUserId}
                      onChange={(e) => setAddMemberUserId(e.target.value)}
                      disabled={actionBusy || eligibleUsersToAdd.length === 0}
                      className="h-[36px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                    >
                      <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                        {eligibleUsersToAdd.length === 0
                          ? "همه کاربران فعلی عضو این گروه هستند"
                          : "انتخاب کاربر غیرعضو..."}
                      </option>
                      {eligibleUsersToAdd.map((u) => (
                        <option key={u.id} value={u.id} className="bg-[#151A23] text-[#F1F5F9]">
                          {u.display_name} ({u.username})
                        </option>
                      ))}
                    </select>

                    <button
                      type="submit"
                      disabled={!addMemberUserId || actionBusy}
                      className="w-full rounded-[8px] border border-[#22C55E]/30 bg-[var(--vault-semantic-success-tint)] px-3 py-1.5 text-[12px] font-semibold text-[var(--vault-semantic-success)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 vault-focus-ring"
                    >
                      افزودن عضو به گروه
                    </button>
                  </form>
                </div>

                {/* Q2 = A Two-Step Guidance Banner when Group Admin is present in roster */}
                {hasCurrentGroupAdminInRoster && (
                  <AdminWarningBanner
                    message={`راهنمای حذف مدیر گروه: ${GROUP_ADMIN_REMOVAL_GUIDANCE}`}
                  />
                )}

                {membersError && (
                  <AdminErrorAlert
                    message={membersError}
                    onRetry={() => void loadGroupMembers()}
                  />
                )}

                {/* Live Group Members Table & Independent R1 Removal */}
                {membersLoading ? (
                  <AdminSkeletonRows rows={3} label="در حال بارگذاری اعضای گروه..." />
                ) : members.length === 0 ? (
                  <AdminEmptyState
                    title="هنوز عضوی در این گروه ثبت نشده است."
                    description="از بخش «افزودن مستقل عضو به گروه» کاربران مورد نظر را اضافه کنید."
                  />
                ) : (
                  <div className="min-w-0 space-y-2.5">
                    <AdminTableShell ariaLabel="جدول اعضای گروه انتخاب‌شده">
                      <thead>
                        <tr className={ADMIN_THEAD_ROW_CLASS}>
                          <th scope="col" className={ADMIN_TH_CLASS}>
                            نام کاربری
                          </th>
                          <th scope="col" className={ADMIN_TH_CLASS}>
                            نام نمایشی
                          </th>
                          <th scope="col" className={ADMIN_TH_CLASS}>
                            نقش در گروه
                          </th>
                          <th scope="col" className={ADMIN_TH_CLASS}>
                            تاریخ عضویت (شمسی)
                          </th>
                          <th scope="col" className={ADMIN_TH_CLASS}>
                            عملیات مستقل
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {members.map((member) => (
                          <tr key={member.user_id} className={ADMIN_TBODY_ROW_CLASS}>
                            <td className={ADMIN_TD_CLASS}>
                              <span dir="ltr" className="tabular-cell font-mono text-[11px]">
                                {member.username}
                              </span>
                            </td>
                            <td className={ADMIN_TD_CLASS}>{member.display_name}</td>
                            <td className={ADMIN_TD_CLASS}>
                              <AdminSemanticBadge
                                label={member.is_group_admin ? "مدیر گروه" : "عضو گروه"}
                                tone={member.is_group_admin ? "info" : "neutral"}
                              />
                            </td>
                            <td className={ADMIN_TD_CLASS}>
                              <span
                                dir="ltr"
                                className="tabular-cell whitespace-nowrap text-[11px] text-[var(--vault-workspace-text-secondary)]"
                              >
                                {formatJalaliDateTimeFromIso(member.assigned_at, {
                                  persianDigits: true,
                                })}
                              </span>
                            </td>
                            <td className={ADMIN_TD_CLASS}>
                              <button
                                type="button"
                                disabled={actionBusy}
                                title={
                                  member.is_group_admin
                                    ? GROUP_ADMIN_REMOVAL_GUIDANCE
                                    : "حذف مستقل عضویت کاربر از این گروه (حساب کاربر باقی می‌ماند)"
                                }
                                onClick={() => void handleRemoveMember(member)}
                                className="inline-flex items-center gap-1 rounded-[8px] border border-[#EF4444]/30 bg-[var(--vault-semantic-danger-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-semantic-danger)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 vault-focus-ring"
                              >
                                <UserRemoveIcon className="h-3.5 w-3.5 shrink-0" />
                                <span>حذف از گروه</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </AdminTableShell>

                    {membersPagination.total_items > 0 && (
                      <AdminPaginationBar
                        pagination={membersPagination}
                        onPageChange={(nextPage) => setMembersPage(nextPage)}
                        disabled={membersLoading}
                      />
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* Create Group Modal (`DarkModalShell` with R4-guarded optional Group Admin select) */}
      {showCreateModal && (
        <DarkModalShell
          ariaLabel="ایجاد گروه جدید"
          title="ایجاد گروه جدید"
          subtitle={
            <span className="text-[11px] text-[var(--vault-workspace-text-secondary)]">
              انتخاب مدیر گروه اختیاری است؛ کاربرانی که هم‌اکنون مدیر گروه دیگری هستند قابل انتخاب نیستند.
            </span>
          }
          headerIcon={<GroupAdminIcon className="h-4 w-4" />}
          busy={createBusy}
          submitLabel="ایجاد گروه"
          submittingLabel="در حال ایجاد گروه..."
          onSubmit={handleCreateGroupSubmit}
          onClose={() => {
            if (!createBusy) setShowCreateModal(false);
          }}
          testId="create-group-modal"
        >
          {createError && <AdminErrorAlert message={createError} />}

          <div className="space-y-1.5">
            <label
              htmlFor="sa-create-group-name"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              نام گروه *
            </label>
            <input
              id="sa-create-group-name"
              type="text"
              placeholder="مثلاً: گروه امور قراردادها"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="sa-create-group-admin"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              مدیر یکتای گروه (اختیاری)
            </label>
            <select
              id="sa-create-group-admin"
              value={newGroupAdminId}
              onChange={(e) => setNewGroupAdminId(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            >
              <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                بدون مدیر گروه (تعیین در آینده)
              </option>
              {allUsers.map((u) => {
                const eligibility = evaluateGroupAdminEligibility(u.id, null, occupancyMap);
                return (
                  <option
                    key={u.id}
                    value={u.id}
                    disabled={!eligibility.eligible}
                    className="bg-[#151A23] text-[#F1F5F9]"
                  >
                    {eligibility.eligible
                      ? `${u.display_name} (${u.username})`
                      : `${u.display_name} (${u.username}) — مدیر گروه «${eligibility.existingGroup.name}» (غیرمجاز)`}
                  </option>
                );
              })}
            </select>
            <p className="text-[11px] text-[var(--vault-workspace-text-muted)]">
              مطابق قاعده انحصاری مدیریت گروه، هر کاربر حداکثر می‌تواند مدیر یک گروه باشد.
            </p>
          </div>
        </DarkModalShell>
      )}

      {/* Rename Group Modal (`DarkModalShell`) */}
      {renamingGroup && (
        <DarkModalShell
          ariaLabel={`تغییر نام گروه ${renamingGroup.name}`}
          title="تغییر نام گروه"
          busy={renameBusy}
          submitLabel="ذخیره نام جدید"
          submittingLabel="در حال ذخیره..."
          onSubmit={handleRenameGroupSubmit}
          onClose={() => {
            if (!renameBusy) setRenamingGroup(null);
          }}
          testId="rename-group-modal"
        >
          {renameError && <AdminErrorAlert message={renameError} />}
          <div className="space-y-1.5">
            <label
              htmlFor="sa-rename-group-input"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              نام جدید گروه *
            </label>
            <input
              id="sa-rename-group-input"
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            />
          </div>
        </DarkModalShell>
      )}
    </div>
  );
};
