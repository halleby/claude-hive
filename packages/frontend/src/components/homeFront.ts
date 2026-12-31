/**
 * What a Home entry's front says and offers (docs/changelog/2026-12-25-home-that-leads.md): the group it stands in, the
 * one button a closed entry shows, and the line that says what a press did. Plain code from what the server sent.
 */
import {
  RECOMMENDED_SUFFIX, isTalking, notSettled, routeSkip, versionCount,
  type ForYouItem, type ForYouKind, type Lane, type LaneActionId, type LaneActionState, type PendingItem,
} from "@hive/shared";
import type { HomeEntryOf } from "./forYou";

export type EntryGroup = "quick" | "read" | "land";

/** Home's groups in the order you meet them: what takes a moment first, what you must try or land last. */
export const ENTRY_GROUPS: readonly { group: EntryGroup; name: string }[] = [
  { group: "quick", name: "Quick answers" },
  { group: "read", name: "Read and decide" },
  { group: "land", name: "Try and land" },
];

const QUICK: ReadonlySet<ForYouKind> = new Set<ForYouKind>(["question", "permission", "stuck", "waiting", "plan-waits"]);

/** An answer or a retry is quick, whatever the lane; Try it and Ship are for trying and landing; the rest is reading. */
export function groupOf(entry: HomeEntryOf): EntryGroup {
  if (entry.kind === "chat" || QUICK.has(entry.item.kind)) return "quick";
  return entry.item.card.lane === "tryit" || entry.item.card.lane === "ship" ? "land" : "read";
}

/** The entries by group, each group keeping the order it came in: the longest wait first. */
export function inGroups(entries: readonly HomeEntryOf[]): { group: EntryGroup; name: string; entries: HomeEntryOf[] }[] {
  return ENTRY_GROUPS.map(({ group, name }) => ({ group, name, entries: entries.filter((entry) => groupOf(entry) === group) }));
}

/** The kinds with no lane action of their own to lead with: the answer, or the card page, comes first. */
const NO_MAIN_ACTION: ReadonlySet<ForYouKind> = new Set<ForYouKind>(["question", "permission", "waiting"]);

const isWayOut = (action: LaneActionState) => action.label.endsWith(RECOMMENDED_SUFFIX);

/**
 * The action an entry leads with: the first enabled primary one, or else Try it's Accept, as when a step is owed but
 * can't run now, or Spec's Review & sign off while Sign off waits for a review. A stopped card leads with the way out
 * its verdict recommends, or Retry. Null for a question, a permission, or a card with nothing running.
 */
export function mainAction(item: ForYouItem): LaneActionState | null {
  if (NO_MAIN_ACTION.has(item.kind)) return null;
  const on = item.actions.filter((action) => action.enabled);
  if (item.kind === "stuck") return on.find(isWayOut) ?? on.find((action) => action.id === "retry") ?? null;
  const next = item.card.lane === "tryit" ? "accept" : item.card.lane === "spec" ? "review-signoff" : null;
  return on.find((action) => action.primary) ?? on.find((action) => action.id === next) ?? null;
}

/** A label longer than this doesn't fit beside Details: the front says Answer instead, and you pick in the open card. */
const FRONT_LABEL_MAX = 40;

/**
 * The option a session recommends, when the front can offer it: one question, one answer, and a label that fits. The
 * press only picks it, and a second press sends it, so it's never picked for you.
 */
export function recommendedPick(pending: PendingItem | null): string | null {
  if (pending?.kind !== "question" || isTalking(pending) || pending.offersSignoff || pending.questions.length !== 1) return null;
  const q = pending.questions[0]!;
  if (q.multiSelect) return null;
  const kept = pending.explained?.[0]?.recommended;
  const option = q.options.find((o) => (kept !== undefined ? o.label === kept : o.label.endsWith(RECOMMENDED_SUFFIX)));
  return option && bareLabel(option.label).length <= FRONT_LABEL_MAX ? option.label : null;
}

