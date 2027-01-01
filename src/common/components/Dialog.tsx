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
  closeOnBackdrop?: boolean;
  /** Renders a non-modal preview in document flow (for Storybook). */
  inline?: boolean;
  initialFocus?: "auto" | "button" | "input" | "none";
};

export function Dialog({
  ref,
  open = true,
  onClose,
  busy = false,
  closeOnBackdrop = false,
  inline = false,
  initialFocus = "auto",
  className,
  children,
  onCancel,
  onClick,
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

  // Run before paint so child useEffect autofocus hooks see the dialog in the top layer.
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
  const classes = ["appdialog", inline && "dialog-inline", className].filter(Boolean).join(" ");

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
        ref={dialogRef}
        open={inline ? true : undefined}
        className={classes}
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
          // StrictMode can reopen the dialog before an earlier close event arrives.
          if (event.currentTarget.open || closed.current) return;
          closed.current = true;
          onCloseRef.current?.();
        }}
        onClick={(event) => {
          onClick?.(event);
          if (event.defaultPrevented || !closeOnBackdrop || inline) return;
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          ) {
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
  return <div {...props} className={["sectionhead", className].filter(Boolean).join(" ")} />;
}

export function DialogTitle({ id, ...props }: ComponentProps<"h2">) {
  const { titleId, registerTitle } = useDialogContext("DialogTitle");
  useLayoutEffect(() => {
    if (id) return;
    return registerTitle();
  }, [id, registerTitle]);
  return <h2 id={id ?? titleId} {...props} />;
}

export function DialogDescription({ id, className, ...props }: ComponentProps<"p">) {
  const { descriptionId, registerDescription } = useDialogContext("DialogDescription");
  useLayoutEffect(() => {
    if (id) return;
    return registerDescription();
  }, [id, registerDescription]);
  return (
    <p
      id={id ?? descriptionId}
      {...props}
      className={["help", "intro", className].filter(Boolean).join(" ")}
    />
  );
}

export type DialogCloseProps = Omit<ComponentProps<typeof Button>, "variant"> & {
  label?: string;
  floating?: boolean;
  iconSize?: number;
  /** Keep the button in the tab order while busy (using aria-disabled instead of disabled). */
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
      variant="icon"
      className={[floating && "dialogclose", className].filter(Boolean).join(" ") || undefined}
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
  return <div {...props} className={["actionbar", "end", className].filter(Boolean).join(" ")} />;
}
