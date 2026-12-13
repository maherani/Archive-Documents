import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ApiClientError,
  type ArchiveApiClient,
  type AuthStatusResponse,
  type LoginResponse,
  type MeResponse,
} from "../api/client";
import App from "../App";
import {
  ARCHIVE_TOKEN_STORAGE_KEY,
  clearStoredToken,
  readStoredToken,
  writeStoredToken,
} from "../auth/tokenStorage";
import { BrandLogoSlot } from "../components/BrandLogoSlot";

const SAMPLE_ME: MeResponse = {
  user: {
    id: "44444444-4444-4444-4444-444444444444",
    external_subject: "oidc-user",
    username: "archive_user",
    display_name: "کاربر مجاز بایگانی",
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

const SAMPLE_LOGIN_RESPONSE: LoginResponse = {
  access_token: "avs_test_session_token_abcdefghijklmnopqrstuvwxyz",
  token_type: "bearer",
  expires_at: "2026-12-14T12:00:00Z",
  must_change_password: false,
  me: SAMPLE_ME,
};

const SAMPLE_AUTH_STATUS: AuthStatusResponse = {
  auth_method: "local_session",
  must_change_password: false,
  session_expires_at: "2026-12-14T12:00:00Z",
  me: SAMPLE_ME,
};

function makeMockClient(overrides?: Partial<ArchiveApiClient>): ArchiveApiClient {
  const base = {
    getMe: vi.fn().mockResolvedValue(SAMPLE_ME),
    login: vi.fn().mockResolvedValue(SAMPLE_LOGIN_RESPONSE),
    getAuthStatus: vi.fn().mockResolvedValue(SAMPLE_AUTH_STATUS),
    logout: vi.fn().mockResolvedValue(undefined),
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

describe("Slice 1 — Login Page (002-vault-ui-redesign)", () => {
  it("US1: renders full-viewport Persian RTL dark Username & Password Login Page without header and zero prohibited links", () => {
    const client = makeMockClient();
    const { container } = render(<App apiClient={client} />);

    // Native Persian RTL root wrapper with isolated dark canvas background
    const rootWrapper = container.firstElementChild;
    expect(rootWrapper).toHaveAttribute("dir", "rtl");
    expect(rootWrapper).toHaveAttribute("lang", "fa");
    expect(rootWrapper).toHaveClass("bg-[var(--vault-bg-canvas)]");

    // Top application header must be completely absent
    expect(container.querySelector("header")).toBeNull();
    expect(screen.queryByText("سامانه آرشیو اسناد")).not.toBeInTheDocument();

    // Locked Persian heading, exclusive username + masked password inputs (Q1 = A), Remember-Me, submit CTA, 3D logo slot
    expect(
      screen.getByRole("heading", { name: "ورود به سامانه بایگانی اسناد سازمانی" }),
    ).toBeInTheDocument();

    const usernameInput = screen.getByLabelText("نام کاربری");
    expect(usernameInput).toHaveAttribute("type", "text");
    expect(usernameInput).toHaveAttribute("autocomplete", "username");

    const passwordInput = screen.getByLabelText("رمز عبور");
    expect(passwordInput).toHaveAttribute("type", "password");
    expect(passwordInput).toHaveAttribute("autocomplete", "current-password");

    expect(container.querySelectorAll("input:not([type='checkbox'])")).toHaveLength(2);
    expect(screen.queryByLabelText(/توکن نشست/)).not.toBeInTheDocument();

    const rememberCheckbox = screen.getByRole("checkbox", { name: "مرا به خاطر بسپار" });
    expect(rememberCheckbox).not.toBeChecked();

    expect(screen.getByRole("button", { name: "ورود به سامانه" })).toBeInTheDocument();
    expect(screen.getByTestId("brand-logo-slot")).toBeInTheDocument();

    // Zero links and zero password-recovery/registration prompts
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(screen.queryByText(/فراموشی/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/بازیابی/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ثبت‌نام/i)).not.toBeInTheDocument();

    // Unauthenticated idle render with no stored token must not call login/getMe on mount
    expect(client.login).not.toHaveBeenCalled();
    expect(client.getMe).not.toHaveBeenCalled();
  });

  it("US1: authenticates via POST /api/v1/auth/login on single submit and enters the dark workspace", async () => {
    const user = userEvent.setup();
    const client = makeMockClient();
    const { container } = render(<App apiClient={client} />);

    await user.type(screen.getByLabelText("نام کاربری"), "archive_user");
    await user.type(screen.getByLabelText("رمز عبور"), "V@ult-Pass-2026!");
    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));

    expect(await screen.findByText("کاربر مجاز بایگانی")).toBeInTheDocument();
    expect(container.querySelector("header")).not.toBeNull();
    expect(screen.getByRole("button", { name: "مخزن اسناد" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "ورود به سامانه بایگانی اسناد سازمانی" }),
    ).not.toBeInTheDocument();
    expect(client.login).toHaveBeenCalledWith({
      username: "archive_user",
      password: "V@ult-Pass-2026!",
      remember_me: false,
    });
  });

  it("US2: toggles masked/plain password visibility via left-side button with accessible Persian labels", async () => {
    const user = userEvent.setup();
    const client = makeMockClient();
    render(<App apiClient={client} />);

    const passwordInput = screen.getByLabelText("رمز عبور");
    expect(passwordInput).toHaveAttribute("type", "password");

    const toggleButton = screen.getByRole("button", { name: "نمایش رمز عبور" });
    expect(toggleButton).toHaveAttribute("aria-pressed", "false");

    await user.click(toggleButton);
    expect(passwordInput).toHaveAttribute("type", "text");
    const hideButton = screen.getByRole("button", { name: "مخفی کردن رمز عبور" });
    expect(hideButton).toHaveAttribute("aria-pressed", "true");

    await user.click(hideButton);
    expect(passwordInput).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "نمایش رمز عبور" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("US2: blocks empty and whitespace-only submissions with inline Persian validation and 0 network calls", async () => {
    const user = userEvent.setup();
    const client = makeMockClient();
    render(<App apiClient={client} />);

    // 1. Completely empty submit
    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));
    expect(screen.getByRole("alert")).toHaveTextContent("لطفاً نام کاربری را وارد کنید.");
    expect(client.login).not.toHaveBeenCalled();

    // 2. Typing clears error; valid username + whitespace-only password is blocked client-side
    await user.type(screen.getByLabelText("نام کاربری"), "archive_user");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("رمز عبور"), "   \t  ");

    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));
    expect(screen.getByRole("alert")).toHaveTextContent("لطفاً رمز عبور را وارد کنید.");
    expect(client.login).not.toHaveBeenCalled();
  });

  it("US2: shows loading state and disables form controls during manual verification to block duplicate submits", async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<LoginResponse>();
    const client = makeMockClient({
      login: vi.fn().mockReturnValue(deferred.promise),
    });

    render(<App apiClient={client} />);

    const usernameInput = screen.getByLabelText("نام کاربری");
    const passwordInput = screen.getByLabelText("رمز عبور");
    await user.type(usernameInput, "archive_user");
    await user.type(passwordInput, "V@ult-Pass-2026!");
    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));

    const loadingButton = screen.getByRole("button", { name: "در حال بررسی هویت نشست..." });
    expect(loadingButton).toBeDisabled();
    expect(loadingButton).toHaveAttribute("aria-busy", "true");
    expect(usernameInput).toBeDisabled();
    expect(passwordInput).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "مرا به خاطر بسپار" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "نمایش رمز عبور" })).toBeDisabled();

    // Attempting duplicate clicks while loading must not fire a second login() call
    await user.click(loadingButton);
    expect(client.login).toHaveBeenCalledTimes(1);

    // Token must NOT be persisted until verification resolves
    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();

    deferred.resolve(SAMPLE_LOGIN_RESPONSE);
    expect(await screen.findByText("کاربر مجاز بایگانی")).toBeInTheDocument();
  });

  it("US2: locks LoginPage in loading/disabled state immediately on mount while verifying a stored token", async () => {
    window.sessionStorage.setItem(
      ARCHIVE_TOKEN_STORAGE_KEY,
      "avs_saved_session_token_1234567890abcdef",
    );
    const deferred = createDeferred<AuthStatusResponse>();
    const client = makeMockClient({
      getAuthStatus: vi.fn().mockReturnValue(deferred.promise),
    });

    const { container } = render(<App apiClient={client} />);

    // No workspace header flash; LoginPage is immediately locked in Loading state
    expect(container.querySelector("header")).toBeNull();
    const loadingButton = screen.getByRole("button", { name: "در حال بررسی هویت نشست..." });
    expect(loadingButton).toBeDisabled();
    expect(screen.getByLabelText("نام کاربری")).toBeDisabled();
    expect(screen.getByLabelText("رمز عبور")).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "مرا به خاطر بسپار" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "نمایش رمز عبور" })).toBeDisabled();
    expect(client.getAuthStatus).toHaveBeenCalledTimes(1);

    deferred.resolve(SAMPLE_AUTH_STATUS);
    expect(await screen.findByText("کاربر مجاز بایگانی")).toBeInTheDocument();
    expect(container.querySelector("header")).not.toBeNull();
  });

  it("US2: renders Persian 401/network error alert without leaking credentials and clears both storage tiers on 401", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(
      ARCHIVE_TOKEN_STORAGE_KEY,
      "avs_stale_session_token_1234567890abcdef",
    );
    window.localStorage.setItem(
      ARCHIVE_TOKEN_STORAGE_KEY,
      "avs_stale_local_token_1234567890abcdef",
    );

    const client = makeMockClient({
      getAuthStatus: vi.fn().mockRejectedValueOnce(
        new ApiClientError({
          status: 401,
          code: "UNAUTHORIZED",
          message: "Expired session",
        }),
      ),
      login: vi.fn().mockRejectedValueOnce(new Error("Network down")),
    });

    render(<App apiClient={client} />);

    // 1. Initial mount verification fails with 401 -> clears BOTH storages and displays Persian alert
    const mountAlert = await screen.findByRole("alert");
    expect(mountAlert).toHaveTextContent(
      "احراز هویت نامعتبر یا منقضی است. لطفاً مجدداً وارد شوید.",
    );
    expect(mountAlert.textContent).not.toContain("avs_stale_session_token");
    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(client.getAuthStatus).toHaveBeenCalledTimes(1);

    // 2. Typing clears server error, and network failure renders safe fallback Persian error without leaking password
    const secretPasswordAttempt = "Super-Secret-Password-XYZ-2026!";
    await user.type(screen.getByLabelText("نام کاربری"), "archive_user");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("رمز عبور"), secretPasswordAttempt);

    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));
    const networkAlert = await screen.findByRole("alert");
    expect(networkAlert).toHaveTextContent("خطا در برقراری نشست احراز هویت.");
    expect(networkAlert.textContent).not.toContain(secretPasswordAttempt);
    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("US4: skips LoginPage for pre-authenticated initialMe and returns cleanly to dark LoginPage on sign-out", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, "active-session-token");
    window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, "active-local-token");

    const client = makeMockClient();
    const { container } = render(<App apiClient={client} initialMe={SAMPLE_ME} />);

    // Authenticated v0.1.0 light shell active
    expect(container.querySelector("header")).not.toBeNull();
    expect(container.firstElementChild).toHaveClass("bg-[var(--vault-workspace-canvas)]");
    expect(
      screen.queryByRole("heading", { name: "ورود به سامانه بایگانی اسناد سازمانی" }),
    ).not.toBeInTheDocument();

    // Sign out clears both tiers and returns to full-viewport dark Login Page
    await user.click(screen.getByRole("button", { name: "خروج" }));

    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(container.querySelector("header")).toBeNull();
    expect(container.firstElementChild).toHaveClass("bg-[var(--vault-bg-canvas)]");
    expect(
      screen.getByRole("heading", { name: "ورود به سامانه بایگانی اسناد سازمانی" }),
    ).toBeInTheDocument();
  });

  it("US3: governs sessionStorage vs localStorage via Remember-Me and restores from either tier on startup", async () => {
    const user = userEvent.setup();

    // 1. Unchecked Remember-Me -> sessionStorage only, clears any stale localStorage
    const sessionOnlyToken = "avs_session_only_token_1234567890abcdef";
    window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, "avs_old_local_token_1234567890abcdef");
    const client1 = makeMockClient({
      login: vi.fn().mockResolvedValue({
        ...SAMPLE_LOGIN_RESPONSE,
        access_token: sessionOnlyToken,
      }),
    });
    const firstRender = render(<App apiClient={client1} />);
    expect(await screen.findByText("کاربر مجاز بایگانی")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "خروج" }));
    expect(
      await screen.findByRole("heading", { name: "ورود به سامانه بایگانی اسناد سازمانی" }),
    ).toBeInTheDocument();

    window.localStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, "stale-local-token");
    await user.type(screen.getByLabelText("نام کاربری"), "archive_user");
    await user.type(screen.getByLabelText("رمز عبور"), "V@ult-Pass-2026!");
    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));
    expect(await screen.findByText("کاربر مجاز بایگانی")).toBeInTheDocument();
    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBe(sessionOnlyToken);
    expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    firstRender.unmount();

    // 2. Startup reload restores avs_ session from sessionStorage via getAuthStatus
    const reloadSessionClient = makeMockClient();
    const secondRender = render(<App apiClient={reloadSessionClient} />);
    expect(await screen.findByText("کاربر مجاز بایگانی")).toBeInTheDocument();
    expect(reloadSessionClient.getAuthStatus).toHaveBeenCalledTimes(1);
    secondRender.unmount();

    // 3. Checked Remember-Me -> localStorage only, clears any stale sessionStorage
    const persistentToken = "avs_persistent_local_token_1234567890abcdef";
    window.sessionStorage.clear();
    window.localStorage.clear();
    const client2 = makeMockClient({
      login: vi.fn().mockResolvedValue({
        ...SAMPLE_LOGIN_RESPONSE,
        access_token: persistentToken,
      }),
    });
    const thirdRender = render(<App apiClient={client2} />);
    await user.type(screen.getByLabelText("نام کاربری"), "archive_user");
    await user.type(screen.getByLabelText("رمز عبور"), "V@ult-Pass-2026!");
    await user.click(screen.getByRole("checkbox", { name: "مرا به خاطر بسپار" }));
    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));
    expect(await screen.findByText("کاربر مجاز بایگانی")).toBeInTheDocument();
    expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBe(persistentToken);
    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
    thirdRender.unmount();

    // 4. Startup reload restores session from localStorage
    const reloadLocalClient = makeMockClient();
    render(<App apiClient={reloadLocalClient} />);
    expect(await screen.findByText("کاربر مجاز بایگانی")).toBeInTheDocument();
    expect(reloadLocalClient.getAuthStatus).toHaveBeenCalledTimes(1);
  });

  it("US3: degrades gracefully to RAM memory fallback when browser storage throws SecurityError", async () => {
    const user = userEvent.setup();
    const securityError = new DOMException("Storage disabled", "SecurityError");

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw securityError;
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw securityError;
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw securityError;
    });

    // Direct tokenStorage RAM fallback verification
    writeStoredToken("ram-only-token", true);
    expect(readStoredToken()).toEqual({ token: "ram-only-token", persistence: "none" });
    clearStoredToken();
    expect(readStoredToken()).toEqual({ token: "", persistence: "none" });

    // Full App login flow under blocked browser storage must succeed without crashing
    const ramToken = "avs_in_memory_valid_token_1234567890abcdef";
    const client = makeMockClient({
      login: vi.fn().mockResolvedValue({
        ...SAMPLE_LOGIN_RESPONSE,
        access_token: ramToken,
      }),
    });
    render(<App apiClient={client} />);
    await user.type(screen.getByLabelText("نام کاربری"), "archive_user");
    await user.type(screen.getByLabelText("رمز عبور"), "V@ult-Pass-2026!");
    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));

    expect(await screen.findByText("کاربر مجاز بایگانی")).toBeInTheDocument();
    expect(readStoredToken()).toEqual({ token: ramToken, persistence: "none" });

    // Sign-out clears RAM fallback cleanly
    await user.click(screen.getByRole("button", { name: "خروج" }));
    expect(
      await screen.findByRole("heading", { name: "ورود به سامانه بایگانی اسناد سازمانی" }),
    ).toBeInTheDocument();
    expect(readStoredToken()).toEqual({ token: "", persistence: "none" });
  });

  it("US3: supports single-point BrandLogoSlot swapping and responsive overflow-safe layout classes", () => {
    // 1. Default desktop 3D brand logo image (local Vite-imported PNG)
    const { rerender } = render(<BrandLogoSlot size="desktop" />);
    const slot = screen.getByTestId("brand-logo-slot");
    expect(slot).toHaveAttribute("data-logo-size", "desktop");
    expect(slot).toHaveClass("h-[72px]", "w-[72px]", "vault-logo-tile");
    const defaultImg = screen.getByRole("img", { name: "نشان سامانه بایگانی اسناد سازمانی" });
    expect(defaultImg).toBeInTheDocument();
    expect(defaultImg.getAttribute("src")).toBeTruthy();

    // 2. Swapping to image asset (`logoSrc`) on mobile size
    rerender(
      <BrandLogoSlot
        size="mobile"
        logoSrc="/assets/final-brand-logo.svg"
        logoAlt="نشان نهایی سازمان"
      />,
    );
    expect(slot).toHaveAttribute("data-logo-size", "mobile");
    expect(slot).toHaveClass("h-16", "w-16");
    const img = screen.getByRole("img", { name: "نشان نهایی سازمان" });
    expect(img).toHaveAttribute("src", "/assets/final-brand-logo.svg");

    // 3. Swapping to custom React emblem node (`customEmblem`)
    rerender(<BrandLogoSlot customEmblem={<span data-testid="custom-brand-mark">نشان</span>} />);
    expect(screen.getByTestId("custom-brand-mark")).toBeInTheDocument();
    cleanup();

    // 4. Responsive overflow containment classes on LoginPage container & credential inputs
    const client = makeMockClient();
    const { container } = render(<App apiClient={client} />);
    const mainEl = container.querySelector("main");
    expect(mainEl).toHaveClass("overflow-x-hidden", "overflow-y-auto");

    const usernameInput = screen.getByLabelText("نام کاربری");
    expect(usernameInput).toHaveClass("w-full", "min-w-0");

    const passwordInput = screen.getByLabelText("رمز عبور");
    expect(passwordInput).toHaveClass("w-full", "min-w-0", "pl-12", "pr-4");
  });
});
