import "@testing-library/jest-dom/vitest";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiClientError,
  type ArchiveApiClient,
  type DocumentResponse,
  type DocumentVersionResponse,
  type FolderResponse,
  type MeResponse,
} from "../api/client";
import App from "../App";
import {
  ARCHIVE_TOKEN_STORAGE_KEY,
  clearStoredToken,
  readStoredToken,
} from "../auth/tokenStorage";
import { DarkFileDropzone } from "../components/DarkFileDropzone";
import { DarkJalaliDateInput } from "../components/DarkJalaliDateInput";
import { DarkModalShell } from "../components/DarkModalShell";
import {
  MetadataEditModal,
  NewVersionModal,
  UploadDocumentModal,
  VersionHistoryDrawer,
} from "../components/DocumentModals";
import {
  DEFAULT_MAX_UPLOAD_BYTES,
  DEFAULT_UPLOAD_JALALI_DATE,
  DESCRIPTION_MAX_LENGTH,
  DOCUMENT_NUMBER_MAX_LENGTH,
  DOCUMENT_SOURCE_MAX_LENGTH,
  inspectFileClientAdvisory,
  isFileRelatedServerError,
  isUnauthorizedError,
  isVersionConflictError,
  JALALI_DATE_CALENDAR,
  resolveModalErrorMessage,
  validateMetadataEditForm,
  validateUploadForm,
} from "../utils/modalValidation";

afterEach(() => {
  vi.restoreAllMocks();
  clearStoredToken();
  window.sessionStorage.clear();
  window.localStorage.clear();
  cleanup();
});

describe("Slice 4 — Foundational Pure Validation & Error Helpers (modalValidation.ts)", () => {
  it("exports exact v0.1.0 backend limits and validates UploadDocumentModal inputs strictly", () => {
    expect(DOCUMENT_NUMBER_MAX_LENGTH).toBe(150);
    expect(DOCUMENT_SOURCE_MAX_LENGTH).toBe(255);
    expect(DESCRIPTION_MAX_LENGTH).toBe(4000);
    expect(DEFAULT_MAX_UPLOAD_BYTES).toBe(52_428_800);
    expect(DEFAULT_UPLOAD_JALALI_DATE).toBe("1403/01/01");
    expect(JALALI_DATE_CALENDAR).toBe("jalali");

    const sampleFile = new File(["%PDF-1.7\n"], "sample.pdf", {
      type: "application/pdf",
    });

    // Missing destination folder / file / blank required strings
    expect(
      validateUploadForm({
        folder_id: "   ",
        file: sampleFile,
        document_number: "DOC-1",
        document_date: "1403/12/30",
        document_source: "مالی",
        classification_level: "INTERNAL",
        description: "",
      }),
    ).toEqual({ ok: false, error: "انتخاب پوشه مقصد مجاز الزامی است." });

    expect(
      validateUploadForm({
        folder_id: "folder-1",
        file: null,
        document_number: "DOC-1",
        document_date: "1403/12/30",
        document_source: "مالی",
        classification_level: "INTERNAL",
        description: "",
      }),
    ).toEqual({ ok: false, error: "انتخاب فایل الزامی است." });

    expect(
      validateUploadForm({
        folder_id: "folder-1",
        file: sampleFile,
        document_number: "   \t ",
        document_date: "1403/12/30",
        document_source: "مالی",
        classification_level: "INTERNAL",
        description: "",
      }),
    ).toEqual({ ok: false, error: "وارد کردن شماره سند الزامی است." });

    expect(
      validateUploadForm({
        folder_id: "folder-1",
        file: sampleFile,
        document_number: "A".repeat(151),
        document_date: "1403/12/30",
        document_source: "مالی",
        classification_level: "INTERNAL",
        description: "",
      }),
    ).toEqual({ ok: false, error: "شماره سند نمی‌تواند بیش از ۱۵۰ کاراکتر باشد." });

    expect(
      validateUploadForm({
        folder_id: "folder-1",
        file: sampleFile,
        document_number: "DOC-1",
        document_date: "1403/12/30",
        document_source: "   ",
        classification_level: "INTERNAL",
        description: "",
      }),
    ).toEqual({ ok: false, error: "وارد کردن مرجع / مبدا سند الزامی است." });

    expect(
      validateUploadForm({
        folder_id: "folder-1",
        file: sampleFile,
        document_number: "DOC-1",
        document_date: "1403/12/30",
        document_source: "ب".repeat(256),
        classification_level: "INTERNAL",
        description: "",
      }),
    ).toEqual({ ok: false, error: "مرجع / مبدا سند نمی‌تواند بیش از ۲۵۵ کاراکتر باشد." });

    // Non-leap Esfand 30 rejected; leap year 1403/12/30 accepted
    expect(
      validateUploadForm({
        folder_id: "folder-1",
        file: sampleFile,
        document_number: "DOC-1",
        document_date: "1402/12/30",
        document_source: "مالی",
        classification_level: "INTERNAL",
        description: "",
      }).ok,
    ).toBe(false);

    expect(
      validateUploadForm({
        folder_id: "folder-1",
        file: sampleFile,
        document_number: "DOC-1",
        document_date: "1403/12/30",
        document_source: "مالی",
        classification_level: "INTERNAL",
        description: "ت".repeat(4001),
      }),
    ).toEqual({ ok: false, error: "توضیحات نمی‌تواند بیش از ۴۰۰۰ کاراکتر باشد." });

    const valid = validateUploadForm({
      folder_id: " folder-1 ",
      file: sampleFile,
      document_number: "  DOC-1403-88  ",
      document_date: "۱۴۰۳/۱۲/۳۰",
      document_source: "  اداره کل مالی  ",
      classification_level: "CONFIDENTIAL",
      description: "   ",
    });

    expect(valid).toEqual({
      ok: true,
      value: {
        folder_id: "folder-1",
        file: sampleFile,
        document_number: "DOC-1403-88",
        document_date: "1403/12/30",
        document_date_calendar: "jalali",
        document_source: "اداره کل مالی",
        classification_level: "CONFIDENTIAL",
        description: undefined,
      },
    });
  });

  it("enforces strict 5-field PATCH .../metadata allowlist and maps advisories & server errors safely", () => {
    const emptyDescEdit = validateMetadataEditForm({
      document_number: "  DOC-200  ",
      document_date: "1403/06/15",
      document_source: "  واحد حقوقی  ",
      classification_level: "RESTRICTED",
      description: "   ",
    });

    expect(emptyDescEdit).toEqual({
      ok: true,
      value: {
        document_number: "DOC-200",
        document_date: "1403/06/15",
        document_date_calendar: "jalali",
        document_source: "واحد حقوقی",
        classification_level: "RESTRICTED",
        description: null,
      },
    });

    if (emptyDescEdit.ok) {
      expect(Object.keys(emptyDescEdit.value).sort()).toEqual([
        "classification_level",
        "description",
        "document_date",
        "document_date_calendar",
        "document_number",
        "document_source",
      ]);
    }

    expect(
      validateMetadataEditForm({
        document_number: "   ",
        document_date: "1403/06/15",
        document_source: "مالی",
        classification_level: "PUBLIC",
        description: "",
      }),
    ).toEqual({ ok: false, error: "وارد کردن شماره سند الزامی است." });

    expect(
      validateMetadataEditForm({
        document_number: "DOC-200",
        document_date: "1402/12/30",
        document_source: "مالی",
        classification_level: "PUBLIC",
        description: "",
      }).ok,
    ).toBe(false);

    // Non-blocking client file advisories
    const emptyFile = new File([], "empty.pdf", { type: "application/pdf" });
    expect(inspectFileClientAdvisory(emptyFile)).toEqual({
      severity: "warning",
      message: expect.stringContaining("۰ بایت"),
    });

    const oversizedFile = new File(["x"], "huge.pdf", { type: "application/pdf" });
    Object.defineProperty(oversizedFile, "size", { value: DEFAULT_MAX_UPLOAD_BYTES + 1 });
    expect(inspectFileClientAdvisory(oversizedFile)).toEqual({
      severity: "warning",
      message: expect.stringContaining("۵۰ مگابایت"),
    });

    const untypedFile = new File(["hello"], "notes.bin", { type: "" });
    expect(inspectFileClientAdvisory(untypedFile)).toEqual({
      severity: "info",
      message: expect.stringContaining("سمت سرور"),
    });

    const normalPdf = new File(["%PDF-1.7"], "ok.pdf", { type: "application/pdf" });
    expect(inspectFileClientAdvisory(normalPdf)).toBeNull();

    // Error classifiers & safe Persian mapping without leaking tokens
    const err401 = new ApiClientError({ status: 401, code: "UNAUTHORIZED", message: "Expired" });
    const err409 = new ApiClientError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: "Conflict",
      expectedVersion: 2,
      currentVersion: 3,
    });
    const err413 = new ApiClientError({ status: 413, code: "PAYLOAD_TOO_LARGE", message: "Too big" });
    const err415 = new ApiClientError({ status: 415, code: "UNSUPPORTED_MEDIA_TYPE", message: "Bad" });
    const err503 = new ApiClientError({ status: 503, code: "AUDIT_UNAVAILABLE", message: "Down" });

    expect(isUnauthorizedError(err401)).toBe(true);
    expect(isUnauthorizedError(err409)).toBe(false);
    expect(isVersionConflictError(err409)).toBe(true);
    expect(isFileRelatedServerError(err413)).toBe(true);
    expect(isFileRelatedServerError(err415)).toBe(true);
    expect(isFileRelatedServerError(err503)).toBe(false);

    expect(resolveModalErrorMessage(err413, "خطای عمومی")).toContain("سقف مجاز");
    expect(resolveModalErrorMessage(err415, "خطای عمومی")).toContain("بازرسی محتوایی");
    expect(resolveModalErrorMessage(err503, "خطای عمومی")).toContain("Fail-Closed");

    const networkErr = new Error("TypeError: secret-jwt-leak-xyz");
    const safeMsg = resolveModalErrorMessage(networkErr, "خطا در ارتباط با سرور.");
    expect(safeMsg).toBe("خطا در ارتباط با سرور.");
    expect(safeMsg).not.toContain("secret-jwt-leak-xyz");
  });
});

