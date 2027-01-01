import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEventHandler,
  type PointerEventHandler,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn";
import Icon from "./Icon";
import {
  FieldFeedback,
  fieldContainerClasses,
  fieldControlStateClasses,
  fieldStateClass,
  useFieldValidation,
} from "./Field";
import { useAnchoredMenu, useScrollActiveOption } from "./useAnchoredMenu";
import type { FieldValidation, FieldValidator } from "../lib/validation";

type NativeSelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "id" | "value" | "onChange" | "onFocus" | "onBlur" | "onPointerDown" | "children"
>;

type SelectOption = {
  value: string;
  label: ReactNode;
  disabled: boolean;
};

export type SelectFieldProps = NativeSelectProps & {
  id?: string;
  label?: ReactNode;
  hideLabel?: boolean;
  help?: ReactNode;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  containerClassName?: string;
  feedbackClassName?: string;
  value?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Renders the listbox in document flow instead of a portaled overlay. */
  inline?: boolean;
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void;
  onFocus?: FocusEventHandler<HTMLButtonElement>;
  onBlur?: FocusEventHandler<HTMLButtonElement>;
  onPointerDown?: PointerEventHandler<HTMLButtonElement>;
  children?: ReactNode;
};

function textOf(node: ReactNode): string {
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}

function collectOptions(children: ReactNode): SelectOption[] {
  const options: SelectOption[] = [];
  const visit = (nodes: ReactNode) => {
    Children.forEach(nodes, (child) => {
      if (!isValidElement(child)) return;
      if (child.type === Fragment) {
        visit((child.props as { children?: ReactNode }).children);
        return;
      }
      if (child.type !== "option") return;
      const props = child.props as {
        value?: string | number;
        disabled?: boolean;
        children?: ReactNode;
      };
      options.push({
        value: props.value === undefined ? textOf(props.children) : String(props.value),
        label: props.children,
        disabled: Boolean(props.disabled),
      });
    });
  };
  visit(children);
  return options;
}

