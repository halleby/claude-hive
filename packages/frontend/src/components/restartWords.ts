import type { RestartInfo, RestartNowInfo, RestartStepId } from "@hive/shared";

/** "1 commit", "3 commits". */
export const commitsWord = (n: number) => `${n} ${n === 1 ? "commit" : "commits"}`;

/** The header's words for a restart that waits: "Restarting once 2 sessions finish and a landing". */
export function waitingLine(info: Pick<RestartInfo, "runningNow" | "landing">): string {
  const n = info.runningNow.length;
  const landing = info.landing !== null;
  if (n === 0 && landing) return "Restarting once a landing finishes";
  if (n === 0) return "Restarting";
  return `Restarting once ${n} ${n === 1 ? "session finishes" : "sessions finish"}${landing ? " and a landing" : ""}`;
}

/** The header's control text for the phase, or null when nothing shows. */
export function controlLine(info: RestartInfo): string | null {
  if (!info.on) return null;
  if (info.phase === "checking") return "Checking the update";
  if (info.phase === "waiting" || info.phase === "restarting") return waitingLine(info);
  if (info.origin.count > 0) return `Update available · ${commitsWord(info.origin.count)}`;
  return null;
}

/** The note under Restart and update in ☰. */
export function menuNote(info: RestartInfo): string {
  if (!info.on) return info.offReason ?? "Not offered here";
  if (info.phase === "checking") return "Checking the update…";
  if (info.phase === "waiting" || info.phase === "restarting") return waitingLine(info);
  if (info.origin.count > 0) return `${info.origin.count} new ${info.origin.count === 1 ? "commit" : "commits"} on main`;
  return "On the latest main: restarts the hive";
}

export const STEP_LABEL: Record<RestartStepId, string> = {
  fetch: "Fetch origin/main",
  forward: "Move main forward",
  typecheck: "Typecheck",
  build: "Build the page",
  wait: "Wait for what's running",
  restart: "Restart",
};

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** What Restart now does, in one line: counts the cut-off turns apart from those that wait for you. */
export function restartNowLine(now: RestartNowInfo, nowPressed: boolean, checking: boolean): string {
  if (nowPressed && checking) return "Restart now is pressed: the hive restarts once the checks pass, without waiting.";
  if (now.cuts === 0) return "Restart now restarts as soon as nothing is in flight.";
  const parts = [
    now.resumes > 0 ? `${now.resumes} ${plural(now.resumes, "resumes", "resume")} after the restart` : null,
    now.waitsForYou > 0 ? `${now.waitsForYou} ${plural(now.waitsForYou, "waits", "wait")} for you` : null,
  ].filter(Boolean);
  return `Restart now cuts ${now.cuts} ${plural(now.cuts, "turn", "turns")} off.${parts.length ? ` ${parts.join("; ")}.` : ""}`;
}

/** What a paired phone asks before Restart and update: the press runs on the computer, out of sight. */
export function startQuestion(plain: boolean): string {
  return plain
    ? "Restart the hive once nothing is running? From now on, no new turn starts until it's back."
    : "Update and restart the hive? Your computer checks the new code, then restarts once nothing is running. From now on, no new turn starts until it's back.";
}

/** What a paired phone asks before Restart now, with what it cuts off. */
export function nowQuestion(now: RestartNowInfo, checking: boolean): string {
  return now.cuts === 0 ? "Restart the hive now?" : `Restart the hive now? ${restartNowLine(now, false, checking)}`;
}

/** m:ss for a clock. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
