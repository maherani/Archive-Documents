import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiClientError,
  type ArchiveApiClient,
  type DocumentResponse,
  type FolderResponse,
  type MeResponse,
} from "../api/client";
import App from "../App";

afterEach(() => {
  cleanup();
});

const SAMPLE_FOLDER: FolderResponse = {
  id: "11111111-1111-1111-1111-111111111111",
  parent_id: null,
  name: "مالی",
  system_tags: [],
  effective_permission: "WRITE",
  created_at: "2025-03-20T08:00:00Z",
};

const SAMPLE_DOC: DocumentResponse = {
  id: "22222222-2222-2222-2222-222222222222",
  folder_id: SAMPLE_FOLDER.id,
  document_number: "ک-1403-01",
  document_date: "2025-03-20",
  document_date_jalali: "1403/12/30",
  document_source: "واحد حسابداری مرکزی",
  classification_level: "CONFIDENTIAL",
  description: "قرارداد پیمانکاری کلی",
  current_version_number: 2,
  latest_version_id: "33333333-3333-3333-3333-333333333333",
  system_tags: ["مالی", "قراردادهای کلی"],
  uploaded_by: "44444444-4444-4444-4444-444444444444",
  effective_permission: "WRITE",
  created_at: "2025-03-20T09:00:00Z",
  updated_at: "2025-03-20T09:00:00Z",
};

function makeMe(role: "user" | "group_admin" | "super_admin"): MeResponse {
  return {
    user: {
      id: "44444444-4444-4444-4444-444444444444",
      external_subject: `oidc-${role}`,
      username: `test_${role}`,
      display_name:
        role === "super_admin"
          ? "مدیر ارشد سامانه"
          : role === "group_admin"
            ? "مدیر گروه مالی"
            : "کاربر مجاز مالی",
      email: null,
      is_super_admin: role === "super_admin",
      is_active: true,
      created_at: "2025-03-20T07:00:00Z",
    },
    groups:
      role === "group_admin"
        ? [{ id: "55555555-5555-5555-5555-555555555555", name: "گروه مالی", is_group_admin: true }]
        : [{ id: "55555555-5555-5555-5555-555555555555", name: "گروه مالی", is_group_admin: false }],
    administered_group_ids:
      role === "group_admin" ? ["55555555-5555-5555-5555-555555555555"] : [],
  };
}

function makeMockClient(overrides?: Partial<ArchiveApiClient>): ArchiveApiClient {
  const base = {
    getMe: vi.fn().mockResolvedValue(makeMe("user")),
    listFolders: vi.fn().mockResolvedValue({
      items: [SAMPLE_FOLDER],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    }),
    searchDocuments: vi.fn().mockResolvedValue({
      items: [SAMPLE_DOC],
      pagination: { page: 1, page_size: 20, total_items: 25, total_pages: 2 },
    }),
    uploadDocumentVersion: vi.fn().mockRejectedValue(
      new ApiClientError({
        status: 409,
        code: "VERSION_CONFLICT",
        message: "Expected version 2 does not match current version 3",
        expectedVersion: 2,
        currentVersion: 3,
      }),
    ),
    listGroupAdminMembers: vi.fn().mockResolvedValue({
      items: [
        {
          user_id: "44444444-4444-4444-4444-444444444444",
          username: "test_group_admin",
          display_name: "مدیر گروه مالی",
          is_group_admin: true,
          assigned_at: "2025-03-20T07:30:00Z",
        },
      ],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    }),
    listFolderRequests: vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 50, total_items: 0, total_pages: 0 },
    }),
    listUsers: vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 100, total_items: 0, total_pages: 0 },
    }),
    listGroups: vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 100, total_items: 0, total_pages: 0 },
    }),
    ...overrides,
  };
  return base as unknown as ArchiveApiClient;
}

