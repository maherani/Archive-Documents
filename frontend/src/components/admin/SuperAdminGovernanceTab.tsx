import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  type ArchiveApiClient,
  type DocumentResponse,
  type FolderPermissionResponse,
  type FolderRequestResponse,
  type FolderResponse,
  type FolderTreeNodeResponse,
  type GroupResponse,
  type PermissionLevel,
} from "../../api/client";
import {
  createRequestSequenceGuard,
  formatSafeAdminError,
  isUnauthorizedError,
} from "../../utils/adminPanelHelpers";
import {
  collectSubtreeFolderIds,
  computeClampedIndentPx,
  filterFolderTreeNodes,
  formatFolderHierarchyPath,
  formatFolderOptionLabel,
  getVisibleTreeNodes,
  normalizeFolderTreeNodes,
  type FolderTreeNode,
} from "../../utils/folderTree";
import { toPersianDigits } from "../../utils/persian";
import { DarkModalShell } from "../DarkModalShell";
import { SystemTagChips } from "../SystemTagChips";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  CloseIcon,
  FolderIcon,
  FolderOpenIcon,
  PlusIcon,
  SearchIcon,
  ShieldLockIcon,
} from "../WorkspaceIcons";
import {
  ADMIN_TBODY_ROW_CLASS,
  ADMIN_TD_CLASS,
  ADMIN_TH_CLASS,
  ADMIN_THEAD_ROW_CLASS,
  AdminEmptyState,
  AdminErrorAlert,
  AdminNoticeBanner,
  AdminSkeletonRows,
  AdminTableShell,
  EffectivePermissionBadge,
  RequestStatusBadge,
} from "./AdminUiPrimitives";
import { SuperAdminRecycleBinSection } from "./SuperAdminRecycleBinSection";

export interface SuperAdminGovernanceTabProps {
  client: ArchiveApiClient;
  folders: readonly (FolderResponse | FolderTreeNodeResponse)[];
  groups: readonly GroupResponse[];
  requests: readonly FolderRequestResponse[];
  documents: readonly DocumentResponse[];
  parentLoading: boolean;
  onRefreshParent: () => Promise<void>;
  onUnauthorized?: (persianMessage?: string) => void;
}

/**
 * Super Admin Tab 4 — «پوشه‌ها، مجوزها و درخواست‌ها» (`T023`, `Q3 = A`).
 *
 * Preserves 100% of `v0.1.0` Super Admin governance flows in calm dark RTL surfaces:
 * - Direct folder create/rename/move (`DarkModalShell`, sole orange CTA `+ ایجاد پوشه مستقیم`).
 * - Group-to-folder `READ` / `WRITE` permission list, grant/update, and revoke.
 * - Pending folder creation requests review queue (approve with optional adjusted name / reject).
 * - Single-document move (`PATCH /admin/documents/{id}/move`) with automatic ancestor retagging.
 */
