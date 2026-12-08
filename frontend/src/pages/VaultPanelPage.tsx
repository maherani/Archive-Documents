import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
import {
  DocumentInspectorDrawer,
  type InspectorDownloadTarget,
  type InspectorTab,
} from "../components/DocumentInspectorDrawer";
import {
  MetadataEditModal,
  NewVersionModal,
  UploadDocumentModal,
} from "../components/DocumentModals";
import type { QuickSearchField } from "../components/TopHeaderBar";
import { VaultDocumentsTable } from "../components/VaultDocumentsTable";
import { VaultFilterBar } from "../components/VaultFilterBar";
import { VaultToolbar } from "../components/VaultToolbar";
import { deriveDocumentFolderPath } from "../utils/inspectorFormatters";
import {
  type JalaliRangeValidation,
  validateJalaliDateRange,
} from "../utils/jalali";
import { isUnauthorizedError } from "../utils/modalValidation";
import { normalizeFa, normalizeTagList } from "../utils/persian";
import {
  computeUploadCapability,
  mergeWritableFoldersCatalog,
} from "../utils/vaultPermissions";

export interface VaultQuickSearchSignal {
  query: string;
  field: QuickSearchField;
  seq: number;
}

interface VaultPanelPageProps {
  client: ArchiveApiClient;
  me: MeResponse;
  /** Controlled folder breadcrumb trail synchronized with TopHeaderBar and SidebarNav. */
  breadcrumbs?: FolderResponse[];
  onBreadcrumbsChange?: React.Dispatch<React.SetStateAction<FolderResponse[]>>;
  /** Publishes authorized root folders to SidebarNav without issuing duplicate API calls. */
  onSidebarFoldersChange?: (folders: FolderResponse[]) => void;
  /** Publishes total authorized documents count to SidebarNav badge (`tabular-nums`). */
  onVaultTotalCountChange?: (totalCount: number | null) => void;
  /** Monotonic quick-search submission signal dispatched from TopHeaderBar (`Ctrl+K`). */
  quickSearchSignal?: VaultQuickSearchSignal | null;
  /** Clears TopHeaderBar quick-search query when filters are reset. */
  onQuickSearchReset?: () => void;
  /** Invoked when a workspace API call returns HTTP 401 so App can dual-clear credentials. */
  onUnauthorized?: (persianMessage?: string) => void;
}

interface LoadDocumentsOverrides {
  page?: number;
  folderId?: string;
  tags?: string[];
  docNumber?: string;
  docSource?: string;
  classificationLevel?: ClassificationLevel | "";
  description?: string;
  dateFrom?: string;
  dateTo?: string;
  includeSubfolders?: boolean;
  reset?: boolean;
}

