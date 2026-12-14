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
  ArchiveApiClient,
  type DocumentResponse,
  type DocumentSearchParams,
  type FolderResponse,
  type MeResponse,
  type PaginatedResponse,
} from "../api/client";
import App from "../App";
import {
  ARCHIVE_TOKEN_STORAGE_KEY,
  clearStoredToken,
  readStoredToken,
  writeStoredToken,
} from "../auth/tokenStorage";
import {
  MAX_UNIFIED_QUERY_LENGTH,
  MAX_UNIFIED_QUERY_TERMS,
  UNIFIED_SEARCH_MAX_LENGTH_ERROR,
  UNIFIED_SEARCH_MAX_TERMS_ERROR,
  UNIFIED_SEARCH_PLACEHOLDER,
  validateAndParseUnifiedSearch,
} from "../utils/unifiedSearch";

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

function makeFolder(overrides?: Partial<FolderResponse>): FolderResponse {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    parent_id: null,
    name: "امور مالی",
    system_tags: ["امور مالی"],
    effective_permission: "WRITE",
    created_at: "2025-03-20T08:00:00Z",
    ...overrides,
  };
}

function makeDoc(overrides?: Partial<DocumentResponse>): DocumentResponse {
  return {
    id: "22222222-2222-2222-2222-222222222222",
    folder_id: "11111111-1111-1111-1111-111111111111",
    document_number: "FIN-1403-101",
    document_date: "2024-09-05",
    document_date_jalali: "1403/06/15",
    document_source: "بانک مسکن",
    classification_level: "CONFIDENTIAL",
    description: "صورت‌جلسه مالی پروژه مسکن",
    current_version_number: 1,
    latest_version_id: "33333333-3333-3333-3333-333333333333",
    system_tags: ["امور مالی", "مسکن"],
    uploaded_by: "44444444-4444-4444-4444-444444444444",
    effective_permission: "WRITE",
    created_at: "2025-03-20T09:00:00Z",
    updated_at: "2025-03-20T09:00:00Z",
    ...overrides,
  };
}

function makeMockClient(
  overrides?: Partial<ArchiveApiClient>,
): ArchiveApiClient {
  const emptyPage = {
    items: [],
    pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
  };
  const base = {
    getMe: vi.fn().mockResolvedValue(makeMe("user")),
    listFolders: vi.fn().mockResolvedValue(emptyPage),
    searchDocuments: vi.fn().mockResolvedValue(emptyPage),
    listUsers: vi.fn().mockResolvedValue(emptyPage),
    listGroups: vi.fn().mockResolvedValue(emptyPage),
    listFolderRequests: vi.fn().mockResolvedValue(emptyPage),
    listGroupAdminMembers: vi.fn().mockResolvedValue(emptyPage),
    listGroupAdminActivity: vi.fn().mockResolvedValue(emptyPage),
    listGroupAdminDocuments: vi.fn().mockResolvedValue(emptyPage),
    ...overrides,
  };
  return base as unknown as ArchiveApiClient;
}

function mockMobileViewport(isMobile: boolean, innerWidth = isMobile ? 320 : 1440) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: innerWidth,
  });
  vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
    matches: query === "(max-width: 767px)" ? isMobile : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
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

