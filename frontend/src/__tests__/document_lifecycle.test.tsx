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
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiClientError,
  ArchiveApiClient,
  type DocumentResponse,
  type DocumentVersionResponse,
  type FolderRequestResponse,
  type FolderResponse,
  type GroupResponse,
  type MeResponse,
  type RecycleBinItemResponse,
  type UserResponse,
} from "../api/client";
import App from "../App";
import {
  ARCHIVE_TOKEN_STORAGE_KEY,
  clearStoredToken,
  readStoredToken,
} from "../auth/tokenStorage";
import { DarkModalShell } from "../components/DarkModalShell";
import { SuperAdminRecycleBinSection } from "../components/admin/SuperAdminRecycleBinSection";
import { GroupAdminPage } from "../pages/GroupAdminPage";
import { SuperAdminPage } from "../pages/SuperAdminPage";

const SUPER_ADMIN_ID = "00000000-0000-0000-0000-000000000001";
const UPLOADER_USER_ID = "00000000-0000-0000-0000-000000000002";
const OTHER_USER_ID = "00000000-0000-0000-0000-000000000003";
const GROUP_ADMIN_ID = "00000000-0000-0000-0000-000000000004";
const GROUP_FINANCE_ID = "10000000-0000-0000-0000-000000000001";
const FOLDER_A_ID = "20000000-0000-0000-0000-000000000001";
const DOC_1_ID = "30000000-0000-0000-0000-000000000001";
const DOC_2_ID = "30000000-0000-0000-0000-000000000002";

afterEach(() => {
  vi.restoreAllMocks();
  clearStoredToken();
  window.sessionStorage.clear();
  window.localStorage.clear();
  cleanup();
});

function makeMe(persona: "read" | "write_uploader" | "group_admin" | "super_admin"): MeResponse {
  if (persona === "super_admin") {
    return {
      user: {
        id: SUPER_ADMIN_ID,
        external_subject: "oidc-super-admin",
        username: "superadmin",
        display_name: "مدیر ارشد بایگانی",
        email: "sa@archive.local",
        is_super_admin: true,
        is_active: true,
        created_at: "2026-01-01T00:00:00Z",
      },
      groups: [],
      administered_group_ids: [],
    };
  }
  if (persona === "group_admin") {
    return {
      user: {
        id: GROUP_ADMIN_ID,
        external_subject: "oidc-group-admin",
        username: "finance_ga",
        display_name: "مدیر گروه مالی",
        email: "ga@archive.local",
        is_super_admin: false,
        is_active: true,
        created_at: "2026-01-01T00:00:00Z",
      },
      groups: [{ id: GROUP_FINANCE_ID, name: "گروه مالی", is_group_admin: true }],
      administered_group_ids: [GROUP_FINANCE_ID],
    };
  }
  const isUploader = persona === "write_uploader";
  return {
    user: {
      id: isUploader ? UPLOADER_USER_ID : OTHER_USER_ID,
      external_subject: isUploader ? "oidc-uploader" : "oidc-reader",
      username: isUploader ? "uploader_user" : "reader_user",
      display_name: isUploader ? "کاربر بارگذارنده" : "کاربر فقط‌خواندنی",
      email: isUploader ? "uploader@archive.local" : "reader@archive.local",
      is_super_admin: false,
      is_active: true,
      created_at: "2026-01-01T00:00:00Z",
    },
    groups: [{ id: GROUP_FINANCE_ID, name: "گروه مالی", is_group_admin: false }],
    administered_group_ids: [],
  };
}

function makeFolder(overrides?: Partial<FolderResponse>): FolderResponse {
  return {
    id: FOLDER_A_ID,
    parent_id: null,
    name: "اسناد مالی",
    system_tags: ["اسناد مالی"],
    effective_permission: "ADMIN",
    created_at: "2026-01-01T08:00:00Z",
    ...overrides,
  };
}

function makeDoc(overrides?: Partial<DocumentResponse>): DocumentResponse {
  return {
    id: DOC_1_ID,
    folder_id: FOLDER_A_ID,
    document_number: "DOC-1404-101",
    document_date: "2025-03-21",
    document_date_jalali: "1404/01/01",
    document_source: "اداره کل مالی",
    classification_level: "CONFIDENTIAL",
    description: "قرارداد سالانه بایگانی",
    current_version_number: 2,
    latest_version_id: "ver-2",
    system_tags: ["اسناد مالی"],
    uploaded_by: UPLOADER_USER_ID,
    effective_permission: "ADMIN",
    created_at: "2026-02-01T10:00:00Z",
    updated_at: "2026-02-02T11:30:00Z",
    ...overrides,
  };
}

function makeVersions(): DocumentVersionResponse[] {
  return [
    {
      id: "ver-2",
      document_id: DOC_1_ID,
      version_number: 2,
      original_filename: "contract-v2.pdf",
      detected_content_type: "application/pdf",
      size_bytes: 2048,
      sha256_digest: "a".repeat(64),
      uploaded_by: UPLOADER_USER_ID,
      created_at: "2026-02-02T11:30:00Z",
    },
  ];
}

