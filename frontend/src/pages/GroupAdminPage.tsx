import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  ApiClientError,
  type ArchiveApiClient,
  type AuditLogResponse,
  type DocumentResponse,
  type FolderRequestResponse,
  type FolderResponse,
  type FolderTreeNodeResponse,
  type GroupMemberResponse,
  type MeResponse,
} from "../api/client";
import {
  ADMIN_TBODY_ROW_CLASS,
  ADMIN_TD_CLASS,
  ADMIN_TH_CLASS,
  ADMIN_THEAD_ROW_CLASS,
  AdminEmptyState,
  AdminErrorAlert,
  AdminKpiCard,
  AdminNoticeBanner,
  AdminPanelHeader,
  AdminSemanticBadge,
  AdminSkeletonRows,
  AdminTableShell,
  AuditOutcomeBadge,
  EffectivePermissionBadge,
  RequestStatusBadge,
} from "../components/admin/AdminUiPrimitives";
import { ClassificationBadge } from "../components/ClassificationBadge";
import { DarkModalShell } from "../components/DarkModalShell";
import { SystemTagChips } from "../components/SystemTagChips";
import {
  AuditLogIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  CloseIcon,
  FolderIcon,
  FolderOpenIcon,
  GroupAdminIcon,
  PlusIcon,
  SearchIcon,
  ShieldLockIcon,
} from "../components/WorkspaceIcons";
import {
  createRequestSequenceGuard,
  formatSafeAdminError,
  isUnauthorizedError,
} from "../utils/adminPanelHelpers";
import {
  computeClampedIndentPx,
  filterFolderTreeNodes,
  formatFolderHierarchyPath,
  formatFolderOptionLabel,
  getVisibleTreeNodes,
  normalizeFolderTreeNodes,
  type FolderTreeNode,
} from "../utils/folderTree";
import { formatJalaliDateTimeFromIso } from "../utils/jalali";
import { toPersianDigits } from "../utils/persian";

export interface GroupAdminPageProps {
  client: ArchiveApiClient;
  me: MeResponse;
  onUnauthorized?: (persianMessage?: string) => void;
}

type GroupAdminView = "workspace" | "members" | "activity";

/**
 * Dark RTL Group Admin governance panel (`Slice 5 — Q3 = A`).
 *
 * Strictly faithful to `v0.1.0` single-group RBAC:
 * - Two-column dark RTL workspace pairing authorized group folders (`READ`/`WRITE`/`ADMIN`
 *   badges + locked dark `SystemTagChips`) with the strictly read-only Member Access Matrix.
 * - Sole `#F26513` primary CTA opening `DarkModalShell` for audited `POST /api/v1/folder-requests`.
 * - Read-only folder request status tracking, read-only member roster (preserving accessible
 *   `<button type="button">اعضای گروه (فقط‌خواندنی)</button>`), and group-scoped activity/document oversight.
 * - Zero unauthorized member-mutation or folder-permission edit controls.
 */
