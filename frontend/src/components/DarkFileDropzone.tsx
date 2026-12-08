import React, { useRef, useState } from "react";

import { formatPersianFileSize } from "../utils/inspectorFormatters";
import { inspectFileClientAdvisory } from "../utils/modalValidation";
import { CloseIcon, FileDocIcon, UploadCloudIcon } from "./WorkspaceIcons";

export interface DarkFileDropzoneProps {
  id: string;
  label: string;
  file: File | null;
  onFileChange: (file: File | null) => void;
  disabled?: boolean;
  helperText?: string;
  testId?: string;
}

function hasFilePayload(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) {
    return false;
  }
  if (dataTransfer.files && dataTransfer.files.length > 0) {
    return true;
  }
  if (dataTransfer.types) {
    return Array.from(dataTransfer.types).includes("Files");
  }
  return false;
}

/**
 * Shared dark interactive Drag & Drop single-file upload zone for `UploadDocumentModal`
 * and `NewVersionModal`.
 *
 * - Keeps a real `sr-only` `<input type="file">` linked via `htmlFor={id}` for full
 *   keyboard accessibility and `userEvent.upload` compatibility.
 * - Uses a drag-depth counter (`dragDepthRef`) so crossing nested children never flickers
 *   the `#F26513` drag-over highlight.
 * - Deterministically selects `files[0]` on multi-file drops and ignores non-file drags.
 * - Resets `<input type="file">` value on «حذف فایل» so re-selecting the exact same file works.
 */
export const DarkFileDropzone: React.FC<DarkFileDropzoneProps> = ({
  id,
  label,
  file,
  onFileChange,
  disabled = false,
  helperText = "سقف پیش‌فرض حجم فایل ۵۰ مگابایت • بازرسی واقعی محتوا در سمت سرور",
  testId,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef<number>(0);
  const [isDragging, setIsDragging] = useState(false);

  const openFilePicker = () => {
    if (!disabled) {
      fileInputRef.current?.click();
    }
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    onFileChange(picked);
  };

  const handleClearFile = () => {
    if (disabled) {
      return;
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    onFileChange(null);
  };

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled || !hasFilePayload(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled || !hasFilePayload(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled || !hasFilePayload(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (disabled) {
      return;
    }
    const droppedFiles = event.dataTransfer?.files;
    if (droppedFiles && droppedFiles.length > 0) {
      onFileChange(droppedFiles[0]);
    }
  };

  const formattedSize = file ? formatPersianFileSize(file.size) : null;
  const advisory = file ? inspectFileClientAdvisory(file) : null;

  return (
    <div className="min-w-0 space-y-1.5">
      <label
        htmlFor={id}
        className="block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
      >
        {label}
      </label>

      <input
        ref={fileInputRef}
        id={id}
        type="file"
        required
        disabled={disabled}
        onChange={handleInputChange}
        className="sr-only"
      />

      <div
        data-testid={testId ?? `${id}-dropzone`}
        data-dragging={String(isDragging)}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`min-w-0 rounded-[12px] border border-dashed p-3.5 transition sm:p-4 ${
          isDragging
            ? "border-[var(--vault-accent-orange-start)] bg-[var(--vault-accent-orange-tint-10)]"
            : "border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] hover:border-[#3E4A5E]"
        } ${disabled ? "cursor-not-allowed opacity-70" : ""}`}
      >
        {!file ? (
          <div className="flex flex-col items-center gap-2.5 py-1 text-center">
            <span
              className={`flex h-10 w-10 items-center justify-center rounded-[10px] border transition ${
                isDragging
                  ? "border-[var(--vault-accent-orange-start)] bg-[var(--vault-accent-orange-tint-12)] text-[var(--vault-accent-orange-start)]"
                  : "border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] text-[var(--vault-workspace-text-secondary)]"
              }`}
            >
              <UploadCloudIcon className="h-5 w-5" />
            </span>

            <div className="space-y-1">
              <p className="text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]">
                {isDragging
                  ? "فایل را رها کنید تا انتخاب شود"
                  : "فایل را اینجا بکشید و رها کنید یا از سیستم انتخاب نمایید"}
              </p>
              <p className="text-[11px] leading-relaxed text-[var(--vault-workspace-text-muted)]">
                {helperText}
              </p>
            </div>

            <button
              type="button"
              disabled={disabled}
              onClick={openFilePicker}
              className="inline-flex items-center justify-center rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-3.5 py-1.5 text-[11px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:border-[#3E4A5E] hover:bg-[#232B38] disabled:cursor-not-allowed disabled:opacity-50 vault-focus-ring"
            >
              انتخاب فایل
            </button>
          </div>
        ) : (
          <div className="min-w-0 space-y-2.5">
            <div
              data-testid={testId ? `${testId}-selected-file` : `${id}-selected-file`}
              className="flex min-w-0 flex-col gap-2.5 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] text-[var(--vault-semantic-info)]">
                  <FileDocIcon className="h-4 w-4" />
                </span>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div
                    dir="ltr"
                    title={file.name}
                    className="truncate text-right text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
                  >
                    {file.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--vault-workspace-text-secondary)]">
                    {file.type ? (
                      <span dir="ltr" className="truncate font-mono text-[10px]">
                        {file.type}
                      </span>
                    ) : (
                      <span className="text-[10px] text-[var(--vault-workspace-text-muted)]">
                        بررسی نوع در سرور
                      </span>
                    )}
                    <span aria-hidden="true" className="text-[var(--vault-workspace-text-muted)]">
                      •
                    </span>
                    {formattedSize && (
                      <span
                        title={formattedSize.exactBytes}
                        className="tabular-cell shrink-0 font-medium text-[var(--vault-workspace-text-primary)]"
                      >
                        {formattedSize.readable}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={openFilePicker}
                  className="inline-flex items-center justify-center rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--vault-workspace-text-primary)] transition hover:bg-[var(--vault-surface-primary)] disabled:cursor-not-allowed disabled:opacity-50 vault-focus-ring"
                >
                  تغییر فایل
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handleClearFile}
                  className="inline-flex items-center justify-center gap-1 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:border-[var(--vault-error-border)] hover:bg-[var(--vault-semantic-danger-tint)] hover:text-[var(--vault-error-text)] disabled:cursor-not-allowed disabled:opacity-50 vault-focus-ring"
                >
                  <CloseIcon className="h-3 w-3 shrink-0" />
                  <span>حذف فایل</span>
                </button>
              </div>
            </div>

            {advisory && (
              <p
                data-testid={testId ? `${testId}-advisory` : `${id}-advisory`}
                className={
                  advisory.severity === "warning"
                    ? "rounded-[8px] border border-[#F59E0B]/30 bg-[var(--vault-semantic-warning-tint)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--vault-semantic-warning)]"
                    : "rounded-[8px] border border-[#38BDF8]/25 bg-[var(--vault-semantic-info-tint)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--vault-semantic-info)]"
                }
              >
                {advisory.message}
              </p>
            )}

            <p className="text-[10px] leading-relaxed text-[var(--vault-workspace-text-muted)]">
              {helperText}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
