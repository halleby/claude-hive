import type { CardDetail, ChatItem } from "@hive/shared";

/** A card in Refine with nothing on it yet; `over` says what the test is about. */
export function cardDetail(over: Partial<CardDetail> = {}): CardDetail {
  return {
    id: "c1",
    projectId: "p1",
    projectName: "m",
    projectColor: "blue",
    projectIcon: "anchor",
    title: "T",
    ideaTitle: "i",
    ideaText: "i",
    lane: "refine",
    state: "needs-you",
    moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
    branch: null,
    worktreePath: null,
    brief: null,
    mockup: null,
    spec: null,
    specPath: null,
    plan: null,
    build: null,
    check: null,
    setup: null,
    setupPlace: null,
    port: null,
    feedback: null,
    shipAfterCheck: false,
    checklist: null,
    apps: [],
    appStopped: false,
    once: null,
    ticks: {},
    issues: [],
    decisions: [],
    chat: [],
    pastChats: {},
    history: { plans: [], builds: [], checks: [], tryit: [] },
    pending: null,
    turnRunning: false,
    landed: null,
    landing: false,
    sendBack: null,
    amendment: null,
    fromChat: null,
    sessionCount: 0,
    waitedBy: [],
    ...over,
  };
}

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
