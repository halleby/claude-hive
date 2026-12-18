import { LANES, ordinal, waitsOver, type CardSummary } from "@hive/shared";
import type { IconName } from "../icons/icons";
import type { StubState } from "./LaneSteps";
import type { BadgeTone } from "./ui/Badge";

export interface CardBadge {
  tone: BadgeTone;
  /** The pill's sentence-case word: "Needs you" or "Working". Its mark is drawn from the tone, never written. */
  label: string;
}

/**
 * The pill a card's tile shows, and the one rule the Board's "waiting for you" counts by
 * (docs/specs/2026-11-27-board-by-project.md): none in Ideas, which wait for Start rather than an answer, and none in
 * Done; otherwise the card's state. The exception is an idea whose card is on main: it waits for you to Start it, so it
 * needs you and counts on the board's summary (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md).
 * A Dropped card in Done carries a grey "Dropped" pill, never a lamp, since it asks nothing of you; a stopped card
 * reads "Stopped" (docs/specs/2026-12-16-way-out-for-stopped-cards.md).
 */
export function cardBadge(card: CardSummary): CardBadge | null {
  if (card.lane === "ideas" && waitsOver(card.waitsFor)) {
    return { tone: "needs-you", label: "Needs you" };
  }
  if (card.lane === "done" && card.dropped) return { tone: "dropped", label: "Dropped" };
  if (card.lane === "ideas" || card.lane === "done") return null;
  if (card.paused || card.state === "paused") return { tone: "paused", label: "Paused" };
  if (card.state === "working") return { tone: "working", label: "Working" };
  return card.state === "stopped" ? { tone: "stopped", label: "Stopped" } : { tone: "needs-you", label: "Needs you" };
}

/**
 * What the card's own stub on a tile's coupon track carries: the badge's state, and done for a landed card. An idea
 * whose card is on main needs you, as its badge says; any other idea carries nothing.
 */
export function stubStateOf(card: CardSummary): StubState | null {
  const badge = cardBadge(card);
  if (badge?.tone === "needs-you") return "needs-you";
  if (badge?.tone === "working") return "working";
  if (badge?.tone === "paused") return "paused";
  if (badge?.tone === "stopped") return "stopped";
  if (badge?.tone === "dropped") return "dropped";
  return card.lane === "done" ? "done" : null;
}

/** The state's icon, as the pill draws it: the mark Card state's Icon by title puts before a card's title. */
export const STATE_ICON: Partial<Record<BadgeTone, IconName>> = {
  "needs-you": "badges.needs-you",
  working: "badges.working",
  stopped: "badges.stopped",
  paused: "badges.paused",
  dropped: "badges.dropped",
};

/** "Queued · 2nd" for a card waiting its turn to land on main; null when it isn't queued. */
export function queueLabel(card: CardSummary): string | null {
  return card.queuePlace == null ? null : `Queued · ${ordinal(card.queuePlace)}`;
}

/** A card from Refine through Ship: neither an idea nor landed. */
export function inProgress(card: CardSummary): boolean {
  return card.lane !== "ideas" && card.lane !== "done";
}

/**
 * What the Board counts as landed: a card in Done whose commit is on main. A Dropped card is in Done too, and still
 * shows in the Done cell, but it landed nothing (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Readers that take
 * Done as on main).
 */
export function landedCount(cards: readonly CardSummary[]): number {
  return cards.filter((card) => card.lane === "done" && !card.dropped).length;
}

/** The Dropped cards among `cards`: in Done, not on main. */
export function droppedCount(cards: readonly CardSummary[]): number {
  return cards.filter((card) => card.lane === "done" && !!card.dropped).length;
}

const laneIndex = (card: CardSummary) => LANES.findIndex((lane) => lane.id === card.lane);

/**
 * The cards in lane order, as a new array: never by state, so a card moves only when it changes lane. The sort is
 * stable, so cards in one lane keep the order they came in (the board's: oldest first). The input is left as it is,
 * since callers pass React state.
 */
export function byLane(cards: CardSummary[]): CardSummary[] {
  return cards.slice().sort((a, b) => laneIndex(a) - laneIndex(b));
}

// A stopped card waits for you as a needs-you one does, so both count.
const needsYou = (card: CardSummary) => {
  const tone = cardBadge(card)?.tone;
  return tone === "needs-you" || tone === "stopped";
};

/**
 * The line under the Board title: "4 projects · 10 cards in progress · 7 waiting for you". With the Projects filter
 * on (fewer shown than there are), it counts the shown projects' cards only, and names the hidden projects' waiting
 * cards at the end when there are any: "2 of 5 projects shown · 4 cards in progress · 3 waiting for you · 1 waiting
 * in hidden projects".
 */
export function boardSummary(
  totalProjects: number,
  shownProjects: number,
  shownCards: CardSummary[],
  hiddenCards: CardSummary[],
): string {
  const going = shownCards.filter(inProgress).length;
  const waiting = shownCards.filter(needsYou).length;
  const projects =
    shownProjects !== totalProjects
      ? `${shownProjects} of ${totalProjects} projects shown`
      : totalProjects === 1
        ? "1 project"
        : `${totalProjects} projects`;
  const progress = going === 1 ? "1 card in progress" : `${going} cards in progress`;
  const you = waiting === 0 ? "nothing waiting for you" : `${waiting} waiting for you`;
  const paused = shownCards.filter((card) => cardBadge(card)?.tone === "paused").length;
  const line = `${projects} · ${progress} · ${you}${paused > 0 ? ` · ${paused} paused` : ""}`;
  const hiddenWaiting = shownProjects !== totalProjects ? hiddenCards.filter(needsYou).length : 0;
  return hiddenWaiting > 0 ? `${line} · ${hiddenWaiting} waiting in hidden projects` : line;
}