function makeRecycleBinItem(
  overrides?: Partial<RecycleBinItemResponse>,
): RecycleBinItemResponse {
  return {
    id: DOC_1_ID,
    folder_id: FOLDER_A_ID,
    folder_name: "اسناد مالی",
    folder_path: "بایگانی مرکزی / اسناد مالی",
    document_number: "DOC-1404-101",
    document_source: "اداره کل مالی",
    classification_level: "CONFIDENTIAL",
    document_date: "2025-03-21",
    document_date_jalali: "1404/01/01",
    current_version_number: 2,
    version_count: 2,
    deleted_at: "2025-03-21T08:30:00Z",
    deleted_by_user_id: SUPER_ADMIN_ID,
    deleted_by_display_name: "مدیر ارشد بایگانی",
    deletion_reason: "ثبت اشتباه سند تکراری در پوشه مالی",
    ...overrides,
  };
}

function makeVaultMockClient(overrides?: Partial<Record<keyof ArchiveApiClient, unknown>>): ArchiveApiClient {
  const base = {
    getMe: vi.fn().mockResolvedValue(makeMe("super_admin")),
    listFolders: vi.fn().mockResolvedValue({
      items: [makeFolder()],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    }),
    searchDocuments: vi.fn().mockResolvedValue({
      items: [makeDoc()],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    }),
    listDocumentVersions: vi.fn().mockResolvedValue({ items: makeVersions() }),
    downloadDocument: vi.fn().mockResolvedValue({
      blob: new Blob(["pdf"]),
      filename: "contract-v2.pdf",
      sha256: "a".repeat(64),
    }),
    softDeleteDocument: vi.fn().mockResolvedValue(makeRecycleBinItem()),
    listRecycleBin: vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    }),
    restoreDocument: vi.fn().mockResolvedValue({
      document: makeDoc(),
      warnings: [],
    }),
    purgeDocument: vi.fn().mockResolvedValue({
      document_id: DOC_1_ID,
      document_number: "DOC-1404-101",
      purged_version_count: 2,
      blobs_removed: 2,
      blobs_retained_shared: 0,
      blobs_failed: 0,
    }),
  };
  return { ...base, ...overrides } as unknown as ArchiveApiClient;
}

function makeSuperAdminMockClient(
  overrides?: Partial<Record<keyof ArchiveApiClient, unknown>>,
): ArchiveApiClient {
  const users: UserResponse[] = [
    {
      id: SUPER_ADMIN_ID,
      external_subject: "oidc-super-admin",
      username: "superadmin",
      display_name: "مدیر ارشد بایگانی",
      email: "sa@archive.local",
      is_super_admin: true,
      is_active: true,
      created_at: "2026-01-01T00:00:00Z",
    },
  ];
  const groups: GroupResponse[] = [
    {
      id: GROUP_FINANCE_ID,
      name: "گروه مالی",
      group_admin_user_id: GROUP_ADMIN_ID,
      created_at: "2026-01-01T00:00:00Z",
    },
  ];
  const folders: FolderResponse[] = [makeFolder()];
  const requests: FolderRequestResponse[] = [];
  const base = {
    listUsers: vi.fn().mockResolvedValue({
      items: users,
      pagination: { page: 1, page_size: 100, total_items: 1, total_pages: 1 },
    }),
    listGroups: vi.fn().mockResolvedValue({
      items: groups,
      pagination: { page: 1, page_size: 100, total_items: 1, total_pages: 1 },
    }),
    listFolders: vi.fn().mockResolvedValue({
      items: folders,
      pagination: { page: 1, page_size: 100, total_items: 1, total_pages: 1 },
    }),
    listFolderRequests: vi.fn().mockResolvedValue({
      items: requests,
      pagination: { page: 1, page_size: 100, total_items: 0, total_pages: 0 },
    }),
    searchDocuments: vi.fn().mockResolvedValue({
      items: [makeDoc()],
      pagination: { page: 1, page_size: 50, total_items: 1, total_pages: 1 },
    }),
    listFolderPermissions: vi.fn().mockResolvedValue({ items: [] }),
    listRecycleBin: vi.fn().mockResolvedValue({
      items: [makeRecycleBinItem()],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    }),
    restoreDocument: vi.fn().mockResolvedValue({
      document: makeDoc(),
      warnings: ["FOLDER_PATH_CHANGED", "FOLDER_HAS_NO_GROUP_PERMISSIONS"],
    }),
    purgeDocument: vi.fn().mockResolvedValue({
      document_id: DOC_1_ID,
      document_number: "DOC-1404-101",
      purged_version_count: 2,
      blobs_removed: 2,
      blobs_retained_shared: 0,
      blobs_failed: 0,
    }),
  };
  return { ...base, ...overrides } as unknown as ArchiveApiClient;
}

function mockMobileViewport(isMobile: boolean): () => void {
  const originalMatchMedia = window.matchMedia;
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: isMobile && query === "(max-width: 767px)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  return () => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: originalMatchMedia,
    });
  };
}

