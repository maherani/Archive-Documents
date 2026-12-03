import React, { useCallback, useEffect, useState } from "react";

import {
  ApiClientError,
  type ArchiveApiClient,
  type ClassificationLevel,
  type DocumentMetadataUpdateInput,
  type DocumentResponse,
  type DocumentUploadInput,
  type DocumentVersionResponse,
  type FolderResponse,
  type MeResponse,
  type PaginationMeta,
} from "../api/client";
import { ClassificationBadge, ClassificationSelect } from "../components/ClassificationBadge";
import {
  MetadataEditModal,
  NewVersionModal,
  UploadDocumentModal,
  VersionHistoryDrawer,
} from "../components/DocumentModals";
import { JalaliDateRangePicker } from "../components/JalaliDateRangePicker";
import { SystemTagChips } from "../components/SystemTagChips";
import { TabularDataGrid, type TableColumn } from "../components/TabularDataGrid";
import {
  formatJalaliDateFromIso,
  type JalaliRangeValidation,
  validateJalaliDateRange,
} from "../utils/jalali";
import { normalizeFa, normalizeTagList, toPersianDigits } from "../utils/persian";

interface VaultPanelPageProps {
  client: ArchiveApiClient;
  me: MeResponse;
}

const PERMISSION_LABELS: Record<string, string> = {
  READ: "خواندن",
  WRITE: "نوشتن",
  ADMIN: "مدیر ارشد",
};

