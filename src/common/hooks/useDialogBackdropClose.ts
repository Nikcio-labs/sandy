import { useRef, type MouseEvent, type PointerEvent } from "react";

function isInsideDialog(event: { clientX: number; clientY: number; currentTarget: HTMLDialogElement }) {
  const bounds = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX >= bounds.left &&
    event.clientX <= bounds.right &&
    event.clientY >= bounds.top &&
    event.clientY <= bounds.bottom
  );
}

/** Closes a modal `<dialog>` when the user clicks directly on its backdrop, ignoring drags that started inside the dialog panel. */
export function useDialogBackdropClose(close: () => void) {
  const startedInside = useRef(false);

  return {
    "data-backdrop-close": "true" as const,
    onPointerDown: (event: PointerEvent<HTMLDialogElement>) => {
      startedInside.current = event.target !== event.currentTarget || isInsideDialog(event);
    },
    onClick: (event: MouseEvent<HTMLDialogElement>) => {
      if (startedInside.current) {
        startedInside.current = false;
        return;
      }
      if (event.target === event.currentTarget && !isInsideDialog(event)) {
        close();
      }
    },
  };
}
