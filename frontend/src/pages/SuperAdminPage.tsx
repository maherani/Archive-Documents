import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  type ArchiveApiClient,
  type DocumentResponse,
  type FolderRequestResponse,
  type FolderResponse,
  type FolderTreeNodeResponse,
  type GroupResponse,
  type UserResponse,
} from "../api/client";
import {
  AdminErrorAlert,
  AdminKpiCard,
  AdminPanelHeader,
  AdminSemanticBadge,
  AdminUnderlineTabs,
  type AdminUnderlineTabItem,
} from "../components/admin/AdminUiPrimitives";
import { SuperAdminAuditTab } from "../components/admin/SuperAdminAuditTab";
import { SuperAdminGovernanceTab } from "../components/admin/SuperAdminGovernanceTab";
import { SuperAdminGroupsTab } from "../components/admin/SuperAdminGroupsTab";
import { SuperAdminUsersTab } from "../components/admin/SuperAdminUsersTab";
import {
  createRequestSequenceGuard,
  formatSafeAdminError,
  isUnauthorizedError,
} from "../utils/adminPanelHelpers";

export interface SuperAdminPageProps {
  client: ArchiveApiClient;
  onUnauthorized?: (persianMessage?: string) => void;
}

type SuperAdminTabId = "users" | "groups" | "audit" | "governance";

/**
 * Dark RTL Super Admin governance panel (`Slice 5 — Q3 = A`).
 *
 * - Preserves exact heading «پنل مدیریت ارشد سامانه (Super Admin)» for locked regression tests.
 * - Four dark `Underline` tabs:
 *   1. «کاربران سامانه» (`SuperAdminUsersTab`)
 *   2. «گروه‌ها و اعضا» (`SuperAdminGroupsTab` — `R1`–`R4` & `Q2 = A`, zero move/transfer flows)
 *   3. «گزارش‌های ممیزی» (`SuperAdminAuditTab` — strictly Append-Only, zero delete/edit controls)
 *   4. «پوشه‌ها، مجوزها و درخواست‌ها» (`SuperAdminGovernanceTab` — full `v0.1.0` governance)
 * - Enforces monotonic stale-response protection, defensive partial-mock guards, and `401` clearing.
 */