describe("Slice 7 — US1: Zero Non-Super-Admin Lifecycle Exposure (D1)", () => {
  it.each([
    ["read" as const, "READ" as const],
    ["write_uploader" as const, "WRITE" as const],
    ["group_admin" as const, "WRITE" as const],
  ])(
    "renders zero soft-delete, recycle-bin, restore, or purge controls for persona=%s across desktop table, mobile cards, and inspector",
    async (persona, effectivePermission) => {
      const user = userEvent.setup();
      const doc = makeDoc({ effective_permission: effectivePermission });
      const client = makeVaultMockClient({
        searchDocuments: vi.fn().mockResolvedValue({
          items: [doc],
          pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
        }),
      });

      // 1. Desktop table + Inspector Drawer
      const desktopRender = render(<App apiClient={client} initialMe={makeMe(persona)} />);
      const table = await screen.findByRole("table", { name: "جدول اسناد مجاز" });
      expect(within(table).queryByRole("button", { name: /سطل بازیافت/ })).not.toBeInTheDocument();
      expect(within(table).queryByRole("button", { name: /امحای دائمی/ })).not.toBeInTheDocument();
      expect(within(table).queryByRole("button", { name: /حذف/ })).not.toBeInTheDocument();

      await user.click(within(table).getByRole("button", { name: doc.document_number }));
      const drawer = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
      expect(within(drawer).queryByTestId("inspector-soft-delete-btn")).not.toBeInTheDocument();
      expect(within(drawer).queryByRole("button", { name: /سطل بازیافت/ })).not.toBeInTheDocument();
      expect(within(drawer).queryByRole("button", { name: /حذف/ })).not.toBeInTheDocument();
      desktopRender.unmount();

      // 2. Mobile cards (< 768px)
      const restoreMedia = mockMobileViewport(true);
      try {
        const mobileRender = render(<App apiClient={client} initialMe={makeMe(persona)} />);
        const cardList = await screen.findByTestId("mobile-doc-card-list");
        expect(within(cardList).queryByRole("button", { name: /سطل بازیافت/ })).not.toBeInTheDocument();
        expect(within(cardList).queryByRole("button", { name: /حذف/ })).not.toBeInTheDocument();
        mobileRender.unmount();
      } finally {
        restoreMedia();
      }
    },
  );

  it("renders zero lifecycle controls in GroupAdminPage", async () => {
    const gaClient = {
      listGroupAdminMembers: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
      }),
      listGroupAdminActivity: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
      }),
      listGroupAdminDocuments: vi.fn().mockResolvedValue({
        items: [makeDoc({ effective_permission: "WRITE" })],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
      listFolders: vi.fn().mockResolvedValue({
        items: [makeFolder({ effective_permission: "WRITE" })],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
      listFolderRequests: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
      }),
    } as unknown as ArchiveApiClient;

    render(<GroupAdminPage client={gaClient} me={makeMe("group_admin")} />);
    expect(await screen.findByText("پنل مدیر گروه")).toBeInTheDocument();
    expect(screen.queryByText(/سطل بازیافت/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /امحای دائمی/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /بازیابی سند/ })).not.toBeInTheDocument();
  });
});

