import {
  createContext,
  useCallback,
  useContext,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type Ref,
} from "react";
import { cn } from "../lib/cn";
import { Button } from "./Button";
import Icon from "./Icon";

type DialogContextValue = {
  titleId: string;
  descriptionId: string;
  registerTitle: () => () => void;
  registerDescription: () => () => void;
  requestClose: () => void;
  busy: boolean;
};

const DialogContext = createContext<DialogContextValue | null>(null);

function useDialogContext(part: string): DialogContextValue {
  const value = useContext(DialogContext);
  if (!value) throw new Error(`${part} must be rendered inside Dialog.`);
  return value;
}

export type DialogProps = Omit<ComponentProps<"dialog">, "open" | "onClose"> & {
  ref?: Ref<HTMLDialogElement>;
  open?: boolean;
  onClose?: () => void;
  busy?: boolean;
  size?: "default" | "wide";
  closeOnBackdrop?: boolean;
  inline?: boolean;
  initialFocus?: "auto" | "button" | "input" | "none";
};

function insideDialogBounds(node: HTMLDialogElement, clientX: number, clientY: number) {
  const bounds = node.getBoundingClientRect();
  return (
    clientX >= bounds.left &&
    clientX <= bounds.right &&
    clientY >= bounds.top &&
    clientY <= bounds.bottom
  );
}

export function Dialog({
  ref,
  open = true,
  onClose,
  busy = false,
  size = "default",
  closeOnBackdrop = true,
  inline = false,
  initialFocus = "auto",
  className,
  children,
  onCancel,
  onClick,
  onPointerDown,
  onPointerCancel,
  "aria-labelledby": ariaLabelledBy,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  ...props
}: DialogProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closed = useRef(false);
  const pointerDownInside = useRef(false);
  const busyRef = useRef(busy);
  const onCloseRef = useRef(onClose);
  const [titleCount, setTitleCount] = useState(0);
  const [descriptionCount, setDescriptionCount] = useState(0);

  useLayoutEffect(() => {
    busyRef.current = busy;
    onCloseRef.current = onClose;
  });

  useImperativeHandle(ref, () => dialogRef.current as HTMLDialogElement);

  const registerTitle = useCallback(() => {
    setTitleCount((count) => count + 1);
    return () => setTitleCount((count) => Math.max(0, count - 1));
  }, []);

  const registerDescription = useCallback(() => {
    setDescriptionCount((count) => count + 1);
    return () => setDescriptionCount((count) => Math.max(0, count - 1));
  }, []);

  const requestClose = useCallback(() => {
    if (busyRef.current || closed.current) return;
    const node = dialogRef.current;
    closed.current = true;
    onCloseRef.current?.();
    if (node?.open && !inline) node.close();
  }, [inline]);

  useLayoutEffect(() => {
    if (inline) return;
    const node = dialogRef.current;
    if (!node) return;
    if (open) {
      closed.current = false;
      if (!node.open) {
        node.showModal();
        if (initialFocus === "button") {
          node.querySelector<HTMLButtonElement>("button")?.focus();
        } else if (initialFocus === "input") {
          node.querySelector<HTMLInputElement>("input")?.focus();
        }
      }
      return () => {
        if (node.open) node.close();
      };
    }
    if (node.open) node.close();
  }, [open, inline, initialFocus]);

  const labelledBy = ariaLabelledBy ?? (!ariaLabel && titleCount > 0 ? titleId : undefined);
  const describedBy = ariaDescribedBy ?? (descriptionCount > 0 ? descriptionId : undefined);

  return (
    <DialogContext.Provider
      value={{
        titleId,
        descriptionId,
        registerTitle,
        registerDescription,
        requestClose,
        busy,
      }}
    >
      <dialog
        {...props}
        data-slot="dialog"
        data-size={size}
        ref={dialogRef}
        open={inline ? true : undefined}
        className={cn(
          "appdialog [--dialog-pad:24px] relative rounded-window border border-line-strong bg-surface p-[var(--dialog-pad)] text-ink [scroll-padding-block:70px_84px] max-compact:[--dialog-pad:16px] [@media(max-height:660px)]:[--dialog-pad:16px]",
          !inline &&
            (size === "wide"
              ? "max-h-[calc(100dvh-50px)] w-[min(680px,calc(100vw-32px))] overflow-y-auto shadow-dialog max-compact:max-h-[calc(100dvh-24px)] [@media(max-height:660px)]:max-h-[calc(100dvh-24px)]"
              : "max-h-[calc(100dvh-50px)] w-[min(560px,calc(100vw-32px))] overflow-y-auto shadow-dialog max-compact:max-h-[calc(100dvh-24px)] [@media(max-height:660px)]:max-h-[calc(100dvh-24px)]"),
          closeOnBackdrop && "cursor-default",
          inline &&
            "dialog-inline m-0 max-h-none w-full overflow-visible shadow-panel [&_.actionbar.end]:static [&_.actionbar.end]:mb-0 [&_.actionbar.end]:pb-0",
          className,
        )}
        data-backdrop-close={closeOnBackdrop ? "true" : undefined}
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        onCancel={(event) => {
          onCancel?.(event);
          if (event.defaultPrevented) return;
          if (busyRef.current) event.preventDefault();
        }}
        onClose={(event) => {
          if (inline) return;
          if (event.currentTarget.open || closed.current) return;
          closed.current = true;
          onCloseRef.current?.();
        }}
        onPointerDown={(event) => {
          onPointerDown?.(event);
          if (inline) return;
          // Remember drags that start inside the dialog so releasing a text selection over the backdrop does not close it.
          pointerDownInside.current = insideDialogBounds(
            event.currentTarget,
            event.clientX,
            event.clientY,
          );
        }}
        onPointerCancel={(event) => {
          onPointerCancel?.(event);
          pointerDownInside.current = false;
        }}
        onClick={(event) => {
          const startedInside = pointerDownInside.current;
          pointerDownInside.current = false;
          onClick?.(event);
          if (event.defaultPrevented || !closeOnBackdrop || inline || startedInside) return;
          if (event.target !== event.currentTarget) return;
          if (!insideDialogBounds(event.currentTarget, event.clientX, event.clientY)) {
            requestClose();
          }
        }}
      >
        {children}
      </dialog>
    </DialogContext.Provider>
  );
}