describe("Slice 4 — US1: Shared DarkModalShell (z-50), DarkFileDropzone & DarkJalaliDateInput", () => {
  it("enforces z-50 dark chrome, max 1 orange CTA, busy submit lock, document-level Escape isolation, focus restoration, and 320px overflow safety", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const windowEscapeSpy = vi.fn();
    window.addEventListener("keydown", windowEscapeSpy);

    const Harness: React.FC = () => {
      const [open, setOpen] = useState(false);
      const [busy, setBusy] = useState(false);

      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            باز کردن مودال
          </button>
          <button type="button" onClick={() => setBusy((b) => !b)}>
            تغییر وضعیت ارسال
          </button>
          {open && (
            <DarkModalShell
              ariaLabel="مودال آزمایشی"
              title="عنوان مودال تاریک"
              busy={busy}
              submitLabel="ثبت آزمایشی"
              submittingLabel="در حال ارسال..."
              onSubmit={onSubmit}
              onClose={() => setOpen(false)}
              testId="sample-dark-modal"
            >
              <input aria-label="فیلد نمونه" type="text" defaultValue="مقدار" />
            </DarkModalShell>
          )}
        </div>
      );
    };

    try {
      render(<Harness />);

      // Conditionally unmounted when closed
      expect(screen.queryByRole("dialog", { name: "مودال آزمایشی" })).not.toBeInTheDocument();

      const openTrigger = screen.getByRole("button", { name: "باز کردن مودال" });
      await user.click(openTrigger);

      const dialog = screen.getByRole("dialog", { name: "مودال آزمایشی" });
      expect(dialog).toHaveAttribute("aria-modal", "true");
      expect(dialog).toHaveClass("z-50");

      const panel = within(dialog).getByTestId("sample-dark-modal-panel");
      expect(panel).toHaveClass(
        "w-full",
        "overflow-hidden",
        "bg-[var(--vault-surface-primary)]",
      );
      expect(dialog.querySelector("fieldset")).toHaveClass("min-w-0");
      expect(dialog.querySelector(".overflow-y-auto")).toHaveClass("overflow-x-hidden");

      // Strictly 1 orange primary CTA inside modal, 0 legacy light classes
      expect(dialog.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
      expect(dialog.querySelectorAll('[data-primary-cta="true"]')).toHaveLength(1);
      expect(dialog.innerHTML).not.toMatch(/\bbg-white\b|\bbg-indigo-600\b|\bbg-slate-50\b/);

      // Toggle busy=true -> locks submit, cancel, close, inputs, backdrop, and Escape
      fireEvent.click(screen.getByRole("button", { name: "تغییر وضعیت ارسال" }));
      const busySubmit = within(dialog).getByRole("button", { name: "در حال ارسال..." });
      expect(busySubmit).toBeDisabled();
      expect(busySubmit).toHaveAttribute("aria-busy", "true");
      expect(within(dialog).getByRole("button", { name: "انصراف" })).toBeDisabled();
      expect(within(dialog).getByRole("button", { name: "بستن" })).toBeDisabled();
      expect(within(dialog).getByLabelText("فیلد نمونه")).toBeDisabled();

      await user.keyboard("{Escape}");
      expect(screen.getByRole("dialog", { name: "مودال آزمایشی" })).toBeInTheDocument();
      fireEvent.click(dialog);
      expect(screen.getByRole("dialog", { name: "مودال آزمایشی" })).toBeInTheDocument();

      // Toggle busy=false -> Escape closes ONLY modal and stops propagation before window
      fireEvent.click(screen.getByRole("button", { name: "تغییر وضعیت ارسال" }));
      windowEscapeSpy.mockClear();
      await user.keyboard("{Escape}");

      expect(screen.queryByRole("dialog", { name: "مودال آزمایشی" })).not.toBeInTheDocument();
      expect(windowEscapeSpy).not.toHaveBeenCalled();
      expect(openTrigger).toHaveFocus();
    } finally {
      window.removeEventListener("keydown", windowEscapeSpy);
    }
  });

  it("handles DarkFileDropzone drag highlight, multi-file first pick, non-file drag ignore, and clear-then-reselect same file", async () => {
    const user = userEvent.setup();
    const onFileChangeSpy = vi.fn();

    const DropzoneHarness: React.FC = () => {
      const [file, setFile] = useState<File | null>(null);
      return (
        <DarkFileDropzone
          id="test-drop-file"
          label="فایل سند *"
          file={file}
          onFileChange={(next) => {
            onFileChangeSpy(next);
            setFile(next);
          }}
          testId="test-dropzone"
        />
      );
    };

    render(<DropzoneHarness />);

    const dropzone = screen.getByTestId("test-dropzone");
    expect(dropzone).toHaveAttribute("data-dragging", "false");

    // Non-file drag MUST NOT activate dragging highlight or corrupt state
    fireEvent.dragEnter(dropzone, {
      dataTransfer: { types: ["text/plain"], files: [] },
    });
    expect(dropzone).toHaveAttribute("data-dragging", "false");

    const firstFile = new File(["%PDF-1.7\n1234567890"], "first-contract.pdf", {
      type: "application/pdf",
    });
    const secondFile = new File(["%PDF-1.7\nsecond"], "second-ignored.pdf", {
      type: "application/pdf",
    });

    // Drag over with files -> highlights orange
    fireEvent.dragEnter(dropzone, {
      dataTransfer: { types: ["Files"], files: [firstFile, secondFile] },
    });
    expect(dropzone).toHaveAttribute("data-dragging", "true");
    expect(dropzone).toHaveClass("border-[var(--vault-accent-orange-start)]");

    // Drop multiple files -> deterministically selects files[0]
    fireEvent.drop(dropzone, {
      dataTransfer: { types: ["Files"], files: [firstFile, secondFile] },
    });
    expect(dropzone).toHaveAttribute("data-dragging", "false");

    const selectedCard = screen.getByTestId("test-dropzone-selected-file");
    expect(within(selectedCard).getByText("first-contract.pdf")).toHaveAttribute("dir", "ltr");
    expect(within(selectedCard).getByText("application/pdf")).toHaveAttribute("dir", "ltr");
    expect(within(selectedCard).getByText("۱۹ بایت")).toHaveClass("tabular-cell");
    expect(screen.queryByText("second-ignored.pdf")).not.toBeInTheDocument();

    // Dropping a non-file payload while a file is selected preserves existing file
    fireEvent.drop(dropzone, {
      dataTransfer: { types: ["text/plain"], files: [] },
    });
    expect(within(selectedCard).getByText("first-contract.pdf")).toBeInTheDocument();

    // Buttons «تغییر فایل» and «حذف فایل» MUST NOT use primary orange CTA style
    expect(screen.getByRole("button", { name: "تغییر فایل" })).not.toHaveClass("vault-cta-orange");
    const clearBtn = screen.getByRole("button", { name: "حذف فایل" });
    expect(clearBtn).not.toHaveClass("vault-cta-orange");

    // Clear resets <input type="file"> value so re-selecting the exact same file fires onChange
    const fileInput = screen.getByLabelText("فایل سند *") as HTMLInputElement;
    await user.click(clearBtn);
    expect(fileInput.value).toBe("");
    expect(screen.queryByTestId("test-dropzone-selected-file")).not.toBeInTheDocument();

    onFileChangeSpy.mockClear();
    await user.upload(fileInput, firstFile);
    expect(onFileChangeSpy).toHaveBeenCalledWith(firstFile);
    expect(screen.getByText("first-contract.pdf")).toBeInTheDocument();
  });

  it("validates DarkJalaliDateInput live leap years (Q3 = A) without introducing extra role=alert nodes", async () => {
    const user = userEvent.setup();

    const JalaliHarness: React.FC = () => {
      const [val, setVal] = useState("1403/12/30");
      return (
        <DarkJalaliDateInput
          id="test-jalali-date"
          label="تاریخ سند (شمسی) *"
          value={val}
          onChange={setVal}
        />
      );
    };

    render(<JalaliHarness />);

    const input = screen.getByLabelText("تاریخ سند (شمسی) *");
    expect(input).toHaveAttribute("dir", "ltr");
    expect(input).toHaveAttribute("placeholder", "1403/06/15");
    expect(input).toHaveClass("tabular-cell");
    expect(input).toHaveAttribute("aria-invalid", "false");
    expect(screen.queryByTestId("test-jalali-date-invalid-hint")).not.toBeInTheDocument();

    // Change to non-leap Esfand 30 (1402/12/30) -> aria-invalid="true" + polite hint, ZERO role="alert"
    await user.clear(input);
    await user.type(input, "1402/12/30");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByTestId("test-jalali-date-invalid-hint")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeWriteMe(): MeResponse {
  return {
    user: {
      id: "44444444-4444-4444-4444-444444444444",
      external_subject: "oidc-writer",
      username: "vault_writer",
      display_name: "نگار محمدی",
      email: null,
      is_super_admin: false,
      is_active: true,
      created_at: "2025-03-20T07:00:00Z",
    },
    groups: [
      {
        id: "55555555-5555-5555-5555-555555555555",
        name: "گروه مالی",
        is_group_admin: false,
      },
    ],
    administered_group_ids: [],
  };
}

const WRITABLE_FOLDER_A: FolderResponse = {
  id: "folder-w-a",
  parent_id: null,
  name: "بایگانی مالی",
  system_tags: [],
  effective_permission: "WRITE",
  created_at: "2025-03-20T08:00:00Z",
};

const WRITABLE_FOLDER_B: FolderResponse = {
  id: "folder-w-b",
  parent_id: null,
  name: "قراردادهای کلان",
  system_tags: [],
  effective_permission: "ADMIN",
  created_at: "2025-03-20T08:00:00Z",
};

const UPLOADED_DOC_RESULT: DocumentResponse = {
  id: "doc-uploaded-1",
  folder_id: WRITABLE_FOLDER_B.id,
  document_number: "UPL-1403-900",
  document_date: "2025-03-20",
  document_date_jalali: "1403/12/30",
  document_source: "اداره کل قراردادها",
  classification_level: "CONFIDENTIAL",
  description: "سند بارگذاری‌شده با تست خودکار",
  current_version_number: 1,
  latest_version_id: "ver-upl-1",
  system_tags: ["قراردادهای کلان"],
  uploaded_by: "44444444-4444-4444-4444-444444444444",
  effective_permission: "ADMIN",
  created_at: "2025-03-20T10:00:00Z",
  updated_at: "2025-03-20T10:00:00Z",
};

describe("Slice 4 — US2: Dark RTL UploadDocumentModal (Q1 = A, Q3 = A)", () => {
  it("renders fixed dark folder badge in active-folder mode vs required «پوشه مقصد *» select at vault root, with 0 legacy light classes and 1 orange CTA", async () => {
    const onClose = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    // 1. Active writable folder mode -> fixed dark badge, no <select>
    const { unmount } = render(
      <UploadDocumentModal
        folderId={WRITABLE_FOLDER_A.id}
        folderName={WRITABLE_FOLDER_A.name}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    const activeDialog = screen.getByRole("dialog", { name: "بارگذاری سند جدید" });
    expect(activeDialog).toHaveClass("z-50");
    expect(within(activeDialog).getByTestId("upload-fixed-folder-badge")).toHaveTextContent(
      "بایگانی مالی",
    );
    expect(within(activeDialog).queryByLabelText("پوشه مقصد *")).not.toBeInTheDocument();
    expect(activeDialog.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(
      within(activeDialog).getByRole("button", { name: "ثبت و بارگذاری" }),
    ).toHaveClass("vault-cta-orange");
    expect(activeDialog.innerHTML).not.toMatch(/\bbg-white\b|\bbg-indigo-600\b|\bbg-slate-50\b/);
    unmount();

    // 2. Root mode -> required dark «پوشه مقصد *» <select> populated strictly from writableFolders
    render(
      <UploadDocumentModal
        writableFolders={[WRITABLE_FOLDER_A, WRITABLE_FOLDER_B]}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    const rootDialog = screen.getByRole("dialog", { name: "بارگذاری سند جدید" });
    const folderSelect = within(rootDialog).getByLabelText("پوشه مقصد *") as HTMLSelectElement;
    expect(folderSelect).toBeRequired();
    expect(Array.from(folderSelect.options).map((o) => o.text)).toEqual([
      "بایگانی مالی",
      "قراردادهای کلان",
    ]);
    expect(within(rootDialog).queryByTestId("upload-fixed-folder-badge")).not.toBeInTheDocument();
  });

  it("blocks invalid inputs client-side preserving values with 0 network calls, supports Drag & Drop + file swap/clear, and clears stale 413/415 banners on replacement", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSubmit = vi.fn().mockRejectedValueOnce(
      new ApiClientError({
        status: 415,
        code: "UNSUPPORTED_MEDIA_TYPE",
        message: "Disallowed content",
      }),
    );

    render(
      <UploadDocumentModal
        folderId={WRITABLE_FOLDER_A.id}
        folderName={WRITABLE_FOLDER_A.name}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "بارگذاری سند جدید" });
    const submitBtn = within(dialog).getByRole("button", { name: "ثبت و بارگذاری" });

    // 1. Missing file -> blocked with 0 calls
    await user.click(submitBtn);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("انتخاب فایل الزامی است.");
    expect(onSubmit).not.toHaveBeenCalled();

    // 2. Attach file via Drag & Drop -> missing-file error clears immediately
    const dropzone = within(dialog).getByTestId("upload-file-dropzone");
    const droppedPdf = new File(["%PDF-1.7\n%%EOF\n"], "archive-upload.pdf", {
      type: "application/pdf",
    });
    fireEvent.drop(dropzone, {
      dataTransfer: { types: ["Files"], files: [droppedPdf] },
    });
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    expect(within(dialog).getByText("archive-upload.pdf")).toHaveAttribute("dir", "ltr");
    expect(within(dialog).getByText("application/pdf")).toHaveAttribute("dir", "ltr");

    // 3. Whitespace-only document_number -> blocked preserving selected file & source
    const docNumberInput = within(dialog).getByLabelText("شماره سند *");
    const docSourceInput = within(dialog).getByLabelText("مرجع / مبدا سند *");
    await user.type(docNumberInput, "   ");
    await user.type(docSourceInput, "واحد مالی");
    await user.click(submitBtn);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("وارد کردن شماره سند الزامی است.");
    expect(docSourceInput).toHaveValue("واحد مالی");
    expect(within(dialog).getByText("archive-upload.pdf")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    // 4. Valid docNumber, whitespace-only document_source -> blocked
    await user.clear(docNumberInput);
    await user.type(docNumberInput, "DOC-1403-77");
    await user.clear(docSourceInput);
    await user.type(docSourceInput, "   ");
    await user.click(submitBtn);
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "وارد کردن مرجع / مبدا سند الزامی است.",
    );
    expect(docNumberInput).toHaveValue("DOC-1403-77");
    expect(onSubmit).not.toHaveBeenCalled();

    // 5. Invalid non-leap Jalali date (1402/12/30) -> blocked preserving all fields
    await user.clear(docSourceInput);
    await user.type(docSourceInput, "واحد مالی");
    const dateInput = within(dialog).getByLabelText("تاریخ سند (شمسی) *");
    await user.clear(dateInput);
    await user.type(dateInput, "1402/12/30");
    await user.click(submitBtn);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("تاریخ سند شمسی نامعتبر است");
    expect(docNumberInput).toHaveValue("DOC-1403-77");
    expect(docSourceInput).toHaveValue("واحد مالی");
    expect(onSubmit).not.toHaveBeenCalled();

    // 6. Valid leap date -> server rejects with 415 -> selecting replacement file clears stale 415 error
    await user.clear(dateInput);
    await user.type(dateInput, "1403/12/30");
    await user.click(submitBtn);

    const errAlert = await within(dialog).findByRole("alert");
    expect(errAlert).toHaveTextContent("بازرسی محتوایی");
    expect(docNumberInput).toHaveValue("DOC-1403-77");

    const cleanFile = new File(["%PDF-1.7\nclean\n"], "clean-v1.pdf", {
      type: "application/pdf",
    });
    const fileInput = within(dialog).getByLabelText("فایل سند *") as HTMLInputElement;
    await user.upload(fileInput, cleanFile);
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    expect(within(dialog).getByText("clean-v1.pdf")).toBeInTheDocument();
  });

  it("locks in-flight submit inside App, dispatches exact DocumentUploadInput via «ثبت و بارگذاری» (Q1 = A), and refreshes the documents table", async () => {
    const user = userEvent.setup();
    const deferredUpload = createDeferred<DocumentResponse>();

    let uploaded = false;
    const uploadDocument = vi.fn().mockImplementation(() => deferredUpload.promise);
    const searchDocuments = vi.fn().mockImplementation(() =>
      Promise.resolve({
        items: uploaded ? [UPLOADED_DOC_RESULT] : [],
        pagination: {
          page: 1,
          page_size: 20,
          total_items: uploaded ? 1 : 0,
          total_pages: uploaded ? 1 : 0,
        },
      }),
    );

    const client = {
      getMe: vi.fn().mockResolvedValue(makeWriteMe()),
      listFolders: vi.fn().mockResolvedValue({
        items: [WRITABLE_FOLDER_A, WRITABLE_FOLDER_B],
        pagination: { page: 1, page_size: 20, total_items: 2, total_pages: 1 },
      }),
      searchDocuments,
      uploadDocument,
    } as unknown as ArchiveApiClient;

    render(<App apiClient={client} initialMe={makeWriteMe()} />);

    const openUploadBtn = await screen.findByTestId("vault-primary-upload-cta");
    await user.click(openUploadBtn);

    const dialog = await screen.findByRole("dialog", { name: "بارگذاری سند جدید" });
    await user.selectOptions(within(dialog).getByLabelText("پوشه مقصد *"), WRITABLE_FOLDER_B.id);

    const samplePdf = new File(["%PDF-1.7\n%%EOF\n"], "contract-900.pdf", {
      type: "application/pdf",
    });
    await user.upload(within(dialog).getByLabelText("فایل سند *") as HTMLInputElement, samplePdf);
    await user.type(within(dialog).getByLabelText("شماره سند *"), "UPL-1403-900");
    const dateInput = within(dialog).getByLabelText("تاریخ سند (شمسی) *");
    await user.clear(dateInput);
    await user.type(dateInput, "1403/12/30");
    await user.type(within(dialog).getByLabelText("مرجع / مبدا سند *"), "اداره کل قراردادها");
    await user.selectOptions(
      within(dialog).getByLabelText("سطح طبقه‌بندی (اطلاع‌رسانی) *"),
      "CONFIDENTIAL",
    );
    await user.type(
      within(dialog).getByLabelText("توضیحات (اختیاری)"),
      "سند بارگذاری‌شده با تست خودکار",
    );

    await user.click(within(dialog).getByRole("button", { name: "ثبت و بارگذاری" }));

    // In-flight submit lock blocks duplicate click, Escape, and backdrop dismissal
    const loadingBtn = within(dialog).getByRole("button", { name: "در حال بارگذاری..." });
    expect(loadingBtn).toBeDisabled();
    expect(loadingBtn).toHaveAttribute("aria-busy", "true");
    await user.click(loadingBtn);
    await user.keyboard("{Escape}");
    fireEvent.click(dialog);
    expect(screen.getByRole("dialog", { name: "بارگذاری سند جدید" })).toBeInTheDocument();
    expect(uploadDocument).toHaveBeenCalledTimes(1);
    expect(uploadDocument).toHaveBeenCalledWith({
      folder_id: WRITABLE_FOLDER_B.id,
      file: samplePdf,
      document_number: "UPL-1403-900",
      document_date: "1403/12/30",
      document_date_calendar: "jalali",
      document_source: "اداره کل قراردادها",
      classification_level: "CONFIDENTIAL",
      description: "سند بارگذاری‌شده با تست خودکار",
    });

    // Resolve upload -> modal closes and documents table refreshes live
    uploaded = true;
    deferredUpload.resolve(UPLOADED_DOC_RESULT);

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "بارگذاری سند جدید" })).not.toBeInTheDocument();
    });
    expect(await screen.findByText("UPL-1403-900")).toBeInTheDocument();
  });
});

