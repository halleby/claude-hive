// Drop: a card control in the card's ⋯, and a way out on a severe line, that moves a card to Done as Dropped
// (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Drop). Its worktree goes; its branches stay DROP_KEEP_DAYS days,
// then the branch sweep deletes them. The server's own guard, laneAfter(lane, "drop") in backend board/moves.ts, has
// the last word; a backend unit test checks the two agree for every lane.
import type { Lane } from "./index";

/** The lanes a card can be dropped from: Refine through Ship. */
export const DROP_LANES: readonly Lane[] = ["refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship"];

/** Whether Drop is offered for a card in this lane. A card whose commit is on main is refused besides. */
export function canDrop(lane: Lane): boolean {
  return DROP_LANES.includes(lane);
}

/** How many days a Dropped card's branches are kept before the sweep deletes them. */
export const DROP_KEEP_DAYS = 30;

const quoted = (ideas: readonly { title: string }[]): string => ideas.map((idea) => `“${idea.title}”`).join(", ");

/**
 * Drop's question: the card, the branch its work is kept on ("its branch" when it has none), the ideas of its own project
 * that go with it, and the ideas of other projects that stay and only lose the wait.
 */
export function dropQuestion(
  title: string,
  branch: string | null,
  goes: readonly { title: string }[] = [],
  stays: readonly { title: string }[] = [],
): string {
  const kept = branch ? `its branch ${branch}` : "its branch";
  const parts = [
    `Drop “${title}”? It moves to Done as Dropped. Its worktree is removed, and ${kept} is kept ${DROP_KEEP_DAYS} days, then deleted.`,
  ];
  if (goes.length > 0) {
    parts.push(
      `These ideas wait for it and are deleted with it: ${quoted(goes)}. Their kept branches stay ${DROP_KEEP_DAYS} days too, then go.`,
    );
  }
  if (stays.length > 0) parts.push(`These ideas of other projects stay, and stop waiting for it: ${quoted(stays)}.`);
  return parts.join(" ");
}
