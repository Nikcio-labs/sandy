import type { ReactNode } from "react";
import { Button } from "./Button";
import "./StatusStrip.css";

/** A one-line status strip for failures that arrive without user input, such as a failed background poll. The slot is rendered in every state so the strip can appear and clear without moving the content below it. */
export function StatusStrip({
  tone = "error",
  children,
  detail,
  actionLabel,
  onAction,
  disabled,
}: {
  tone?: "error";
  /** The stable sentence announced by the polite live region. */
  children?: ReactNode;
  /** The raw failure, shown clamped with the full text in `title`. */
  detail?: string | null;
  actionLabel?: string;
  onAction?: (trigger?: HTMLButtonElement) => void;
  disabled?: boolean;
}) {
  return (
    <div className="status-slot">
      {children && (
        <div className={`status-strip ${tone}`} role="status">
          <div className="status-copy">
            <strong className="status-sentence">{children}</strong>
            {detail && (
              <span className="status-detail" title={detail}>
                {detail}
              </span>
            )}
          </div>
          {actionLabel && onAction && (
            <Button
              size="small"
              aria-disabled={disabled || undefined}
              onClick={(event) => onAction(event.currentTarget)}
            >
              {actionLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
