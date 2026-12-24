import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeSource {
  static all: FakeSource[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  constructor(public url: string) {
    FakeSource.all.push(this);
  }
}

let front = true;

async function load() {
  vi.resetModules();
  const client = await import("./client");
  const presence = vi.spyOn(client.api, "presence").mockResolvedValue(undefined);
  const events = await import("./events");
  return { events, presence };
}

beforeEach(() => {
  FakeSource.all = [];
  front = true;
  vi.stubGlobal("EventSource", FakeSource);
  vi.spyOn(document, "hasFocus").mockImplementation(() => front);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("event stream presence", () => {
  it("opens the stream with its tab id", async () => {
    const { events } = await load();
    events.subscribe(() => {});
    expect(FakeSource.all).toHaveLength(1);
    expect(FakeSource.all[0]!.url).toBe(`/api/events?tab=${encodeURIComponent(events.TAB_ID)}`);
  });

  it("posts presence on every open, and on a focus change only when the value changed", async () => {
    const { events, presence } = await load();
    events.subscribe(() => {});
    const source = FakeSource.all[0]!;
    source.onopen!();
    expect(presence).toHaveBeenCalledTimes(1);
    expect(presence).toHaveBeenLastCalledWith({ tab: events.TAB_ID, inFront: true });
    window.dispatchEvent(new Event("focus"));
    expect(presence).toHaveBeenCalledTimes(1);
    front = false;
    window.dispatchEvent(new Event("blur"));
    expect(presence).toHaveBeenCalledTimes(2);
    expect(presence).toHaveBeenLastCalledWith({ tab: events.TAB_ID, inFront: false });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(presence).toHaveBeenCalledTimes(2);
    source.onopen!();
    expect(presence).toHaveBeenCalledTimes(3);
  });

  it("posts false while out of front, also with the focus, and its real state once it's off again", async () => {
    const { events, presence } = await load();
    events.subscribe(() => {});
    FakeSource.all[0]!.onopen!();
    expect(presence).toHaveBeenLastCalledWith({ tab: events.TAB_ID, inFront: true });
    events.setOutOfFront(true);
    expect(presence).toHaveBeenCalledTimes(2);
    expect(presence).toHaveBeenLastCalledWith({ tab: events.TAB_ID, inFront: false });
    window.dispatchEvent(new Event("focus"));
    FakeSource.all[0]!.onopen!();
    expect(presence).toHaveBeenLastCalledWith({ tab: events.TAB_ID, inFront: false });
    events.setOutOfFront(false);
    expect(presence).toHaveBeenLastCalledWith({ tab: events.TAB_ID, inFront: true });
  });

  it("swallows a failed post", async () => {
    const { events, presence } = await load();
    presence.mockRejectedValue(new Error("down"));
    events.subscribe(() => {});
    FakeSource.all[0]!.onopen!();
    await Promise.resolve();
    expect(presence).toHaveBeenCalled();
  });
});

describe("event stream without crypto.randomUUID", () => {
  it("loads and builds the tab id from random bytes", async () => {
    const real = crypto.randomUUID;
    // Plain http, as on a phone over Meshnet: only getRandomValues exists.
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      const { events } = await load();
      expect(events.TAB_ID).toMatch(/^[0-9a-f]{32}$/);
    } finally {
      Object.defineProperty(crypto, "randomUUID", { value: real, configurable: true });
    }
  });
});

describe("onStreamError", () => {
  it("fires on each stream error, opens the stream, and stops after unsubscribe", async () => {
    const { events } = await load();
    const seen = vi.fn();
    const off = events.onStreamError(seen);
    expect(FakeSource.all).toHaveLength(1);
    const source = FakeSource.all[0]! as FakeSource & { onerror: (() => void) | null };
    source.onerror!();
    expect(seen).toHaveBeenCalledTimes(1);
    off();
    source.onerror!();
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("drops a closed stream so a later subscriber opens a fresh one, and adds the presence listeners once", async () => {
    const { events, presence } = await load();
    const add = vi.spyOn(document, "addEventListener");
    events.subscribe(() => {});
    const first = FakeSource.all[0]! as FakeSource & { onerror: (() => void) | null; readyState: number };
    const listenersAfterFirst = add.mock.calls.length;
    first.readyState = 2;
    first.onerror!();
    events.onStreamOpen(() => {});
    expect(FakeSource.all).toHaveLength(2);
    expect(add.mock.calls.length).toBe(listenersAfterFirst);
    FakeSource.all[1]!.onopen!();
    expect(presence).toHaveBeenCalledTimes(1);
  });

  it("keeps a source that is only reconnecting", async () => {
    const { events } = await load();
    events.subscribe(() => {});
    const source = FakeSource.all[0]! as FakeSource & { onerror: (() => void) | null; readyState: number };
    source.readyState = 0;
    source.onerror!();
    events.subscribe(() => {});
    expect(FakeSource.all).toHaveLength(1);
  });
});
