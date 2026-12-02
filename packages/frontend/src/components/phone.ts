import { useEffect, useState } from "react";

/**
 * The phone layout's one breakpoint (docs/specs/2026-12-01-mobile-view-over-meshnet.md, The page at phone width).
 * Every phone rule in a stylesheet sits under `@media (max-width: 40rem)`, written out, since custom properties don't
 * work in media queries; styles/phoneWidth.test.ts checks the two agree.
 */
export const PHONE_QUERY = "(max-width: 40rem)";

function query(): MediaQueryList | null {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(PHONE_QUERY) : null;
}

/** Whether the window is phone width right now, following the window as it resizes. False where `matchMedia` is missing. */
export function usePhoneWidth(): boolean {
  const [phone, setPhone] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const list = query();
    if (!list) return;
    const update = () => setPhone(list.matches);
    update();
    list.addEventListener?.("change", update);
    return () => list.removeEventListener?.("change", update);
  }, []);
  return phone;
}

/**
 * The installed app: Chrome opens it in `standalone` display mode
 * (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The app on the phone).
 */
export const STANDALONE_QUERY = "(display-mode: standalone)";

function standaloneQuery(): MediaQueryList | null {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(STANDALONE_QUERY) : null;
}

/** Whether the page runs as the installed app right now. False where `matchMedia` is missing. */
export function isStandalone(): boolean {
  return standaloneQuery()?.matches ?? false;
}

/** Whether the page runs as the installed app, following it as it changes. False where `matchMedia` is missing. */
export function useStandalone(): boolean {
  const [standalone, setStandalone] = useState(isStandalone);
  useEffect(() => {
    const list = standaloneQuery();
    if (!list) return;
    const update = () => setStandalone(list.matches);
    update();
    list.addEventListener?.("change", update);
    return () => list.removeEventListener?.("change", update);
  }, []);
  return standalone;
}
