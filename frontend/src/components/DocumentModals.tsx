import React, { useEffect, useMemo, useRef, useState } from "react";

import {
  ApiClientError,
  type ClassificationLevel,
  type DocumentMetadataUpdateInput,
  type DocumentResponse,
  type DocumentUploadInput,
  type DocumentVersionResponse,
  type MeResponse,
} from "../api/client";
import {
  buildUploadSelectableTree,
  computeClampedIndentPx,
  filterFolderTreeNodes,
  filterWritableTreeNodes,
  formatFolderHierarchyPath,
  formatFolderOptionLabel,
  getVisibleTreeNodes,
  normalizeFolderTreeNodes,
  type FolderLike,
} from "../utils/folderTree";
import { deriveDocumentFolderPath } from "../utils/inspectorFormatters";
import {
  DEFAULT_UPLOAD_JALALI_DATE,
  DESCRIPTION_MAX_LENGTH,
  DOCUMENT_NUMBER_MAX_LENGTH,
  DOCUMENT_SOURCE_MAX_LENGTH,
  isFileRelatedServerError,
  isUnauthorizedError,
  isVersionConflictError,
  resolveModalErrorMessage,
  validateMetadataEditForm,
  validateUploadForm,
} from "../utils/modalValidation";
import { toPersianDigits } from "../utils/persian";
import { isWritablePermission } from "../utils/vaultPermissions";
import { ClassificationSelect } from "./ClassificationBadge";
import { DarkFileDropzone } from "./DarkFileDropzone";
import { DarkJalaliDateInput } from "./DarkJalaliDateInput";
import { DarkModalShell } from "./DarkModalShell";
import { DocumentInspectorDrawer, type InspectorTab } from "./DocumentInspectorDrawer";
import { SystemTagChips } from "./SystemTagChips";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  CloseIcon,
  EditMetadataIcon,
  ErrorAlertIcon,
  FolderIcon,
  FolderOpenIcon,
  LockIcon,
  RefreshIcon,
  SearchIcon,
  SpinnerIcon,
  UploadCloudIcon,
  UploadVersionIcon,
} from "./WorkspaceIcons";

const DARK_INPUT_CLASS =
  "h-[38px] w-full min-w-0 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] font-medium text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] transition focus:border-[#F26513]/70 disabled:cursor-not-allowed disabled:opacity-60 vault-focus-ring";

interface UploadDocumentModalProps {
  folderId?: string;
  folderName?: string;
  /** Optional list of authorized WRITE/ADMIN folders (flat or tree-enriched) used when destination selection is active (`FR-004`). */
  writableFolders?: readonly FolderLike[];
  /** Optional complete authorized folder tree (including READ ancestors of nested WRITE subfolders) for hierarchical context (`FR-004`). */
  authorizedFolderTree?: readonly FolderLike[];
  onClose: () => void;
  onSubmit: (input: DocumentUploadInput) => Promise<void>;
  /** Optional callback invoked immediately when upload returns HTTP 401 (`FR-008`). */
  onUnauthorized?: (persianMessage?: string) => void;
}

