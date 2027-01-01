import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type Ref,
  type RefObject,
} from "react";
import { cn } from "../lib/cn";
import { Button } from "./Button";
import Icon from "./Icon";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

type DrawerContextValue = {
  titleId: string;
  registerTitle: () => () => void;
  onClose: () => void;
  closeRef: RefObject<HTMLButtonElement | null>;
};

const DrawerContext = createContext<DrawerContextValue | null>(null);

function useDrawerContext(part: string): DrawerContextValue {
  const value = useContext(DrawerContext);
  if (!value) throw new Error(`${part} must be rendered inside Drawer.`);
  return value;
}

export type DrawerProps = Omit<ComponentProps<"aside">, "open"> & {
  ref?: Ref<HTMLElement>;
  open: boolean;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
  backdropLabel?: string;
  inline?: boolean;
  /** Keep programmatic focus changes inside the drawer while it is open. */
  containFocus?: boolean;
  /** Skip focusing the close button on open when the caller focuses a specific control inside the drawer. */
  skipInitialFocus?: boolean;
};

/** Right-hand slide-over sheet with backdrop, Escape dismissal, and Tab focus trap. */
export function Drawer({
  ref,
  open,
  onClose,
  returnFocusRef,
  backdropLabel,
  inline = false,
  containFocus = false,
  skipInitialFocus = false,
  className,
  children,
  "aria-labelledby": ariaLabelledBy,
  "aria-label": ariaLabel,
  ...props
}: DrawerProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const drawerRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const lastInsideFocus = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const wasOpen = useRef(false);
  const [titleCount, setTitleCount] = useState(0);

  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  useImperativeHandle(ref, () => drawerRef.current as HTMLElement);

  const registerTitle = useCallback(() => {
    setTitleCount((count) => count + 1);
    return () => setTitleCount((count) => Math.max(0, count - 1));
  }, []);

  useEffect(() => {
    if (inline) return;
    if (open && !wasOpen.current) {
      if (!skipInitialFocus) closeRef.current?.focus();
    } else if (!open && wasOpen.current) {
      returnFocusRef?.current?.focus();
    }
    wasOpen.current = open;
  }, [open, inline, skipInitialFocus, returnFocusRef]);

  useEffect(() => {
    if (!open || inline || !containFocus) return;
    const onFocusIn = (event: FocusEvent) => {
      const drawer = drawerRef.current;
      if (!drawer) return;
      const target = event.target;
      if (target instanceof Node && drawer.contains(target)) {
        lastInsideFocus.current = target instanceof HTMLElement ? target : null;
        return;
      }
      const previous = lastInsideFocus.current;
      const fallback =
        previous && previous.isConnected && !previous.matches(":disabled")
          ? previous
          : closeRef.current;
      fallback?.focus({ preventScroll: true });
    };
    window.addEventListener("focusin", onFocusIn, true);
    return () => window.removeEventListener("focusin", onFocusIn, true);
  }, [open, inline, containFocus]);

  useEffect(() => {
    if (!open || inline) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const drawer = drawerRef.current;
      if (!drawer) return;
      const items = [...drawer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
        (item) => item.offsetParent !== null,
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = active instanceof HTMLElement && drawer.contains(active);
      if (event.shiftKey && (!inside || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, inline]);

  if (!open) return null;

  const labelledBy = ariaLabelledBy ?? (!ariaLabel && titleCount > 0 ? titleId : undefined);

  const panel = (
    <aside
      {...props}
      ref={drawerRef}
      data-slot="drawer"
      role="dialog"
      aria-modal={inline ? undefined : "true"}
      aria-label={ariaLabel}
      aria-labelledby={labelledBy}
      className={cn(
        "relative z-[1] flex flex-col border-l border-line-strong bg-paper",
        inline
          ? "h-auto w-[min(460px,100%)] overflow-hidden rounded-lg border shadow-panel"
          : "h-full w-[min(460px,100%)] shadow-drawer animate-[drawer-slide-in_var(--panel)_var(--enter)] motion-reduce:animate-none max-compact:w-full max-compact:border-l-0",
        className,
      )}
    >
      {children}
    </aside>
  );

  const contextValue: DrawerContextValue = {
    titleId,
    registerTitle,
    onClose: () => onCloseRef.current(),
    closeRef,
  };

  if (inline) {
    return <DrawerContext.Provider value={contextValue}>{panel}</DrawerContext.Provider>;
  }

  return (
    <DrawerContext.Provider value={contextValue}>
      <div className="pointer-events-auto absolute inset-0 z-20 flex justify-end">
        <button
          type="button"
          className="absolute inset-0 cursor-default border-0 bg-backdrop-soft p-0 active:transform-none animate-[drawer-backdrop-in_var(--hover)_var(--out)] motion-reduce:animate-none"
          aria-label={backdropLabel}
          aria-hidden={backdropLabel ? undefined : "true"}
          tabIndex={-1}
          onClick={onClose}
        />
        {panel}
      </div>
    </DrawerContext.Provider>
  );
}

export function DrawerHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="drawer-header"
      {...props}
      className={cn(
        "flex shrink-0 items-center justify-between gap-3 border-b border-line bg-paper py-3 pl-[18px] pr-3.5",
        className,
      )}
    />
  );
}

export function DrawerTitle({ id, className, ...props }: ComponentProps<"h2">) {
  const { titleId, registerTitle } = useDrawerContext("DrawerTitle");
  useLayoutEffect(() => {
    if (id) return;
    return registerTitle();
  }, [id, registerTitle]);
  return (
    <h2
      data-slot="drawer-title"
      id={id ?? titleId}
      {...props}
      className={cn("m-0 text-body font-bold tracking-[-0.15px]", className)}
    />
  );
}

export type DrawerCloseProps = Omit<ComponentProps<typeof Button>, "variant"> & {
  label?: string;
};

export function DrawerClose({
  label = "Close drawer",
  onClick,
  "aria-label": ariaLabel,
  children,
  ...props
}: DrawerCloseProps) {
  const { onClose, closeRef } = useDrawerContext("DrawerClose");
  return (
    <Button
      {...props}
      ref={closeRef}
      data-slot="drawer-close"
      variant="icon"
      aria-label={ariaLabel ?? label}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) onClose();
      }}
    >
      {children ?? <Icon name="close" size={16} />}
    </Button>
  );
}

export function DrawerBody({ ref, className, ...props }: ComponentProps<"div"> & { ref?: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      data-slot="drawer-body"
      {...props}
      className={cn("flex min-h-0 flex-1 flex-col", className)}
    />
  );
}
