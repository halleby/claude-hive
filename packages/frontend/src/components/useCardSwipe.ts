/**
 * A swipe between cards (docs/changelog/2026-12-25-home-that-leads.md): left for the next, right for the one before. The
 * card follows your finger, so you can see it's about to go and pull it back. Up and down still scroll the page: the
 * element has `touch-action: pan-y`, and a drag counts once it's clearly sideways.
 */
import { useEffect, useRef, type RefObject } from "react";

/** Sideways this far, in pixels, before the card follows. */
const START = 12;
/** Let go past this share of the width, or this many pixels, and the card goes. */
const SHARE = 0.28;
const FAR = 96;
/** The phone's own Back swipe starts here, at the screen's edges. */
const EDGE = 24;

/** What a drag that starts in these is for: typing, picking, or scrolling them sideways. */
const OWN_DRAG = "input, textarea, select, pre, [contenteditable]";

/** Whether a finished drag goes to another card, and which way: 1 the next, -1 the one before, 0 neither. */
export function swipeStep(dx: number, width: number): -1 | 0 | 1 {
  if (Math.abs(dx) < Math.min(FAR, width * SHARE)) return 0;
  return dx < 0 ? 1 : -1;
}

export function useCardSwipe(ref: RefObject<HTMLElement | null>, onStep: (step: -1 | 1) => void, enabled: boolean) {
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    let from: { x: number; y: number } | null = null;
    let following = false;
    const place = (dx: number) => element.style.setProperty("--swipe-x", `${dx}px`);
    const end = () => {
      from = null;
      following = false;
      delete element.dataset.swiping;
      element.style.removeProperty("--swipe-x");
    };
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (event.touches.length !== 1 || !touch) return end();
      if (touch.clientX < EDGE || touch.clientX > window.innerWidth - EDGE) return;
      if (event.target instanceof Element && event.target.closest(OWN_DRAG)) return;
      from = { x: touch.clientX, y: touch.clientY };
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!from || !touch) return;
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      if (!following) {
        if (Math.abs(dy) > START && Math.abs(dy) > Math.abs(dx)) return end();
        if (Math.abs(dx) < START || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
        following = true;
        element.dataset.swiping = "";
      }
      if (event.cancelable) event.preventDefault();
      place(dx);
    };
    const onEnd = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      const went = from && following && touch ? swipeStep(touch.clientX - from.x, element.clientWidth) : 0;
      end();
      if (went !== 0) step.current(went);
    };
    element.addEventListener("touchstart", onStart, { passive: true });
    // Not passive: a sideways drag must not scroll the page too.
    element.addEventListener("touchmove", onMove, { passive: false });
    element.addEventListener("touchend", onEnd);
    element.addEventListener("touchcancel", end);
    return () => {
      end();
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
      element.removeEventListener("touchend", onEnd);
      element.removeEventListener("touchcancel", end);
    };
  }, [ref, enabled]);
}
