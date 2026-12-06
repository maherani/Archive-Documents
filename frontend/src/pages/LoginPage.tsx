import React, { useState } from "react";

import { BrandLogoSlot } from "../components/BrandLogoSlot";
import {
  AuthErrorIcon,
  EyeIcon,
  EyeOffIcon,
  LoadingSpinnerIcon,
  LoginRtlIcon,
} from "../components/LoginIcons";

export interface LoginPageProps {
  /** Invoked only with a non-empty trimmed Bearer token when not loading. */
  onSubmit: (token: string, rememberMe: boolean) => Promise<void> | void;
  /** True during manual verification or initial saved-session check on mount. */
  loading: boolean;
  /** Server/network Persian authentication error message from App. */
  authError: string | null;
  /** Optional callback invoked when the user edits the token input to clear stale server errors. */
  onClearAuthError?: () => void;
}

const EMPTY_TOKEN_ERROR_MESSAGE = "لطفاً توکن نشست سازمانی را وارد کنید.";

/**
 * Full-viewport, 100% Persian RTL deep-dark Login Page (Slice 1 of `002-vault-ui-redesign`).
 *
 * Implements locked visual frames `13:27` (Desktop), `13:57` (Mobile), `13:87`,
 * `13:116` (Error), and `13:144` (Loading), paired with the independent top-edge
 * `BrandLogoSlot` (`13:21`) and strictly zero secondary links (`FR-007`).
 */
