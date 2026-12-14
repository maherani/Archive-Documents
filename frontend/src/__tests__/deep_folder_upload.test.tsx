import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ApiClientError,
  ArchiveApiClient,
  type DocumentResponse,
  type EffectivePermission,
  type FolderResponse,
  type FolderTreeNodeResponse,
  type MeResponse,
} from "../api/client";
import App from "../App";
import {
  ARCHIVE_TOKEN_STORAGE_KEY,
  clearStoredToken,
  readStoredToken,
  writeStoredToken,
} from "../auth/tokenStorage";
import { UploadDocumentModal } from "../components/DocumentModals";
import { VaultPanelPage } from "../pages/VaultPanelPage";

function makeMe(role: "user" | "super_admin" = "user"): MeResponse {
  return {
    user: {
      id: role === "super_admin" ? "11111111-1111-1111-1111-111111111111" : "22222222-2222-2222-2222-222222222222",
      external_subject: `oidc-${role}`,
      username: role === "super_admin" ? "admin" : "archivist",
      display_name: role === "super_admin" ? "مدیر ارشد سامانه" : "کارشناس بایگانی",
      email: null,
      is_super_admin: role === "super_admin",
      is_active: true,
      created_at: "2026-01-01T08:00:00Z",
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

function makeTreeNode(params: {
  id: string;
  parent_id: string | null;
  name: string;
  depth: number;
  child_count: number;
  path_segments: string[];
  effective_permission: EffectivePermission;
}): FolderTreeNodeResponse {
  return {
    id: params.id,
    parent_id: params.parent_id,
    name: params.name,
    system_tags: params.path_segments.slice(0, -1),
    effective_permission: params.effective_permission,
    created_at: "2026-01-01T08:00:00Z",
    depth: params.depth,
    child_count: params.child_count,
    path_segments: params.path_segments,
  };
}

function toPlainFolder(node: FolderTreeNodeResponse): FolderResponse {
  return {
    id: node.id,
    parent_id: node.parent_id,
    name: node.name,
    system_tags: [...node.system_tags],
    effective_permission: node.effective_permission,
    created_at: node.created_at,
  };
}

const DEEP_FIVE_LEVEL_TREE: FolderTreeNodeResponse[] = [
  makeTreeNode({
    id: "f-l0",
    parent_id: null,
    name: "حوزه مالی",
    depth: 0,
    child_count: 1,
    path_segments: ["حوزه مالی"],
    effective_permission: "WRITE",
  }),
  makeTreeNode({
    id: "f-l1",
    parent_id: "f-l0",
    name: "اداره قراردادها",
    depth: 1,
    child_count: 1,
    path_segments: ["حوزه مالی", "اداره قراردادها"],
    effective_permission: "WRITE",
  }),
  makeTreeNode({
    id: "f-l2",
    parent_id: "f-l1",
    name: "سال ۱۴۰۴",
    depth: 2,
    child_count: 1,
    path_segments: ["حوزه مالی", "اداره قراردادها", "سال ۱۴۰۴"],
    effective_permission: "WRITE",
  }),
  makeTreeNode({
    id: "f-l3",
    parent_id: "f-l2",
    name: "فصل بهار",
    depth: 3,
    child_count: 1,
    path_segments: ["حوزه مالی", "اداره قراردادها", "سال ۱۴۰۴", "فصل بهار"],
    effective_permission: "WRITE",
  }),
  makeTreeNode({
    id: "f-l4",
    parent_id: "f-l3",
    name: "برگ نهایی",
    depth: 4,
    child_count: 0,
    path_segments: ["حوزه مالی", "اداره قراردادها", "سال ۱۴۰۴", "فصل بهار", "برگ نهایی"],
    effective_permission: "WRITE",
  }),
  makeTreeNode({
    id: "legal-root",
    parent_id: null,
    name: "حوزه حقوقی",
    depth: 0,
    child_count: 1,
    path_segments: ["حوزه حقوقی"],
    effective_permission: "WRITE",
  }),
  makeTreeNode({
    id: "legal-leaf",
    parent_id: "legal-root",
    name: "برگ نهایی",
    depth: 1,
    child_count: 0,
    path_segments: ["حوزه حقوقی", "برگ نهایی"],
    effective_permission: "WRITE",
  }),
];

const NESTED_WRITE_UNDER_READ_TREE: FolderTreeNodeResponse[] = [
  makeTreeNode({
    id: "nr-l0",
    parent_id: null,
    name: "بایگانی کل",
    depth: 0,
    child_count: 1,
    path_segments: ["بایگانی کل"],
    effective_permission: "READ",
  }),
  makeTreeNode({
    id: "nr-l1",
    parent_id: "nr-l0",
    name: "واحد بازرگانی",
    depth: 1,
    child_count: 1,
    path_segments: ["بایگانی کل", "واحد بازرگانی"],
    effective_permission: "READ",
  }),
  makeTreeNode({
    id: "nr-l2",
    parent_id: "nr-l1",
    name: "پرونده‌های فعال",
    depth: 2,
    child_count: 1,
    path_segments: ["بایگانی کل", "واحد بازرگانی", "پرونده‌های فعال"],
    effective_permission: "WRITE",
  }),
  makeTreeNode({
    id: "nr-l3",
    parent_id: "nr-l2",
    name: "ضمیمه نهایی",
    depth: 3,
    child_count: 0,
    path_segments: ["بایگانی کل", "واحد بازرگانی", "پرونده‌های فعال", "ضمیمه نهایی"],
    effective_permission: "WRITE",
  }),
  makeTreeNode({
    id: "public-ro",
    parent_id: null,
    name: "بایگانی عمومی",
    depth: 0,
    child_count: 0,
    path_segments: ["بایگانی عمومی"],
    effective_permission: "READ",
  }),
];

const SAMPLE_UPLOADED_DOC: DocumentResponse = {
  id: "doc-deep-1",
  folder_id: "f-l4",
  document_number: "DEEP-1404-01",
  document_date: "2025-04-01",
  document_date_jalali: "1404/01/12",
  document_source: "اداره قراردادها",
  classification_level: "INTERNAL",
  description: null,
  current_version_number: 1,
  latest_version_id: "ver-deep-1",
  system_tags: ["حوزه مالی", "اداره قراردادها", "سال ۱۴۰۴", "فصل بهار", "برگ نهایی"],
  uploaded_by: "22222222-2222-2222-2222-222222222222",
  effective_permission: "WRITE",
  created_at: "2026-01-01T08:00:00Z",
  updated_at: "2026-01-01T08:00:00Z",
};

function makeTreeClient(
  tree: FolderTreeNodeResponse[],
  overrides: Partial<Record<keyof ArchiveApiClient, unknown>> = {},
): ArchiveApiClient {
  const listFolders = vi.fn().mockImplementation(async (params?: { parent_id?: string }) => {
    const parentId = params?.parent_id ?? null;
    const matching = tree.filter((node) => node.parent_id === parentId).map(toPlainFolder);
    return {
      items: matching,
      pagination: {
        page: 1,
        page_size: 20,
        total_items: matching.length,
        total_pages: matching.length > 0 ? 1 : 0,
      },
    };
  });

  return {
    listFolders,
    listUserFolderTree: vi.fn().mockResolvedValue({
      items: tree,
      total_items: tree.length,
    }),
    searchDocuments: vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    }),
    uploadDocument: vi.fn().mockResolvedValue(SAMPLE_UPLOADED_DOC),
    ...overrides,
  } as unknown as ArchiveApiClient;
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

describe("Slice 10 — ArchiveApiClient.listUserFolderTree Contract (T016.1)", () => {
  it("calls GET /api/v1/folders/tree and ?writable_only=true with UI_API and Bearer headers", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ items: DEEP_FIVE_LEVEL_TREE, total_items: 7 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    const api = new ArchiveApiClient({
      baseUrl: "/api/v1",
      getToken: () => "avs_test_token",
    });

    const fullRes = await api.listUserFolderTree();
    expect(fullRes.total_items).toBe(7);
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      "/api/v1/folders/tree",
      expect.objectContaining({
        headers: expect.any(Headers),
      }),
    );
    const firstHeaders = fetchSpy.mock.calls[0][1]?.headers as Headers;
    expect(firstHeaders.get("Authorization")).toBe("Bearer avs_test_token");
    expect(firstHeaders.get("X-Access-Path")).toBe("UI_API");

    await api.listUserFolderTree({ writable_only: true });
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      "/api/v1/folders/tree?writable_only=true",
      expect.any(Object),
    );
  });
});

