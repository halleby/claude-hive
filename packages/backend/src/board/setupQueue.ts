// The hive's one setup queue: which waiting setup starts next (docs/specs/2026-12-18-worktree-setups-take-turns.md).
// Plain code from each card's lane and ticket; the places are worked out here and never stored.
import type { Lane } from "@hive/shared";

/** The lanes whose work waits for the card's setup: their setups start before the others. */
const FIRST: readonly Lane[] = ["build", "check", "tryit"];

type Queued = { id: string; lane: Lane; setupTicket: number | null };

/**
 * The cards whose setup waits, in the order they start: cards in Build, Check or Try it first, then the rest (Plan and
 * Ship included), each group by ticket, lowest first. A card with no ticket isn't waiting, and is left out. A paused
 * card keeps its place: a setup isn't a card turn.
 */
export function setupOrder<T extends Queued>(cards: readonly T[]): T[] {
  const group = (c: T) => (FIRST.includes(c.lane) ? 0 : 1);
  return cards
    .filter((c) => c.setupTicket !== null)
    .sort((a, b) => group(a) - group(b) || a.setupTicket! - b.setupTicket!);
}

/** Each waiting card's place in the queue, by card id: 1 for the setup that starts next. */
export function setupPlaces(cards: readonly Queued[]): Map<string, number> {
  return new Map(setupOrder(cards).map((c, i) => [c.id, i + 1]));
}
