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
        "search ml-auto flex items-center gap-2 rounded-md border border-line bg-surface-soft px-2.5 py-[7px] text-muted focus-within:bg-surface focus-within:outline-[2px] focus-within:outline-brand focus-within:outline-offset-[-2px] narrow:w-auto max-narrow:order-3 max-narrow:w-full",
        wide && "wide m-0 mb-4 w-full",
        className,
      )}
    >
      <Icon name="search" size={14} className="size-[14px]" />
      <input
        id={id}
        type="search"
        placeholder={placeholder}
        aria-label={label}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "min-w-0 border-0 bg-transparent p-0 text-body-sm text-ink focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60",
          wide ? "w-full" : "w-[140px] max-narrow:w-full",
        )}
      />
    </label>
  );
}
