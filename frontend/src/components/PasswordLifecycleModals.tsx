import React, { useMemo, useState } from "react";

import {
  ApiClientError,
  type AdminSetPasswordResponse,
  type ArchiveApiClient,
  type ChangePasswordResponse,
  type MeResponse,
  type UserResponse,
} from "../api/client";
import {
  evaluatePasswordPolicy,
  formatAuthErrorMessage,
  validatePasswordConfirmation,
  type PasswordPolicyEvaluation,
} from "../utils/authPassword";
import { BrandLogoSlot } from "./BrandLogoSlot";
import { DarkModalShell } from "./DarkModalShell";
import {
  AuthErrorIcon,
  EyeIcon,
  EyeOffIcon,
  LoadingSpinnerIcon,
} from "./LoginIcons";
import { CheckIcon, KeyIcon, LogoutIcon, ShieldLockIcon } from "./WorkspaceIcons";

interface PasswordInputFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  autoComplete: string;
  disabled?: boolean;
  invalid?: boolean;
  showAriaLabel: string;
  hideAriaLabel: string;
  variant?: "card" | "modal";
}

const PasswordInputField: React.FC<PasswordInputFieldProps> = ({
  id,
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  disabled = false,
  invalid = false,
  showAriaLabel,
  hideAriaLabel,
  variant = "modal",
}) => {
  const [visible, setVisible] = useState(false);

  const inputClassName =
    variant === "card"
      ? `h-12 w-full min-w-0 rounded-[var(--vault-radius-input)] bg-[var(--vault-surface-input)] pl-12 pr-4 text-left text-[15px] font-normal leading-[22px] text-[var(--vault-text-primary)] transition-colors placeholder:text-right placeholder:text-[13px] placeholder:text-[var(--vault-text-muted)] focus:border-[var(--vault-accent-orange-start)] focus:outline-none focus:ring-2 focus:ring-[#F26513]/25 disabled:cursor-not-allowed disabled:opacity-60 ${
          invalid
            ? "border-[1.25px] border-[var(--vault-error-border)]"
            : "border border-[var(--vault-border-input)]"
        }`
      : `h-[40px] w-full min-w-0 rounded-[8px] bg-[var(--vault-surface-elevated)] pl-11 pr-3 text-left text-[13px] text-[var(--vault-workspace-text-primary)] placeholder:text-right placeholder:text-[12px] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring disabled:cursor-not-allowed disabled:opacity-60 ${
          invalid
            ? "border border-[var(--vault-error-border)]"
            : "border border-[var(--vault-border-divider)]"
        }`;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className={
          variant === "card"
            ? "block text-right text-[13px] font-medium leading-[20px] text-[var(--vault-text-secondary)]"
            : "block text-right text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
        }
      >
        {label}
      </label>

      <div className="relative w-full">
        <input
          id={id}
          type={visible ? "text" : "password"}
          dir="ltr"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          autoComplete={autoComplete}
          spellCheck={false}
          aria-invalid={invalid || undefined}
          placeholder={placeholder}
          className={inputClassName}
        />

        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          disabled={disabled}
          aria-label={visible ? hideAriaLabel : showAriaLabel}
          aria-pressed={visible}
          className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--vault-workspace-text-muted)] transition-colors hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          {visible ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
};

interface PasswordPolicyChecklistProps {
  evaluation: PasswordPolicyEvaluation;
  hasTyped: boolean;
  includeDistinctFromCurrent?: boolean;
}

