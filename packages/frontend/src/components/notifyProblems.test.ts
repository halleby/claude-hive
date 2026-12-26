import { describe, expect, it } from "vitest";
import type { NotifyStatus, SettingsResponse } from "@hive/shared";
import { cantReach, notifyProblems } from "./notifyProblems";

const good: NotifyStatus = {
  platform: "macos",
  canSend: true,
  windows: null,
  helper: { path: "/opt/homebrew/bin/terminal-notifier", version: "2.0.0" },
  helperTooOld: false,
  lastFailure: null,
  lastSentAt: null,
};
const response = (enabled: boolean, status: NotifyStatus): SettingsResponse => ({
  notifications: {
    enabled,
    kinds: { questions: true, stuck: true, "usage-limit": true, "your-turn": true, ready: true, "chat-questions": true, landed: true },
    sound: "default",
    texts: { title: "{project}", subtitle: "{card}", message: "{what}" },
    quietInFront: true,
  },
  status,
  sounds: ["Glass"],
});

describe("notifyProblems", () => {
  it("has none for a good status", () => {
    expect(notifyProblems(good)).toEqual([]);
  });
  it("names each problem with its fix", () => {
    expect(notifyProblems({ ...good, platform: "other", helper: null })).toEqual([
      { id: "platform", text: "Notifications need macOS or Windows.", fix: null },
    ]);
    expect(notifyProblems({ ...good, helper: null })).toEqual([
      { id: "helper", text: "terminal-notifier isn't installed, so nothing is sent.", fix: "brew install terminal-notifier" },
    ]);
    expect(notifyProblems({ ...good, helperTooOld: true })).toEqual([
      {
        id: "too-old",
        text: "terminal-notifier 2.0.0 is too old: clicking may not open the card.",
        fix: "brew upgrade terminal-notifier",
      },
    ]);
    expect(notifyProblems({ ...good, lastFailure: { at: "2026-11-29T10:00:00Z", message: "boom", blocked: false } })).toEqual([
      { id: "failure", text: "The last notification didn't go out: boom", fix: null, at: "2026-11-29T10:00:00Z" },
    ]);
  });
  it("names a send macOS blocked as its own problem, with the System Settings path", () => {
    const blocked = { at: "2026-11-29T10:00:00Z", message: "Notifications are turned off for this application.", blocked: true };
    expect(notifyProblems({ ...good, lastFailure: blocked })).toEqual([
      {
        id: "blocked",
        text: "macOS doesn't allow terminal-notifier's notifications.",
        fix: "System Settings › Notifications › terminal-notifier › Allow notifications",
        at: "2026-11-29T10:00:00Z",
      },
    ]);
  });
  it("leaves the version out of the too-old line when the helper didn't say it", () => {
    expect(notifyProblems({ ...good, helper: { path: "/x", version: null }, helperTooOld: true })[0]!.text)
      .toBe("terminal-notifier is too old: clicking may not open the card.");
  });
  it("lists several at once", () => {
    const problems = notifyProblems({ ...good, helper: null, lastFailure: { at: "t", message: "x", blocked: false } });
    expect(problems.map((p) => p.id)).toEqual(["helper", "failure"]);
  });
});

const win: NotifyStatus = {
  platform: "windows",
  canSend: true,
  helper: null,
  helperTooOld: false,
  windows: { setting: "on", doNotDisturb: false },
  lastFailure: null,
  lastSentAt: null,
};
const withWindows = (windows: NotifyStatus["windows"]): NotifyStatus => ({ ...win, windows });

describe("notifyProblems on Windows", () => {
  it("has none when Windows lets toasts through", () => {
    expect(notifyProblems(win)).toEqual([]);
    expect(notifyProblems(withWindows({ setting: "unknown", doNotDisturb: null }))).toEqual([]);
  });
  it("names each Windows line with its fix path", () => {
    expect(notifyProblems(withWindows({ setting: "off-for-app", doNotDisturb: false }))).toEqual([
      {
        id: "off-for-app",
        text: "Windows has notifications turned off for Claude Hive.",
        fix: "Settings › System › Notifications › Claude Hive",
      },
    ]);
    expect(notifyProblems(withWindows({ setting: "off-for-every-app", doNotDisturb: false }))).toEqual([
      {
        id: "off-for-every-app",
        text: "Windows has notifications turned off for every app.",
        fix: "Settings › System › Notifications › Notifications",
      },
    ]);
    expect(notifyProblems(withWindows({ setting: "on", doNotDisturb: true }))).toEqual([
      {
        id: "dnd",
        text: "Do not disturb is on: toasts go straight to Notification Center, with no banner and no sound.",
        fix: "Settings › System › Notifications › Do not disturb",
      },
    ]);
  });
  it("keeps the last failure's line, with when and no fix", () => {
    expect(
      notifyProblems({ ...win, lastFailure: { at: "2026-12-02T10:00:00Z", message: "boom", blocked: false } }),
    ).toEqual([{ id: "failure", text: "The last notification didn't go out: boom", fix: null, at: "2026-12-02T10:00:00Z" }]);
  });
  it("lists them in order", () => {
    const status: NotifyStatus = {
      ...withWindows({ setting: "off-for-app", doNotDisturb: true }),
      lastFailure: { at: "t", message: "x", blocked: false },
    };
    expect(notifyProblems(status).map((p) => p.id)).toEqual(["off-for-app", "dnd", "failure"]);
  });
});

describe("cantReach on Windows", () => {
  it("ignores Do not disturb alone, and counts a turned-off app", () => {
    expect(cantReach(response(true, withWindows({ setting: "on", doNotDisturb: true })))).toBe(false);
    expect(cantReach(response(true, withWindows({ setting: "off-for-app", doNotDisturb: false })))).toBe(true);
    expect(cantReach(response(true, withWindows({ setting: "off-for-app", doNotDisturb: true })))).toBe(true);
  });
});

describe("cantReach", () => {
  it("is true only when enabled and a problem applies", () => {
    expect(cantReach(null)).toBe(false);
    expect(cantReach(response(true, good))).toBe(false);
    expect(cantReach(response(false, { ...good, helper: null }))).toBe(false);
    expect(cantReach(response(true, { ...good, helper: null }))).toBe(true);
  });
});
