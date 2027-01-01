import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Ref } from "react";
import Icon from "./Icon";
import { FieldFeedback, fieldStateClass, useFieldValidation } from "./Field";
import { useAnchoredMenu, useScrollActiveOption } from "./useAnchoredMenu";
import type { FieldValidation, FieldValidator } from "../lib/validation";
import "./Combobox.css";

/** A typeable dropdown: a text input with the app-styled option popup. Neither half is covered by native controls — a `<select>` cannot be typed into, and a `<datalist>` popup is browser chrome that cannot match the app's selects. Fully custom text is always accepted; the caller validates the final value. */
export function Combobox({
  id: inputId,
  value,
  onChange,
  options,
  renderOption,
  placeholder,
  label,
  disabled,
  emptyHint,
  describedBy,
  inputRef,
  onOpen,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  inline = false,
  className,
  validation: providedValidation,
  validate,
  showValidation,
  feedbackClassName,
}: {
  /** Optional id for pairing the input with an external `<label htmlFor>`. */
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  /** Label override for an option (e.g. "global" → "Global — every sandbox"). */
  renderOption?: (option: string) => string;
  placeholder: string;
  /** Accessible name for the input and its popup. */
  label: string;
  disabled?: boolean;
  /** Shown when the open popup has no matches for the typed text. */
  emptyHint?: string;
  /** id of an element describing the input (e.g. the field's help text). */
  describedBy?: string;
  /** Ref for focusing the input from outside (dialog open autofocus). */
  inputRef?: Ref<HTMLInputElement>;
  /** Called whenever the popup transitions from closed to open. */
  onOpen?: () => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Renders the listbox in document flow instead of a portaled overlay. */
  inline?: boolean;
  className?: string;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  feedbackClassName?: string;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = !disabled && (controlledOpen ?? internalOpen);
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };
  // Only filter after the user types while the popup is open, so opening a prefilled combobox (e.g. a saved version or "global") still shows all options.
  const [filtering, setFiltering] = useState(false);
  const [active, setActive] = useState(0);
  const { validation, markTouched } = useFieldValidation(value, validate, showValidation);
  const activeValidation = providedValidation ?? validation;
  const feedbackId = `${id}-feedback`;
  const describedByAll =
    [describedBy, activeValidation ? feedbackId : undefined].filter(Boolean).join(" ") || undefined;
  const show = renderOption ?? ((option: string) => option);
  // The same value can arrive from several sources (a name stored in many scopes, a sandbox that already has secrets); the popup shows it once.
  const unique = useMemo(() => [...new Set(options)], [options]);

  const needle = filtering ? value.trim().toLowerCase() : "";
  const matches = needle
    ? unique.filter((option) => option.toLowerCase().includes(needle))
    : unique;
  // Keep the highlight inside the shrinking (or empty) match list; the stored index may outlive the options that made it valid.
  const activeIndex = Math.min(active, Math.max(matches.length - 1, 0));
  if (activeIndex !== active) setActive(activeIndex);

  // The input is the anchor: `.combobox` wraps it exactly, so measuring the root keeps the popup flush with the field.
  const { placement, portalTarget } = useAnchoredMenu(isOpen && !inline, root, {
    preferred: 200,
    maxHeight: 200,
  });
  useScrollActiveOption(isOpen && !inline, listRef, activeIndex, placement);

  const openPopup = () => {
    if (disabled) return;
    if (!isOpen) {
      setOpen(true);
      setFiltering(false);
      onOpen?.();
    }
  };

  // A pointerdown anywhere else closes the popup; outside clicks must not race the option's own pointerdown selection. The list is portaled, so it has to be checked separately from the field.
  useEffect(() => {
    if (!isOpen || (inline && controlledOpen === true)) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !listRef.current?.contains(target)) {
        if (controlledOpen === undefined) setInternalOpen(false);
        onOpenChange?.(false);
        setFiltering(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [isOpen, inline, controlledOpen, onOpenChange]);

  const pick = (option: string) => {
    markTouched();
    onChange(option);
    setOpen(false);
    setFiltering(false);
  };

  const keyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") openPopup();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (matches.length) setActive(Math.min(activeIndex + 1, matches.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(Math.max(activeIndex - 1, 0));
    } else if (event.key === "Enter") {
      // A highlighted match is chosen; without one, Enter falls through to the surrounding form/dialog.
      if (matches[activeIndex] !== undefined) {
        event.preventDefault();
        event.stopPropagation();
        pick(matches[activeIndex]);
      }
    } else if (event.key === "Escape") {
      // The popup closes first; a second Escape reaches the dialog.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setFiltering(false);
    }
  };

  const listbox = (
    <ul
      ref={listRef}
      className={inline ? "comboboxlist comboboxlist-inline" : "comboboxlist comboboxlist-fixed"}
      role="listbox"
      id={`${id}-list`}
      aria-label={label}
      style={
        inline
          ? undefined
          : placement
            ? {
                left: placement.left,
                top: placement.top,
                bottom: placement.bottom,
                width: placement.width,
                maxHeight: placement.maxHeight,
              }
            : { top: 0, left: 0, visibility: "hidden" }
      }
    >
      {matches.map((option, index) => (
        <li
          key={option}
          id={`${id}-option-${index}`}
          role="option"
          aria-selected={option === value}
          className={index === activeIndex ? "active" : undefined}
          // preventDefault keeps the input focused so the popup's keyboard model survives a mouse pick.
          onPointerDown={(event) => {
            event.preventDefault();
            pick(option);
          }}
          onPointerEnter={() => setActive(index)}
        >
          {show(option)}
        </li>
      ))}
      {matches.length === 0 && (
        <li className="comboboxempty" role="option" aria-disabled="true" aria-selected="false">
          {emptyHint || "No matches"}
        </li>
      )}
    </ul>
  );

  return (
    <>
      <div className={className ? `combobox ${className}` : "combobox"} ref={root}>
        <input
          id={inputId}
          ref={inputRef}
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={`${id}-list`}
          aria-activedescendant={
            isOpen && matches[activeIndex] !== undefined ? `${id}-option-${activeIndex}` : undefined
          }
          aria-autocomplete="list"
          aria-label={label}
          aria-describedby={describedByAll}
          aria-invalid={activeValidation?.state === "invalid" || undefined}
          className={fieldStateClass(activeValidation).trim() || undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={placeholder}
          value={value}
          onChange={(event) => {
            markTouched();
            onChange(event.target.value);
            if (!isOpen) onOpen?.();
            setOpen(true);
            setFiltering(true);
          }}
          onBlur={() => markTouched()}
          onFocus={openPopup}
          onClick={openPopup}
          onKeyDown={keyDown}
        />
        <Icon name="chevron-right" size={14} className="comboboxchevron" />
        {isOpen && (inline ? listbox : portalTarget && createPortal(listbox, portalTarget))}
      </div>
      <FieldFeedback
        id={feedbackId}
        validation={activeValidation}
        className={feedbackClassName}
      />
    </>
  );
}