describe("Slice 7 — US2: Super Admin Stage 1 Soft Delete Flow, Stacking & Errors (D2, D4, D5)", () => {
  it("shows danger-tint «انتقال به سطل بازیافت» for Super Admin (zero «حذف», single orange CTA in inspector), enforces client validation, protects Escape stacking, and refreshes on success", async () => {
    const user = userEvent.setup();
    const doc = makeDoc();
    let searchCalls = 0;
    const searchDocuments = vi.fn().mockImplementation(() => {
      searchCalls += 1;
      return Promise.resolve({
        items: searchCalls === 1 ? [doc] : [],
        pagination: {
          page: 1,
          page_size: 20,
          total_items: searchCalls === 1 ? 1 : 0,
          total_pages: searchCalls === 1 ? 1 : 0,
        },
      });
    });
    const softDeleteDocument = vi.fn().mockResolvedValue(makeRecycleBinItem());
    const client = makeVaultMockClient({ searchDocuments, softDeleteDocument });

    render(<App apiClient={client} initialMe={makeMe("super_admin")} />);

    // Desktop table trigger: exists, danger-styled, zero «حذف», not orange
    const table = await screen.findByRole("table", { name: "جدول اسناد مجاز" });
    const tableTrigger = within(table).getByRole("button", { name: "انتقال به سطل بازیافت" });
    expect(tableTrigger).not.toHaveClass("vault-cta-orange");
    expect(within(table).queryByRole("button", { name: /حذف/ })).not.toBeInTheDocument();

    // Open inspector drawer -> check Tab 1 trigger + single orange CTA invariant
    await user.click(within(table).getByRole("button", { name: doc.document_number }));
    const drawer = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
    const inspectorTrigger = within(drawer).getByTestId("inspector-soft-delete-btn");
    expect(inspectorTrigger).toHaveTextContent("انتقال به سطل بازیافت");
    expect(inspectorTrigger).not.toHaveClass("vault-cta-orange");
    expect(drawer.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(within(drawer).queryByRole("button", { name: /حذف/ })).not.toBeInTheDocument();

    // Click inspector trigger -> z-50 modal stacks over z-40 drawer
    await user.click(inspectorTrigger);
    const modal = await screen.findByRole("dialog", { name: "انتقال سند به سطل بازیافت" });
    expect(modal.querySelectorAll(".vault-cta-orange")).toHaveLength(0);

    // Blank / whitespace reason blocked client-side with role="alert" and 0 network calls
    await user.type(within(modal).getByLabelText("دلیل انتقال به سطل بازیافت *"), "   ");
    await user.click(within(modal).getByRole("button", { name: "تأیید انتقال به سطل" }));
    expect(within(modal).getByRole("alert")).toHaveTextContent("وارد کردن دلیل این عملیات الزامی است.");
    expect(softDeleteDocument).not.toHaveBeenCalled();

    // Over-length reason (501 chars) blocked client-side with role="alert" and 0 network calls
    const reasonBox = within(modal).getByLabelText("دلیل انتقال به سطل بازیافت *");
    fireEvent.change(reasonBox, { target: { value: "س".repeat(501) } });
    await user.click(within(modal).getByRole("button", { name: "تأیید انتقال به سطل" }));
    expect(within(modal).getByRole("alert")).toHaveTextContent("۵۰۰ کاراکتر");
    expect(softDeleteDocument).not.toHaveBeenCalled();

    // Pressing Escape dismisses ONLY the z-50 modal, keeping the z-40 drawer open!
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "انتقال سند به سطل بازیافت" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "تاریخچه نسخه‌های سند" })).toBeInTheDocument();

    // Reopen modal and submit valid reason -> closes BOTH modal and drawer, refreshes list
    await user.click(within(drawer).getByTestId("inspector-soft-delete-btn"));
    const reopenedModal = await screen.findByRole("dialog", { name: "انتقال سند به سطل بازیافت" });
    await user.type(
      within(reopenedModal).getByLabelText("دلیل انتقال به سطل بازیافت *"),
      "  انتقال اداری برای بررسی نهایی  ",
    );
    await user.click(within(reopenedModal).getByRole("button", { name: "تأیید انتقال به سطل" }));

    await waitFor(() => {
      expect(softDeleteDocument).toHaveBeenCalledWith(doc.id, {
        reason: "انتقال اداری برای بررسی نهایی",
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "انتقال سند به سطل بازیافت" })).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "تاریخچه نسخه‌های سند" })).not.toBeInTheDocument();
    });
    expect(await screen.findByText(/با موفقیت به سطل بازیافت منتقل شد/)).toBeInTheDocument();
    expect(searchDocuments).toHaveBeenCalledTimes(2);
  });

  it("renders danger-tint mobile card trigger for Super Admin with zero «حذف» text", async () => {
    const restoreMedia = mockMobileViewport(true);
    try {
      const client = makeVaultMockClient();
      render(<App apiClient={client} initialMe={makeMe("super_admin")} />);
      const cardList = await screen.findByTestId("mobile-doc-card-list");
      const mobileBtn = within(cardList).getByRole("button", { name: "انتقال به سطل بازیافت" });
      expect(mobileBtn).not.toHaveClass("vault-cta-orange");
      expect(within(cardList).queryByRole("button", { name: /حذف/ })).not.toBeInTheDocument();
    } finally {
      restoreMedia();
    }
  });

  it("preserves typed reason and renders dark Persian alert on 503 AUDIT_UNAVAILABLE", async () => {
    const user = userEvent.setup();
    const softDeleteDocument = vi.fn().mockRejectedValue(
      new ApiClientError({
        status: 503,
        code: "AUDIT_UNAVAILABLE",
        message: "Audit persistence unavailable",
      }),
    );
    const client = makeVaultMockClient({ softDeleteDocument });

    render(<App apiClient={client} initialMe={makeMe("super_admin")} />);
    const table = await screen.findByRole("table", { name: "جدول اسناد مجاز" });
    await user.click(within(table).getByRole("button", { name: "انتقال به سطل بازیافت" }));

    const modal = await screen.findByRole("dialog", { name: "انتقال سند به سطل بازیافت" });
    const textarea = within(modal).getByLabelText("دلیل انتقال به سطل بازیافت *");
    await user.type(textarea, "دلیل حفظ‌شده پس از خطای ممیزی");
    await user.click(within(modal).getByRole("button", { name: "تأیید انتقال به سطل" }));

    expect(await within(modal).findByRole("alert")).toHaveTextContent("سرویس ثبت ممیزی در دسترس نیست");
    expect(textarea).toHaveValue("دلیل حفظ‌شده پس از خطای ممیزی");
  });

  it("clears both sessionStorage and localStorage tokens on 401 UNAUTHORIZED during soft delete", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, "session-tok-123");
    window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, "local-tok-456");

    const softDeleteDocument = vi.fn().mockRejectedValue(
      new ApiClientError({
        status: 401,
        code: "UNAUTHORIZED",
        message: "Token expired",
      }),
    );
    const client = makeVaultMockClient({ softDeleteDocument });

    render(<App apiClient={client} initialMe={makeMe("super_admin")} />);
    const table = await screen.findByRole("table", { name: "جدول اسناد مجاز" });
    await user.click(within(table).getByRole("button", { name: "انتقال به سطل بازیافت" }));

    const modal = await screen.findByRole("dialog", { name: "انتقال سند به سطل بازیافت" });
    await user.type(
      within(modal).getByLabelText("دلیل انتقال به سطل بازیافت *"),
      "تست انقضای نشست",
    );
    await user.click(within(modal).getByRole("button", { name: "تأیید انتقال به سطل" }));

    await waitFor(() => {
      expect(readStoredToken()).toEqual({ token: "", persistence: "none" });
      expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    });
    expect(await screen.findByRole("button", { name: "ورود به سامانه" })).toBeInTheDocument();
  });
});

