import { useEffect, useState } from "react";

/**
 * The phone layout's one breakpoint (docs/specs/2026-12-01-mobile-view-over-meshnet.md, The page at phone width).
 * Every phone rule in a stylesheet sits under `@media (max-width: 40rem)`, written out, since custom properties don't
 * work in media queries; styles/phoneWidth.test.ts checks the two agree.
 */
export const PHONE_QUERY = "(max-width: 40rem)";

/**
 * The card page's stacked layout (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Stacked, below 60rem):
 * below it the card page is one column, and the chat closes to one row. `pages/Card.module.css` writes it out as
 * `@media (max-width: 60rem)`; styles/stackedWidth.test.ts checks the two agree.
 */
export const STACKED_QUERY = "(max-width: 60rem)";

function query(media: string): MediaQueryList | null {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(media) : null;
}

/** Whether `media` matches right now, following the window as it resizes. False where `matchMedia` is missing. */
function useMedia(media: string): boolean {
  const [matches, setMatches] = useState(() => query(media)?.matches ?? false);
  useEffect(() => {
    const list = query(media);
    if (!list) return;
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener?.("change", update);
    return () => list.removeEventListener?.("change", update);
  }, [media]);
  return matches;
}

/** Whether the window is phone width right now, following the window as it resizes. False where `matchMedia` is missing. */
export function usePhoneWidth(): boolean {
  return useMedia(PHONE_QUERY);
}

/**
 * Where pasting and dropping a picture isn't the way: a finger is the main pointer, or the page has its phone layout.
 * A box that takes images offers Add a photo there. Not `hover: none`: some Android phones say they can hover.
 */
export const PHOTO_QUERY = `(pointer: coarse), ${PHONE_QUERY}`;

/** Whether a box offers Add a photo right now, in place of its "Paste or drop images". */
export function usePicksPhotos(): boolean {
  return useMedia(PHOTO_QUERY);
}

/** Whether the card page is stacked right now (60rem or narrower), following the window. False where `matchMedia` is missing. */
export function useStackedWidth(): boolean {
  return useMedia(STACKED_QUERY);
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