export const LoginPage: React.FC<LoginPageProps> = ({
  onSubmit,
  loading,
  authError,
  onClearAuthError,
}) => {
  const [tokenInput, setTokenInput] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const activeError = validationError ?? authError;

  const handleTokenChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setTokenInput(event.target.value);
    if (validationError) {
      setValidationError(null);
    }
    if (authError && onClearAuthError) {
      onClearAuthError();
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) {
      return;
    }

    const cleanedToken = tokenInput.trim();
    if (!cleanedToken) {
      setValidationError(EMPTY_TOKEN_ERROR_MESSAGE);
      return;
    }

    setValidationError(null);
    void onSubmit(cleanedToken, rememberMe);
  };

  return (
    <main
      aria-label="صفحه ورود به سامانه بایگانی اسناد سازمانی"
      className="relative flex min-h-screen w-full items-center justify-center overflow-x-hidden overflow-y-auto bg-[var(--vault-bg-canvas)] px-6 py-12 text-[var(--vault-text-primary)]"
    >
      {/* Subtle atmospheric orange canvas aura behind the login card */}
      <div
        aria-hidden="true"
        className="vault-canvas-aura pointer-events-none fixed inset-0"
      />

      {/* Responsive card container with top clearance so the straddling 3D logo never clips */}
      <div className="relative z-10 w-full max-w-[342px] pt-8 sm:max-w-[440px] sm:pt-9">
        <section
          aria-labelledby="vault-login-heading"
          className="vault-login-card relative w-full px-6 pb-7 pt-[54px] sm:px-9 sm:pb-9 sm:pt-[60px]"
        >
          {/* Diffused ambient orange glow anchored behind the top-edge 3D brand logo */}
          <div
            aria-hidden="true"
            className="vault-logo-glow pointer-events-none absolute left-1/2 top-0 h-[110px] w-[210px] -translate-x-1/2 -translate-y-1/2 sm:h-[126px] sm:w-[250px]"
          />

          {/* Independent single-point swappable 3D brand logo straddling top edge of card */}
          <div className="absolute left-1/2 top-0 z-10 -translate-x-1/2 -translate-y-1/2">
            <BrandLogoSlot className="h-16 w-16 sm:h-[72px] sm:w-[72px]" />
          </div>

          <h1
            id="vault-login-heading"
            className="text-center text-[17px] font-bold leading-[28px] tracking-tight text-[var(--vault-text-primary)] sm:text-[19px] sm:leading-[32px]"
          >
            ورود به سامانه بایگانی اسناد سازمانی
          </h1>

          <form
            onSubmit={handleSubmit}
            noValidate
            aria-busy={loading}
            className="mt-5 flex flex-col gap-4 sm:mt-6 sm:gap-[18px]"
          >
            {/* Single masked Bearer session token input matching v0.1.0 auth contract (FR-005) */}
            <div className="flex flex-col gap-2">
              <label
                htmlFor="enterprise-session-token"
                className="block text-right text-[13px] font-medium leading-[20px] text-[var(--vault-text-secondary)]"
              >
                توکن نشست سازمانی (OIDC / JWT)
              </label>

              <div className="relative w-full">
                <input
                  id="enterprise-session-token"
                  name="enterpriseSessionToken"
                  type={showToken ? "text" : "password"}
                  value={tokenInput}
                  onChange={handleTokenChange}
                  disabled={loading}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={Boolean(activeError)}
                  aria-describedby={activeError ? "login-error-alert" : undefined}
                  placeholder="توکن نشست سازمانی خود را وارد کنید..."
                  className={`h-12 w-full min-w-0 rounded-[var(--vault-radius-input)] bg-[var(--vault-surface-input)] pl-12 pr-4 text-right text-[15px] font-normal leading-[22px] text-[var(--vault-text-primary)] transition-colors placeholder:text-right placeholder:text-[13px] placeholder:font-normal placeholder:leading-[22px] placeholder:text-[var(--vault-text-muted)] focus:border-[var(--vault-accent-orange-start)] focus:outline-none focus:ring-2 focus:ring-[#F26513]/25 disabled:cursor-not-allowed disabled:opacity-60 ${
                    activeError
                      ? "border-[1.25px] border-[var(--vault-error-border)]"
                      : "border border-[var(--vault-border-input)]"
                  }`}
                />

                {/* Left-side visibility toggle icon consistent with RTL reading order (FR-006) */}
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  disabled={loading}
                  aria-label={showToken ? "مخفی کردن توکن نشست" : "نمایش توکن نشست"}
                  aria-pressed={showToken}
                  className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--vault-text-muted)] transition-colors hover:text-[var(--vault-text-primary)] focus:outline-none focus:ring-2 focus:ring-[#F26513]/50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {showToken ? (
                    <EyeOffIcon className="h-5 w-5" />
                  ) : (
                    <EyeIcon className="h-5 w-5" />
                  )}
                </button>
              </div>
            </div>

            {/* Dark-harmonious Persian error banner for validation or authentication failures (13:116) */}
            {activeError && (
              <div
                id="login-error-alert"
                role="alert"
                aria-live="assertive"
                className="flex items-start gap-2.5 rounded-[12px] border border-[var(--vault-error-border)] bg-[var(--vault-error-bg)] px-3.5 py-2.5 text-right text-[12px] font-medium leading-[20px] text-[var(--vault-error-text)]"
              >
                <AuthErrorIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vault-error-text)]" />
                <span className="min-w-0 break-words">{activeError}</span>
              </div>
            )}

            {/* Right-aligned Remember-Me checkbox governing sessionStorage vs localStorage (FR-008) */}
            <div className="flex items-center justify-start">
              <label
                htmlFor="remember-me-checkbox"
                className={`inline-flex select-none items-center gap-2.5 text-[13px] font-normal leading-[20px] text-[var(--vault-text-secondary)] ${
                  loading ? "cursor-not-allowed opacity-60" : "cursor-pointer"
                }`}
              >
                <span className="relative flex h-[18px] w-[18px] shrink-0 items-center justify-center">
                  <input
                    id="remember-me-checkbox"
                    name="rememberMe"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(event) => setRememberMe(event.target.checked)}
                    disabled={loading}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border-[1.5px] border-[var(--vault-border-checkbox)] bg-[var(--vault-surface-input)] transition-colors peer-checked:border-[var(--vault-accent-orange-start)] peer-checked:bg-[var(--vault-accent-orange-start)] peer-focus-visible:ring-2 peer-focus-visible:ring-[#F26513]/60 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[var(--vault-surface-card)]"
                  >
                    {rememberMe && (
                      <svg
                        viewBox="0 0 12 12"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        className="h-3 w-3"
                      >
                        <path d="M2.25 6.25 4.75 8.75 9.75 3.5" />
                      </svg>
                    )}
                  </span>
                </span>
                <span>مرا به خاطر بسپار</span>
              </label>
            </div>

            {/* Full-width glowing orange submit button with idle/loading states (13:27 / 13:144) */}
            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="vault-btn-primary mt-1 flex h-12 w-full items-center justify-center gap-2 px-4 text-[15px] font-semibold leading-[24px] text-white transition-[filter,opacity,box-shadow] focus:outline-none focus:ring-2 focus:ring-[#F26513]/70 focus:ring-offset-2 focus:ring-offset-[var(--vault-surface-card)] disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <LoadingSpinnerIcon className="h-5 w-5 shrink-0" />
                  <span>در حال بررسی هویت نشست...</span>
                </>
              ) : (
                <>
                  <span>ورود به سامانه</span>
                  <LoginRtlIcon className="h-5 w-5 shrink-0" />
                </>
              )}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
};
