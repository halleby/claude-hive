// The phone app's pause and reopen of the event stream
// (docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md, api/events.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeSource {
  static all: FakeSource[] = [];
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  readyState = 0;
  closed = false;
  constructor(public url: string) {
    FakeSource.all.push(this);
  }
  close() {
    this.closed = true;
    this.readyState = 2;
  }
  /** The server answered: as the browser does, readyState turns OPEN and onopen runs. */
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
}

async function load() {
  vi.resetModules();
  const client = await import("./client");
  vi.spyOn(client.api, "presence").mockResolvedValue(undefined);
  const events = await import("./events");
  const catchingUp = await import("./catchingUp");
  return { events, catchingUp };
}

function last(): FakeSource {
  return FakeSource.all[FakeSource.all.length - 1]!;
}

beforeEach(() => {
  FakeSource.all = [];
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", FakeSource);
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("pauseStream", () => {
  it("closes the stream and holds it closed, so a subscriber that mounts meanwhile opens none", async () => {
    const { events } = await load();
    events.subscribe(() => {});
    const first = last();
    first.open();
    events.pauseStream();
    expect(first.closed).toBe(true);
    events.subscribe(() => {});
    events.onStreamOpen(() => {});
    expect(FakeSource.all).toHaveLength(1);
  });

  it("calls no error listener", async () => {
    const { events } = await load();
    const errors = vi.fn();
    events.onStreamError(errors);
    last().open();
    events.pauseStream();
    expect(errors).not.toHaveBeenCalled();
  });

  it("lets reopenStream open a fresh stream after it, even within the quiet window", async () => {
    const { events } = await load();
    events.subscribe(() => {});
    last().open();
    events.pauseStream();
    vi.advanceTimersByTime(100);
    events.reopenStream();
    expect(FakeSource.all).toHaveLength(2);
    expect(last().closed).toBe(false);
  });
});

describe("reopenStream", () => {
  it("closes a stream opened more than the quiet window ago and opens a fresh one", async () => {
    const { events } = await load();
    events.subscribe(() => {});
    const old = last();
    old.open();
    vi.advanceTimersByTime(events.REOPEN_QUIET_MS + 1);
    events.reopenStream();
    expect(old.closed).toBe(true);
    expect(FakeSource.all).toHaveLength(2);
  });

  it("does nothing while a stream is connecting", async () => {
    const { events } = await load();
    events.subscribe(() => {});
    events.reopenStream();
    expect(FakeSource.all).toHaveLength(1);
    expect(last().closed).toBe(false);
  });

  it("does nothing while the stream opened less than the quiet window ago", async () => {
    const { events } = await load();
    events.subscribe(() => {});
    last().open();
    vi.advanceTimersByTime(events.REOPEN_QUIET_MS - 1);
    events.reopenStream();
    expect(FakeSource.all).toHaveLength(1);
  });

  it("opens a stream when there is none", async () => {
    const { events } = await load();
    events.reopenStream();
    expect(FakeSource.all).toHaveLength(1);
  });

  it("keeps the same handlers on the fresh stream", async () => {
    const { events } = await load();
    const seen = vi.fn();
    events.subscribe(seen);
    last().open();
    events.pauseStream();
    events.reopenStream();
    last().onmessage!({ data: JSON.stringify({ type: "board.updated" }) });
    expect(seen).toHaveBeenCalledWith({ type: "board.updated" });
  });

  it("drops the old stream's handlers, so nothing it does reaches the page", async () => {
    const { events } = await load();
    const seen = vi.fn();
    events.subscribe(seen);
    const old = last();
    old.open();
    events.pauseStream();
    expect(old.onmessage).toBeNull();
    expect(old.onopen).toBeNull();
    expect(old.onerror).toBeNull();
  });

  it("does nothing and starts no timer with no EventSource", async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal("EventSource", undefined);
    const { events, catchingUp } = await load();
    events.reopenStream();
    expect(vi.getTimerCount()).toBe(0);
    expect(catchingUp.isCatchingUp()).toBe(false);
  });
});

describe("onStreamOpen's first", () => {
  it("is true on the page's first open, and false on a reopened stream and on the browser's own reconnect", async () => {
    const { events } = await load();
    const opens: Array<{ first: boolean }> = [];
    events.onStreamOpen((open) => opens.push(open));
    const first = last();
    first.open();
    // The browser's own reconnect of the same source.
    first.readyState = 0;
    first.open();
    events.pauseStream();
    events.reopenStream();
    last().open();
    expect(opens).toEqual([{ first: true }, { first: false }, { first: false }]);
  });

  it("stays false for a listener that subscribes after the page's first open", async () => {
    const { events } = await load();
    events.subscribe(() => {});
    last().open();
    const opens: Array<{ first: boolean }> = [];
    events.onStreamOpen((open) => opens.push(open));
    vi.advanceTimersByTime(events.REOPEN_QUIET_MS + 1);
    events.reopenStream();
    last().open();
    expect(opens).toEqual([{ first: false }]);
  });

  it("reaches useStreamOpen's handler too", async () => {
    const { events } = await load();
    const { renderHook } = await import("@testing-library/react");
    const handler = vi.fn();
    renderHook(() => events.useStreamOpen(handler));
    last().open();
    expect(handler).toHaveBeenCalledWith({ first: true });
  });
});

describe("catching up", () => {
  it("turns on when a reopen has waited the catch-up window without opening, and off at onopen", async () => {
    const { events, catchingUp } = await load();
    events.subscribe(() => {});
    last().open();
    events.pauseStream();
    events.reopenStream();
    vi.advanceTimersByTime(events.CATCH_UP_AFTER_MS - 1);
    expect(catchingUp.isCatchingUp()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(catchingUp.isCatchingUp()).toBe(true);
    last().open();
    expect(catchingUp.isCatchingUp()).toBe(false);
  });

  it("stays off when the reopened stream opens in time", async () => {
    const { events, catchingUp } = await load();
    events.pauseStream();
    events.reopenStream();
    vi.advanceTimersByTime(500);
    last().open();
    vi.advanceTimersByTime(events.CATCH_UP_AFTER_MS);
    expect(catchingUp.isCatchingUp()).toBe(false);
  });

  it("turns off at pauseStream", async () => {
    const { events, catchingUp } = await load();
    events.pauseStream();
    events.reopenStream();
    vi.advanceTimersByTime(events.CATCH_UP_AFTER_MS);
    expect(catchingUp.isCatchingUp()).toBe(true);
    events.pauseStream();
    expect(catchingUp.isCatchingUp()).toBe(false);
    vi.advanceTimersByTime(events.CATCH_UP_AFTER_MS * 2);
    expect(catchingUp.isCatchingUp()).toBe(false);
  });

  it("never turns on for a coalesced reopen", async () => {
    const { events, catchingUp } = await load();
    events.subscribe(() => {});
    // Connecting: the reopen is coalesced and starts no timer.
    events.reopenStream();
    vi.advanceTimersByTime(events.CATCH_UP_AFTER_MS * 2);
    expect(catchingUp.isCatchingUp()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never turns on for the browser's own retry after a drop", async () => {
    const { events, catchingUp } = await load();
    events.subscribe(() => {});
    const source = last();
    source.open();
    source.readyState = 0;
    source.onerror!();
    vi.advanceTimersByTime(events.CATCH_UP_AFTER_MS * 2);
    expect(catchingUp.isCatchingUp()).toBe(false);
  });

  it("is read through useCatchingUp", async () => {
    const { events } = await load();
    const { renderHook, act } = await import("@testing-library/react");
    const { result } = renderHook(() => events.useCatchingUp());
    expect(result.current).toBe(false);
    act(() => {
      events.pauseStream();
      events.reopenStream();
      vi.advanceTimersByTime(events.CATCH_UP_AFTER_MS);
    });
    expect(result.current).toBe(true);
    act(() => last().open());
    expect(result.current).toBe(false);
  });
});

describe("the desktop", () => {
  it("opens and closes no stream on visibilitychange, focus or blur alone", async () => {
    const { events } = await load();
    events.subscribe(() => {});
    const source = last();
    source.open();
    vi.advanceTimersByTime(events.REOPEN_QUIET_MS + 1);
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(FakeSource.all).toHaveLength(1);
    expect(source.closed).toBe(false);
  });
});
