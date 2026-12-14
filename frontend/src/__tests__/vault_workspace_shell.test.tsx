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
  type FolderResponse,
  type MeResponse,
} from "../api/client";
import App from "../App";
import {
  ARCHIVE_TOKEN_STORAGE_KEY,
  clearStoredToken,
  readStoredToken,
  writeStoredToken,
} from "../auth/tokenStorage";
import { SIDEBAR_COLLAPSED_STORAGE_KEY } from "../components/AppShell";
import { useIsMobileViewport } from "../hooks/useMediaQuery";
import { computeUploadCapability } from "../utils/vaultPermissions";

type Persona = "user" | "group_admin" | "super_admin" | "dual_role";

function makeMe(persona: Persona): MeResponse {
  const isSuper = persona === "super_admin" || persona === "dual_role";
  const isGroup = persona === "group_admin" || persona === "dual_role";
  return {
    user: {
      id: "44444444-4444-4444-4444-444444444444",
      external_subject: `oidc-${persona}`,
      username: `user_${persona}`,
      display_name:
        persona === "dual_role"
          ? "مدیر ارشد و گروه مالی"
          : persona === "super_admin"
            ? "مدیر ارشد سامانه"
            : persona === "group_admin"
              ? "مدیر گروه مالی"
              : "کاربر مجاز مالی",
      email: null,
      is_super_admin: isSuper,
      is_active: true,
      created_at: "2025-03-20T07:00:00Z",
    },
    groups: [
      {
        id: "55555555-5555-5555-5555-555555555555",
        name: "گروه مالی",
        is_group_admin: isGroup,
      },
    ],
    administered_group_ids: isGroup
      ? ["55555555-5555-5555-5555-555555555555"]
      : [],
  };
}

function makeMockClient(
  overrides?: Partial<ArchiveApiClient>,
): ArchiveApiClient {
  const base = {
    getMe: vi.fn().mockResolvedValue(makeMe("user")),
    listFolders: vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    }),
    searchDocuments: vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    }),
    ...overrides,
  };
  return base as unknown as ArchiveApiClient;
}

const MobileProbe: React.FC = () => {
  const isMobile = useIsMobileViewport();
  return <div data-testid="mobile-probe">{isMobile ? "mobile" : "desktop"}</div>;
};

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

