import type { ComponentProps } from "react";
import { cn } from "../lib/cn";
import { Button } from "./Button";
import Icon from "./Icon";

export type CommandCopyProps = ComponentProps<"div"> & {
  command: string;
  label?: string;
  onCopy: () => void;
};

export function CommandCopy({
  command,
  label = "Copy command",
  onCopy,
  className,
  ...props
}: CommandCopyProps) {
  return (
    <div
      data-slot="command-copy"
      {...props}
      className={cn(
        "command flex items-start gap-2.5 rounded-md bg-surface-sunken px-3 py-2 text-ink",
        className,
      )}
    >
      <code className="min-w-0 flex-1 py-1 font-mono text-body-sm leading-[1.6] text-ink [overflow-wrap:anywhere]">
        {command}
      </code>
      <Button
        variant="icon"
        className="hover:not-disabled:not-aria-disabled:bg-surface hover:not-disabled:not-aria-disabled:text-ink"
        aria-label={label}
        title={label}
        onClick={onCopy}
      >
        <Icon name="clipboard" size={14} />
      </Button>
    </div>
  );
}
