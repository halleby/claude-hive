// A card's size and recommended route, and where its time went
// (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md). The product owner sizes the card with `size_card`
// in Refine, the planner may change the size in its report, and History splits each lane's time into Claude working and
// waiting for you. GET /api/sizes gives what landed cards of each size took.
import type { Lane } from "./index";
import { minutesText, tokenCount } from "./words";

/** The five sizes, smallest first. */
export const CARD_SIZES = ["minor", "small", "medium", "large", "complex"] as const;

export type CardSize = (typeof CARD_SIZES)[number];

/** Each size's display name, as the chip shows it. */
export const CARD_SIZE_NAME: Record<CardSize, string> = {
  minor: "Minor",
  small: "Small",
  medium: "Medium",
  large: "Large",
  complex: "Complex",
};

/**
 * The one text that defines each size by how wide the change is. It goes into the product owner's first message and
 * every planner message, so both size by the same words. Worded to hold in any repo.
 */
export const SIZE_GUIDE = [
  "- **Minor:** wording, style or a one-line change in one place. No new stored data, nothing to design.",
  "- **Small:** one part of the app, a few files on one path. No new stored data.",
  "- **Medium:** two or three parts of the app change together, such as the server and the page, or new stored data, a new endpoint or a new command.",
  "- **Large:** several parts change, with new stored data and behaviour other parts build on. Likely several agents.",
  "- **Complex:** changes behaviour much of the app builds on, or the approach itself is uncertain and needs trying out.",
].join("\n");

/** Who gave the card its size. */
export type SizeBy = "product-owner" | "planner";

/** "the product owner", "the planner". */
export const SIZE_BY_NAME: Record<SizeBy, string> = { "product-owner": "the product owner", planner: "the planner" };

/** The card's size now: what it is, who gave it, why, and when (ISO time). */
export interface CardSizeInfo {
  size: CardSize;
  by: SizeBy;
  reason: string;
  at: string;
}

/**
 * The lanes a route can leave out besides Mockup (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md,
 * Lanes a route leaves out), in board order. Spec, the blind review, Build and Ship stay on every card.
 */
export const SKIP_LANES = ["plan", "check", "tryit"] as const;

export type SkipLane = (typeof SKIP_LANES)[number];

/** Each lane's name, as the lane strip and the route's line name it. */
export const SKIP_LANE_NAME: Record<SkipLane, string> = { plan: "Plan", check: "Check", tryit: "Try it" };

/** A lane the product owner recommends leaving out, with its reason in one line. */
export interface RouteSkip {
  lane: SkipLane;
  reason: string;
}

/**
 * The card's route out of Refine. `route` and `reason` are the product owner's Mockup choice, which Good offers first.
 * `recommended` is what it recommends leaving out besides, `skip` the lanes the card leaves out (it starts as the
 * recommendation, and your switches change it), and `flipped` the lanes you set yourself, which a later recommendation
 * never changes. A route stored before Amendment 1 has none of the three, and leaves nothing out.
 */
export interface CardRoute {
  route: "mockup" | "spec";
  reason: string;
  recommended?: RouteSkip[];
  skip?: SkipLane[];
  flipped?: SkipLane[];
}

/** The lanes the card's route leaves out; none for a card with no route, or one stored before Amendment 1. */
export function routeSkip(route: CardRoute | null | undefined): SkipLane[] {
  return route?.skip ?? [];
}

/** "Leaves out Plan and Try it.", in board order; null when the route leaves nothing out. */
export function leavesOutLine(skip: readonly SkipLane[]): string | null {
  const names = SKIP_LANES.filter((lane) => skip.includes(lane)).map((lane) => SKIP_LANE_NAME[lane]);
  if (names.length === 0) return null;
  const list = names.length < 2 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `Leaves out ${list}.`;
}

/** PATCH /api/cards/:id/route: the lanes the card leaves out, as the switches or Put back now set them. */
export interface SetRouteBody {
  skip: SkipLane[];
}

/** One `size` event as History reads it back: every size the card had, oldest first. */
export interface SizeChange {
  size: CardSize;
  by: SizeBy;
  reason: string;
  at: string;
}

/**
 * One lane's time, in ms, with its visits added together. `worked` is Claude working, `waited` the card waiting for
 * you; both are null when any of the lane's visits came in before the hive recorded waits.
 */
export interface LaneTime {
  lane: Lane;
  stayed: number;
  worked: number | null;
  waited: number | null;
}

/** A card's time from Refine to Done, overall and per lane in board order, Ideas and Done left out. */
export interface CardTime {
  stayed: number;
  worked: number | null;
  waited: number | null;
  lanes: LaneTime[];
}

/**
 * What landed cards of one size took. The times are one card's own, the counted card with the median stay, so they add
 * up; the tokens are their own median. `cards` is how many landed cards were counted.
 */
export interface SizeStat {
  size: CardSize;
  cards: number;
  stayed: number;
  worked: number;
  waited: number;
  tokens: number;
}

/** GET /api/sizes: one entry per size with at least one counted card, smallest size first. */
export interface SizeStats {
  sizes: SizeStat[];
}

/** "1 card", "4 cards". */
const cardsWord = (n: number) => `${n} ${n === 1 ? "card" : "cards"}`;

/** "about 2 h 40 min and 12.4M tokens, from 4 cards": a size's past figures in one phrase. */
export function pastFiguresText(stat: SizeStat): string {
  return `about ${minutesText(stat.stayed)} and ${tokenCount(stat.tokens)} tokens, from ${cardsWord(stat.cards)}`;
}

/**
 * What past cards of each size took, one line per size with landed cards, for the product owner's and the planner's
 * messages. One line when none has landed yet.
 */
export function pastSizesLines(stats: SizeStats): string {
  if (stats.sizes.length === 0) return "No sized card has landed yet, so there's nothing to compare with.";
  return stats.sizes
    .map((s) =>
      `- ${CARD_SIZE_NAME[s.size]}: about ${minutesText(s.stayed)} from Refine to Done, Claude working about ` +
      `${minutesText(s.worked)} of it and waiting for you about ${minutesText(s.waited)}; ${tokenCount(s.tokens)} tokens ` +
      `(from ${cardsWord(s.cards)}).`)
    .join("\n");
}
