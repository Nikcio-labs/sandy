import type { ReactNode } from "react";

/** The repeating error banner: a bold heading, body content, and an optional retry action, styled by the shared `.banner.error` component class. */
export function ErrorBanner({
  title,
  children,
  actionLabel,
  onAction,
  disabled,
  role = "alert",
  focusable = false,
}: {
  title: string;
  children: ReactNode;
  actionLabel?: string;
  onAction?: (trigger?: HTMLButtonElement) => void;
  disabled?: boolean;
  /** Status banners announce politely; alerts (the default) interrupt. */
  role?: "alert" | "status";
  /** Lets keyboard users scroll a banner whose content is constrained by a compact layout. */
  focusable?: boolean;
}) {
  return (
    <div className="banner error" role={role} tabIndex={focusable ? 0 : undefined}>
      <strong>{title}</strong>
      {children}
      {actionLabel && onAction && (
        <button
          type="button"
          className="btn small"
          aria-disabled={disabled || undefined}
          onClick={(event) => {
            if (disabled) return;
            onAction(event.currentTarget);
          }}
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
