import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import Icon from "./Icon";

/**
 * Shared pane header: back navigation (with optional breadcrumb context) tucked
 * above a PageHead-scale title row, optional trailing actions, and optional
 * subtitle, pinned above the pane's scrollable body.
 */
export function PaneHeader({
  label,
  backLabel,
  context,
  leading,
  subtitle,
  subtitleRole,
  actions,
  onBack,
  backDisabled,
  headingId,
  headingLevel = 2,
  active = true,
  scrolled = false,
  className,
}: {
  label: string;
  backLabel: string;
  /** Optional workflow label shown beside the back link (e.g. "Create a sandbox"). */
  context?: string;
  /** Optional tile or icon displayed beside the title. */
  leading?: ReactNode;
  subtitle?: ReactNode;
  subtitleRole?: "status";
  actions?: ReactNode;
  onBack: () => void;
  backDisabled?: boolean;
  headingId?: string;
  headingLevel?: 1 | 2;
  /** False when the host page stays mounted while hidden behind another pane. */
  active?: boolean;
  /** Draws a hairline separator beneath the header while the pane body is scrolled. */
  scrolled?: boolean;
  className?: string;
}) {
  const heading = useRef<HTMLHeadingElement | null>(null);
  const hasFocused = useRef(false);

  useEffect(() => {
    if (!active) {
      hasFocused.current = false;
      return;
    }
    if (hasFocused.current) return;
    hasFocused.current = true;
    heading.current?.focus();
  }, [active]);

  const classes = ["panehead", scrolled ? "scrolled" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <header className={classes}>
      <div className="panehead-inner">
        <div className="panehead-nav">
          <button
            type="button"
            className="textbtn pane-back"
            aria-label={`Back to ${backLabel}`}
            disabled={backDisabled}
            onClick={onBack}
          >
            <Icon name="back" size={14} />
            <span>{backLabel}</span>
          </button>
          {context && (
            <>
              <span className="panehead-sep" aria-hidden="true">
                /
              </span>
              <span className="panehead-context">{context}</span>
            </>
          )}
        </div>
        <div className="panehead-row">
          <div className="panehead-title">
            {leading}
            {headingLevel === 1 ? (
              <h1 id={headingId} tabIndex={-1} ref={heading} className="pane-title" title={label}>
                {label}
              </h1>
            ) : (
              <h2 id={headingId} tabIndex={-1} ref={heading} className="pane-title" title={label}>
                {label}
              </h2>
            )}
          </div>
          {actions && <div className="panehead-actions">{actions}</div>}
        </div>
        {subtitle && (
          <p className="panehead-subtitle" role={subtitleRole}>
            {subtitle}
          </p>
        )}
      </div>
    </header>
  );
}

/**
 * Full-window frameless pane: replaces a page's list with a back-navigated
 * detail view whose header stays pinned above the scrolling body. The host
 * page adds `pane-open` to its root (see .pane-open in src/styles/panels.css).
 * The heading is focused on open so keyboard users land inside the new surface.
 */
export function Pane({
  label,
  backLabel,
  context,
  leading,
  subtitle,
  actions,
  onBack,
  active = true,
  children,
}: {
  label: string;
  backLabel: string;
  /** Optional workflow label shown beside the back link. */
  context?: string;
  /** Optional tile or icon displayed beside the title. */
  leading?: ReactNode;
  subtitle?: ReactNode;
  /** Buttons pinned on the right of the title row. */
  actions?: ReactNode;
  onBack: () => void;
  /** False when the host page stays mounted while hidden behind another pane. */
  active?: boolean;
  children: ReactNode;
}) {
  const [scrolled, setScrolled] = useState(false);

  return (
    <section className="pane" aria-label={label}>
      <PaneHeader
        label={label}
        backLabel={backLabel}
        context={context}
        leading={leading}
        subtitle={subtitle}
        actions={actions}
        onBack={onBack}
        active={active}
        scrolled={scrolled}
      />
      <div
        className="panecontent"
        onScroll={(event) => {
          const next = event.currentTarget.scrollTop > 0;
          setScrolled((previous) => (previous === next ? previous : next));
        }}
      >
        {children}
      </div>
    </section>
  );
}