export const UploadDocumentModal: React.FC<UploadDocumentModalProps> = ({
  folderId,
  folderName,
  writableFolders,
  authorizedFolderTree,
  onClose,
  onSubmit,
  onUnauthorized,
}) => {
  const writableTreeNodes = useMemo(
    () => filterWritableTreeNodes(normalizeFolderTreeNodes(writableFolders ?? [])),
    [writableFolders],
  );
  const authorizedTreeNodes = useMemo(
    () => normalizeFolderTreeNodes(authorizedFolderTree ?? []),
    [authorizedFolderTree],
  );
  const uploadTreeNodes = useMemo(() => {
    if (authorizedTreeNodes.length > 0) {
      const projected = buildUploadSelectableTree(authorizedTreeNodes);
      if (projected.length > 0) {
        return projected;
      }
    }
    return writableTreeNodes;
  }, [authorizedTreeNodes, writableTreeNodes]);

  const hasDeepWritableNodes = useMemo(
    () =>
      writableTreeNodes.some((node) => node.depth > 0 || node.path_segments.length > 1) ||
      uploadTreeNodes.some((node) => node.depth > 0),
    [uploadTreeNodes, writableTreeNodes],
  );
  const hasOtherWritableTargets = Boolean(
    folderId && writableTreeNodes.some((node) => node.id !== folderId),
  );

  // Inside an active writable folder (`folderId` set), upload defaults strictly to that fixed folder
  // without path re-selection; destination picking activates only at Vault Root or explicit opt-in (`FR-005`).
  const [choosingOtherFolder, setChoosingOtherFolder] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(
    () => folderId ?? writableTreeNodes[0]?.id ?? "",
  );
  const [folderSearchQuery, setFolderSearchQuery] = useState("");
  const [collapsedTreeIds, setCollapsedTreeIds] = useState<Set<string>>(() => new Set());
  const [file, setFile] = useState<File | null>(null);
  const [documentNumber, setDocumentNumber] = useState("");
  const [documentDate, setDocumentDate] = useState(DEFAULT_UPLOAD_JALALI_DATE);
  const [documentSource, setDocumentSource] = useState("");
  const [classificationLevel, setClassificationLevel] = useState<ClassificationLevel>("INTERNAL");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorIsFileRelated, setErrorIsFileRelated] = useState(false);
  const submittingRef = useRef(false);

  const isDestinationPickerActive = folderId
    ? choosingOtherFolder && writableTreeNodes.length > 0
    : writableTreeNodes.length > 0;

  useEffect(() => {
    if (!isDestinationPickerActive || writableTreeNodes.length === 0) {
      return;
    }
    if (!writableTreeNodes.some((node) => node.id === selectedFolderId)) {
      setSelectedFolderId(writableTreeNodes[0].id);
    }
  }, [isDestinationPickerActive, selectedFolderId, writableTreeNodes]);

  const resolvedFolderId = isDestinationPickerActive
    ? selectedFolderId
    : (folderId ?? selectedFolderId);

  const selectedWritableNode = useMemo(
    () => writableTreeNodes.find((node) => node.id === resolvedFolderId),
    [resolvedFolderId, writableTreeNodes],
  );
  const activeAuthorizedNode = useMemo(
    () => (folderId ? authorizedTreeNodes.find((node) => node.id === folderId) : undefined),
    [authorizedTreeNodes, folderId],
  );

  const resolvedFolderName = isDestinationPickerActive
    ? selectedWritableNode
      ? formatFolderHierarchyPath(selectedWritableNode)
      : "انتخاب پوشه مجاز"
    : (folderName ??
      (activeAuthorizedNode ? formatFolderHierarchyPath(activeAuthorizedNode) : undefined) ??
      (selectedWritableNode ? formatFolderHierarchyPath(selectedWritableNode) : undefined) ??
      "انتخاب پوشه مجاز");

  const isSearchingFolders = folderSearchQuery.trim().length > 0;
  const displayedTreeNodes = useMemo(() => {
    if (isSearchingFolders) {
      return filterFolderTreeNodes(uploadTreeNodes, folderSearchQuery);
    }
    return getVisibleTreeNodes(uploadTreeNodes, collapsedTreeIds);
  }, [collapsedTreeIds, folderSearchQuery, isSearchingFolders, uploadTreeNodes]);

  const matchedWritableTreeCount = useMemo(
    () =>
      displayedTreeNodes.filter((node) => isWritablePermission(node.effective_permission)).length,
    [displayedTreeNodes],
  );

  const handleToggleTreeCollapse = (nodeId: string) => {
    setCollapsedTreeIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  };

  const handleEnterDestinationSwitch = () => {
    if (!folderId) return;
    setSelectedFolderId(
      writableTreeNodes.some((node) => node.id === folderId)
        ? folderId
        : (writableTreeNodes[0]?.id ?? ""),
    );
    setFolderSearchQuery("");
    setChoosingOtherFolder(true);
  };

  const handleReturnToCurrentFolder = () => {
    if (!folderId) return;
    setChoosingOtherFolder(false);
    setSelectedFolderId(folderId);
    setFolderSearchQuery("");
  };

  const handleFileChange = (nextFile: File | null) => {
    setFile(nextFile);
    if (nextFile && errorIsFileRelated) {
      setError(null);
      setErrorIsFileRelated(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) {
      return;
    }
    setError(null);
    setErrorIsFileRelated(false);

    const validation = validateUploadForm({
      folder_id: resolvedFolderId,
      file,
      document_number: documentNumber,
      document_date: documentDate,
      document_source: documentSource,
      classification_level: classificationLevel,
      description,
    });
    if (!validation.ok) {
      setError(validation.error);
      setErrorIsFileRelated(!file);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(validation.value);
      onClose();
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      setError(resolveModalErrorMessage(err, "خطا در بارگذاری سند."));
      setErrorIsFileRelated(isFileRelatedServerError(err));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <DarkModalShell
      ariaLabel="بارگذاری سند جدید"
      title="بارگذاری سند جدید"
      testId="upload-document-modal"
      headerIcon={
        <UploadCloudIcon className="h-[18px] w-[18px] text-[var(--vault-accent-orange-start)]" />
      }
      subtitle={
        <p
          title={resolvedFolderName}
          className="truncate text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
        >
          پوشه مقصد: {resolvedFolderName}
        </p>
      }
      busy={submitting}
      submitLabel="ثبت و بارگذاری"
      submittingLabel="در حال بارگذاری..."
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      {isDestinationPickerActive ? (
        <div className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="upload-destination-folder"
              className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
            >
              <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-workspace-text-muted)]" />
              <span>پوشه مقصد *</span>
            </label>
            {folderId && choosingOtherFolder && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleReturnToCurrentFolder}
                className="rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] disabled:cursor-not-allowed disabled:opacity-60 vault-focus-ring"
              >
                بازگشت به پوشه جاری
              </button>
            )}
          </div>

          <select
            id="upload-destination-folder"
            required
            disabled={submitting}
            value={selectedFolderId}
            onChange={(e) => setSelectedFolderId(e.target.value)}
            className={DARK_INPUT_CLASS}
          >
            {writableTreeNodes.map((folder) => (
              <option key={folder.id} value={folder.id} className="bg-[#151A23] text-[#F1F5F9]">
                {formatFolderOptionLabel(folder)}
              </option>
            ))}
          </select>

          {hasDeepWritableNodes && (
            <div className="min-w-0 space-y-2 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] p-2.5">
              <div
                data-testid="upload-destination-path-preview"
                className="flex min-w-0 items-center justify-between gap-2 rounded-[8px] border border-[#38BDF8]/25 bg-[var(--vault-semantic-info-tint)] px-2.5 py-1.5 text-[11px]"
              >
                <span className="shrink-0 font-medium text-[var(--vault-workspace-text-secondary)]">
                  مسیر انتخاب‌شده:
                </span>
                <span
                  title={resolvedFolderName}
                  className="min-w-0 truncate font-semibold text-[var(--vault-semantic-info)]"
                >
                  {resolvedFolderName}
                </span>
              </div>

              <div className="relative flex min-w-0 items-center">
                <SearchIcon className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[var(--vault-workspace-text-muted)]" />
                <input
                  type="text"
                  aria-label="جست‌وجو در پوشه‌های مقصد مجاز"
                  placeholder="جست‌وجوی نام پوشه یا مسیر..."
                  value={folderSearchQuery}
                  disabled={submitting}
                  onChange={(e) => setFolderSearchQuery(e.target.value)}
                  className="h-[34px] w-full min-w-0 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] pl-8 pr-8 text-[11px] font-medium text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] transition focus:border-[#F26513]/70 disabled:cursor-not-allowed disabled:opacity-60 vault-focus-ring"
                />
                {isSearchingFolders && (
                  <button
                    type="button"
                    aria-label="پاک کردن جست‌وجوی پوشه"
                    onClick={() => setFolderSearchQuery("")}
                    className="absolute left-2 flex h-5 w-5 items-center justify-center rounded text-[var(--vault-workspace-text-muted)] transition hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div
                role="tree"
                aria-label="درخت پوشه‌های مقصد بارگذاری"
                className="max-h-[200px] min-w-0 space-y-1 overflow-y-auto pl-0.5"
              >
                {isSearchingFolders && matchedWritableTreeCount === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 py-3 text-center text-[11px] text-[var(--vault-workspace-text-muted)]">
                    <span>هیچ پوشه قابل نوشتنی با این عبارت یافت نشد.</span>
                    <button
                      type="button"
                      onClick={() => setFolderSearchQuery("")}
                      className="rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                    >
                      پاک کردن جست‌وجو
                    </button>
                  </div>
                ) : (
                  displayedTreeNodes.map((node) => {
                    const writable = isWritablePermission(node.effective_permission);
                    const isSelected = writable && selectedFolderId === node.id;
                    const isCollapsed = !isSearchingFolders && collapsedTreeIds.has(node.id);
                    const indentPx = computeClampedIndentPx(node.depth, true);
                    const fullPath = formatFolderHierarchyPath(node);

                    return (
                      <div
                        key={node.id}
                        role="treeitem"
                        aria-selected={isSelected}
                        aria-expanded={node.child_count > 0 ? !isCollapsed : undefined}
                        className="flex min-w-0 items-center gap-1"
                        style={{ paddingRight: `${indentPx}px` }}
                      >
                        {node.child_count > 0 && !isSearchingFolders ? (
                          <button
                            type="button"
                            disabled={submitting}
                            aria-label={isCollapsed ? "باز کردن زیرپوشه‌ها" : "بستن زیرپوشه‌ها"}
                            aria-expanded={!isCollapsed}
                            onClick={() => handleToggleTreeCollapse(node.id)}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--vault-workspace-text-muted)] transition hover:bg-[var(--vault-surface-elevated)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                          >
                            {isCollapsed ? (
                              <ChevronLeftIcon className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDownIcon className="h-3.5 w-3.5" />
                            )}
                          </button>
                        ) : (
                          <span aria-hidden="true" className="h-6 w-6 shrink-0" />
                        )}

                        {writable ? (
                          <button
                            type="button"
                            disabled={submitting}
                            aria-pressed={isSelected}
                            title={fullPath}
                            onClick={() => setSelectedFolderId(node.id)}
                            className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-[8px] border px-2.5 py-1.5 text-right text-[11px] transition vault-focus-ring ${
                              isSelected
                                ? "border-[#38BDF8]/40 bg-[var(--vault-surface-active-pill)] font-semibold text-[var(--vault-workspace-text-primary)]"
                                : "border-transparent bg-[var(--vault-surface-elevated)]/60 font-medium text-[var(--vault-workspace-text-secondary)] hover:border-[var(--vault-border-divider)] hover:bg-[var(--vault-surface-elevated)] hover:text-[var(--vault-workspace-text-primary)]"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              {isSelected ? (
                                <FolderOpenIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-semantic-info)]" />
                              ) : (
                                <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-workspace-text-muted)]" />
                              )}
                              <span className="truncate">{node.name}</span>
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-semibold bg-[var(--vault-semantic-success-tint)] text-[var(--vault-semantic-success)]">
                              {isSelected && <CheckIcon className="h-2.5 w-2.5 shrink-0" />}
                              <span>نوشتن</span>
                            </span>
                          </button>
                        ) : (
                          <div
                            aria-disabled="true"
                            data-testid={`upload-readonly-ancestor-${node.id}`}
                            title={`${fullPath} — فقط‌خواندنی (غیرقابل بارگذاری)`}
                            className="flex min-w-0 flex-1 cursor-not-allowed items-center justify-between gap-2 rounded-[8px] border border-dashed border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2.5 py-1.5 text-right text-[11px] text-[var(--vault-workspace-text-muted)] opacity-75"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <FolderIcon className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{node.name}</span>
                            </span>
                            <span className="shrink-0 rounded bg-[var(--vault-surface-elevated)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--vault-workspace-text-muted)]">
                              خواندن
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div
          data-testid="upload-fixed-folder-badge"
          className="min-w-0 space-y-2 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 py-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="shrink-0 text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
              پوشه مقصد جاری (ثابت)
            </span>
            <span
              title={resolvedFolderName}
              className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border border-[#38BDF8]/25 bg-[var(--vault-semantic-info-tint)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--vault-semantic-info)]"
            >
              <FolderOpenIcon className="h-3 w-3 shrink-0" />
              <span className="truncate">{resolvedFolderName}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 text-[10px] leading-relaxed text-[var(--vault-workspace-text-muted)]">
              فایل به‌صورت مستقیم در همین پوشه جاری بارگذاری می‌شود و نیازی به انتخاب دوباره مسیر نیست.
            </p>
            {hasOtherWritableTargets && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleEnterDestinationSwitch}
                className="shrink-0 rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2.5 py-1 text-[10px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] disabled:cursor-not-allowed disabled:opacity-60 vault-focus-ring"
              >
                انتخاب مقصد دیگر
              </button>
            )}
          </div>
        </div>
      )}

      <DarkFileDropzone
        id="upload-file"
        label="فایل سند *"
        file={file}
        onFileChange={handleFileChange}
        disabled={submitting}
        testId="upload-file-dropzone"
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="min-w-0">
          <label
            htmlFor="upload-doc-number"
            className="mb-1.5 block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
          >
            شماره سند *
          </label>
          <input
            id="upload-doc-number"
            type="text"
            required
            maxLength={DOCUMENT_NUMBER_MAX_LENGTH}
            placeholder="مثلاً DOC-1403-101"
            value={documentNumber}
            onChange={(e) => setDocumentNumber(e.target.value)}
            className={`tabular-cell ${DARK_INPUT_CLASS}`}
          />
        </div>

        <DarkJalaliDateInput
          id="upload-doc-date"
          label="تاریخ سند (شمسی) *"
          value={documentDate}
          onChange={setDocumentDate}
          disabled={submitting}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="min-w-0">
          <label
            htmlFor="upload-doc-source"
            className="mb-1.5 block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
          >
            مرجع / مبدا سند *
          </label>
          <input
            id="upload-doc-source"
            type="text"
            required
            maxLength={DOCUMENT_SOURCE_MAX_LENGTH}
            placeholder="نام واحد یا سازمان صادرکننده"
            value={documentSource}
            onChange={(e) => setDocumentSource(e.target.value)}
            className={DARK_INPUT_CLASS}
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="upload-doc-classification"
            className="mb-1.5 block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
          >
            سطح طبقه‌بندی (اطلاع‌رسانی) *
          </label>
          <ClassificationSelect
            id="upload-doc-classification"
            required
            variant="dark"
            value={classificationLevel}
            onChange={(v) => {
              if (v) setClassificationLevel(v);
            }}
          />
          <p className="mt-1 text-[10px] leading-relaxed text-[var(--vault-workspace-text-muted)]">
            صرفاً برچسب اطلاع‌رسانی و قابل جست‌وجو؛ محدودکننده دسترسی نیست.
          </p>
        </div>
      </div>

      <div className="min-w-0">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label
            htmlFor="upload-doc-desc"
            className="block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
          >
            توضیحات (اختیاری)
          </label>
          <span className="tabular-cell text-[10px] text-[var(--vault-workspace-text-muted)]">
            {toPersianDigits(description.length)} / {toPersianDigits(DESCRIPTION_MAX_LENGTH)}
          </span>
        </div>
        <textarea
          id="upload-doc-desc"
          rows={3}
          maxLength={DESCRIPTION_MAX_LENGTH}
          placeholder="توضیحات تکمیلی درباره سند..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full min-w-0 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 py-2 text-[12px] font-normal leading-relaxed text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] transition focus:border-[#F26513]/70 disabled:cursor-not-allowed disabled:opacity-60 vault-focus-ring"
        />
      </div>

      {error && (
        <div
          role="alert"
          data-testid="upload-modal-error"
          className="flex items-start gap-2 rounded-[10px] border border-[var(--vault-error-border)] bg-[var(--vault-semantic-danger-tint)] px-3 py-2.5 text-[12px] font-medium leading-relaxed text-[var(--vault-error-text)]"
        >
          <ErrorAlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vault-semantic-danger)]" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}
    </DarkModalShell>
  );
};

interface MetadataEditModalProps {
  document: DocumentResponse;
  onClose: () => void;
  onSubmit: (documentId: string, payload: DocumentMetadataUpdateInput) => Promise<void>;
  /** Optional callback invoked immediately when metadata update returns HTTP 401 (`FR-008`). */
  onUnauthorized?: (persianMessage?: string) => void;
}

export const MetadataEditModal: React.FC<MetadataEditModalProps> = ({
  document,
  onClose,
  onSubmit,
  onUnauthorized,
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
  const submittingRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) {
      return;
    }
    setError(null);

    const validation = validateMetadataEditForm({
      document_number: documentNumber,
      document_date: documentDate,
      document_source: documentSource,
      classification_level: classificationLevel,
      description,
    });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(document.id, validation.value);
      onClose();
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      setError(resolveModalErrorMessage(err, "خطا در ویرایش فراداده."));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <DarkModalShell
      ariaLabel="ویرایش فراداده سند"
      title="ویرایش فراداده سند"
      testId="metadata-edit-modal"
      headerIcon={
        <EditMetadataIcon className="h-[18px] w-[18px] text-[var(--vault-semantic-warning)]" />
      }
      subtitle={
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--vault-workspace-text-secondary)]">
          <span>شماره فعلی:</span>
          <span
            dir="ltr"
            title={document.document_number}
            className="tabular-cell max-w-[200px] truncate font-semibold text-[var(--vault-workspace-text-primary)]"
          >
            {document.document_number}
          </span>
          <span
            dir="ltr"
            className="tabular-cell inline-flex shrink-0 items-center rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--vault-workspace-text-primary)]"
          >
            v{toPersianDigits(document.current_version_number)}
          </span>
        </div>
      }
      busy={submitting}
      submitLabel="ذخیره تغییرات"
      submittingLabel="در حال ذخیره..."
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      {/* Locked read-only ancestor System Tags card (strictly zero tag edit/delete controls) */}
      <section
        aria-label="برچسب‌های سیستمی قفل‌شده سند"
        data-testid="metadata-locked-system-tags"
        className="space-y-2 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-3"
      >
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
          <LockIcon className="h-3 w-3 shrink-0" />
          <span>برچسب‌های سیستمی (قفل‌شده و غیرقابل ویرایش دستی):</span>
        </div>
        <SystemTagChips tags={document.system_tags} variant="dark" />
      </section>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="min-w-0">
          <label
            htmlFor="edit-doc-number"
            className="mb-1.5 block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
          >
            شماره سند
          </label>
          <input
            id="edit-doc-number"
            type="text"
            required
            maxLength={DOCUMENT_NUMBER_MAX_LENGTH}
            value={documentNumber}
            onChange={(e) => setDocumentNumber(e.target.value)}
            className={`tabular-cell ${DARK_INPUT_CLASS}`}
          />
        </div>

        <DarkJalaliDateInput
          id="edit-doc-date"
          label="تاریخ سند (شمسی)"
          value={documentDate}
          onChange={setDocumentDate}
          disabled={submitting}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="min-w-0">
          <label
            htmlFor="edit-doc-source"
            className="mb-1.5 block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
          >
            مرجع / مبدا سند
          </label>
          <input
            id="edit-doc-source"
            type="text"
            required
            maxLength={DOCUMENT_SOURCE_MAX_LENGTH}
            value={documentSource}
            onChange={(e) => setDocumentSource(e.target.value)}
            className={DARK_INPUT_CLASS}
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor="edit-doc-class"
            className="mb-1.5 block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
          >
            سطح طبقه‌بندی
          </label>
          <ClassificationSelect
            id="edit-doc-class"
            required
            variant="dark"
            value={classificationLevel}
            onChange={(v) => {
              if (v) setClassificationLevel(v);
            }}
          />
          <p className="mt-1 text-[10px] leading-relaxed text-[var(--vault-workspace-text-muted)]">
            صرفاً برچسب اطلاع‌رسانی و قابل جست‌وجو؛ محدودکننده دسترسی نیست.
          </p>
        </div>
      </div>

      <div className="min-w-0">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label
            htmlFor="edit-doc-desc"
            className="block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
          >
            توضیحات
          </label>
          <span className="tabular-cell text-[10px] text-[var(--vault-workspace-text-muted)]">
            {toPersianDigits(description.length)} / {toPersianDigits(DESCRIPTION_MAX_LENGTH)}
          </span>
        </div>
        <textarea
          id="edit-doc-desc"
          rows={3}
          maxLength={DESCRIPTION_MAX_LENGTH}
          placeholder="توضیحات تکمیلی درباره سند..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full min-w-0 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 py-2 text-[12px] font-normal leading-relaxed text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] transition focus:border-[#F26513]/70 disabled:cursor-not-allowed disabled:opacity-60 vault-focus-ring"
        />
      </div>

      {error && (
        <div
          role="alert"
          data-testid="metadata-edit-error"
          className="flex items-start gap-2 rounded-[10px] border border-[var(--vault-error-border)] bg-[var(--vault-semantic-danger-tint)] px-3 py-2.5 text-[12px] font-medium leading-relaxed text-[var(--vault-error-text)]"
        >
          <ErrorAlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vault-semantic-danger)]" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}
    </DarkModalShell>
  );
};

