// What an idea may wait for (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Choosing what an idea
// waits for, and docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Choosing the cards). One check, of
// one card at a time, that the add, the edit, Make it phases' Add and the picker's options all read, so the greyed
// option and the 409 can't disagree.
import { sortWaits, waitingChain, waitProject, type ChainCard, type WaitLink, type WaitProject } from "@hive/shared";
import type { CardRow } from "../db";

export const GONE = "That card is gone.";
export const ON_MAIN = "That card is on main already.";
export const LOOP = "That would make the ideas wait for each other.";

/** Why a Dropped card can't be waited for (docs/specs/2026-12-16-way-out-for-stopped-cards.md). */
export const droppedPick = (title: string): string => `“${title}” was dropped.`;

export interface PickContext {
  /** The idea that would wait; null for a new one, which nothing can wait for yet. */
  ideaId: string | null;
  /** Every card, as the database holds them now. */
  cards: readonly CardRow[];
  /** Cards being deleted, which are gone to every pick. */
  deleting: ReadonlySet<string>;
}

/** A planner's pick, which stays in the card's own project. */
export interface ParkContext extends PickContext {
  ideaId: string;
  projectId: string;
}

/**
 * Why the idea may not wait for `pickId`, a card of any project, first match winning, or null when it may: a gone card,
 * one on main already, or the idea itself or an idea in its chain, which would make the ideas wait for each other.
 */
export function waitPickRefusal(pickId: string, ctx: PickContext): string | null {
  const pick = ctx.cards.find((card) => card.id === pickId);
  if (!pick || ctx.deleting.has(pickId)) return GONE;
  if (pick.dropped) return droppedPick(pick.title);
  // A card that landed with a step still owed is on main too (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
  if (pick.lane === "done" || pick.landed !== null) return ON_MAIN;
  if (ctx.ideaId === null) return null;
  if (pickId === ctx.ideaId || waitingChain(ctx.ideaId, chainCards(ctx.cards)).some((entry) => entry.id === pickId)) return LOOP;
  return null;
}

/** Cards as `waitingChain` and `deletedWith` read them: a card that landed with a step still owed counts as on main. */
export function chainCards(cards: readonly CardRow[]): ChainCard[] {
  return cards.map((c) => ({
    id: c.id, projectId: c.projectId, title: c.title, lane: c.lane, waitsFor: c.waitsFor, onMain: c.landed !== null,
    dropped: !!c.dropped,
  }));
}

/** The card a planner named, when it's one of the card's own project: the planner only reads that project's cards. */
function ownProjectCard(pickId: string, ctx: ParkContext): CardRow | null {
  return ctx.cards.find((card) => card.id === pickId && card.projectId === ctx.projectId) ?? null;
}

/**
 * The card a plan's wait names, kept on the wait line only when the idea could wait for it now and it's of the card's
 * own project (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The wait line); null otherwise.
 */
export function planWaitCard(pickId: string, ctx: ParkContext): CardRow | null {
  return waitPickRefusal(pickId, ctx) === null ? ownProjectCard(pickId, ctx) : null;
}

/**
 * The card Park adds to the idea's Waits for, from a plan's wait that names it
 * (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, Park): the named card, or null when it's gone, being
 * deleted, of another project, or would make the ideas wait for each other. A card that landed meanwhile still counts,
 * so the idea reads ready at once. The wait line's link, Park's question, its note and what it sets all follow this.
 */
export function parkWaitTarget(pickId: string, ctx: ParkContext): CardRow | null {
  const refusal = waitPickRefusal(pickId, ctx);
  if (refusal !== null && refusal !== ON_MAIN) return null;
  return ownProjectCard(pickId, ctx);
}

/**
 * The cards a card waits for as the page sees them, from each named card as it is now, in `sortWaits`' order. `projects`,
 * in Home's order, is read only for a card that names any.
 */
export function waitLinks(
  card: Pick<CardRow, "waitsFor" | "projectId">, lookup: (id: string) => CardRow | undefined,
  projects: () => readonly WaitProject[],
): WaitLink[] {
  if (card.waitsFor.length === 0) return [];
  const order = projects();
  const links = card.waitsFor.map((id) => waitLink(id, lookup(id), order));
  return sortWaits(links, card.projectId, order.map((p) => p.id));
}

/** One card a card waits for, as the page sees it; `named` is undefined once that card is deleted. */
export function waitLink(id: string, named: CardRow | undefined, projects: readonly WaitProject[]): WaitLink {
  const project = named && projects.find((p) => p.id === named.projectId);
  return {
    id, title: named?.title ?? null, lane: named?.lane ?? null, project: project ? waitProject(project) : null,
    // A card that landed with a step still owed is on main, so an idea that waits for it reads ready.
    ...(named?.landed ? { landed: true } : {}),
  };
}
