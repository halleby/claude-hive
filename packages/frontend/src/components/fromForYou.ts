// Whether the card page was opened from a For you entry (docs/specs/2026-11-28-back-to-for-you-after-a-lane-action.md).
// The memory is React Router location state on the history entry: it never shows in the URL, so a typed or pasted
// address and the board never carry it, while a reload of the card page or browser Back to it keeps it.
import { useCallback, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router";
import { useForYou } from "./forYou";

/** The location state For you's entry link passes to the card page. */
export const FROM_FOR_YOU = { from: "for-you" } as const;

/**
 * The state Home's entries and mini tiles pass, with the Home address they were on, so the way back keeps a folder
 * (docs/specs/2026-12-06-project-folders-on-home.md, Back to Home).
 */
export function fromHome(home: string): { from: "for-you"; home: string } {
  return { from: FROM_FOR_YOU.from, home };
}

/** Where Home was for a state from Home: its `home`, or `/` for a state that has none, such as one from before folders. */
export function homeOf(state: unknown): string {
  const home = typeof state === "object" && state !== null ? (state as { home?: unknown }).home : undefined;
  return typeof home === "string" && home.startsWith("/") && !home.startsWith("//") ? home : "/";
}

/** Whether Chat about this on Home opened the card page: a stacked page then opens its chat row, where you write. */
export function cameToTalk(state: unknown): boolean {
  return typeof state === "object" && state !== null && (state as { talk?: unknown }).talk === true;
}

/** True only for a location state that says it came from For you; anything else, including no state, is false. */
export function cameFromForYou(state: unknown): boolean {
  return typeof state === "object" && state !== null && (state as { from?: unknown }).from === FROM_FOR_YOU.from;
}

/**
 * Back to Home once something you did to the card went through: a lane action other than Stop, or Park from the card's
 * ☰ (docs/specs/2026-12-03-park-moves-into-the-card-s-menu.md). It does nothing unless the card was opened from Home.
 * It reloads Home's list first, so the card you just moved on is gone from it when you land, and goes only while the
 * page still shows `cardId`: an answer that arrives after you moved on mustn't pull you away.
 */
export function useBackToHome(cardId: string | null, fromForYou: boolean, home = "/"): () => void {
  const navigate = useNavigate();
  const { reload } = useForYou();
  // The card the page shows is the route's `:id`, so this is used under a card's route only. Cleared when it goes.
  const { id: routeId } = useParams();
  const shown = useRef<string | null>(null);
  useEffect(() => {
    shown.current = routeId ?? null;
    return () => {
      shown.current = null;
    };
  }, [routeId]);
  return useCallback(() => {
    if (!fromForYou || cardId === null || shown.current !== cardId) return;
    void reload().then(() => {
      if (shown.current === cardId) void navigate(home);
    });
  }, [fromForYou, cardId, reload, navigate, home]);
}