describe("Slice 2 — US1: Dark Authenticated App Shell, Collapsible Sidebar & Role-Aware Navigation", () => {
  it("renders native Persian RTL dark canvas (#090B0F), BrandLogoSlot in sidebar, active orange rail bar, and 60px top header bar", async () => {
    const client = makeMockClient();
    const { container } = render(
      <App apiClient={client} initialMe={makeMe("user")} />,
    );

    await waitFor(() => {
      expect(client.listFolders).toHaveBeenCalledTimes(1);
      expect(client.searchDocuments).toHaveBeenCalledTimes(1);
    });

    const rootWrapper = container.firstElementChild;
    expect(rootWrapper).toHaveAttribute("dir", "rtl");
    expect(rootWrapper).toHaveAttribute("lang", "fa");
    expect(rootWrapper).toHaveClass("bg-[var(--vault-workspace-canvas)]");

    const sidebar = screen.getByTestId("sidebar-nav");
    expect(sidebar).toHaveClass("w-[256px]", "bg-[var(--vault-surface-primary)]");
    expect(sidebar).toHaveAttribute("data-collapsed", "false");

    const sidebarLogo = within(sidebar).getByTestId("brand-logo-slot");
    expect(sidebarLogo).toHaveAttribute("data-logo-size", "sidebar");
    expect(sidebarLogo).toHaveClass("h-9", "w-9");
    expect(within(sidebar).getByText("سامانه آرشیو اسناد")).toBeInTheDocument();

    const vaultNavBtn = within(sidebar).getByRole("button", { name: "مخزن اسناد" });
    expect(vaultNavBtn).toHaveAttribute("aria-current", "page");
    expect(vaultNavBtn).toHaveClass("bg-[var(--vault-accent-orange-tint-10)]");
    const activeBar = within(vaultNavBtn).getByTestId("sidebar-active-indicator");
    expect(activeBar).toHaveClass("w-[3px]", "bg-[#F26513]");

    const header = container.querySelector("header");
    expect(header).not.toBeNull();
    expect(header).toHaveClass("h-[60px]", "bg-[var(--vault-surface-primary)]");
    expect(screen.getByTestId("topbar-breadcrumb")).toHaveTextContent(
      "ریشه پوشه‌های مجاز",
    );
    expect(screen.getByLabelText("جست‌وجوی سریع اسناد")).toBeInTheDocument();
    expect(screen.getByText("Ctrl+K")).toBeInTheDocument();
    expect(screen.getByText("کاربر مجاز مالی")).toBeInTheDocument();
    expect(screen.getByTestId("topbar-role-badge")).toHaveTextContent("کاربر مجاز");
    expect(screen.getByRole("button", { name: "خروج" })).toBeInTheDocument();
  });

  it("toggles desktop sidebar cleanly between 256px expanded and 72px collapsed rail with Persian labels and persisted state", async () => {
    const user = userEvent.setup();
    const client = makeMockClient();
    render(<App apiClient={client} initialMe={makeMe("super_admin")} />);

    const sidebar = screen.getByTestId("sidebar-nav");
    expect(sidebar).toHaveClass("w-[256px]");
    expect(sidebar).toHaveAttribute("data-collapsed", "false");

    const collapseBtn = screen.getByRole("button", { name: "جمع کردن نوار کناری" });
    expect(collapseBtn).toHaveAttribute("aria-expanded", "true");

    await user.click(collapseBtn);

    expect(sidebar).toHaveClass("w-[72px]");
    expect(sidebar).toHaveAttribute("data-collapsed", "true");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY)).toBe("true");

    // Accessible navigation labels remain intact in 72px icon rail mode
    expect(
      within(sidebar).getByRole("button", { name: "مخزن اسناد" }),
    ).toBeInTheDocument();
    expect(
      within(sidebar).getByRole("button", { name: "پنل مدیر ارشد" }),
    ).toBeInTheDocument();

    const expandBtn = screen.getByRole("button", { name: "باز کردن نوار کناری" });
    expect(expandBtn).toHaveAttribute("aria-expanded", "false");

    await user.click(expandBtn);

    expect(sidebar).toHaveClass("w-[256px]");
    expect(sidebar).toHaveAttribute("data-collapsed", "false");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY)).toBe("false");
  });

  it("enforces exact RBAC sidebar visibility across Regular User, Group Admin, Super Admin, and Dual-Role personas", async () => {
    // 1. Regular User: 0 admin links and 0 RBAC dividers
    const regularClient = makeMockClient();
    const { unmount: unmountRegular } = render(
      <App apiClient={regularClient} initialMe={makeMe("user")} />,
    );
    await waitFor(() => expect(regularClient.searchDocuments).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "مخزن اسناد" })).toBeInTheDocument();
    expect(screen.queryByTestId("sidebar-rbac-divider")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "پنل مدیر گروه" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "پنل مدیر ارشد" }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("topbar-role-badge")).toHaveTextContent("کاربر مجاز");
    unmountRegular();

    // 2. Group Admin: 1 divider + Group Admin only
    const gaClient = makeMockClient();
    const { unmount: unmountGroupAdmin } = render(
      <App apiClient={gaClient} initialMe={makeMe("group_admin")} />,
    );
    await waitFor(() => expect(gaClient.searchDocuments).toHaveBeenCalled());
    expect(screen.getAllByTestId("sidebar-rbac-divider")).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "پنل مدیر گروه" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "پنل مدیر ارشد" }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("topbar-role-badge")).toHaveTextContent("مدیر گروه");
    unmountGroupAdmin();

    // 3. Super Admin (no administered groups): 1 divider + Super Admin only
    const saClient = makeMockClient();
    const { unmount: unmountSuperAdmin } = render(
      <App apiClient={saClient} initialMe={makeMe("super_admin")} />,
    );
    await waitFor(() => expect(saClient.searchDocuments).toHaveBeenCalled());
    expect(screen.getAllByTestId("sidebar-rbac-divider")).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: "پنل مدیر گروه" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "پنل مدیر ارشد" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("topbar-role-badge")).toHaveTextContent("مدیر ارشد");
    unmountSuperAdmin();

    // 4. Dual-Role (Super Admin + Group Admin): single divider + both links + primary badge «مدیر ارشد»
    const dualClient = makeMockClient();
    render(<App apiClient={dualClient} initialMe={makeMe("dual_role")} />);
    await waitFor(() => expect(dualClient.searchDocuments).toHaveBeenCalled());
    expect(screen.getAllByTestId("sidebar-rbac-divider")).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "پنل مدیر گروه" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "پنل مدیر ارشد" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("topbar-role-badge")).toHaveTextContent("مدیر ارشد");
  });

  it("clears both sessionStorage and localStorage on top-bar Sign-Out and returns to dark LoginPage", async () => {
    const user = userEvent.setup();
    writeStoredToken("active-session-jwt", false);
    window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, "stale-local-jwt");

    const { container } = render(
      <App apiClient={makeMockClient()} initialMe={makeMe("user")} />,
    );

    await user.click(screen.getByRole("button", { name: "خروج" }));

    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(readStoredToken()).toEqual({ token: "", persistence: "none" });
    expect(container.querySelector("header")).toBeNull();
    expect(container.firstElementChild).toHaveClass("bg-[var(--vault-bg-canvas)]");
    expect(
      screen.getByRole("heading", { name: "ورود به سامانه بایگانی اسناد سازمانی" }),
    ).toBeInTheDocument();
  });

  it("clears stored credentials from both tiers and shows safe Persian alert on LoginPage when workspace receives HTTP 401", async () => {
    const secretToken = "expired-workspace-secret-jwt-999";
    window.sessionStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, secretToken);
    window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, secretToken);

    const client = makeMockClient({
      searchDocuments: vi.fn().mockRejectedValue(
        new ApiClientError({
          status: 401,
          code: "UNAUTHORIZED",
          message: "Session expired",
        }),
      ),
    });

    const { container } = render(
      <App apiClient={client} initialMe={makeMe("user")} />,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "ورود به سامانه بایگانی اسناد سازمانی" }),
      ).toBeInTheDocument();
    });

    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(readStoredToken()).toEqual({ token: "", persistence: "none" });
    expect(container.firstElementChild).toHaveClass("bg-[var(--vault-bg-canvas)]");

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("احراز هویت نامعتبر یا منقضی است");
    expect(alert.textContent).not.toContain(secretToken);
  });

  it("handles missing window.matchMedia safely in jsdom with desktop fallback and evaluates FR-007 upload capability cleanly", () => {
    // 1. Safe fallback when matchMedia is unavailable
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: undefined,
    });
    try {
      render(<MobileProbe />);
      expect(screen.getByTestId("mobile-probe")).toHaveTextContent("desktop");
    } finally {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        configurable: true,
        value: originalMatchMedia,
      });
    }

    // 2. Pure FR-007 inherited write-permission evaluation
    const readFolder: FolderResponse = {
      id: "folder-read",
      parent_id: null,
      name: "بایگانی عمومی",
      system_tags: [],
      effective_permission: "READ",
      created_at: "2025-03-20T08:00:00Z",
    };
    const writeFolder: FolderResponse = {
      id: "folder-write",
      parent_id: null,
      name: "مالی",
      system_tags: [],
      effective_permission: "WRITE",
      created_at: "2025-03-20T08:00:00Z",
    };
    const inheritedChild: FolderResponse = {
      id: "folder-child",
      parent_id: writeFolder.id,
      name: "قراردادها",
      system_tags: ["مالی"],
      effective_permission: "READ",
      created_at: "2025-03-20T08:00:00Z",
    };

    expect(
      computeUploadCapability({
        activeFolder: null,
        breadcrumbs: [],
        writableFoldersCatalog: [readFolder],
      }),
    ).toEqual({
      canUpload: false,
      mode: "read_only",
      targetFolder: null,
      selectableFolders: [],
    });

    expect(
      computeUploadCapability({
        activeFolder: null,
        breadcrumbs: [],
        writableFoldersCatalog: [readFolder, writeFolder, writeFolder],
      }),
    ).toEqual({
      canUpload: true,
      mode: "select_folder",
      targetFolder: null,
      selectableFolders: [writeFolder],
    });

    expect(
      computeUploadCapability({
        activeFolder: inheritedChild,
        breadcrumbs: [writeFolder, inheritedChild],
        writableFoldersCatalog: [writeFolder],
      }),
    ).toEqual({
      canUpload: true,
      mode: "active_folder",
      targetFolder: inheritedChild,
      selectableFolders: [inheritedChild],
    });

    expect(
      computeUploadCapability({
        activeFolder: readFolder,
        breadcrumbs: [readFolder],
        writableFoldersCatalog: [writeFolder],
      }),
    ).toEqual({
      canUpload: false,
      mode: "read_only",
      targetFolder: null,
      selectableFolders: [],
    });
  });
});