export const GroupAdminPage: React.FC<GroupAdminPageProps> = ({
  client,
  me,
  onUnauthorized,
}) => {
  const administeredGroups = useMemo(
    () => me.groups.filter((g) => g.is_group_admin),
    [me.groups],
  );
  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    administeredGroups[0]?.id ?? me.administered_group_ids[0] ?? "",
  );
  const [activeView, setActiveView] = useState<GroupAdminView>("workspace");

  const [members, setMembers] = useState<GroupMemberResponse[]>([]);
  const [requests, setRequests] = useState<FolderRequestResponse[]>([]);
  const [folders, setFolders] = useState<Array<FolderResponse | FolderTreeNodeResponse>>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>("");
  const [folderSearchQuery, setFolderSearchQuery] = useState<string>("");
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<Set<string>>(() => new Set());
  const [activityLogs, setActivityLogs] = useState<AuditLogResponse[]>([]);
  const [groupDocs, setGroupDocs] = useState<DocumentResponse[]>([]);

  const [loading, setLoading] = useState<boolean>(false);
  const [activityLoading, setActivityLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // DarkModalShell folder creation request state (`POST /api/v1/folder-requests`)
  const [showRequestModal, setShowRequestModal] = useState<boolean>(false);
  const [modalParentFolderId, setModalParentFolderId] = useState<string>("");
  const [modalProposedName, setModalProposedName] = useState<string>("");
  const [modalBusy, setModalBusy] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadGuardRef = useRef(createRequestSequenceGuard());
  const activityGuardRef = useRef(createRequestSequenceGuard());

  const currentGroupName = useMemo(() => {
    const matched = administeredGroups.find((g) => g.id === selectedGroupId);
    return matched?.name ?? "گروه تحت مدیریت";
  }, [administeredGroups, selectedGroupId]);

  const treeNodes = useMemo(() => normalizeFolderTreeNodes(folders), [folders]);

  const foldersById = useMemo(() => {
    const map = new Map<string, FolderTreeNode>();
    for (const node of treeNodes) {
      map.set(node.id, node);
    }
    return map;
  }, [treeNodes]);

  const isFolderSearching = folderSearchQuery.trim().length > 0;

  const displayedTreeNodes = useMemo(() => {
    if (isFolderSearching) {
      return filterFolderTreeNodes(treeNodes, folderSearchQuery);
    }
    return getVisibleTreeNodes(treeNodes, collapsedFolderIds);
  }, [collapsedFolderIds, folderSearchQuery, isFolderSearching, treeNodes]);

  const selectedFolder = useMemo(
    () => treeNodes.find((f) => f.id === selectedFolderId) ?? treeNodes[0] ?? null,
    [treeNodes, selectedFolderId],
  );

  const selectedModalParent = modalParentFolderId
    ? (foldersById.get(modalParentFolderId) ?? null)
    : null;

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

  const loadCoreData = useCallback(async () => {
    if (!selectedGroupId) return;
    const seq = loadGuardRef.current.next();
    setLoading(true);
    setError(null);
    try {
      const [memberRes, reqRes, folderRes] = await Promise.all([
        typeof client.listGroupAdminMembers === "function"
          ? client.listGroupAdminMembers(selectedGroupId)
          : Promise.resolve({
              items: [],
              pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
            }),
        typeof client.listFolderRequests === "function"
          ? client.listFolderRequests({ page: 1, page_size: 50 })
          : Promise.resolve({
              items: [],
              pagination: { page: 1, page_size: 50, total_items: 0, total_pages: 0 },
            }),
        typeof client.listGroupAdminFolderTree === "function"
          ? client.listGroupAdminFolderTree(selectedGroupId)
          : typeof client.listFolders === "function"
            ? client.listFolders({ page: 1, page_size: 100 })
            : Promise.resolve({
                items: [],
                pagination: { page: 1, page_size: 100, total_items: 0, total_pages: 0 },
              }),
      ]);

      if (!loadGuardRef.current.isLatest(seq)) return;

      setMembers(memberRes.items);
      setRequests(reqRes.items.filter((r) => r.group_id === selectedGroupId));
      setFolders(folderRes.items);
      setSelectedFolderId((prev) => {
        if (prev && folderRes.items.some((f) => f.id === prev)) {
          return prev;
        }
        return folderRes.items[0]?.id ?? "";
      });
    } catch (err) {
      if (!loadGuardRef.current.isLatest(seq)) return;
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در بارگذاری اطلاعات پنل مدیر گروه."));
    } finally {
      if (loadGuardRef.current.isLatest(seq)) {
        setLoading(false);
      }
    }
  }, [client, onUnauthorized, selectedGroupId]);

  const loadActivityData = useCallback(async () => {
    if (!selectedGroupId || activeView !== "activity") return;
    const seq = activityGuardRef.current.next();
    setActivityLoading(true);
    setError(null);
    try {
      const [actRes, docsRes] = await Promise.all([
        typeof client.listGroupAdminActivity === "function"
          ? client.listGroupAdminActivity(selectedGroupId, { page: 1, page_size: 20 })
          : Promise.resolve({
              items: [],
              pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
            }),
        typeof client.listGroupAdminDocuments === "function"
          ? client.listGroupAdminDocuments(selectedGroupId, { page: 1, page_size: 20 })
          : Promise.resolve({
              items: [],
              pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
            }),
      ]);
      if (!activityGuardRef.current.isLatest(seq)) return;
      setActivityLogs(actRes.items);
      setGroupDocs(docsRes.items);
    } catch (err) {
      if (!activityGuardRef.current.isLatest(seq)) return;
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      if (err instanceof ApiClientError && err.status === 404) {
        setActivityLogs([]);
        setGroupDocs([]);
      } else {
        setError(formatSafeAdminError(err, "خطا در بارگذاری گزارش فعالیت و اسناد گروه."));
      }
    } finally {
      if (activityGuardRef.current.isLatest(seq)) {
        setActivityLoading(false);
      }
    }
  }, [activeView, client, onUnauthorized, selectedGroupId]);

  useEffect(() => {
    setFolderSearchQuery("");
    setCollapsedFolderIds(new Set());
    void loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    void loadActivityData();
  }, [loadActivityData]);

  const handleOpenRequestModal = (presetParentFolderId?: string) => {
    setModalError(null);
    setModalProposedName("");
    const targetParentId =
      presetParentFolderId ?? selectedFolder?.id ?? treeNodes[0]?.id ?? "";
    if (presetParentFolderId) {
      setSelectedFolderId(presetParentFolderId);
    }
    setModalParentFolderId(targetParentId);
    setShowRequestModal(true);
  };

  const handleCloseRequestModal = () => {
    if (modalBusy) return;
    setShowRequestModal(false);
    setModalError(null);
  };

  const handleSubmitRequestModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalBusy) return;
    setModalError(null);
    setNotice(null);

    const trimmedParent = modalParentFolderId.trim();
    const trimmedName = modalProposedName.trim();
    if (!selectedGroupId || !trimmedParent || !trimmedName) {
      setModalError("انتخاب پوشه والد مجاز (غیرریشه) و وارد کردن نام پیشنهادی زیرپوشه الزامی است.");
      return;
    }

    setModalBusy(true);
    try {
      await client.submitFolderRequest({
        group_id: selectedGroupId,
        parent_folder_id: trimmedParent,
        proposed_name: trimmedName,
      });
      setShowRequestModal(false);
      setModalProposedName("");
      setNotice("درخواست ایجاد پوشه برای بررسی و تأیید مدیر ارشد ثبت شد.");
      await loadCoreData();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        setShowRequestModal(false);
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setModalError(formatSafeAdminError(err, "خطا در ثبت درخواست ایجاد پوشه."));
    } finally {
      setModalBusy(false);
    }
  };

  if (!selectedGroupId) {
    return (
      <div className="min-w-0 space-y-4">
        <AdminEmptyState
          title="شما به عنوان مدیر هیچ گروهی تعیین نشده‌اید."
          description="دسترسی به پنل مدیر گروه صرفاً برای کاربرانی فعال است که توسط مدیر ارشد سامانه به عنوان مدیر یک گروه منصوب شده باشند."
        />
      </div>
    );
  }

  const pendingRequestsCount = requests.filter((r) => r.status === "PENDING").length;

  return (
    <div data-testid="group-admin-panel" className="min-w-0 space-y-4">
      {/* Header: Single Administered Group Identity (R4) */}
      <AdminPanelHeader
        title="پنل مدیر گروه"
        subtitle="مشاهده پوشه‌های مجاز گروه، ماتریس فقط‌خواندنی سطح دسترسی اعضا، ثبت درخواست ایجاد زیرپوشه و گزارش محدود به گروه"
        badge={
          <AdminSemanticBadge
            label={`گروه تحت مدیریت: ${currentGroupName}`}
            tone="info"
          />
        }
        action={
          administeredGroups.length > 1 ? (
            <div className="flex items-center gap-2">
              <label
                htmlFor="ga-group-select"
                className="text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
              >
                انتخاب گروه:
              </label>
              <select
                id="ga-group-select"
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                className="h-[34px] rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
              >
                {administeredGroups.map((g) => (
                  <option key={g.id} value={g.id} className="bg-[#151A23] text-[#F1F5F9]">
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2.5 py-1 text-[11px] text-[var(--vault-workspace-text-secondary)]">
              <ShieldLockIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-semantic-info)]" />
              <span>حوزه محدود به یک گروه (فقط‌خواندنی)</span>
            </span>
          )
        }
      />

      {/* Compact Dark KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AdminKpiCard
          label="پوشه‌های مجاز گروه"
          value={folders.length}
          hint="پوشه‌های قابل مشاهده و دسترس"
          tone="info"
        />
        <AdminKpiCard
          label="اعضای گروه"
          value={members.length}
          hint="نمایش فقط‌خواندنی"
          tone="neutral"
        />
        <AdminKpiCard
          label="درخواست‌های در انتظار"
          value={pendingRequestsCount}
          hint="در صف بررسی مدیر ارشد"
          tone={pendingRequestsCount > 0 ? "warning" : "neutral"}
        />
        <AdminKpiCard
          label="کل درخواست‌های پوشه"
          value={requests.length}
          hint="ثبت‌شده برای این گروه"
          tone="success"
        />
      </div>

      {/* Sub-view Switcher: preserves native `<button type="button">` role for locked tests */}
      <div
        role="navigation"
        aria-label="بخش‌های پنل مدیر گروه"
        className="flex items-center gap-1 overflow-x-auto border-b border-[var(--vault-border-divider)]"
      >
        {(
          [
            ["workspace", "پوشه‌ها و درخواست‌ها"],
            ["members", "اعضای گروه (فقط‌خواندنی)"],
            ["activity", "گزارش فعالیت و اسناد گروه"],
          ] as const
        ).map(([key, label]) => {
          const isActive = activeView === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={isActive}
              onClick={() => setActiveView(key)}
              className={`relative inline-flex shrink-0 items-center whitespace-nowrap px-3.5 py-2.5 text-[12px] font-semibold transition vault-focus-ring ${
                isActive
                  ? "text-[var(--vault-workspace-text-primary)]"
                  : "text-[var(--vault-workspace-text-secondary)] hover:text-[var(--vault-workspace-text-primary)]"
              }`}
            >
              <span>{label}</span>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-1 bottom-0 h-[2px] rounded-full bg-[var(--vault-accent-orange-start)]"
                />
              )}
            </button>
          );
        })}
      </div>

      {error && (
        <AdminErrorAlert
          message={error}
          onRetry={() => {
            void loadCoreData();
            if (activeView === "activity") {
              void loadActivityData();
            }
          }}
        />
      )}
      {notice && <AdminNoticeBanner message={notice} />}

      {/* View 1: Two-Column Dark RTL Workspace + Folder Request Status Table */}
      {activeView === "workspace" && (
        <div className="min-w-0 space-y-5">
          {loading ? (
            <AdminSkeletonRows rows={4} label="در حال بارگذاری پوشه‌ها و ماتریس دسترسی..." />
          ) : (
            <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-12">
              {/* Column 1: Authorized Group Folders + Sole #F26513 Primary CTA */}
              <section
                aria-label="پوشه‌های مجاز گروه"
                className="flex min-w-0 flex-col gap-3 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-4 xl:col-span-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vault-border-divider)] pb-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <FolderIcon className="h-4 w-4 shrink-0 text-[var(--vault-workspace-text-secondary)]" />
                    <h2 className="truncate text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
                      پوشه‌های مجاز گروه
                    </h2>
                  </div>

                  {/* Sole Orange #F26513 Primary CTA in GroupAdminPage */}
                  <button
                    type="button"
                    data-primary-cta="true"
                    onClick={() => handleOpenRequestModal()}
                    className="vault-cta-orange inline-flex shrink-0 items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[12px] font-bold text-[var(--vault-workspace-text-primary)] transition vault-focus-ring"
                  >
                    <PlusIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>+ درخواست ایجاد پوشه</span>
                  </button>
                </div>

                {treeNodes.length > 0 && (
                  <div className="relative flex min-w-0 items-center">
                    <SearchIcon className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[var(--vault-workspace-text-muted)]" />
                    <input
                      type="text"
                      aria-label="جست‌وجو در پوشه‌های مجاز گروه"
                      placeholder="جست‌وجوی نام یا مسیر پوشه..."
                      value={folderSearchQuery}
                      onChange={(e) => setFolderSearchQuery(e.target.value)}
                      className="h-[34px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] pr-8 pl-8 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
                    />
                    {folderSearchQuery && (
                      <button
                        type="button"
                        aria-label="پاک کردن جست‌وجوی پوشه‌های گروه"
                        onClick={() => setFolderSearchQuery("")}
                        className="absolute left-2 inline-flex h-5 w-5 items-center justify-center rounded text-[var(--vault-workspace-text-muted)] transition hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                      >
                        <CloseIcon className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}

                {treeNodes.length === 0 ? (
                  <AdminEmptyState
                    title="پوشه مجازی برای این گروه یافت نشد."
                    description="پس از تخصیص مجوز پوشه توسط مدیر ارشد، پوشه‌های مجاز گروه در این بخش نمایش داده می‌شوند."
                  />
                ) : displayedTreeNodes.length === 0 ? (
                  <AdminEmptyState title="پوشه مجازی مطابق عبارت جست‌وجو یافت نشد." />
                ) : (
                  <ul className="min-w-0 space-y-2" aria-label="فهرست پوشه‌های مجاز گروه">
                    {displayedTreeNodes.map((folder) => {
                      const isSelected = selectedFolder?.id === folder.id;
                      const hasChildren = folder.child_count > 0;
                      const isCollapsed = !isFolderSearching && collapsedFolderIds.has(folder.id);
                      const fullPath = formatFolderHierarchyPath(folder);
                      const indentPx = computeClampedIndentPx(folder.depth, true);

                      return (
                        <li
                          key={folder.id}
                          className="min-w-0"
                          style={{ paddingRight: `${indentPx}px` }}
                        >
                          <div className="flex min-w-0 items-start gap-1.5">
                            {hasChildren && (
                              <button
                                type="button"
                                aria-expanded={!isCollapsed}
                                aria-label={isCollapsed ? "باز کردن زیرپوشه‌ها" : "بستن زیرپوشه‌ها"}
                                onClick={() => toggleFolderCollapse(folder.id)}
                                className="mt-2.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                              >
                                {isCollapsed ? (
                                  <ChevronLeftIcon className="h-3 w-3" />
                                ) : (
                                  <ChevronDownIcon className="h-3 w-3" />
                                )}
                              </button>
                            )}

                            <button
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => setSelectedFolderId(folder.id)}
                              className={`flex min-w-0 flex-1 flex-col gap-2 rounded-[10px] border p-3 text-right transition vault-focus-ring ${
                                isSelected
                                  ? "border-[var(--vault-accent-orange-start)]/60 bg-[var(--vault-surface-active-pill)]"
                                  : "border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] hover:bg-[var(--vault-surface-active-pill)]/70"
                              }`}
                            >
                              <div className="flex min-w-0 items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  {hasChildren && !isCollapsed ? (
                                    <FolderOpenIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-semantic-info)]" />
                                  ) : (
                                    <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-workspace-text-muted)]" />
                                  )}
                                  <span
                                    title={fullPath}
                                    className="truncate text-[13px] font-semibold text-[var(--vault-workspace-text-primary)]"
                                  >
                                    {folder.name}
                                  </span>
                                  {folder.depth > 0 && (
                                    <span className="tabular-cell shrink-0 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--vault-workspace-text-muted)]">
                                      لایه {toPersianDigits(folder.depth + 1)}
                                    </span>
                                  )}
                                </div>
                                <EffectivePermissionBadge permission={folder.effective_permission} />
                              </div>
                              <SystemTagChips
                                tags={folder.system_tags}
                                variant="dark"
                                emptyText="پوشه ریشه (بدون برچسب نیاکان)"
                              />
                            </button>

                            <button
                              type="button"
                              aria-label="درخواست زیرپوشه"
                              title={`درخواست زیرپوشه در ${fullPath}`}
                              onClick={() => handleOpenRequestModal(folder.id)}
                              className="mt-2 inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-[#38BDF8]/30 bg-[var(--vault-semantic-info-tint)] px-2 py-1.5 text-[11px] font-semibold text-[var(--vault-semantic-info)] transition hover:opacity-90 vault-focus-ring"
                            >
                              <PlusIcon className="h-3 w-3 shrink-0" />
                              <span>+ زیرپوشه</span>
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Column 2: Strictly Read-Only Member Access Matrix on Selected Folder */}
              <section
                aria-label="ماتریس سطح دسترسی اعضای گروه"
                className="flex min-w-0 flex-col gap-3 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-4 xl:col-span-7"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--vault-border-divider)] pb-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <GroupAdminIcon className="h-4 w-4 shrink-0 text-[var(--vault-workspace-text-secondary)]" />
                      <h2 className="text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
                        ماتریس دسترسی اعضا روی پوشه انتخاب‌شده
                      </h2>
                    </div>
                    <p className="text-[11px] text-[var(--vault-workspace-text-muted)]">
                      فقط‌خواندنی — سطح مجوز پوشه‌ها از طریق مجوزهای گروه توسط مدیر ارشد اعمال می‌شود.
                    </p>
                  </div>

                  {selectedFolder && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        title={formatFolderHierarchyPath(selectedFolder)}
                        className="max-w-[240px] truncate rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2 py-0.5 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
                      >
                        {formatFolderHierarchyPath(selectedFolder)}
                      </span>
                      <EffectivePermissionBadge permission={selectedFolder.effective_permission} />
                    </div>
                  )}
                </div>

                {members.length === 0 ? (
                  <AdminEmptyState
                    title="عضوی برای این گروه ثبت نشده است."
                    description="افزودن یا حذف اعضا صرفاً در صلاحیت مدیر ارشد سامانه است."
                  />
                ) : (
                  <AdminTableShell ariaLabel="جدول ماتریس سطح دسترسی اعضای گروه (فقط‌خواندنی)">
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
                          سطح دسترسی مؤثر
                        </th>
                        <th scope="col" className={ADMIN_TH_CLASS}>
                          تاریخ عضویت (شمسی)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {members.map((member) => (
                        <tr key={member.user_id} className={ADMIN_TBODY_ROW_CLASS}>
                          <td className={ADMIN_TD_CLASS}>
                            <span
                              dir="ltr"
                              className="tabular-cell inline-block max-w-[140px] truncate font-mono text-[11px] text-[var(--vault-workspace-text-primary)]"
                              title={member.username}
                            >
                              {member.username}
                            </span>
                          </td>
                          <td className={ADMIN_TD_CLASS}>
                            <span className="block max-w-[160px] truncate" title={member.display_name}>
                              {member.display_name}
                            </span>
                          </td>
                          <td className={ADMIN_TD_CLASS}>
                            <AdminSemanticBadge
                              label={member.is_group_admin ? "مدیر گروه" : "عضو گروه"}
                              tone={member.is_group_admin ? "info" : "neutral"}
                            />
                          </td>
                          <td className={ADMIN_TD_CLASS}>
                            {selectedFolder ? (
                              <EffectivePermissionBadge
                                permission={selectedFolder.effective_permission}
                              />
                            ) : (
                              <span className="text-[11px] text-[var(--vault-workspace-text-muted)]">
                                —
                              </span>
                            )}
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
                        </tr>
                      ))}
                    </tbody>
                  </AdminTableShell>
                )}
              </section>
            </div>
          )}

          {/* Folder Creation Requests Status Table */}
          <section aria-label="وضعیت درخواست‌های ایجاد پوشه" className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
                وضعیت درخواست‌های ایجاد پوشه
              </h2>
              <span className="text-[11px] text-[var(--vault-workspace-text-muted)]">
                تمامی درخواست‌ها در گزارش ممیزی ثبت و توسط مدیر ارشد بررسی می‌شوند.
              </span>
            </div>

            {loading ? (
              <AdminSkeletonRows rows={3} label="در حال بارگذاری وضعیت درخواست‌های پوشه..." />
            ) : requests.length === 0 ? (
              <AdminEmptyState
                title="درخواستی برای این گروه ثبت نشده است."
                description="برای درخواست زیرپوشه جدید زیر یکی از پوشه‌های مجاز گروه، از دکمه «+ درخواست ایجاد پوشه» استفاده کنید."
              />
            ) : (
              <AdminTableShell ariaLabel="جدول وضعیت درخواست‌های ایجاد پوشه">
                <thead>
                  <tr className={ADMIN_THEAD_ROW_CLASS}>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      نام پیشنهادی
                    </th>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      نام نهایی تأییدشده
                    </th>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      وضعیت
                    </th>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      توضیح / دلیل تصمیم
                    </th>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      تاریخ ثبت (شمسی)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((req) => {
                    const parentNode = foldersById.get(req.parent_folder_id);
                    const parentPathLabel = parentNode
                      ? formatFolderHierarchyPath(parentNode)
                      : req.parent_folder_id.slice(0, 8);
                    return (
                      <tr key={req.id} className={ADMIN_TBODY_ROW_CLASS}>
                        <td className={ADMIN_TD_CLASS}>
                          <div className="min-w-0 space-y-0.5">
                            <span className="block font-medium text-[var(--vault-workspace-text-primary)]">
                              {req.proposed_name}
                            </span>
                            <span
                              title={parentPathLabel}
                              className="block max-w-[260px] truncate text-[11px] text-[var(--vault-workspace-text-muted)]"
                            >
                              والد: {parentPathLabel}
                            </span>
                          </div>
                        </td>
                        <td className={ADMIN_TD_CLASS}>
                          {req.approved_name ?? (
                            <span className="text-[var(--vault-workspace-text-muted)]">—</span>
                          )}
                        </td>
                        <td className={ADMIN_TD_CLASS}>
                          <RequestStatusBadge status={req.status} />
                        </td>
                        <td className={ADMIN_TD_CLASS}>
                          <span className="text-[var(--vault-workspace-text-secondary)]">
                            {req.decision_reason ?? "—"}
                          </span>
                        </td>
                        <td className={ADMIN_TD_CLASS}>
                          <span
                            dir="ltr"
                            className="tabular-cell whitespace-nowrap text-[11px] text-[var(--vault-workspace-text-secondary)]"
                          >
                            {formatJalaliDateTimeFromIso(req.created_at, { persianDigits: true })}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </AdminTableShell>
            )}
          </section>
        </div>
      )}

      {/* View 2: Strictly Read-Only Group Members Roster */}
      {activeView === "members" && (
        <section aria-label="اعضای گروه (فقط‌خواندنی)" className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3.5 py-2.5 text-[12px] text-[var(--vault-workspace-text-secondary)]">
            <span>
              فهرست اعضای گروه <strong className="text-[var(--vault-workspace-text-primary)]">{currentGroupName}</strong> به‌صورت فقط‌خواندنی نمایش داده می‌شود.
            </span>
            <AdminSemanticBadge label="فقط‌خواندنی" tone="neutral" />
          </div>

          {loading ? (
            <AdminSkeletonRows rows={4} label="در حال بارگذاری اعضای گروه..." />
          ) : members.length === 0 ? (
            <AdminEmptyState
              title="عضوی در این گروه ثبت نشده است."
              description="مدیریت عضویت کاربران در گروه‌ها صرفاً توسط مدیر ارشد سامانه انجام می‌شود."
            />
          ) : (
            <AdminTableShell ariaLabel="جدول اعضای گروه (فقط‌خواندنی)">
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
                        {formatJalaliDateTimeFromIso(member.assigned_at, { persianDigits: true })}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </AdminTableShell>
          )}
        </section>
      )}

      {/* View 3: Group-Scoped Activity & Document Metadata Oversight */}
      {activeView === "activity" && (
        <div className="min-w-0 space-y-5">
          <section aria-label="گزارش فعالیت محدود به گروه" className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <AuditLogIcon className="h-4 w-4 shrink-0 text-[var(--vault-workspace-text-secondary)]" />
              <h2 className="text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
                گزارش فعالیت محدود به گروه
              </h2>
            </div>

            {activityLoading ? (
              <AdminSkeletonRows rows={3} label="در حال بارگذاری گزارش فعالیت گروه..." />
            ) : activityLogs.length === 0 ? (
              <AdminEmptyState title="رویداد فعالیتی برای نمایش در محدوده این گروه در دسترس نیست." />
            ) : (
              <AdminTableShell ariaLabel="گزارش فعالیت محدود به گروه">
                <thead>
                  <tr className={ADMIN_THEAD_ROW_CLASS}>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      زمان (شمسی)
                    </th>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      کنشگر
                    </th>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      رویداد
                    </th>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      نتیجه
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activityLogs.map((log) => (
                    <tr key={log.id} className={ADMIN_TBODY_ROW_CLASS}>
                      <td className={ADMIN_TD_CLASS}>
                        <span
                          dir="ltr"
                          className="tabular-cell whitespace-nowrap text-[11px] text-[var(--vault-workspace-text-secondary)]"
                        >
                          {formatJalaliDateTimeFromIso(log.occurred_at, { persianDigits: true })}
                        </span>
                      </td>
                      <td className={ADMIN_TD_CLASS}>
                        <span dir="ltr" className="tabular-cell font-mono text-[11px]">
                          {log.actor_subject}
                        </span>
                      </td>
                      <td className={ADMIN_TD_CLASS}>
                        <span dir="ltr" className="tabular-cell font-mono text-[11px]">
                          {log.action_type}
                        </span>
                      </td>
                      <td className={ADMIN_TD_CLASS}>
                        <AuditOutcomeBadge outcome={log.outcome} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </AdminTableShell>
            )}
          </section>

          <section aria-label="فهرست فراداده اسناد گروه" className="min-w-0 space-y-2.5">
            <h2 className="text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
              فهرست فراداده اسناد مجاز گروه
            </h2>

            {activityLoading ? (
              <AdminSkeletonRows rows={3} label="در حال بارگذاری اسناد گروه..." />
            ) : groupDocs.length === 0 ? (
              <AdminEmptyState title="سندی برای نمایش در محدوده پوشه‌های مجاز گروه یافت نشد." />
            ) : (
              <AdminTableShell ariaLabel="فهرست فراداده اسناد گروه">
                <thead>
                  <tr className={ADMIN_THEAD_ROW_CLASS}>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      شماره سند
                    </th>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      مرجع
                    </th>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      طبقه‌بندی
                    </th>
                    <th scope="col" className={ADMIN_TH_CLASS}>
                      برچسب‌های سیستمی
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {groupDocs.map((doc) => (
                    <tr key={doc.id} className={ADMIN_TBODY_ROW_CLASS}>
                      <td className={ADMIN_TD_CLASS}>
                        <span dir="ltr" className="tabular-cell font-semibold">
                          {doc.document_number}
                        </span>
                      </td>
                      <td className={ADMIN_TD_CLASS}>{doc.document_source}</td>
                      <td className={ADMIN_TD_CLASS}>
                        <ClassificationBadge level={doc.classification_level} variant="dark" />
                      </td>
                      <td className={ADMIN_TD_CLASS}>
                        <SystemTagChips tags={doc.system_tags} variant="dark" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </AdminTableShell>
            )}
          </section>
        </div>
      )}

      {/* Shared DarkModalShell for Audited Folder Creation Request (POST /api/v1/folder-requests) */}
      {showRequestModal && (
        <DarkModalShell
          ariaLabel="ثبت درخواست ایجاد زیرپوشه جدید"
          title="درخواست ایجاد زیرپوشه جدید"
          subtitle={
            <span className="text-[11px] text-[var(--vault-workspace-text-secondary)]">
              درخواست برای گروه «{currentGroupName}» ثبت و جهت تأیید به مدیر ارشد ارسال می‌شود.
            </span>
          }
          headerIcon={<FolderIcon className="h-4 w-4" />}
          busy={modalBusy}
          submitLabel="ارسال درخواست ایجاد پوشه"
          submittingLabel="در حال ارسال درخواست..."
          onSubmit={handleSubmitRequestModal}
          onClose={handleCloseRequestModal}
          testId="group-folder-request-modal"
        >
          {modalError && <AdminErrorAlert message={modalError} />}

          <div className="space-y-1.5">
            <label
              htmlFor="ga-req-parent-folder"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              پوشه والد مجاز (غیرریشه) *
            </label>
            <select
              id="ga-req-parent-folder"
              value={modalParentFolderId}
              onChange={(e) => setModalParentFolderId(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            >
              <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                انتخاب پوشه والد...
              </option>
              {treeNodes.map((folder) => (
                <option key={folder.id} value={folder.id} className="bg-[#151A23] text-[#F1F5F9]">
                  {formatFolderOptionLabel(folder)}
                </option>
              ))}
            </select>
            {selectedModalParent && (
              <p
                data-testid="ga-req-parent-preview"
                title={formatFolderHierarchyPath(selectedModalParent)}
                className="truncate rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-1.5 text-[11px] text-[var(--vault-workspace-text-secondary)]"
              >
                مسیر والد انتخاب‌شده:{" "}
                <strong className="font-semibold text-[var(--vault-workspace-text-primary)]">
                  {formatFolderHierarchyPath(selectedModalParent)}
                </strong>
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="ga-req-proposed-name"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              نام پیشنهادی زیرپوشه *
            </label>
            <input
              id="ga-req-proposed-name"
              type="text"
              placeholder="مثلاً: صورت‌جلسات ۱۴۰۴"
              value={modalProposedName}
              onChange={(e) => setModalProposedName(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
            />
            <p className="text-[11px] text-[var(--vault-workspace-text-muted)]">
              پس از تأیید مدیر ارشد، زیرپوشه با برچسب‌های سیستمی قفل‌شده نیاکان ایجاد می‌شود.
            </p>
          </div>
        </DarkModalShell>
      )}
    </div>
  );
};
