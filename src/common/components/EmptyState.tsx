import type { ComponentProps } from "react";

export function EmptyState({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={["empty", className].filter(Boolean).join(" ")} />;
}

export type EmptyIconProps = ComponentProps<"span"> & {
  tone?: "brand" | "green" | "red";
};

export function EmptyIcon({ tone = "brand", className, ...props }: EmptyIconProps) {
  return (
    <span
      aria-hidden="true"
      {...props}
      className={["empty-icon", tone !== "brand" && tone, className].filter(Boolean).join(" ")}
    />
  );
}