describe("Slice 6 — Unit: Pure unifiedSearch.ts Grammar, Whitespace, ZWNJ & Limits (Q1 = A)", () => {
  it("parses `+` AND terms, ignores outer/around-`+` spaces, collapses internal whitespace, and discards empty parts", () => {
    expect(validateAndParseUnifiedSearch("بانک        +      مسکن")).toEqual({
      ok: true,
      effectiveQuery: "بانک        +      مسکن",
      terms: ["بانک", "مسکن"],
    });

    expect(
      validateAndParseUnifiedSearch("بانک    مسکن       +        گزارش"),
    ).toEqual({
      ok: true,
      effectiveQuery: "بانک    مسکن       +        گزارش",
      terms: ["بانک مسکن", "گزارش"],
    });

    // Whitespace between words is NEVER an operator
    expect(validateAndParseUnifiedSearch("بانک مسکن")).toEqual({
      ok: true,
      effectiveQuery: "بانک مسکن",
      terms: ["بانک مسکن"],
    });

    // Leading, trailing, and consecutive `+` empty parts are ignored
    expect(validateAndParseUnifiedSearch("+ بانک + + مسکن +")).toEqual({
      ok: true,
      effectiveQuery: "+ بانک + + مسکن +",
      terms: ["بانک", "مسکن"],
    });
    expect(validateAndParseUnifiedSearch("  +بانک++مسکن+  ")).toEqual({
      ok: true,
      effectiveQuery: "+بانک++مسکن+",
      terms: ["بانک", "مسکن"],
    });
  });

  it("treats blank, whitespace-only, and `+`-only expressions as empty without error", () => {
    for (const emptyInput of ["", "   ", "+", "+++", "  +  ++  +  "]) {
      expect(validateAndParseUnifiedSearch(emptyInput)).toEqual({
        ok: true,
        effectiveQuery: "",
        terms: [],
      });
    }
  });

  it("preserves Persian zero-width non-joiner (U+200C) verbatim while collapsing ASCII whitespace (Q1 = A)", () => {
    const zwnjResult = validateAndParseUnifiedSearch("می\u200cشود");
    expect(zwnjResult).toEqual({
      ok: true,
      effectiveQuery: "می\u200cشود",
      terms: ["می\u200cشود"],
    });
    if (zwnjResult.ok) {
      expect(zwnjResult.terms[0]).not.toBe("می شود");
      expect(zwnjResult.terms[0]).not.toBe("میشود");
    }

    expect(
      validateAndParseUnifiedSearch("صورت\u200cجلسه    مالی + گزارش"),
    ).toEqual({
      ok: true,
      effectiveQuery: "صورت\u200cجلسه    مالی + گزارش",
      terms: ["صورت\u200cجلسه مالی", "گزارش"],
    });
  });

  it("normalizes Arabic/Persian variants and Latin case, deduplicates preserving order, and ignores non-`+` symbols", () => {
    expect(
      validateAndParseUnifiedSearch("مالي + كد + مالی + بانک + کد + DOC + doc"),
    ).toEqual({
      ok: true,
      effectiveQuery: "مالي + كد + مالی + بانک + کد + DOC + doc",
      terms: ["مالی", "کد", "بانک", "doc"],
    });

    // Symbols like &, |, -, AND, و are NOT operators
    expect(validateAndParseUnifiedSearch("بانک & مسکن | گزارش AND و")).toEqual({
      ok: true,
      effectiveQuery: "بانک & مسکن | گزارش AND و",
      terms: ["بانک & مسکن | گزارش and و"],
    });
  });

  it("enforces exact 500-character raw length ceiling and 10 non-empty term ceiling before deduplication", () => {
    const exact500 = "ا".repeat(MAX_UNIFIED_QUERY_LENGTH);
    expect(validateAndParseUnifiedSearch(exact500).ok).toBe(true);

    const over500 = "ا".repeat(MAX_UNIFIED_QUERY_LENGTH + 1);
    expect(validateAndParseUnifiedSearch(over500)).toEqual({
      ok: false,
      error: UNIFIED_SEARCH_MAX_LENGTH_ERROR,
    });

    // Leading space pushing raw length to 501 MUST still be rejected
    expect(validateAndParseUnifiedSearch(` ${exact500}`)).toEqual({
      ok: false,
      error: UNIFIED_SEARCH_MAX_LENGTH_ERROR,
    });

    const exact10 = Array.from(
      { length: MAX_UNIFIED_QUERY_TERMS },
      (_, idx) => `شرط${idx + 1}`,
    ).join(" + ");
    const exact10Result = validateAndParseUnifiedSearch(exact10);
    expect(exact10Result.ok).toBe(true);
    if (exact10Result.ok) {
      expect(exact10Result.terms).toHaveLength(10);
    }

    const elevenDistinct = Array.from(
      { length: MAX_UNIFIED_QUERY_TERMS + 1 },
      (_, idx) => `شرط${idx + 1}`,
    ).join(" + ");
    expect(validateAndParseUnifiedSearch(elevenDistinct)).toEqual({
      ok: false,
      error: UNIFIED_SEARCH_MAX_TERMS_ERROR,
    });

    // 11 duplicate parts MUST be rejected prior to deduplication
    const elevenDuplicates = Array.from({ length: 11 }, () => "بانک").join("+");
    expect(validateAndParseUnifiedSearch(elevenDuplicates)).toEqual({
      ok: false,
      error: UNIFIED_SEARCH_MAX_TERMS_ERROR,
    });
  });
});

