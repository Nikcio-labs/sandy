import { useEffect, useRef, useState, type Ref, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import Icon from "../../../common/components/Icon";
import { useAnchoredMenu } from "../../../common/components/useAnchoredMenu";
import logo from "../../../assets/logo.png";
import { methods, type Method } from "../methods";
import "../../../common/components/SelectField.css";
import "./OpenButton.css";

function MethodIcon({ method }: { method: Method }) {
  if (method === "desktop") return <img src={logo} width="18" height="18" alt="" />;
  if (method === "opencode")
    return (
      <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
        <rect width="16" height="16" rx="2" fill="#131010" />
        <path d="M6 7h4v4H6z" fill="#5a5858" />
        <path d="M4 3h8v10H4zM6 5v6h4V5z" fill="white" fillRule="evenodd" />
      </svg>
    );
  if (method === "vscode")
    return (
      <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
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
  const style = compact ? "btn small" : "btn ink";
  useEffect(() => {
    if (!expanded || !placement) return;
    const dismiss = (event: Event) => {
      if (
        !menu.current?.contains(event.target as Node) &&
        !trigger.current?.contains(event.target as Node)
      )
        setExpanded(false);
    };
    if (!menu.current?.contains(document.activeElement))
      menu.current?.querySelector("button")?.focus({ preventScroll: true });
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [expanded, placement]);
  useEffect(() => {
    setExpanded(false);
  }, [name, disabled, method]);
  const close = () => {
    setExpanded(false);
    trigger.current?.focus({ preventScroll: true });
  };
  return (
    <span ref={anchor} className="open-split">
      <button
        ref={ref}
        className={style}
        aria-disabled={disabled || undefined}
        title={method ? `Open ${name} with ${label}` : undefined}
        aria-label={compact ? `${method ? "Open" : action} ${name}` : undefined}
        onClick={(event) => {
          if (!disabled) {
            if (method) onOpen(method);
            else onStart(event);
          }
        }}
      >
        {starting ? (
          <span className="spinner" aria-hidden="true" />
        ) : method ? (
          <MethodIcon method={method} />
        ) : (
          <Icon name="play" size={16} />
        )}
        {compact
          ? method
            ? "Open"
            : action
          : (label ?? (starting ? "Starting…" : "Start sandbox"))}
      </button>
      {method && (
        <button
          className={`${style} open-options`}
          ref={trigger}
          aria-label={compact ? `Open options for ${name}` : "Open sandbox options"}
          aria-expanded={expanded}
          aria-disabled={disabled || undefined}
          onClick={() => {
            if (!disabled) setExpanded(!expanded);
          }}
          onKeyDown={(event) => {
            if (!disabled && event.key === "ArrowDown") {
              event.preventDefault();
              setExpanded(true);
            }
          }}
        >
          <Icon name="chevron-right" size={15} />
        </button>
      )}
      {method &&
        portalTarget &&
        placement &&
        createPortal(
          <div
            className="select-list select-list-fixed open-menu"
            ref={menu}
            style={placement}
            role="group"
            aria-label="Open with"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                close();
              }
              if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                event.preventDefault();
                const items = [...event.currentTarget.querySelectorAll("button")];
                const index = items.indexOf(document.activeElement as HTMLButtonElement);
                items[
                  (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length
                ]?.focus();
              }
            }}
          >
            {methods.map((item) => (
              <button
                key={item.id}
                className="select-option"
                aria-pressed={method === item.id}
                onClick={() => {
                  close();
                  if (!disabled) onOpen(item.id);
                }}
              >
                <MethodIcon method={item.id} />
                {item.label}
                {method === item.id && <Icon name="check" size={14} className="open-check" />}
              </button>
            ))}
          </div>,
          portalTarget,
        )}
    </span>
  );
}
