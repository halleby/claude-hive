import { RESTART_STEPS, type RestartInfo } from "@hive/shared";

const SHA = "e5b07d4aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

/** A RestartInfo for tests: idle, on, three new commits. */
export function restartInfo(over: Partial<RestartInfo> = {}): RestartInfo {
  return {
    on: true,
    offReason: null,
    running: { commit: "2c6a542bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", version: "v0.1.0-131-g2c6a542" },
    origin: {
      commit: SHA,
      newCommits: [
        { sha: "e5b07d4aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", subject: "Add the thing", at: new Date(Date.now() - 3 * 3_600_000).toISOString() },
        { sha: "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", subject: "Fix the other thing", at: new Date(Date.now() - 5 * 3_600_000).toISOString() },
        { sha: "2222222aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", subject: "Tidy up", at: new Date(Date.now() - 7 * 3_600_000).toISOString() },
      ],
      count: 3,
      fetchedAt: new Date().toISOString(),
    },
    refusal: null,
    plainRestart: false,
    lockChanged: false,
    phase: "idle",
    nowPressed: false,
    steps: RESTART_STEPS.map((id) => ({ id, state: "todo" as const, startedAt: null, endedAt: null, note: null })),
    failure: null,
    runningNow: [],
    landing: null,
    held: [],
    restartNow: { enabled: true, reason: null, cuts: 0, resumes: 0, waitsForYou: 0 },
    lastRestart: null,
    ...over,
  };
}

export const runningTurn = (over: Partial<RestartInfo["runningNow"][number]> = {}): RestartInfo["runningNow"][number] => ({
  kind: "card",
  id: "c1",
  projectId: "p1",
  lane: "build",
  who: "developer",
  title: "Dark theme",
  startedAt: new Date(Date.now() - 12 * 60_000).toISOString(),
  asks: false,
  resumes: true,
  ...over,
});
