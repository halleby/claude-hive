import type { NotifyStatus, SettingsResponse } from "@hive/shared";

export interface NotifyProblem {
  id: "platform" | "off-for-app" | "off-for-every-app" | "dnd" | "helper" | "too-old" | "blocked" | "failure";
  text: string;
  /** The command, or the System Settings path, that fixes it; or null. */
  fix: string | null;
  /** When it happened (ISO), for the last failure. */
  at?: string;
}

/** What stops a notification reaching you, in the words of Settings' first panel. Several can apply at once. */
export function notifyProblems(status: NotifyStatus): NotifyProblem[] {
  const out: NotifyProblem[] = [];
  const failure = (): NotifyProblem | null =>
    status.lastFailure
      ? {
          id: "failure",
          text: `The last notification didn't go out: ${status.lastFailure.message}`,
          fix: null,
          at: status.lastFailure.at,
        }
      : null;
  if (status.platform === "windows") {
    const windows = status.windows;
    if (windows?.setting === "off-for-app")
      out.push({
        id: "off-for-app",
        text: "Windows has notifications turned off for Claude Hive.",
        fix: "Settings › System › Notifications › Claude Hive",
      });
    else if (windows?.setting === "off-for-every-app")
      out.push({
        id: "off-for-every-app",
        text: "Windows has notifications turned off for every app.",
        fix: "Settings › System › Notifications › Notifications",
      });
    if (windows?.doNotDisturb === true)
      out.push({
        id: "dnd",
        text: "Do not disturb is on: toasts go straight to Notification Center, with no banner and no sound.",
        fix: "Settings › System › Notifications › Do not disturb",
      });
    const last = failure();
    if (last) out.push(last);
    return out;
  }
  if (status.platform === "other") {
    out.push({ id: "platform", text: "Notifications need macOS or Windows.", fix: null });
    return out;
  }
  if (!status.helper)
    out.push({
      id: "helper",
      text: "terminal-notifier isn't installed, so nothing is sent.",
      fix: "brew install terminal-notifier",
    });
  else if (status.helperTooOld)
    out.push({
      id: "too-old",
      text: `terminal-notifier${status.helper.version ? ` ${status.helper.version}` : ""} is too old: clicking may not open the card.`,
      fix: "brew upgrade terminal-notifier",
    });
  // terminal-notifier's exit code 3: macOS doesn't allow its notifications, so every send fails the same way.
  if (status.lastFailure?.blocked)
    out.push({
      id: "blocked",
      text: "macOS doesn't allow terminal-notifier's notifications.",
      fix: "System Settings › Notifications › terminal-notifier › Allow notifications",
      at: status.lastFailure.at,
    });
  else {
    const last = failure();
    if (last) out.push(last);
  }
  return out;
}

/** Notifications are on, but something stops them: the ☰ button and Settings carry a warning mark. */
export function cantReach(response: SettingsResponse | null): boolean {
  return !!response && response.notifications.enabled && notifyProblems(response.status).some((problem) => problem.id !== "dnd");
}
