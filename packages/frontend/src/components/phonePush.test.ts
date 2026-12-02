import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhoneSettings } from "@hive/shared";

import { api } from "../api/client";
import { closeStatusNotification, keyBytes, readPermission, turnOn } from "./phonePush";

// base64url of bytes 1..8
const KEY = "AQIDBAUGBwg";
const settings = (over: Partial<PhoneSettings> = {}): PhoneSettings => ({
  publicKey: KEY,
  subscribed: false,
  notify: { enabled: true, kinds: {} as PhoneSettings["notify"]["kinds"], projects: {}, status: true },
  problem: null,
  ...over,
});

interface Fake {
  getSubscription: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  getNotifications: ReturnType<typeof vi.fn>;
}

function install(permission: NotificationPermission, existing: unknown = null): Fake {
  const subscription = {
    endpoint: "https://fcm.googleapis.com/x",
    toJSON: () => ({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "pk", auth: "au" } }),
  };
  const fake: Fake = {
    getSubscription: vi.fn().mockResolvedValue(existing),
    subscribe: vi.fn().mockResolvedValue(subscription),
    getNotifications: vi.fn().mockResolvedValue([]),
  };
  const registration = { pushManager: fake, getNotifications: fake.getNotifications };
  const Notif = Object.assign(vi.fn(), { permission, requestPermission: vi.fn().mockResolvedValue(permission) });
  vi.stubGlobal("Notification", Notif);
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve(registration) } });
  return fake;
}

beforeEach(() => {
  vi.spyOn(api, "patchPhone").mockResolvedValue(settings());
  vi.spyOn(api, "putPhonePush").mockResolvedValue(settings({ subscribed: true }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

describe("phonePush", () => {
  it("keyBytes decodes base64url", () => {
    expect(Array.from(keyBytes(KEY))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(Array.from(keyBytes("-_8"))).toEqual([251, 255]);
  });

  it("readPermission reads Notification.permission, or null without it", () => {
    install("granted");
    expect(readPermission()).toBe("granted");
    vi.unstubAllGlobals();
    vi.stubGlobal("Notification", undefined);
    expect(readPermission()).toBeNull();
  });

  it("asks nothing until turnOn is called", () => {
    const fake = install("default");
    // Importing and reading the permission is all a page load does.
    readPermission();
    expect((Notification as unknown as { requestPermission: ReturnType<typeof vi.fn> }).requestPermission).not.toHaveBeenCalled();
    expect(fake.subscribe).not.toHaveBeenCalled();
    expect(api.putPhonePush).not.toHaveBeenCalled();
  });

  it("a press asks, reports the permission, subscribes with the hive's key and hands it to the hive", async () => {
    const fake = install("granted");
    const result = await turnOn(KEY);
    expect(api.patchPhone).toHaveBeenCalledWith({ permission: "granted" });
    const call = fake.subscribe.mock.calls[0]![0];
    expect(call.userVisibleOnly).toBe(true);
    expect(Array.from(call.applicationServerKey as Uint8Array)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(api.putPhonePush).toHaveBeenCalledWith({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "pk", auth: "au" } });
    expect(result.kind).toBe("on");
  });

  it("drops any browser subscription before subscribing afresh, made for another key or for this one", async () => {
    const other = { options: { applicationServerKey: new Uint8Array([9, 9]).buffer }, unsubscribe: vi.fn().mockResolvedValue(true) };
    install("granted", other);
    await turnOn(KEY);
    expect(other.unsubscribe).toHaveBeenCalled();

    // After a 404 or 410 the browser still holds one for this key, which the push service called gone: a fresh one
    // replaces it, so the press gets notifications working again.
    const same = { options: { applicationServerKey: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer }, unsubscribe: vi.fn().mockResolvedValue(true) };
    const fake = install("granted", same);
    const result = await turnOn(KEY);
    expect(same.unsubscribe).toHaveBeenCalledTimes(1);
    expect(same.unsubscribe.mock.invocationCallOrder[0]!).toBeLessThan(fake.subscribe.mock.invocationCallOrder[0]!);
    expect(api.putPhonePush).toHaveBeenLastCalledWith({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "pk", auth: "au" } });
    expect(result.kind).toBe("on");
  });

  it("a denied answer subscribes nothing", async () => {
    const fake = install("denied");
    const result = await turnOn(KEY);
    expect(api.patchPhone).toHaveBeenCalledWith({ permission: "denied" });
    expect(fake.subscribe).not.toHaveBeenCalled();
    expect(api.putPhonePush).not.toHaveBeenCalled();
    expect(result.kind).toBe("denied");
  });

  it("a failure comes back as its message", async () => {
    const fake = install("granted");
    fake.subscribe.mockRejectedValue(new Error("push service down"));
    expect(await turnOn(KEY)).toEqual({ kind: "failed", message: "push service down" });
  });

  it("closeStatusNotification closes only the hive-status ones", async () => {
    const fake = install("granted");
    const close = vi.fn();
    fake.getNotifications.mockResolvedValue([{ close }, { close }]);
    await closeStatusNotification();
    expect(fake.getNotifications).toHaveBeenCalledWith({ tag: "hive-status" });
    expect(close).toHaveBeenCalledTimes(2);
  });
});
