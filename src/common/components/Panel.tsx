import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

type PanelProps = { as?: "div" | "section" | "aside" } & (
  | ({ as?: "div" } & ComponentProps<"div">)
  | ({ as: "section" } & ComponentProps<"section">)
  | ({ as: "aside" } & ComponentProps<"aside">)
);

export function Panel({ className, ...props }: PanelProps) {
  const classes = cn(
    "panel overflow-hidden rounded-lg border border-line bg-surface shadow-panel",
    className,
  );
  if (props.as === "section") {
    const { as: Tag, ...section } = props;
    return <Tag data-slot="panel" {...section} className={classes} />;
  }
  if (props.as === "aside") {
    const { as: Tag, ...aside } = props;
    return <Tag data-slot="panel" {...aside} className={classes} />;
  }
  const { as: Tag = "div", ...div } = props;
  return <Tag data-slot="panel" {...div} className={classes} />;
}

export function PanelHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="panel-header"
      {...props}
      className={cn(
        "listhead flex flex-wrap items-center gap-2 border-b border-line px-5 py-4 [&_h2]:text-[17px] [&_h2]:tracking-[-0.2px] max-narrow:px-3 max-narrow:py-2.5 max-narrow:[&_.iconbtn]:ml-auto max-narrow:[&_h2]:text-body-sm",
        className,
      )}
    />
  );
}

export function PanelFooter({ className, role = "status", ...props }: ComponentProps<"p">) {
  return (
    <p
      data-slot="panel-footer"
      role={role}
      {...props}
      className={cn(
        "resultcount m-0 max-w-none border-t border-line px-5 py-2.5 text-body-sm text-muted max-narrow:px-3",
        className,
      )}
    />
  );
}

export function PanelNotice({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="panel-notice"
      {...props}
      className={cn("panelnotice px-5 pt-3.5 max-narrow:px-3", className)}
    />
  );
}
