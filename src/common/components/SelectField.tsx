import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type {
  ChangeEvent,
  FocusEventHandler,
  PointerEventHandler,
  ReactNode,
  SelectHTMLAttributes,
} from "react";
import Icon from "./Icon";
import { FieldFeedback, fieldStateClass, useFieldValidation } from "./Field";
import type { FieldValidation, FieldValidator } from "../lib/validation";
import "./SelectField.css";

type NativeSelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "id" | "value" | "onChange" | "onFocus" | "onBlur" | "onPointerDown" | "children"
>;

type SelectOption = {
  value: string;
  label: ReactNode;
  disabled: boolean;
};

type MenuPlacement = {
  left: number;
  width: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
};

export type SelectFieldProps = NativeSelectProps & {
  id?: string;
  label?: ReactNode;
  /** Keep the label for assistive technology but out of the visual layout. */
  hideLabel?: boolean;
  help?: ReactNode;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  containerClassName?: string;
  feedbackClassName?: string;
  value?: string;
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

/**
 * A select-shaped control with an app-styled listbox. The native `<select>`
 * stays in the form for submission, labels, and automation, but is hidden from
 * pointer and assistive-technology users so the visible popup is the one they
 * see. That keeps the dropdown consistent with the custom combobox instead of
 * showing the webview's own option chrome.
 */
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
  const [open, setOpen] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  const [active, setActive] = useState(0);
  const { validation, markTouched } = useFieldValidation(
    String(value ?? ""),
    validate,
    showValidation,
  );
  const activeValidation = providedValidation ?? validation;
  const stateClass = fieldStateClass(activeValidation);
  const options = useMemo(() => collectOptions(children), [children]);
  const currentValue = String(value ?? "");
  const selectedIndex = options.findIndex((option) => option.value === currentValue);
  const activeIndex = Math.min(active, Math.max(options.length - 1, 0));
  const selected = options[selectedIndex];
  const selectedText = selected ? textOf(selected.label) || currentValue : currentValue;
  const accessibleLabel = label
    ? undefined
    : [nativeProps["aria-label"], selectedText || "Choose a value"]
        .filter(Boolean)
        .join(" ");
  const describedBy =
    [nativeProps["aria-describedby"], helpId, activeValidation ? feedbackId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !list.current?.contains(target)) {
        setOpen(false);
        setPlacement(null);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  // The list is portaled out of scroll/overflow containers and placed against
  // the trigger; a modal dialog becomes the portal host so the list stays in
  // the top layer with its dialog.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const anchor = trigger.getBoundingClientRect();
      const margin = 8;
      const gap = 4;
      const below = window.innerHeight - anchor.bottom - gap - margin;
      const above = anchor.top - gap - margin;
      const placeBelow = below >= 160 || below >= above;
      const maxHeight = Math.max(80, Math.min(240, placeBelow ? below : above));
      const width = Math.min(Math.max(anchor.width, 120), window.innerWidth - margin * 2);
      const left = Math.min(
        Math.max(anchor.left, margin),
        Math.max(window.innerWidth - width - margin, margin),
      );
      const next: MenuPlacement = {
        left,
        width,
        maxHeight,
        top: placeBelow ? anchor.bottom + gap : undefined,
        bottom: placeBelow ? undefined : window.innerHeight - anchor.top + gap,
      };
      setPlacement((previous) =>
        previous?.left === next.left &&
        previous.width === next.width &&
        previous.maxHeight === next.maxHeight &&
        previous.top === next.top &&
        previous.bottom === next.bottom
          ? previous
          : next,
      );
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  // Focus stays on the trigger. Scroll only the popup, not the page behind it.
  useLayoutEffect(() => {
    if (!open || !placement) return;
    const menu = list.current;
    const option = menu?.children[activeIndex];
    if (!menu || !option) return;
    const menuRect = menu.getBoundingClientRect();
    const viewTop = menuRect.top + menu.clientTop;
    const viewBottom = viewTop + menu.clientHeight;
    const optionRect = option.getBoundingClientRect();
    if (optionRect.top < viewTop) {
      menu.scrollTop -= viewTop - optionRect.top;
    } else if (optionRect.bottom > viewBottom) {
      menu.scrollTop += optionRect.bottom - viewBottom;
    }
  }, [activeIndex, open, placement]);

  const openMenu = () => {
    if (disabled) return;
    setActive(Math.max(selectedIndex, 0));
    setPlacement(null);
    setPortalTarget(triggerRef.current?.closest("dialog") ?? document.body);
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
    setPlacement(null);
  };

  const closeMenu = () => {
    setOpen(false);
    setPlacement(null);
  };

  const keyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "Escape") {
      if (open) {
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
      if (!open) {
        openMenu();
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(Math.min(Math.max(activeIndex + step, 0), Math.max(options.length - 1, 0)));
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      // Keep the button's native activation from double-triggering a choose.
      event.preventDefault();
      if (!open) {
        openMenu();
      } else if (options[activeIndex]) {
        choose(options[activeIndex]);
      }
    }
  };

  const control = (
    <>
      <span className="selectfield" ref={root}>
        <button
          id={triggerId}
          ref={triggerRef}
          type="button"
          role="combobox"
          className={["select-control", className, stateClass.trim()].filter(Boolean).join(" ")}
          disabled={disabled}
          title={title}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && options[activeIndex] ? `${listId}-${activeIndex}` : undefined}
          aria-labelledby={label ? `${labelId} ${valueId}` : undefined}
          aria-label={accessibleLabel}
          aria-describedby={describedBy}
          aria-invalid={activeValidation?.state === "invalid" || undefined}
          aria-required={nativeProps.required || undefined}
          onClick={() => (open ? closeMenu() : openMenu())}
          onKeyDown={keyDown}
          onFocus={onFocus}
          onBlur={(event) => {
            markTouched();
            onBlur?.(event);
          }}
          onPointerDown={onPointerDown}
        >
          <span className="select-control-value" id={valueId}>
            {selected ? selected.label : currentValue || "Choose a value"}
          </span>
          <Icon name="chevron-right" size={14} className="select-chevron" />
        </button>
        {open &&
          portalTarget &&
          // Portal events still bubble to the enclosing React card and its drag handler.
          createPortal(
            <span
              ref={list}
              id={listId}
              className="select-list select-list-fixed"
              role="listbox"
              aria-labelledby={label ? labelId : undefined}
              aria-label={label ? undefined : (nativeProps["aria-label"] ?? "Options")}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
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
              {options.map((option, index) => {
                const isSelected = option.value === currentValue;
                return (
                  <span
                    key={`${option.value}-${index}`}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={option.disabled || undefined}
                    className={`select-option${index === activeIndex ? " active" : ""}`}
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => choose(option)}
                    onPointerMove={() => setActive(index)}
                  >
                    <span className="select-check" aria-hidden="true">
                      {isSelected && <Icon name="check" size={13} />}
                    </span>
                    <span className="select-option-label">{option.label}</span>
                  </span>
                );
              })}
              {options.length === 0 && (
                <span className="select-empty" aria-disabled="true">
                  No options
                </span>
              )}
            </span>,
            portalTarget,
          )}
      </span>
      <select
        {...nativeProps}
        ref={native}
        id={selectId}
        className="select-native"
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
        className={["field", "field-bare", containerClassName, stateClass.trim()]
          .filter(Boolean)
          .join(" ")}
      >
        {control}
        <FieldFeedback id={feedbackId} validation={activeValidation} className={feedbackClassName} />
      </div>
    );
  }

  return (
    <div className={["field", containerClassName, stateClass.trim()].filter(Boolean).join(" ")}>
      {label && (
        <label id={labelId} htmlFor={triggerId} className={hideLabel ? "sr-only" : undefined}>
          {label}
        </label>
      )}
      {control}
      {help && (
        <span className="help" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={activeValidation} className={feedbackClassName} />
    </div>
  );
}
