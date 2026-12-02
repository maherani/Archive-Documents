import React, { useCallback, useEffect, useState } from "react";

import {
  ApiClientError,
  type ArchiveApiClient,
  type AuditLogResponse,
  type DocumentResponse,
  type FolderRequestResponse,
  type FolderResponse,
  type GroupResponse,
  type PermissionLevel,
  type UserResponse,
} from "../api/client";
import { SystemTagChips } from "../components/SystemTagChips";
import { TabularDataGrid, type TableColumn } from "../components/TabularDataGrid";
import { formatJalaliDateTimeFromIso } from "../utils/jalali";

interface SuperAdminPageProps {
  client: ArchiveApiClient;
}

/**
 * Super Admin governance panel (`T064`):
 * - Users, Groups, Memberships & Group Admin assignment
 * - Direct Folder create / rename / move, Single-Document move, and Group-to-Folder READ/WRITE grants
 * - Folder creation request approval (with optional adjusted name) & rejection queue
 * - Global immutable Audit Log viewer
 */
export const SuperAdminPage: React.FC<SuperAdminPageProps> = ({ client }) => {
  const [section, setSection] = useState<"users" | "folders" | "requests" | "audit">("users");
  const [users, setUsers] = useState<UserResponse[]>([]);
  const [groups, setGroups] = useState<GroupResponse[]>([]);
  const [folders, setFolders] = useState<FolderResponse[]>([]);
  const [documents, setDocuments] = useState<DocumentResponse[]>([]);
  const [requests, setRequests] = useState<FolderRequestResponse[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // User & Group form states
  const [extSub, setExtSub] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [groupName, setGroupName] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");

  // Folder, Permission & Document Move form states
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderParentId, setNewFolderParentId] = useState("");
  const [permFolderId, setPermFolderId] = useState("");
  const [permGroupId, setPermGroupId] = useState("");
  const [permLevel, setPermLevel] = useState<PermissionLevel>("READ");
  const [moveDocId, setMoveDocId] = useState("");
  const [moveTargetFolderId, setMoveTargetFolderId] = useState("");

  // Request review inputs keyed by request id
  const [adjustedNames, setAdjustedNames] = useState<Record<string, string>>({});
  const [decisionReasons, setDecisionReasons] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, gRes, fRes, rRes, dRes] = await Promise.all([
        client.listUsers({ page: 1, page_size: 100 }),
        client.listGroups({ page: 1, page_size: 100 }),
        client.listFolders({ page: 1, page_size: 100 }),
        client.listFolderRequests({ page: 1, page_size: 100 }),
        client.searchDocuments({ page: 1, page_size: 50 }),
      ]);
      setUsers(uRes.items);
      setGroups(gRes.items);
      setFolders(fRes.items);
      setRequests(rRes.items);
      setDocuments(dRes.items);

      if (section === "audit") {
        try {
          const auditRes = await client.listAdminAuditLogs({ page: 1, page_size: 30 });
          setAuditLogs(auditRes.items);
        } catch (auditErr) {
          if (auditErr instanceof ApiClientError && auditErr.status === 404) {
            setAuditLogs([]);
          } else {
            throw auditErr;
          }
        }
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.persianMessage : "خطا در بارگذاری پنل مدیر ارشد.",
      );
    } finally {
      setLoading(false);
    }
  }, [client, section]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const runAction = async (fn: () => Promise<void>, successText: string) => {
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(successText);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.persianMessage : "خطا در اجرای عملیات.");
    }
  };

  const userColumns: TableColumn<UserResponse>[] = [
    { key: "username", header: "نام کاربری", render: (u) => u.username },
    { key: "display", header: "نام نمایشی", render: (u) => u.display_name },
    { key: "subject", header: "شناسه OIDC", render: (u) => u.external_subject },
    {
      key: "role",
      header: "نقش",
      render: (u) => (u.is_super_admin ? "مدیر ارشد" : "کاربر"),
    },
  ];

  const folderColumns: TableColumn<FolderResponse>[] = [
    { key: "name", header: "نام پوشه", render: (f) => f.name },
    {
      key: "tags",
      header: "برچسب‌های سیستمی",
      render: (f) => <SystemTagChips tags={f.system_tags} />,
    },
    { key: "id", header: "شناسه", render: (f) => <span className="font-mono text-xs">{f.id.slice(0, 8)}</span> },
  ];

  const requestColumns: TableColumn<FolderRequestResponse>[] = [
    { key: "proposed", header: "نام پیشنهادی", render: (r) => r.proposed_name },
    { key: "status", header: "وضعیت", render: (r) => r.status },
    {
      key: "review",
      header: "بررسی و اقدام مدیر ارشد",
      render: (r) =>
        r.status === "PENDING" ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="نام اصلاح‌شده (اختیاری)"
              value={adjustedNames[r.id] ?? ""}
              onChange={(e) => setAdjustedNames((prev) => ({ ...prev, [r.id]: e.target.value }))}
              className="rounded-md border border-slate-300 px-2 py-1 text-xs"
            />
            <input
              type="text"
              placeholder="توضیح / دلیل رد"
              value={decisionReasons[r.id] ?? ""}
              onChange={(e) =>
                setDecisionReasons((prev) => ({ ...prev, [r.id]: e.target.value }))
              }
              className="rounded-md border border-slate-300 px-2 py-1 text-xs"
            />
            <button
              type="button"
              onClick={() =>
                void runAction(
                  async () => {
                    await client.approveFolderRequest(r.id, {
                      approved_name: adjustedNames[r.id]?.trim() || null,
                      decision_reason: decisionReasons[r.id]?.trim() || null,
                    });
                  },
                  "درخواست پوشه تأیید و ایجاد شد.",
                )
              }
              className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
            >
              تأیید
            </button>
            <button
              type="button"
              onClick={() =>
                void runAction(
                  async () => {
                    await client.rejectFolderRequest(r.id, {
                      decision_reason: decisionReasons[r.id]?.trim() || "رد توسط مدیر ارشد",
                    });
                  },
                  "درخواست پوشه رد شد.",
                )
              }
              className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700"
            >
              رد
            </button>
          </div>
        ) : (
          <span className="text-xs text-slate-500">{r.approved_name ?? r.decision_reason ?? "—"}</span>
        ),
    },
  ];

  const auditColumns: TableColumn<AuditLogResponse>[] = [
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
    { key: "path", header: "مسیر", render: (a) => a.access_path },
    { key: "outcome", header: "نتیجه", render: (a) => a.outcome },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">پنل مدیریت ارشد سامانه (Super Admin)</h1>
        <p className="text-xs text-slate-500">
          مدیریت کاربران و گروه‌ها، ساختار پوشه‌ها، صف تأیید درخواست‌ها، مجوزهای Read/Write، انتقال سند و گزارش ممیزی
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["users", "کاربران و گروه‌ها"],
            ["folders", "پوشه‌ها، مجوزها و انتقال سند"],
            ["requests", "صف تأیید درخواست پوشه"],
            ["audit", "گزارش ممیزی کل سامانه"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              section === key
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

      {section === "users" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(async () => {
                  await client.createUser({
                    external_subject: extSub.trim(),
                    username: username.trim(),
                    display_name: displayName.trim(),
                  });
                  setExtSub("");
                  setUsername("");
                  setDisplayName("");
                }, "کاربر جدید ایجاد شد.");
              }}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <h2 className="text-sm font-bold text-slate-800">ایجاد کاربر جدید</h2>
              <input
                type="text"
                required
                placeholder="شناسه بیرونی (OIDC sub)"
                value={extSub}
                onChange={(e) => setExtSub(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="نام کاربری"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="نام نمایشی"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                ثبت کاربر
              </button>
            </form>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-sm font-bold text-slate-800">ایجاد گروه و مدیریت اعضا / مدیر گروه</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(async () => {
                    await client.createGroup({ name: groupName.trim() });
                    setGroupName("");
                  }, "گروه جدید ایجاد شد.");
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  required
                  placeholder="نام گروه جدید"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
                >
                  ایجاد گروه
                </button>
              </form>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  aria-label="انتخاب گروه"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">انتخاب گروه...</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="انتخاب کاربر"
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">انتخاب کاربر...</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.display_name} ({u.username})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!selectedGroupId || !selectedUserId}
                  onClick={() =>
                    void runAction(
                      async () => {
                        await client.addGroupMember(selectedGroupId, selectedUserId);
                      },
                      "کاربر به گروه اضافه شد.",
                    )
                  }
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 disabled:opacity-40"
                >
                  افزودن عضو
                </button>
                <button
                  type="button"
                  disabled={!selectedGroupId || !selectedUserId}
                  onClick={() =>
                    void runAction(
                      async () => {
                        await client.assignGroupAdmin(selectedGroupId, selectedUserId);
                      },
                      "مدیر گروه تعیین شد.",
                    )
                  }
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 disabled:opacity-40"
                >
                  انتصاب مدیر گروه
                </button>
              </div>
            </div>
          </div>

          <TabularDataGrid
            ariaLabel="جدول کاربران سامانه"
            columns={userColumns}
            rows={users}
            rowKey={(u) => u.id}
            loading={loading}
          />
        </div>
      )}

      {section === "folders" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(async () => {
                  await client.createFolderDirect({
                    name: newFolderName.trim(),
                    parent_id: newFolderParentId || null,
                  });
                  setNewFolderName("");
                }, "پوشه جدید ایجاد شد.");
              }}
              className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <h2 className="text-sm font-bold text-slate-800">ایجاد مستقیم پوشه</h2>
              <input
                type="text"
                required
                placeholder="نام پوشه"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={newFolderParentId}
                onChange={(e) => setNewFolderParentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">سطح ریشه (Root)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white"
              >
                ایجاد پوشه
              </button>
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!permFolderId || !permGroupId) return;
                void runAction(async () => {
                  await client.setFolderPermission(permFolderId, permGroupId, permLevel);
                }, "مجوز دسترسی گروه به پوشه ثبت شد.");
              }}
              className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <h2 className="text-sm font-bold text-slate-800">تخصیص مجوز گروه به پوشه</h2>
              <select
                required
                value={permFolderId}
                onChange={(e) => setPermFolderId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">انتخاب پوشه...</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <select
                required
                value={permGroupId}
                onChange={(e) => setPermGroupId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">انتخاب گروه...</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <select
                value={permLevel}
                onChange={(e) => setPermLevel(e.target.value as PermissionLevel)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="READ">خواندن (READ)</option>
                <option value="WRITE">نوشتن (WRITE)</option>
              </select>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white"
              >
                ثبت مجوز
              </button>
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!moveDocId || !moveTargetFolderId) return;
                void runAction(async () => {
                  await client.moveDocument(moveDocId, moveTargetFolderId);
                }, "سند منتقل و برچسب‌های سیستمی آن بازمحاسبه شد.");
              }}
              className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <h2 className="text-sm font-bold text-slate-800">انتقال سند و بازبرچسب‌گذاری</h2>
              <select
                required
                value={moveDocId}
                onChange={(e) => setMoveDocId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">انتخاب سند...</option>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.document_number} — {d.document_source}
                  </option>
                ))}
              </select>
              <select
                required
                value={moveTargetFolderId}
                onChange={(e) => setMoveTargetFolderId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">پوشه مقصد...</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white"
              >
                انتقال سند
              </button>
            </form>
          </div>

          <TabularDataGrid
            ariaLabel="جدول پوشه‌های ریشه"
            columns={folderColumns}
            rows={folders}
            rowKey={(f) => f.id}
            loading={loading}
          />
        </div>
      )}

      {section === "requests" && (
        <TabularDataGrid
          ariaLabel="صف درخواست‌های ایجاد پوشه"
          columns={requestColumns}
          rows={requests}
          rowKey={(r) => r.id}
          loading={loading}
          emptyMessage="درخواستی برای بررسی وجود ندارد."
        />
      )}

      {section === "audit" && (
        <TabularDataGrid
          ariaLabel="گزارش ممیزی کل سامانه"
          columns={auditColumns}
          rows={auditLogs}
          rowKey={(a) => a.id}
          loading={loading}
          emptyMessage="رکورد ممیزی برای نمایش در دسترس نیست."
        />
      )}
    </div>
  );
};
