import { LANES, type BinEntry } from "@hive/shared";

const joinNames = (names: readonly string[]): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The lane a card was in, as the Bin and the line after a Restore name it. */
export const laneWords = (lane: BinEntry["card"]["lane"]): string => LANES.find((l) => l.id === lane)?.name ?? lane;

/** Under a Delete question: the way back. `others`: how many ideas go with it. */
export function backFromBin(others: number): string {
  return `For an hour you can take ${others > 0 ? "them" : "it"} back from the bin.`;
}

/** What the Undo line says is in the bin: "“Font”" or "“Font” and 2 ideas". */
export function binnedWords({ card, ideas }: BinEntry): string {
  return ideas.length === 0 ? `“${card.title}” is` : `“${card.title}” and ${counted(ideas.length, "idea")} are`;
}

/** Whole minutes left, one at least while the card is still listed. */
export function minutesLeft(goesAt: string, nowMs: number): number {
  return Math.max(1, Math.ceil((Date.parse(goesAt) - nowMs) / 60_000));
}

/** How the card comes back when Delete stopped work on it, or it was paused already; null when it comes back as it was. */
export function restoredPaused({ stopped, paused }: Pick<BinEntry, "stopped" | "paused">): string | null {
  if (!paused) return null;
  const back = "Restored, it's paused until you resume it.";
  return stopped ? `Delete stopped the ${stopped}. ${back}` : back;
}

/** Delete for good's question: what goes with the card. */
export function forGoodQuestion({ card, branches, ideas }: BinEntry): string {
  const parts = [`Delete “${card.title}” for good?`];
  const worktree = card.lane !== "ideas" && card.lane !== "done";
  const names = branches.length === 0 ? null : `the ${branches.length === 1 ? "branch" : "branches"} ${joinNames(branches)}`;
  const removed = [worktree ? "its worktree" : null, names].filter((part) => part !== null).join(" and ");
  if (removed) {
    const many = (worktree && names !== null) || branches.length > 1;
    parts.push(`${removed[0]!.toUpperCase()}${removed.slice(1)} ${many ? "are" : "is"} removed, and its history is deleted.`);
  } else if (card.lane !== "ideas") parts.push("Its history is deleted.");
  if (ideas.length > 0) parts.push(ideas.length === 1 ? "The idea that waits for it goes too." : `The ${ideas.length} ideas that wait for it go too.`);
  if (card.onMain) parts.push("Its commit on main stays.");
  else if (removed) parts.push("Work that isn't on main is lost.");
  return parts.join(" ");
}

/** Empty the bin's question: how many cards and ideas go. */
export function emptyQuestion(entries: readonly BinEntry[]): string {
  const ideas = entries.reduce((n, e) => n + e.ideas.length + (e.card.lane === "ideas" ? 1 : 0), 0);
  const cards = entries.filter((e) => e.card.lane !== "ideas").length;
  const what = [cards > 0 ? counted(cards, "card") : null, ideas > 0 ? counted(ideas, "idea") : null].filter(Boolean).join(" and ");
  const goes = cards + ideas === 1 ? "goes" : "go";
  return `Empty the bin? ${what} ${goes} for good, with every worktree, branch and history. Work that isn't on main is lost.`;
}
