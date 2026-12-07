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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
import { VersionHistoryDrawer } from "../components/DocumentModals";
import {
  copyTextSafely,
  deriveDocumentFolderPath,
  formatPersianFileSize,
  formatUploaderIdentity,
} from "../utils/inspectorFormatters";
import { computeInspectorCapabilities } from "../utils/vaultPermissions";

const CURRENT_USER_ID = "44444444-4444-4444-4444-444444444444";
const OTHER_USER_ID = "4c8a91e2-7777-4888-9999-1234567890ab";

const SHA_V3 =
  "a7f3c91d4e8b00112233445566778899aabbccddeeff00112233445566778899";
const SHA_V2 =
  "9b12e4f08a31ffeeddccbbaa99887766554433221100ffeeddccbbaa99887766";
const SHA_V1 =
  "3d04a1c77f2011223344556677889900aabbccddeeff11223344556677889900";

function makeMe(overrides?: Partial<MeResponse["user"]>): MeResponse {
  return {
    user: {
      id: CURRENT_USER_ID,
      external_subject: "oidc-user",
      username: "vault_user",
      display_name: "سارا رضایی",
      email: null,
      is_super_admin: false,
      is_active: true,
      created_at: "2025-03-20T07:00:00Z",
      ...overrides,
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

function makeDoc(overrides?: Partial<DocumentResponse>): DocumentResponse {
  return {
    id: "doc-inspector-1",
    folder_id: "folder-contracts",
    document_number: "DOC-1403-0842",
    document_date: "2025-03-20",
    document_date_jalali: "1403/12/30",
    document_source: "واحد حسابداری و قراردادهای مرکزی",
    classification_level: "CONFIDENTIAL",
    description: "قرارداد جامع پیمانکاری فاز دوم نگهداری زیرساخت سال ۱۴۰۳",
    current_version_number: 3,
    latest_version_id: "ver-3",
    system_tags: ["مالی", "قراردادهای ۱۴۰۳"],
    uploaded_by: CURRENT_USER_ID,
    effective_permission: "WRITE",
    created_at: "2025-03-20T09:15:00Z",
    updated_at: "2025-03-20T14:25:00Z",
    ...overrides,
  };
}

function makeVersions(documentId = "doc-inspector-1"): DocumentVersionResponse[] {
  return [
    {
      id: "ver-3",
      document_id: documentId,
      version_number: 3,
      original_filename: "contract-1403-final-v3.pdf",
      detected_content_type: "application/pdf",
      size_bytes: 2_516_582,
      sha256_digest: SHA_V3,
      uploaded_by: CURRENT_USER_ID,
      created_at: "2025-03-20T14:25:00Z",
    },
    {
      id: "ver-2",
      document_id: documentId,
      version_number: 2,
      original_filename: "contract-1403-rev2.pdf",
      detected_content_type: "application/pdf",
      size_bytes: 2_202_010,
      sha256_digest: SHA_V2,
      uploaded_by: OTHER_USER_ID,
      created_at: "2025-03-12T11:40:00Z",
    },
    {
      id: "ver-1",
      document_id: documentId,
      version_number: 1,
      original_filename: "contract-1403-draft-v1.pdf",
      detected_content_type: "application/pdf",
      size_bytes: 1_887_436,
      sha256_digest: SHA_V1,
      uploaded_by: CURRENT_USER_ID,
      created_at: "2025-03-05T09:10:00Z",
    },
  ];
}

function makeMockClient(
  overrides?: Partial<ArchiveApiClient>,
): ArchiveApiClient {
  const base = {
    getMe: vi.fn().mockResolvedValue(makeMe()),
    listFolders: vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    }),
    searchDocuments: vi.fn().mockResolvedValue({
      items: [makeDoc()],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    }),
    listDocumentVersions: vi.fn().mockResolvedValue({
      items: makeVersions(),
    }),
    downloadDocument: vi.fn().mockResolvedValue({
      blob: new Blob(["%PDF-1.7"], { type: "application/pdf" }),
      filename: "contract-1403-rev2.pdf",
      sha256: SHA_V2,
    }),
    listUsers: vi.fn(),
    ...overrides,
  };
  return base as unknown as ArchiveApiClient;
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  clearStoredToken();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  clearStoredToken();
  window.sessionStorage.clear();
  window.localStorage.clear();
  cleanup();
});