export const VaultPanelPage: React.FC<VaultPanelPageProps> = ({ client, me }) => {
  // Folder explorer state
  const [breadcrumbs, setBreadcrumbs] = useState<FolderResponse[]>([]);
  const [folders, setFolders] = useState<FolderResponse[]>([]);
  const [folderPagination, setFolderPagination] = useState<PaginationMeta | undefined>();
  const [foldersLoading, setFoldersLoading] = useState(false);

  // Document search & filter state
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [docNumberFilter, setDocNumberFilter] = useState("");
  const [docSourceFilter, setDocSourceFilter] = useState("");
  const [classificationFilter, setClassificationFilter] = useState<ClassificationLevel | "">("");
  const [descriptionFilter, setDescriptionFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [includeSubfolders, setIncludeSubfolders] = useState(true);
  const [docPage, setDocPage] = useState(1);

  const [documents, setDocuments] = useState<DocumentResponse[]>([]);
  const [docPagination, setDocPagination] = useState<PaginationMeta | undefined>();
  const [docsLoading, setDocsLoading] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Active modals & drawers
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<DocumentResponse | null>(null);
  const [versioningDoc, setVersioningDoc] = useState<DocumentResponse | null>(null);
  const [historyDoc, setHistoryDoc] = useState<DocumentResponse | null>(null);
  const [historyVersions, setHistoryVersions] = useState<DocumentVersionResponse[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const activeFolder = breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1] : null;
  const canUploadInActiveFolder =
    activeFolder !== null &&
    (activeFolder.effective_permission === "WRITE" ||
      activeFolder.effective_permission === "ADMIN");

  const loadFolders = useCallback(
    async (parentId?: string, page = 1) => {
      setFoldersLoading(true);
      try {
        const res = await client.listFolders({ parent_id: parentId, page, page_size: 20 });
        setFolders(res.items);
        setFolderPagination(res.pagination);
      } catch (err) {
        setBannerError(
          err instanceof ApiClientError ? err.persianMessage : "خطا در دریافت فهرست پوشه‌ها.",
        );
      } finally {
        setFoldersLoading(false);
      }
    },
    [client],
  );

  const loadDocuments = useCallback(
    async (overrides?: {
      page?: number;
      folderId?: string;
      tags?: string[];
      reset?: boolean;
    }) => {
      const targetPage = overrides?.page ?? docPage;
      const targetFolderId =
        overrides && "folderId" in overrides ? overrides.folderId : activeFolder?.id;
      const targetTags = overrides?.tags ?? selectedTags;
      const useEmptyFilters = overrides?.reset === true;

      const rangeCheck: JalaliRangeValidation = useEmptyFilters
        ? { ok: true }
        : validateJalaliDateRange(dateFrom, dateTo);
      if (!rangeCheck.ok) {
        setBannerError(rangeCheck.error);
        return;
      }

      setBannerError(null);
      setDocsLoading(true);
      try {
        const res = await client.searchDocuments({
          folder_id: targetFolderId,
          include_subfolders: includeSubfolders,
          tags: useEmptyFilters ? undefined : normalizeTagList(targetTags),
          document_number: useEmptyFilters ? undefined : docNumberFilter,
          document_source: useEmptyFilters ? undefined : docSourceFilter,
          classification_level: useEmptyFilters ? undefined : classificationFilter,
          description: useEmptyFilters ? undefined : descriptionFilter,
          document_date_from: useEmptyFilters ? undefined : rangeCheck.fromFormatted,
          document_date_to: useEmptyFilters ? undefined : rangeCheck.toFormatted,
          date_calendar: "jalali",
          page: targetPage,
          page_size: 20,
        });
        setDocuments(res.items);
        setDocPagination(res.pagination);
        setDocPage(targetPage);
      } catch (err) {
        setBannerError(
          err instanceof ApiClientError ? err.persianMessage : "خطا در جست‌وجوی اسناد.",
        );
      } finally {
        setDocsLoading(false);
      }
    },
    [
      client,
      docPage,
      activeFolder?.id,
      selectedTags,
      dateFrom,
      dateTo,
      includeSubfolders,
      docNumberFilter,
      docSourceFilter,
      classificationFilter,
      descriptionFilter,
    ],
  );

  useEffect(() => {
    void loadFolders(activeFolder?.id, 1);
    void loadDocuments({ page: 1, folderId: activeFolder?.id });
    // Intentionally triggers when entering/exiting a folder
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFolder?.id]);

  const handleAddTag = (rawTag: string) => {
    const norm = normalizeFa(rawTag);
    if (!norm) return;
    if (!selectedTags.some((t) => normalizeFa(t) === norm)) {
      const updated = [...selectedTags, rawTag.trim()];
      setSelectedTags(updated);
      setTagInput("");
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setSelectedTags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const pendingTags = tagInput.trim()
      ? [...selectedTags, tagInput.trim()]
      : selectedTags;
    if (tagInput.trim()) {
      setSelectedTags(pendingTags);
      setTagInput("");
    }
    void loadDocuments({ page: 1, tags: pendingTags });
  };

  const handleClearFilters = () => {
    setSelectedTags([]);
    setTagInput("");
    setDocNumberFilter("");
    setDocSourceFilter("");
    setClassificationFilter("");
    setDescriptionFilter("");
    setDateFrom("");
    setDateTo("");
    setIncludeSubfolders(true);
    void loadDocuments({ page: 1, tags: [], reset: true });
  };

  const handleOpenHistory = async (doc: DocumentResponse) => {
    setHistoryDoc(doc);
    setHistoryLoading(true);
    setHistoryVersions([]);
    try {
      const res = await client.listDocumentVersions(doc.id);
      setHistoryVersions(res.items);
    } catch (err) {
      setBannerError(
        err instanceof ApiClientError ? err.persianMessage : "خطا در دریافت تاریخچه نسخه‌ها.",
      );
      setHistoryDoc(null);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleDownload = async (documentId: string, versionId?: string) => {
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const result = await client.downloadDocument(documentId, versionId);
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setBannerSuccess(`فایل «${result.filename}» پس از راستی‌آزمایی SHA-256 آماده دانلود شد.`);
    } catch (err) {
      setBannerError(
        err instanceof ApiClientError ? err.persianMessage : "خطا در دانلود فایل.",
      );
    }
  };

  const handleUploadSubmit = async (input: DocumentUploadInput) => {
    await client.uploadDocument(input);
    setBannerSuccess("سند جدید با موفقیت بارگذاری و برچسب‌گذاری شد.");
    await loadDocuments({ page: 1 });
  };

  const handleMetadataEditSubmit = async (
    documentId: string,
    payload: DocumentMetadataUpdateInput,
  ) => {
    await client.updateDocumentMetadata(documentId, payload);
    setBannerSuccess("فراداده سند با موفقیت به‌روزرسانی شد.");
    await loadDocuments({ page: docPage });
  };

  const handleNewVersionSubmit = async (
    documentId: string,
    file: File,
    expectedVersion: number,
  ) => {
    await client.uploadDocumentVersion(documentId, { file, expected_version: expectedVersion });
    setBannerSuccess("نسخه جدید تغییرناپذیر با موفقیت ثبت شد.");
    await loadDocuments({ page: docPage });
  };

  const folderColumns: TableColumn<FolderResponse>[] = [
    {
      key: "name",
      header: "نام پوشه",
      render: (folder) => (
        <button
          type="button"
          onClick={() => setBreadcrumbs((prev) => [...prev, folder])}
          className="font-semibold text-indigo-700 hover:underline"
        >
          📁 {folder.name}
        </button>
      ),
    },
    {
      key: "tags",
      header: "برچسب‌های سیستمی نیاکان",
      render: (folder) => (
        <SystemTagChips
          tags={folder.system_tags}
          onSelectTag={(tag) => handleAddTag(tag)}
        />
      ),
    },
    {
      key: "perm",
      header: "دسترسی مؤثر",
      render: (folder) => (
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
          {PERMISSION_LABELS[folder.effective_permission] ?? folder.effective_permission}
        </span>
      ),
    },
  ];

  const documentColumns: TableColumn<DocumentResponse>[] = [
    {
      key: "number",
      header: "شماره سند",
      render: (doc) => (
        <div>
          <div className="font-semibold text-slate-900">{doc.document_number}</div>
          {doc.description && (
            <div className="mt-0.5 max-w-xs truncate text-xs text-slate-500">
              {doc.description}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "date",
      header: "تاریخ سند (شمسی)",
      render: (doc) => (
        <span className="tabular-cell text-xs font-medium text-slate-800" dir="ltr">
          {toPersianDigits(doc.document_date_jalali || formatJalaliDateFromIso(doc.document_date))}
        </span>
      ),
    },
    {
      key: "source",
      header: "مرجع / مبدا",
      render: (doc) => <span className="text-slate-800">{doc.document_source}</span>,
    },
    {
      key: "classification",
      header: "طبقه‌بندی",
      render: (doc) => <ClassificationBadge level={doc.classification_level} />,
    },
    {
      key: "tags",
      header: "برچسب‌های سیستمی (قفل‌شده)",
      render: (doc) => (
        <SystemTagChips
          tags={doc.system_tags}
          onSelectTag={(tag) => handleAddTag(tag)}
          emptyText="—"
        />
      ),
    },
    {
      key: "version",
      header: "نسخه",
      render: (doc) => (
        <span className="tabular-cell rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-800">
          v{toPersianDigits(doc.current_version_number)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "عملیات",
      render: (doc) => {
        const canWrite =
          doc.effective_permission === "WRITE" || doc.effective_permission === "ADMIN";
        const canEditMetadata =
          me.user.is_super_admin || (doc.uploaded_by === me.user.id && canWrite);
        return (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => void handleDownload(doc.id)}
              className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
            >
              دانلود
            </button>
            <button
              type="button"
              onClick={() => void handleOpenHistory(doc)}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              نسخه‌ها
            </button>
            {canWrite && (
              <button
                type="button"
                onClick={() => setVersioningDoc(doc)}
                className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
              >
                نسخه جدید
              </button>
            )}
            {canEditMetadata && (
              <button
                type="button"
                onClick={() => setEditingDoc(doc)}
                className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
              >
                ویرایش فراداده
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      {bannerError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {bannerError}
        </div>
      )}
      {bannerSuccess && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {bannerSuccess}
        </div>
      )}

      {/* Folder Explorer Section */}
      <section className="space-y-3" aria-label="مرورگر پوشه‌های مجاز">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <button
              type="button"
              onClick={() => setBreadcrumbs([])}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              ریشه پوشه‌های مجاز
            </button>
            {breadcrumbs.map((crumb, index) => (
              <React.Fragment key={crumb.id}>
                <span className="text-slate-400">/</span>
                <button
                  type="button"
                  onClick={() => setBreadcrumbs(breadcrumbs.slice(0, index + 1))}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50"
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            ))}
          </div>

          {canUploadInActiveFolder && activeFolder && (
            <button
              type="button"
              onClick={() => setShowUploadModal(true)}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              + بارگذاری سند در «{activeFolder.name}»
            </button>
          )}
        </div>

        <TabularDataGrid
          ariaLabel="جدول پوشه‌های مجاز"
          columns={folderColumns}
          rows={folders}
          rowKey={(f) => f.id}
          loading={foldersLoading}
          emptyMessage="زیرپوشه مجازی در این سطح وجود ندارد."
          pagination={folderPagination}
          onPageChange={(nextPage) => void loadFolders(activeFolder?.id, nextPage)}
        />
      </section>

      {/* Multi-Tag AND + Metadata + Jalali Search Bar */}
      <section
        aria-label="جست‌وجوی اسناد بر اساس برچسب و فراداده"
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 className="mb-3 text-base font-bold text-slate-900">
          جست‌وجو و فیلتر اسناد مجاز (ترکیب منطقی AND برچسب‌ها و فراداده‌ها)
        </h2>

        <form onSubmit={handleSearchSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div>
              <label htmlFor="search-tag-input" className="mb-1 block text-xs font-medium text-slate-600">
                افزودن برچسب سیستمی (AND)
              </label>
              <div className="flex gap-1.5">
                <input
                  id="search-tag-input"
                  type="text"
                  placeholder="مثلاً: مالی"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => handleAddTag(tagInput)}
                  className="shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  افزودن
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="search-doc-number" className="mb-1 block text-xs font-medium text-slate-600">
                شماره سند
              </label>
              <input
                id="search-doc-number"
                type="text"
                value={docNumberFilter}
                onChange={(e) => setDocNumberFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="search-doc-source" className="mb-1 block text-xs font-medium text-slate-600">
                مرجع / مبدا سند
              </label>
              <input
                id="search-doc-source"
                type="text"
                value={docSourceFilter}
                onChange={(e) => setDocSourceFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="search-classification" className="mb-1 block text-xs font-medium text-slate-600">
                سطح طبقه‌بندی
              </label>
              <ClassificationSelect
                id="search-classification"
                allowEmpty
                value={classificationFilter}
                onChange={setClassificationFilter}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="search-description" className="mb-1 block text-xs font-medium text-slate-600">
                توضیحات سند
              </label>
              <input
                id="search-description"
                type="text"
                value={descriptionFilter}
                onChange={(e) => setDescriptionFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <JalaliDateRangePicker
              dateFrom={dateFrom}
              dateTo={dateTo}
              onChangeFrom={setDateFrom}
              onChangeTo={setDateTo}
            />
          </div>

          {selectedTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2.5">
              <span className="text-xs font-semibold text-slate-600">
                فیلتر فعال برچسب‌ها (منطق AND):
              </span>
              {selectedTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-800"
                >
                  <span>{tag}</span>
                  <button
                    type="button"
                    aria-label={`حذف فیلتر برچسب ${tag}`}
                    onClick={() => handleRemoveTag(tag)}
                    className="text-indigo-600 hover:text-indigo-900"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={includeSubfolders}
                onChange={(e) => setIncludeSubfolders(e.target.checked)}
                className="rounded border-slate-300"
              />
              شامل زیرپوشه‌های پوشه انتخاب‌شده
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleClearFilters}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                پاک‌سازی فیلترها
              </button>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                جست‌وجو
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Documents Table */}
      <section aria-label="فهرست اسناد مجاز">
        <TabularDataGrid
          ariaLabel="جدول اسناد مجاز"
          columns={documentColumns}
          rows={documents}
          rowKey={(d) => d.id}
          loading={docsLoading}
          emptyMessage="هیچ سند مجازی با معیارهای جست‌وجوی فعلی یافت نشد."
          pagination={docPagination}
          onPageChange={(nextPage) => void loadDocuments({ page: nextPage })}
        />
      </section>

      {/* Modals & Drawers */}
      {showUploadModal && activeFolder && (
        <UploadDocumentModal
          folderId={activeFolder.id}
          folderName={activeFolder.name}
          onClose={() => setShowUploadModal(false)}
          onSubmit={handleUploadSubmit}
        />
      )}

      {editingDoc && (
        <MetadataEditModal
          document={editingDoc}
          onClose={() => setEditingDoc(null)}
          onSubmit={handleMetadataEditSubmit}
        />
      )}

      {versioningDoc && (
        <NewVersionModal
          document={versioningDoc}
          onClose={() => setVersioningDoc(null)}
          onSubmit={handleNewVersionSubmit}
          onRefreshRequested={() => loadDocuments({ page: docPage })}
        />
      )}

      {historyDoc && (
        <VersionHistoryDrawer
          document={historyDoc}
          versions={historyVersions}
          loading={historyLoading}
          onClose={() => setHistoryDoc(null)}
          onDownloadVersion={(docId, verId) => handleDownload(docId, verId)}
        />
      )}
    </div>
  );
};