export const SuperAdminPage: React.FC<SuperAdminPageProps> = ({
  client,
  onUnauthorized,
}) => {
  const [activeTab, setActiveTab] = useState<SuperAdminTabId>("users");
  const [users, setUsers] = useState<UserResponse[]>([]);
  const [groups, setGroups] = useState<GroupResponse[]>([]);
  const [folders, setFolders] = useState<Array<FolderResponse | FolderTreeNodeResponse>>([]);
  const [requests, setRequests] = useState<FolderRequestResponse[]>([]);
  const [documents, setDocuments] = useState<DocumentResponse[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadGuardRef = useRef(createRequestSequenceGuard());

  const loadSharedData = useCallback(async () => {
    const seq = loadGuardRef.current.next();
    setLoading(true);
    setError(null);
    try {
      const emptyPage = {
        items: [],
        pagination: { page: 1, page_size: 100, total_items: 0, total_pages: 0 },
      };
      const [uRes, gRes, fRes, rRes, dRes] = await Promise.all([
        typeof client.listUsers === "function"
          ? client.listUsers({ page: 1, page_size: 100 })
          : Promise.resolve(emptyPage),
        typeof client.listGroups === "function"
          ? client.listGroups({ page: 1, page_size: 100 })
          : Promise.resolve(emptyPage),
        typeof client.listAdminFolderTree === "function"
          ? client.listAdminFolderTree()
          : typeof client.listFolders === "function"
            ? client.listFolders({ page: 1, page_size: 100 })
            : Promise.resolve(emptyPage),
        typeof client.listFolderRequests === "function"
          ? client.listFolderRequests({ page: 1, page_size: 100 })
          : Promise.resolve(emptyPage),
        typeof client.searchDocuments === "function"
          ? client.searchDocuments({ page: 1, page_size: 50 })
          : Promise.resolve(emptyPage),
      ]);

      if (!loadGuardRef.current.isLatest(seq)) return;

      setUsers(uRes.items);
      setGroups(gRes.items);
      setFolders(fRes.items);
      setRequests(rRes.items);
      setDocuments(dRes.items);
    } catch (err) {
      if (!loadGuardRef.current.isLatest(seq)) return;
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در بارگذاری اطلاعات پنل مدیر ارشد."));
    } finally {
      if (loadGuardRef.current.isLatest(seq)) {
        setLoading(false);
      }
    }
  }, [client, onUnauthorized]);

  useEffect(() => {
    void loadSharedData();
  }, [loadSharedData]);

  const pendingRequestsCount = useMemo(
    () => requests.filter((r) => r.status === "PENDING").length,
    [requests],
  );

  const tabs: readonly AdminUnderlineTabItem<SuperAdminTabId>[] = useMemo(
    () => [
      { id: "users", label: "کاربران سامانه", count: users.length },
      { id: "groups", label: "گروه‌ها و اعضا", count: groups.length },
      { id: "audit", label: "گزارش‌های ممیزی" },
      { id: "governance", label: "پوشه‌ها، مجوزها و درخواست‌ها", count: pendingRequestsCount },
    ],
    [groups.length, pendingRequestsCount, users.length],
  );

  return (
    <div data-testid="super-admin-panel" className="min-w-0 space-y-4">
      <AdminPanelHeader
        title="پنل مدیریت ارشد سامانه (Super Admin)"
        subtitle="حاکمیت کاربران سازمانی، گروه‌ها و عضویت‌های مستقل (۰ تا N)، گزارش ممیزی تغییرناپذیر و ساختار پوشه‌ها و مجوزها"
        badge={<AdminSemanticBadge label="دسترسی ارشد سامانه" tone="info" />}
      />

      {/* Compact Dark KPI Overview Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AdminKpiCard
          label="کاربران سامانه"
          value={users.length}
          hint="شناسه‌های سازمانی ثبت‌شده"
          tone="info"
        />
        <AdminKpiCard
          label="گروه‌های کاری"
          value={groups.length}
          hint="حداکثر یک مدیر گروه برای هر کاربر"
          tone="neutral"
        />
        <AdminKpiCard
          label="پوشه‌های بایگانی"
          value={folders.length}
          hint="درخت ساختار و برچسب‌های سیستمی"
          tone="success"
        />
        <AdminKpiCard
          label="درخواست‌های در انتظار"
          value={pendingRequestsCount}
          hint="صف تأیید ایجاد زیرپوشه"
          tone={pendingRequestsCount > 0 ? "warning" : "neutral"}
        />
      </div>

      {/* Four-Tab Dark Underline Navigation (`Q3 = A`) */}
      <AdminUnderlineTabs
        ariaLabel="تب‌های پنل مدیریت ارشد سامانه"
        tabs={tabs}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {error && <AdminErrorAlert message={error} onRetry={() => void loadSharedData()} />}

      {activeTab === "users" && (
        <SuperAdminUsersTab
          client={client}
          groups={groups}
          onRefreshParent={loadSharedData}
          onUnauthorized={onUnauthorized}
        />
      )}

      {activeTab === "groups" && (
        <SuperAdminGroupsTab
          client={client}
          groups={groups}
          allUsers={users}
          parentLoading={loading}
          onRefreshParent={loadSharedData}
          onUnauthorized={onUnauthorized}
        />
      )}

      {activeTab === "audit" && (
        <SuperAdminAuditTab client={client} onUnauthorized={onUnauthorized} />
      )}

      {activeTab === "governance" && (
        <SuperAdminGovernanceTab
          client={client}
          folders={folders}
          groups={groups}
          requests={requests}
          documents={documents}
          parentLoading={loading}
          onRefreshParent={loadSharedData}
          onUnauthorized={onUnauthorized}
        />
      )}
    </div>
  );
};
