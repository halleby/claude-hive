import type { ChatItem } from "@hive/shared";

/** A plan's wait line: the planner found code that lands with another card. A null `card` is a wait with no card to name. */
export const planWaitLine = (
  card: { id: string; title: string | null; lane: "build" | "done" | null } | null = { id: "w1", title: "Phase 1", lane: "build" },
): ChatItem => ({
  kind: "error",
  id: "e1",
  at: "t",
  message: "The plan has to wait for code that isn't in this card's worktree. Missing the printer table.",
  actions: ["park", "retry", "back-to-spec"],
  wait: { missing: "Missing the printer table", card: card && { project: null, ...card } },
});