describe("Slice 3 — Pure Helpers (inspectorFormatters.ts)", () => {
  it("formats Q3 uploaded_by identity cleanly, Persian file sizes accurately, and derives folder path honestly", () => {
    expect(formatUploaderIdentity(CURRENT_USER_ID, CURRENT_USER_ID)).toEqual({
      isCurrentUser: true,
      primaryLabel: "شما",
      copyableFullId: null,
    });
    expect(formatUploaderIdentity(OTHER_USER_ID, CURRENT_USER_ID)).toEqual({
      isCurrentUser: false,
      primaryLabel: "4c8a91e2",
      copyableFullId: OTHER_USER_ID,
    });

    expect(formatPersianFileSize(512)).toEqual({
      readable: "۵۱۲ بایت",
      exactBytes: "۵۱۲ بایت",
    });
    expect(formatPersianFileSize(2048)).toEqual({
      readable: "۲ کیلوبایت",
      exactBytes: "۲,۰۴۸ بایت",
    });
    expect(formatPersianFileSize(2_516_582)).toEqual({
      readable: "۲٫۴ مگابایت",
      exactBytes: "۲,۵۱۶,۵۸۲ بایت",
    });

    const folderRoot: FolderResponse = {
      id: "folder-root",
      parent_id: null,
      name: "مالی",
      system_tags: [],
      effective_permission: "WRITE",
      created_at: "2025-03-20T08:00:00Z",
    };
    const folderChild: FolderResponse = {
      id: "folder-contracts",
      parent_id: "folder-root",
      name: "قراردادهای ۱۴۰۳",
      system_tags: ["مالی"],
      effective_permission: "WRITE",
      created_at: "2025-03-20T08:00:00Z",
    };

    expect(
      deriveDocumentFolderPath(
        { folder_id: "folder-contracts", system_tags: ["مالی"] },
        [folderRoot, folderChild],
      ),
    ).toBe("ریشه پوشه‌های مجاز / مالی / قراردادهای ۱۴۰۳");

    expect(
      deriveDocumentFolderPath(
        { folder_id: "other-folder", system_tags: ["مالی", "پیمانکاری"] },
        [],
      ),
    ).toBe("ریشه پوشه‌های مجاز / مالی / پیمانکاری");

    expect(
      deriveDocumentFolderPath({ folder_id: "other-folder", system_tags: [] }, []),
    ).toBe("ریشه پوشه‌های مجاز");
  });

  it("copies via navigator.clipboard when available and degrades safely without throwing when unavailable", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    expect(await copyTextSafely("DOC-1403-0842")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("DOC-1403-0842");

    // Simulate clipboard denied and no execCommand support
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) },
    });
    const originalExecCommand = document.execCommand;
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: undefined,
    });
    try {
      expect(await copyTextSafely("DOC-1403-0842")).toBe(false);
    } finally {
      Object.defineProperty(document, "execCommand", {
        configurable: true,
        value: originalExecCommand,
      });
    }
  });
});

describe("Slice 3 — US1: Dark RTL Two-Tab Slide-Over Document Inspector & «مشخصات و فراداده» Tab", () => {
  it("opens directly on «مشخصات و فراداده» when clicking document_number, renders all real fields with Q3 uploader & zero duplicate version fetches across tab switches", async () => {
    const user = userEvent.setup();
    const docOtherUploader = makeDoc({
      id: "doc-other",
      document_number: "DOC-1403-0999",
      uploaded_by: OTHER_USER_ID,
      description: null,
    });
    const listDocumentVersions = vi.fn().mockResolvedValue({
      items: makeVersions("doc-other"),
    });
    const listUsers = vi.fn();
    const client = makeMockClient({
      searchDocuments: vi.fn().mockResolvedValue({
        items: [docOtherUploader],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
      listDocumentVersions,
      listUsers,
    });

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(<App apiClient={client} initialMe={makeMe()} />);

    // Initially conditionally unmounted (zero dialog in DOM)
    expect(
      screen.queryByRole("dialog", { name: "تاریخچه نسخه‌های سند" }),
    ).not.toBeInTheDocument();

    // Click document number button in VaultDocumentsTable -> opens on Tab 1 («مشخصات و فراداده»)
    const docTrigger = await screen.findByRole("button", { name: "DOC-1403-0999" });
    await user.click(docTrigger);

    const dialog = await screen.findByRole("dialog", {
      name: "تاریخچه نسخه‌های سند",
    });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const panel = within(dialog).getByTestId("document-inspector-panel");
    expect(panel).toHaveClass("sm:w-[480px]", "bg-[var(--vault-surface-primary)]");

    const detailsTab = within(dialog).getByRole("tab", { name: "مشخصات و فراداده" });
    const versionsTab = within(dialog).getByRole("tab", { name: "تاریخچه نسخه‌ها" });
    expect(detailsTab).toHaveAttribute("aria-selected", "true");
    expect(versionsTab).toHaveAttribute("aria-selected", "false");
    expect(
      within(dialog).getByTestId("inspector-tab-details-underline"),
    ).toHaveClass("h-[2px]", "bg-[var(--vault-accent-orange-start)]");

    // Verify real DocumentResponse fields, RTL/LTR isolation, tabular-nums & null description fallback
    expect(
      within(dialog).getByText("واحد حسابداری و قراردادهای مرکزی"),
    ).toBeInTheDocument();
    const jalaliDate = within(dialog).getByText("۱۴۰۳/۱۲/۳۰");
    expect(jalaliDate).toHaveAttribute("dir", "ltr");
    expect(jalaliDate).toHaveClass("tabular-cell");
    expect(within(dialog).getByText("توضیحی ثبت نشده است")).toBeInTheDocument();
    expect(within(dialog).getByTestId("inspector-folder-path")).toHaveTextContent(
      "ریشه پوشه‌های مجاز / مالی / قراردادهای ۱۴۰۳",
    );

    // Latest file summary card derived from fetched versions (zero extra calls)
    expect(
      await within(dialog).findByText("contract-1403-final-v3.pdf"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("۲٫۴ مگابایت")).toBeInTheDocument();
    expect(within(dialog).getByText("application/pdf")).toHaveAttribute("dir", "ltr");

    // Q3 Uploader: muted 8-char short ID + copy full UUID, NEVER raw 36-char UUID as primary text, ZERO /admin/users
    const uploaderBox = within(dialog).getByTestId("inspector-doc-uploader");
    expect(uploaderBox).toHaveTextContent("4c8a91e2");
    expect(uploaderBox.textContent).not.toContain(OTHER_USER_ID);
    expect(listUsers).not.toHaveBeenCalled();

    await user.click(
      within(uploaderBox).getByRole("button", { name: "کپی شناسه بارگذارنده" }),
    );
    expect(writeText).toHaveBeenCalledWith(OTHER_USER_ID);
    expect(within(uploaderBox).getByText("کپی شد")).toBeInTheDocument();

    // Document number quick-copy shows «کپی شد»
    await user.click(
      within(dialog).getByRole("button", { name: "کپی شماره سند" }),
    );
    expect(writeText).toHaveBeenCalledWith("DOC-1403-0999");

    // Switch back and forth between tabs -> strictly 1 listDocumentVersions call (zero duplicates)
    expect(listDocumentVersions).toHaveBeenCalledTimes(1);
    await user.click(versionsTab);
    expect(versionsTab).toHaveAttribute("aria-selected", "true");
    await user.click(detailsTab);
    expect(detailsTab).toHaveAttribute("aria-selected", "true");
    expect(listDocumentVersions).toHaveBeenCalledTimes(1);
  });

  it("supports smart default-tab entry on mobile cards, graceful clipboard fallback, Ctrl+K non-hijack, and dismissal with focus restoration", async () => {
    const user = userEvent.setup();
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === "(max-width: 767px)",
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    const originalExecCommand = document.execCommand;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("Blocked")) },
    });
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: undefined,
    });

    try {
      const client = makeMockClient();
      render(<App apiClient={client} initialMe={makeMe()} />);

      const cardList = await screen.findByTestId("mobile-doc-card-list");
      const docNumberBtn = within(cardList).getByRole("button", {
        name: "DOC-1403-0842",
      });
      await user.click(docNumberBtn);

      const dialog = await screen.findByRole("dialog", {
        name: "تاریخچه نسخه‌های سند",
      });
      expect(
        within(dialog).getByRole("tab", { name: "مشخصات و فراداده" }),
      ).toHaveAttribute("aria-selected", "true");

      // Current user uploader displays «شما»
      expect(within(dialog).getByTestId("inspector-doc-uploader")).toHaveTextContent(
        "شما",
      );

      // Clipboard unavailable -> calm Persian fallback notice (no uncaught error)
      await user.click(
        within(dialog).getByRole("button", { name: "کپی شماره سند" }),
      );
      expect(
        await within(dialog).findByTestId("inspector-clipboard-warning"),
      ).toHaveTextContent("امکان کپی خودکار");

      // Ctrl+K MUST NOT hijack focus into search bar while drawer dialog is open
      const quickSearch = screen.getByLabelText("جست‌وجوی سریع اسناد");
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
      expect(quickSearch).not.toHaveFocus();

      // Dismiss via Escape -> unmounts and restores focus to docNumberBtn
      fireEvent.keyDown(window, { key: "Escape" });
      await waitFor(() => {
        expect(
          screen.queryByRole("dialog", { name: "تاریخچه نسخه‌های سند" }),
        ).not.toBeInTheDocument();
      });
      expect(docNumberBtn).toHaveFocus();

      // Open via mobile «نسخه‌ها» -> lands directly on Tab 2 with filename immediately visible, dismiss via backdrop
      const versionsBtn = within(cardList).getByRole("button", { name: "نسخه‌ها" });
      await user.click(versionsBtn);
      const historyDialog = await screen.findByRole("dialog", {
        name: "تاریخچه نسخه‌های سند",
      });
      expect(
        within(historyDialog).getByRole("tab", { name: "تاریخچه نسخه‌ها" }),
      ).toHaveAttribute("aria-selected", "true");
      expect(
        await within(historyDialog).findByText("contract-1403-final-v3.pdf"),
      ).toBeInTheDocument();

      await user.click(historyDialog);
      await waitFor(() => {
        expect(
          screen.queryByRole("dialog", { name: "تاریخچه نسخه‌های سند" }),
        ).not.toBeInTheDocument();
      });
      expect(versionsBtn).toHaveFocus();
    } finally {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        configurable: true,
        value: originalMatchMedia,
      });
      Object.defineProperty(document, "execCommand", {
        configurable: true,
        value: originalExecCommand,
      });
    }
  });
});

