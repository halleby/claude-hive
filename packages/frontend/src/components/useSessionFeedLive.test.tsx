import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedEntry, HiveEvent } from "@hive/shared";

const listeners = new Set<(event: HiveEvent) => void>();
const openListeners = new Set<() => void>();
vi.mock("../api/events", () => ({
  subscribe: (l: (event: HiveEvent) => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  onStreamOpen: (l: () => void) => {
    openListeners.add(l);
    return () => openListeners.delete(l);
  },
}));

import type { ReactNode } from "react";
import { api } from "../api/client";
import { RemoteContext } from "./remote";
import { feedOf, summary } from "./sessionFixtures";
import { remainingStream, useSessionFeedLive, useSessionList } from "./useSessionFeedLive";

const emit = (event: HiveEvent) => act(() => listeners.forEach((l) => l(event)));
const updated = (sessionId = "s1"): HiveEvent => ({ type: "session.updated", cardId: "c1", sessionId });
const text = (id: string): FeedEntry => ({ kind: "text", id, text: id });

beforeEach(() => {
  vi.useFakeTimers();
  listeners.clear();
  openListeners.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function mount(first = feedOf([text("a")], {}, { running: true })) {
  const fetchFeed = vi.spyOn(api, "sessionFeed").mockResolvedValue(first);
  const hook = renderHook(() => useSessionFeedLive("c1", "s1"));
  await act(async () => {});
  return { fetchFeed, hook };
}

describe("useSessionFeedLive", () => {
  it("loads the feed, and refetches at most once a second", async () => {
    const { fetchFeed, hook } = await mount();
    expect(hook.result.current.feed?.entries).toHaveLength(1);
    expect(fetchFeed).toHaveBeenCalledTimes(1);

    // Updates inside the second wait for it, and a burst is one refetch.
    emit(updated());
    emit(updated());
    emit(updated());
    expect(fetchFeed).toHaveBeenCalledTimes(1);
    await act(async () => void vi.advanceTimersByTime(999));
    expect(fetchFeed).toHaveBeenCalledTimes(1);
    await act(async () => void vi.advanceTimersByTime(1));
    expect(fetchFeed).toHaveBeenCalledTimes(2);

    // After a quiet spell an update refetches at once.
    await act(async () => void vi.advanceTimersByTime(5000));
    emit(updated());
    expect(fetchFeed).toHaveBeenCalledTimes(3);
  });

  it("refetches when a question opens or closes on its card, and ignores another card's", async () => {
    const { fetchFeed } = await mount();
    await act(async () => void vi.advanceTimersByTime(5000));
    emit({ type: "pending.updated", cardId: "other", pending: null });
    await act(async () => {});
    expect(fetchFeed).toHaveBeenCalledTimes(1);
    emit({ type: "pending.updated", cardId: "c1", pending: null });
    await act(async () => {});
    expect(fetchFeed).toHaveBeenCalledTimes(2);
  });

  it("ignores another session's updates", async () => {
    const { fetchFeed } = await mount();
    await act(async () => void vi.advanceTimersByTime(5000));
    emit(updated("other"));
    expect(fetchFeed).toHaveBeenCalledTimes(1);
  });

  it("refetches only every 3 s once the feed has over 500 entries, nested steps counted", async () => {
    const children = Array.from({ length: 300 }, (_, i) => text(`c${i}`));
    const big = feedOf([
      ...Array.from({ length: 250 }, (_, i) => text(`t${i}`)),
      {
        kind: "agent", id: "ag", agentType: "Explore", description: "d", model: null, prompt: "p",
        children, result: null, status: "done", toolCalls: 3, durationMs: null,
      },
    ]);
    const { fetchFeed } = await mount(big);
    emit(updated());
    await act(async () => void vi.advanceTimersByTime(2999));
    expect(fetchFeed).toHaveBeenCalledTimes(1);
    await act(async () => void vi.advanceTimersByTime(1));
    expect(fetchFeed).toHaveBeenCalledTimes(2);
  });

  it("runs a pending refetch at once when the turn ends, and the running state goes with the refetch", async () => {
    const { fetchFeed, hook } = await mount();
    expect(hook.result.current.feed?.session.running).toBe(true);
    emit(updated());
    expect(fetchFeed).toHaveBeenCalledTimes(1);
    fetchFeed.mockResolvedValue(feedOf([text("a"), text("b")], {}, { running: false }));
    emit({ type: "turn.ended", cardId: "c1" });
    await act(async () => {});
    expect(fetchFeed).toHaveBeenCalledTimes(2);
    expect(hook.result.current.feed?.session.running).toBe(false);
    expect(hook.result.current.feed?.entries).toHaveLength(2);
  });

  it("keeps the delta text as a streaming bubble until a refetch holds its block, and the activity line", async () => {
    const { hook, fetchFeed } = await mount();
    emit({ type: "session.delta", cardId: "c1", sessionId: "s1", text: "Both " });
    emit({ type: "session.delta", cardId: "c1", sessionId: "s1", text: "fixed" });
    expect(hook.result.current.streaming).toBe("Both fixed");
    emit({ type: "session.delta", cardId: "c1", sessionId: "other", text: "x" });
    expect(hook.result.current.streaming).toBe("Both fixed");

    emit({ type: "session.activity", cardId: "c1", sessionId: "s1", text: "Reading labels.ts…" });
    expect(hook.result.current.activity).toBe("Reading labels.ts…");
    emit({ type: "session.activity", cardId: "c1", sessionId: "s1", text: null });
    expect(hook.result.current.activity).toBeNull();

    // A refetch for an earlier block (a finished thinking block, a tool result) doesn't hold this one: it stays whole.
    await act(async () => void vi.advanceTimersByTime(1000));
    emit(updated());
    await act(async () => {});
    expect(fetchFeed).toHaveBeenCalledTimes(2);
    expect(hook.result.current.streaming).toBe("Both fixed");

    // The next block starts streaming; then a refetch holds the first one: only the next block's text is left.
    emit({ type: "session.delta", cardId: "c1", sessionId: "s1", text: "Running the" });
    fetchFeed.mockResolvedValue(feedOf([text("a"), { kind: "text", id: "b", text: "Both fixed" }], {}, { running: true }));
    await act(async () => void vi.advanceTimersByTime(1000));
    emit(updated());
    await act(async () => {});
    expect(hook.result.current.streaming).toBe("Running the");

    // Once the turn is over, every block is in the feed.
    fetchFeed.mockResolvedValue(feedOf([text("a"), { kind: "text", id: "b", text: "Both fixed" }], {}, { running: false }));
    await act(async () => void vi.advanceTimersByTime(1000));
    emit(updated());
    await act(async () => {});
    expect(hook.result.current.streaming).toBe("");
  });

  it("refetches when the stream reconnects", async () => {
    const { fetchFeed } = await mount();
    await act(async () => openListeners.forEach((l) => l()));
    expect(fetchFeed).toHaveBeenCalledTimes(2);
  });

  it("says why when the session can't be loaded", async () => {
    vi.spyOn(api, "sessionFeed").mockRejectedValue(new Error("Not found"));
    const { result } = renderHook(() => useSessionFeedLive("c1", "s1"));
    await act(async () => {});
    expect(result.current.error).toBe("Not found");
    expect(result.current.feed).toBeNull();
  });
});

describe("useSessionList", () => {
  it("refetches on turn start and end, and for a session it doesn't know", async () => {
    const list = vi.spyOn(api, "sessions").mockResolvedValue([summary()]);
    const { result } = renderHook(() => useSessionList("c1"));
    await act(async () => {});
    expect(result.current.sessions).toHaveLength(1);
    expect(list).toHaveBeenCalledTimes(1);

    emit({ type: "turn.started", cardId: "c1" });
    expect(list).toHaveBeenCalledTimes(2);
    await act(async () => {});
    emit({ type: "turn.ended", cardId: "c1" });
    expect(list).toHaveBeenCalledTimes(3);
    await act(async () => {});
    emit({ type: "turn.ended", cardId: "other" });
    expect(list).toHaveBeenCalledTimes(3);

    emit(updated("s1"));
    expect(list).toHaveBeenCalledTimes(3);
    emit(updated("new"));
    expect(list).toHaveBeenCalledTimes(4);
  });

  it("refetches when a session it shows as running sends an update, so a background turn's end shows", async () => {
    const list = vi.spyOn(api, "sessions").mockResolvedValue([summary({ id: "po" }), summary({ id: "setup", running: true })]);
    const { result } = renderHook(() => useSessionList("c1"));
    await act(async () => {});
    expect(list).toHaveBeenCalledTimes(1);

    // A session listed as idle: nothing to change.
    emit(updated("po"));
    expect(list).toHaveBeenCalledTimes(1);
    // Setup, listed as running, ends: it starts no turn on the card, so its update is the only sign.
    list.mockResolvedValue([summary({ id: "po" }), summary({ id: "setup", running: false })]);
    emit(updated("setup"));
    expect(list).toHaveBeenCalledTimes(2);
    await act(async () => {});
    expect(result.current.sessions!.find((s) => s.id === "setup")!.running).toBe(false);
    emit(updated("setup"));
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("runs refetches that pile up during one once after it", async () => {
    let finish!: (value: ReturnType<typeof summary>[]) => void;
    const list = vi.spyOn(api, "sessions").mockResolvedValue([summary({ id: "setup", running: true })]);
    renderHook(() => useSessionList("c1"));
    await act(async () => {});
    list.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    emit(updated("setup"));
    emit(updated("setup"));
    emit({ type: "turn.ended", cardId: "c1" });
    expect(list).toHaveBeenCalledTimes(2);
    await act(async () => finish([summary({ id: "setup", running: true })]));
    expect(list).toHaveBeenCalledTimes(3);
  });
});

describe("remainingStream", () => {
  it("drops a landed block the bubble starts with, and keeps the next block's text after it", () => {
    expect(remainingStream("Both fixed.Running the tests", ["Both fixed."])).toBe("Running the tests");
    expect(remainingStream("\n\nBoth fixed.", ["Both fixed."])).toBe("");
  });

  it("drops the end of a block the bubble joined partway through", () => {
    const block = "Three places set the font, and labels.ts ignores the printer's size.";
    expect(remainingStream("labels.ts ignores the printer's size.Next", [block])).toBe("Next");
  });

  it("leaves the bubble alone for a landed block it never showed, or a short accidental overlap", () => {
    expect(remainingStream("Running the tests", ["An earlier block."])).toBe("Running the tests");
    expect(remainingStream("e tests are next", ["Ends with e"])).toBe("e tests are next");
  });
});

describe("useSessionFeedLive, after a gap", () => {
  const open = (first: boolean) => act(() => openListeners.forEach((l) => (l as (o: { first: boolean }) => void)({ first })));
  const delta = (t: string): HiveEvent => ({ type: "session.delta", cardId: "c1", sessionId: "s1", text: t });
  const running = (...ids: string[]) => feedOf(ids.map(text), {}, { running: true });

  it("holds nothing at the page's first open", async () => {
    const { hook } = await mount();
    emit(delta("Typing"));
    open(true);
    await act(async () => {});
    expect(hook.result.current.streaming).toBe("Typing");
  });

  it("empties the bubble and hides deltas; the open's own refetch does not end the hold", async () => {
    const { fetchFeed, hook } = await mount();
    emit(delta("Old block"));
    expect(hook.result.current.streaming).toBe("Old block");
    fetchFeed.mockResolvedValue(running("a", "b"));
    open(false);
    expect(hook.result.current.streaming).toBe("");
    await act(async () => {});
    emit(delta("rest of b"));
    expect(hook.result.current.streaming).toBe("");
  });

  it("ends the hold on a later refetch that lands a block, and shows the next block from its start", async () => {
    const { fetchFeed, hook } = await mount();
    open(false);
    await act(async () => {});
    emit(delta("Block B done."));
    emit(delta("Block C starts"));
    expect(hook.result.current.streaming).toBe("");
    await act(async () => void vi.advanceTimersByTime(2000));
    fetchFeed.mockResolvedValue(feedOf([text("a"), { kind: "text", id: "b", text: "Block B done." }], {}, { running: true }));
    emit(updated());
    await act(async () => {});
    expect(hook.result.current.streaming).toBe("Block C starts");
    emit(delta(" and goes on"));
    expect(hook.result.current.streaming).toBe("Block C starts and goes on");
  });

  it("keeps the hold through a later refetch that lands nothing", async () => {
    const { fetchFeed, hook } = await mount();
    open(false);
    await act(async () => {});
    emit(delta("text"));
    await act(async () => void vi.advanceTimersByTime(2000));
    fetchFeed.mockResolvedValue(running("a"));
    emit(updated());
    await act(async () => {});
    expect(hook.result.current.streaming).toBe("");
  });

  it("ends the hold, with an empty bubble, on a refetch that finds the session not running", async () => {
    const { fetchFeed, hook } = await mount();
    open(false);
    await act(async () => {});
    emit(delta("text"));
    await act(async () => void vi.advanceTimersByTime(2000));
    fetchFeed.mockResolvedValue(feedOf([text("a")], {}, { running: false }));
    emit(updated());
    await act(async () => {});
    expect(hook.result.current.streaming).toBe("");
    emit(delta("Next turn"));
    expect(hook.result.current.streaming).toBe("Next turn");
  });
});

// docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md: on the paired phone, the page's first open holds a
// reply being written too, while the session runs.
describe("useSessionFeedLive, the phone app's first open", () => {
  const open = (first: boolean) => act(() => openListeners.forEach((l) => (l as (o: { first: boolean }) => void)({ first })));
  const delta = (t: string): HiveEvent => ({ type: "session.delta", cardId: "c1", sessionId: "s1", text: t });
  const phone = ({ children }: { children: ReactNode }) => (
    <RemoteContext.Provider value={{ remote: true, mockupKey: null }}>{children}</RemoteContext.Provider>
  );
  async function mountOnPhone(first = feedOf([text("a")], {}, { running: true })) {
    const fetchFeed = vi.spyOn(api, "sessionFeed").mockResolvedValue(first);
    const hook = renderHook(() => useSessionFeedLive("c1", "s1"), { wrapper: phone });
    await act(async () => {});
    return { fetchFeed, hook };
  }

  it("holds at the page's first open while the session runs, then shows the next block from its start", async () => {
    const { fetchFeed, hook } = await mountOnPhone();
    open(true);
    await act(async () => {});
    emit(delta("Block B done."));
    emit(delta("Block C starts"));
    expect(hook.result.current.streaming).toBe("");
    await act(async () => void vi.advanceTimersByTime(2000));
    fetchFeed.mockResolvedValue(feedOf([text("a"), { kind: "text", id: "b", text: "Block B done." }], {}, { running: true }));
    emit(updated());
    await act(async () => {});
    expect(hook.result.current.streaming).toBe("Block C starts");
  });

  it("holds nothing once the first open's refetch finds the session not running", async () => {
    const { hook } = await mountOnPhone(feedOf([text("a")], {}, { running: false }));
    open(true);
    await act(async () => {});
    emit(delta("A new turn"));
    expect(hook.result.current.streaming).toBe("A new turn");
  });

  it("never holds at the page's first open on the desktop, even while the session runs", async () => {
    vi.spyOn(api, "sessionFeed").mockResolvedValue(feedOf([text("a")], {}, { running: true }));
    const hook = renderHook(() => useSessionFeedLive("c1", "s1"));
    await act(async () => {});
    open(true);
    await act(async () => {});
    emit(delta("Typing"));
    expect(hook.result.current.streaming).toBe("Typing");
  });
});