describe("Slice 7 — US3 & US4: Tab 4 Recycle Bin Subsection, Restore Warnings & Dual-Confirmed Purge (Q1=A, Q2=A, Q3=A)", () => {
  it("preserves strictly 4 tabs in SuperAdminPage, mounts Recycle Bin in Tab 4 with zero extra orange CTAs, renders Jalali tabular-nums timestamps, pagination, and Restore warnings", async () => {
    const user = userEvent.setup();
    const itemPage1 = makeRecycleBinItem({
      id: DOC_1_ID,
      document_number: "DOC-1404-101",
      deleted_at: "2025-03-21T08:30:00Z",
    });
    const itemPage2 = makeRecycleBinItem({
      id: DOC_2_ID,
      document_number: "DOC-1404-202",
      deleted_at: "2025-03-20T09:15:00Z",
    });
    const listRecycleBin = vi.fn().mockImplementation((params?: { page?: number }) => {
      if (params?.page === 2) {
        return Promise.resolve({
          items: [itemPage2],
          pagination: { page: 2, page_size: 20, total_items: 21, total_pages: 2 },
        });
      }
      return Promise.resolve({
        items: [itemPage1],
        pagination: { page: 1, page_size: 20, total_items: 21, total_pages: 2 },
      });
    });

    const client = makeSuperAdminMockClient({ listRecycleBin });
    const { container } = render(<SuperAdminPage client={client} />);

    await screen.findByText("پنل مدیریت ارشد سامانه (Super Admin)");
    expect(screen.getAllByRole("tab")).toHaveLength(4);

    // Switch to Tab 4
    await user.click(screen.getByRole("tab", { name: /پوشه‌ها، مجوزها و درخواست‌ها/ }));
    const recycleSection = await screen.findByTestId("super-admin-recycle-bin-section");
    expect(await within(recycleSection).findByText("DOC-1404-101")).toBeInTheDocument();

    // Strictly 1 orange CTA in Tab 4 (0 inside Recycle Bin section) and 0 light classes
    expect(container.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(recycleSection.querySelectorAll(".vault-cta-orange")).toHaveLength(0);
    expect(container.innerHTML).not.toContain("bg-white");

    // Jalali deletion timestamp formatted with Persian digits, dir="ltr", tabular-cell
    const deletedAtEl = within(recycleSection).getByTestId(`recycle-bin-deleted-at-${DOC_1_ID}`);
    expect(deletedAtEl).toHaveAttribute("dir", "ltr");
    expect(deletedAtEl).toHaveClass("tabular-cell");
    expect(deletedAtEl).toHaveTextContent("۱۴۰۴/۰۱/۰۱ ۰۸:۳۰");

    // Pagination Next -> page 2
    await user.click(within(recycleSection).getByRole("button", { name: "بعدی" }));
    expect(await within(recycleSection).findByText("DOC-1404-202")).toBeInTheDocument();
    expect(listRecycleBin).toHaveBeenCalledWith({ page: 2, page_size: 20 });

    // Pagination Previous -> page 1
    await user.click(within(recycleSection).getByRole("button", { name: "قبلی" }));
    expect(await within(recycleSection).findByText("DOC-1404-101")).toBeInTheDocument();

    // Restore flow -> non-blocking warning banner (NOT role="alert")
    await user.click(within(recycleSection).getByTestId(`recycle-bin-restore-${DOC_1_ID}`));
    const restoreModal = await screen.findByRole("dialog", { name: "بازیابی سند از سطل بازیافت" });
    await user.type(
      within(restoreModal).getByLabelText("یادداشت بازیابی (اختیاری)"),
      "بازگردانی پس از تایید مدیر کل",
    );
    await user.click(within(restoreModal).getByRole("button", { name: "تأیید بازیابی" }));

    await waitFor(() => {
      expect(client.restoreDocument).toHaveBeenCalledWith(DOC_1_ID, {
        note: "بازگردانی پس از تایید مدیر کل",
      });
    });

    const warningsContainer = await within(recycleSection).findByTestId(
      "recycle-bin-restore-warnings",
    );
    expect(warningsContainer).toHaveTextContent("مسیر یا نام پوشه مبدأ");
    expect(warningsContainer).toHaveTextContent("مجوز گروهی");
    expect(within(warningsContainer).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("surfaces 409 ORIGINAL_FOLDER_UNAVAILABLE inside RestoreDocumentModal while preserving typed note", async () => {
    const user = userEvent.setup();
    const restoreDocument = vi.fn().mockRejectedValue(
      new ApiClientError({
        status: 409,
        code: "ORIGINAL_FOLDER_UNAVAILABLE",
        message: "Original folder is unavailable",
      }),
    );
    const client = makeSuperAdminMockClient({ restoreDocument });

    render(
      <SuperAdminRecycleBinSection
        client={client}
        onRefreshParent={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    const restoreBtn = await screen.findByTestId(`recycle-bin-restore-${DOC_1_ID}`);
    await user.click(restoreBtn);
    const modal = await screen.findByRole("dialog", { name: "بازیابی سند از سطل بازیافت" });
    const noteInput = within(modal).getByLabelText("یادداشت بازیابی (اختیاری)");
    await user.type(noteInput, "یادداشت حفظ‌شده");
    await user.click(within(modal).getByRole("button", { name: "تأیید بازیابی" }));

    expect(await within(modal).findByRole("alert")).toHaveTextContent(
      "پوشه مبدأ این سند در دسترس نیست؛ بازیابی انجام نشد.",
    );
    expect(noteInput).toHaveValue("یادداشت حفظ‌شده");
  });

  it("enforces Stage 2 dual-confirmation gating (Q1 = A), blocks Enter while disabled, preserves inputs on 503, and submits valid permanent purge", async () => {
    const user = userEvent.setup();
    const purgeDocument = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 503,
          code: "AUDIT_UNAVAILABLE",
          message: "Audit unavailable",
        }),
      )
      .mockResolvedValueOnce({
        document_id: DOC_1_ID,
        document_number: "DOC-1404-101",
        purged_version_count: 2,
        blobs_removed: 2,
        blobs_retained_shared: 0,
        blobs_failed: 0,
      });

    const onRefreshParent = vi.fn().mockResolvedValue(undefined);
    const client = makeSuperAdminMockClient({ purgeDocument });

    render(
      <SuperAdminRecycleBinSection client={client} onRefreshParent={onRefreshParent} />,
    );

    await user.click(await screen.findByTestId(`recycle-bin-purge-${DOC_1_ID}`));
    const modal = await screen.findByRole("dialog", { name: "امحای دائمی سند" });

    // Danger submit button: NO orange CTA class, disabled initially
    const submitBtn = within(modal).getByRole("button", { name: "امحای دائمی نهایی" });
    expect(submitBtn).toBeDisabled();
    expect(submitBtn).not.toHaveClass("vault-cta-orange");
    expect(modal.querySelectorAll(".vault-cta-orange")).toHaveLength(0);

    const numberInput = within(modal).getByLabelText("شماره سند را برای تأیید تایپ کنید *");
    const checkbox = within(modal).getByRole("checkbox");
    const reasonInput = within(modal).getByLabelText("دلیل امحای دائمی *");

    // Wrong case number + checkbox + reason -> still disabled; Enter does nothing
    await user.type(numberInput, "doc-1404-101");
    await user.click(checkbox);
    await user.type(reasonInput, "امحای قطعی پس از پایان دوره نگهداری");
    expect(submitBtn).toBeDisabled();
    fireEvent.submit(numberInput.closest("form")!);
    expect(purgeDocument).not.toHaveBeenCalled();

    // Substring number -> still disabled
    await user.clear(numberInput);
    await user.type(numberInput, "DOC-1404");
    expect(submitBtn).toBeDisabled();

    // Exact match (with surrounding spaces) + checkbox + reason -> enabled
    await user.clear(numberInput);
    await user.type(numberInput, "  DOC-1404-101  ");
    expect(submitBtn).toBeEnabled();

    // Unchecking checkbox disables submit again
    await user.click(checkbox);
    expect(submitBtn).toBeDisabled();
    await user.click(checkbox);
    expect(submitBtn).toBeEnabled();

    // First submit -> 503 AUDIT_UNAVAILABLE: shows dark Persian alert and preserves all 3 inputs
    await user.click(submitBtn);
    expect(await within(modal).findByRole("alert")).toHaveTextContent(
      "سرویس ثبت ممیزی در دسترس نیست",
    );
    expect(numberInput).toHaveValue("  DOC-1404-101  ");
    expect(checkbox).toBeChecked();
    expect(reasonInput).toHaveValue("امحای قطعی پس از پایان دوره نگهداری");

    // Second submit -> succeeds, closes modal, refreshes parent & shows notice
    await user.click(submitBtn);
    await waitFor(() => {
      expect(purgeDocument).toHaveBeenLastCalledWith(DOC_1_ID, {
        reason: "امحای قطعی پس از پایان دوره نگهداری",
        confirm_document_number: "DOC-1404-101",
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "امحای دائمی سند" })).not.toBeInTheDocument();
    });
    expect(onRefreshParent).toHaveBeenCalled();
    expect(await screen.findByText(/به‌صورت دائمی امحا شد/)).toBeInTheDocument();
  });

  it("renders Skeleton, Error+Retry, and partial-mock Empty states cleanly", async () => {
    const user = userEvent.setup();

    // 1. Skeleton state while loading
    let resolveList!: (value: {
      items: RecycleBinItemResponse[];
      pagination: { page: 1; page_size: 20; total_items: 0; total_pages: 0 };
    }) => void;
    const pendingClient = makeSuperAdminMockClient({
      listRecycleBin: vi.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveList = resolve;
          }),
      ),
    });
    const pendingRender = render(
      <SuperAdminRecycleBinSection
        client={pendingClient}
        onRefreshParent={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.getByRole("status", { name: "در حال بارگذاری سطل بازیافت اسناد..." })).toBeInTheDocument();
    resolveList({
      items: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    });
    expect(await screen.findByText("سندی در سطل بازیافت وجود ندارد.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    pendingRender.unmount();

    // 2. Error + Retry state
    const failingList = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 503,
          code: "AUDIT_UNAVAILABLE",
          message: "Audit unavailable",
        }),
      )
      .mockResolvedValueOnce({
        items: [makeRecycleBinItem()],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      });
    const errorRender = render(
      <SuperAdminRecycleBinSection
        client={makeSuperAdminMockClient({ listRecycleBin: failingList })}
        onRefreshParent={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("سرویس ثبت ممیزی در دسترس نیست");
    await user.click(within(alert).getByRole("button", { name: "تلاش مجدد" }));
    expect(await screen.findByText("DOC-1404-101")).toBeInTheDocument();
    errorRender.unmount();

    // 3. Partial-mock safety: omitting listRecycleBin renders calm non-alert Empty state with 0 requests
    const partialClient = {} as ArchiveApiClient;
    render(
      <SuperAdminRecycleBinSection
        client={partialClient}
        onRefreshParent={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.getByText("سندی در سطل بازیافت وجود ندارد.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("blocks over-length restore note client-side (0 calls) and invokes onUnauthorized on 401 across Recycle Bin flows", async () => {
    const user = userEvent.setup();
    const restoreDocument = vi.fn();
    const onUnauthorized = vi.fn();

    // 1. Over-length restore note blocked with role="alert" and 0 network calls
    const client = makeSuperAdminMockClient({ restoreDocument });
    const firstRender = render(
      <SuperAdminRecycleBinSection
        client={client}
        onRefreshParent={vi.fn().mockResolvedValue(undefined)}
        onUnauthorized={onUnauthorized}
      />,
    );
    await user.click(await screen.findByTestId(`recycle-bin-restore-${DOC_1_ID}`));
    const modal = await screen.findByRole("dialog", { name: "بازیابی سند از سطل بازیافت" });
    fireEvent.change(within(modal).getByLabelText("یادداشت بازیابی (اختیاری)"), {
      target: { value: "ن".repeat(501) },
    });
    await user.click(within(modal).getByRole("button", { name: "تأیید بازیابی" }));
    expect(within(modal).getByRole("alert")).toHaveTextContent("۵۰۰ کاراکتر");
    expect(restoreDocument).not.toHaveBeenCalled();
    firstRender.unmount();

    // 2. 401 on listRecycleBin triggers onUnauthorized immediately
    const unauthClient = makeSuperAdminMockClient({
      listRecycleBin: vi.fn().mockRejectedValue(
        new ApiClientError({
          status: 401,
          code: "UNAUTHORIZED",
          message: "Expired session",
        }),
      ),
    });
    render(
      <SuperAdminRecycleBinSection
        client={unauthClient}
        onRefreshParent={vi.fn().mockResolvedValue(undefined)}
        onUnauthorized={onUnauthorized}
      />,
    );
    await waitFor(() => {
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
    });
  });

  it("uses overflow-safe responsive layout primitives in Recycle Bin and lifecycle modals for 320px viewports", async () => {
    const user = userEvent.setup();
    const client = makeSuperAdminMockClient();
    const { container } = render(
      <SuperAdminRecycleBinSection
        client={client}
        onRefreshParent={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    const section = await screen.findByTestId("super-admin-recycle-bin-section");
    expect(section.className).toContain("min-w-0");
    await screen.findByText("DOC-1404-101");

    // Table is wrapped inside overflow-x-auto shell so outer viewport stays overflow-free down to 320px
    const table = within(section).getByRole("table", { name: "جدول سطل بازیافت اسناد" });
    expect(table.parentElement?.className).toContain("overflow-x-auto");
    expect(container.innerHTML).not.toContain("bg-white");
    expect(section.querySelectorAll(".vault-cta-orange")).toHaveLength(0);

    // Purge modal body enforces overflow-x-hidden & min-w-0
    await user.click(within(section).getByTestId(`recycle-bin-purge-${DOC_1_ID}`));
    const purgePanel = await screen.findByTestId("permanent-purge-document-modal-panel");
    expect(purgePanel.className).toContain("overflow-hidden");
  });
});

describe("Slice 7 — US5: DarkModalShell Variants & ArchiveApiClient Lifecycle Contract", () => {
  it("keeps DarkModalShell default orange markup backward-compatible and enforces danger variant + submitDisabled", () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());

    // Default ("orange")
    const orangeRender = render(
      <DarkModalShell
        ariaLabel="مودال پیش‌فرض"
        title="مودال پیش‌فرض"
        busy={false}
        submitLabel="ثبت"
        submittingLabel="در حال ثبت..."
        onSubmit={onSubmit}
        onClose={vi.fn()}
      >
        <div>محتوا</div>
      </DarkModalShell>,
    );
    const orangeBtn = screen.getByRole("button", { name: "ثبت" });
    expect(orangeBtn).toHaveClass("vault-cta-orange");
    expect(orangeBtn).toHaveAttribute("data-primary-cta", "true");
    expect(orangeBtn).toBeEnabled();
    orangeRender.unmount();

    // Danger + submitDisabled
    render(
      <DarkModalShell
        ariaLabel="مودال خطر"
        title="مودال خطر"
        busy={false}
        submitVariant="danger"
        submitDisabled={true}
        submitLabel="امحا"
        submittingLabel="در حال امحا..."
        onSubmit={onSubmit}
        onClose={vi.fn()}
      >
        <input aria-label="ورودی" />
      </DarkModalShell>,
    );
    const dangerBtn = screen.getByRole("button", { name: "امحا" });
    expect(dangerBtn).not.toHaveClass("vault-cta-orange");
    expect(dangerBtn.className).toContain("bg-[var(--vault-semantic-danger)]");
    expect(dangerBtn).toHaveAttribute("data-primary-cta", "true");
    expect(dangerBtn).toBeDisabled();

    fireEvent.submit(dangerBtn.closest("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("calls the 4 hidden /admin/documents/... endpoints with exact payloads and maps all 3 Persian 409 lifecycle errors", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const client = new ArchiveApiClient({
      baseUrl: "/api/v1",
      getToken: () => "test-jwt-token",
    });

    await client.softDeleteDocument(DOC_1_ID, { reason: "دلیل مرحله ۱" });
    expect(fetchMock).toHaveBeenLastCalledWith(
      `/api/v1/admin/documents/${DOC_1_ID}/soft-delete`,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ reason: "دلیل مرحله ۱" }),
      }),
    );

    await client.listRecycleBin({ page: 2, page_size: 25 });
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/admin/documents/recycle-bin?page=2&page_size=25",
      expect.objectContaining({
        headers: expect.any(Headers),
      }),
    );

    await client.restoreDocument(DOC_1_ID, { note: "یادداشت بازیابی" });
    expect(fetchMock).toHaveBeenLastCalledWith(
      `/api/v1/admin/documents/${DOC_1_ID}/restore`,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ note: "یادداشت بازیابی" }),
      }),
    );

    await client.purgeDocument(DOC_1_ID, {
      reason: "دلیل امحای دائمی",
      confirm_document_number: "DOC-1404-101",
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      `/api/v1/admin/documents/${DOC_1_ID}/permanent-purge`,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          reason: "دلیل امحای دائمی",
          confirm_document_number: "DOC-1404-101",
        }),
      }),
    );

    // Verify all 3 new Persian 409 lifecycle mappings + existing 403/404/422/503 preservation
    expect(
      new ApiClientError({
        status: 409,
        code: "DOCUMENT_ALREADY_SOFT_DELETED",
        message: "already deleted",
      }).persianMessage,
    ).toBe("این سند پیش‌تر به سطل بازیافت منتقل شده است.");

    expect(
      new ApiClientError({
        status: 409,
        code: "DOCUMENT_NOT_SOFT_DELETED",
        message: "not soft deleted",
      }).persianMessage,
    ).toBe("این عملیات فقط برای اسناد موجود در سطل بازیافت مجاز است.");

    expect(
      new ApiClientError({
        status: 409,
        code: "ORIGINAL_FOLDER_UNAVAILABLE",
        message: "folder unavailable",
      }).persianMessage,
    ).toBe("پوشه مبدأ این سند در دسترس نیست؛ بازیابی انجام نشد.");

    expect(
      new ApiClientError({ status: 403, code: "FORBIDDEN", message: "forbidden" }).persianMessage,
    ).toBe("شما مجوز انجام این عملیات را ندارید.");
    expect(
      new ApiClientError({ status: 404, code: "NOT_FOUND", message: "missing" }).persianMessage,
    ).toBe("منبع درخواستی یافت نشد یا در محدوده دسترسی شما نیست.");
    expect(
      new ApiClientError({
        status: 503,
        code: "AUDIT_UNAVAILABLE",
        message: "audit down",
      }).persianMessage,
    ).toContain("سرویس ثبت ممیزی در دسترس نیست");
  });
});
