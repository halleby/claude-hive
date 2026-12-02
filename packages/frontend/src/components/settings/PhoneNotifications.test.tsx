import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhoneSettings, ProjectSummary } from "@hive/shared";

vi.mock("../../api/events", () => ({ useHiveEvents: () => {}, useStreamOpen: () => {} }));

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
import { PhoneNotifications } from "./PhoneNotifications";

const KINDS = { questions: true, stuck: true, "usage-limit": true, "your-turn": true, ready: true, "chat-questions": true };
const phone = (over: Partial<PhoneSettings> = {}, notify: Partial<PhoneSettings["notify"]> = {}): PhoneSettings => ({
  publicKey: "AQID",
  subscribed: true,
  notify: { enabled: true, kinds: { ...KINDS }, projects: {}, status: true, ...notify },
  problem: null,
  ...over,
});
const flux: ProjectSummary = { id: "p1", name: "flux", path: "~/flux", trustWarning: false, notify: true, color: "blue" };

function show(settings: PhoneSettings, permission: string | null) {
  push.permission = permission;
  vi.spyOn(api, "phone").mockResolvedValue(settings);
  vi.spyOn(api, "listProjects").mockResolvedValue({ projects: [flux] });
  render(<PhoneNotifications />);
}

beforeEach(() => {
  push.turnOn.mockReset();
  push.close.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("PhoneNotifications", () => {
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

  it("the kinds, projects and shade switches PATCH /api/phone", async () => {
    show(phone(), "granted");
    const patch = vi.spyOn(api, "patchPhone").mockResolvedValue(phone());
    await userEvent.click(await screen.findByRole("switch", { name: "Questions" }));
    expect(patch).toHaveBeenCalledWith({ notify: { kinds: { questions: false } } });
    await userEvent.click(await screen.findByRole("switch", { name: /flux/ }));
    expect(patch).toHaveBeenCalledWith({ notify: { projects: { p1: false } } });
    await userEvent.click(screen.getByRole("switch", { name: "Keep the hive's state in the shade" }));
    expect(patch).toHaveBeenCalledWith({ notify: { status: false } });
  });

  it("the three groups are greyed unless notifications are on", async () => {
    show(phone({}, { enabled: false }), "granted");
    const flux = await screen.findByRole("switch", { name: /flux/ });
    expect((flux as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("switch", { name: "Keep the hive's state in the shade" }) as HTMLInputElement).disabled).toBe(true);
    const kinds = screen.getAllByRole("switch").filter((s) => (s as HTMLInputElement).disabled);
    expect(kinds.length).toBe(8);
  });

  it("not subscribed: every group is greyed", async () => {
    show(phone({ subscribed: false }), "default");
    await screen.findByRole("switch", { name: /flux/ });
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