describe("RTL/Jalali Vault Panel, Search Filters, Version Conflict & Role Navigation", () => {
  it("renders native RTL layout, Jalali dates, locked System Tags, and supports multi-tag AND search + pagination", async () => {
    const user = userEvent.setup();
    const client = makeMockClient();

    const { container } = render(<App apiClient={client} initialMe={makeMe("user")} />);

    const rootWrapper = container.firstElementChild;
    expect(rootWrapper).toHaveAttribute("dir", "rtl");
    expect(rootWrapper).toHaveAttribute("lang", "fa");

    // Wait for initial folder & document tables to populate
    expect(await screen.findByText("ک-1403-01")).toBeInTheDocument();
    const docTable = screen.getByRole("table", { name: "جدول اسناد مجاز" });
    expect(within(docTable).getByText("۱۴۰۳/۱۲/۳۰")).toBeInTheDocument();
    expect(within(docTable).getByText("محرمانه")).toBeInTheDocument();
    expect(within(docTable).getByText("قراردادهای کلی")).toBeInTheDocument();

    // Add two Persian/Arabic variant tags for logical AND + Jalali date range
    const tagInput = screen.getByLabelText("افزودن برچسب سیستمی (AND)");
    await user.type(tagInput, "مالي");
    await user.click(screen.getByRole("button", { name: "افزودن" }));
    await user.type(tagInput, "قراردادهاي كلي");
    await user.click(screen.getByRole("button", { name: "افزودن" }));

    await user.type(screen.getByLabelText("از تاریخ سند (شمسی)"), "1403/01/01");
    await user.type(screen.getByLabelText("تا تاریخ سند (شمسی)"), "1403/12/30");
    await user.click(screen.getByRole("button", { name: "جست‌وجو" }));

    await waitFor(() => {
      expect(client.searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          tags: ["مالی", "قراردادهای کلی"],
          document_date_from: "1403/01/01",
          document_date_to: "1403/12/30",
          date_calendar: "jalali",
          page: 1,
        }),
      );
    });

    // Deterministic pagination: click Next Page on document table
    const nextButtons = screen.getAllByRole("button", { name: "صفحه بعد" });
    await user.click(nextButtons[nextButtons.length - 1]);
    await waitFor(() => {
      expect(client.searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 }),
      );
    });
  });

  it("blocks invalid non-leap Jalali date range with inline Persian alert", async () => {
    const user = userEvent.setup();
    const client = makeMockClient();

    render(<App apiClient={client} initialMe={makeMe("user")} />);
    await screen.findByText("ک-1403-01");

    await user.type(screen.getByLabelText("تا تاریخ سند (شمسی)"), "1402/12/30");
    expect(await screen.findByRole("alert")).toHaveTextContent("تاریخ پایان شمسی نامعتبر است");
  });

  it("handles HTTP 409 VERSION_CONFLICT cleanly inside NewVersionModal carrying expected_version", async () => {
    const user = userEvent.setup();
    const client = makeMockClient();

    render(<App apiClient={client} initialMe={makeMe("user")} />);
    await screen.findByText("ک-1403-01");

    await user.click(screen.getByRole("button", { name: "نسخه جدید" }));
    const fileInput = screen.getByLabelText("فایل نسخه جدید *") as HTMLInputElement;
    const dummyFile = new File(["%PDF-1.7\n%%EOF\n"], "v3.pdf", { type: "application/pdf" });
    await user.upload(fileInput, dummyFile);

    await user.click(screen.getByRole("button", { name: "ثبت نسخه جدید" }));

    await waitFor(() => {
      expect(client.uploadDocumentVersion).toHaveBeenCalledWith(SAMPLE_DOC.id, {
        file: dummyFile,
        expected_version: 2,
      });
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("VERSION_CONFLICT");
    expect(screen.getByRole("button", { name: "بارگذاری مجدد فهرست اسناد" })).toBeInTheDocument();
  });

  it("enforces role-aware navigation across Regular User, Group Admin, and Super Admin views", async () => {
    const user = userEvent.setup();

    // 1. Regular user: only Vault tab visible
    const userClient = makeMockClient();
    const { unmount: unmountUser } = render(
      <App apiClient={userClient} initialMe={makeMe("user")} />,
    );
    expect(screen.getByRole("button", { name: "مخزن اسناد" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "پنل مدیر گروه" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "پنل مدیر ارشد" })).not.toBeInTheDocument();
    unmountUser();

    // 2. Group Admin: Vault + Group Admin panel (view-only members, zero Super Admin tab)
    const gaClient = makeMockClient();
    const { unmount: unmountGa } = render(
      <App apiClient={gaClient} initialMe={makeMe("group_admin")} />,
    );
    expect(screen.getByRole("button", { name: "پنل مدیر گروه" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "پنل مدیر ارشد" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "پنل مدیر گروه" }));
    await user.click(screen.getByRole("button", { name: "اعضای گروه (فقط‌خواندنی)" }));
    expect(await screen.findByText("test_group_admin")).toBeInTheDocument();
    unmountGa();

    // 3. Super Admin: Vault + Super Admin panel
    const saClient = makeMockClient();
    render(<App apiClient={saClient} initialMe={makeMe("super_admin")} />);
    expect(screen.getByRole("button", { name: "پنل مدیر ارشد" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "پنل مدیر ارشد" }));
    expect(await screen.findByText("پنل مدیریت ارشد سامانه (Super Admin)")).toBeInTheDocument();
  });
});