export const SuperAdminGovernanceTab: React.FC<SuperAdminGovernanceTabProps> = ({
  client,
  folders,
  groups,
  requests,
  documents,
  parentLoading,
  onRefreshParent,
  onUnauthorized,
}) => {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<boolean>(false);

  // Create Folder Modal (`DarkModalShell`)
  const [showCreateFolderModal, setShowCreateFolderModal] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>("");
  const [newFolderParentId, setNewFolderParentId] = useState<string>("");
  const [createFolderBusy, setCreateFolderBusy] = useState<boolean>(false);
  const [createFolderError, setCreateFolderError] = useState<string | null>(null);

  // Edit / Move Folder Modal (`DarkModalShell`)
  const [editingFolder, setEditingFolder] = useState<FolderTreeNode | null>(null);
  const [editFolderName, setEditFolderName] = useState<string>("");
  const [editFolderParentId, setEditFolderParentId] = useState<string>("");
  const [editFolderBusy, setEditFolderBusy] = useState<boolean>(false);
  const [editFolderError, setEditFolderError] = useState<string | null>(null);

  // Hierarchical folder tree expand/collapse & search filter (Slice 9)
  const [folderSearchQuery, setFolderSearchQuery] = useState<string>("");
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<Set<string>>(() => new Set());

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

  const excludedEditParentIds = useMemo(() => {
    if (!editingFolder) {
      return new Set<string>();
    }
    return collectSubtreeFolderIds(treeNodes, editingFolder.id);
  }, [editingFolder, treeNodes]);

  const selectedCreateParent = newFolderParentId
    ? (foldersById.get(newFolderParentId) ?? null)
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

  // Group-to-Folder Permission state
  const [permFolderId, setPermFolderId] = useState<string>(treeNodes[0]?.id ?? "");
  const [permGroupId, setPermGroupId] = useState<string>("");
  const [permLevel, setPermLevel] = useState<PermissionLevel>("READ");
  const [folderPermissions, setFolderPermissions] = useState<FolderPermissionResponse[]>([]);
  const [permsLoading, setPermsLoading] = useState<boolean>(false);

  // Request review inline inputs keyed by request id
  const [adjustedNames, setAdjustedNames] = useState<Record<string, string>>({});
  const [decisionReasons, setDecisionReasons] = useState<Record<string, string>>({});

  // Single-document move state
  const [moveDocId, setMoveDocId] = useState<string>("");
  const [moveTargetFolderId, setMoveTargetFolderId] = useState<string>("");

  const permGuardRef = useRef(createRequestSequenceGuard());

  useEffect(() => {
    setPermFolderId((prev) => {
      if (prev && treeNodes.some((f) => f.id === prev)) return prev;
      return treeNodes[0]?.id ?? "";
    });
  }, [treeNodes]);

  const groupsById = useMemo(() => {
    const map = new Map<string, GroupResponse>();
    for (const g of groups) {
      map.set(g.id, g);
    }
    return map;
  }, [groups]);

  const loadFolderPermissions = useCallback(async () => {
    if (!permFolderId || typeof client.listFolderPermissions !== "function") {
      setFolderPermissions([]);
      return;
    }
    const seq = permGuardRef.current.next();
    setPermsLoading(true);
    try {
      const res = await client.listFolderPermissions(permFolderId);
      if (!permGuardRef.current.isLatest(seq)) return;
      setFolderPermissions(res.items);
    } catch (err) {
      if (!permGuardRef.current.isLatest(seq)) return;
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در بارگذاری مجوزهای پوشه."));
    } finally {
      if (permGuardRef.current.isLatest(seq)) {
        setPermsLoading(false);
      }
    }
  }, [client, onUnauthorized, permFolderId]);

  useEffect(() => {
    void loadFolderPermissions();
  }, [loadFolderPermissions]);

  const handleCreateFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createFolderBusy) return;
    setCreateFolderError(null);
    setNotice(null);

    const cleanedName = newFolderName.trim();
    if (!cleanedName) {
      setCreateFolderError("وارد کردن نام پوشه الزامی است.");
      return;
    }

    setCreateFolderBusy(true);
    try {
      await client.createFolderDirect({
        name: cleanedName,
        parent_id: newFolderParentId || null,
      });
      setShowCreateFolderModal(false);
      setNewFolderName("");
      setNewFolderParentId("");
      setNotice("پوشه جدید با موفقیت ایجاد شد.");
      await onRefreshParent();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        setShowCreateFolderModal(false);
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setCreateFolderError(formatSafeAdminError(err, "خطا در ایجاد پوشه."));
    } finally {
      setCreateFolderBusy(false);
    }
  };

  const handleEditFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFolder || editFolderBusy) return;
    setEditFolderError(null);
    setNotice(null);

    const cleanedName = editFolderName.trim();
    if (!cleanedName) {
      setEditFolderError("نام پوشه نمی‌تواند خالی باشد.");
      return;
    }

    setEditFolderBusy(true);
    try {
      await client.updateFolder(editingFolder.id, {
        name: cleanedName,
        parent_id: editFolderParentId || null,
      });
      setEditingFolder(null);
      setNotice("ساختار و نام پوشه با موفقیت به‌روزرسانی شد.");
      await onRefreshParent();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        setEditingFolder(null);
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setEditFolderError(formatSafeAdminError(err, "خطا در ویرایش پوشه."));
    } finally {
      setEditFolderBusy(false);
    }
  };

  const handleGrantPermission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permFolderId || !permGroupId || actionBusy) return;
    setError(null);
    setNotice(null);
    setActionBusy(true);
    try {
      await client.setFolderPermission(permFolderId, permGroupId, permLevel);
      setNotice("مجوز دسترسی گروه روی پوشه ثبت شد.");
      await loadFolderPermissions();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در ثبت مجوز پوشه."));
    } finally {
      setActionBusy(false);
    }
  };

  const handleRevokePermission = async (groupId: string) => {
    if (!permFolderId || actionBusy) return;
    setError(null);
    setNotice(null);
    setActionBusy(true);
    try {
      await client.revokeFolderPermission(permFolderId, groupId);
      setNotice("مجوز گروه روی پوشه انتخاب‌شده لغو شد.");
      await loadFolderPermissions();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در لغو مجوز پوشه."));
    } finally {
      setActionBusy(false);
    }
  };

  const handleApproveRequest = async (req: FolderRequestResponse) => {
    if (actionBusy) return;
    setError(null);
    setNotice(null);
    setActionBusy(true);
    try {
      await client.approveFolderRequest(req.id, {
        approved_name: adjustedNames[req.id]?.trim() || null,
        decision_reason: decisionReasons[req.id]?.trim() || null,
      });
      setNotice("درخواست پوشه تأیید و زیرپوشه ایجاد شد.");
      await onRefreshParent();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در تأیید درخواست ایجاد پوشه."));
    } finally {
      setActionBusy(false);
    }
  };

  const handleRejectRequest = async (req: FolderRequestResponse) => {
    if (actionBusy) return;
    setError(null);
    setNotice(null);
    setActionBusy(true);
    try {
      await client.rejectFolderRequest(req.id, {
        decision_reason: decisionReasons[req.id]?.trim() || "رد توسط مدیر ارشد",
      });
      setNotice("درخواست ایجاد پوشه رد شد.");
      await onRefreshParent();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در رد درخواست ایجاد پوشه."));
    } finally {
      setActionBusy(false);
    }
  };

  const handleMoveDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveDocId || !moveTargetFolderId || actionBusy) return;
    setError(null);
    setNotice(null);
    setActionBusy(true);
    try {
      await client.moveDocument(moveDocId, moveTargetFolderId);
      setMoveDocId("");
      setMoveTargetFolderId("");
      setNotice("سند منتقل و برچسب‌های سیستمی آن به‌صورت خودکار بازمحاسبه شد.");
      await onRefreshParent();
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در انتقال سند."));
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div data-testid="super-admin-governance-tab" className="min-w-0 space-y-5">
      {/* Header Bar + Sole Orange #F26513 Primary CTA for Tab 4 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-4 py-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]">
            حاکمیت ساختار پوشه‌ها، مجوزهای گروهی (READ / WRITE)، صف درخواست‌ها و انتقال سند
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--vault-workspace-text-muted)]">
            تغییر ساختار پوشه‌ها و انتقال اسناد به‌صورت تراکنشی برچسب‌های سیستمی نیاکان را به‌روزرسانی می‌کند.
          </p>
        </div>

        <button
          type="button"
          data-primary-cta="true"
          onClick={() => {
            setNewFolderName("");
            setNewFolderParentId("");
            setCreateFolderError(null);
            setShowCreateFolderModal(true);
          }}
          className="vault-cta-orange inline-flex h-[36px] shrink-0 items-center gap-1.5 rounded-[10px] px-3.5 text-[12px] font-bold text-[var(--vault-workspace-text-primary)] transition vault-focus-ring"
        >
          <PlusIcon className="h-3.5 w-3.5 shrink-0" />
          <span>+ ایجاد پوشه مستقیم</span>
        </button>
      </div>

      {error && <AdminErrorAlert message={error} />}
      {notice && <AdminNoticeBanner message={notice} />}

      {/* Grid: Group-to-Folder Permissions + Single-Document Move */}
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Group-to-Folder Permissions Card */}
        <section
          aria-label="مدیریت مجوز گروه‌ها روی پوشه‌ها"
          className="flex min-w-0 flex-col gap-3 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-4 lg:col-span-7"
        >
          <div className="flex items-center gap-2 border-b border-[var(--vault-border-divider)] pb-2.5">
            <ShieldLockIcon className="h-4 w-4 shrink-0 text-[var(--vault-semantic-info)]" />
            <h2 className="text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
              تخصیص و لغو مجوز گروه روی پوشه
            </h2>
          </div>

          <form onSubmit={handleGrantPermission} className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <select
              aria-label="انتخاب پوشه برای مجوز"
              value={permFolderId}
              onChange={(e) => setPermFolderId(e.target.value)}
              className="h-[36px] rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2.5 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            >
              <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                انتخاب پوشه...
              </option>
              {treeNodes.map((f) => (
                <option key={f.id} value={f.id} className="bg-[#151A23] text-[#F1F5F9]">
                  {formatFolderOptionLabel(f)}
                </option>
              ))}
            </select>

            <select
              aria-label="انتخاب گروه برای مجوز"
              value={permGroupId}
              onChange={(e) => setPermGroupId(e.target.value)}
              className="h-[36px] rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2.5 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            >
              <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                انتخاب گروه...
              </option>
              {groups.map((g) => (
                <option key={g.id} value={g.id} className="bg-[#151A23] text-[#F1F5F9]">
                  {g.name}
                </option>
              ))}
            </select>

            <div className="flex gap-2">
              <select
                aria-label="سطح مجوز گروه"
                value={permLevel}
                onChange={(e) => setPermLevel(e.target.value as PermissionLevel)}
                className="h-[36px] flex-1 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2.5 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
              >
                <option value="READ" className="bg-[#151A23] text-[#F1F5F9]">
                  خواندن (READ)
                </option>
                <option value="WRITE" className="bg-[#151A23] text-[#F1F5F9]">
                  نوشتن (WRITE)
                </option>
              </select>

              <button
                type="submit"
                disabled={!permFolderId || !permGroupId || actionBusy}
                className="h-[36px] shrink-0 rounded-[8px] border border-[#38BDF8]/30 bg-[var(--vault-semantic-info-tint)] px-3 text-[12px] font-semibold text-[var(--vault-semantic-info)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 vault-focus-ring"
              >
                ثبت مجوز
              </button>
            </div>
          </form>

          {permsLoading ? (
            <AdminSkeletonRows rows={2} label="در حال بارگذاری مجوزهای پوشه..." />
          ) : folderPermissions.length === 0 ? (
            <p className="rounded-[8px] border border-dashed border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3 py-3 text-center text-[11px] text-[var(--vault-workspace-text-muted)]">
              مجوز صریحی برای این پوشه ثبت نشده است (سیاست Default Deny برقرار است).
            </p>
          ) : (
            <ul className="space-y-1.5" aria-label="فهرست مجوزهای ثبت‌شده پوشه">
              {folderPermissions.map((grant) => {
                const grpName = groupsById.get(grant.group_id)?.name ?? grant.group_id.slice(0, 8);
                return (
                  <li
                    key={grant.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-[12px] font-medium text-[var(--vault-workspace-text-primary)]">
                        {grpName}
                      </span>
                      <EffectivePermissionBadge permission={grant.permission_level} />
                    </div>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleRevokePermission(grant.group_id)}
                      className="rounded-[7px] border border-[#EF4444]/30 bg-[var(--vault-semantic-danger-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-semantic-danger)] transition hover:opacity-90 disabled:opacity-45 vault-focus-ring"
                    >
                      لغو مجوز
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Single-Document Move Card */}
        <section
          aria-label="انتقال سند و بازبرچسب‌گذاری"
          className="flex min-w-0 flex-col gap-3 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-4 lg:col-span-5"
        >
          <div className="flex items-center gap-2 border-b border-[var(--vault-border-divider)] pb-2.5">
            <FolderIcon className="h-4 w-4 shrink-0 text-[var(--vault-workspace-text-secondary)]" />
            <h2 className="text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
              انتقال سند و بازبرچسب‌گذاری سیستمی
            </h2>
          </div>

          <form onSubmit={handleMoveDocument} className="space-y-2.5">
            <select
              aria-label="انتخاب سند برای انتقال"
              value={moveDocId}
              onChange={(e) => setMoveDocId(e.target.value)}
              className="h-[36px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2.5 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            >
              <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                انتخاب سند...
              </option>
              {documents.map((d) => (
                <option key={d.id} value={d.id} className="bg-[#151A23] text-[#F1F5F9]">
                  {d.document_number} — {d.document_source}
                </option>
              ))}
            </select>

            <select
              aria-label="انتخاب پوشه مقصد سند"
              value={moveTargetFolderId}
              onChange={(e) => setMoveTargetFolderId(e.target.value)}
              className="h-[36px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2.5 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            >
              <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                انتخاب پوشه مقصد...
              </option>
              {treeNodes.map((f) => (
                <option key={f.id} value={f.id} className="bg-[#151A23] text-[#F1F5F9]">
                  {formatFolderOptionLabel(f)}
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={!moveDocId || !moveTargetFolderId || actionBusy}
              className="w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3 py-2 text-[12px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:bg-[var(--vault-surface-active-pill)] disabled:cursor-not-allowed disabled:opacity-45 vault-focus-ring"
            >
              انتقال سند
            </button>
          </form>
        </section>
      </div>

      {/* Pending Folder Requests Queue */}
      <section aria-label="صف درخواست‌های ایجاد پوشه" className="min-w-0 space-y-2.5">
        <h2 className="text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
          صف بررسی درخواست‌های ایجاد پوشه
        </h2>

        {parentLoading ? (
          <AdminSkeletonRows rows={3} label="در حال بارگذاری درخواست‌های پوشه..." />
        ) : requests.length === 0 ? (
          <AdminEmptyState title="درخواستی برای بررسی وجود ندارد." />
        ) : (
          <AdminTableShell ariaLabel="صف درخواست‌های ایجاد پوشه">
            <thead>
              <tr className={ADMIN_THEAD_ROW_CLASS}>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  نام پیشنهادی
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  وضعیت
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  بررسی و اقدام مدیر ارشد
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
                        <span className="block font-semibold">{req.proposed_name}</span>
                        <span
                          title={parentPathLabel}
                          className="block max-w-[260px] truncate text-[11px] text-[var(--vault-workspace-text-muted)]"
                        >
                          والد: {parentPathLabel}
                        </span>
                      </div>
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <RequestStatusBadge status={req.status} />
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      {req.status === "PENDING" ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            aria-label={`نام اصلاح‌شده برای ${req.proposed_name}`}
                            placeholder="نام اصلاح‌شده (اختیاری)"
                            value={adjustedNames[req.id] ?? ""}
                            onChange={(e) =>
                              setAdjustedNames((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                            className="h-[32px] rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 text-[11px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
                          />
                          <input
                            type="text"
                            aria-label={`دلیل تصمیم برای ${req.proposed_name}`}
                            placeholder="توضیح / دلیل رد"
                            value={decisionReasons[req.id] ?? ""}
                            onChange={(e) =>
                              setDecisionReasons((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                            className="h-[32px] rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 text-[11px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
                          />
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleApproveRequest(req)}
                            className="rounded-[7px] border border-[#22C55E]/30 bg-[var(--vault-semantic-success-tint)] px-3 py-1 text-[11px] font-semibold text-[var(--vault-semantic-success)] transition hover:opacity-90 disabled:opacity-45 vault-focus-ring"
                          >
                            تأیید
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleRejectRequest(req)}
                            className="rounded-[7px] border border-[#EF4444]/30 bg-[var(--vault-semantic-danger-tint)] px-3 py-1 text-[11px] font-semibold text-[var(--vault-semantic-danger)] transition hover:opacity-90 disabled:opacity-45 vault-focus-ring"
                          >
                            رد
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[var(--vault-workspace-text-secondary)]">
                          {req.approved_name ?? req.decision_reason ?? "—"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </AdminTableShell>
        )}
      </section>

      {/* Folders Directory Hierarchical Tree Table (Slice 9) */}
      <section aria-label="فهرست پوشه‌های سامانه" className="min-w-0 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
              فهرست پوشه‌های سامانه
            </h2>
            {treeNodes.length > 0 && (
              <span className="tabular-cell rounded-full border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--vault-workspace-text-muted)]">
                {toPersianDigits(treeNodes.length)} پوشه
              </span>
            )}
          </div>

          {treeNodes.length > 0 && (
            <div className="relative flex w-full min-w-0 items-center sm:w-[260px]">
              <SearchIcon className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[var(--vault-workspace-text-muted)]" />
              <input
                type="text"
                aria-label="جست‌وجو در درخت پوشه‌های سامانه"
                placeholder="جست‌وجوی نام یا مسیر پوشه..."
                value={folderSearchQuery}
                onChange={(e) => setFolderSearchQuery(e.target.value)}
                className="h-[34px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] pr-8 pl-8 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
              />
              {folderSearchQuery && (
                <button
                  type="button"
                  aria-label="پاک کردن جست‌وجوی پوشه‌ها"
                  onClick={() => setFolderSearchQuery("")}
                  className="absolute left-2 inline-flex h-5 w-5 items-center justify-center rounded text-[var(--vault-workspace-text-muted)] transition hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                >
                  <CloseIcon className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {parentLoading ? (
          <AdminSkeletonRows rows={3} label="در حال بارگذاری پوشه‌ها..." />
        ) : treeNodes.length === 0 ? (
          <AdminEmptyState title="پوشه‌ای در سامانه ثبت نشده است." />
        ) : displayedTreeNodes.length === 0 ? (
          <AdminEmptyState title="پوشه‌ای مطابق عبارت جست‌وجو یافت نشد." />
        ) : (
          <AdminTableShell ariaLabel="جدول پوشه‌های سامانه">
            <thead>
              <tr className={ADMIN_THEAD_ROW_CLASS}>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  نام پوشه
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  برچسب‌های سیستمی
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  شناسه کوتاه
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  عملیات
                </th>
              </tr>
            </thead>
            <tbody>
              {displayedTreeNodes.map((folder) => {
                const hasChildren = folder.child_count > 0;
                const isCollapsed = !isFolderSearching && collapsedFolderIds.has(folder.id);
                const fullPath = formatFolderHierarchyPath(folder);
                const indentPx = computeClampedIndentPx(folder.depth, false);

                return (
                  <tr key={folder.id} className={ADMIN_TBODY_ROW_CLASS}>
                    <td className={ADMIN_TD_CLASS}>
                      <div
                        className="flex min-w-0 items-center gap-1.5"
                        style={{ paddingRight: `${indentPx}px` }}
                      >
                        {hasChildren ? (
                          <button
                            type="button"
                            aria-expanded={!isCollapsed}
                            aria-label={isCollapsed ? "باز کردن زیرپوشه‌ها" : "بستن زیرپوشه‌ها"}
                            onClick={() => toggleFolderCollapse(folder.id)}
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                          >
                            {isCollapsed ? (
                              <ChevronLeftIcon className="h-3 w-3" />
                            ) : (
                              <ChevronDownIcon className="h-3 w-3" />
                            )}
                          </button>
                        ) : (
                          <span aria-hidden="true" className="inline-block h-5 w-5 shrink-0" />
                        )}
                        {hasChildren && !isCollapsed ? (
                          <FolderOpenIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-semantic-info)]" />
                        ) : (
                          <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-workspace-text-muted)]" />
                        )}
                        <span
                          title={fullPath}
                          className="max-w-[240px] truncate font-semibold text-[var(--vault-workspace-text-primary)]"
                        >
                          {folder.name}
                        </span>
                        {folder.depth > 0 && (
                          <span className="tabular-cell shrink-0 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--vault-workspace-text-muted)]">
                            لایه {toPersianDigits(folder.depth + 1)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <SystemTagChips tags={folder.system_tags} variant="dark" />
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <span
                        dir="ltr"
                        title={folder.id}
                        className="tabular-cell font-mono text-[11px] text-[var(--vault-workspace-text-muted)]"
                      >
                        {folder.id.slice(0, 8)}
                      </span>
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setNewFolderName("");
                            setNewFolderParentId(folder.id);
                            setCreateFolderError(null);
                            setShowCreateFolderModal(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-[7px] border border-[#38BDF8]/30 bg-[var(--vault-semantic-info-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-semantic-info)] transition hover:opacity-90 vault-focus-ring"
                        >
                          <PlusIcon className="h-3 w-3 shrink-0" />
                          <span>+ زیرپوشه</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFolder(folder);
                            setEditFolderName(folder.name);
                            setEditFolderParentId(folder.parent_id ?? "");
                            setEditFolderError(null);
                          }}
                          className="rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                        >
                          ویرایش / جابه‌جایی
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </AdminTableShell>
        )}
      </section>

      {/* Slice 7 Super-Admin-Only Recycle Bin Subsection (`Q2 = A`, Tab 4 final block) */}
      <SuperAdminRecycleBinSection
        client={client}
        onRefreshParent={onRefreshParent}
        onUnauthorized={onUnauthorized}
      />

      {/* Create Direct Folder Modal (`DarkModalShell`) */}
      {showCreateFolderModal && (
        <DarkModalShell
          ariaLabel="ایجاد مستقیم پوشه"
          title="ایجاد مستقیم پوشه"
          headerIcon={<FolderIcon className="h-4 w-4" />}
          busy={createFolderBusy}
          submitLabel="ایجاد پوشه"
          submittingLabel="در حال ایجاد پوشه..."
          onSubmit={handleCreateFolderSubmit}
          onClose={() => {
            if (!createFolderBusy) setShowCreateFolderModal(false);
          }}
          testId="create-folder-modal"
        >
          {createFolderError && <AdminErrorAlert message={createFolderError} />}

          <div className="space-y-1.5">
            <label
              htmlFor="sa-create-folder-name"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              نام پوشه *
            </label>
            <input
              id="sa-create-folder-name"
              type="text"
              placeholder="مثلاً: اسناد قراردادهای ۱۴۰۴"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="sa-create-folder-parent"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              پوشه والد (اختیاری — سطح ریشه)
            </label>
            <select
              id="sa-create-folder-parent"
              value={newFolderParentId}
              onChange={(e) => setNewFolderParentId(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            >
              <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                سطح ریشه (Root)
              </option>
              {treeNodes.map((f) => (
                <option key={f.id} value={f.id} className="bg-[#151A23] text-[#F1F5F9]">
                  {formatFolderOptionLabel(f)}
                </option>
              ))}
            </select>
            <p
              data-testid="sa-create-folder-parent-preview"
              className="truncate rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-1.5 text-[11px] text-[var(--vault-workspace-text-secondary)]"
              title={
                selectedCreateParent
                  ? formatFolderHierarchyPath(selectedCreateParent)
                  : "سطح ریشه (Root)"
              }
            >
              مسیر مقصد:{" "}
              <strong className="font-semibold text-[var(--vault-workspace-text-primary)]">
                {selectedCreateParent
                  ? formatFolderHierarchyPath(selectedCreateParent)
                  : "سطح ریشه (Root)"}
              </strong>
            </p>
          </div>
        </DarkModalShell>
      )}

      {/* Rename / Move Folder Modal (`DarkModalShell`) */}
      {editingFolder && (
        <DarkModalShell
          ariaLabel={`ویرایش پوشه ${editingFolder.name}`}
          title="ویرایش نام و موقعیت پوشه"
          headerIcon={<FolderIcon className="h-4 w-4" />}
          busy={editFolderBusy}
          submitLabel="ذخیره تغییرات پوشه"
          submittingLabel="در حال ذخیره..."
          onSubmit={handleEditFolderSubmit}
          onClose={() => {
            if (!editFolderBusy) setEditingFolder(null);
          }}
          testId="edit-folder-modal"
        >
          {editFolderError && <AdminErrorAlert message={editFolderError} />}

          <div className="space-y-1.5">
            <label
              htmlFor="sa-edit-folder-name"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              نام پوشه *
            </label>
            <input
              id="sa-edit-folder-name"
              type="text"
              value={editFolderName}
              onChange={(e) => setEditFolderName(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="sa-edit-folder-parent"
              className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              پوشه والد جدید
            </label>
            <select
              id="sa-edit-folder-parent"
              value={editFolderParentId}
              onChange={(e) => setEditFolderParentId(e.target.value)}
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            >
              <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                سطح ریشه (Root)
              </option>
              {treeNodes
                .filter((f) => !excludedEditParentIds.has(f.id))
                .map((f) => (
                  <option key={f.id} value={f.id} className="bg-[#151A23] text-[#F1F5F9]">
                    {formatFolderOptionLabel(f)}
                  </option>
                ))}
            </select>
          </div>
        </DarkModalShell>
      )}
    </div>
  );
};