describe("Slice 4 — US3: Dark RTL NewVersionModal & Live 409 VERSION_CONFLICT Recovery (Q2 = A)", () => {
  it("renders dark header context, blocks empty-file submit, handles refresh network failure preserving conflict & file, and locks in-flight submit", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const doc = {
      ...UPLOADED_DOC_RESULT,
      id: "doc-ver-unit",
      document_number: "VER-1403-10",
      current_version_number: 2,
    };
    const deferredSubmit = createDeferred<void>();
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: "VERSION_CONFLICT",
          message: "Expected 2, current 3",
          expectedVersion: 2,
          currentVersion: 3,
        }),
      )
      .mockImplementationOnce(() => deferredSubmit.promise);

    const onRefreshRequested = vi
      .fn()
      .mockRejectedValueOnce(new Error("Temporary network failure"))
      .mockResolvedValueOnce(3);

    render(
      <NewVersionModal
        document={doc}
        onClose={onClose}
        onSubmit={onSubmit}
        onRefreshRequested={onRefreshRequested}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "ثبت نسخه جدید سند" });
    expect(dialog).toHaveClass("z-50");
    expect(within(dialog).getByText("VER-1403-10")).toHaveAttribute("dir", "ltr");
    expect(within(dialog).getByTestId("new-version-expected-badge")).toHaveTextContent("v۲");
    expect(dialog.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(dialog.innerHTML).not.toMatch(/\bbg-white\b|\bbg-indigo-600\b|\bbg-slate-50\b/);

    // 1. Submit without file -> blocked with 0 calls
    await user.click(within(dialog).getByRole("button", { name: "ثبت نسخه جدید" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "انتخاب فایل نسخه جدید الزامی است.",
    );
    expect(onSubmit).not.toHaveBeenCalled();

    // 2. Drop file -> trigger 409 -> dark amber conflict alert preserves selected file
    const dropzone = within(dialog).getByTestId("new-version-file-dropzone");
    const vFile = new File(["%PDF-1.7\nrevision\n"], "rev-next.pdf", {
      type: "application/pdf",
    });
    fireEvent.drop(dropzone, {
      dataTransfer: { types: ["Files"], files: [vFile] },
    });
    expect(within(dialog).getByText("rev-next.pdf")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "ثبت نسخه جدید" }));
    const conflictAlert = await within(dialog).findByTestId("new-version-conflict-alert");
    expect(conflictAlert).toHaveAttribute("role", "alert");
    expect(conflictAlert).toHaveTextContent("VERSION_CONFLICT");
    expect(within(dialog).getByText("rev-next.pdf")).toBeInTheDocument();

    // 3. Transient refresh failure -> keeps conflictError & file intact, unlocks refreshing
    const refreshBtn = within(conflictAlert).getByRole("button", {
      name: "بارگذاری مجدد فهرست اسناد",
    });
    expect(refreshBtn).not.toHaveClass("vault-cta-orange");
    await user.click(refreshBtn);

    expect(
      await within(conflictAlert).findByTestId("new-version-refresh-error"),
    ).toHaveTextContent("خطا در همگام‌سازی نسخه جاری سند.");
    expect(within(dialog).getByTestId("new-version-conflict-alert")).toBeInTheDocument();
    expect(within(dialog).getByText("rev-next.pdf")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // 4. Retry refresh succeeds -> stays open, clears amber alert, upgrades expected_version to v۳, shows green banner
    await user.click(refreshBtn);
    const syncBanner = await within(dialog).findByTestId("new-version-sync-success");
    expect(syncBanner).toHaveAttribute("role", "status");
    expect(syncBanner).toHaveTextContent(
      "نسخه جاری به v۳ همگام‌سازی شد؛ اکنون می‌توانید فایل انتخاب‌شده را ثبت کنید.",
    );
    expect(within(dialog).queryByTestId("new-version-conflict-alert")).not.toBeInTheDocument();
    expect(within(dialog).getByTestId("new-version-expected-badge")).toHaveTextContent("v۳");
    expect(within(dialog).getByText("rev-next.pdf")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // 5. One-click retry submits with expected_version=3 and locks while in flight
    await user.click(within(dialog).getByRole("button", { name: "ثبت نسخه جدید" }));
    const busyBtn = within(dialog).getByRole("button", { name: "در حال ثبت..." });
    expect(busyBtn).toBeDisabled();
    expect(busyBtn).toHaveAttribute("aria-busy", "true");
    expect(onSubmit).toHaveBeenLastCalledWith(doc.id, vFile, 3);

    deferredSubmit.resolve(undefined);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("performs end-to-end Q2=A live 409 recovery inside App keeping NewVersionModal open over z-40 inspector, and isolates stacked Escape & Ctrl+K", async () => {
    const user = userEvent.setup();

    const docV2: DocumentResponse = {
      ...UPLOADED_DOC_RESULT,
      id: "doc-live-conflict",
      document_number: "CONF-1403-22",
      current_version_number: 2,
      latest_version_id: "ver-c-2",
    };
    const docV3: DocumentResponse = {
      ...docV2,
      current_version_number: 3,
      latest_version_id: "ver-c-3",
    };
    const docV4: DocumentResponse = {
      ...docV2,
      current_version_number: 4,
      latest_version_id: "ver-c-4",
    };

    const ver2: DocumentVersionResponse = {
      id: "ver-c-2",
      document_id: docV2.id,
      version_number: 2,
      original_filename: "conf-v2.pdf",
      detected_content_type: "application/pdf",
      size_bytes: 2048,
      sha256_digest: "a".repeat(64),
      uploaded_by: docV2.uploaded_by,
      created_at: "2025-03-20T09:00:00Z",
    };
    const ver3: DocumentVersionResponse = {
      ...ver2,
      id: "ver-c-3",
      version_number: 3,
      original_filename: "conf-v3-server.pdf",
      created_at: "2025-03-20T10:00:00Z",
    };
    const ver4: DocumentVersionResponse = {
      ...ver2,
      id: "ver-c-4",
      version_number: 4,
      original_filename: "my-preserved-v4.pdf",
      created_at: "2025-03-20T11:00:00Z",
    };

    let serverDoc = docV2;
    let serverVersions: DocumentVersionResponse[] = [ver2];

    const uploadDocumentVersion = vi
      .fn()
      .mockImplementationOnce(() => {
        serverDoc = docV3;
        serverVersions = [ver3, ver2];
        return Promise.reject(
          new ApiClientError({
            status: 409,
            code: "VERSION_CONFLICT",
            message: "Expected 2, current 3",
            expectedVersion: 2,
            currentVersion: 3,
          }),
        );
      })
      .mockImplementationOnce(() => {
        serverDoc = docV4;
        serverVersions = [ver4, ver3, ver2];
        return Promise.resolve(ver4);
      });

    const client = {
      getMe: vi.fn().mockResolvedValue(makeWriteMe()),
      listFolders: vi.fn().mockResolvedValue({
        items: [WRITABLE_FOLDER_B],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
      searchDocuments: vi.fn().mockImplementation(() =>
        Promise.resolve({
          items: [serverDoc],
          pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
        }),
      ),
      listDocumentVersions: vi.fn().mockImplementation(() =>
        Promise.resolve({ items: serverVersions }),
      ),
      uploadDocumentVersion,
    } as unknown as ArchiveApiClient;

    render(<App apiClient={client} initialMe={makeWriteMe()} />);

    // Open z-40 Document Inspector first
    await user.click(await screen.findByRole("button", { name: "CONF-1403-22" }));
    const inspector = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });

    // Launch z-50 NewVersionModal from Inspector Sticky Footer -> test Escape & backdrop close ONLY top modal
    await user.click(within(inspector).getByTestId("inspector-footer-new-version"));
    const stackedModal = await screen.findByRole("dialog", { name: "ثبت نسخه جدید سند" });

    // Ctrl+K MUST NOT hijack focus into TopHeaderBar search
    const quickSearch = screen.getByLabelText("جست‌وجوی سریع اسناد");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(quickSearch).not.toHaveFocus();

    // Real user Escape closes ONLY top z-50 modal, leaving z-40 inspector open
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "ثبت نسخه جدید سند" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "تاریخچه نسخه‌های سند" })).toBeInTheDocument();

    // Reopen -> backdrop click closes ONLY top z-50 modal
    await user.click(within(inspector).getByTestId("inspector-footer-new-version"));
    const backdropModal = await screen.findByRole("dialog", { name: "ثبت نسخه جدید سند" });
    fireEvent.click(backdropModal);
    expect(screen.queryByRole("dialog", { name: "ثبت نسخه جدید سند" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "تاریخچه نسخه‌های سند" })).toBeInTheDocument();

    // Reopen -> upload file -> trigger 409 -> click «بارگذاری مجدد فهرست اسناد» -> modal stays open & synced -> one-click retry succeeds!
    await user.click(within(inspector).getByTestId("inspector-footer-new-version"));
    const modal = await screen.findByRole("dialog", { name: "ثبت نسخه جدید سند" });
    const myFile = new File(["%PDF-1.7\nfinal-v4\n"], "my-preserved-v4.pdf", {
      type: "application/pdf",
    });
    await user.upload(
      within(modal).getByLabelText("فایل نسخه جدید *") as HTMLInputElement,
      myFile,
    );
    await user.click(within(modal).getByRole("button", { name: "ثبت نسخه جدید" }));

    const refreshBtn = await within(modal).findByRole("button", {
      name: "بارگذاری مجدد فهرست اسناد",
    });
    await user.click(refreshBtn);

    // Modal stays OPEN with preserved file, upgraded v۳ pill, green confirmation, and synced inspector
    expect(await within(modal).findByTestId("new-version-sync-success")).toHaveTextContent(
      "نسخه جاری به v۳ همگام‌سازی شد",
    );
    expect(within(modal).getByTestId("new-version-expected-badge")).toHaveTextContent("v۳");
    expect(within(modal).getByText("my-preserved-v4.pdf")).toBeInTheDocument();

    // One-click retry with upgraded expected_version = 3
    await user.click(within(modal).getByRole("button", { name: "ثبت نسخه جدید" }));
    await waitFor(() => {
      expect(uploadDocumentVersion).toHaveBeenLastCalledWith(docV2.id, {
        file: myFile,
        expected_version: 3,
      });
      expect(screen.queryByRole("dialog", { name: "ثبت نسخه جدید سند" })).not.toBeInTheDocument();
    });

    // Underlying open inspector updates live to v۴
    await user.click(within(inspector).getByRole("tab", { name: "تاریخچه نسخه‌ها" }));
    const cardV4 = await within(inspector).findByTestId("version-card-ver-c-4");
    expect(within(cardV4).getByText("my-preserved-v4.pdf")).toBeInTheDocument();
    expect(within(cardV4).getByTestId("version-latest-badge")).toHaveTextContent("نسخه فعلی");
    expect(stackedModal).not.toBeInTheDocument();
  });
});