describe("Slice 10 — Vault Root Deep Upload, Search, Disambiguation & Tree Picker (T016.2)", () => {
  it("supports 5-level full-path select, Persian/Arabic search, empty search guard, duplicate leaf disambiguation, and deepest leaf upload", async () => {
    const user = userEvent.setup();
    const uploadDocument = vi.fn().mockResolvedValue(SAMPLE_UPLOADED_DOC);
    const client = makeTreeClient(DEEP_FIVE_LEVEL_TREE, { uploadDocument });

    render(<App apiClient={client} initialMe={makeMe("user")} />);

    const uploadCta = await screen.findByTestId("vault-primary-upload-cta");
    await user.click(uploadCta);

    const dialog = await screen.findByRole("dialog", { name: "بارگذاری سند جدید" });
    expect(dialog.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(dialog.innerHTML).not.toMatch(/\bbg-white\b|\bbg-indigo-600\b|\bbg-slate-50\b/);

    // Duplicate leaf names ("برگ نهایی") are unambiguously disambiguated by full path in <select>
    const select = within(dialog).getByLabelText("پوشه مقصد *") as HTMLSelectElement;
    const optionTexts = Array.from(select.options).map((o) => o.text);
    expect(optionTexts).toContain("حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ نهایی");
    expect(optionTexts).toContain("حوزه حقوقی / برگ نهایی");

    // Arabic/Persian normalization search ("برگ نهايي" with Arabic ي matches both Persian "برگ نهایی" leaves)
    const searchInput = within(dialog).getByLabelText("جست‌وجو در پوشه‌های مقصد مجاز");
    await user.type(searchInput, "برگ نهايي");

    const tree = within(dialog).getByRole("tree", { name: "درخت پوشه‌های مقصد بارگذاری" });
    expect(within(tree).getAllByRole("button", { name: /برگ نهایی/ })).toHaveLength(2);

    // Narrow specifically to the Finance 5-level branch via "فصل بهار"
    await user.clear(searchInput);
    await user.type(searchInput, "فصل بهار");
    expect(within(tree).getByRole("button", { name: /برگ نهایی/ })).toBeInTheDocument();
    expect(within(tree).queryByRole("button", { name: /حوزه حقوقی/ })).not.toBeInTheDocument();

    // Select deepest leaf L4 from tree picker -> syncs <select> and path preview
    await user.click(within(tree).getByRole("button", { name: /برگ نهایی/ }));
    expect(select.value).toBe("f-l4");
    expect(within(dialog).getByTestId("upload-destination-path-preview")).toHaveTextContent(
      "حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ نهایی",
    );

    // Empty search query shows calm hint without clearing selectedFolderId
    await user.clear(searchInput);
    await user.type(searchInput, "مسیر-ناموجود-xyz");
    expect(within(dialog).getByText("هیچ پوشه قابل نوشتنی با این عبارت یافت نشد.")).toBeInTheDocument();
    expect(select.value).toBe("f-l4");
    await user.click(within(dialog).getByRole("button", { name: "پاک کردن جست‌وجو" }));
    expect(searchInput).toHaveValue("");

    // Submit valid PDF directly into deepest leaf f-l4
    const fileInput = within(dialog).getByLabelText("فایل سند *");
    await user.upload(
      fileInput,
      new File(["%PDF-1.7\n%%EOF\n"], "deep-leaf.pdf", { type: "application/pdf" }),
    );
    await user.type(within(dialog).getByLabelText("شماره سند *"), "DEEP-1404-01");
    await user.type(within(dialog).getByLabelText("مرجع / مبدا سند *"), "اداره قراردادها");
    await user.click(within(dialog).getByRole("button", { name: "ثبت و بارگذاری" }));

    await waitFor(() => {
      expect(uploadDocument).toHaveBeenCalledWith(
        expect.objectContaining({
          folder_id: "f-l4",
          document_number: "DEEP-1404-01",
          document_source: "اداره قراردادها",
        }),
      );
    });
  });
});

describe("Slice 10 — Nested WRITE Under READ-Only Ancestors & Read-Only User Guard (T016.3)", () => {
  it("unlocks Vault Root upload when WRITE starts below READ roots, renders READ ancestors non-selectable, and keeps strictly READ users read-only", async () => {
    const user = userEvent.setup();
    const uploadDocument = vi.fn().mockResolvedValue({ ...SAMPLE_UPLOADED_DOC, folder_id: "nr-l3" });
    const client = makeTreeClient(NESTED_WRITE_UNDER_READ_TREE, { uploadDocument });

    const { unmount } = render(<App apiClient={client} initialMe={makeMe("user")} />);

    // Layer-1 listFolders returned only READ folders, yet listUserFolderTree unlocks root upload!
    const uploadCta = await screen.findByTestId("vault-primary-upload-cta");
    expect(uploadCta).toBeEnabled();
    await user.click(uploadCta);

    const dialog = await screen.findByRole("dialog", { name: "بارگذاری سند جدید" });
    const select = within(dialog).getByLabelText("پوشه مقصد *") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["nr-l2", "nr-l3"]);
    expect(Array.from(select.options).map((o) => o.text)).toEqual([
      "بایگانی کل / واحد بازرگانی / پرونده‌های فعال",
      "بایگانی کل / واحد بازرگانی / پرونده‌های فعال / ضمیمه نهایی",
    ]);

    // READ ancestors render strictly as muted non-selectable context; unrelated READ branch is pruned
    const tree = within(dialog).getByRole("tree", { name: "درخت پوشه‌های مقصد بارگذاری" });
    expect(within(tree).getByTestId("upload-readonly-ancestor-nr-l0")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(within(tree).getByTestId("upload-readonly-ancestor-nr-l1")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(within(tree).queryByText("بایگانی عمومی")).not.toBeInTheDocument();

    // Select deepest nested WRITE leaf nr-l3 and submit
    await user.click(within(tree).getByRole("button", { name: /ضمیمه نهایی/ }));
    expect(select.value).toBe("nr-l3");
    await user.upload(
      within(dialog).getByLabelText("فایل سند *"),
      new File(["%PDF-1.7\n%%EOF\n"], "nested-write.pdf", { type: "application/pdf" }),
    );
    await user.type(within(dialog).getByLabelText("شماره سند *"), "NW-1404-02");
    await user.type(within(dialog).getByLabelText("مرجع / مبدا سند *"), "واحد بازرگانی");
    await user.click(within(dialog).getByRole("button", { name: "ثبت و بارگذاری" }));

    await waitFor(() => {
      expect(uploadDocument).toHaveBeenCalledWith(expect.objectContaining({ folder_id: "nr-l3" }));
    });
    unmount();

    // Strictly READ-only user across all depths still sees zero upload CTA + read-only indicator
    const readOnlyTree = NESTED_WRITE_UNDER_READ_TREE.map((node) => ({
      ...node,
      effective_permission: "READ" as const,
    }));
    const roClient = makeTreeClient(readOnlyTree);
    render(<App apiClient={roClient} initialMe={makeMe("user")} />);

    await waitFor(() => expect(roClient.listUserFolderTree).toHaveBeenCalled());
    expect(screen.queryByTestId("vault-primary-upload-cta")).not.toBeInTheDocument();
    expect(screen.getByTestId("vault-readonly-indicator")).toBeInTheDocument();
  });
});

describe("Slice 10 — Direct Current-Folder Upload & Opt-In Destination Switcher (T016.4)", () => {
  it("shows fixed full path of current folder without destination picker and uploads directly, with opt-in non-orange destination switch", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    const { unmount } = render(
      <UploadDocumentModal
        folderId="f-l4"
        folderName="حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ نهایی"
        writableFolders={DEEP_FIVE_LEVEL_TREE}
        authorizedFolderTree={DEEP_FIVE_LEVEL_TREE}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "بارگذاری سند جدید" });
    // Direct current-folder mode: fixed badge displays full path, NO destination selector rendered
    expect(within(dialog).getByTestId("upload-fixed-folder-badge")).toHaveTextContent(
      "حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ نهایی",
    );
    expect(within(dialog).queryByLabelText("پوشه مقصد *")).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("tree", { name: "درخت پوشه‌های مقصد بارگذاری" }),
    ).not.toBeInTheDocument();

    // Direct upload without re-selecting path targets current folder f-l4 immediately
    await user.upload(
      within(dialog).getByLabelText("فایل سند *"),
      new File(["%PDF-1.7\n%%EOF\n"], "direct-current.pdf", { type: "application/pdf" }),
    );
    await user.type(within(dialog).getByLabelText("شماره سند *"), "CUR-1404-10");
    await user.type(within(dialog).getByLabelText("مرجع / مبدا سند *"), "مالی");
    await user.click(within(dialog).getByRole("button", { name: "ثبت و بارگذاری" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ folder_id: "f-l4" }));
    });
    unmount();

    // Opt-in switch from active folder f-l1 -> choose another destination -> snap back to fixed current folder
    const onSubmit2 = vi.fn().mockResolvedValue(undefined);
    render(
      <UploadDocumentModal
        folderId="f-l1"
        folderName="حوزه مالی / اداره قراردادها"
        writableFolders={DEEP_FIVE_LEVEL_TREE}
        authorizedFolderTree={DEEP_FIVE_LEVEL_TREE}
        onClose={vi.fn()}
        onSubmit={onSubmit2}
      />,
    );

    const dialog2 = screen.getByRole("dialog", { name: "بارگذاری سند جدید" });
    const switchBtn = within(dialog2).getByRole("button", { name: "انتخاب مقصد دیگر" });
    expect(switchBtn).not.toHaveClass("vault-cta-orange");
    expect(dialog2.querySelectorAll(".vault-cta-orange")).toHaveLength(1);

    await user.click(switchBtn);
    expect(within(dialog2).getByLabelText("پوشه مقصد *")).toBeInTheDocument();
    expect(dialog2.querySelectorAll(".vault-cta-orange")).toHaveLength(1);

    const returnBtn = within(dialog2).getByRole("button", { name: "بازگشت به پوشه جاری" });
    expect(returnBtn).not.toHaveClass("vault-cta-orange");
    await user.click(returnBtn);
    expect(within(dialog2).queryByLabelText("پوشه مقصد *")).not.toBeInTheDocument();
    expect(within(dialog2).getByTestId("upload-fixed-folder-badge")).toHaveTextContent(
      "حوزه مالی / اداره قراردادها",
    );
  });
});

