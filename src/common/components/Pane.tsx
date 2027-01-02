import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { Button } from "./Button";
import Icon from "./Icon";

/** Shared pane header pinned above a pane's scrollable body. */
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
  context?: string;
  leading?: ReactNode;
  subtitle?: ReactNode;
  subtitleRole?: "status";
  actions?: ReactNode;
  onBack: () => void;
  backDisabled?: boolean;
  headingId?: string;
  headingLevel?: 1 | 2;
  active?: boolean;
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

  const HeadingTag = headingLevel === 1 ? "h1" : "h2";

  return (
    <header
      data-slot="pane-header"
      className={cn(
        "panehead shrink-0 border-b bg-paper px-[var(--pane-pad-x,16px)] pb-2.5 pt-2 transition-colors duration-hover ease-hover max-medium:pb-2 max-medium:pt-1",
        scrolled ? "scrolled border-line" : "border-transparent",
        className,
      )}
    >
      <div className="panehead-inner flex w-full min-w-0 flex-col gap-1 max-medium:gap-0.5">
        <div className="panehead-nav flex min-w-0 items-center gap-1.5">
          <Button
            variant="text"
            className="pane-back -ml-[3px] shrink-0 gap-1 whitespace-nowrap px-0 py-0.5 text-body-sm font-mid leading-[1.3] max-medium:text-meta [&_svg]:transition-transform [&_svg]:duration-hover [&_svg]:ease-out motion-safe:hover:not-disabled:[&_svg]:-translate-x-[2px]"
            aria-label={`Back to ${backLabel}`}
            disabled={backDisabled}
            onClick={onBack}
          >
            <Icon name="back" size={14} />
            <span>{backLabel}</span>
          </Button>
          {context && (
            <>
              <span className="panehead-sep shrink-0 select-none text-meta text-line-strong" aria-hidden="true">
                /
              </span>
              <span className="panehead-context min-w-0 truncate text-body-sm font-medium leading-[1.3] text-muted max-medium:text-meta">
                {context}
              </span>
            </>
          )}
        </div>
        <div className="panehead-row flex min-w-0 items-center justify-between gap-5 max-medium:gap-3 max-narrow:flex-wrap max-narrow:gap-x-3 max-narrow:gap-y-2">
          <div className="panehead-title flex min-w-0 flex-1 items-center gap-3 max-narrow:min-w-[min(100%,180px)]">
            {leading}
            <HeadingTag
              id={headingId}
              tabIndex={-1}
              ref={heading}
              className="pane-title min-w-0 flex-1 truncate text-title font-strong leading-tight tracking-title focus:outline-none max-medium:text-[27px] max-narrow:text-title-compact"
              title={label}
            >
              {label}
            </HeadingTag>
          </div>
          {actions && (
            <div className="panehead-actions flex shrink-0 flex-nowrap items-center justify-end gap-2.5 empty:hidden [&_.btn]:min-h-[44px] max-medium:[&_.btn]:min-h-[38px]">
              {actions}
            </div>
          )}
        </div>
        {subtitle && (
          <p
            className="panehead-subtitle mb-0 mt-0.5 min-w-0 text-label text-muted [overflow-wrap:anywhere] max-medium:text-body-sm"
            role={subtitleRole}
          >
            {subtitle}
          </p>
        )}
      </div>
    </header>
  );
}

export const paneSurfaceClasses =
  "pane [--pane-pad-x:var(--gutter,clamp(24px,3vw,48px))] [--pane-pad-y:16px] flex min-h-0 flex-1 flex-col overflow-hidden bg-paper transition-[opacity,translate,transform] duration-panel ease-out starting:translate-x-3 starting:opacity-0 max-medium:[--pane-pad-x:var(--gutter,20px)] max-medium:[--pane-pad-y:12px] max-narrow:[--pane-pad-x:12px]";

/** Full-window frameless pane replacing a page's list with a back-navigated detail view. */
export function Pane({
  label,
  backLabel,
  context,
  leading,
  subtitle,
  actions,
  onBack,
  active = true,
  className,
  children,
}: {
  label: string;
  backLabel: string;
  context?: string;
  leading?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  onBack: () => void;
  active?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [scrolled, setScrolled] = useState(false);

  return (
    <section
      data-slot="pane"
      className={cn(paneSurfaceClasses, className)}
      aria-label={label}
    >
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
        className="panecontent min-h-0 flex-1 overflow-y-auto px-[var(--pane-pad-x)] py-[var(--pane-pad-y)] [scroll-padding-block:74px]"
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
