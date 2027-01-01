import type { ComponentProps, ReactNode } from "react";
import Icon from "./Icon";

type LinkRowProps = ComponentProps<"button"> & {
  leading?: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
};

export function LinkRow({ leading, children, description, trailing, className, ...props }: LinkRowProps) {
  return (
    <button type="button" {...props} className={["linkrow", className].filter(Boolean).join(" ")}>
      {leading}
      <span>
        <strong>{children}</strong>
        {description && <small>{description}</small>}
      </span>
      {trailing}
      <Icon name="chevron-right" size={16} />
    </button>
  );
}
