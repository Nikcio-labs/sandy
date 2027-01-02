import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn";
import Icon from "./Icon";

const VIEWPORT_MARGIN = 8;
const TRIGGER_GAP = 8;

type Placement = { top: number; left: number; side: "bottom" | "top" };

/** Hover/focus explanation attached to an inline icon. Trigger stays a focusable span (role="img") so it can sit inside clickable option cards. */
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
      const side: Placement["side"] = fitsBelow ? "bottom" : "top";
      const top = fitsBelow
        ? anchor.bottom + TRIGGER_GAP
        : Math.max(VIEWPORT_MARGIN, anchor.top - TRIGGER_GAP - height);
      const left = Math.min(
        Math.max(anchor.left, VIEWPORT_MARGIN),
        Math.max(window.innerWidth - width - VIEWPORT_MARGIN, VIEWPORT_MARGIN),
      );
      setPlacement((previous) =>
        previous?.top === top && previous.left === left && previous.side === side
          ? previous
          : { top, left, side },
      );
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, label]);

  const hide = () => {
    setOpen(false);
    setPlacement(null);
  };

  return (
    <span
      data-slot="infotip"
      className={cn("infotip inline-flex shrink-0 items-center", className)}
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={hide}
      onFocus={() => setOpen(true)}
      onBlur={hide}
      onKeyDown={(event) => {
        if (event.key === "Escape") hide();
      }}
    >
      <span
        ref={triggerRef}
        className="infotip-trigger inline-flex cursor-help items-center justify-center rounded-full text-muted focus-visible:focus-ring focus-visible:outline-offset-[2px]"
        role="img"
        tabIndex={0}
        aria-label={label}
      >
        <Icon name="info" size={15} />
      </span>
      {open &&
        createPortal(
          <span
            ref={bubbleRef}
            className={cn(
              "infotip-bubble pointer-events-none fixed z-[60] w-max max-w-[min(280px,calc(100vw-16px))] whitespace-normal rounded-lg border border-line-strong bg-surface px-2.5 py-2 text-left font-body text-meta font-normal leading-normal text-ink shadow-floating",
              placement &&
                cn(
                  "transition-[opacity,scale,transform] duration-tooltip ease-out starting:scale-[0.97] starting:opacity-0",
                  placement.side === "bottom" ? "origin-top" : "origin-bottom",
                ),
            )}
            aria-hidden="true"
            style={
              placement
                ? { top: placement.top, left: placement.left }
                : { top: 0, left: 0, visibility: "hidden" }
            }
          >
            {label}
          </span>,
          document.body,
        )}
    </span>
  );
}
