import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, RefObject } from "react";
import { cn } from "../lib/cn";

export const menuListClasses =
  "select-list z-30 m-0 overflow-y-auto rounded-card border border-line-strong bg-surface p-1 font-normal shadow-floating";

export const menuItemClasses =
  "cursor-pointer rounded-md px-2.5 py-[7px] text-body-sm text-ink [overflow-wrap:anywhere]";

export type MenuPlacement = {
  left: number;
  width: number;
  maxHeight: number;
  side: "bottom" | "top";
  top?: number;
  bottom?: number;
};

export function anchoredMenuMotionClasses(side: MenuPlacement["side"]) {
  return cn(
    "transition-[opacity,scale,transform] duration-menu ease-out starting:scale-95 starting:opacity-0",
    side === "bottom" ? "origin-top" : "origin-bottom",
  );
}

type AnchoredMenuOptions = {
  minWidth?: number;
  /** Keep this much space between the menu and the window edge. */
  margin?: number;
  /** Space between the anchor and the menu. */
  gap?: number;
  /** Room below the anchor that counts as enough to open downwards. */
  preferred?: number;
  /** Tallest the menu may get. */
  maxHeight?: number;
  /** Floor for the clamped height so a tight window still shows a few rows. */
  minHeight?: number;
  /** Called when the anchor no longer intersects its clipping ancestors or the window. */
  onAnchorHidden?: () => void;
};

const samePlacement = (previous: MenuPlacement, next: MenuPlacement) =>
  previous.left === next.left &&
  previous.width === next.width &&
  previous.maxHeight === next.maxHeight &&
  previous.side === next.side &&
  previous.top === next.top &&
  previous.bottom === next.bottom;

const anchorIsVisible = (anchorElement: HTMLElement, anchor: DOMRect) => {
  if (anchor.width <= 0 || anchor.height <= 0) return false;
  let left = 0;
  let top = 0;
  let right = window.innerWidth;
  let bottom = window.innerHeight;
  const dialog = anchorElement.closest("dialog");
  for (
    let node: Element | null = anchorElement.parentElement;
    node;
    node = node.parentElement
  ) {
    const style = getComputedStyle(node);
    const clipsX = style.overflowX !== "visible";
    const clipsY = style.overflowY !== "visible";
    if (clipsX || clipsY) {
      const rect = node.getBoundingClientRect();
      if (clipsX) {
        left = Math.max(left, rect.left);
        right = Math.min(right, rect.right);
      }
      if (clipsY) {
        top = Math.max(top, rect.top);
        bottom = Math.min(bottom, rect.bottom);
      }
    }
    if (node === dialog) {
      // A top-layer dialog escapes ancestor clipping, so its own bounds are the outer limit.
      const rect = node.getBoundingClientRect();
      left = Math.max(left, rect.left);
      right = Math.min(right, rect.right);
      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
      break;
    }
  }
  if (right <= left || bottom <= top) return false;
  return anchor.right > left && anchor.left < right && anchor.bottom > top && anchor.top < bottom;
};

const animationTarget = (animation: Animation) => {
  if (animation.playState !== "running") return null;
  const effect = animation.effect;
  if (!effect || !("target" in effect)) return null;
  const target = (effect as KeyframeEffect).target;
  return target instanceof Element ? target : null;
};

/**
 * Headless placement for a popup menu: measures the anchor, chooses below or above, clamps the height to the window, and picks where to portal it.
 *
 * The menu must be portaled out of the anchor's scroll/overflow ancestors (`.panecontent`, `.pane`, `.appdialog`) or they clip it. A modal `<dialog>` becomes the portal host because the top layer hides body content from both pointer events and the dialog's focus trap; otherwise the body is the host. Repositioning listens to scroll in the capture phase so any scrolling ancestor moves the menu, not just the window. The menu closes via `onAnchorHidden` once the anchor no longer intersects the visible clip region (its scrolling/overflow ancestors, a top-layer dialog, or the window); partial clipping still counts as visible so small scroll increments do not abruptly dismiss it, and scrolling the menu or an unrelated pane leaves the anchor visible. It also tracks layout changes that move the anchor without scrolling or resizing the window: a validation message growing the dialog re-centers it, and a dialog entrance transform changes the fixed-position containing block. The observer covers the anchor and its ancestors for size changes, while animation/transition events drive frame-by-frame placement until ancestors settle.
 */