describe("Slice 3 — US2: «تاریخچه نسخه‌ها» Vertical Immutable Timeline, SHA-256 Copy & Per-Version Verified Downloads", () => {
  it("renders newest-first vertical timeline with «نسخه فعلی» emphasis, full 64-char SHA-256 copy, busy-locked per-version download, and zero forbidden controls", async () => {
    const user = userEvent.setup();
    const deferredDownload = createDeferred<{
      blob: Blob;
      filename: string;
      sha256: string | null;
    }>();
    const downloadDocument = vi.fn().mockReturnValue(deferredDownload.promise);
    const listUsers = vi.fn();

    const createObjectURL = vi.fn().mockReturnValue("blob:verified-v2");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: revokeObjectURL,
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const client = makeMockClient({ downloadDocument, listUsers });
    render(<App apiClient={client} initialMe={makeMe()} />);

    await screen.findByText("DOC-1403-0842");
    await user.click(screen.getByRole("button", { name: "نسخه‌ها" }));

    const dialog = await screen.findByRole("dialog", {
      name: "تاریخچه نسخه‌های سند",
    });

    expect(
      within(dialog).getByRole("tab", { name: "تاریخچه نسخه‌ها" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      within(dialog).getByTestId("inspector-versions-count-pill"),
    ).toHaveTextContent("۳");
    expect(
      within(dialog).getByText(
        "نسخه‌های تغییرناپذیر • راستی‌آزمایی پیش‌ازارسال SHA-256",
      ),
    ).toBeInTheDocument();

    // Verify newest-first ordering (ver-3 -> ver-2 -> ver-1)
    const timelineList = within(dialog).getByRole("list", {
      name: "خط زمانی نسخه‌های سند",
    });
    const items = within(timelineList).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveAttribute("data-testid", "version-timeline-item-ver-3");
    expect(items[1]).toHaveAttribute("data-testid", "version-timeline-item-ver-2");
    expect(items[2]).toHaveAttribute("data-testid", "version-timeline-item-ver-1");

    // Latest version card (#1B212C + orange dot + «نسخه فعلی») vs historical (#151A23 + muted dot)
    const cardV3 = within(dialog).getByTestId("version-card-ver-3");
    const cardV2 = within(dialog).getByTestId("version-card-ver-2");
    expect(cardV3).toHaveClass("bg-[var(--vault-surface-active-pill)]");
    expect(within(cardV3).getByTestId("version-latest-badge")).toHaveTextContent(
      "نسخه فعلی",
    );
    expect(within(dialog).getByTestId("version-rail-dot-ver-3")).toHaveClass(
      "bg-[var(--vault-accent-orange-start)]",
    );

    expect(cardV2).toHaveClass("bg-[var(--vault-surface-elevated)]");
    expect(within(cardV2).queryByTestId("version-latest-badge")).not.toBeInTheDocument();
    expect(within(dialog).getByTestId("version-rail-dot-ver-2")).toHaveClass(
      "bg-[var(--vault-workspace-text-muted)]",
    );

    // Real DocumentVersionResponse fields + Q3 uploader (no raw 36-char UUID, no /admin/users)
    expect(within(cardV3).getByText("contract-1403-final-v3.pdf")).toBeInTheDocument();
    expect(within(cardV3).getByTestId("version-uploader-ver-3")).toHaveTextContent("شما");
    expect(within(cardV2).getByText("contract-1403-rev2.pdf")).toBeInTheDocument();
    expect(within(cardV2).getByText("۲٫۱ مگابایت")).toBeInTheDocument();
    const v2Uploader = within(cardV2).getByTestId("version-uploader-ver-2");
    expect(v2Uploader).toHaveTextContent("4c8a91e2");
    expect(v2Uploader.textContent).not.toContain(OTHER_USER_ID);
    expect(listUsers).not.toHaveBeenCalled();

    // One-click SHA-256 copy copies full 64-character digest & shows green «کپی شد»
    const copyShaV3Btn = within(cardV3).getByTestId("copy-sha-ver-3");
    await user.click(copyShaV3Btn);
    expect(writeText).toHaveBeenCalledWith(SHA_V3);
    expect(copyShaV3Btn).toHaveTextContent("کپی شد");
    expect(copyShaV3Btn).toHaveClass("text-[var(--vault-semantic-success)]");

    // Per-version verified download locks ONLY the clicked version button & blocks duplicate clicks
    const downloadV2Btn = within(cardV2).getByTestId("download-version-ver-2");
    const downloadV3Btn = within(cardV3).getByTestId("download-version-ver-3");
    await user.click(downloadV2Btn);

    expect(downloadV2Btn).toBeDisabled();
    expect(downloadV2Btn).toHaveAttribute("aria-busy", "true");
    expect(downloadV2Btn).toHaveTextContent("در حال راستی‌آزمایی و دانلود...");
    expect(downloadV3Btn).not.toBeDisabled();

    // Duplicate click while busy MUST NOT fire a second request
    await user.click(downloadV2Btn);
    expect(downloadDocument).toHaveBeenCalledTimes(1);
    expect(downloadDocument).toHaveBeenCalledWith("doc-inspector-1", "ver-2");

    // Resolve download -> inline confirmation inside open drawer without closing it
    deferredDownload.resolve({
      blob: new Blob(["%PDF-1.7"], { type: "application/pdf" }),
      filename: "contract-1403-rev2.pdf",
      sha256: SHA_V2,
    });

    const successBanner = await within(dialog).findByTestId(
      "inspector-action-success",
    );
    expect(successBanner).toHaveAttribute("role", "status");
    expect(successBanner).toHaveTextContent("contract-1403-rev2.pdf");
    expect(successBanner).toHaveTextContent("SHA-256");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:verified-v2");
    expect(downloadV2Btn).not.toBeDisabled();
    expect(
      screen.getByRole("dialog", { name: "تاریخچه نسخه‌های سند" }),
    ).toBeInTheDocument();

    // Strictly zero forbidden delete, rollback, overwrite, or inline preview controls
    expect(within(dialog).queryByRole("button", { name: /حذف/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /بازگردانی|rollback/i })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /پیش‌نمایش/ })).not.toBeInTheDocument();
  });
});