function makeDoc(overrides?: Partial<DocumentResponse>): DocumentResponse {
  return {
    id: "doc-1",
    folder_id: "folder-write",
    document_number: "DOC-1403-101",
    document_date: "2025-03-20",
    document_date_jalali: "1403/12/30",
    document_source: "واحد حسابداری",
    classification_level: "INTERNAL",
    description: "سند نمونه مالی",
    current_version_number: 2,
    latest_version_id: "ver-2",
    system_tags: ["مالی", "قراردادها"],
    uploaded_by: "44444444-4444-4444-4444-444444444444",
    effective_permission: "WRITE",
    created_at: "2025-03-20T09:00:00Z",
    updated_at: "2025-03-20T09:00:00Z",
    ...overrides,
  };
}

describe("Slice 2 — US2: Toolbar Segmented Pills, Ctrl+K Unified Search, Folder Breadcrumbs & FR-007 CTA", () => {
  it("focuses centered top-bar search on Ctrl+K / Cmd+K unless a modal dialog is open, and dispatches field-switched queries", async () => {
    const user = userEvent.setup();
    const client = makeMockClient();
    render(<App apiClient={client} initialMe={makeMe("user")} />);

    await waitFor(() => expect(client.searchDocuments).toHaveBeenCalledTimes(1));

    const quickInput = screen.getByLabelText("جست‌وجوی سریع اسناد") as HTMLInputElement;
    expect(quickInput).not.toHaveFocus();

    // Ctrl+K moves focus to top-bar search
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(quickInput).toHaveFocus();

    // Unified free-text search dispatches `q` without mutating legacy filter fields
    expect(screen.queryByLabelText("فیلد جست‌وجوی سریع")).not.toBeInTheDocument();
    await user.type(quickInput, "DOC-99{Enter}");
    await waitFor(() => {
      expect(client.searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: "DOC-99",
          document_number: "",
          page: 1,
        }),
      );
    });

    // Cmd+K also focuses input after blur
    quickInput.blur();
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(quickInput).toHaveFocus();

    // Free-text query dispatches unified `q` without any field selector
    expect(screen.queryByLabelText("فیلد جست‌وجوی سریع")).not.toBeInTheDocument();
    await user.clear(quickInput);
    await user.type(quickInput, "اداره کل مالی{Enter}");
    await waitFor(() => {
      expect(client.searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: "اداره کل مالی",
          document_number: "",
          document_source: "",
          description: "",
          tags: [],
          page: 1,
        }),
      );
    });

    // `+`-combined expression dispatches unified `q` intact without mutating legacy filters
    await user.clear(quickInput);
    await user.type(quickInput, "  بانک   +  مسکن  {Enter}");
    await waitFor(() => {
      expect(client.searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: "بانک   +  مسکن",
          document_number: "",
          document_source: "",
          description: "",
          tags: [],
          page: 1,
        }),
      );
    });

    // Empty / `+`-only input clears unified `q` condition cleanly without error
    await user.clear(quickInput);
    await user.type(quickInput, "+ +{Enter}");
    await waitFor(() => {
      expect(client.searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: undefined,
          page: 1,
        }),
      );
    });

    // When an active modal dialog is open, Ctrl+K MUST NOT hijack focus
    quickInput.blur();
    const modal = document.createElement("div");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);
    try {
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
      expect(quickInput).not.toHaveFocus();
    } finally {
      modal.remove();
    }
  });

  it("dispatches exact classification_level values on Segmented Pill click and discards stale out-of-order responses", async () => {
    const user = userEvent.setup();
    let resolveSlowConfidential!: (value: {
      items: DocumentResponse[];
      pagination: { page: number; page_size: number; total_items: number; total_pages: number };
    }) => void;

    const searchDocuments = vi.fn().mockImplementation((params?: { classification_level?: string }) => {
      if (params?.classification_level === "CONFIDENTIAL") {
        return new Promise((resolve) => {
          resolveSlowConfidential = resolve;
        });
      }
      if (params?.classification_level === "RESTRICTED") {
        return Promise.resolve({
          items: [makeDoc({ id: "doc-restricted", document_number: "RES-1403-99", classification_level: "RESTRICTED" })],
          pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
        });
      }
      return Promise.resolve({
        items: [makeDoc({ id: "doc-initial", document_number: "INIT-1403-01" })],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      });
    });

    const client = makeMockClient({ searchDocuments });
    render(<App apiClient={client} initialMe={makeMe("user")} />);
    expect(await screen.findByText("INIT-1403-01")).toBeInTheDocument();

    const tablist = screen.getByRole("tablist", { name: "فیلتر سطح طبقه‌بندی اسناد" });

    // Click PUBLIC then INTERNAL
    await user.click(within(tablist).getByRole("tab", { name: "عادی" }));
    await waitFor(() =>
      expect(searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({ classification_level: "PUBLIC", page: 1 }),
      ),
    );

    await user.click(within(tablist).getByRole("tab", { name: "داخلی" }));
    await waitFor(() =>
      expect(searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({ classification_level: "INTERNAL", page: 1 }),
      ),
    );

    // Click CONFIDENTIAL (slow in-flight), then rapidly click RESTRICTED (fast)
    await user.click(within(tablist).getByRole("tab", { name: "محرمانه" }));
    await user.click(within(tablist).getByRole("tab", { name: "خیلی محرمانه" }));
    expect(await screen.findByText("RES-1403-99")).toBeInTheDocument();

    // Now resolve the older CONFIDENTIAL response — monotonic guard must discard it!
    resolveSlowConfidential({
      items: [makeDoc({ id: "doc-stale", document_number: "STALE-CONF-00", classification_level: "CONFIDENTIAL" })],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    });

    await waitFor(() => {
      expect(screen.getByText("RES-1403-99")).toBeInTheDocument();
      expect(screen.queryByText("STALE-CONF-00")).not.toBeInTheDocument();
    });

    // Click «همه اسناد» -> classification_level ""
    await user.click(within(tablist).getByRole("tab", { name: "همه اسناد" }));
    await waitFor(() =>
      expect(searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({ classification_level: "", page: 1 }),
      ),
    );
  });

  it("updates clickable top-bar breadcrumbs on folder entry and enforces FR-007 single orange CTA across all permission states", async () => {
    const user = userEvent.setup();

    const writeRootFolder: FolderResponse = {
      id: "folder-write-root",
      parent_id: null,
      name: "مالی",
      system_tags: [],
      effective_permission: "WRITE",
      created_at: "2025-03-20T08:00:00Z",
    };
    const readRootFolder: FolderResponse = {
      id: "folder-read-root",
      parent_id: null,
      name: "بایگانی عمومی",
      system_tags: [],
      effective_permission: "READ",
      created_at: "2025-03-20T08:00:00Z",
    };
    const inheritedSubfolder: FolderResponse = {
      id: "folder-inherited-sub",
      parent_id: writeRootFolder.id,
      name: "قراردادهای ۱۴۰۳",
      system_tags: ["مالی"],
      effective_permission: "READ",
      created_at: "2025-03-20T08:00:00Z",
    };

    const listFolders = vi.fn().mockImplementation((params?: { parent_id?: string }) => {
      if (params?.parent_id === writeRootFolder.id) {
        return Promise.resolve({
          items: [inheritedSubfolder],
          pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
        });
      }
      if (params?.parent_id === inheritedSubfolder.id || params?.parent_id === readRootFolder.id) {
        return Promise.resolve({
          items: [],
          pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
        });
      }
      return Promise.resolve({
        items: [writeRootFolder, readRootFolder],
        pagination: { page: 1, page_size: 20, total_items: 2, total_pages: 1 },
      });
    });

    const client = makeMockClient({ listFolders });
    const { container, unmount } = render(
      <App apiClient={client} initialMe={makeMe("user")} />,
    );

    // 1. At vault root with >= 1 writable folder: single orange CTA is active & enabled
    await waitFor(() => {
      expect(screen.getByTestId("vault-primary-upload-cta")).toBeEnabled();
    });
    expect(container.querySelectorAll('[data-primary-cta="true"]')).toHaveLength(1);
    expect(container.querySelectorAll(".vault-cta-orange")).toHaveLength(1);

    // 2. Navigate into writable folder «مالی» -> breadcrumb updates & searchDocuments scopes to folder_id
    const folderSection = screen.getByLabelText("مرورگر پوشه‌های مجاز");
    await user.click(within(folderSection).getByRole("button", { name: "مالی" }));

    await waitFor(() => {
      expect(screen.getByTestId("topbar-breadcrumb")).toHaveTextContent("ریشه پوشه‌های مجاز");
      expect(screen.getByTestId("topbar-breadcrumb")).toHaveTextContent("مالی");
      expect(client.searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({ folder_id: writeRootFolder.id }),
      );
    });
    expect(screen.getByTestId("vault-primary-upload-cta")).toBeEnabled();

    // 3. Navigate into descendant subfolder inheriting write permission from ancestor «مالی»
    await user.click(
      within(screen.getByLabelText("مرورگر پوشه‌های مجاز")).getByRole("button", {
        name: "قراردادهای ۱۴۰۳",
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("topbar-breadcrumb")).toHaveTextContent("قراردادهای ۱۴۰۳");
      expect(client.searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({ folder_id: inheritedSubfolder.id }),
      );
    });
    expect(screen.getByTestId("vault-primary-upload-cta")).toBeEnabled();

    // 4. Click root breadcrumb to navigate back, then enter strictly READ-only folder
    await user.click(
      within(screen.getByTestId("topbar-breadcrumb")).getByRole("button", {
        name: "ریشه پوشه‌های مجاز",
      }),
    );
    await waitFor(() => {
      expect(
        within(screen.getByLabelText("مرورگر پوشه‌های مجاز")).getByRole("button", {
          name: "بایگانی عمومی",
        }),
      ).toBeInTheDocument();
    });
    await user.click(
      within(screen.getByLabelText("مرورگر پوشه‌های مجاز")).getByRole("button", {
        name: "بایگانی عمومی",
      }),
    );
    await waitFor(() => {
      expect(screen.queryByTestId("vault-primary-upload-cta")).not.toBeInTheDocument();
      expect(screen.getByTestId("vault-readonly-indicator")).toBeInTheDocument();
    });
    unmount();

    // 5. Strictly read-only user at vault root (0 writable folders) -> CTA hidden + Read-Only indicator
    const readOnlyClient = makeMockClient({
      listFolders: vi.fn().mockResolvedValue({
        items: [readRootFolder],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
    });
    const { container: roContainer } = render(
      <App apiClient={readOnlyClient} initialMe={makeMe("user")} />,
    );
    await waitFor(() => expect(readOnlyClient.listFolders).toHaveBeenCalled());
    expect(screen.queryByTestId("vault-primary-upload-cta")).not.toBeInTheDocument();
    expect(roContainer.querySelectorAll(".vault-cta-orange")).toHaveLength(0);
    expect(screen.getByTestId("vault-readonly-indicator")).toHaveTextContent("READ");
  });
});

