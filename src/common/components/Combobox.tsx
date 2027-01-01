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

  const { placement, portalTarget } = useAnchoredMenu(isOpen && !inline, inputWrapRef, {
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
      if (matches[activeIndex] !== undefined) {
        event.preventDefault();
        event.stopPropagation();
        pick(matches[activeIndex]);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setFiltering(false);
    }
  };

  const listbox = (
    <ul
      ref={listRef}
      data-slot="combobox-content"
      className={cn(
        menuListClasses,
        "comboboxlist max-h-[200px] list-none",
        inline ? "comboboxlist-inline static mt-1" : "comboboxlist-fixed fixed",
      )}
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
            onBlur={() => markTouched()}
            onFocus={openPopup}
            onClick={openPopup}
            onKeyDown={keyDown}
          />
          <Icon
            name="chevron-right"
            size={14}
            className={cn(
              "comboboxchevron pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-faint transition-transform duration-hover ease-out",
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