const PasswordPolicyChecklist: React.FC<PasswordPolicyChecklistProps> = ({
  evaluation,
  hasTyped,
  includeDistinctFromCurrent = false,
}) => {
  const items: Array<{ key: string; met: boolean; label: string }> = [
    {
      key: "length",
      met: hasTyped && evaluation.rules.length,
      label: "طول ۱۲ تا ۱۲۸ کاراکتر",
    },
    {
      key: "complexity",
      met: hasTyped && evaluation.rules.complexity3Of4,
      label: "حداقل ۳ از ۴ دسته (حروف بزرگ، حروف کوچک، ارقام، نمادها)",
    },
    {
      key: "controls",
      met: hasTyped && evaluation.rules.noControlOrWhitespaceOnly,
      label: "بدون کاراکتر کنترلی و غیرخالی (فاصله در عبارت عبور حفظ می‌شود)",
    },
    {
      key: "username",
      met: hasTyped && evaluation.rules.notSimilarToUsername,
      label: "عدم تشابه یا هم‌پوشانی با نام کاربری",
    },
  ];

  if (includeDistinctFromCurrent) {
    items.push({
      key: "distinct",
      met: hasTyped && evaluation.rules.distinctFromCurrent,
      label: "متفاوت از رمز عبور فعلی",
    });
  }

  return (
    <div
      data-testid="password-policy-checklist"
      className="rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-3"
    >
      <div className="mb-2 text-[11px] font-semibold text-[var(--vault-workspace-text-secondary)]">
        الزامات امنیتی رمز عبور
      </div>
      <ul className="space-y-1.5 text-[11px] leading-5">
        {items.map((item) => (
          <li
            key={item.key}
            data-rule-met={item.met ? "true" : "false"}
            className={`flex items-start gap-2 ${
              item.met
                ? "text-[var(--vault-semantic-success)]"
                : "text-[var(--vault-workspace-text-muted)]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                item.met
                  ? "border-[#22C55E]/40 bg-[var(--vault-semantic-success-tint)] text-[var(--vault-semantic-success)]"
                  : "border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)]"
              }`}
            >
              {item.met && <CheckIcon className="h-2.5 w-2.5" />}
            </span>
            <span className="min-w-0 break-words">{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

/* ============================================================================
 * 1. MandatoryPasswordChangeScreen (Full-viewport dark RTL forced rotation)
 * ============================================================================ */

export interface MandatoryPasswordChangeScreenProps {
  client: ArchiveApiClient;
  me: MeResponse;
  onPasswordChanged: (response: ChangePasswordResponse) => void;
  onSignOut: () => Promise<void> | void;
  onUnauthorized?: (persianMessage?: string) => void;
  signOutError?: string | null;
}

export const MandatoryPasswordChangeScreen: React.FC<MandatoryPasswordChangeScreenProps> = ({
  client,
  me,
  onPasswordChanged,
  onSignOut,
  onUnauthorized,
  signOutError,
}) => {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const policy = useMemo(
    () =>
      evaluatePasswordPolicy(newPassword, {
        username: me.user.username,
        currentPassword,
      }),
    [currentPassword, me.user.username, newPassword],
  );

  const activeError = error ?? signOutError ?? null;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || signingOut) return;

    if (!currentPassword || currentPassword.trim().length === 0) {
      setError("لطفاً رمز عبور فعلی (موقت) را وارد کنید.");
      return;
    }
    if (!policy.valid) {
      setError(policy.firstError ?? "رمز عبور جدید با سیاست‌های امنیتی مطابقت ندارد.");
      return;
    }
    const confirmErr = validatePasswordConfirmation(newPassword, confirmPassword);
    if (confirmErr) {
      setError(confirmErr);
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const result = await client.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      onPasswordChanged(result);
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.status === 401) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatAuthErrorMessage(err, "change_password"));
    } finally {
      setBusy(false);
    }
  };

  const handleSignOutClick = async () => {
    if (busy || signingOut) return;
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div
      dir="rtl"
      lang="fa"
      data-testid="mandatory-password-change-screen"
      className="min-h-screen bg-[var(--vault-bg-canvas)] text-[var(--vault-text-primary)]"
    >
      <main
        aria-label="صفحه تغییر اجباری رمز عبور"
        className="relative flex min-h-screen w-full items-center justify-center overflow-x-hidden overflow-y-auto bg-[var(--vault-bg-canvas)] px-4 py-12 sm:px-6"
      >
        <div
          aria-hidden="true"
          className="vault-canvas-aura pointer-events-none fixed inset-0"
        />

        <div className="relative z-10 w-full max-w-[342px] pt-8 sm:max-w-[480px] sm:pt-9">
          <section
            aria-labelledby="mandatory-pw-heading"
            className="vault-login-card relative w-full px-5 pb-7 pt-[54px] sm:px-8 sm:pb-8 sm:pt-[60px]"
          >
            <div
              aria-hidden="true"
              className="vault-logo-glow pointer-events-none absolute left-1/2 top-0 h-[110px] w-[210px] -translate-x-1/2 -translate-y-1/2 sm:h-[126px] sm:w-[250px]"
            />

            <div className="absolute left-1/2 top-0 z-10 -translate-x-1/2 -translate-y-1/2">
              <BrandLogoSlot className="h-16 w-16 sm:h-[72px] sm:w-[72px]" />
            </div>

            <div className="space-y-1.5 text-center">
              <h1
                id="mandatory-pw-heading"
                className="text-[17px] font-bold leading-[28px] text-[var(--vault-text-primary)] sm:text-[19px]"
              >
                تغییر اجباری رمز عبور
              </h1>
              <p className="text-[12px] text-[var(--vault-text-secondary)]">
                کاربر:{" "}
                <span className="font-semibold text-[var(--vault-text-primary)]">
                  {me.user.display_name}
                </span>{" "}
                (
                <span dir="ltr" className="font-mono text-[11px]">
                  {me.user.username}
                </span>
                )
              </p>
            </div>

            {/* Non-blocking security advisory */}
            <div className="mt-4 flex items-start gap-2.5 rounded-[10px] border border-[#F59E0B]/30 bg-[var(--vault-semantic-warning-tint)] px-3.5 py-2.5 text-right text-[12px] leading-5 text-[var(--vault-semantic-warning)]">
              <ShieldLockIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0 break-words">
                برای ادامه کار با سامانه بایگانی اسناد، ابتدا باید رمز عبور جدید و امن تنظیم کنید. پس
                از ثبت، تمام نشست‌های قبلی شما بلافاصله ابطال می‌شوند.
              </span>
            </div>

            <form
              onSubmit={handleSubmit}
              noValidate
              aria-busy={busy}
              className="mt-5 flex flex-col gap-4"
            >
              <fieldset disabled={busy || signingOut} className="min-w-0 space-y-3.5">
                <PasswordInputField
                  id="mandatory-current-password"
                  label="رمز عبور فعلی (موقت)"
                  value={currentPassword}
                  onChange={(val) => {
                    setCurrentPassword(val);
                    setError(null);
                  }}
                  placeholder="رمز عبور فعلی خود را وارد کنید..."
                  autoComplete="current-password"
                  disabled={busy || signingOut}
                  invalid={Boolean(activeError)}
                  showAriaLabel="نمایش رمز عبور فعلی"
                  hideAriaLabel="مخفی کردن رمز عبور فعلی"
                  variant="card"
                />

                <PasswordInputField
                  id="mandatory-new-password"
                  label="رمز عبور جدید"
                  value={newPassword}
                  onChange={(val) => {
                    setNewPassword(val);
                    setError(null);
                  }}
                  placeholder="حداقل ۱۲ کاراکتر امن..."
                  autoComplete="new-password"
                  disabled={busy || signingOut}
                  invalid={Boolean(activeError)}
                  showAriaLabel="نمایش رمز عبور جدید"
                  hideAriaLabel="مخفی کردن رمز عبور جدید"
                  variant="card"
                />

                <PasswordInputField
                  id="mandatory-confirm-password"
                  label="تکرار رمز عبور جدید"
                  value={confirmPassword}
                  onChange={(val) => {
                    setConfirmPassword(val);
                    setError(null);
                  }}
                  placeholder="رمز عبور جدید را مجدداً وارد کنید..."
                  autoComplete="new-password"
                  disabled={busy || signingOut}
                  invalid={Boolean(activeError)}
                  showAriaLabel="نمایش تکرار رمز عبور جدید"
                  hideAriaLabel="مخفی کردن تکرار رمز عبور جدید"
                  variant="card"
                />

                <PasswordPolicyChecklist
                  evaluation={policy}
                  hasTyped={newPassword.length > 0}
                  includeDistinctFromCurrent
                />
              </fieldset>

              {activeError && (
                <div
                  role="alert"
                  aria-live="assertive"
                  className="flex items-start gap-2.5 rounded-[12px] border border-[var(--vault-error-border)] bg-[var(--vault-error-bg)] px-3.5 py-2.5 text-right text-[12px] font-medium leading-[20px] text-[var(--vault-error-text)]"
                >
                  <AuthErrorIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vault-error-text)]" />
                  <span className="min-w-0 break-words">{activeError}</span>
                </div>
              )}

              <div className="mt-1 flex flex-col gap-2.5">
                <button
                  type="submit"
                  disabled={busy || signingOut}
                  aria-busy={busy}
                  className="vault-btn-primary flex h-12 w-full items-center justify-center gap-2 px-4 text-[14px] font-semibold text-white transition-[filter,opacity,box-shadow] focus:outline-none focus:ring-2 focus:ring-[#F26513]/70 focus:ring-offset-2 focus:ring-offset-[var(--vault-surface-card)] disabled:cursor-not-allowed"
                >
                  {busy ? (
                    <>
                      <LoadingSpinnerIcon className="h-5 w-5 shrink-0" />
                      <span>در حال ثبت رمز عبور جدید...</span>
                    </>
                  ) : (
                    <span>ثبت رمز عبور جدید و ورود به سامانه</span>
                  )}
                </button>

                <button
                  type="button"
                  aria-label="خروج"
                  disabled={busy || signingOut}
                  onClick={() => void handleSignOutClick()}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-4 text-[13px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] disabled:cursor-not-allowed disabled:opacity-50 vault-focus-ring"
                >
                  <LogoutIcon className="h-4 w-4 shrink-0" />
                  <span>{signingOut ? "در حال خروج..." : "خروج از سامانه"}</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
};

/* ============================================================================
 * 2. SelfChangePasswordModal (Top-bar voluntary rotation via DarkModalShell)
 * ============================================================================ */

export interface SelfChangePasswordModalProps {
  client: ArchiveApiClient;
  username: string;
  onClose: () => void;
  onSuccess: (response: ChangePasswordResponse) => void;
  onUnauthorized?: (persianMessage?: string) => void;
}

export const SelfChangePasswordModal: React.FC<SelfChangePasswordModalProps> = ({
  client,
  username,
  onClose,
  onSuccess,
  onUnauthorized,
}) => {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const policy = useMemo(
    () =>
      evaluatePasswordPolicy(newPassword, {
        username,
        currentPassword,
      }),
    [currentPassword, newPassword, username],
  );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;

    if (!currentPassword || currentPassword.trim().length === 0) {
      setError("لطفاً رمز عبور فعلی را وارد کنید.");
      return;
    }
    if (!policy.valid) {
      setError(policy.firstError ?? "رمز عبور جدید با سیاست‌های امنیتی مطابقت ندارد.");
      return;
    }
    const confirmErr = validatePasswordConfirmation(newPassword, confirmPassword);
    if (confirmErr) {
      setError(confirmErr);
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const result = await client.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      onSuccess(result);
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.status === 401) {
        onClose();
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatAuthErrorMessage(err, "change_password"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DarkModalShell
      ariaLabel="تغییر رمز عبور حساب کاربری"
      title="تغییر رمز عبور"
      subtitle={
        <span className="text-[11px] text-[var(--vault-workspace-text-secondary)]">
          حساب کاربری:{" "}
          <span dir="ltr" className="font-mono">
            {username}
          </span>
        </span>
      }
      headerIcon={<KeyIcon className="h-4 w-4" />}
      busy={busy}
      submitLabel="ثبت رمز عبور جدید"
      submittingLabel="در حال تغییر رمز عبور..."
      onSubmit={handleSubmit}
      onClose={onClose}
      testId="self-change-password-modal"
    >
      <div className="flex items-start gap-2 rounded-[10px] border border-[#38BDF8]/25 bg-[var(--vault-semantic-info-tint)] px-3 py-2 text-[11px] leading-5 text-[var(--vault-semantic-info)]">
        <ShieldLockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 break-words">
          پس از تغییر رمز عبور، تمام نشست‌های فعال دیگر شما بلافاصله ابطال شده و نشست فعلی با توکن
          جدید ادامه می‌یابد.
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[10px] border border-[var(--vault-error-border)] bg-[var(--vault-error-bg)] px-3 py-2 text-[12px] font-medium text-[var(--vault-error-text)]"
        >
          <AuthErrorIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      <PasswordInputField
        id="self-current-password"
        label="رمز عبور فعلی *"
        value={currentPassword}
        onChange={(val) => {
          setCurrentPassword(val);
          setError(null);
        }}
        placeholder="رمز عبور فعلی را وارد کنید..."
        autoComplete="current-password"
        disabled={busy}
        invalid={Boolean(error)}
        showAriaLabel="نمایش رمز عبور فعلی"
        hideAriaLabel="مخفی کردن رمز عبور فعلی"
      />

      <PasswordInputField
        id="self-new-password"
        label="رمز عبور جدید *"
        value={newPassword}
        onChange={(val) => {
          setNewPassword(val);
          setError(null);
        }}
        placeholder="حداقل ۱۲ کاراکتر امن..."
        autoComplete="new-password"
        disabled={busy}
        invalid={Boolean(error)}
        showAriaLabel="نمایش رمز عبور جدید"
        hideAriaLabel="مخفی کردن رمز عبور جدید"
      />

      <PasswordInputField
        id="self-confirm-password"
        label="تکرار رمز عبور جدید *"
        value={confirmPassword}
        onChange={(val) => {
          setConfirmPassword(val);
          setError(null);
        }}
        placeholder="رمز عبور جدید را مجدداً وارد کنید..."
        autoComplete="new-password"
        disabled={busy}
        invalid={Boolean(error)}
        showAriaLabel="نمایش تکرار رمز عبور جدید"
        hideAriaLabel="مخفی کردن تکرار رمز عبور جدید"
      />

      <PasswordPolicyChecklist
        evaluation={policy}
        hasTyped={newPassword.length > 0}
        includeDistinctFromCurrent
      />
    </DarkModalShell>
  );
};

/* ============================================================================
 * 3. AdminSetPasswordModal (Super Admin initial provisioning / reset)
 * ============================================================================ */

export interface AdminSetPasswordModalProps {
  client: ArchiveApiClient;
  targetUser: UserResponse;
  mode?: "initial" | "reset";
  onClose: () => void;
  onSuccess: (response: AdminSetPasswordResponse, targetUser: UserResponse) => void;
  onUnauthorized?: (persianMessage?: string) => void;
}

export const AdminSetPasswordModal: React.FC<AdminSetPasswordModalProps> = ({
  client,
  targetUser,
  mode = "reset",
  onClose,
  onSuccess,
  onUnauthorized,
}) => {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const policy = useMemo(
    () =>
      evaluatePasswordPolicy(newPassword, {
        username: targetUser.username,
      }),
    [newPassword, targetUser.username],
  );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;

    if (!policy.valid) {
      setError(policy.firstError ?? "رمز عبور با سیاست‌های امنیتی سامانه مطابقت ندارد.");
      return;
    }
    const confirmErr = validatePasswordConfirmation(newPassword, confirmPassword);
    if (confirmErr) {
      setError(confirmErr);
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const result = await client.adminSetUserPassword(targetUser.id, {
        password: newPassword,
        must_change_password: mustChangePassword,
      });
      onSuccess(result, targetUser);
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.status === 401) {
        onClose();
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatAuthErrorMessage(err, "admin_set_password"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DarkModalShell
      ariaLabel={`تنظیم / بازنشانی رمز عبور ${targetUser.display_name}`}
      title={mode === "initial" ? "تنظیم رمز عبور اولیه کاربر" : "تنظیم / بازنشانی رمز عبور کاربر"}
      subtitle={
        <span className="text-[11px] text-[var(--vault-workspace-text-secondary)]">
          {targetUser.display_name} ·{" "}
          <span dir="ltr" className="tabular-cell font-mono">
            {targetUser.username}
          </span>
        </span>
      }
      headerIcon={<KeyIcon className="h-4 w-4" />}
      busy={busy}
      submitLabel="ثبت رمز عبور کاربر"
      submittingLabel="در حال ثبت رمز عبور..."
      onSubmit={handleSubmit}
      onClose={onClose}
      testId="admin-set-password-modal"
    >
      <div className="flex items-start gap-2 rounded-[10px] border border-[#F59E0B]/30 bg-[var(--vault-semantic-warning-tint)] px-3 py-2 text-[11px] leading-5 text-[var(--vault-semantic-warning)]">
        <ShieldLockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 break-words">
          تنظیم یا بازنشانی رمز عبور بلافاصله تمام نشست‌های فعال این کاربر را ابطال کرده، قفل موقت
          حساب را رفع می‌کند و در گزارش ممیزی ثبت می‌شود.
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[10px] border border-[var(--vault-error-border)] bg-[var(--vault-error-bg)] px-3 py-2 text-[12px] font-medium text-[var(--vault-error-text)]"
        >
          <AuthErrorIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      <PasswordInputField
        id="admin-target-new-password"
        label="رمز عبور جدید *"
        value={newPassword}
        onChange={(val) => {
          setNewPassword(val);
          setError(null);
        }}
        placeholder="حداقل ۱۲ کاراکتر امن..."
        autoComplete="new-password"
        disabled={busy}
        invalid={Boolean(error)}
        showAriaLabel="نمایش رمز عبور جدید"
        hideAriaLabel="مخفی کردن رمز عبور جدید"
      />

      <PasswordInputField
        id="admin-target-confirm-password"
        label="تکرار رمز عبور جدید *"
        value={confirmPassword}
        onChange={(val) => {
          setConfirmPassword(val);
          setError(null);
        }}
        placeholder="رمز عبور جدید را مجدداً وارد کنید..."
        autoComplete="new-password"
        disabled={busy}
        invalid={Boolean(error)}
        showAriaLabel="نمایش تکرار رمز عبور جدید"
        hideAriaLabel="مخفی کردن تکرار رمز عبور جدید"
      />

      <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3.5 py-2.5 text-[12px] text-[var(--vault-workspace-text-primary)]">
        <input
          type="checkbox"
          checked={mustChangePassword}
          onChange={(e) => setMustChangePassword(e.target.checked)}
          className="h-4 w-4 rounded border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] accent-[#F26513]"
        />
        <span>الزام به تغییر رمز در اولین ورود</span>
      </label>

      <PasswordPolicyChecklist evaluation={policy} hasTyped={newPassword.length > 0} />
    </DarkModalShell>
  );
};
