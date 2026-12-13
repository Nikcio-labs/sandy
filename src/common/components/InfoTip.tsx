import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import "./InfoTip.css";

const VIEWPORT_MARGIN = 8;
const TRIGGER_GAP = 8;

type Placement = { top: number; left: number };

/**
 * A small info icon whose explanation appears on hover or keyboard focus.
 * The trigger stays a focusable span rather than a button so it can sit
 * inside a clickable option card without nesting one control in another.
 *
 * The bubble is portaled to the body because an option card becomes a
 * stacking context on hover and scroll containers clip their descendants,
 * so an in-flow bubble can end up painted underneath neighboring cards.
 */
export default function InfoTip({ label, className }: { label: string; className?: string }) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<Placement | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const trigger = triggerRef.current;
      const bubble = bubbleRef.current;
      if (!trigger || !bubble) return;
      const anchor = trigger.getBoundingClientRect();
      const { width, height } = bubble.getBoundingClientRect();
      const fitsBelow = anchor.bottom + TRIGGER_GAP + height <= window.innerHeight - VIEWPORT_MARGIN;
      const top = fitsBelow
        ? anchor.bottom + TRIGGER_GAP
        : Math.max(VIEWPORT_MARGIN, anchor.top - TRIGGER_GAP - height);
      const left = Math.min(
        Math.max(anchor.left, VIEWPORT_MARGIN),
        Math.max(window.innerWidth - width - VIEWPORT_MARGIN, VIEWPORT_MARGIN),
      );
      setPlacement((previous) =>
        previous?.top === top && previous.left === left ? previous : { top, left },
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

  const hide = () => {
    setOpen(false);
    setPlacement(null);
  };

  return (
    <span
      className={className ? `infotip ${className}` : "infotip"}
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={hide}
      onFocus={() => setOpen(true)}
      onBlur={hide}
      onKeyDown={(event) => {
        if (event.key === "Escape") hide();
      }}
    >
      <span ref={triggerRef} className="infotip-trigger" role="img" tabIndex={0} aria-label={label}>
        <Icon name="info" size={15} />
      </span>
      {open &&
        createPortal(
          <span
            ref={bubbleRef}
            className="infotip-bubble"
            aria-hidden="true"
            style={placement ?? { top: 0, left: 0, visibility: "hidden" }}
          >
            {label}
          </span>,
          document.body,
        )}
    </span>
  );
}
