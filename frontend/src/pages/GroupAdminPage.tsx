import React, { useCallback, useEffect, useState } from "react";

import {
  ApiClientError,
  type ArchiveApiClient,
  type AuditLogResponse,
  type DocumentResponse,
  type FolderRequestResponse,
  type FolderResponse,
  type GroupMemberResponse,
  type MeResponse,
} from "../api/client";
import { ClassificationBadge } from "../components/ClassificationBadge";
import { SystemTagChips } from "../components/SystemTagChips";
import { TabularDataGrid, type TableColumn } from "../components/TabularDataGrid";
import { formatJalaliDateTimeFromIso } from "../utils/jalali";

interface GroupAdminPageProps {
  client: ArchiveApiClient;
  me: MeResponse;
}

const REQUEST_STATUS_LABELS: Record<string, string> = {
  PENDING: "در انتظار بررسی",
  APPROVED: "تأیید شده",
  REJECTED: "رد شده",
};

/**
 * Group Admin panel (`T063`):
 * - Strictly view-only own-group member list (zero member mutation controls).
 * - Folder creation request submission (strictly inside authorized non-root folders) & status table.
 * - Group-scoped activity report and document metadata tables.
 */
export const GroupAdminPage: React.FC<GroupAdminPageProps> = ({ client, me }) => {
  const administeredGroups = me.groups.filter((g) => g.is_group_admin);
  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    administeredGroups[0]?.id ?? me.administered_group_ids[0] ?? "",
  );
  const [activeTab, setActiveTab] = useState<"members" | "requests" | "activity">("requests");

  const [members, setMembers] = useState<GroupMemberResponse[]>([]);
  const [requests, setRequests] = useState<FolderRequestResponse[]>([]);
  const [folders, setFolders] = useState<FolderResponse[]>([]);
  const [activityLogs, setActivityLogs] = useState<AuditLogResponse[]>([]);
  const [groupDocs, setGroupDocs] = useState<DocumentResponse[]>([]);

  const [parentFolderId, setParentFolderId] = useState("");
  const [proposedName, setProposedName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!selectedGroupId) return;
    setLoading(true);
    setError(null);
    try {
      const [memberRes, reqRes, folderRes] = await Promise.all([
        client.listGroupAdminMembers(selectedGroupId),
        client.listFolderRequests({ page: 1, page_size: 50 }),
        client.listFolders({ page: 1, page_size: 100 }),
      ]);
      setMembers(memberRes.items);
      setRequests(reqRes.items.filter((r) => r.group_id === selectedGroupId));
      setFolders(folderRes.items);
      if (!parentFolderId && folderRes.items.length > 0) {
        setParentFolderId(folderRes.items[0].id);
      }

      if (activeTab === "activity") {
        try {
          const [actRes, docsRes] = await Promise.all([
            client.listGroupAdminActivity(selectedGroupId, { page: 1, page_size: 20 }),
            client.listGroupAdminDocuments(selectedGroupId, { page: 1, page_size: 20 }),
          ]);
          setActivityLogs(actRes.items);
          setGroupDocs(docsRes.items);
        } catch (subErr) {
          if (subErr instanceof ApiClientError && subErr.status === 404) {
            setActivityLogs([]);
            setGroupDocs([]);
          } else {
            throw subErr;
          }
        }
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.persianMessage : "خطا در بارگذاری پنل مدیر گروه.",
      );
    } finally {
      setLoading(false);
    }
  }, [client, selectedGroupId, activeTab, parentFolderId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!selectedGroupId || !parentFolderId || !proposedName.trim()) {
      setError("انتخاب پوشه والد مجاز و وارد کردن نام پیشنهادی الزامی است.");
      return;
    }
    try {
      await client.submitFolderRequest({
        group_id: selectedGroupId,
        parent_folder_id: parentFolderId,
        proposed_name: proposedName.trim(),
      });
      setProposedName("");
      setNotice("درخواست ایجاد پوشه برای بررسی مدیر ارشد ثبت شد.");
      await loadData();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.persianMessage : "خطا در ثبت درخواست ایجاد پوشه.",
      );
    }
  };

  if (!selectedGroupId) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        شما به عنوان مدیر هیچ گروهی تعیین نشده‌اید.
      </div>
    );
  }

  const memberColumns: TableColumn<GroupMemberResponse>[] = [
    { key: "username", header: "نام کاربری", render: (m) => m.username },
    { key: "display", header: "نام نمایشی", render: (m) => m.display_name },
    {
      key: "role",
      header: "نقش در گروه",
      render: (m) => (m.is_group_admin ? "مدیر گروه" : "عضو گروه"),
    },
    {
      key: "assigned",
      header: "تاریخ عضویت (شمسی)",
      render: (m) => (
        <span dir="ltr" className="tabular-cell text-xs">
          {formatJalaliDateTimeFromIso(m.assigned_at, { persianDigits: true })}
        </span>
      ),
    },
  ];

  const requestColumns: TableColumn<FolderRequestResponse>[] = [
    { key: "proposed", header: "نام پیشنهادی", render: (r) => r.proposed_name },
    {
      key: "approved",
      header: "نام نهایی تأییدشده",
      render: (r) => r.approved_name ?? "—",
    },
    {
      key: "status",
      header: "وضعیت",
      render: (r) => REQUEST_STATUS_LABELS[r.status] ?? r.status,
    },
    {
      key: "reason",
      header: "توضیح / دلیل تصمیم",
      render: (r) => r.decision_reason ?? "—",
    },
  ];

  const activityColumns: TableColumn<AuditLogResponse>[] = [
    {
      key: "time",
      header: "زمان (شمسی)",
      render: (a) => (
        <span dir="ltr" className="tabular-cell text-xs">
          {formatJalaliDateTimeFromIso(a.occurred_at, { persianDigits: true })}
        </span>
      ),
    },
    { key: "actor", header: "کنشگر", render: (a) => a.actor_subject },
    { key: "action", header: "رویداد", render: (a) => a.action_type },
    { key: "outcome", header: "نتیجه", render: (a) => a.outcome },
  ];

  const docColumns: TableColumn<DocumentResponse>[] = [
    { key: "num", header: "شماره سند", render: (d) => d.document_number },
    { key: "src", header: "مرجع", render: (d) => d.document_source },
    {
      key: "cls",
      header: "طبقه‌بندی",
      render: (d) => <ClassificationBadge level={d.classification_level} />,
    },
    {
      key: "tags",
      header: "برچسب‌های سیستمی",
      render: (d) => <SystemTagChips tags={d.system_tags} />,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h1 className="text-lg font-bold text-slate-900">پنل مدیر گروه</h1>
          <p className="text-xs text-slate-500">
            مشاهده فقط‌خواندنی اعضا، ثبت درخواست زیرپوشه زیر پوشه‌های مجاز گروه و گزارش محدود به گروه
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="ga-group-select" className="text-xs font-medium text-slate-600">
            گروه تحت مدیریت:
          </label>
          <select
            id="ga-group-select"
            value={selectedGroupId}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            {administeredGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["requests", "درخواست‌های ایجاد پوشه"],
            ["members", "اعضای گروه (فقط‌خواندنی)"],
            ["activity", "گزارش فعالیت و اسناد گروه"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              activeTab === key
                ? "bg-indigo-600 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {activeTab === "requests" && (
        <div className="space-y-4">
          <form
            onSubmit={handleSubmitRequest}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3"
          >
            <div>
              <label htmlFor="req-parent-folder" className="mb-1 block text-xs font-medium text-slate-600">
                پوشه والد مجاز (غیرریشه) *
              </label>
              <select
                id="req-parent-folder"
                required
                value={parentFolderId}
                onChange={(e) => setParentFolderId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">انتخاب پوشه والد...</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="req-proposed-name" className="mb-1 block text-xs font-medium text-slate-600">
                نام پیشنهادی زیرپوشه *
              </label>
              <input
                id="req-proposed-name"
                type="text"
                required
                value={proposedName}
                onChange={(e) => setProposedName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                ارسال درخواست ایجاد پوشه
              </button>
            </div>
          </form>

          <TabularDataGrid
            ariaLabel="جدول وضعیت درخواست‌های ایجاد پوشه"
            columns={requestColumns}
            rows={requests}
            rowKey={(r) => r.id}
            loading={loading}
            emptyMessage="درخواستی برای این گروه ثبت نشده است."
          />
        </div>
      )}

      {activeTab === "members" && (
        <TabularDataGrid
          ariaLabel="جدول اعضای گروه (فقط‌خواندنی)"
          columns={memberColumns}
          rows={members}
          rowKey={(m) => m.user_id}
          loading={loading}
          emptyMessage="عضوی در این گروه ثبت نشده است."
        />
      )}

      {activeTab === "activity" && (
        <div className="space-y-4">
          <TabularDataGrid
            ariaLabel="گزارش فعالیت محدود به گروه"
            columns={activityColumns}
            rows={activityLogs}
            rowKey={(a) => a.id}
            loading={loading}
            emptyMessage="رویداد فعالیتی برای نمایش در دسترس نیست."
          />
          <TabularDataGrid
            ariaLabel="فهرست فراداده اسناد گروه"
            columns={docColumns}
            rows={groupDocs}
            rowKey={(d) => d.id}
            loading={loading}
            emptyMessage="سندی برای نمایش در محدوده گروه یافت نشد."
          />
        </div>
      )}
    </div>
  );
};