describe("Slice 10 — Expandable SidebarNav & MobileNavDrawer Deep Trees + Breadcrumbs + Refresh (T016.5)", () => {
  it("expands/collapses desktop sidebar and mobile drawer trees, reconstructs 5-segment breadcrumb on deep click, and scopes direct upload to clicked leaf", async () => {
    const user = userEvent.setup();
    const client = makeTreeClient(DEEP_FIVE_LEVEL_TREE);

    render(<App apiClient={client} initialMe={makeMe("user")} />);

    const sidebar = screen.getByTestId("sidebar-nav");
    await within(sidebar).findByTitle(
      "حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ نهایی",
    );

    // Collapse root L0 ("حوزه مالی") -> nested descendants disappear; re-expand -> reappear
    const collapseBtns = within(sidebar).getAllByRole("button", { name: "بستن زیرپوشه‌ها" });
    await user.click(collapseBtns[0]);
    expect(within(sidebar).queryByRole("button", { name: /فصل بهار/ })).not.toBeInTheDocument();

    const expandBtn = within(sidebar).getByRole("button", { name: "باز کردن زیرپوشه‌ها" });
    await user.click(expandBtn);
    expect(within(sidebar).getByRole("button", { name: /فصل بهار/ })).toBeInTheDocument();

    // Click deepest leaf L4 directly in SidebarNav -> reconstructs full 5-segment breadcrumb
    const financeLeafBtn = within(sidebar).getByTitle(
      "حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ نهایی",
    );
    await user.click(financeLeafBtn);

    await waitFor(() => {
      const breadcrumb = screen.getByTestId("topbar-breadcrumb");
      expect(breadcrumb).toHaveTextContent("ریشه پوشه‌های مجاز");
      expect(breadcrumb).toHaveTextContent("حوزه مالی");
      expect(breadcrumb).toHaveTextContent("اداره قراردادها");
      expect(breadcrumb).toHaveTextContent("سال ۱۴۰۴");
      expect(breadcrumb).toHaveTextContent("فصل بهار");
      expect(breadcrumb).toHaveTextContent("برگ نهایی");
      expect(client.searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({ folder_id: "f-l4" }),
      );
    });

    // Clicking "+ بارگذاری سند" opens fixed direct-upload modal scoped directly to L4!
    await user.click(screen.getByTestId("vault-primary-upload-cta"));
    const uploadDialog = await screen.findByRole("dialog", { name: "بارگذاری سند جدید" });
    expect(within(uploadDialog).getByTestId("upload-fixed-folder-badge")).toHaveTextContent(
      "حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ نهایی",
    );
    expect(within(uploadDialog).queryByLabelText("پوشه مقصد *")).not.toBeInTheDocument();
    await user.click(within(uploadDialog).getByRole("button", { name: "انصراف" }));

    // Open MobileNavDrawer, toggle tree collapse WITHOUT closing drawer, then click legal leaf
    await user.click(screen.getByRole("button", { name: "باز کردن منوی ناوبری" }));
    const mobileDrawer = await screen.findByTestId("mobile-nav-drawer");
    const mobileCollapseBtns = within(mobileDrawer).getAllByRole("button", {
      name: "بستن زیرپوشه‌ها",
    });
    await user.click(mobileCollapseBtns[0]);
    // Drawer stays open while toggling folder tree expansion
    expect(screen.getByTestId("mobile-nav-drawer")).toBeInTheDocument();

    const legalLeafMobileBtn = within(mobileDrawer).getByTitle("حوزه حقوقی / برگ نهایی");
    await user.click(legalLeafMobileBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("mobile-nav-drawer")).not.toBeInTheDocument();
      const breadcrumb = screen.getByTestId("topbar-breadcrumb");
      expect(breadcrumb).toHaveTextContent("حوزه حقوقی");
      expect(breadcrumb).toHaveTextContent("برگ نهایی");
    });
  });

  it("refreshes listUserFolderTree after SUPER_ADMIN creates a contextual subfolder in VaultPanelPage", async () => {
    const user = userEvent.setup();
    const listUserFolderTree = vi.fn().mockResolvedValue({
      items: DEEP_FIVE_LEVEL_TREE,
      total_items: DEEP_FIVE_LEVEL_TREE.length,
    });
    const createFolderDirect = vi.fn().mockResolvedValue({
      id: "new-sub",
      parent_id: null,
      name: "پوشه جدید",
      system_tags: [],
      effective_permission: "ADMIN",
      created_at: "2026-01-02T08:00:00Z",
    });

    const client = makeTreeClient(DEEP_FIVE_LEVEL_TREE, {
      listUserFolderTree,
      createFolderDirect,
    });

    render(<VaultPanelPage client={client} me={makeMe("super_admin")} />);
    await waitFor(() => expect(listUserFolderTree).toHaveBeenCalledTimes(1));

    await user.click(await screen.findByRole("button", { name: "+ ایجاد پوشه" }));
    const modal = await screen.findByRole("dialog", { name: "ایجاد پوشه جدید" });
    await user.type(within(modal).getByLabelText("نام پوشه *"), "پوشه جدید");
    await user.click(within(modal).getByRole("button", { name: "ایجاد پوشه" }));

    await waitFor(() => {
      expect(createFolderDirect).toHaveBeenCalledWith({ name: "پوشه جدید", parent_id: null });
      expect(listUserFolderTree).toHaveBeenCalledTimes(2);
    });
  });
});

