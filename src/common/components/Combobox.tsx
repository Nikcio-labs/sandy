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
  className?: string;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  feedbackClassName?: string;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const pointerOnList = useRef(false);
  const [open, setOpen] = useState(false);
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

  const closePopup = () => {
    pointerOnList.current = false;
    setOpen(false);
    setFiltering(false);
  };

  // The input is the anchor: `.combobox` wraps it exactly, so measuring the root keeps the popup flush with the field.
  const { placement, portalTarget } = useAnchoredMenu(open, root, {
    preferred: 200,
    maxHeight: 200,
    onAnchorHidden: closePopup,
  });
  useScrollActiveOption(open, listRef, activeIndex, placement);

  const openPopup = () => {
    if (!open) {
      pointerOnList.current = false;
      setOpen(true);
      setFiltering(false);
      onOpen?.();
    }
  };

  // The list is portaled, so outside pointer/focus checks must cover both the field and the list. Pointer presses on the list's own background or scrollbar keep it open while dragging; focus leaving both closes it.
  useEffect(() => {
    if (!open) return;
    const outside = (target: Node | null) =>
      !root.current?.contains(target) && !listRef.current?.contains(target);
    const onPointerDown = (event: PointerEvent) => {
      if (outside(event.target as Node)) closePopup();
    };
    const onFocusIn = (event: FocusEvent) => {
      if (outside(event.target as Node)) closePopup();
    };
    const clearPointer = () => {
      pointerOnList.current = false;
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("pointerup", clearPointer);
    document.addEventListener("pointercancel", clearPointer);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("pointerup", clearPointer);
      document.removeEventListener("pointercancel", clearPointer);
    };
  }, [open]);

  const pick = (option: string) => {
    markTouched();
    onChange(option);
    closePopup();
  };

  const keyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") openPopup();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive(Math.min(activeIndex + 1, matches.length - 1));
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
      closePopup();
    }
  };

  return (
    <>
      <div className={className ? `combobox ${className}` : "combobox"} ref={root}>
        <input
          id={inputId}
          ref={inputRef}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={
            open && matches[activeIndex] !== undefined ? `${id}-option-${activeIndex}` : undefined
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
            if (!open) onOpen?.();
            setOpen(true);
            setFiltering(true);
          }}
          onBlur={(event) => {
            markTouched();
            const next = event.relatedTarget as Node | null;
            if (next && (root.current?.contains(next) || listRef.current?.contains(next))) return;
            if (!next && pointerOnList.current) return;
            closePopup();
          }}
          onClick={openPopup}
          onKeyDown={keyDown}
        />
        <Icon name="chevron-right" size={14} className="comboboxchevron" />
        {open &&
          portalTarget &&
          createPortal(
            <ul
              ref={listRef}
              className="comboboxlist comboboxlist-fixed"
              role="listbox"
              id={`${id}-list`}
              aria-label={label}
              // A scrollable list would otherwise become a sequential tab stop; keep it click-focusable only so Tab moves between real form controls.
              tabIndex={-1}
              onPointerDown={(event) => {
                if (!(event.target as Element).closest('[role="option"]')) {
                  pointerOnList.current = true;
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  closePopup();
                  root.current?.querySelector("input")?.focus();
                }
              }}
              style={
                placement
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
              {matches.length === 0 && <li className="comboboxempty">{emptyHint}</li>}
            </ul>,
            portalTarget,
          )}
      </div>
      <FieldFeedback
        id={feedbackId}
        validation={activeValidation}
        className={feedbackClassName}
      />
    </>
  );
}
