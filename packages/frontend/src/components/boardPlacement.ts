import type { CardSummary } from "@hive/shared";
import { cardBadge, inProgress } from "./cardBadge";

// What the Board decides from its cards alone: which ideas By lane shows, whether a project's row is quiet, and which
// column each By project panel goes to. Pure, so each is tested without a page.

/** The ideas By lane's Ideas cell shows before "+N": the oldest two, and every idea that needs you besides. */
export const IDEAS_SHOWN = 2;

/** An idea that needs you: the one whose card it waited for is on main, so it is lit and waits for Start. */
export const ideaNeedsYou = (card: CardSummary): boolean => cardBadge(card)?.tone === "needs-you";

/**
 * Splits a project's ideas (in the board's order, oldest first) into the ones the cell shows and how many it keeps
 * behind "+N". Every idea that needs you shows, even past IDEAS_SHOWN; the rest of the room goes to the oldest. The
 * shown ones keep their order.
 */
export function splitIdeas(ideas: CardSummary[]): { shown: CardSummary[]; hidden: number } {
  const keep = new Set<CardSummary>(ideas.filter(ideaNeedsYou));
  for (const idea of ideas) {
    if (keep.size >= IDEAS_SHOWN) break;
    keep.add(idea);
  }
  const shown = ideas.filter((idea) => keep.has(idea));
  return { shown, hidden: ideas.length - shown.length };
}

/**
 * A project is quiet when no card is in progress (Refine through Ship) and no idea needs you. Its By lane row is one
 * line until you open it.
 */
export function isQuiet(cards: CardSummary[]): boolean {
  return !cards.some(inProgress) && !cards.some((card) => card.lane === "ideas" && ideaNeedsYou(card));
}

/** What a By project panel holds, as counts: the cards in progress, the ideas and the landed cards. */
export interface PanelContents {
  going: number;
  ideas: number;
  landed: number;
}

// Rough heights in one unit, a line of text. A panel lays its tiles two across, so a row of tiles is as tall as one
// tile. They only need to order the panels, never to match the pixels.
const HEADING = 3;
const GOING_ROW = 5;
const IDEAS_HEAD = 1;
const ADD_IDEA = 2;
const IDEA_ROW = 4;
const LANDED = 2;

/** How tall a By project panel is, roughly, from what it holds. Landed cards fold, so they count as one button. */
export function estimatePanelHeight({ going, ideas, landed }: PanelContents): number {
  return (
    HEADING +
    Math.ceil(going / 2) * GOING_ROW +
    IDEAS_HEAD +
    ADD_IDEA +
    Math.ceil(ideas / 2) * IDEA_ROW +
    (landed > 0 ? LANDED : 0)
  );
}

/**
 * Which panels go in which column: each panel, in project order, goes to the column that is shortest so far, the
 * leftmost on a tie. So the first row is still the first projects. Returns the panels' indexes per column, in order.
 */
export function placePanels(heights: number[], columns: number): number[][] {
  const count = Math.max(1, Math.floor(columns));
  const placed: number[][] = Array.from({ length: count }, () => []);
  const filled = new Array<number>(count).fill(0);
  heights.forEach((height, index) => {
    let shortest = 0;
    for (let c = 1; c < count; c++) if (filled[c]! < filled[shortest]!) shortest = c;
    placed[shortest]!.push(index);
    filled[shortest]! += height;
  });
  return placed;
}