describe("Slice 2 — US3: Dark High-Density Documents Data Table & Role-Conditional Quick Actions", () => {
  it("renders sticky #12161E header, borderless columns, 52px rows, tabular-nums dates/versions, strict RBAC quick actions, and zero delete buttons", async () => {
    const readDoc = makeDoc({
      id: "doc-read",
      document_number: "READ-1403-01",
      classification_level: "PUBLIC",
      effective_permission: "READ",
      uploaded_by: "other-user-id",
      current_version_number: 1,
      system_tags: ["عمومی"],
    });
    const writeOtherUploaderDoc = makeDoc({
      id: "doc-write-other",
      document_number: "WRITE-OTHER-02",
      classification_level: "INTERNAL",
      effective_permission: "WRITE",
      uploaded_by: "other-user-id",
      current_version_number: 2,
      system_tags: ["مالی"],
    });
    const writeOwnUploaderDoc = makeDoc({
      id: "doc-write-own",
      document_number: "WRITE-OWN-03",
      classification_level: "CONFIDENTIAL",
      effective_permission: "WRITE",
      uploaded_by: "44444444-4444-4444-4444-444444444444",
      current_version_number: 3,
      system_tags: ["محرمانه-مالی"],
    });

    const client = makeMockClient({
      searchDocuments: vi.fn().mockResolvedValue({
        items: [readDoc, writeOtherUploaderDoc, writeOwnUploaderDoc],
        pagination: { page: 1, page_size: 20, total_items: 3, total_pages: 1 },
      }),
    });

    const { unmount } = render(<App apiClient={client} initialMe={makeMe("user")} />);

    const table = await screen.findByRole("table", { name: "جدول اسناد مجاز" });
    const thead = table.querySelector("thead");
    expect(thead).not.toBeNull();
    expect(thead).toHaveClass("sticky", "top-0", "bg-[var(--vault-surface-table-header)]");

    // Zero vertical column border lines on table cells
    const cells = table.querySelectorAll("th, td");
    expect(cells.length).toBeGreaterThan(0);
    cells.forEach((cell) => {
      expect(cell.className).not.toMatch(/\bborder-[lr]\b/);
      expect(cell.className).not.toMatch(/\bborder-x\b/);
    });

    const rows = within(table).getAllByTestId("document-table-row");
    expect(rows).toHaveLength(3);
    rows.forEach((row) => {
      expect(row).toHaveClass("h-[52px]", "border-b", "border-[var(--vault-border-divider)]");
    });

    // Verify tabular-nums Jalali dates & Persian version pill v۲
    const dateEl = within(rows[1]).getByText("۱۴۰۳/۱۲/۳۰");
    expect(dateEl).toHaveClass("tabular-cell");
    const verEl = within(rows[1]).getByText("v۲");
    expect(verEl).toHaveClass("tabular-cell");

    // Row 1 (READ): ONLY دانلود + نسخه‌ها
    expect(within(rows[0]).getByRole("button", { name: "دانلود" })).toBeInTheDocument();
    expect(within(rows[0]).getByRole("button", { name: "نسخه‌ها" })).toBeInTheDocument();
    expect(within(rows[0]).queryByRole("button", { name: "نسخه جدید" })).not.toBeInTheDocument();
    expect(within(rows[0]).queryByRole("button", { name: "ویرایش فراداده" })).not.toBeInTheDocument();

    // Row 2 (WRITE, different uploader): دانلود + نسخه‌ها + نسخه جدید (NO ویرایش فراداده)
    expect(within(rows[1]).getByRole("button", { name: "دانلود" })).toBeInTheDocument();
    expect(within(rows[1]).getByRole("button", { name: "نسخه‌ها" })).toBeInTheDocument();
    expect(within(rows[1]).getByRole("button", { name: "نسخه جدید" })).toBeInTheDocument();
    expect(within(rows[1]).queryByRole("button", { name: "ویرایش فراداده" })).not.toBeInTheDocument();

    // Row 3 (WRITE, original uploader): ALL 4 authorized actions
    expect(within(rows[2]).getByRole("button", { name: "دانلود" })).toBeInTheDocument();
    expect(within(rows[2]).getByRole("button", { name: "نسخه‌ها" })).toBeInTheDocument();
    expect(within(rows[2]).getByRole("button", { name: "نسخه جدید" })).toBeInTheDocument();
    expect(within(rows[2]).getByRole("button", { name: "ویرایش فراداده" })).toBeInTheDocument();

    // Strictly zero delete buttons anywhere in the documents table
    expect(within(table).queryByRole("button", { name: /حذف/ })).not.toBeInTheDocument();
    unmount();

    // Super Admin can edit metadata on non-uploader rows, yet STILL sees zero delete buttons
    const saClient = makeMockClient({
      searchDocuments: vi.fn().mockResolvedValue({
        items: [writeOtherUploaderDoc],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
    });
    render(<App apiClient={saClient} initialMe={makeMe("super_admin")} />);
    const saTable = await screen.findByRole("table", { name: "جدول اسناد مجاز" });
    expect(within(saTable).getByRole("button", { name: "ویرایش فراداده" })).toBeInTheDocument();
    expect(within(saTable).queryByRole("button", { name: /حذف/ })).not.toBeInTheDocument();
  });

  it("adds clicked locked system tags to the logical AND filter and preserves active filters across Next/Previous pagination", async () => {
    const user = userEvent.setup();
    const searchDocuments = vi.fn().mockImplementation((params?: { page?: number }) => {
      const currentPage = params?.page ?? 1;
      return Promise.resolve({
        items: [
          makeDoc({
            id: `doc-p${currentPage}`,
            document_number: `PAGE-${currentPage}-01`,
            classification_level: "CONFIDENTIAL",
            system_tags: ["مالی", "قراردادهای کلان"],
          }),
        ],
        pagination: {
          page: currentPage,
          page_size: 20,
          total_items: 40,
          total_pages: 2,
        },
      });
    });

    const client = makeMockClient({ searchDocuments });
    render(<App apiClient={client} initialMe={makeMe("user")} />);

    const table = await screen.findByRole("table", { name: "جدول اسناد مجاز" });

    // Click a locked ancestor system tag chip inside the table -> adds it to AND filter
    await user.click(within(table).getByRole("button", { name: "قراردادهای کلان" }));
    expect(
      screen.getByRole("button", { name: "حذف فیلتر برچسب قراردادهای کلان" }),
    ).toBeInTheDocument();

    // Select CONFIDENTIAL segmented pill tab
    const tablist = screen.getByRole("tablist", { name: "فیلتر سطح طبقه‌بندی اسناد" });
    await user.click(within(tablist).getByRole("tab", { name: "محرمانه" }));
    await waitFor(() => {
      expect(searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          classification_level: "CONFIDENTIAL",
          tags: ["قراردادهای کلان"],
          page: 1,
        }),
      );
    });

    // Click «صفحه بعد» -> requests page 2 preserving active filters
    const footerPage1 = screen.getByTestId("documents-pagination-footer");
    expect(within(footerPage1).getByText("۴۰")).toBeInTheDocument();
    await user.click(within(footerPage1).getByRole("button", { name: "صفحه بعد" }));
    await waitFor(() => {
      expect(searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          classification_level: "CONFIDENTIAL",
          tags: ["قراردادهای کلان"],
          page: 2,
        }),
      );
    });
    expect(await screen.findByText("PAGE-2-01")).toBeInTheDocument();

    // Click «صفحه قبل» -> requests page 1 preserving active filters
    const footerPage2 = screen.getByTestId("documents-pagination-footer");
    await user.click(within(footerPage2).getByRole("button", { name: "صفحه قبل" }));
    await waitFor(() => {
      expect(searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          classification_level: "CONFIDENTIAL",
          tags: ["قراردادهای کلان"],
          page: 1,
        }),
      );
    });
    expect(await screen.findByText("PAGE-1-01")).toBeInTheDocument();
  });
});

