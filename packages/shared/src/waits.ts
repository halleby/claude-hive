// Ideas that wait for other cards (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, and
// docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, The list). What both sides read: the links as a
// summary carries them, which of them still wait, Start's reason, the chain of ideas that wait for a card, directly or
// through other ideas, and what Delete takes with a card.
import type { CardDropInfo, Lane, ProjectSummary } from "./index";

/** The project a card belongs to, as a wait shows it: its mark and its name. */
export type WaitProject = Pick<ProjectSummary, "id" | "name" | "color" | "icon">;

/** A project, or a row of one, down to what a wait shows of it. */
export function waitProject({ id, name, color, icon }: WaitProject): WaitProject {
  return { id, name, color, icon };
}

/**
 * One card an idea waits for, built from the named card as it is now. Title, lane and project are null once that card
 * is deleted. Deleting a card that isn't on main takes it out of every list, so a gone card always means one that
 * landed.
 */
export interface WaitLink {
  id: string;
  title: string | null;
  lane: Lane | null;
  /** The card's project, of whichever project it is; null when the card is gone. */
  project: WaitProject | null;
  /**
   * The card's commit is on main while a step outside the repo is still owed, so it waits in Ship and counts as on main
   * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md). Missing reads as false.
   */
  landed?: boolean;
}

/**
 * The idea still waits: the card it names exists, isn't in Done, and hasn't landed. A null link never waits.
 */
export function stillWaits(link: WaitLink | null | undefined): boolean {
  return !!link && link.title !== null && link.lane !== null && link.lane !== "done" && !link.landed;
}

/** The links that still wait, in their order: the cards that aren't on main yet. Missing reads as no links. */
export function waitsLeft(links: readonly WaitLink[] | null | undefined): WaitLink[] {
  return (links ?? []).filter(stillWaits);
}

/** Everything an idea waited for is on main: it has links, and none of them still waits. */
export function waitsOver(links: readonly WaitLink[] | null | undefined): boolean {
  return !!links && links.length > 0 && waitsLeft(links).length === 0;
}

/**
 * The order a list of waits shows in, everywhere: cards that aren't on main first, then the ones that are, then deleted
 * ones; within each, the idea's own project first, then `projectOrder` (Home's order). Equal ones keep their order.
 */
export function sortWaits<T extends WaitLink>(links: readonly T[], ownProjectId: string, projectOrder: readonly string[]): T[] {
  const rank = (link: T): number => (link.title === null || link.lane === null ? 2 : stillWaits(link) ? 0 : 1);
  const place = (link: T): number => {
    if (!link.project) return projectOrder.length + 1;
    if (link.project.id === ownProjectId) return -1;
    const at = projectOrder.indexOf(link.project.id);
    return at < 0 ? projectOrder.length : at;
  };
  return [...links].sort((a, b) => rank(a) - rank(b) || place(a) - place(b));
}

/**
 * Start's reason while an idea waits, naming every card that still holds it, in the links' order: the greyed button and
 * the server's 409 both say it.
 */
export function startWaitReason(titles: readonly string[]): string {
  const quoted = titles.map((title) => `“${title}”`);
  const names = quoted.length < 2 ? quoted.join("") : `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}`;
  return `Start waits until ${names} ${quoted.length === 1 ? "is" : "are"} on main.`;
}

/**
 * What an idea that waited for several cards says once they're all on main, with no full stop: “Both cards it waited
 * for are on main”. Home and the page share it; one card is named instead.
 */
export function waitedOnMain(count: number): string {
  return `${count === 2 ? "Both" : `All ${count}`} cards it waited for are on main`;
}

/** One idea in a card's chain: the idea it waits through, or null when it waits for the card itself. */
export interface ChainEntry {
  id: string;
  title: string;
  through: { id: string; title: string } | null;
  /** The idea's project. Missing or null reads as none: the page then shows none. */
  project?: WaitProject | null;
}

