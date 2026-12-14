import React, { useEffect, useRef } from "react";

import { CloseIcon, SpinnerIcon } from "./WorkspaceIcons";

export interface DarkModalShellProps {
  ariaLabel: string;
  title: string;
  subtitle?: React.ReactNode;
  headerIcon?: React.ReactNode;
  maxWidthClass?: string;
  busy: boolean;
  submitLabel: string;
  submittingLabel: string;
  submitVariant?: "orange" | "danger";
  submitDisabled?: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  testId?: string;
  children: React.ReactNode;
}

/**
 * Shared dark RTL archival modal shell (`z-50`) for Slice 4 document workflow dialogs.
 *
 * Design & reliability contracts:
 * - Consumes exclusively the 36 existing `Vault Dark Tokens` (zero new CSS variables).
 * - Stacks cleanly at `z-50` above Slice 3's `z-40` `DocumentInspectorDrawer`.
 * - Enforces sticky `#12161E` header, scrollable `#0E1116` body inside `<fieldset disabled={busy}>`,
 *   and sticky `#12161E` footer with strictly one primary orange CTA (`.vault-cta-orange`)
 *   beside a secondary dark «انصراف» button.
 * - Attaches `Escape` handling at `document` (bubble phase below `window`) with `stopPropagation()`
 *   so real-browser and `userEvent.keyboard("{Escape}")` dismissal closes only the top `z-50` modal
 *   without touching an underlying `z-40` drawer or breaking unmodified `window`-dispatched drawer tests.
 * - Captures and safely restores keyboard focus on close while locking dismissal during `busy`.
 */
export const DarkModalShell: React.FC<DarkModalShellProps> = ({
  ariaLabel,
  title,
  subtitle,
  headerIcon,
  maxWidthClass = "max-w-[540px]",
  busy,
  submitLabel,
  submittingLabel,
  submitVariant = "orange",
  submitDisabled = false,
  onSubmit,
  onClose,
  testId,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Capture triggering element on mount, move focus inside the dialog, and restore safely on unmount.
  useEffect(() => {
    const previousActive =
      window.document.activeElement instanceof HTMLElement
        ? window.document.activeElement
        : null;

    if (panelRef.current && !panelRef.current.contains(window.document.activeElement)) {
      panelRef.current.focus({ preventScroll: true });
    }

    return () => {
      if (previousActive && previousActive.isConnected) {
        previousActive.focus();
      }
    };
  }, []);

  // Layered Escape handling on `document` so top z-50 modal intercepts before `window`-level drawers.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (!busy) {
        onClose();
      }
    };

    window.document.addEventListener("keydown", handleKeyDown);
    return () => window.document.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  const handleBackdropClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!busy && event.target === event.currentTarget) {
      onClose();
    }
  };

  const isSubmitDisabled = busy || submitDisabled;

  const handleFormSubmit = (event: React.FormEvent) => {
    if (isSubmitDisabled) {
      event.preventDefault();
      return;
    }
    onSubmit(event);
  };

  const submitButtonClassName =
    submitVariant === "danger"
      ? "inline-flex items-center justify-center gap-2 rounded-[10px] border border-[var(--vault-error-border)] bg-[var(--vault-semantic-danger)] px-4 py-2 text-[12px] font-bold text-[var(--vault-workspace-text-primary)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 vault-focus-ring"
      : "vault-cta-orange inline-flex items-center justify-center gap-2 rounded-[10px] px-4 py-2 text-[12px] font-bold text-[var(--vault-workspace-text-primary)] transition disabled:cursor-not-allowed disabled:opacity-65 vault-focus-ring";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      data-testid={testId}
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#050609]/70 p-3 sm:p-4"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        data-testid={testId ? `${testId}-panel` : "dark-modal-panel"}
        className={`flex max-h-[calc(100dvh-24px)] w-full flex-col overflow-hidden rounded-[16px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] text-[var(--vault-workspace-text-primary)] shadow-[0_24px_56px_-8px_rgba(0,0,0,0.72)] outline-none sm:max-h-[calc(100dvh-32px)] ${maxWidthClass}`}
      >
        {/* Sticky Dark Modal Header */}
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--vault-border-divider)] bg-[var(--vault-surface-table-header)] px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
            {headerIcon && (
              <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] sm:h-[36px] sm:w-[36px]">
                {headerIcon}
              </span>
            )}
            <div className="min-w-0 space-y-1">
              <h2 className="truncate text-[14px] font-bold leading-snug text-[var(--vault-workspace-text-primary)] sm:text-[15px]">
                {title}
              </h2>
              {subtitle && <div className="min-w-0">{subtitle}</div>}
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!busy) {
                onClose();
              }
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] disabled:cursor-not-allowed disabled:opacity-50 vault-focus-ring"
          >
            <CloseIcon className="h-3 w-3 shrink-0" />
            <span>بستن</span>
          </button>
        </header>

        {/* Form wraps scrollable body and sticky footer so Enter-submit and CTA click stay unified */}
        <form
          noValidate
          onSubmit={handleFormSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-5 sm:py-5">
            <fieldset disabled={busy} className="min-w-0 space-y-4">
              {children}
            </fieldset>
          </div>

          {/* Sticky Dark Action Footer: Secondary «انصراف» + Primary CTA (orange or danger) */}
          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-[var(--vault-border-divider)] bg-[var(--vault-surface-table-header)] px-4 py-3 sm:px-5 sm:py-3.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (!busy) {
                  onClose();
                }
              }}
              className="inline-flex items-center justify-center rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-4 py-2 text-[12px] font-semibold text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] disabled:cursor-not-allowed disabled:opacity-50 vault-focus-ring"
            >
              انصراف
            </button>
            <button
              type="submit"
              data-primary-cta="true"
              disabled={isSubmitDisabled}
              aria-busy={busy}
              className={submitButtonClassName}
            >
              {busy ? (
                <>
                  <SpinnerIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>{submittingLabel}</span>
                </>
              ) : (
                <span>{submitLabel}</span>
              )}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