interface NewVersionModalProps {
  document: DocumentResponse;
  onClose: () => void;
  onSubmit: (documentId: string, file: File, expectedVersion: number) => Promise<void>;
  /** Synchronizes workspace & open inspector after 409 VERSION_CONFLICT while keeping modal open (`Q2 = A`). */
  onRefreshRequested?: () => Promise<number | DocumentResponse | void>;
  /** Optional callback invoked immediately when version upload or sync returns HTTP 401 (`FR-008`). */
  onUnauthorized?: (persianMessage?: string) => void;
}

export const NewVersionModal: React.FC<NewVersionModalProps> = ({
  document,
  onClose,
  onSubmit,
  onRefreshRequested,
  onUnauthorized,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [syncedVersionNumber, setSyncedVersionNumber] = useState<number | null>(null);
  const [conflictError, setConflictError] = useState<ApiClientError | null>(null);
  const [syncSuccessMessage, setSyncSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorIsFileRelated, setErrorIsFileRelated] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    setSyncedVersionNumber(null);
  }, [document.id]);

  const effectiveExpectedVersion = Math.max(
    document.current_version_number,
    syncedVersionNumber ?? document.current_version_number,
  );
  const busy = submitting || refreshing;

  const handleFileChange = (nextFile: File | null) => {
    setFile(nextFile);
    if (nextFile && errorIsFileRelated) {
      setError(null);
      setErrorIsFileRelated(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || refreshing) {
      return;
    }
    setError(null);
    setErrorIsFileRelated(false);
    setConflictError(null);
    setSyncSuccessMessage(null);

    if (!file) {
      setError("انتخاب فایل نسخه جدید الزامی است.");
      setErrorIsFileRelated(true);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(document.id, file, effectiveExpectedVersion);
      onClose();
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      if (isVersionConflictError(err)) {
        setConflictError(err);
      } else {
        setError(resolveModalErrorMessage(err, "خطا در ثبت نسخه جدید."));
        setErrorIsFileRelated(isFileRelatedServerError(err));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleConflictRefresh = async () => {
    if (!onRefreshRequested || refreshing || submittingRef.current) {
      return;
    }
    setRefreshing(true);
    setError(null);
    setSyncSuccessMessage(null);
    try {
      const result = await onRefreshRequested();
      let returnedVersion: number | undefined;
      if (typeof result === "number" && Number.isFinite(result)) {
        returnedVersion = result;
      } else if (
        result &&
        typeof result === "object" &&
        "current_version_number" in result &&
        typeof result.current_version_number === "number"
      ) {
        returnedVersion = result.current_version_number;
      }

      const nextVersion = Math.max(
        document.current_version_number,
        returnedVersion ?? conflictError?.currentVersion ?? document.current_version_number,
      );
      setSyncedVersionNumber(nextVersion);
      setConflictError(null);
      setError(null);
      setSyncSuccessMessage(
        `نسخه جاری به v${toPersianDigits(nextVersion)} همگام‌سازی شد؛ اکنون می‌توانید فایل انتخاب‌شده را ثبت کنید.`,
      );
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      // Keep conflictError and selected file intact if refresh fails transiently.
      setError(resolveModalErrorMessage(err, "خطا در همگام‌سازی نسخه جاری سند."));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <DarkModalShell
      ariaLabel="ثبت نسخه جدید سند"
      title="ثبت نسخه جدید تغییرناپذیر"
      maxWidthClass="max-w-[480px]"
      testId="new-version-modal"
      headerIcon={
        <UploadVersionIcon className="h-[18px] w-[18px] text-[var(--vault-accent-orange-start)]" />
      }
      subtitle={
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--vault-workspace-text-secondary)]">
          <span>شماره سند:</span>
          <span
            dir="ltr"
            title={document.document_number}
            className="tabular-cell max-w-[180px] truncate font-semibold text-[var(--vault-workspace-text-primary)]"
          >
            {document.document_number}
          </span>
          <span aria-hidden="true" className="text-[var(--vault-workspace-text-muted)]">
            •
          </span>
          <span>نسخه مورد انتظار:</span>
          <span
            dir="ltr"
            data-testid="new-version-expected-badge"
            className="tabular-cell inline-flex shrink-0 items-center rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-2 py-0.5 text-[10px] font-semibold text-[var(--vault-workspace-text-primary)]"
          >
            v{toPersianDigits(effectiveExpectedVersion)}
          </span>
        </div>
      }
      busy={busy}
      submitLabel="ثبت نسخه جدید"
      submittingLabel={refreshing ? "در حال همگام‌سازی..." : "در حال ثبت..."}
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      <DarkFileDropzone
        id="new-version-file"
        label="فایل نسخه جدید *"
        file={file}
        onFileChange={handleFileChange}
        disabled={busy}
        helperText="نسخه‌های ثبت‌شده تغییرناپذیر هستند و جایگزین نسخه‌های قبلی نمی‌شوند • سقف پیش‌فرض ۵۰ مگابایت"
        testId="new-version-file-dropzone"
      />

      {syncSuccessMessage && (
        <div
          role="status"
          data-testid="new-version-sync-success"
          className="flex items-start gap-2 rounded-[10px] border border-[#22C55E]/30 bg-[var(--vault-semantic-success-tint)] px-3 py-2.5 text-[12px] font-medium leading-relaxed text-[var(--vault-semantic-success)]"
        >
          <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{syncSuccessMessage}</span>
        </div>
      )}

      {conflictError && (
        <div
          role="alert"
          data-testid="new-version-conflict-alert"
          className="space-y-2.5 rounded-[10px] border border-[#F59E0B]/40 bg-[var(--vault-semantic-warning-tint)] p-3.5 text-[12px]"
        >
          <div className="flex items-start gap-2">
            <ErrorAlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vault-semantic-warning)]" />
            <div className="min-w-0 space-y-1">
              <p className="font-bold text-[var(--vault-semantic-warning)]">
                تعارض نسخه هم‌زمان (VERSION_CONFLICT)
              </p>
              <p className="leading-relaxed text-[var(--vault-workspace-text-primary)]">
                {conflictError.persianMessage}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="tabular-cell inline-flex items-center gap-1 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2 py-0.5 text-[var(--vault-workspace-text-secondary)]">
              <span>نسخه مورد انتظار:</span>
              <span dir="ltr" className="font-semibold text-[var(--vault-workspace-text-primary)]">
                v{toPersianDigits(conflictError.expectedVersion ?? effectiveExpectedVersion)}
              </span>
            </span>
            {conflictError.currentVersion !== undefined && (
              <span className="tabular-cell inline-flex items-center gap-1 rounded-[6px] border border-[#F59E0B]/35 bg-[var(--vault-surface-primary)] px-2 py-0.5 text-[var(--vault-semantic-warning)]">
                <span>نسخه جاری سرور:</span>
                <span dir="ltr" className="font-bold">
                  v{toPersianDigits(conflictError.currentVersion)}
                </span>
              </span>
            )}
          </div>

          {error && (
            <p
              data-testid="new-version-refresh-error"
              className="rounded-[8px] border border-[var(--vault-error-border)] bg-[var(--vault-semantic-danger-tint)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--vault-error-text)]"
            >
              {error}
            </p>
          )}

          {onRefreshRequested && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConflictRefresh()}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#F59E0B]/45 bg-[var(--vault-surface-elevated)] px-3 py-1.5 text-[11px] font-semibold text-[var(--vault-semantic-warning)] transition hover:bg-[var(--vault-surface-active-pill)] disabled:cursor-not-allowed disabled:opacity-60 vault-focus-ring"
            >
              {refreshing ? (
                <SpinnerIcon className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <RefreshIcon className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>بارگذاری مجدد فهرست اسناد</span>
            </button>
          )}
        </div>
      )}

      {error && !conflictError && (
        <div
          role="alert"
          data-testid="new-version-modal-error"
          className="flex items-start gap-2 rounded-[10px] border border-[var(--vault-error-border)] bg-[var(--vault-semantic-danger-tint)] px-3 py-2.5 text-[12px] font-medium leading-relaxed text-[var(--vault-error-text)]"
        >
          <ErrorAlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vault-semantic-danger)]" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}
    </DarkModalShell>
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