describe("Slice 4 — US4: Dark RTL MetadataEditModal & Locked System Tags (Q3 = A)", () => {
  it("renders locked read-only dark SystemTagChips with 0 tag edit/delete controls, blocks blank/non-leap inputs preserving edits, and saves strict 5-field allowlist syncing open inspector + table live", async () => {
    const user = userEvent.setup();

    const baseDoc: DocumentResponse = {
      ...UPLOADED_DOC_RESULT,
      id: "doc-meta-edit-1",
      document_number: "META-1403-01",
      document_date_jalali: "1403/06/15",
      document_source: "اداره اولیه",
      classification_level: "INTERNAL",
      description: "توضیح اولیه",
      system_tags: ["مالی", "قراردادهای ۱۴۰۳"],
    };

    const updatedDoc: DocumentResponse = {
      ...baseDoc,
      document_number: "META-1403-99",
      document_date_jalali: "1403/12/30",
      document_source: "معاونت مالی و اداری",
      classification_level: "RESTRICTED",
      description: null,
      updated_at: "2025-03-20T18:00:00Z",
    };

    let currentDoc = baseDoc;
    const updateDocumentMetadata = vi.fn().mockImplementation(() => {
      currentDoc = updatedDoc;
      return Promise.resolve(updatedDoc);
    });

    const client = {
      getMe: vi.fn().mockResolvedValue(makeWriteMe()),
      listFolders: vi.fn().mockResolvedValue({
        items: [WRITABLE_FOLDER_B],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
      searchDocuments: vi.fn().mockImplementation(() =>
        Promise.resolve({
          items: [currentDoc],
          pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
        }),
      ),
      listDocumentVersions: vi.fn().mockResolvedValue({ items: [] }),
      updateDocumentMetadata,
    } as unknown as ArchiveApiClient;

    render(<App apiClient={client} initialMe={makeWriteMe()} />);

    // Open z-40 Document Inspector on Tab 1 and launch MetadataEditModal from it
    await user.click(await screen.findByRole("button", { name: "META-1403-01" }));
    const inspector = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });

    await user.click(within(inspector).getByTestId("inspector-edit-metadata-btn"));
    const modal = await screen.findByRole("dialog", { name: "ویرایش فراداده سند" });

    // Exclusive dark tokens, single orange CTA, 0 legacy light classes, 0 forbidden controls
    expect(modal).toHaveClass("z-50");
    expect(modal.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(within(modal).getByRole("button", { name: "ذخیره تغییرات" })).toHaveClass(
      "vault-cta-orange",
    );
    expect(modal.innerHTML).not.toMatch(/\bbg-white\b|\bbg-indigo-600\b|\bbg-slate-50\b/);
    expect(within(modal).queryByRole("button", { name: /حذف|بازگردانی|پیش‌نمایش/ })).not.toBeInTheDocument();

    // Locked read-only SystemTagChips card has zero interactive buttons inside
    const lockedTagsCard = within(modal).getByTestId("metadata-locked-system-tags");
    expect(lockedTagsCard).toHaveTextContent("مالی");
    expect(lockedTagsCard).toHaveTextContent("قراردادهای ۱۴۰۳");
    expect(lockedTagsCard.querySelectorAll("button")).toHaveLength(0);

    // Stacked Escape closes ONLY MetadataEditModal, leaving inspector open
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "ویرایش فراداده سند" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "تاریخچه نسخه‌های سند" })).toBeInTheDocument();

    // Reopen and verify client-side validation blocking
    await user.click(within(inspector).getByTestId("inspector-edit-metadata-btn"));
    const editModal = await screen.findByRole("dialog", { name: "ویرایش فراداده سند" });

    const docNumInput = within(editModal).getByLabelText("شماره سند");
    const docDateInput = within(editModal).getByLabelText("تاریخ سند (شمسی)");
    const docSourceInput = within(editModal).getByLabelText("مرجع / مبدا سند");
    const docClassSelect = within(editModal).getByLabelText("سطح طبقه‌بندی");
    const docDescInput = within(editModal).getByLabelText("توضیحات");

    expect(docDateInput).toHaveAttribute("dir", "ltr");
    expect(docDateInput).toHaveAttribute("placeholder", "1403/06/15");
    expect(docDateInput).toHaveClass("tabular-cell");

    // 1. Whitespace-only document_number blocked preserving source edits
    await user.clear(docSourceInput);
    await user.type(docSourceInput, "معاونت مالی و اداری");
    await user.clear(docNumInput);
    await user.type(docNumInput, "   ");
    await user.click(within(editModal).getByRole("button", { name: "ذخیره تغییرات" }));
    expect(within(editModal).getByRole("alert")).toHaveTextContent("وارد کردن شماره سند الزامی است.");
    expect(docSourceInput).toHaveValue("معاونت مالی و اداری");
    expect(updateDocumentMetadata).not.toHaveBeenCalled();

    // 2. Non-leap Jalali date (1402/12/30) blocked preserving edits
    await user.clear(docNumInput);
    await user.type(docNumInput, "META-1403-99");
    await user.clear(docDateInput);
    await user.type(docDateInput, "1402/12/30");
    await user.click(within(editModal).getByRole("button", { name: "ذخیره تغییرات" }));
    expect(within(editModal).getByRole("alert")).toHaveTextContent("تاریخ سند شمسی نامعتبر است");
    expect(docNumInput).toHaveValue("META-1403-99");
    expect(updateDocumentMetadata).not.toHaveBeenCalled();

    // 3. Valid leap date + cleared description -> submits strict 5-field allowlist with description: null
    await user.clear(docDateInput);
    await user.type(docDateInput, "1403/12/30");
    await user.selectOptions(docClassSelect, "RESTRICTED");
    await user.clear(docDescInput);
    await user.click(within(editModal).getByRole("button", { name: "ذخیره تغییرات" }));

    await waitFor(() => {
      expect(updateDocumentMetadata).toHaveBeenCalledWith(baseDoc.id, {
        document_number: "META-1403-99",
        document_date: "1403/12/30",
        document_date_calendar: "jalali",
        document_source: "معاونت مالی و اداری",
        classification_level: "RESTRICTED",
        description: null,
      });
      expect(screen.queryByRole("dialog", { name: "ویرایش فراداده سند" })).not.toBeInTheDocument();
    });

    // Both open inspector and background documents table reflect updated metadata live
    await waitFor(() => {
      expect(within(inspector).getByText("معاونت مالی و اداری")).toBeInTheDocument();
      expect(within(inspector).getByText("توضیحی ثبت نشده است")).toBeInTheDocument();
    });
    const table = screen.getByRole("table", { name: "جدول اسناد مجاز" });
    expect(within(table).getByText("META-1403-99")).toBeInTheDocument();
  });

  it("supports direct MetadataEditModal standalone rendering and whitespace-only document_source blocking", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <MetadataEditModal
        document={UPLOADED_DOC_RESULT}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "ویرایش فراداده سند" });
    const sourceInput = within(dialog).getByLabelText("مرجع / مبدا سند");
    await user.clear(sourceInput);
    await user.type(sourceInput, "   ");
    await user.click(within(dialog).getByRole("button", { name: "ذخیره تغییرات" }));

    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "وارد کردن مرجع / مبدا سند الزامی است.",
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("Slice 4 — US5: Real v0.1.0 Error Resilience, 401 Dual-Storage Clear & VersionHistoryDrawer Continuity", () => {
  it("preserves inputs & selected files and surfaces mapped dark Persian alerts across 413, 415, 422, 403, 404, 503 AUDIT_UNAVAILABLE, and network failures", async () => {
    const user = userEvent.setup();

    // 1. UploadDocumentModal: 413, 422, 503 AUDIT_UNAVAILABLE, and network failure
    const uploadSubmit = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({ status: 413, code: "PAYLOAD_TOO_LARGE", message: "Too big" }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({ status: 422, code: "VALIDATION_ERROR", message: "Invalid metadata" }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({ status: 503, code: "AUDIT_UNAVAILABLE", message: "Audit DB down" }),
      )
      .mockRejectedValueOnce(new Error("Network error leaking secret-token-111"));

    const uploadRender = render(
      <UploadDocumentModal
        folderId={WRITABLE_FOLDER_A.id}
        folderName={WRITABLE_FOLDER_A.name}
        onClose={vi.fn()}
        onSubmit={uploadSubmit}
      />,
    );

    const uploadDialog = screen.getByRole("dialog", { name: "بارگذاری سند جدید" });
    const pdf = new File(["%PDF-1.7\n"], "resilient.pdf", { type: "application/pdf" });
    await user.upload(within(uploadDialog).getByLabelText("فایل سند *") as HTMLInputElement, pdf);
    await user.type(within(uploadDialog).getByLabelText("شماره سند *"), "ERR-1403-1");
    await user.type(within(uploadDialog).getByLabelText("مرجع / مبدا سند *"), "واحد ممیزی");
    const uploadBtn = within(uploadDialog).getByRole("button", { name: "ثبت و بارگذاری" });

    // 413
    await user.click(uploadBtn);
    expect(await within(uploadDialog).findByRole("alert")).toHaveTextContent("سقف مجاز");
    expect(within(uploadDialog).getByLabelText("شماره سند *")).toHaveValue("ERR-1403-1");
    expect(within(uploadDialog).getByText("resilient.pdf")).toBeInTheDocument();
    expect(uploadBtn).not.toBeDisabled();

    // 422
    await user.click(uploadBtn);
    expect(await within(uploadDialog).findByRole("alert")).toHaveTextContent("اعتبارسنجی");

    // 503 AUDIT_UNAVAILABLE
    await user.click(uploadBtn);
    const auditAlert = await within(uploadDialog).findByRole("alert");
    expect(auditAlert).toHaveTextContent("ممیزی");
    expect(auditAlert).toHaveTextContent("Fail-Closed");

    // Network error (must NOT leak raw exception details)
    await user.click(uploadBtn);
    const netAlert = await within(uploadDialog).findByRole("alert");
    expect(netAlert).toHaveTextContent("خطا در بارگذاری سند.");
    expect(netAlert.textContent).not.toContain("secret-token-111");
    expect(within(uploadDialog).getByLabelText("مرجع / مبدا سند *")).toHaveValue("واحد ممیزی");
    uploadRender.unmount();

    // 2. NewVersionModal: 413 -> replacing file clears stale error -> 415 -> 403
    const verSubmit = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({ status: 413, code: "PAYLOAD_TOO_LARGE", message: "Too big" }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({ status: 415, code: "UNSUPPORTED_MEDIA_TYPE", message: "Bad MIME" }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({ status: 403, code: "FORBIDDEN", message: "Denied" }),
      );

    const verRender = render(
      <NewVersionModal document={UPLOADED_DOC_RESULT} onClose={vi.fn()} onSubmit={verSubmit} />,
    );
    const verDialog = screen.getByRole("dialog", { name: "ثبت نسخه جدید سند" });
    const verInput = within(verDialog).getByLabelText("فایل نسخه جدید *") as HTMLInputElement;
    await user.upload(verInput, pdf);
    const verBtn = within(verDialog).getByRole("button", { name: "ثبت نسخه جدید" });

    await user.click(verBtn);
    expect(await within(verDialog).findByRole("alert")).toHaveTextContent("سقف مجاز");

    const replacementPdf = new File(["%PDF-1.7\nnext\n"], "smaller.pdf", {
      type: "application/pdf",
    });
    await user.upload(verInput, replacementPdf);
    expect(within(verDialog).queryByRole("alert")).not.toBeInTheDocument();

    await user.click(verBtn);
    expect(await within(verDialog).findByRole("alert")).toHaveTextContent("بازرسی محتوایی");

    await user.click(verBtn);
    expect(await within(verDialog).findByRole("alert")).toHaveTextContent("مجوز");
    verRender.unmount();

    // 3. MetadataEditModal: 404 & 503 preserving edited fields
    const metaSubmit = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({ status: 404, code: "NOT_FOUND", message: "Missing" }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({ status: 503, code: "AUDIT_UNAVAILABLE", message: "Audit down" }),
      );

    render(
      <MetadataEditModal document={UPLOADED_DOC_RESULT} onClose={vi.fn()} onSubmit={metaSubmit} />,
    );
    const metaDialog = screen.getByRole("dialog", { name: "ویرایش فراداده سند" });
    const numInput = within(metaDialog).getByLabelText("شماره سند");
    await user.clear(numInput);
    await user.type(numInput, "PRESERVED-404");

    await user.click(within(metaDialog).getByRole("button", { name: "ذخیره تغییرات" }));
    expect(await within(metaDialog).findByRole("alert")).toHaveTextContent("یافت نشد");
    expect(numInput).toHaveValue("PRESERVED-404");

    await user.click(within(metaDialog).getByRole("button", { name: "ذخیره تغییرات" }));
    expect(await within(metaDialog).findByRole("alert")).toHaveTextContent("Fail-Closed");
    expect(numInput).toHaveValue("PRESERVED-404");
  });

  it("immediately clears both sessionStorage, localStorage, and RAM fallback and transitions to dark LoginPage on HTTP 401 across all 3 modals inside App", async () => {
    const user = userEvent.setup();
    const unauthorizedError = new ApiClientError({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Token expired",
    });

    const assertDualClearToLogin = async (secretToken: string) => {
      await waitFor(() => {
        expect(
          screen.getByRole("heading", { name: "ورود به سامانه بایگانی اسناد سازمانی" }),
        ).toBeInTheDocument();
      });
      expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
      expect(readStoredToken()).toEqual({ token: "", persistence: "none" });
      const loginAlert = screen.getByRole("alert");
      expect(loginAlert).toHaveTextContent("احراز هویت نامعتبر یا منقضی است");
      expect(loginAlert.textContent).not.toContain(secretToken);
    };

    const make401Client = () =>
      ({
        getMe: vi.fn().mockResolvedValue(makeWriteMe()),
        listFolders: vi.fn().mockResolvedValue({
          items: [WRITABLE_FOLDER_B],
          pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
        }),
        searchDocuments: vi.fn().mockResolvedValue({
          items: [UPLOADED_DOC_RESULT],
          pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
        }),
        uploadDocument: vi.fn().mockRejectedValue(unauthorizedError),
        uploadDocumentVersion: vi.fn().mockRejectedValue(unauthorizedError),
        updateDocumentMetadata: vi.fn().mockRejectedValue(unauthorizedError),
      }) as unknown as ArchiveApiClient;

    // 1. UploadDocumentModal 401
    const token1 = "secret-upload-401-jwt";
    window.sessionStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, token1);
    window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, token1);
    const r1 = render(<App apiClient={make401Client()} initialMe={makeWriteMe()} />);
    await user.click(await screen.findByTestId("vault-primary-upload-cta"));
    const upModal = await screen.findByRole("dialog", { name: "بارگذاری سند جدید" });
    await user.upload(
      within(upModal).getByLabelText("فایل سند *") as HTMLInputElement,
      new File(["%PDF-1.7"], "u401.pdf", { type: "application/pdf" }),
    );
    await user.type(within(upModal).getByLabelText("شماره سند *"), "U-401");
    await user.type(within(upModal).getByLabelText("مرجع / مبدا سند *"), "مالی");
    await user.click(within(upModal).getByRole("button", { name: "ثبت و بارگذاری" }));
    await assertDualClearToLogin(token1);
    r1.unmount();

    // 2. NewVersionModal 401
    const token2 = "secret-version-401-jwt";
    window.sessionStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, token2);
    window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, token2);
    const r2 = render(<App apiClient={make401Client()} initialMe={makeWriteMe()} />);
    await screen.findByText("UPL-1403-900");
    await user.click(screen.getByRole("button", { name: "نسخه جدید" }));
    const verModal = await screen.findByRole("dialog", { name: "ثبت نسخه جدید سند" });
    await user.upload(
      within(verModal).getByLabelText("فایل نسخه جدید *") as HTMLInputElement,
      new File(["%PDF-1.7"], "v401.pdf", { type: "application/pdf" }),
    );
    await user.click(within(verModal).getByRole("button", { name: "ثبت نسخه جدید" }));
    await assertDualClearToLogin(token2);
    r2.unmount();

    // 3. MetadataEditModal 401
    const token3 = "secret-meta-401-jwt";
    window.sessionStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, token3);
    window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, token3);
    const r3 = render(<App apiClient={make401Client()} initialMe={makeWriteMe()} />);
    await screen.findByText("UPL-1403-900");
    await user.click(screen.getByRole("button", { name: "ویرایش فراداده" }));
    const metaModal = await screen.findByRole("dialog", { name: "ویرایش فراداده سند" });
    await user.click(within(metaModal).getByRole("button", { name: "ذخیره تغییرات" }));
    await assertDualClearToLogin(token3);
    r3.unmount();
  });

  it("preserves the backward-compatible VersionHistoryDrawer adapter export intact alongside redesigned dark modals", () => {
    render(
      <VersionHistoryDrawer
        document={UPLOADED_DOC_RESULT}
        versions={[]}
        loading={false}
        onClose={vi.fn()}
        onDownloadVersion={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.getByRole("dialog", { name: "تاریخچه نسخه‌های سند" })).toBeInTheDocument();
  });
});
