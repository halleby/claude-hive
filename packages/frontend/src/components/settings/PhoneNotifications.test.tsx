import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HiveEvent, PhoneSettings, ProjectSummary } from "@hive/shared";

// Collects the handlers the mounted hooks register, so a test can send an event.
const events = vi.hoisted(() => ({ handlers: new Set<(event: HiveEvent) => void>() }));
vi.mock("../../api/events", () => ({
  useHiveEvents: (handler: (event: HiveEvent) => void) => {
    events.handlers.add(handler);
  },
  useStreamOpen: () => {},
}));

const push = vi.hoisted(() => ({ turnOn: vi.fn(), close: vi.fn(), permission: "default" as string | null }));
vi.mock("../phonePush", async (orig) => {
  const real = await orig<typeof import("../phonePush")>();
  return {
    ...real,
    turnOn: push.turnOn,
    closeStatusNotification: push.close,
    readPermission: () => push.permission,
  };
});

import { api } from "../../api/client";
import { stopPhoneApp } from "../phoneApp";
import { PhoneNotifications, blockedFix, blockedTitle } from "./PhoneNotifications";

const KINDS = { questions: true, stuck: true, "usage-limit": true, "your-turn": true, ready: true, "chat-questions": true, landed: true };
const phone = (over: Partial<PhoneSettings> = {}, notify: Partial<PhoneSettings["notify"]> = {}): PhoneSettings => ({
  publicKey: "AQID",
  subscribed: true,
  notify: { enabled: true, kinds: { ...KINDS }, projects: {}, status: true, ...notify },
  problem: null,
  ...over,
});
const flux: ProjectSummary = { id: "p1", name: "flux", path: "~/flux", trustWarning: false, notify: true, color: "blue", icon: "anchor" };

function show(settings: PhoneSettings, permission: string | null) {
  push.permission = permission;
  vi.spyOn(api, "phone").mockResolvedValue(settings);
  vi.spyOn(api, "listProjects").mockResolvedValue({ projects: [flux] });
  render(<PhoneNotifications />);
}

