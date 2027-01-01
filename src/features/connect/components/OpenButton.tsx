import { useEffect, useRef, useState, type MouseEvent, type Ref } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../../common/lib/cn";
import { Button } from "../../../common/components/Button";
import Icon from "../../../common/components/Icon";
import {
  handleMenuKeyDown,
  useAnchoredMenu,
  useMenuDismiss,
} from "../../../common/components/useAnchoredMenu";
import { methods, type Method } from "../methods";

function MethodIcon({ method }: { method: Method }) {
  if (method === "opencode")
    return (
      <svg className="shrink-0" width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
        <rect width="16" height="16" rx="2" fill="#131010" />
        <path d="M6 7h4v4H6z" fill="#5a5858" />
        <path d="M4 3h8v10H4zM6 5v6h4V5z" fill="white" fillRule="evenodd" />
      </svg>
    );
  if (method === "vscode")
    return (
      <svg className="shrink-0" width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#007ACC" d="M17 1 1 15.6v1.1L3.2 19 18 8Z" />
        <path fill="#008FE5" d="M17 23 1 8.4V7.3L3.2 5 18 16Z" />
        <path fill="#21A6F3" d="M17 1 23 3.5v17L17 23Z" />
      </svg>
    );
  return <Icon name="terminal" size={16} />;
}

export function OpenButton({
  name,
  method,
  disabled,
  starting,
  compact,
  ref,
  onOpen,
  onStart,
}: {
  name: string;
  method: Method | null;
  disabled: boolean;
  starting: boolean;
  compact?: boolean;
  ref?: Ref<HTMLButtonElement>;
  onOpen: (method: Method) => void;
  onStart: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const { placement, portalTarget } = useAnchoredMenu(expanded, anchor, { minWidth: 202 });
  const label = methods.find((item) => item.id === method)?.label;
  const action = starting ? "Starting" : "Start";
  const appearance = compact ? { size: "small" as const } : { variant: "ink" as const };
  useMenuDismiss(expanded, placement, menu, trigger, () => setExpanded(false));
  useEffect(() => {
    setExpanded(false);
  }, [name, disabled, method]);
  const close = () => {
    setExpanded(false);
    trigger.current?.focus({ preventScroll: true });
  };
  return (
    <span ref={anchor} className="open-split flex">
      <Button
        ref={ref}
        {...appearance}
        busy={starting}
        aria-disabled={disabled || undefined}
        title={method ? `Open ${name} with ${label}` : undefined}
        aria-label={compact ? `${method ? "Open" : action} ${name}` : undefined}
        className={cn(
          "flex-1",
          method && "rounded-r-none px-2 whitespace-normal",
        )}
        onClick={(event) => {
          if (method) onOpen(method);
          else onStart(event);
        }}
      >
        {starting ? null : method ? (
          <MethodIcon method={method} />
        ) : (
          <Icon name="play" size={16} />
        )}
        {compact
          ? method
            ? "Open"
            : action
          : (label ?? (starting ? "Starting…" : "Start sandbox"))}
      </Button>
      {method && (
        <Button
          {...appearance}
          className={cn(
            "open-options min-w-8 rounded-l-none px-2 [&_svg]:block [&_svg]:rotate-90",
            compact ? "border-l-0" : "border-l border-l-muted",
          )}
          ref={trigger}
          aria-label={compact ? `Open options for ${name}` : "Open sandbox options"}
          aria-expanded={expanded}
          aria-disabled={disabled || undefined}
          onClick={() => setExpanded(!expanded)}
          onKeyDown={(event) => {
            if (!disabled && event.key === "ArrowDown") {
              event.preventDefault();
              setExpanded(true);
            }
          }}
        >
          <Icon name="chevron-right" size={15} />
        </Button>
      )}
      {method &&
        portalTarget &&
        placement &&
        createPortal(
          <div
            className="select-list select-list-fixed open-menu fixed z-30 m-0 block max-h-[240px] overflow-y-auto rounded-[9px] border border-line-strong bg-surface p-1 shadow-floating"
            ref={menu}
            style={placement}
            role="group"
            aria-label="Open with"
            onKeyDown={(event) => handleMenuKeyDown(event, close)}
          >
            {methods.map((item) => (
              <button
                key={item.id}
                className="select-option flex w-full cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-body-sm text-ink hover:bg-brand-soft focus-visible:bg-brand-soft aria-pressed:font-bold"
                aria-pressed={method === item.id}
                onClick={() => {
                  close();
                  if (!disabled) onOpen(item.id);
                }}
              >
                <MethodIcon method={item.id} />
                {item.label}
                {method === item.id && <Icon name="check" size={14} className="open-check ml-auto" />}
              </button>
            ))}
          </div>,
          portalTarget,
        )}
    </span>
  );
}