export function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      {...props}
      className={cn(
        "sectionhead flex flex-nowrap items-start justify-between gap-2 [&>div]:min-w-0 [&>div]:flex-1 [&_h2]:mr-0 [&_h2]:min-w-0",
        className,
      )}
    />
  );
}

export function DialogTitle({ id, className, ...props }: ComponentProps<"h2">) {
  const { titleId, registerTitle } = useDialogContext("DialogTitle");
  useLayoutEffect(() => {
    if (id) return;
    return registerTitle();
  }, [id, registerTitle]);
  return (
    <h2
      data-slot="dialog-title"
      id={id ?? titleId}
      {...props}
      className={cn("mb-2 mr-9 mt-0 text-title-compact tracking-[-0.6px] [overflow-wrap:anywhere]", className)}
    />
  );
}

export function DialogDescription({ id, className, ...props }: ComponentProps<"p">) {
  const { descriptionId, registerDescription } = useDialogContext("DialogDescription");
  useLayoutEffect(() => {
    if (id) return;
    return registerDescription();
  }, [id, registerDescription]);
  return (
    <p
      data-slot="dialog-description"
      id={id ?? descriptionId}
      {...props}
      className={cn(
        "help intro mb-[18px] mt-0 block text-body-sm font-normal leading-loose text-muted [overflow-wrap:anywhere] max-compact:mb-3 max-compact:leading-[1.45]",
        className,
      )}
    />
  );
}

export type DialogCloseProps = Omit<ComponentProps<typeof Button>, "variant"> & {
  label?: string;
  floating?: boolean;
  iconSize?: number;
  keepFocusableWhenBusy?: boolean;
};

export function DialogClose({
  label = "Close dialog",
  floating = false,
  iconSize = 20,
  keepFocusableWhenBusy = false,
  className,
  disabled,
  onClick,
  "aria-label": ariaLabel,
  children,
  ...props
}: DialogCloseProps) {
  const { requestClose, busy } = useDialogContext("DialogClose");
  return (
    <Button
      {...props}
      data-dialog-close=""
      variant="icon"
      className={cn(floating && "dialogclose absolute right-3 top-[14px]", className)}
      aria-label={ariaLabel ?? label}
      disabled={keepFocusableWhenBusy ? disabled : (disabled ?? busy)}
      aria-disabled={keepFocusableWhenBusy ? (busy || props["aria-disabled"]) : props["aria-disabled"]}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) requestClose();
      }}
    >
      {children ?? <Icon name="close" size={iconSize} />}
    </Button>
  );
}

export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      {...props}
      className={cn(
        "actionbar end sticky bottom-[calc(-1*var(--dialog-pad))] mb-[calc(12px-var(--dialog-pad))] mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-line bg-surface py-3 max-compact:mt-[14px]",
        className,
      )}
    />
  );
}