describe("Slice 3 — US3: Sticky Action Footer, Strict Single-Orange-CTA RBAC Matrix & Live Modal Bridge", () => {
  it("enforces exact 4-persona RBAC matrix and strictly 1 orange CTA inside the drawer across READ, WRITE non-uploader, WRITE uploader, and Super Admin", async () => {
    const user = userEvent.setup();

    // 1. Pure computeInspectorCapabilities matrix verification
    expect(
      computeInspectorCapabilities(
        makeMe({ is_super_admin: false }),
        makeDoc({ effective_permission: "READ", uploaded_by: CURRENT_USER_ID }),
      ),
    ).toEqual({
      canWrite: false,
      canEditMetadata: false,
      footerPrimaryAction: "download",
      showSecondaryDownload: false,
      isReadOnly: true,
      permissionBadgeLabel: "فقط‌خواندنی (READ)",
      permissionBadgeTone: "muted",
    });

    expect(
      computeInspectorCapabilities(
        makeMe({ is_super_admin: false }),
        makeDoc({ effective_permission: "WRITE", uploaded_by: OTHER_USER_ID }),
      ),
    ).toEqual({
      canWrite: true,
      canEditMetadata: false,
      footerPrimaryAction: "new_version",
      showSecondaryDownload: true,
      isReadOnly: false,
      permissionBadgeLabel: "قابل ویرایش (WRITE)",
      permissionBadgeTone: "info",
    });

    expect(
      computeInspectorCapabilities(
        makeMe({ is_super_admin: false }),
        makeDoc({ effective_permission: "WRITE", uploaded_by: CURRENT_USER_ID }),
      ),
    ).toEqual({
      canWrite: true,
      canEditMetadata: true,
      footerPrimaryAction: "new_version",
      showSecondaryDownload: true,
      isReadOnly: false,
      permissionBadgeLabel: "قابل ویرایش (WRITE)",
      permissionBadgeTone: "info",
    });

    expect(
      computeInspectorCapabilities(
        makeMe({ is_super_admin: true }),
        makeDoc({ effective_permission: "ADMIN", uploaded_by: OTHER_USER_ID }),
      ),
    ).toEqual({
      canWrite: true,
      canEditMetadata: true,
      footerPrimaryAction: "new_version",
      showSecondaryDownload: true,
      isReadOnly: false,
      permissionBadgeLabel: "دسترسی کامل (ADMIN)",
      permissionBadgeTone: "info",
    });

    // 2. Rendered Persona A: READ-only user
    const readDoc = makeDoc({
      id: "doc-read-only",
      document_number: "READ-1403-10",
      effective_permission: "READ",
      uploaded_by: OTHER_USER_ID,
    });
    const readRender = render(
      <App
        apiClient={makeMockClient({
          searchDocuments: vi.fn().mockResolvedValue({
            items: [readDoc],
            pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
          }),
        })}
        initialMe={makeMe({ is_super_admin: false })}
      />,
    );
    await user.click(await screen.findByRole("button", { name: "READ-1403-10" }));
    const readDialog = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
    expect(within(readDialog).getByTestId("inspector-permission-badge")).toHaveTextContent(
      "فقط‌خواندنی (READ)",
    );
    expect(within(readDialog).getByTestId("inspector-readonly-notice")).toBeInTheDocument();
    expect(within(readDialog).queryByTestId("inspector-edit-metadata-btn")).not.toBeInTheDocument();
    expect(within(readDialog).queryByTestId("inspector-footer-new-version")).not.toBeInTheDocument();
    const readFooterDownload = within(readDialog).getByTestId("inspector-footer-download-current");
    expect(readFooterDownload).toHaveClass("vault-cta-orange");
    expect(readDialog.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(readDialog.querySelectorAll('[data-primary-cta="true"]')).toHaveLength(1);
    readRender.unmount();

    // 3. Rendered Persona B: WRITE non-uploader (orange + بارگذاری نسخه جدید, NO ویرایش فراداده)
    const writeOtherDoc = makeDoc({
      id: "doc-write-other",
      document_number: "WR-OTHER-20",
      effective_permission: "WRITE",
      uploaded_by: OTHER_USER_ID,
    });
    const writeOtherRender = render(
      <App
        apiClient={makeMockClient({
          searchDocuments: vi.fn().mockResolvedValue({
            items: [writeOtherDoc],
            pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
          }),
        })}
        initialMe={makeMe({ is_super_admin: false })}
      />,
    );
    await user.click(await screen.findByRole("button", { name: "WR-OTHER-20" }));
    const writeOtherDialog = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
    expect(
      within(writeOtherDialog).queryByTestId("inspector-edit-metadata-btn"),
    ).not.toBeInTheDocument();
    expect(
      within(writeOtherDialog).queryByTestId("inspector-readonly-notice"),
    ).not.toBeInTheDocument();
    expect(within(writeOtherDialog).getByTestId("inspector-footer-new-version")).toHaveClass(
      "vault-cta-orange",
    );
    expect(within(writeOtherDialog).getByTestId("inspector-footer-download-current")).not.toHaveClass(
      "vault-cta-orange",
    );
    expect(writeOtherDialog.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    writeOtherRender.unmount();

    // 4. Rendered Persona C: WRITE original uploader (has secondary ویرایش فراداده + single orange footer CTA)
    const writeOwnRender = render(
      <App
        apiClient={makeMockClient({
          searchDocuments: vi.fn().mockResolvedValue({
            items: [makeDoc({ document_number: "WR-OWN-30" })],
            pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
          }),
        })}
        initialMe={makeMe({ is_super_admin: false })}
      />,
    );
    await user.click(await screen.findByRole("button", { name: "WR-OWN-30" }));
    const writeOwnDialog = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
    const ownEditBtn = within(writeOwnDialog).getByTestId("inspector-edit-metadata-btn");
    expect(ownEditBtn).not.toHaveClass("vault-cta-orange");
    expect(writeOwnDialog.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    writeOwnRender.unmount();

    // 5. Rendered Persona D: Super Admin on non-uploader doc (has ویرایش فراداده, 1 orange CTA, 0 delete)
    render(
      <App
        apiClient={makeMockClient({
          searchDocuments: vi.fn().mockResolvedValue({
            items: [
              makeDoc({
                document_number: "SA-40",
                effective_permission: "ADMIN",
                uploaded_by: OTHER_USER_ID,
              }),
            ],
            pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
          }),
        })}
        initialMe={makeMe({ is_super_admin: true })}
      />,
    );
    await user.click(await screen.findByRole("button", { name: "SA-40" }));
    const saDialog = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
    expect(within(saDialog).getByTestId("inspector-edit-metadata-btn")).toBeInTheDocument();
    expect(saDialog.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(within(saDialog).queryByRole("button", { name: /حذف/ })).not.toBeInTheDocument();
  });

  it("protects Escape when a Slice 4 child modal is stacked and synchronizes live across MetadataEditModal, NewVersionModal, and 409 VERSION_CONFLICT refresh", async () => {
    const user = userEvent.setup();

    const initialDoc = makeDoc({
      id: "doc-sync-1",
      document_number: "SYNC-1403-01",
      document_source: "واحد اولیه",
      current_version_number: 3,
      latest_version_id: "ver-3",
    });
    const editedDoc: DocumentResponse = {
      ...initialDoc,
      document_number: "SYNC-1403-01-EDITED",
      document_source: "اداره کل بروزرسانی‌شده",
      description: "توضیح جدید پس از ویرایش زنده",
      updated_at: "2025-03-20T16:00:00Z",
    };
    const version4: DocumentVersionResponse = {
      id: "ver-4",
      document_id: initialDoc.id,
      version_number: 4,
      original_filename: "contract-1403-v4-live.pdf",
      detected_content_type: "application/pdf",
      size_bytes: 3_145_728,
      sha256_digest:
        "f1e2d3c4b5a697887766554433221100ffeeddccbbaa99887766554433221100",
      uploaded_by: CURRENT_USER_ID,
      created_at: "2025-03-20T17:10:00Z",
    };
    const docAfterV4: DocumentResponse = {
      ...editedDoc,
      current_version_number: 4,
      latest_version_id: "ver-4",
      updated_at: version4.created_at,
    };
    const docAfterConflictRefresh: DocumentResponse = {
      ...docAfterV4,
      current_version_number: 5,
      latest_version_id: "ver-5",
    };
    const version5: DocumentVersionResponse = {
      ...version4,
      id: "ver-5",
      version_number: 5,
      original_filename: "contract-1403-v5-server.pdf",
    };

    let currentServerDoc = initialDoc;
    let currentServerVersions = makeVersions(initialDoc.id);

    const searchDocuments = vi.fn().mockImplementation(() =>
      Promise.resolve({
        items: [currentServerDoc],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
    );
    const listDocumentVersions = vi.fn().mockImplementation(() =>
      Promise.resolve({ items: currentServerVersions }),
    );
    const updateDocumentMetadata = vi.fn().mockImplementation(() => {
      currentServerDoc = editedDoc;
      return Promise.resolve(editedDoc);
    });
    const uploadDocumentVersion = vi
      .fn()
      .mockImplementationOnce(() => {
        currentServerDoc = docAfterV4;
        currentServerVersions = [version4, ...currentServerVersions];
        return Promise.resolve(version4);
      })
      .mockImplementationOnce(() => {
        currentServerDoc = docAfterConflictRefresh;
        currentServerVersions = [version5, ...currentServerVersions];
        return Promise.reject(
          new ApiClientError({
            status: 409,
            code: "VERSION_CONFLICT",
            message: "Version conflict",
            expectedVersion: 4,
            currentVersion: 5,
          }),
        );
      });

    const client = makeMockClient({
      searchDocuments,
      listDocumentVersions,
      updateDocumentMetadata,
      uploadDocumentVersion,
    });

    render(<App apiClient={client} initialMe={makeMe()} />);
    await user.click(await screen.findByRole("button", { name: "SYNC-1403-01" }));
    const inspector = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });

    // 1. Open MetadataEditModal from Tab 1 -> Escape MUST NOT close underlying inspector
    await user.click(within(inspector).getByTestId("inspector-edit-metadata-btn"));
    const editModal = await screen.findByRole("dialog", { name: "ویرایش فراداده سند" });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "تاریخچه نسخه‌های سند" })).toBeInTheDocument();

    const docNumInput = within(editModal).getByLabelText("شماره سند");
    await user.clear(docNumInput);
    await user.type(docNumInput, "SYNC-1403-01-EDITED");
    await user.click(within(editModal).getByRole("button", { name: "ذخیره تغییرات" }));

    // Open inspector header & Tab 1 immediately reflect updated metadata
    await waitFor(() => {
      expect(within(inspector).getByText("اداره کل بروزرسانی‌شده")).toBeInTheDocument();
      expect(within(inspector).getByText("توضیح جدید پس از ویرایش زنده")).toBeInTheDocument();
    });

    // 2. Open NewVersionModal from Sticky Footer -> Escape suppressed -> Upload v4 syncs Tab 2 live
    await user.click(within(inspector).getByTestId("inspector-footer-new-version"));
    const newVerModal = await screen.findByRole("dialog", { name: "ثبت نسخه جدید سند" });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "تاریخچه نسخه‌های سند" })).toBeInTheDocument();

    const fileInput = within(newVerModal).getByLabelText("فایل نسخه جدید *") as HTMLInputElement;
    await user.upload(
      fileInput,
      new File(["%PDF-1.7\n%%EOF\n"], "contract-1403-v4-live.pdf", {
        type: "application/pdf",
      }),
    );
    await user.click(within(newVerModal).getByRole("button", { name: "ثبت نسخه جدید" }));

    await user.click(within(inspector).getByRole("tab", { name: "تاریخچه نسخه‌ها" }));
    const cardV4 = await within(inspector).findByTestId("version-card-ver-4");
    expect(within(cardV4).getByText("contract-1403-v4-live.pdf")).toBeInTheDocument();
    expect(within(cardV4).getByTestId("version-latest-badge")).toHaveTextContent("نسخه فعلی");

    // 3. Trigger 409 VERSION_CONFLICT & click «بارگذاری مجدد فهرست اسناد» -> Inspector syncs to v5
    await user.click(within(inspector).getByTestId("inspector-footer-new-version"));
    const conflictModal = await screen.findByRole("dialog", { name: "ثبت نسخه جدید سند" });
    await user.upload(
      within(conflictModal).getByLabelText("فایل نسخه جدید *") as HTMLInputElement,
      new File(["%PDF-1.7\n%%EOF\n"], "stale-v5.pdf", { type: "application/pdf" }),
    );
    await user.click(within(conflictModal).getByRole("button", { name: "ثبت نسخه جدید" }));

    const refreshBtn = await within(conflictModal).findByRole("button", {
      name: "بارگذاری مجدد فهرست اسناد",
    });
    await user.click(refreshBtn);

    const cardV5 = await within(inspector).findByTestId("version-card-ver-5");
    expect(within(cardV5).getByText("contract-1403-v5-server.pdf")).toBeInTheDocument();
    expect(within(cardV5).getByTestId("version-latest-badge")).toHaveTextContent("نسخه فعلی");
  });
});

