import { cn } from "../lib/cn";
import Icon from "./Icon";

/** The shared search input with a decorative magnifier icon. */
export function SearchField({
  value,
  onChange,
  placeholder,
  label,
  id,
  wide,
  disabled,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** Accessible name; the placeholder alone is not announced reliably. */
  label: string;
  id?: string;
  wide?: boolean;
  disabled?: boolean;
  /** Extra layout hook (e.g. a toolbar flex rule) beyond the search chrome. */
  className?: string;
}) {
  return (
    <label
      data-slot="search-field"
      className={cn(
        "search ml-auto flex items-center gap-2 rounded-md border border-field-border bg-surface-soft px-field-x py-1.5 text-muted focus-within:bg-surface focus-within:focus-ring [.pane_&]:bg-surface",
        disabled && "cursor-not-allowed bg-field-disabled text-muted",
        wide ? "wide m-0 mb-4 w-full" : "narrow:w-fit max-narrow:order-3 max-narrow:w-full",
        className,
      )}
    >
      <Icon name="search" size={14} />
      <input
        id={id}
        type="search"
        placeholder={placeholder}
        aria-label={label}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "min-w-0 flex-1 border-0 bg-transparent p-0 text-body-sm text-ink focus-visible:outline-none disabled:cursor-not-allowed disabled:text-muted",
          wide ? "w-full" : "w-[140px] max-narrow:w-full",
        )}
      />
    </label>
  );
}
