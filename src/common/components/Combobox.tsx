import { useEffect, useId, useMemo, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn";
import Icon from "./Icon";
import {
  FieldFeedback,
  fieldControlClasses,
  fieldControlStateClasses,
  hasFieldFeedback,
  useFieldValidation,
} from "./Field";
import {
  anchoredMenuMotionClasses,
  menuItemClasses,
  menuListClasses,
  useAnchoredMenu,
  useScrollActiveOption,
} from "./useAnchoredMenu";
import type { FieldValidation, FieldValidator } from "../lib/validation";

/** A typeable dropdown with an app-styled option popup. */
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
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  renderOption?: (option: string) => string;
  placeholder: string;
  label: string;
  disabled?: boolean;
  emptyHint?: string;
  describedBy?: string;
  inputRef?: Ref<HTMLInputElement>;
  onOpen?: () => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  inline?: boolean;
  className?: string;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  feedbackClassName?: string;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const inputWrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const pointerOnList = useRef(false);
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = !disabled && (controlledOpen ?? internalOpen);
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };
  const [filtering, setFiltering] = useState(false);
  const [active, setActive] = useState(0);
  const { validation, markTouched } = useFieldValidation(value, validate, showValidation);
  const activeValidation = providedValidation ?? validation;
  const feedbackId = `${id}-feedback`;
  const describedByAll =
    [describedBy, hasFieldFeedback(activeValidation) ? feedbackId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;
  const show = renderOption ?? ((option: string) => option);
  const unique = useMemo(() => [...new Set(options)], [options]);

  const needle = filtering ? value.trim().toLowerCase() : "";
  const matches = needle
    ? unique.filter((option) => option.toLowerCase().includes(needle))
    : unique;
  const activeIndex = Math.min(active, Math.max(matches.length - 1, 0));
  if (activeIndex !== active) setActive(activeIndex);

  const closePopup = () => {
    pointerOnList.current = false;
    setOpen(false);
    setFiltering(false);
  };

  const { placement, portalTarget } = useAnchoredMenu(isOpen && !inline, inputWrapRef, {
    preferred: 200,
    maxHeight: 200,
    onAnchorHidden: closePopup,
  });
  useScrollActiveOption(isOpen && !inline, listRef, activeIndex, placement);

  const openPopup = () => {
    if (disabled) return;
    if (!isOpen) {
      pointerOnList.current = false;
      setOpen(true);
      setFiltering(false);
      onOpen?.();
    }
  };

  // The list is portaled, so outside pointer/focus checks must cover both the field and the list. Pointer presses on the list's own background or scrollbar keep it open while dragging; focus leaving both closes it.
  useEffect(() => {
    if (!isOpen || (inline && controlledOpen === true)) return;
    const outside = (target: Node | null) =>
      !root.current?.contains(target) && !listRef.current?.contains(target);
    const dismiss = () => {
      pointerOnList.current = false;
      if (controlledOpen === undefined) setInternalOpen(false);
      onOpenChange?.(false);
      setFiltering(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (outside(event.target as Node)) dismiss();
    };
    const onFocusIn = (event: FocusEvent) => {
      if (outside(event.target as Node)) dismiss();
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
  }, [isOpen, inline, controlledOpen, onOpenChange]);

  const pick = (option: string) => {
    markTouched();
    onChange(option);
    closePopup();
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
      if (matches[activeIndex] !== undefined) {
        event.preventDefault();
        event.stopPropagation();
        pick(matches[activeIndex]);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closePopup();
    }
  };

  const listbox = (
    <ul
      ref={listRef}
      data-slot="combobox-content"
      className={cn(
        menuListClasses,
        "comboboxlist max-h-[200px] list-none",
        inline
          ? "comboboxlist-inline static mt-1"
          : cn("comboboxlist-fixed fixed", placement && anchoredMenuMotionClasses(placement.side)),
      )}
      role="listbox"
      id={`${id}-list`}
      aria-label={label}
      // Keep scrollable listboxes out of sequential Tab order so Tab moves between form controls.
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
          data-slot="combobox-item"
          role="option"
          aria-selected={option === value}
          className={cn(
            "block",
            menuItemClasses,
            index === activeIndex && "active bg-brand-soft text-brand-dark",
            option === value && "font-bold",
          )}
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
        <li
          className="comboboxempty block cursor-default rounded-md px-2.5 py-[7px] text-meta text-muted"
          role="option"
          aria-disabled="true"
          aria-selected="false"
        >
          {emptyHint || "No matches"}
        </li>
      )}
    </ul>
  );

  return (
    <>
      <div data-slot="combobox" className={cn("combobox min-w-0", className)} ref={root}>
        <div className="relative" ref={inputWrapRef}>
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
            className={cn(fieldControlClasses, "pr-8", fieldControlStateClasses(activeValidation))}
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
            onBlur={(event) => {
              markTouched();
              if (inline && controlledOpen === true) return;
              const next = event.relatedTarget as Node | null;
              if (next && (root.current?.contains(next) || listRef.current?.contains(next))) return;
              if (!next && pointerOnList.current) return;
              closePopup();
            }}
            onClick={openPopup}
            onKeyDown={keyDown}
          />
          <Icon
            name="chevron-right"
            size={14}
            className={cn(
              "comboboxchevron pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-faint transition-transform duration-hover ease-in-out",
              isOpen ? "-rotate-90" : "rotate-90",
            )}
          />
        </div>
        {isOpen && (inline ? listbox : portalTarget && createPortal(listbox, portalTarget))}
      </div>
      <FieldFeedback id={feedbackId} validation={activeValidation} className={feedbackClassName} />
    </>
  );
}