/**
 * What `waitingChain` and `deletedWith` read of a card: backend rows (`waitsFor` a list of ids) and page summaries (a
 * list of WaitLinks) both fit.
 */
export interface ChainCard {
  id: string;
  projectId: string;
  title: string;
  lane: Lane;
  waitsFor: readonly (string | { id: string })[];
  /**
   * The card's commit is on main (`CardSummary.onMain`): a card that landed with a step still owed counts as a card in
   * Done does. Missing reads as false.
   */
  onMain?: boolean;
  /**
   * The card was dropped: it is in Done, and its commit isn't on main
   * (docs/specs/2026-12-16-way-out-for-stopped-cards.md). A summary's `CardDropInfo` and a row's flag both fit; missing or
   * null reads as false.
   */
  dropped?: boolean | CardDropInfo | null;
}

const waitsOn = (card: ChainCard, id: string): boolean =>
  card.waitsFor.some((link) => (typeof link === "string" ? link : link.id) === id);

// A Dropped card is in Done without being on main (docs/specs/2026-12-16-way-out-for-stopped-cards.md).
const isOnMain = (card: ChainCard | undefined): boolean => !card?.dropped && (card?.lane === "done" || !!card?.onMain);

/** A `ChainEntry` maker: `project` is filled from `projects`, when the caller gives them. */
function chainEntry(projects: readonly WaitProject[] | undefined) {
  const byId = new Map(projects?.map((p) => [p.id, waitProject(p)]));
  return (card: ChainCard, through: ChainEntry["through"]): ChainEntry => ({
    id: card.id, title: card.title, through, ...(projects ? { project: byId.get(card.projectId) ?? null } : {}),
  });
}

/**
 * Every idea that waits for `cardId`, directly or through other ideas, in any project, breadth-first and in input order
 * within a level. Only ideas can be in a chain: Start is refused while an idea still waits, and Done is final. A card in
 * Done, or one that landed while a step is still owed, has no chain, since its ideas no longer wait. With `projects`,
 * each entry carries its own.
 */
export function waitingChain(cardId: string, cards: readonly ChainCard[], projects?: readonly WaitProject[]): ChainEntry[] {
  const byId = new Map(cards.map((c) => [c.id, c]));
  if (isOnMain(byId.get(cardId))) return [];
  const entry = chainEntry(projects);
  const chain: ChainEntry[] = [];
  const seen = new Set<string>([cardId]);
  let level: string[] = [cardId];
  while (level.length > 0) {
    const next: string[] = [];
    for (const parent of level) {
      for (const card of cards) {
        if (card.lane !== "ideas" || seen.has(card.id) || !waitsOn(card, parent)) continue;
        seen.add(card.id);
        chain.push(entry(card, parent === cardId ? null : { id: parent, title: byId.get(parent)?.title ?? "" }));
        next.push(card.id);
      }
    }
    level = next;
  }
  return chain;
}

/** What Delete does to the ideas that wait for a card: `goes` are deleted with it, `stays` only lose the wait. */
export interface DeletedWith {
  goes: ChainEntry[];
  stays: ChainEntry[];
}

/**
 * What deleting `cardId` does to the ideas that wait for it (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md,
 * The list). `goes`: each idea of the card's own project that waits for it, or for an idea already in `goes`; the walk
 * never passes through another project's idea, since that one stays. `stays`: each idea of another project that waits for
 * the card, or for an idea in `goes`. An idea that waits only through one in `stays` is in neither, and keeps its whole
 * list. Both are empty for a card on main, whose ideas no longer wait.
 */