describe("Slice 2 — US5: Live Operational Bridge to Slices 3–5 & Zero Regression", () => {
  it("wires VersionHistoryDrawer, MetadataEditModal, and root-level UploadDocumentModal destination folder selector", async () => {
    const user = userEvent.setup();

    const folderA: FolderResponse = {
      id: "folder-w-a",
      parent_id: null,
      name: "بایگانی مالی",
      system_tags: [],
      effective_permission: "WRITE",
      created_at: "2025-03-20T08:00:00Z",
    };
    const folderB: FolderResponse = {
      id: "folder-w-b",
      parent_id: null,
      name: "قراردادهای ارشد",
      system_tags: [],
      effective_permission: "ADMIN",
      created_at: "2025-03-20T08:00:00Z",
    };
    const doc = makeDoc({
      id: "doc-bridge-1",
      folder_id: folderA.id,
      document_number: "BR-1403-77",
      uploaded_by: "44444444-4444-4444-4444-444444444444",
      effective_permission: "WRITE",
    });

    const listDocumentVersions = vi.fn().mockResolvedValue({
      items: [
        {
          id: "ver-1",
          document_id: doc.id,
          version_number: 2,
          original_filename: "contract-v2.pdf",
          detected_content_type: "application/pdf",
          size_bytes: 2048,
          sha256_digest: "abcdef1234567890abcdef1234567890",
          uploaded_by: doc.uploaded_by,
          created_at: "2025-03-20T09:00:00Z",
        },
      ],
    });
    const uploadDocument = vi.fn().mockResolvedValue(doc);

    const client = makeMockClient({
      listFolders: vi.fn().mockResolvedValue({
        items: [folderA, folderB],
        pagination: { page: 1, page_size: 20, total_items: 2, total_pages: 1 },
      }),
      searchDocuments: vi.fn().mockResolvedValue({
        items: [doc],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
      listDocumentVersions,
      uploadDocument,
    });

    render(<App apiClient={client} initialMe={makeMe("user")} />);
    expect(await screen.findByText("BR-1403-77")).toBeInTheDocument();

    // 1. VersionHistoryDrawer (Slice 3 bridge)
    await user.click(screen.getByRole("button", { name: "نسخه‌ها" }));
    const historyDialog = await screen.findByRole("dialog", { name: "تاریخچه نسخه‌های سند" });
    expect(within(historyDialog).getByText("contract-v2.pdf")).toBeInTheDocument();
    expect(listDocumentVersions).toHaveBeenCalledWith(doc.id);
    await user.click(within(historyDialog).getByRole("button", { name: "بستن" }));

    // 2. MetadataEditModal (Slice 4 bridge)
    await user.click(screen.getByRole("button", { name: "ویرایش فراداده" }));
    const editDialog = await screen.findByRole("dialog", { name: "ویرایش فراداده سند" });
    expect(editDialog).toBeInTheDocument();
    await user.click(within(editDialog).getByRole("button", { name: "انصراف" }));

    // 3. Root-level UploadDocumentModal with destination folder selector (FR-007)
    await user.click(screen.getByTestId("vault-primary-upload-cta"));
    const uploadDialog = await screen.findByRole("dialog", { name: "بارگذاری سند جدید" });
    const folderSelect = within(uploadDialog).getByLabelText("پوشه مقصد *");
    await user.selectOptions(folderSelect, folderB.id);

    const fileInput = within(uploadDialog).getByLabelText("فایل سند *") as HTMLInputElement;
    const samplePdf = new File(["%PDF-1.7\n%%EOF\n"], "new-doc.pdf", {
      type: "application/pdf",
    });
    await user.upload(fileInput, samplePdf);
    await user.type(within(uploadDialog).getByLabelText("شماره سند *"), "ROOT-1403-55");
    await user.type(within(uploadDialog).getByLabelText("مرجع / مبدا سند *"), "مدیریت کل");
    await user.click(within(uploadDialog).getByRole("button", { name: "ثبت و بارگذاری" }));

    await waitFor(() => {
      expect(uploadDocument).toHaveBeenCalledWith(
        expect.objectContaining({
          folder_id: folderB.id,
          document_number: "ROOT-1403-55",
          document_source: "مدیریت کل",
          document_date_calendar: "jalali",
        }),
      );
    });
  });

  it("frames GroupAdminPage and SuperAdminPage inside LegacyAdminShellWrapper and returns cleanly to Vault", async () => {
    const user = userEvent.setup();
    const client = makeMockClient({
      listGroupAdminMembers: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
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
    });

    render(<App apiClient={client} initialMe={makeMe("dual_role")} />);
    await waitFor(() => expect(client.searchDocuments).toHaveBeenCalled());

    // Switch to Group Admin -> enclosed in LegacyAdminShellWrapper
    await user.click(screen.getByRole("button", { name: "پنل مدیر گروه" }));
    const gaWrapper = await screen.findByTestId("legacy-admin-shell-wrapper");
    expect(gaWrapper).toHaveClass("bg-[var(--vault-surface-primary)]");
    expect(
      within(gaWrapper).getByRole("button", { name: "اعضای گروه (فقط‌خواندنی)" }),
    ).toBeInTheDocument();

    // Switch to Super Admin -> enclosed in LegacyAdminShellWrapper
    await user.click(screen.getByRole("button", { name: "پنل مدیر ارشد" }));
    const saWrapper = await screen.findByTestId("legacy-admin-shell-wrapper");
    expect(within(saWrapper).getByText("پنل مدیریت ارشد سامانه (Super Admin)")).toBeInTheDocument();

    // Return to Vault cleanly without losing session state
    await user.click(screen.getByRole("button", { name: "مخزن اسناد" }));
    expect(await screen.findByTestId("vault-toolbar")).toBeInTheDocument();
    expect(screen.getByText("مدیر ارشد و گروه مالی")).toBeInTheDocument();
  });
});

describe("Slice 2 — US4: Four Operational UI States & Responsive Mobile Drawer / Cards", () => {
  it("renders dark Skeleton Shimmer loading rows, Persian Empty state with filter reset, and recoverable Error state preserving filters", async () => {
    const user = userEvent.setup();

    let resolveInitial!: (value: {
      items: DocumentResponse[];
      pagination: { page: number; page_size: number; total_items: number; total_pages: number };
    }) => void;

    const searchDocuments = vi
      .fn()
      // 1. Deferred initial load -> Skeleton Shimmer
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveInitial = resolve;
          }),
      )
      // 2. Empty result with active filter -> Empty state + «پاک‌سازی فیلترها»
      .mockResolvedValueOnce({
        items: [],
        pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
      })
      // 3. After clearing filters -> populated normal state
      .mockResolvedValueOnce({
        items: [makeDoc({ id: "doc-recovered-1", document_number: "REC-1403-01" })],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      })
      // 4. Failed search -> Error state preserving filter input
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 500,
          code: "INTERNAL_ERROR",
          message: "خطای موقت در برقراری ارتباط با سرویس بایگانی",
        }),
      )
      // 5. Retry succeeds -> recovers with filter preserved
      .mockResolvedValueOnce({
        items: [makeDoc({ id: "doc-retried", document_number: "RETRY-1403-88" })],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      });

    const listFolders = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 500,
          code: "FOLDER_ERROR",
          message: "خطای موقت در دریافت پوشه‌ها",
        }),
      )
      .mockResolvedValueOnce({
        items: [],
        pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
      });

    const client = makeMockClient({ searchDocuments, listFolders });
    render(<App apiClient={client} initialMe={makeMe("user")} />);

    // 1. Loading state: 5 dark Skeleton Shimmer rows
    expect(await screen.findAllByTestId("table-skeleton-row")).toHaveLength(5);

    // Recoverable folder error alert + Retry
    const folderErrAlert = await screen.findByTestId("folders-error-alert");
    expect(folderErrAlert).toHaveAttribute("role", "alert");
    await user.click(within(folderErrAlert).getByRole("button", { name: "تلاش مجدد" }));
    await waitFor(() => expect(listFolders).toHaveBeenCalledTimes(2));

    // Resolve initial load to empty (no filters yet)
    resolveInitial({
      items: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    });
    const emptyNoFilters = await screen.findByTestId("documents-empty-state");
    expect(emptyNoFilters).toHaveTextContent("هیچ سند مجازی در این محدوده ثبت نشده است");

    // 2. Apply filter -> empty with active filters shows «پاک‌سازی فیلترها» inside Empty card
    const docNumInput = screen.getByLabelText("شماره سند") as HTMLInputElement;
    await user.type(docNumInput, "NO-MATCH-999");
    await user.click(screen.getByRole("button", { name: "جست‌وجو" }));

    const emptyFiltered = await screen.findByTestId("documents-empty-state");
    expect(emptyFiltered).toHaveTextContent("هیچ سند مجازی با فیلترهای فعلی یافت نشد");

    // Click «پاک‌سازی فیلترها» inside Empty card -> clears filter input & reloads
    await user.click(
      within(emptyFiltered).getByRole("button", { name: "پاک‌سازی فیلترها" }),
    );
    expect(await screen.findByText("REC-1403-01")).toBeInTheDocument();
    expect(docNumInput.value).toBe("");

    // 3. Trigger error while a filter is set -> Error card preserves input & «تلاش مجدد» recovers
    await user.type(docNumInput, "RETRY-1403-88");
    await user.click(screen.getByRole("button", { name: "جست‌وجو" }));

    const errorCard = await screen.findByTestId("documents-error-state");
    expect(errorCard).toHaveAttribute("role", "alert");
    expect(errorCard).toHaveTextContent("خطای موقت در برقراری ارتباط با سرویس بایگانی");
    expect(docNumInput.value).toBe("RETRY-1403-88");

    await user.click(within(errorCard).getByRole("button", { name: "تلاش مجدد" }));
    expect(await screen.findByText("RETRY-1403-88")).toBeInTheDocument();
    expect(searchDocuments).toHaveBeenLastCalledWith(
      expect.objectContaining({ document_number: "RETRY-1403-88" }),
    );
  });

  it("mounts MobileNavDrawer conditionally and dismisses cleanly via Escape, backdrop click, and navigation selection", async () => {
    const user = userEvent.setup();
    const client = makeMockClient({
      listGroupAdminMembers: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
      }),
      listFolderRequests: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, page_size: 50, total_items: 0, total_pages: 0 },
      }),
    });

    render(<App apiClient={client} initialMe={makeMe("group_admin")} />);
    await waitFor(() => expect(client.searchDocuments).toHaveBeenCalled());

    // Initially unmounted (0 duplicate nav nodes)
    expect(screen.queryByTestId("mobile-nav-drawer")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "مخزن اسناد" })).toHaveLength(1);

    const menuTrigger = screen.getByRole("button", { name: "باز کردن منوی ناوبری" });

    // 1. Open and dismiss with Escape
    await user.click(menuTrigger);
    expect(screen.getByTestId("mobile-nav-drawer")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("mobile-nav-drawer")).not.toBeInTheDocument();
    });

    // 2. Open and dismiss via backdrop click
    await user.click(menuTrigger);
    expect(screen.getByTestId("mobile-nav-drawer")).toBeInTheDocument();
    await user.click(screen.getByTestId("mobile-nav-backdrop"));
    await waitFor(() => {
      expect(screen.queryByTestId("mobile-nav-drawer")).not.toBeInTheDocument();
    });

    // 3. Open and dismiss by selecting a navigation item inside the drawer
    await user.click(menuTrigger);
    const drawer = screen.getByTestId("mobile-nav-drawer");
    await user.click(within(drawer).getByRole("button", { name: "پنل مدیر گروه" }));
    await waitFor(() => {
      expect(screen.queryByTestId("mobile-nav-drawer")).not.toBeInTheDocument();
    });
    expect(await screen.findByTestId("legacy-admin-shell-wrapper")).toBeInTheDocument();
  });

  it("renders stacked mobile document cards (< 768px) and mobile quick-search without duplicating desktop table elements", async () => {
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

    try {
      const client = makeMockClient({
        searchDocuments: vi.fn().mockResolvedValue({
          items: [
            makeDoc({
              id: "mob-doc-1",
              document_number: "MOB-1403-11",
              classification_level: "PUBLIC",
              effective_permission: "READ",
              current_version_number: 4,
            }),
          ],
          pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
        }),
      });

      render(<App apiClient={client} initialMe={makeMe("user")} />);

      const cardList = await screen.findByTestId("mobile-doc-card-list");
      expect(within(cardList).getAllByTestId("mobile-doc-card")).toHaveLength(1);
      expect(within(cardList).getByText("MOB-1403-11")).toBeInTheDocument();
      expect(within(cardList).getByText("v۴")).toHaveClass("tabular-cell");

      // Desktop table MUST NOT be rendered simultaneously on <768px (zero duplicate DOM nodes)
      expect(
        screen.queryByRole("table", { name: "جدول اسناد مجاز" }),
      ).not.toBeInTheDocument();

      // Compact mobile quick-search bar mounts with strictly ONE search input in DOM
      expect(screen.getByTestId("mobile-quick-search-bar")).toBeInTheDocument();
      expect(screen.getAllByLabelText("جست‌وجوی سریع اسناد")).toHaveLength(1);

      // Strictly zero delete buttons in mobile cards too
      expect(within(cardList).queryByRole("button", { name: /حذف/ })).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        configurable: true,
        value: originalMatchMedia,
      });
    }
  });
});