/** An option's label without "(Recommended)", which stands beside the button. */
export const bareLabel = (label: string): string =>
  label.endsWith(RECOMMENDED_SUFFIX) ? label.slice(0, -RECOMMENDED_SUFFIX.length) : label;

export type Front =
  /** Opens the entry, where the answer, the difference or the reason is. */
  | { act: "open"; label: string }
  /** Picks the recommended option; the button then sends it. */
  | { act: "pick"; label: string; option: string }
  /** Presses the lane action, which asks first where it always does. */
  | { act: "action"; action: LaneActionState }
  /** The card's running app, in a tab of its own. */
  | { act: "app"; url: string };

/** What a closed entry's one button does. `away` is a phone, which can't open the card's app. */
export function frontOf(item: ForYouItem, away: boolean): Front | null {
  if (item.kind === "question") {
    if (isTalking(item.pending)) return { act: "open", label: "Reply" };
    const option = recommendedPick(item.pending);
    return option === null ? { act: "open", label: "Answer" } : { act: "pick", label: bareLabel(option), option };
  }
  if (item.kind === "permission") return { act: "open", label: "Answer" };
  if (item.kind === "waiting") return { act: "open", label: "See why" };
  const main = mainAction(item);
  // A severe verdict's way out is a choice between several: read what was found first.
  if (item.kind === "stuck") return main && !isWayOut(main) ? { act: "action", action: main } : { act: "open", label: "See why" };
  const open = item.says && main?.id === "signoff" ? notSettled(item.says.differences) : 0;
  if (typeof open === "number" && open > 0) return { act: "open", label: open === 1 ? "See the difference" : `See ${open} differences` };
  const versions = item.card.lane === "mockup" ? versionCount(item.mockup) : undefined;
  if (versions) return { act: "open", label: `Compare ${versions} versions` };
  if (item.kind === "try-it") {
    return !away && item.app && "url" in item.app ? { act: "app", url: item.app.url } : { act: "open", label: "See what to try" };
  }
  return main ? { act: "action", action: main } : null;
}

const SESSION: Partial<Record<Lane, string>> = {
  refine: "The product owner", mockup: "The designer", spec: "The spec writer", plan: "The planner", build: "The developer",
};

/** Who carries on once you've answered, in the words of the card's lane. */
export const carriesOn = (lane: Lane): string => `${SESSION[lane] ?? "The card"} carries on.`;

/** What a press did, for the line that takes the card's place. */
export function receiptOf(id: LaneActionId, item: ForYouItem): string {
  const { lane } = item.card;
  const signedOff = item.card.pauseBeforePlanner
    ? "Signed off. It waits, paused, until you press Resume."
    : `Signed off. ${routeSkip(item.card.route).includes("plan") ? "The developer" : "The planner"} starts.`;
  const words: Partial<Record<LaneActionId, string>> = {
    start: "Started. The product owner writes the brief.",
    good: lane === "refine" ? "Good. The designer starts on the mockup." : "Good. The spec writer starts.",
    "skip-mockup": "Good. The spec writer starts.",
    keep: "Good, and the mockup is kept. The spec writer starts.",
    "dont-keep": "Good. The spec writer starts.",
    review: "The blind review runs.",
    "review-signoff": "The review runs. The card signs off by itself if nothing is left to settle.",
    signoff: signedOff,
    retry: carriesOn(lane),
    "back-to-spec": "Back in Spec.",
    "back-to-build": "Back in Build.",
    "back-to-refine": "Back in Refine.",
    "back-to-mockup": "Back in Mockup.",
    "back-to-tryit": "Back in Try it.",
    "move-on": "Moved on.",
    accept: "Accepted. It waits in Ship.",
    "accept-land": "Accepted. It lands on main once the tests pass.",
    land: "Landing on main. The tests run first.",
    "run-step": "The step runs.",
    "mark-done": "Marked done.",
    park: "Parked. It's an idea again.",
    pause: "Paused, until you press Resume on the card.",
  };
  return words[id] ?? "Done.";
}