export function useAnchoredMenu(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  {
    margin = 8,
    minWidth = 120,
    gap = 4,
    preferred = 160,
    maxHeight: ceiling = 240,
    minHeight = 80,
    onAnchorHidden,
  }: AnchoredMenuOptions = {},
) {
  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const onAnchorHiddenRef = useRef(onAnchorHidden);
  useLayoutEffect(() => {
    onAnchorHiddenRef.current = onAnchorHidden;
  });

  useLayoutEffect(() => {
    if (!open) return;
    const anchorElement = anchorRef.current;
    if (!anchorElement) return;
    setPortalTarget(anchorElement.closest("dialog") ?? document.body);

    const ancestors: Element[] = [];
    for (let node: Element | null = anchorElement; node; node = node.parentElement) {
      ancestors.push(node);
    }

    const place = () => {
      const anchor = anchorElement.getBoundingClientRect();
      if (!anchorIsVisible(anchorElement, anchor)) {
        onAnchorHiddenRef.current?.();
        return;
      }
      const below = window.innerHeight - anchor.bottom - gap - margin;
      const above = anchor.top - gap - margin;
      const placeBelow = below >= preferred || below >= above;
      const maxHeight = Math.max(minHeight, Math.min(ceiling, placeBelow ? below : above));
      const width = Math.min(Math.max(anchor.width, minWidth), window.innerWidth - margin * 2);
      const left = Math.min(
        Math.max(anchor.left, margin),
        Math.max(window.innerWidth - width - margin, margin),
      );
      const next: MenuPlacement = {
        left,
        width,
        maxHeight,
        side: placeBelow ? "bottom" : "top",
        top: placeBelow ? anchor.bottom + gap : undefined,
        bottom: placeBelow ? undefined : window.innerHeight - anchor.top + gap,
      };
      setPlacement((previous) => (previous && samePlacement(previous, next) ? previous : next));
    };
    place();

    let frame = 0;
    const animating = () =>
      document.getAnimations().some((animation) => {
        const target = animationTarget(animation);
        return target !== null && ancestors.includes(target);
      });
    const step = () => {
      frame = 0;
      place();
      if (animating()) frame = requestAnimationFrame(step);
    };
    const trackLayoutTransition = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };
    if (animating()) trackLayoutTransition();

    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => place());
    for (const ancestor of ancestors) resizeObserver?.observe(ancestor);

    const layoutEvents = [
      "transitionrun",
      "transitionstart",
      "transitionend",
      "transitioncancel",
      "animationstart",
      "animationend",
      "animationcancel",
    ];
    for (const event of layoutEvents) {
      document.addEventListener(event, trackLayoutTransition, true);
    }
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      for (const event of layoutEvents) {
        document.removeEventListener(event, trackLayoutTransition, true);
      }
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, anchorRef, ceiling, gap, margin, minHeight, preferred, minWidth]);

  return {
    placement: open ? placement : null,
    portalTarget: open ? portalTarget : null,
  };
}

/** Scrolls only the menu (never the page) so the highlighted option stays in its client box while the highlight moves by keyboard. */
export function useScrollActiveOption(
  open: boolean,
  listRef: RefObject<HTMLElement | null>,
  activeIndex: number,
  placement: MenuPlacement | null,
) {
  useLayoutEffect(() => {
    if (!open || !placement) return;
    const menu = listRef.current;
    const option = menu?.children[activeIndex] as HTMLElement | undefined;
    if (!menu || !option) return;
    // Use unscaled layout offsets so scrolling stays exact while the menu enters with a scale transition.
    const optionTop =
      option.offsetParent === menu ? option.offsetTop : option.offsetTop - menu.offsetTop;
    const optionBottom = optionTop + option.offsetHeight;
    const viewTop = menu.scrollTop;
    const viewBottom = viewTop + menu.clientHeight;
    if (optionTop < viewTop) {
      menu.scrollTop = optionTop;
    } else if (optionBottom > viewBottom) {
      menu.scrollTop = optionBottom - menu.clientHeight;
    }
  }, [activeIndex, listRef, open, placement]);
}

/** Focuses the first menu button on open and closes the menu when pointerdown or focus moves outside the menu and trigger. */
export function useMenuDismiss(
  open: boolean,
  placement: MenuPlacement | null,
  menuRef: RefObject<HTMLElement | null>,
  triggerRef: RefObject<HTMLElement | null>,
  onDismiss: () => void,
) {
  const dismissNow = useEffectEvent(onDismiss);
  useEffect(() => {
    if (!open || !placement) return;
    const dismiss = (event: Event) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !triggerRef.current?.contains(target)) {
        dismissNow();
      }
    };
    if (!menuRef.current?.contains(document.activeElement)) {
      menuRef.current?.querySelector("button")?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open, placement, menuRef, triggerRef]);
}

/** Handles Escape, Home, End, and ArrowUp/ArrowDown focus cycling for a portaled button menu. */
export function handleMenuKeyDown(event: KeyboardEvent<HTMLElement>, onEscape: () => void) {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    onEscape();
    return;
  }
  if (
    event.key !== "ArrowUp" &&
    event.key !== "ArrowDown" &&
    event.key !== "Home" &&
    event.key !== "End"
  ) {
    return;
  }
  event.preventDefault();
  const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
  if (!items.length) return;
  if (event.key === "Home") {
    items[0].focus();
    return;
  }
  if (event.key === "End") {
    items[items.length - 1].focus();
    return;
  }
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
}
