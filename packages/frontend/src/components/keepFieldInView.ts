import { useEffect, type RefObject } from "react";
import { usePhoneWidth } from "./phone";

/** How long the phone's keyboard is given to settle before the field is scrolled into view. */
export const KEYBOARD_SETTLE_MS = 300;

/**
 * Keeps the focused field of a phone form in view above the keyboard: when a field in `root` takes focus, and again
 * when the visual viewport resizes (the keyboard opened or closed), the field is scrolled into view once things have
 * settled. Does nothing above phone width, and where the browser has no `scrollIntoView` (jsdom). The viewport's
 * height itself is the browser's: the page's viewport meta says `interactive-widget=resizes-content`.
 */
export function useKeepFieldInView(root: RefObject<HTMLElement | null>, active = true) {
  const phone = usePhoneWidth();
  useEffect(() => {
    const el = root.current;
    if (!phone || !active || !el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reveal = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && el.contains(focused) && typeof focused.scrollIntoView === "function") {
          focused.scrollIntoView({ block: "nearest" });
        }
      }, KEYBOARD_SETTLE_MS);
    };
    el.addEventListener("focusin", reveal);
    const viewport = typeof window !== "undefined" ? window.visualViewport : null;
    viewport?.addEventListener("resize", reveal);
    return () => {
      clearTimeout(timer);
      el.removeEventListener("focusin", reveal);
      viewport?.removeEventListener("resize", reveal);
    };
  }, [phone, active, root]);
}