describe("Slice 6 — Client Serialization: ArchiveApiClient.searchDocuments `%2B` Encoding", () => {
  it("percent-encodes literal `+` as `%2B` via URLSearchParams, omits blank `q`, and preserves all 12 legacy params", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        items: [],
        pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const apiClient = new ArchiveApiClient({
      baseUrl: "/api/v1",
      getToken: () => "test-jwt-token",
    });

    await apiClient.searchDocuments({
      q: "  بانک + مسکن  ",
      folder_id: "11111111-1111-1111-1111-111111111111",
      include_subfolders: true,
      tags: ["مالی", "مسکن"],
      document_number: "DOC-1",
      document_source: "خزانه",
      classification_level: "CONFIDENTIAL",
      description: "توضیح",
      document_date_from: "1403/01/01",
      document_date_to: "1403/12/30",
      date_calendar: "jalali",
      page: 2,
      page_size: 20,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [firstUrl] = fetchMock.mock.calls[0] as [string];
    expect(firstUrl).toContain("%2B");

    const parsed = new URL(firstUrl, "http://localhost");
    expect(parsed.pathname).toBe("/api/v1/documents");
    expect(parsed.searchParams.get("q")).toBe("بانک + مسکن");
    expect(parsed.searchParams.get("folder_id")).toBe(
      "11111111-1111-1111-1111-111111111111",
    );
    expect(parsed.searchParams.get("include_subfolders")).toBe("true");
    expect(parsed.searchParams.getAll("tags")).toEqual(["مالی", "مسکن"]);
    expect(parsed.searchParams.get("document_number")).toBe("DOC-1");
    expect(parsed.searchParams.get("document_source")).toBe("خزانه");
    expect(parsed.searchParams.get("classification_level")).toBe("CONFIDENTIAL");
    expect(parsed.searchParams.get("description")).toBe("توضیح");
    expect(parsed.searchParams.get("document_date_from")).toBe("1403/01/01");
    expect(parsed.searchParams.get("document_date_to")).toBe("1403/12/30");
    expect(parsed.searchParams.get("date_calendar")).toBe("jalali");
    expect(parsed.searchParams.get("page")).toBe("2");
    expect(parsed.searchParams.get("page_size")).toBe("20");

    // Blank / whitespace-only `q` omits the parameter completely
    await apiClient.searchDocuments({ q: "   ", page: 1, page_size: 20 });
    const [secondUrl] = fetchMock.mock.calls[1] as [string];
    const parsedSecond = new URL(secondUrl, "http://localhost");
    expect(parsedSecond.searchParams.has("q")).toBe(false);
    expect(parsedSecond.searchParams.get("page")).toBe("1");
  });
});

describe("Slice 6 — US1 (`S1`): Clean Selector-Free Dark RTL Top Bar Across All Personas & 320px Mobile", () => {
  it.each<Persona>(["user", "group_admin", "super_admin", "dual_role"])(
    "renders strictly 1 unified search input with 0 selector controls on desktop for persona=%s",
    async (persona) => {
      mockMobileViewport(false, 1440);
      const client = makeMockClient();
      const { container } = render(
        <App apiClient={client} initialMe={makeMe(persona)} />,
      );

      await waitFor(() =>
        expect(client.searchDocuments).toHaveBeenCalledTimes(1),
      );

      const searchForm = screen.getByRole("search", {
        name: "جست‌وجوی یکپارچه مخزن",
      });
      expect(searchForm.querySelectorAll("select")).toHaveLength(0);
      expect(within(searchForm).queryByRole("combobox")).not.toBeInTheDocument();
      expect(within(searchForm).queryByRole("listbox")).not.toBeInTheDocument();
      expect(
        screen.queryByLabelText("فیلد جست‌وجوی سریع"),
      ).not.toBeInTheDocument();

      const inputs = screen.getAllByLabelText("جست‌وجوی سریع اسناد");
      expect(inputs).toHaveLength(1);
      expect(inputs[0]).toHaveAttribute("placeholder", UNIFIED_SEARCH_PLACEHOLDER);
      expect(screen.getByText("Ctrl+K")).toBeInTheDocument();
      expect(
        screen.queryByTestId("mobile-quick-search-bar"),
      ).not.toBeInTheDocument();

      const header = container.querySelector("header");
      expect(header).toHaveClass("h-[60px]");
    },
  );

  it("renders a single mobile unified search bar at 320px with zero selectors, hidden Ctrl+K hint, and zero-overflow classes", async () => {
    mockMobileViewport(true, 320);
    const client = makeMockClient();
    const { container } = render(
      <App apiClient={client} initialMe={makeMe("super_admin")} />,
    );

    await waitFor(() => expect(client.searchDocuments).toHaveBeenCalledTimes(1));

    const rootWrapper = container.firstElementChild;
    expect(rootWrapper).toHaveAttribute("dir", "rtl");
    expect(rootWrapper).toHaveClass("overflow-x-hidden");

    const mobileBar = screen.getByTestId("mobile-quick-search-bar");
    expect(mobileBar).toBeInTheDocument();
    expect(mobileBar.querySelectorAll("select")).toHaveLength(0);
    expect(
      screen.queryByLabelText("فیلد جست‌وجوی سریع"),
    ).not.toBeInTheDocument();

    const inputs = screen.getAllByLabelText("جست‌وجوی سریع اسناد");
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toHaveClass("min-w-0", "flex-1");
    expect(screen.queryByText("Ctrl+K")).not.toBeInTheDocument();

    // Validation alert at 320px renders cleanly below mobile strip with break-words and zero overflow
    const over500 = "ب".repeat(501);
    fireEvent.change(inputs[0], { target: { value: over500 } });
    fireEvent.submit(
      screen.getByRole("search", { name: "جست‌وجوی یکپارچه مخزن" }),
    );

    const alert = screen.getByTestId("topbar-unified-search-error");
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert).toHaveTextContent(UNIFIED_SEARCH_MAX_LENGTH_ERROR);
    expect(alert).toHaveClass("w-full", "min-w-0", "break-words");
    expect(client.searchDocuments).toHaveBeenCalledTimes(1);
  });
});

