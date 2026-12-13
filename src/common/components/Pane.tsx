import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import { useTitlebarSlot } from "./TitlebarSlot";

/**
 * Shared pane header: back navigation, title, and optional trailing actions.
 * When rendered inside the app shell, it portals into the top title bar so the
 * header shares the top row with the window controls; standalone mounts (such
 * as Storybook component stories and isolated tests) render it inline instead.
 */
export function PaneHeader({
  label,
  backLabel,
  actions,
  onBack,
  backDisabled,
  headingId,
  headingLevel = 2,
  active = true,
  className,
}: {
  label: string;
  backLabel: string;
  actions?: ReactNode;
  onBack: () => void;
  backDisabled?: boolean;
  headingId?: string;
  headingLevel?: 1 | 2;
  /** False when the host page stays mounted while hidden behind another pane. */
  active?: boolean;
  className?: string;
}) {
  const heading = useRef<HTMLHeadingElement | null>(null);
  const hasFocused = useRef(false);
  const { managed, slot } = useTitlebarSlot();

  useEffect(() => {
    if (!active) {
      hasFocused.current = false;
      return;
    }
    if (managed && !slot) return;
    if (hasFocused.current) return;
    hasFocused.current = true;
    heading.current?.focus();
  }, [active, managed, slot]);

  if (!active || (managed && !slot)) {
    return null;
  }

  const classes = className ? `panehead ${className}` : "panehead";
  const content = (
    <>
      <button
        type="button"
        className="textbtn pane-back"
        aria-label={`Back to ${backLabel}`}
        disabled={backDisabled}
        onClick={onBack}
      >
        <Icon name="back" size={15} /> {backLabel}
      </button>
      {headingLevel === 1 ? (
        <h1 id={headingId} tabIndex={-1} ref={heading} className="pane-title">
          {label}
        </h1>
      ) : (
        <h2 id={headingId} tabIndex={-1} ref={heading} className="pane-title">
          {label}
        </h2>
      )}
      {actions && <div className="panehead-actions">{actions}</div>}
    </>
  );

  // Inside the shell's <header class="titlebar">, avoid nesting a second <header>.
  if (managed && slot) {
    return createPortal(<div className={classes}>{content}</div>, slot);
  }

  return <header className={classes}>{content}</header>;
}

/**
 * Full-window frameless pane: replaces a page's list with a back-navigated
 * detail view whose header lives in the window title bar while the body fills
 * the main area edge-to-edge. The host page adds `pane-open` to its root (see
 * .pane-open in src/styles/panels.css). The heading is focused on open so
 * keyboard users land inside the new surface.
 */
export function Pane({
  label,
  backLabel,
  actions,
  onBack,
  active = true,
  children,
}: {
  label: string;
  backLabel: string;
  /** Buttons pinned in the header after the title. */
  actions?: ReactNode;
  onBack: () => void;
  /** False when the host page stays mounted while hidden behind another pane. */
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="pane" aria-label={label}>
      <PaneHeader
        label={label}
        backLabel={backLabel}
        actions={actions}
        onBack={onBack}
        active={active}
      />
      <div className="panecontent">{children}</div>
    </section>
  );
}