/** A select-shaped control with an app-styled listbox and a hidden native `<select>` for form semantics. */
export function SelectField({
  id: providedId,
  label,
  hideLabel,
  help,
  validation: providedValidation,
  validate,
  showValidation,
  containerClassName,
  feedbackClassName,
  className,
  value,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  inline = false,
  onChange,
  onFocus,
  onBlur,
  onPointerDown,
  children,
  disabled,
  title,
  ...nativeProps
}: SelectFieldProps) {
  const generatedId = useId();
  const selectId = providedId ?? `${generatedId}-select`;
  const triggerId = `${selectId}-trigger`;
  const labelId = `${selectId}-label`;
  const valueId = `${selectId}-value`;
  const listId = `${selectId}-list`;
  const helpId = help ? `${selectId}-help` : undefined;
  const feedbackId = `${selectId}-feedback`;
  const root = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLSpanElement>(null);
  const native = useRef<HTMLSelectElement>(null);
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = !disabled && (controlledOpen ?? internalOpen);
  const [active, setActive] = useState(0);
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };
  const { validation, markTouched } = useFieldValidation(
    String(value ?? ""),
    validate,
    showValidation,
  );
  const activeValidation = providedValidation ?? validation;
  const stateClass = fieldStateClass(activeValidation);
  const hasFieldWrapper = Boolean(label || help || validate || providedValidation);
  const options = useMemo(() => collectOptions(children), [children]);
  const currentValue = String(value ?? "");
  const selectedIndex = options.findIndex((option) => option.value === currentValue);
  const activeIndex = Math.min(active, Math.max(options.length - 1, 0));
  const selected = options[selectedIndex];
  const selectedText = selected ? textOf(selected.label) || currentValue : currentValue;
  const accessibleLabel = label
    ? undefined
    : [nativeProps["aria-label"], selectedText || "Choose a value"].filter(Boolean).join(" ");
  const describedBy =
    [nativeProps["aria-describedby"], helpId, activeValidation ? feedbackId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;
  const { placement, portalTarget } = useAnchoredMenu(isOpen && !inline, triggerRef);

  useEffect(() => {
    if (!isOpen || (inline && controlledOpen === true)) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !list.current?.contains(target)) {
        if (controlledOpen === undefined) setInternalOpen(false);
        onOpenChange?.(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [isOpen, inline, controlledOpen, onOpenChange]);

  useScrollActiveOption(isOpen && !inline, list, activeIndex, placement);

  const openMenu = () => {
    if (disabled) return;
    setActive(Math.max(selectedIndex, 0));
    setOpen(true);
  };

  const choose = (option: SelectOption) => {
    if (option.disabled) return;
    markTouched();
    const element = native.current;
    if (element) {
      element.value = option.value;
      element.dispatchEvent(new Event("change", { bubbles: true }));
    }
    setOpen(false);
  };

  const closeMenu = () => {
    setOpen(false);
  };

  const keyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "Escape") {
      if (isOpen) {
        event.preventDefault();
        event.stopPropagation();
        closeMenu();
      }
      return;
    }
    if (event.key === "Tab") {
      closeMenu();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) {
        openMenu();
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(Math.min(Math.max(activeIndex + step, 0), Math.max(options.length - 1, 0)));
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!isOpen) {
        openMenu();
      } else if (options[activeIndex]) {
        choose(options[activeIndex]);
      }
    }
  };

  const listbox = (
    <span
      ref={list}
      id={listId}
      data-slot="select-content"
      className={cn(
        "select-list z-30 m-0 block max-h-[240px] overflow-y-auto rounded-[9px] border border-line-strong bg-surface p-1 shadow-floating",
        inline ? "select-list-inline static mt-1" : "select-list-fixed fixed",
      )}
      role="listbox"
      aria-labelledby={label ? labelId : undefined}
      aria-label={label ? undefined : (nativeProps["aria-label"] ?? "Options")}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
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
      {options.map((option, index) => {
        const isSelected = option.value === currentValue;
        return (
          <span
            key={`${option.value}-${index}`}
            id={`${listId}-${index}`}
            data-slot="select-item"
            role="option"
            aria-selected={isSelected}
            aria-disabled={option.disabled || undefined}
            className={cn(
              "select-option flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-[7px] text-body-sm text-ink [overflow-wrap:anywhere]",
              index === activeIndex && "active bg-brand-soft text-brand-dark",
              isSelected && "font-bold",
              option.disabled && "cursor-not-allowed text-faint",
            )}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choose(option)}
            onPointerMove={() => setActive(index)}
          >
            <span className="select-check grid w-[13px] shrink-0 place-items-center text-brand-dark" aria-hidden="true">
              {isSelected && <Icon name="check" size={13} />}
            </span>
            <span className="select-option-label">{option.label}</span>
          </span>
        );
      })}
      {options.length === 0 && (
        <span
          className="select-empty block px-2.5 py-[7px] text-meta text-muted"
          role="option"
          aria-disabled="true"
          aria-selected="false"
        >
          No options
        </span>
      )}
    </span>
  );

  const control = (
    <>
      <span data-slot="select" className="selectfield relative block min-w-0" ref={root}>
        <button
          id={triggerId}
          ref={triggerRef}
          data-slot="select-trigger"
          type="button"
          role="combobox"
          className={cn(
            "select-control flex w-full min-w-0 max-w-none items-center justify-between gap-2 rounded-md border border-field-border bg-surface text-left text-body-sm font-normal text-ink hover:not-disabled:border-brand-border disabled:cursor-not-allowed disabled:bg-field-disabled disabled:text-muted",
            hasFieldWrapper ? "h-auto px-field-x py-field-y" : "h-[35px] px-2",
            fieldControlStateClasses(activeValidation),
            className,
          )}
          disabled={disabled}
          title={title}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-activedescendant={isOpen && options[activeIndex] ? `${listId}-${activeIndex}` : undefined}
          aria-labelledby={label ? `${labelId} ${valueId}` : undefined}
          aria-label={accessibleLabel}
          aria-describedby={describedBy}
          aria-invalid={activeValidation?.state === "invalid" || undefined}
          aria-required={nativeProps.required || undefined}
          onClick={() => (isOpen ? closeMenu() : openMenu())}
          onKeyDown={keyDown}
          onFocus={onFocus}
          onBlur={(event) => {
            markTouched();
            onBlur?.(event);
          }}
          onPointerDown={onPointerDown}
        >
          <span className="select-control-value min-w-0 truncate" id={valueId}>
            {selected ? selected.label : currentValue || "Choose a value"}
          </span>
          <Icon
            name="chevron-right"
            size={14}
            className={cn(
              "select-chevron shrink-0 text-faint transition-transform duration-hover ease-out",
              isOpen ? "-rotate-90" : "rotate-90",
            )}
          />
        </button>
        {isOpen && (inline ? listbox : portalTarget && createPortal(listbox, portalTarget))}
      </span>
      <select
        {...nativeProps}
        ref={native}
        id={selectId}
        className="select-native pointer-events-none absolute size-[1px] border-0 p-0 opacity-0"
        value={value}
        disabled={disabled}
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          markTouched();
          onChange?.(event);
        }}
      >
        {children}
      </select>
    </>
  );

  if (!label && !help) {
    if (!validate && !providedValidation) return control;
    return (
      <div
        data-slot="field"
        className={cn(fieldContainerClasses, "field-bare mb-0 gap-1", stateClass, containerClassName)}
      >
        {control}
        <FieldFeedback id={feedbackId} validation={activeValidation} className={feedbackClassName} />
      </div>
    );
  }

  return (
    <div data-slot="field" className={cn(fieldContainerClasses, stateClass, containerClassName)}>
      {label && (
        <label id={labelId} htmlFor={triggerId} className={hideLabel ? "sr-only" : undefined}>
          {label}
        </label>
      )}
      {control}
      {help && (
        <span className="help mt-2 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={activeValidation} className={feedbackClassName} />
    </div>
  );
}
