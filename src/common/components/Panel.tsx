import type { ComponentProps } from "react";

type PanelProps = { as?: "div" | "section" } & (
  | ({ as?: "div" } & ComponentProps<"div">)
  | ({ as: "section" } & ComponentProps<"section">)
);

export function Panel({ className, ...props }: PanelProps) {
  const classes = ["panel", className].filter(Boolean).join(" ");
  if (props.as === "section") {
    const { as: Tag, ...section } = props;
    return <Tag {...section} className={classes} />;
  }
  const { as: Tag = "div", ...div } = props;
  return <Tag {...div} className={classes} />;
}

export function PanelHeader({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={["listhead", className].filter(Boolean).join(" ")} />;
}

export function PanelFooter({ className, role = "status", ...props }: ComponentProps<"p">) {
  return <p role={role} {...props} className={["resultcount", className].filter(Boolean).join(" ")} />;
}

export function PanelNotice({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={["panelnotice", className].filter(Boolean).join(" ")} />;
}