export const VaultPanelPage: React.FC<VaultPanelPageProps> = ({
  client,
  me,
  breadcrumbs: controlledBreadcrumbs,
  onBreadcrumbsChange,
  onSidebarFoldersChange,
  onVaultTotalCountChange,
  quickSearchSignal,
  onQuickSearchReset,
  onUnauthorized,
}) => {
  // Folder explorer state (controlled by App when mounted inside AppShell, with standalone fallback)
  const [internalBreadcrumbs, setInternalBreadcrumbs] = useState<FolderResponse[]>([]);
  const breadcrumbs = controlledBreadcrumbs ?? internalBreadcrumbs;
  const setBreadcrumbs = onBreadcrumbsChange ?? setInternalBreadcrumbs;

  const [folders, setFolders] = useState<FolderResponse[]>([]);
  const [writableFoldersCatalog, setWritableFoldersCatalog] = useState<FolderResponse[]>([]);
  const [folderPagination, setFolderPagination] = useState<PaginationMeta | undefined>();
  const [foldersLoading, setFoldersLoading] = useState(false);
  const [foldersError, setFoldersError] = useState<string | null>(null);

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
  const [docsError, setDocsError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Active modals & Document Inspector drawer (Slice 3)
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<DocumentResponse | null>(null);
  const [versioningDoc, setVersioningDoc] = useState<DocumentResponse | null>(null);
  const [inspectorDoc, setInspectorDoc] = useState<DocumentResponse | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("versions");
  const [inspectorVersions, setInspectorVersions] = useState<DocumentVersionResponse[]>([]);
  const [inspectorVersionsLoading, setInspectorVersionsLoading] = useState(false);
  const [inspectorVersionsError, setInspectorVersionsError] = useState<string | null>(null);
  const [inspectorDownloadingTarget, setInspectorDownloadingTarget] =
    useState<InspectorDownloadTarget>(null);
  const [inspectorActionError, setInspectorActionError] = useState<string | null>(null);
  const [inspectorActionSuccess, setInspectorActionSuccess] = useState<string | null>(null);

  // Monotonic request-sequence guards preventing stale out-of-order responses from overwriting newer filters or documents.
  const docsRequestSeqRef = useRef<number>(0);
  const foldersRequestSeqRef = useRef<number>(0);
  const inspectorRequestSeqRef = useRef<number>(0);
  const lastHandledQuickSearchSeqRef = useRef<number>(0);
  const lastQuickSearchFieldRef = useRef<QuickSearchField | null>(null);

  const activeFolder = breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1] : null;

  const uploadCapability = useMemo(
    () =>
      computeUploadCapability({
        activeFolder,
        breadcrumbs,
        writableFoldersCatalog,
      }),
    [activeFolder, breadcrumbs, writableFoldersCatalog],
  );

  const loadFolders = useCallback(
    async (parentId?: string, page = 1) => {
      const seq = ++foldersRequestSeqRef.current;
      setFoldersLoading(true);
      setFoldersError(null);
      try {
        const res = await client.listFolders({ parent_id: parentId, page, page_size: 20 });
        if (seq !== foldersRequestSeqRef.current) {
          return;
        }
        setFolders(res.items);
        setFolderPagination(res.pagination);
        setWritableFoldersCatalog((prev) => mergeWritableFoldersCatalog(prev, res.items));
        if (!parentId && page === 1 && onSidebarFoldersChange) {
          onSidebarFoldersChange(res.items);
        }
      } catch (err) {
        if (seq !== foldersRequestSeqRef.current) {
          return;
        }
        if (err instanceof ApiClientError && err.status === 401 && onUnauthorized) {
          onUnauthorized(err.persianMessage);
          return;
        }
        setFoldersError(
          err instanceof ApiClientError ? err.persianMessage : "خطا در دریافت فهرست پوشه‌ها.",
        );
      } finally {
        if (seq === foldersRequestSeqRef.current) {
          setFoldersLoading(false);
        }
      }
    },
    [client, onSidebarFoldersChange, onUnauthorized],
  );

  const loadDocuments = useCallback(
    async (overrides?: LoadDocumentsOverrides): Promise<DocumentResponse[] | null> => {
      const targetPage = overrides?.page ?? docPage;
      const targetFolderId =
        overrides && "folderId" in overrides ? overrides.folderId : activeFolder?.id;
      const useEmptyFilters = overrides?.reset === true;

      const targetTags = useEmptyFilters ? [] : (overrides?.tags ?? selectedTags);
      const targetDocNumber = useEmptyFilters
        ? ""
        : (overrides?.docNumber ?? docNumberFilter);
      const targetDocSource = useEmptyFilters
        ? ""
        : (overrides?.docSource ?? docSourceFilter);
      const targetClassification = useEmptyFilters
        ? ""
        : (overrides?.classificationLevel ?? classificationFilter);
      const targetDescription = useEmptyFilters
        ? ""
        : (overrides?.description ?? descriptionFilter);
      const targetDateFrom = useEmptyFilters ? "" : (overrides?.dateFrom ?? dateFrom);
      const targetDateTo = useEmptyFilters ? "" : (overrides?.dateTo ?? dateTo);
      const targetIncludeSubfolders = overrides?.includeSubfolders ?? includeSubfolders;

      const rangeCheck: JalaliRangeValidation = useEmptyFilters
        ? { ok: true }
        : validateJalaliDateRange(targetDateFrom, targetDateTo);
      if (!rangeCheck.ok) {
        setBannerError(rangeCheck.error);
        return null;
      }

      const seq = ++docsRequestSeqRef.current;
      setBannerError(null);
      setDocsError(null);
      setDocsLoading(true);

      try {
        const res = await client.searchDocuments({
          folder_id: targetFolderId,
          include_subfolders: targetIncludeSubfolders,
          tags: useEmptyFilters ? undefined : normalizeTagList(targetTags),
          document_number: useEmptyFilters ? undefined : targetDocNumber,
          document_source: useEmptyFilters ? undefined : targetDocSource,
          classification_level: useEmptyFilters ? undefined : targetClassification,
          description: useEmptyFilters ? undefined : targetDescription,
          document_date_from: useEmptyFilters ? undefined : rangeCheck.fromFormatted,
          document_date_to: useEmptyFilters ? undefined : rangeCheck.toFormatted,
          date_calendar: "jalali",
          page: targetPage,
          page_size: 20,
        });
        if (seq !== docsRequestSeqRef.current) {
          return null;
        }
        setDocuments(res.items);
        setDocPagination(res.pagination);
        setDocPage(targetPage);
        if (onVaultTotalCountChange) {
          onVaultTotalCountChange(res.pagination.total_items);
        }
        return res.items;
      } catch (err) {
        if (seq !== docsRequestSeqRef.current) {
          return null;
        }
        if (err instanceof ApiClientError && err.status === 401 && onUnauthorized) {
          onUnauthorized(err.persianMessage);
          return null;
        }
        setDocsError(
          err instanceof ApiClientError ? err.persianMessage : "خطا در جست‌وجوی اسناد.",
        );
        return null;
      } finally {
        if (seq === docsRequestSeqRef.current) {
          setDocsLoading(false);
        }
      }
    },
    [
      client,
      onUnauthorized,
      onVaultTotalCountChange,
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

  // Execute TopHeaderBar Ctrl+K quick-search submissions cleanly without double-firing.
  const loadDocumentsRef = useRef(loadDocuments);
  loadDocumentsRef.current = loadDocuments;

  useEffect(() => {
    if (!quickSearchSignal || quickSearchSignal.seq === lastHandledQuickSearchSeqRef.current) {
      return;
    }
    lastHandledQuickSearchSeqRef.current = quickSearchSignal.seq;

    const query = quickSearchSignal.query.trim();
    const field = quickSearchSignal.field;
    const overrides: LoadDocumentsOverrides = { page: 1 };

    // Clear the previous quick-search text field when switching target fields in the top bar.
    if (lastQuickSearchFieldRef.current && lastQuickSearchFieldRef.current !== field) {
      if (lastQuickSearchFieldRef.current === "document_number") {
        setDocNumberFilter("");
        overrides.docNumber = "";
      } else if (lastQuickSearchFieldRef.current === "document_source") {
        setDocSourceFilter("");
        overrides.docSource = "";
      } else if (lastQuickSearchFieldRef.current === "description") {
        setDescriptionFilter("");
        overrides.description = "";
      }
    }
    lastQuickSearchFieldRef.current = field;

    if (field === "document_number") {
      setDocNumberFilter(query);
      overrides.docNumber = query;
    } else if (field === "document_source") {
      setDocSourceFilter(query);
      overrides.docSource = query;
    } else if (field === "description") {
      setDescriptionFilter(query);
      overrides.description = query;
    } else if (field === "tags" && query) {
      const norm = normalizeFa(query);
      const nextTags = selectedTags.some((t) => normalizeFa(t) === norm)
        ? selectedTags
        : [...selectedTags, query];
      setSelectedTags(nextTags);
      overrides.tags = nextTags;
    }

    void loadDocumentsRef.current(overrides);
  }, [quickSearchSignal, selectedTags]);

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

  const handleClassificationTabChange = (nextLevel: ClassificationLevel | "") => {
    setClassificationFilter(nextLevel);
    void loadDocuments({ page: 1, classificationLevel: nextLevel });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tagInput.trim();
    const pendingTags =
      trimmed && !selectedTags.some((t) => normalizeFa(t) === normalizeFa(trimmed))
        ? [...selectedTags, trimmed]
        : selectedTags;
    if (trimmed) {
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
    lastQuickSearchFieldRef.current = null;
    if (onQuickSearchReset) {
      onQuickSearchReset();
    }
    void loadDocuments({ page: 1, tags: [], includeSubfolders: true, reset: true });
  };

  const handleEnterFolder = (folder: FolderResponse) => {
    setBreadcrumbs((prev) => [...prev, folder]);
  };

  const fetchInspectorVersions = useCallback(
    async (documentId: string) => {
      const seq = ++inspectorRequestSeqRef.current;
      setInspectorVersionsLoading(true);
      setInspectorVersionsError(null);
      try {
        const res = await client.listDocumentVersions(documentId);
        if (seq !== inspectorRequestSeqRef.current) {
          return;
        }
        setInspectorVersions(res.items);
      } catch (err) {
        if (seq !== inspectorRequestSeqRef.current) {
          return;
        }
        if (err instanceof ApiClientError && err.status === 401 && onUnauthorized) {
          onUnauthorized(err.persianMessage);
          return;
        }
        // Keep the inspector drawer open on non-401 failures so users can retry inline (FR-009).
        setInspectorVersionsError(
          err instanceof ApiClientError ? err.persianMessage : "خطا در دریافت تاریخچه نسخه‌ها.",
        );
      } finally {
        if (seq === inspectorRequestSeqRef.current) {
          setInspectorVersionsLoading(false);
        }
      }
    },
    [client, onUnauthorized],
  );

  const handleOpenInspector = (doc: DocumentResponse, initialTab: InspectorTab) => {
    setInspectorDoc(doc);
    setInspectorTab(initialTab);
    setInspectorActionError(null);
    setInspectorActionSuccess(null);
    setInspectorDownloadingTarget(null);
    setInspectorVersions([]);
    void fetchInspectorVersions(doc.id);
  };

  const handleCloseInspector = () => {
    // Invalidate any in-flight version fetch so delayed responses never repopulate state after close.
    inspectorRequestSeqRef.current += 1;
    setInspectorDoc(null);
    setInspectorVersions([]);
    setInspectorVersionsLoading(false);
    setInspectorVersionsError(null);
    setInspectorDownloadingTarget(null);
    setInspectorActionError(null);
    setInspectorActionSuccess(null);
  };

  const handleInspectorDownload = async (documentId: string, versionId?: string) => {
    const target: InspectorDownloadTarget = versionId ?? "current";
    if (inspectorDownloadingTarget === target) {
      return;
    }
    setInspectorDownloadingTarget(target);
    setInspectorActionError(null);
    setInspectorActionSuccess(null);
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
      setInspectorActionSuccess(
        `فایل «${result.filename}» پس از راستی‌آزمایی SHA-256 آماده دانلود شد.`,
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401 && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      setInspectorActionError(
        err instanceof ApiClientError ? err.persianMessage : "خطا در دانلود فایل.",
      );
    } finally {
      setInspectorDownloadingTarget((current) => (current === target ? null : current));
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
      if (err instanceof ApiClientError && err.status === 401 && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      setBannerError(
        err instanceof ApiClientError ? err.persianMessage : "خطا در دانلود فایل.",
      );
    }
  };

  const handleUploadSubmit = async (input: DocumentUploadInput) => {
    try {
      await client.uploadDocument(input);
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      throw err;
    }
    setBannerSuccess("سند جدید با موفقیت بارگذاری و برچسب‌گذاری شد.");
    await loadDocuments({ page: 1 });
  };

  const handleMetadataEditSubmit = async (
    documentId: string,
    payload: DocumentMetadataUpdateInput,
  ) => {
    let updatedDoc: DocumentResponse;
    try {
      updatedDoc = await client.updateDocumentMetadata(documentId, payload);
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      throw err;
    }
    setBannerSuccess("فراداده سند با موفقیت به‌روزرسانی شد.");
    setInspectorDoc((prev) => (prev && prev.id === documentId ? updatedDoc : prev));
    await loadDocuments({ page: docPage });
  };

  const handleNewVersionSubmit = async (
    documentId: string,
    file: File,
    expectedVersion: number,
  ) => {
    let createdVersion: DocumentVersionResponse;
    try {
      createdVersion = await client.uploadDocumentVersion(documentId, {
        file,
        expected_version: expectedVersion,
      });
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      throw err;
    }
    setBannerSuccess("نسخه جدید تغییرناپذیر با موفقیت ثبت شد.");
    const isInspectingDoc = inspectorDoc?.id === documentId;
    if (isInspectingDoc) {
      setInspectorDoc((prev) =>
        prev && prev.id === documentId
          ? {
              ...prev,
              current_version_number: createdVersion.version_number,
              latest_version_id: createdVersion.id,
              updated_at: createdVersion.created_at,
            }
          : prev,
      );
    }
    const [refreshedItems] = await Promise.all([
      loadDocuments({ page: docPage }),
      isInspectingDoc ? fetchInspectorVersions(documentId) : Promise.resolve(),
    ]);
    if (isInspectingDoc && refreshedItems) {
      const matched = refreshedItems.find((d) => d.id === documentId);
      if (matched) {
        setInspectorDoc(matched);
      }
    }
  };

  const handleNewVersionConflictRefresh = async (): Promise<number | undefined> => {
    const targetDocId = versioningDoc?.id ?? inspectorDoc?.id ?? null;
    const refreshedItems = await loadDocuments({ page: docPage });

    let latestDoc: DocumentResponse | undefined = targetDocId
      ? refreshedItems?.find((d) => d.id === targetDocId)
      : undefined;

    if (targetDocId && !latestDoc && typeof client.getDocument === "function") {
      try {
        latestDoc = await client.getDocument(targetDocId);
      } catch (err) {
        if (isUnauthorizedError(err) && onUnauthorized) {
          onUnauthorized(err.persianMessage);
          return undefined;
        }
        throw err;
      }
    }

    if (latestDoc && versioningDoc && latestDoc.id === versioningDoc.id) {
      const syncedVersionDoc = latestDoc;
      setVersioningDoc((prev) =>
        prev && prev.id === syncedVersionDoc.id ? syncedVersionDoc : prev,
      );
    }

    if (inspectorDoc) {
      const inspectorId = inspectorDoc.id;
      const inspectorMatched =
        (latestDoc && latestDoc.id === inspectorId ? latestDoc : undefined) ??
        refreshedItems?.find((d) => d.id === inspectorId);

      if (inspectorMatched) {
        setInspectorDoc(inspectorMatched);
      } else if (typeof client.getDocument === "function") {
        try {
          const fetchedInspectorDoc = await client.getDocument(inspectorId);
          setInspectorDoc((prev) =>
            prev && prev.id === inspectorId ? fetchedInspectorDoc : prev,
          );
        } catch (err) {
          if (isUnauthorizedError(err) && onUnauthorized) {
            onUnauthorized(err.persianMessage);
            return undefined;
          }
        }
      }
      await fetchInspectorVersions(inspectorId);
    }

    return latestDoc?.current_version_number;
  };

  const hasActiveFilters =
    selectedTags.length > 0 ||
    docNumberFilter.trim().length > 0 ||
    docSourceFilter.trim().length > 0 ||
    classificationFilter !== "" ||
    descriptionFilter.trim().length > 0 ||
    dateFrom.trim().length > 0 ||
    dateTo.trim().length > 0;

  return (
    <div className="space-y-4">
      {bannerError && (
        <div
          role="alert"
          className="rounded-[10px] border border-[#EF4444]/30 bg-[var(--vault-semantic-danger-tint)] px-3.5 py-2.5 text-[12px] font-medium text-[#FCA5A5]"
        >
          {bannerError}
        </div>
      )}
      {bannerSuccess && (
        <div
          role="status"
          className="rounded-[10px] border border-[#22C55E]/30 bg-[var(--vault-semantic-success-tint)] px-3.5 py-2.5 text-[12px] font-medium text-[var(--vault-semantic-success)]"
        >
          {bannerSuccess}
        </div>
      )}

      {/* Workspace Toolbar: Classification Segmented Pills + Single Orange CTA / Read-Only Pill */}
      <VaultToolbar
        classificationFilter={classificationFilter}
        onClassificationChange={handleClassificationTabChange}
        uploadCapability={uploadCapability}
        onOpenUpload={() => setShowUploadModal(true)}
      />

      {/* Dark Authorized Subfolder Explorer + Advanced v0.1.0 Multi-Tag AND / Jalali Filter Bar */}
      <VaultFilterBar
        folders={folders}
        foldersLoading={foldersLoading}
        foldersError={foldersError}
        folderPagination={folderPagination}
        onEnterFolder={handleEnterFolder}
        onFolderPageChange={(nextPage) => void loadFolders(activeFolder?.id, nextPage)}
        onRetryFolders={() => void loadFolders(activeFolder?.id, folderPagination?.page ?? 1)}
        selectedTags={selectedTags}
        tagInput={tagInput}
        onTagInputChange={setTagInput}
        onAddTag={handleAddTag}
        onRemoveTag={handleRemoveTag}
        docNumberFilter={docNumberFilter}
        onDocNumberFilterChange={setDocNumberFilter}
        docSourceFilter={docSourceFilter}
        onDocSourceFilterChange={setDocSourceFilter}
        classificationFilter={classificationFilter}
        onClassificationFilterChange={setClassificationFilter}
        descriptionFilter={descriptionFilter}
        onDescriptionFilterChange={setDescriptionFilter}
        dateFrom={dateFrom}
        onDateFromChange={setDateFrom}
        dateTo={dateTo}
        onDateToChange={setDateTo}
        includeSubfolders={includeSubfolders}
        onIncludeSubfoldersChange={setIncludeSubfolders}
        onSubmitSearch={handleSearchSubmit}
        onClearFilters={handleClearFilters}
      />

      {/* Dark High-Density Documents Data Table (US3 & US4) */}
      <section aria-label="فهرست اسناد مجاز">
        <VaultDocumentsTable
          documents={documents}
          me={me}
          loading={docsLoading}
          error={docsError}
          onRetry={() => void loadDocuments({ page: docPage })}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={handleClearFilters}
          pagination={docPagination}
          onPageChange={(nextPage) => void loadDocuments({ page: nextPage })}
          onSelectTag={handleAddTag}
          onDownload={(docId) => void handleDownload(docId)}
          onOpenDetails={(doc) => handleOpenInspector(doc, "details")}
          onOpenHistory={(doc) => handleOpenInspector(doc, "versions")}
          onOpenNewVersion={(doc) => setVersioningDoc(doc)}
          onOpenMetadataEdit={(doc) => setEditingDoc(doc)}
        />
      </section>

      {/* Modals & Drawers (Slice 3 & Slice 4 live bridge) */}
      {showUploadModal && uploadCapability.canUpload && (
        <UploadDocumentModal
          folderId={
            uploadCapability.mode === "active_folder"
              ? uploadCapability.targetFolder?.id
              : undefined
          }
          folderName={
            uploadCapability.mode === "active_folder"
              ? uploadCapability.targetFolder?.name
              : undefined
          }
          writableFolders={
            uploadCapability.mode === "select_folder"
              ? uploadCapability.selectableFolders
              : undefined
          }
          onClose={() => setShowUploadModal(false)}
          onSubmit={handleUploadSubmit}
          onUnauthorized={onUnauthorized}
        />
      )}

      {editingDoc && (
        <MetadataEditModal
          document={editingDoc}
          onClose={() => setEditingDoc(null)}
          onSubmit={handleMetadataEditSubmit}
          onUnauthorized={onUnauthorized}
        />
      )}

      {versioningDoc && (
        <NewVersionModal
          document={versioningDoc}
          onClose={() => setVersioningDoc(null)}
          onSubmit={handleNewVersionSubmit}
          onRefreshRequested={handleNewVersionConflictRefresh}
          onUnauthorized={onUnauthorized}
        />
      )}

      {inspectorDoc && (
        <DocumentInspectorDrawer
          document={inspectorDoc}
          me={me}
          activeTab={inspectorTab}
          onTabChange={setInspectorTab}
          versions={inspectorVersions}
          versionsLoading={inspectorVersionsLoading}
          versionsError={inspectorVersionsError}
          onRetryVersions={() => void fetchInspectorVersions(inspectorDoc.id)}
          folderPath={deriveDocumentFolderPath(inspectorDoc, breadcrumbs)}
          downloadingTarget={inspectorDownloadingTarget}
          actionError={inspectorActionError}
          actionSuccess={inspectorActionSuccess}
          onDismissFeedback={() => {
            setInspectorActionError(null);
            setInspectorActionSuccess(null);
          }}
          hasStackedModal={Boolean(showUploadModal || editingDoc || versioningDoc)}
          onClose={handleCloseInspector}
          onDownloadCurrent={(docId) => handleInspectorDownload(docId)}
          onDownloadVersion={(docId, verId) => handleInspectorDownload(docId, verId)}
          onOpenNewVersion={(doc) => setVersioningDoc(doc)}
          onOpenMetadataEdit={(doc) => setEditingDoc(doc)}
          onSelectTag={handleAddTag}
        />
      )}
    </div>
  );
};