describe("Slice 3 — US5: Backward-Compatible VersionHistoryDrawer Adapter & Locked SystemTag Filter Continuity", () => {
  it("renders dark inspector cleanly via legacy VersionHistoryDrawer export in DocumentModals.tsx", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onDownloadVersion = vi.fn().mockResolvedValue(undefined);

    render(
      <VersionHistoryDrawer
        document={makeDoc()}
        versions={makeVersions()}
        loading={false}
        onClose={onClose}
        onDownloadVersion={onDownloadVersion}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
    expect(within(dialog).getByText("contract-1403-final-v3.pdf")).toBeInTheDocument();
    await user.click(within(dialog).getByTestId("download-version-ver-2"));
    expect(onDownloadVersion).toHaveBeenCalledWith("doc-inspector-1", "ver-2");
    await user.click(within(dialog).getByRole("button", { name: "بستن" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("adds a clicked locked ancestor SystemTagChip inside Tab 1 to the workspace logical AND filter with zero tag edit/delete controls", async () => {
    const user = userEvent.setup();
    const client = makeMockClient({
      searchDocuments: vi.fn().mockResolvedValue({
        items: [makeDoc({ system_tags: ["مالی", "قراردادهای کلان"] })],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
    });

    render(<App apiClient={client} initialMe={makeMe()} />);
    await user.click(await screen.findByRole("button", { name: "DOC-1403-0842" }));

    const dialog = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
    await user.click(within(dialog).getByRole("button", { name: "قراردادهای کلان" }));

    expect(
      screen.getByRole("button", { name: "حذف فیلتر برچسب قراردادهای کلان" }),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /حذف برچسب/ })).not.toBeInTheDocument();
  });
});

describe("Slice 3 — US4: Four Operational Drawer States, Integrity/Audit/401 Recovery, Stale-Response Guard & Mobile Polish", () => {
  it("renders 3 dark Skeleton Shimmer cards while loading, Persian Empty state, and keeps drawer open on fetch error with functional «تلاش مجدد»", async () => {
    const user = userEvent.setup();
    const deferredLoad = createDeferred<{ items: DocumentVersionResponse[] }>();

    const listDocumentVersions = vi
      .fn()
      // 1. Deferred loading -> Skeleton Shimmer
      .mockReturnValueOnce(deferredLoad.promise)
      // 2. Retry after empty/re-open -> Error (must keep drawer open!)
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 500,
          code: "INTERNAL_ERROR",
          message: "خطای موقت در دریافت تاریخچه نسخه‌ها",
        }),
      )
      // 3. Click «تلاش مجدد» -> Recovers cleanly
      .mockResolvedValueOnce({ items: makeVersions() });

    const client = makeMockClient({ listDocumentVersions });
    render(<App apiClient={client} initialMe={makeMe()} />);

    await screen.findByText("DOC-1403-0842");
    await user.click(screen.getByRole("button", { name: "نسخه‌ها" }));

    const dialog = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });

    // 1. Loading: 3 dark Skeleton Shimmer cards with aria-busy="true", while Tab 1 remains usable
    const skeletonContainer = within(dialog).getByTestId("inspector-versions-skeleton");
    expect(skeletonContainer).toHaveAttribute("aria-busy", "true");
    expect(within(skeletonContainer).getAllByTestId("inspector-skeleton-card")).toHaveLength(3);

    await user.click(within(dialog).getByRole("tab", { name: "مشخصات و فراداده" }));
    expect(
      within(dialog).getByText("واحد حسابداری و قراردادهای مرکزی"),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole("tab", { name: "تاریخچه نسخه‌ها" }));

    // 2. Empty state when items: []
    deferredLoad.resolve({ items: [] });
    const emptyCard = await within(dialog).findByTestId("inspector-versions-empty");
    expect(emptyCard).toHaveTextContent("نسخه‌ای برای این سند ثبت نشده است.");

    // 3. Re-open -> version fetch fails -> drawer MUST STAY OPEN with role="alert" + «تلاش مجدد»
    await user.click(within(dialog).getByRole("button", { name: "بستن" }));
    await user.click(screen.getByRole("button", { name: "نسخه‌ها" }));

    const errorDialog = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
    const errorCard = await within(errorDialog).findByTestId("inspector-versions-error");
    expect(errorCard).toHaveAttribute("role", "alert");
    expect(errorCard).toHaveTextContent("خطای موقت در دریافت تاریخچه نسخه‌ها");

    await user.click(within(errorCard).getByRole("button", { name: "تلاش مجدد" }));
    expect(
      await within(errorDialog).findByText("contract-1403-final-v3.pdf"),
    ).toBeInTheDocument();
  });

  it("surfaces 500 INTEGRITY_VERIFICATION_FAILED and 503 AUDIT_UNAVAILABLE inline without closing drawer and clears both storage tiers on 401", async () => {
    const user = userEvent.setup();
    const secretToken = "secret-inspector-session-jwt-777";
    window.sessionStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, secretToken);
    window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, secretToken);

    const downloadDocument = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 500,
          code: "INTEGRITY_VERIFICATION_FAILED",
          message: "Hash mismatch",
        }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 503,
          code: "AUDIT_UNAVAILABLE",
          message: "Audit DB down",
        }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 401,
          code: "UNAUTHORIZED",
          message: "Token expired",
        }),
      );

    const client = makeMockClient({ downloadDocument });
    render(<App apiClient={client} initialMe={makeMe()} />);

    await screen.findByText("DOC-1403-0842");
    await user.click(screen.getByRole("button", { name: "نسخه‌ها" }));
    const dialog = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });

    // 1. 500 INTEGRITY_VERIFICATION_FAILED -> drawer stays open, busy state cleared, alert shown
    const currentDownloadBtn = within(dialog).getByTestId("inspector-footer-download-current");
    await user.click(currentDownloadBtn);
    const shaAlert = await within(dialog).findByTestId("inspector-action-error");
    expect(shaAlert).toHaveAttribute("role", "alert");
    expect(shaAlert).toHaveTextContent("SHA-256");
    expect(shaAlert.textContent).not.toContain(secretToken);
    expect(currentDownloadBtn).not.toBeDisabled();

    // 2. 503 AUDIT_UNAVAILABLE -> Fail-Closed Persian alert inside open drawer
    await user.click(currentDownloadBtn);
    const auditAlert = await within(dialog).findByTestId("inspector-action-error");
    expect(auditAlert).toHaveTextContent("ممیزی");
    expect(auditAlert).toHaveTextContent("Fail-Closed");
    expect(screen.getByRole("dialog", { name: "تاریخچه نسخه‌های سند" })).toBeInTheDocument();

    // 3. 401 Unauthorized -> dual-storage clear & return to dark LoginPage
    await user.click(currentDownloadBtn);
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
  });

  it("discards stale out-of-order version responses on rapid Document A -> Document B switching and renders overflow-safe full-width mobile classes", async () => {
    const user = userEvent.setup();
    const docA = makeDoc({
      id: "doc-slow-a",
      document_number: "DOC-SLOW-A",
      latest_version_id: "ver-a-1",
      current_version_number: 1,
    });
    const docB = makeDoc({
      id: "doc-fast-b",
      document_number: "DOC-FAST-B",
      latest_version_id: "ver-b-1",
      current_version_number: 1,
    });

    const deferredDocA = createDeferred<{ items: DocumentVersionResponse[] }>();
    const listDocumentVersions = vi.fn().mockImplementation((documentId: string) => {
      if (documentId === docA.id) {
        return deferredDocA.promise;
      }
      return Promise.resolve({
        items: [
          {
            id: "ver-b-1",
            document_id: docB.id,
            version_number: 1,
            original_filename: "fresh-doc-b-v1.pdf",
            detected_content_type: "application/pdf",
            size_bytes: 1024,
            sha256_digest: SHA_V1,
            uploaded_by: CURRENT_USER_ID,
            created_at: "2025-03-20T10:00:00Z",
          },
        ],
      });
    });

    const client = makeMockClient({
      searchDocuments: vi.fn().mockResolvedValue({
        items: [docA, docB],
        pagination: { page: 1, page_size: 20, total_items: 2, total_pages: 1 },
      }),
      listDocumentVersions,
    });

    render(<App apiClient={client} initialMe={makeMe()} />);
    const table = await screen.findByRole("table", { name: "جدول اسناد مجاز" });
    const rows = within(table).getAllByTestId("document-table-row");

    // 1. Open Document A (slow in-flight), close, immediately open Document B (fast)
    await user.click(within(rows[0]).getByRole("button", { name: "نسخه‌ها" }));
    const dialogA = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
    expect(within(dialogA).getByTestId("inspector-versions-skeleton")).toBeInTheDocument();

    await user.click(within(dialogA).getByRole("button", { name: "بستن" }));
    await user.click(within(rows[1]).getByRole("button", { name: "نسخه‌ها" }));

    const dialogB = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
    expect(await within(dialogB).findByText("fresh-doc-b-v1.pdf")).toBeInTheDocument();

    // Now settle Document A's stale request -> MUST be discarded!
    deferredDocA.resolve({
      items: [
        {
          id: "ver-a-1",
          document_id: docA.id,
          version_number: 1,
          original_filename: "STALE-DOC-A-OVERWRITE.pdf",
          detected_content_type: "application/pdf",
          size_bytes: 999,
          sha256_digest: SHA_V2,
          uploaded_by: OTHER_USER_ID,
          created_at: "2025-03-20T09:00:00Z",
        },
      ],
    });

    await waitFor(() => {
      expect(within(dialogB).getByText("fresh-doc-b-v1.pdf")).toBeInTheDocument();
      expect(
        within(dialogB).queryByText("STALE-DOC-A-OVERWRITE.pdf"),
      ).not.toBeInTheDocument();
    });

    // Overflow-safe full-width mobile & 480px desktop containment classes on panel
    const panel = within(dialogB).getByTestId("document-inspector-panel");
    expect(panel).toHaveClass("w-full", "overflow-x-hidden", "sm:w-[480px]");
  });
});