export function deletedWith(cardId: string, cards: readonly ChainCard[], projects?: readonly WaitProject[]): DeletedWith {
  const card = cards.find((c) => c.id === cardId);
  if (!card || isOnMain(card)) return { goes: [], stays: [] };
  const entry = chainEntry(projects);
  const goes: ChainEntry[] = [];
  const stays: ChainEntry[] = [];
  const seen = new Set<string>([cardId]);
  // `parents` grows as ideas go: each idea that goes takes its own waiting ideas in turn.
  const parents: { id: string; title: string }[] = [{ id: card.id, title: card.title }];
  for (const parent of parents) {
    for (const idea of cards) {
      if (idea.lane !== "ideas" || seen.has(idea.id) || !waitsOn(idea, parent.id)) continue;
      seen.add(idea.id);
      const through = parent.id === cardId ? null : parent;
      if (idea.projectId === card.projectId) {
        goes.push(entry(idea, through));
        parents.push({ id: idea.id, title: idea.title });
      } else {
        stays.push(entry(idea, through));
      }
    }
  }
  return { goes, stays };
}

/** One card an idea may wait for, as GET /api/projects/:id/wait-options lists it. `loop`: picking it is refused. */
export interface WaitOption {
  id: string;
  title: string;
  lane: Lane;
  loop: boolean;
  /** The card's project: the idea's own or another one. */
  project: WaitProject;
  /** The card's commit is on main while a step is still owed, as `WaitLink.landed`. Missing reads as false. */
  landed?: boolean;
}

/**
 * GET /api/projects/:id/wait-options?for=<cardId>: the cards of every project an idea may wait for, the project's own
 * first, then the rest in Home's order; in board lane order within a project.
 */
export interface WaitOptions {
  options: WaitOption[];
}

/**
 * The words of a plan that has to wait (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The wait line),
 * so the backend's message, Home and the page's line say the same. `title` is the card that brings the missing code, or
 * null when no one card does; `landed` says that card is on main now. Every planner turn first brings in the latest
 * main, so Retry is the way on once the code has landed, and Park, which starts the card again from its idea, is for a
 * long wait (docs/changelog/2026-12-23-planner-brings-in-the-latest-main.md).
 */
export interface PlanWaitWords {
  lead: string;
  /** The planner's words, trimmed, ending in a full stop. */
  missing: string;
  /** "It comes with “<title>”.", or null without a card. */
  comesWith: string | null;
  advice: string;
}

export function planWaitWords(
  { missing, title, landed = false }: { missing: string; title: string | null; landed?: boolean },
): PlanWaitWords {
  const said = missing.trim();
  return {
    lead: "The plan has to wait for code that isn't in this card's worktree.",
    // A sentence of its own, so the parts read in a row on the page as in the message.
    missing: `Missing: ${/[.!?…]$/.test(said) ? said : `${said}.`}`,
    comesWith: title === null ? null : `It comes with “${title}”.`,
    advice:
      title === null
        ? `Retry once that code is on main: ${EVERY_PLANNER_TURN} Or Park the card, and Start it again from its idea then.`
        : landed
          ? `“${title}” is on main now, so Retry: ${EVERY_PLANNER_TURN}`
          : `Retry once “${title}” has landed: ${EVERY_PLANNER_TURN} Or Park the card: in Ideas it waits for that card, ` +
            "turns ready on Home once it's on main, and starts again from its idea.",
  };
}

const EVERY_PLANNER_TURN = "every planner turn first brings in the latest main.";

/**
 * A wait line's words as they read now: built again from the card it names as that card is now, so a card that landed
 * since the line was written reads as on main; the stored message when it names none.
 */
export function planWaitNow(message: string, wait: { missing: string; card: WaitLink | null }): string {
  if (!wait.card || wait.card.title === null) return message;
  return planWaitMessage(planWaitWords({ missing: wait.missing, title: wait.card.title, landed: !stillWaits(wait.card) }));
}

/** The wait as one message, for readers that show only text: the four parts joined. */
export function planWaitMessage(words: PlanWaitWords): string {
  return [words.lead, words.missing, words.comesWith, words.advice].filter((part): part is string => !!part).join(" ");
}