describe("Slice 10 — Error Resilience (403/404/503) & 401 Dual-Storage Clearing (T016.6)", () => {
  it("preserves deep destination selection and inputs on 403, 404, and 503 AUDIT_UNAVAILABLE errors", async () => {
    const user = userEvent.setup();
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({ status: 403, code: "FORBIDDEN", message: "Forbidden" }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({ status: 404, code: "NOT_FOUND", message: "Not found" }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 503,
          code: "AUDIT_UNAVAILABLE",
          message: "Audit DB down",
        }),
      );

    render(
      <UploadDocumentModal
        writableFolders={DEEP_FIVE_LEVEL_TREE}
        authorizedFolderTree={DEEP_FIVE_LEVEL_TREE}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "بارگذاری سند جدید" });
    const select = within(dialog).getByLabelText("پوشه مقصد *") as HTMLSelectElement;
    await user.selectOptions(select, "f-l4");
    await user.upload(
      within(dialog).getByLabelText("فایل سند *"),
      new File(["%PDF-1.7\n%%EOF\n"], "resilient.pdf", { type: "application/pdf" }),
    );
    await user.type(within(dialog).getByLabelText("شماره سند *"), "ERR-1404-99");
    await user.type(within(dialog).getByLabelText("مرجع / مبدا سند *"), "مدیریت");

    const submitBtn = within(dialog).getByRole("button", { name: "ثبت و بارگذاری" });

    // 403
    await user.click(submitBtn);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "شما مجوز انجام این عملیات را ندارید.",
    );
    expect(select.value).toBe("f-l4");
    expect(within(dialog).getByLabelText("شماره سند *")).toHaveValue("ERR-1404-99");

    // 404
    await user.click(submitBtn);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "منبع درخواستی یافت نشد یا در محدوده دسترسی شما نیست.",
    );
    expect(select.value).toBe("f-l4");

    // 503 AUDIT_UNAVAILABLE
    await user.click(submitBtn);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Fail-Closed");
    expect(select.value).toBe("f-l4");
  });

  it("clears both sessionStorage and localStorage on HTTP 401 from listUserFolderTree", async () => {
    writeStoredToken("active-session-token", false);
    window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, "stale-local-token");

    const client = makeTreeClient(DEEP_FIVE_LEVEL_TREE, {
      listUserFolderTree: vi.fn().mockRejectedValue(
        new ApiClientError({
          status: 401,
          code: "UNAUTHORIZED",
          message: "Session expired",
        }),
      ),
    });

    render(<App apiClient={client} initialMe={makeMe("user")} />);

    await waitFor(() => {
      expect(readStoredToken().token).toBe("");
      expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
      expect(screen.getByRole("button", { name: "ورود به سامانه" })).toBeInTheDocument();
    });
  });
});