describe("Slice 6 — US2 & US3: Validation Alerts, Clear Button, Composition, Admin Transition & Resilience", () => {
  it("blocks > 500 chars and > 10 terms client-side with dark Persian role='alert' and zero network calls, clearing alert on edit", async () => {
    const user = userEvent.setup();
    const client = makeMockClient();
    render(<App apiClient={client} initialMe={makeMe("user")} />);

    await waitFor(() => expect(client.searchDocuments).toHaveBeenCalledTimes(1));

    const quickInput = screen.getByLabelText(
      "جست‌وجوی سریع اسناد",
    ) as HTMLInputElement;
    const searchForm = screen.getByRole("search", {
      name: "جست‌وجوی یکپارچه مخزن",
    });

    // > 500 characters blocked with zero network requests
    fireEvent.change(quickInput, { target: { value: "س".repeat(501) } });
    fireEvent.submit(searchForm);

    const lengthAlert = screen.getByTestId("topbar-unified-search-error");
    expect(lengthAlert).toHaveAttribute("role", "alert");
    expect(lengthAlert).toHaveTextContent(UNIFIED_SEARCH_MAX_LENGTH_ERROR);
    expect(quickInput).toHaveAttribute("aria-invalid", "true");
    expect(quickInput).toHaveAttribute(
      "aria-describedby",
      "topbar-unified-search-error",
    );
    expect(client.searchDocuments).toHaveBeenCalledTimes(1);

    // Editing input clears the alert immediately
    fireEvent.change(quickInput, { target: { value: "بانک" } });
    expect(
      screen.queryByTestId("topbar-unified-search-error"),
    ).not.toBeInTheDocument();
    expect(quickInput).not.toHaveAttribute("aria-invalid");

    // > 10 `+`-separated terms blocked with zero network requests
    const elevenTerms = Array.from({ length: 11 }, (_, i) => `t${i + 1}`).join(
      "+",
    );
    fireEvent.change(quickInput, { target: { value: elevenTerms } });
    fireEvent.submit(searchForm);

    const termsAlert = screen.getByTestId("topbar-unified-search-error");
    expect(termsAlert).toHaveTextContent(UNIFIED_SEARCH_MAX_TERMS_ERROR);
    expect(client.searchDocuments).toHaveBeenCalledTimes(1);

    // Submitting a valid expression clears error and dispatches unified `q`
    await user.clear(quickInput);
    await user.type(quickInput, "می\u200cشود + گزارش{Enter}");
    await waitFor(() => {
      expect(client.searchDocuments).toHaveBeenCalledTimes(2);
      expect(client.searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: "می\u200cشود + گزارش",
          page: 1,
        }),
      );
    });
  });

  it("handles inline clear button cleanly on Vault (reloading only when active) and on Admin panel (no view jump, zero calls)", async () => {
    const user = userEvent.setup();
    const client = makeMockClient();
    render(<App apiClient={client} initialMe={makeMe("super_admin")} />);

    await waitFor(() => expect(client.searchDocuments).toHaveBeenCalledTimes(1));

    const quickInput = screen.getByLabelText(
      "جست‌وجوی سریع اسناد",
    ) as HTMLInputElement;

    // Hidden when empty
    expect(
      screen.queryByRole("button", { name: "پاک کردن جست‌وجو" }),
    ).not.toBeInTheDocument();

    // Uncommitted draft text on Vault: clear returns focus and issues 0 extra calls
    await user.type(quickInput, "پیش‌نویس");
    const clearBtn = screen.getByRole("button", { name: "پاک کردن جست‌وجو" });
    await user.click(clearBtn);
    expect(quickInput.value).toBe("");
    expect(quickInput).toHaveFocus();
    expect(client.searchDocuments).toHaveBeenCalledTimes(1);

    // Submitted active query on Vault: clear resets unifiedQuery and reloads page 1 without `q`
    await user.type(quickInput, "بانک + مسکن{Enter}");
    await waitFor(() => expect(client.searchDocuments).toHaveBeenCalledTimes(2));

    await user.click(screen.getByRole("button", { name: "پاک کردن جست‌وجو" }));
    expect(quickInput.value).toBe("");
    expect(quickInput).toHaveFocus();
    await waitFor(() => {
      expect(client.searchDocuments).toHaveBeenCalledTimes(3);
      expect(client.searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: undefined,
          page: 1,
        }),
      );
    });

    // Switch to Super Admin panel, type uncommitted text, click Clear -> stays on Super Admin with 0 calls
    await user.click(screen.getByRole("button", { name: "پنل مدیر ارشد" }));
    await waitFor(() =>
      expect(screen.getByTestId("topbar-breadcrumb")).toHaveTextContent(
        "پنل مدیر ارشد",
      ),
    );
    (client.searchDocuments as ReturnType<typeof vi.fn>).mockClear();

    const adminSearchInput = screen.getByLabelText(
      "جست‌وجوی سریع اسناد",
    ) as HTMLInputElement;
    await user.type(adminSearchInput, "عبارت آزمایشی");
    await user.click(screen.getByRole("button", { name: "پاک کردن جست‌وجو" }));

    expect(adminSearchInput.value).toBe("");
    expect(adminSearchInput).toHaveFocus();
    expect(screen.getByTestId("topbar-breadcrumb")).toHaveTextContent(
      "پنل مدیر ارشد",
    );
    expect(client.searchDocuments).not.toHaveBeenCalled();
  });

  it("focuses unified search on Ctrl+K / Cmd+K selecting existing text, and never hijacks focus while a modal is open", async () => {
    const user = userEvent.setup();
    const client = makeMockClient();
    render(<App apiClient={client} initialMe={makeMe("user")} />);

    await waitFor(() => expect(client.searchDocuments).toHaveBeenCalledTimes(1));

    const quickInput = screen.getByLabelText(
      "جست‌وجوی سریع اسناد",
    ) as HTMLInputElement;
    await user.type(quickInput, "بانک");
    quickInput.blur();
    expect(quickInput).not.toHaveFocus();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(quickInput).toHaveFocus();
    expect(quickInput.selectionStart).toBe(0);
    expect(quickInput.selectionEnd).toBe("بانک".length);

    quickInput.blur();
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(quickInput).toHaveFocus();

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

  it("composes unified search via AND with active folder, classification pill & advanced filters, resets to page 1, and clears completely on «پاک کردن فیلترها»", async () => {
    const user = userEvent.setup();
    const folder = makeFolder({ id: "folder-fin-1", name: "امور مالی" });
    const searchDocuments = vi
      .fn()
      .mockImplementation((params?: DocumentSearchParams) => {
        const page = params?.page ?? 1;
        if (params?.q === "ناموجود") {
          return Promise.resolve({
            items: [],
            pagination: {
              page: 1,
              page_size: 20,
              total_items: 0,
              total_pages: 0,
            },
          });
        }
        return Promise.resolve({
          items: [makeDoc({ document_number: `DOC-P${page}` })],
          pagination: {
            page,
            page_size: 20,
            total_items: 25,
            total_pages: 2,
          },
        });
      });

    const client = makeMockClient({
      listFolders: vi.fn().mockResolvedValue({
        items: [folder],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
      searchDocuments,
    });

    render(<App apiClient={client} initialMe={makeMe("user")} />);
    expect(await screen.findByText("DOC-P1")).toBeInTheDocument();

    // Enter folder scope via sidebar folder navigation
    const sidebar = screen.getByTestId("sidebar-nav");
    await user.click(within(sidebar).getByRole("button", { name: /امور مالی/ }));
    await waitFor(() =>
      expect(searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          folder_id: "folder-fin-1",
          page: 1,
        }),
      ),
    );

    // Activate classification pill (CONFIDENTIAL)
    await user.click(screen.getByRole("tab", { name: "محرمانه" }));
    await waitFor(() =>
      expect(searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          folder_id: "folder-fin-1",
          classification_level: "CONFIDENTIAL",
          page: 1,
        }),
      ),
    );

    // Move to page 2
    await user.click(screen.getByRole("button", { name: "صفحه بعد" }));
    expect(await screen.findByText("DOC-P2")).toBeInTheDocument();

    // Submit unified search from top bar -> resets to page 1 while composing with folder + CONFIDENTIAL and not mutating tags/advanced fields
    const quickInput = screen.getByLabelText(
      "جست‌وجوی سریع اسناد",
    ) as HTMLInputElement;
    await user.type(quickInput, "بانک + مسکن{Enter}");

    await waitFor(() => {
      expect(searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: "بانک + مسکن",
          folder_id: "folder-fin-1",
          classification_level: "CONFIDENTIAL",
          document_number: "",
          document_source: "",
          description: "",
          tags: [],
          page: 1,
        }),
      );
    });

    // Zero-match unified search marks hasActiveFilters=true (filtered empty state with clear button)
    await user.clear(quickInput);
    await user.type(quickInput, "ناموجود{Enter}");
    const emptyState = await screen.findByTestId("documents-empty-state");
    const emptyStateClearBtn = within(emptyState).getByRole("button", {
      name: "پاک‌سازی فیلترها",
    });
    expect(emptyStateClearBtn).toBeInTheDocument();

    // Click «پاک‌سازی فیلترها» -> clears top-bar input, unifiedQuery, and all filters
    await user.click(emptyStateClearBtn);
    expect(quickInput.value).toBe("");
    await waitFor(() => {
      expect(searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: undefined,
          classification_level: undefined,
          page: 1,
        }),
      );
    });

    // Subsequent submit after reset still dispatches cleanly (monotonic seq preserved)
    await user.type(quickInput, "بانک{Enter}");
    await waitFor(() => {
      expect(searchDocuments).toHaveBeenLastCalledWith(
        expect.objectContaining({
          q: "بانک",
          page: 1,
        }),
      );
    });
  });

  it("performs a single-fetch Admin-to-Vault transition when submitting unified search from an admin panel", async () => {
    const user = userEvent.setup();
    const searchDocuments = vi.fn().mockResolvedValue({
      items: [makeDoc({ document_number: "ADMIN-TRANSITION-1" })],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    });
    const client = makeMockClient({ searchDocuments });

    render(<App apiClient={client} initialMe={makeMe("super_admin")} />);
    await waitFor(() => expect(searchDocuments).toHaveBeenCalledTimes(1));

    // Switch to Super Admin panel
    await user.click(screen.getByRole("button", { name: "پنل مدیر ارشد" }));
    await waitFor(() =>
      expect(screen.getByTestId("topbar-breadcrumb")).toHaveTextContent(
        "پنل مدیر ارشد",
      ),
    );

    // Ensure SuperAdminPage mount fetch settled, then reset spy
    await waitFor(() => expect(client.listUsers).toHaveBeenCalled());
    searchDocuments.mockClear();

    // Verify zero selector controls on Admin panel too
    expect(
      screen.queryByLabelText("فیلد جست‌وجوی سریع"),
    ).not.toBeInTheDocument();

    const quickInput = screen.getByLabelText("جست‌وجوی سریع اسناد");
    await user.type(quickInput, "بانک + مسکن{Enter}");

    // Switches to Vault and fires EXACTLY ONE searchDocuments call (no duplicate mount fetch)
    expect(await screen.findByText("ADMIN-TRANSITION-1")).toBeInTheDocument();
    expect(screen.getByTestId("topbar-breadcrumb")).toHaveTextContent(
      "ریشه پوشه‌های مجاز",
    );
    expect(searchDocuments).toHaveBeenCalledTimes(1);
    expect(searchDocuments).toHaveBeenCalledWith(
      expect.objectContaining({
        q: "بانک + مسکن",
        page: 1,
      }),
    );
  });

  it("discards stale out-of-order unified search responses via monotonic docsRequestSeqRef", async () => {
    const user = userEvent.setup();
    let resolveSlowFirst!: (value: PaginatedResponse<DocumentResponse>) => void;

    const searchDocuments = vi
      .fn()
      .mockImplementation((params?: DocumentSearchParams) => {
        if (params?.q === "قدیمی") {
          return new Promise<PaginatedResponse<DocumentResponse>>((resolve) => {
            resolveSlowFirst = resolve;
          });
        }
        if (params?.q === "جدید") {
          return Promise.resolve({
            items: [makeDoc({ id: "doc-new", document_number: "NEW-1403-22" })],
            pagination: {
              page: 1,
              page_size: 20,
              total_items: 1,
              total_pages: 1,
            },
          });
        }
        return Promise.resolve({
          items: [makeDoc({ id: "doc-init", document_number: "INIT-1403-01" })],
          pagination: {
            page: 1,
            page_size: 20,
            total_items: 1,
            total_pages: 1,
          },
        });
      });

    const client = makeMockClient({ searchDocuments });
    render(<App apiClient={client} initialMe={makeMe("user")} />);
    expect(await screen.findByText("INIT-1403-01")).toBeInTheDocument();

    const quickInput = screen.getByLabelText("جست‌وجوی سریع اسناد");

    // Trigger slow first search
    await user.type(quickInput, "قدیمی{Enter}");
    await waitFor(() => expect(resolveSlowFirst).toBeDefined());

    // Immediately trigger faster second search
    await user.clear(quickInput);
    await user.type(quickInput, "جدید{Enter}");
    expect(await screen.findByText("NEW-1403-22")).toBeInTheDocument();

    // Now resolve slow first response -> MUST be discarded
    resolveSlowFirst({
      items: [makeDoc({ id: "doc-old", document_number: "OLD-STALE-99" })],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    });

    await waitFor(() => {
      expect(screen.getByText("NEW-1403-22")).toBeInTheDocument();
      expect(screen.queryByText("OLD-STALE-99")).not.toBeInTheDocument();
    });
  });

  it("clears dual-storage credentials and returns to LoginPage on 401 during unified search, and preserves `q` on 503 AUDIT_UNAVAILABLE retry", async () => {
    const user = userEvent.setup();

    // Part 1: 503 AUDIT_UNAVAILABLE error state + Retry preserving `q`
    let shouldFail503 = true;
    const search503Mock = vi
      .fn()
      .mockImplementation((params?: DocumentSearchParams) => {
        if (params?.q === "مالی + ۱۴۰۳" && shouldFail503) {
          shouldFail503 = false;
          return Promise.reject(
            new ApiClientError({
              status: 503,
              code: "AUDIT_UNAVAILABLE",
              message: "Audit unavailable",
            }),
          );
        }
        return Promise.resolve({
          items: [makeDoc({ document_number: "RETRY-OK-503" })],
          pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
        });
      });

    const client503 = makeMockClient({ searchDocuments: search503Mock });
    const firstRender = render(
      <App apiClient={client503} initialMe={makeMe("user")} />,
    );
    expect(await screen.findByText("RETRY-OK-503")).toBeInTheDocument();

    const quickInput = screen.getByLabelText("جست‌وجوی سریع اسناد");
    await user.type(quickInput, "مالی + ۱۴۰۳{Enter}");

    expect(
      await screen.findByText(/سرویس ثبت ممیزی در دسترس نیست/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /تلاش مجدد/ }));
    expect(await screen.findByText("RETRY-OK-503")).toBeInTheDocument();
    expect(search503Mock).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: "مالی + ۱۴۰۳" }),
    );
    firstRender.unmount();

    // Part 2: 401 Unauthorized dual-storage clearing & LoginPage return
    writeStoredToken("expiring-token-123", true);
    window.sessionStorage.setItem(
      ARCHIVE_TOKEN_STORAGE_KEY,
      "expiring-token-123",
    );
    expect(readStoredToken().token).toBe("expiring-token-123");

    const search401Mock = vi
      .fn()
      .mockImplementation((params?: DocumentSearchParams) => {
        if (params?.q === "گزارش") {
          return Promise.reject(
            new ApiClientError({
              status: 401,
              code: "UNAUTHORIZED",
              message: "Token expired",
            }),
          );
        }
        return Promise.resolve({
          items: [],
          pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
        });
      });

    const client401 = makeMockClient({ searchDocuments: search401Mock });
    render(<App apiClient={client401} initialMe={makeMe("user")} />);
    await waitFor(() => expect(search401Mock).toHaveBeenCalledTimes(1));

    const quickInput401 = screen.getByLabelText("جست‌وجوی سریع اسناد");
    await user.type(quickInput401, "گزارش{Enter}");

    expect(
      await screen.findByText(/احراز هویت نامعتبر یا منقضی است/),
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(readStoredToken().token).toBe("");
    expect(
      screen.queryByLabelText("جست‌وجوی سریع اسناد"),
    ).not.toBeInTheDocument();
  });
});
