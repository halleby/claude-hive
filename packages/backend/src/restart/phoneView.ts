// What a paired phone gets of Restart and update (docs/changelog/2026-12-24-restart-and-update-from-a-paired-phone.md). It may
// read and press as the desktop does, but the computer's own paths stay on the computer: a failed check's output, git's
// own words, the helper's log and the commands that start the hive by hand.
import { shortSha, type HiveEvent, type RestartInfo, type RestartStepId } from "@hive/shared";
import { CANT_READ_CHECKOUT } from "./git";

/** What failed, without git's or the tool's own words, which can hold a path. */
const FAILED: Record<RestartStepId, string> = {
  fetch: "Fetching origin/main failed",
  forward: "Moving main forward failed",
  typecheck: "Typecheck failed",
  build: "Building the page failed",
  wait: "The restart stopped while it waited",
  restart: "The hand-over to the restart helper failed",
};

/** A refusal names a file by its path in the repo. Only the one that quotes git is cut. */
export function refusalForPhone(refusal: string): string {
  return refusal.startsWith(CANT_READ_CHECKOUT) ? CANT_READ_CHECKOUT : refusal;
}

export function restartForPhone(info: RestartInfo): RestartInfo {
  const { failure, lastRestart, refusal } = info;
  return {
    ...info,
    refusal: refusal === null ? null : refusalForPhone(refusal),
    failure: failure && {
      step: failure.step,
      message: `${FAILED[failure.step]}. The hive keeps running ${shortSha(info.running.commit)}.`,
      output: [],
    },
    lastRestart: lastRestart && { ...lastRestart, output: [], log: null },
  };
}

export function eventForPhone(event: HiveEvent): HiveEvent {
  if (event.type !== "restart.updated" || !event.restarting) return event;
  return { ...event, restarting: { ...event.restarting, logPath: null, commands: [] } };
}
