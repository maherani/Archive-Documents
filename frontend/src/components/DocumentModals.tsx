import React, { useState } from "react";

import {
  ApiClientError,
  type ClassificationLevel,
  type DocumentMetadataUpdateInput,
  type DocumentResponse,
  type DocumentUploadInput,
  type DocumentVersionResponse,
  type FolderResponse,
  type MeResponse,
} from "../api/client";
import { deriveDocumentFolderPath } from "../utils/inspectorFormatters";
import { parseJalaliDate } from "../utils/jalali";
import { toPersianDigits } from "../utils/persian";
import { ClassificationSelect } from "./ClassificationBadge";
import { DocumentInspectorDrawer, type InspectorTab } from "./DocumentInspectorDrawer";
import { SystemTagChips } from "./SystemTagChips";

interface UploadDocumentModalProps {
  folderId?: string;
  folderName?: string;
  /** Optional list of authorized WRITE/ADMIN folders used when upload is initiated at vault root (`FR-007`). */
  writableFolders?: readonly FolderResponse[];
  onClose: () => void;
  onSubmit: (input: DocumentUploadInput) => Promise<void>;
}

export const UploadDocumentModal: React.FC<UploadDocumentModalProps> = ({
  folderId,
  folderName,
  writableFolders,
  onClose,
  onSubmit,
}) => {
  const isFolderSelectionMode = !folderId && Boolean(writableFolders && writableFolders.length > 0);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(
    () => folderId ?? writableFolders?.[0]?.id ?? "",
  );
  const [file, setFile] = useState<File | null>(null);
  const [documentNumber, setDocumentNumber] = useState("");
  const [documentDate, setDocumentDate] = useState("1403/01/01");
  const [documentSource, setDocumentSource] = useState("");
  const [classificationLevel, setClassificationLevel] = useState<ClassificationLevel>("INTERNAL");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resolvedFolderId = folderId ?? selectedFolderId;
  const resolvedFolderName =
    folderName ??
    writableFolders?.find((f) => f.id === resolvedFolderId)?.name ??
    "انتخاب پوشه مجاز";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!resolvedFolderId) {
      setError("انتخاب پوشه مقصد مجاز الزامی است.");
      return;
    }
    if (!file) {
      setError("انتخاب فایل الزامی است.");
      return;
    }
    if (!documentNumber.trim()) {
      setError("وارد کردن شماره سند الزامی است.");
      return;
    }
    if (!documentSource.trim()) {
      setError("وارد کردن مرجع / مبدا سند الزامی است.");
      return;
    }
    const parsedDate = parseJalaliDate(documentDate);
    if (!parsedDate) {
      setError("تاریخ سند شمسی نامعتبر است (قالب صحیح: YYYY/MM/DD و رعایت سال کبیسه).");
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        folder_id: resolvedFolderId,
        file,
        document_number: documentNumber.trim(),
        document_date: parsedDate.formatted,
        document_date_calendar: "jalali",
        document_source: documentSource.trim(),
        classification_level: classificationLevel,
        description: description.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.persianMessage : "خطا در بارگذاری سند.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="بارگذاری سند جدید"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 text-slate-900"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">بارگذاری سند جدید</h2>
            <p className="text-xs text-slate-500">پوشه مقصد: {resolvedFolderName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
          >
            بستن
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="space-y-3">
          {isFolderSelectionMode && writableFolders && (
            <div>
              <label
                htmlFor="upload-destination-folder"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                پوشه مقصد *
              </label>
              <select
                id="upload-destination-folder"
                required
                value={selectedFolderId}
                onChange={(e) => setSelectedFolderId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {writableFolders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="upload-file" className="mb-1 block text-xs font-medium text-slate-700">
              فایل سند *
            </label>
            <input
              id="upload-file"
              type="file"
              required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 p-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="upload-doc-number"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                شماره سند *
              </label>
              <input
                id="upload-doc-number"
                type="text"
                required
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="upload-doc-date"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                تاریخ سند (شمسی) *
              </label>
              <input
                id="upload-doc-date"
                type="text"
                dir="ltr"
                required
                placeholder="1403/06/15"
                value={documentDate}
                onChange={(e) => setDocumentDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="upload-doc-source"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                مرجع / مبدا سند *
              </label>
              <input
                id="upload-doc-source"
                type="text"
                required
                value={documentSource}
                onChange={(e) => setDocumentSource(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="upload-doc-classification"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                سطح طبقه‌بندی (اطلاع‌رسانی) *
              </label>
              <ClassificationSelect
                id="upload-doc-classification"
                required
                value={classificationLevel}
                onChange={(v) => {
                  if (v) setClassificationLevel(v);
                }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="upload-doc-desc" className="mb-1 block text-xs font-medium text-slate-700">
              توضیحات (اختیاری)
            </label>
            <textarea
              id="upload-doc-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? "در حال بارگذاری..." : "ثبت و بارگذاری"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface MetadataEditModalProps {
  document: DocumentResponse;
  onClose: () => void;
  onSubmit: (documentId: string, payload: DocumentMetadataUpdateInput) => Promise<void>;
}

export const MetadataEditModal: React.FC<MetadataEditModalProps> = ({
  document,
  onClose,
  onSubmit,
}) => {
  const [documentNumber, setDocumentNumber] = useState(document.document_number);
  const [documentDate, setDocumentDate] = useState(document.document_date_jalali);
  const [documentSource, setDocumentSource] = useState(document.document_source);
  const [classificationLevel, setClassificationLevel] = useState<ClassificationLevel>(
    document.classification_level,
  );
  const [description, setDescription] = useState(document.description ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedDate = parseJalaliDate(documentDate);
    if (!parsedDate) {
      setError("تاریخ سند شمسی نامعتبر است.");
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(document.id, {
        document_number: documentNumber.trim(),
        document_date: parsedDate.formatted,
        document_date_calendar: "jalali",
        document_source: documentSource.trim(),
        classification_level: classificationLevel,
        description: description.trim() || null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.persianMessage : "خطا در ویرایش فراداده.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ویرایش فراداده سند"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
          <h2 className="text-lg font-bold text-slate-900">ویرایش فراداده سند</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
          >
            بستن
          </button>
        </div>

        <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="mb-1 text-xs font-medium text-slate-600">
            برچسب‌های سیستمی (قفل‌شده و غیرقابل ویرایش دستی):
          </div>
          <SystemTagChips tags={document.system_tags} />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-doc-number" className="mb-1 block text-xs font-medium text-slate-700">
                شماره سند
              </label>
              <input
                id="edit-doc-number"
                type="text"
                required
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-doc-date" className="mb-1 block text-xs font-medium text-slate-700">
                تاریخ سند (شمسی)
              </label>
              <input
                id="edit-doc-date"
                type="text"
                dir="ltr"
                required
                value={documentDate}
                onChange={(e) => setDocumentDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-doc-source" className="mb-1 block text-xs font-medium text-slate-700">
                مرجع / مبدا سند
              </label>
              <input
                id="edit-doc-source"
                type="text"
                required
                value={documentSource}
                onChange={(e) => setDocumentSource(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-doc-class" className="mb-1 block text-xs font-medium text-slate-700">
                سطح طبقه‌بندی
              </label>
              <ClassificationSelect
                id="edit-doc-class"
                required
                value={classificationLevel}
                onChange={(v) => {
                  if (v) setClassificationLevel(v);
                }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-doc-desc" className="mb-1 block text-xs font-medium text-slate-700">
              توضیحات
            </label>
            <textarea
              id="edit-doc-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? "در حال ذخیره..." : "ذخیره تغییرات"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface NewVersionModalProps {
  document: DocumentResponse;
  onClose: () => void;
  onSubmit: (documentId: string, file: File, expectedVersion: number) => Promise<void>;
  onRefreshRequested?: () => Promise<void>;
}

export const NewVersionModal: React.FC<NewVersionModalProps> = ({
  document,
  onClose,
  onSubmit,
  onRefreshRequested,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [conflictError, setConflictError] = useState<ApiClientError | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConflictError(null);
    if (!file) {
      setError("انتخاب فایل نسخه جدید الزامی است.");
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(document.id, file, document.current_version_number);
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409 && err.code === "VERSION_CONFLICT") {
        setConflictError(err);
      } else {
        setError(err instanceof ApiClientError ? err.persianMessage : "خطا در ثبت نسخه جدید.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ثبت نسخه جدید سند"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">ثبت نسخه جدید تغییرناپذیر</h2>
            <p className="text-xs text-slate-500">
              شماره سند: {document.document_number} — نسخه مورد انتظار (expected_version):{" "}
              <span className="font-semibold text-slate-800">
                {toPersianDigits(document.current_version_number)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
          >
            بستن
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="new-version-file" className="mb-1 block text-xs font-medium text-slate-700">
              فایل نسخه جدید *
            </label>
            <input
              id="new-version-file"
              type="file"
              required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 p-2 text-sm"
            />
          </div>

          {conflictError && (
            <div
              role="alert"
              className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
            >
              <p className="font-semibold">تعارض نسخه هم‌زمان (VERSION_CONFLICT)</p>
              <p>{conflictError.persianMessage}</p>
              {onRefreshRequested && (
                <button
                  type="button"
                  onClick={async () => {
                    await onRefreshRequested();
                    onClose();
                  }}
                  className="rounded-md bg-amber-700 px-3 py-1 text-xs font-medium text-white hover:bg-amber-800"
                >
                  بارگذاری مجدد فهرست اسناد
                </button>
              )}
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? "در حال ثبت..." : "ثبت نسخه جدید"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const LEGACY_FALLBACK_ME: MeResponse = {
  user: {
    id: "",
    external_subject: "",
    username: "",
    display_name: "",
    email: null,
    is_super_admin: false,
    is_active: true,
    created_at: "",
  },
  groups: [],
  administered_group_ids: [],
};

export interface VersionHistoryDrawerProps {
  document: DocumentResponse;
  versions: readonly DocumentVersionResponse[];
  loading: boolean;
  onClose: () => void;
  onDownloadVersion: (documentId: string, versionId: string) => Promise<void>;
  me?: MeResponse;
}

/**
 * Backward-compatible adapter delegating legacy `VersionHistoryDrawer` imports
 * to the Slice 3 dark two-tab `DocumentInspectorDrawer` in `"versions"` mode.
 */
export const VersionHistoryDrawer: React.FC<VersionHistoryDrawerProps> = ({
  document,
  versions,
  loading,
  onClose,
  onDownloadVersion,
  me = LEGACY_FALLBACK_ME,
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>("versions");

  return (
    <DocumentInspectorDrawer
      document={document}
      me={me}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      versions={versions}
      versionsLoading={loading}
      versionsError={null}
      onRetryVersions={() => {}}
      folderPath={deriveDocumentFolderPath(document, [])}
      downloadingTarget={null}
      actionError={null}
      actionSuccess={null}
      onClose={onClose}
      onDownloadCurrent={(docId) => onDownloadVersion(docId, document.latest_version_id)}
      onDownloadVersion={onDownloadVersion}
    />
  );
};
