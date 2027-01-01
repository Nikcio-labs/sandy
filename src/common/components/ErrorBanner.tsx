import type { ReactNode } from "react";
import { Banner } from "./Banner";
import { Button } from "./Button";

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
    <Banner data-slot="error-banner" variant="error" role={role} tabIndex={focusable ? 0 : undefined}>
      <strong>{title}</strong>
      {children}
      {actionLabel && onAction && (
        <Button
          size="small"
          aria-disabled={disabled || undefined}
          onClick={(event) => onAction(event.currentTarget)}
        >
          {actionLabel}
        </Button>
      )}
    </Banner>
  );
}
