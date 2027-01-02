import { useEffect, useState, type MouseEvent, type Ref } from "react";
import { SplitButton } from "../../../common/components/Button";
import Icon from "../../../common/components/Icon";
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
  const label = methods.find((item) => item.id === method)?.label;
  const action = starting ? "Starting" : "Start";
  useEffect(() => {
    setExpanded(false);
  }, [name, disabled, method]);

  // Keep the same SplitButton root across stopped <-> running transitions so keyboard focus stays on the primary action button.
  return (
    <SplitButton
      ref={ref}
      className="flex"
      variant={compact ? "standard" : "ink"}
      size={compact ? "small" : "default"}
      busy={starting}
      ariaDisabled={disabled}
      open={expanded}
      onOpenChange={setExpanded}
      title={method ? `Open ${name} with ${label}` : undefined}
      aria-label={compact ? `${method ? "Open" : action} ${name}` : undefined}
      menuLabel={compact ? `Open options for ${name}` : "Open sandbox options"}
      menuTitle="Open with"
      options={
        method
          ? methods.map((item) => ({
              id: item.id,
              label: item.label,
              icon: <MethodIcon method={item.id} />,
              selected: method === item.id,
            }))
          : []
      }
      onClick={(event) => {
        if (method) onOpen(method);
        else onStart(event);
      }}
      onSelect={(id) => {
        if (!disabled) onOpen(id as Method);
      }}
    >
      {starting ? null : method ? <MethodIcon method={method} /> : <Icon name="play" size={16} />}
      {compact ? (method ? "Open" : action) : (label ?? (starting ? "Starting…" : "Start sandbox"))}
    </SplitButton>
  );
}