beforeEach(() => {
  events.handlers.clear();
  push.turnOn.mockReset();
  push.close.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("PhoneNotifications", () => {
  // A real app, which Chrome lists: the Android texts are a real app's
  // (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md, The blocked hint).
  beforeEach(() => {
    Object.defineProperty(navigator, "getInstalledRelatedApps", {
      value: async () => [{ platform: "webapp", url: "https://100.74.12.9:4317/manifest.webmanifest" }],
      configurable: true,
      writable: true,
    });
  });
  afterEach(() => {
    stopPhoneApp();
    Reflect.deleteProperty(navigator, "getInstalledRelatedApps");
  });

  it("not asked: Off, with Turn on notifications, which makes the press", async () => {
    show(phone({ subscribed: false }), "default");
    expect(await screen.findByText("Off. Android asks you once, when you turn them on.")).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "Send notifications to this phone" })).toBeNull();
    push.turnOn.mockResolvedValue({ kind: "on", settings: phone() });
    push.permission = "granted";
    await userEvent.click(button("Turn on notifications"));
    expect(push.turnOn).toHaveBeenCalledWith("AQID");
    expect(await screen.findByRole("switch", { name: "Send notifications to this phone" })).toBeTruthy();
  });

  it("granted but not subscribed reads as not asked", async () => {
    show(phone({ subscribed: false }), "granted");
    expect(await screen.findByText("Off. Android asks you once, when you turn them on.")).toBeTruthy();
  });

  it("blocked: the fix path and Check again, which reads the permission and PATCHes it", async () => {
    show(phone({ subscribed: false }), "denied");
    expect(await screen.findByText(/Allow them in Android's Settings › Apps › Claude Hive › Notifications/)).toBeTruthy();
    const patch = vi.spyOn(api, "patchPhone").mockResolvedValue(phone({ subscribed: false }));
    await userEvent.click(button("Check again"));
    expect(patch).toHaveBeenCalledWith({ permission: "denied" });
  });

  it("on: the switch, the check line, Send a test notification with its result, and the two notes", async () => {
    show(phone(), "granted");
    expect(await screen.findByText("✓ Android lets the hive notify this phone.")).toBeTruthy();
    expect(screen.getByText(/Google's push service, encrypted so Google can't read them/)).toBeTruthy();
    expect(screen.getByText(/this phone stays quiet\s+too, and gets what it held back once the page isn't in front, or after 5 minutes\.$/)).toBeTruthy();
    vi.spyOn(api, "testPhonePush").mockResolvedValue({ ok: false, message: "The push service refused it." });
    await userEvent.click(button("Send a test notification"));
    expect((await screen.findByRole("alert")).textContent).toBe("The push service refused it.");
  });

  it("a problem takes the warning tone, greys Turn on with its reason, and leaves the test enabled", async () => {
    show(phone({ subscribed: false, problem: "The push service refused the last push." }), "default");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("The push service refused the last push.");
    expect(alert.closest("section")?.getAttribute("data-tone")).toBe("warning");
    expect(button("Turn on notifications").disabled).toBe(true);
    expect(screen.getByText("Turn on notifications: The push service refused the last push.")).toBeTruthy();
    expect(button("Send a test notification").disabled).toBe(false);
  });

  it("the kinds and shade switches PATCH /api/phone, and there is no Projects panel", async () => {
    show(phone(), "granted");
    const patch = vi.spyOn(api, "patchPhone").mockResolvedValue(phone());
    await userEvent.click(await screen.findByRole("switch", { name: "Questions" }));
    expect(patch).toHaveBeenCalledWith({ notify: { kinds: { questions: false } } });
    await userEvent.click(screen.getByRole("switch", { name: "Keep the hive's state in the shade" }));
    expect(patch).toHaveBeenCalledWith({ notify: { status: false } });
    expect(screen.queryByRole("heading", { name: "Projects" })).toBeNull();
    expect(screen.queryByRole("switch", { name: /flux/ })).toBeNull();
  });

  it("the three groups are greyed unless notifications are on", async () => {
    show(phone({}, { enabled: false }), "granted");
    const questions = await screen.findByRole("switch", { name: "Questions" });
    expect((questions as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("switch", { name: "Keep the hive's state in the shade" }) as HTMLInputElement).disabled).toBe(true);
    const kinds = screen.getAllByRole("switch").filter((s) => (s as HTMLInputElement).disabled);
    expect(kinds.length).toBe(8);
  });

  it("not subscribed: every group is greyed", async () => {
    show(phone({ subscribed: false }), "default");
    await screen.findByRole("switch", { name: "Questions" });
    expect(screen.getAllByRole("switch").every((s) => (s as HTMLInputElement).disabled)).toBe(true);
  });

  it("turning Send or the shade off closes the hive-status notification", async () => {
    show(phone(), "granted");
    vi.spyOn(api, "patchPhone").mockResolvedValue(phone());
    await userEvent.click(await screen.findByRole("switch", { name: "Send notifications to this phone" }));
    await waitFor(() => expect(push.close).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole("switch", { name: "Keep the hive's state in the shade" }));
    await waitFor(() => expect(push.close).toHaveBeenCalledTimes(2));
  });

  it("turning the shade on does not close anything", async () => {
    show(phone({}, { status: false }), "granted");
    vi.spyOn(api, "patchPhone").mockResolvedValue(phone());
    await userEvent.click(await screen.findByRole("switch", { name: "Keep the hive's state in the shade" }));
    expect(push.close).not.toHaveBeenCalled();
  });
});

// ---- the lines follow what the hive is on this phone (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md) ----

const ORIGIN = "https://100.74.12.9:4317";
const ANDROID_FIX =
  "Allow them in Android's Settings › Apps › Claude Hive › Notifications. Android won't ask again from here.";
const CHROME_FIX = (origin: string) =>
  `Allow them in Chrome: ⋮ › Settings › Site settings › Notifications › ${origin}. If that's already allowed, turn on Chrome's notifications in Android's Settings › Apps › Chrome › Notifications. Chrome won't ask again from here.`;

describe("blockedTitle and blockedFix", () => {
  it("a real app: Android's title and its Settings › Apps path", () => {
    expect(blockedTitle("app")).toBe("Android blocks notifications from Claude Hive");
    expect(blockedFix("app", ORIGIN)).toBe(ANDROID_FIX);
  });

  it("a shortcut or a tab: Chrome's title, its site settings for the origin, then Android's Chrome switch", () => {
    for (const kind of ["shortcut", "tab"] as const) {
      expect(blockedTitle(kind)).toBe("Chrome blocks notifications from the hive");
      expect(blockedFix(kind, ORIGIN)).toBe(CHROME_FIX(ORIGIN));
    }
  });
});

describe("PhoneNotifications by what the hive is on this phone", () => {
  type Kind = "app" | "shortcut" | "tab";

  /** Chrome lists a real app for `app`; `display-mode: standalone` matches for `app` and `shortcut`. */
  function as(kind: Kind) {
    const listed = kind === "app" ? [{ platform: "webapp", url: `${ORIGIN}/manifest.webmanifest` }] : [];
    Object.defineProperty(navigator, "getInstalledRelatedApps", {
      value: vi.fn(async () => listed),
      configurable: true,
      writable: true,
    });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: kind !== "tab" && query === "(display-mode: standalone)",
      addEventListener() {},
      removeEventListener() {},
    }));
  }

  afterEach(() => {
    stopPhoneApp();
    Reflect.deleteProperty(navigator, "getInstalledRelatedApps");
    vi.unstubAllGlobals();
  });

  it.each(["shortcut", "tab"] as const)("a %s names Chrome when not asked, blocked and on", async (kind) => {
    as(kind);
    show(phone({ subscribed: false }), "default");
    expect(await screen.findByText("Off. Chrome asks you once, when you turn them on.")).toBeTruthy();
    expect(screen.queryByText(/Android asks you once/)).toBeNull();
    cleanup();

    show(phone({ subscribed: false }), "denied");
    expect(await screen.findByText(CHROME_FIX(window.location.origin))).toBeTruthy();
    expect(screen.queryByText(/Allow them in Android's Settings › Apps › Claude Hive/)).toBeNull();
    cleanup();

    show(phone(), "granted");
    expect(await screen.findByText("✓ Chrome lets the hive notify this phone.")).toBeTruthy();
    expect(screen.queryByText("✓ Android lets the hive notify this phone.")).toBeNull();
  });

  it("a real app keeps the Android lines word for word", async () => {
    as("app");
    show(phone({ subscribed: false }), "default");
    expect(await screen.findByText("Off. Android asks you once, when you turn them on.")).toBeTruthy();
    cleanup();

    show(phone({ subscribed: false }), "denied");
    expect(await screen.findByText(ANDROID_FIX)).toBeTruthy();
    cleanup();

    show(phone(), "granted");
    expect(await screen.findByText("✓ Android lets the hive notify this phone.")).toBeTruthy();
  });

  it("shows its loading line until the kind is known, never the wrong path first", async () => {
    let answer: (apps: unknown[]) => void = () => {};
    Object.defineProperty(navigator, "getInstalledRelatedApps", {
      value: vi.fn(() => new Promise((resolve) => (answer = resolve))),
      configurable: true,
      writable: true,
    });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(display-mode: standalone)",
      addEventListener() {},
      removeEventListener() {},
    }));
    show(phone({ subscribed: false }), "denied");
    await waitFor(() => expect(api.phone).toHaveBeenCalled());
    await Promise.resolve();
    expect(screen.getByText("Loading this phone's notifications…")).toBeTruthy();
    expect(screen.queryByText(/Allow them in/)).toBeNull();
    answer([{ platform: "webapp", url: `${ORIGIN}/manifest.webmanifest` }]);
    expect(await screen.findByText(ANDROID_FIX)).toBeTruthy();
  });
});
