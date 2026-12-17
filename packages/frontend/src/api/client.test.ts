// The REST client's read limit (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, Can't reach the
// hive): the gate's first read gives up after 4 s, since a connection to the Meshnet address with Meshnet off hangs.
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, HttpError, NO_ANSWER, NoAnswerError } from "./client";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A fetch that never answers until its signal aborts, as a connection that hangs. */
function hangingFetch() {
  return vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")));
  }));
}

describe("api.pairStatus", () => {
  it("gives up after its timeout, throwing as a fetch with no answer does", async () => {
    vi.useFakeTimers();
    const fetch = hangingFetch();
    vi.stubGlobal("fetch", fetch);
    const read = api.pairStatus({ timeoutMs: 4000 });
    const failed = expect(read).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(3999);
    expect(fetch.mock.calls[0]![1]!.signal!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await failed;
    // A read that timed out says the hive's own words, as a fetch with no answer does.
    const err = await read.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NoAnswerError);
    expect((err as Error).message).toBe(NO_ANSWER);
    expect((err as Error).cause).toMatchObject({ name: "AbortError" });
  });

  it("sends no signal without a timeout, and answers as before", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ remote: false, paired: false, signedOut: false })));
    vi.stubGlobal("fetch", fetch);
    expect(await api.pairStatus()).toEqual({ remote: false, paired: false, signedOut: false });
    expect(fetch).toHaveBeenCalledWith("/api/pair", { method: "GET", headers: undefined, body: undefined });
  });
});

// The hive's own words for a request with no answer (docs/specs/2026-12-16-say-the-hive-isn-t-answering-instead-of.md).
describe("a request with no answer", () => {
  it("says the hive isn't answering, never the browser's \"Failed to fetch\", and isn't an HttpError", async () => {
    const failure = new TypeError("Failed to fetch");
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(failure)));
    const err = await api.startRestart().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NoAnswerError);
    expect(err).not.toBeInstanceOf(HttpError);
    expect((err as Error).message).toBe("The hive isn't answering. It may be starting.");
    expect((err as Error).message).toBe(NO_ANSWER);
    expect((err as Error).cause).toBe(failure);
  });

  it("says the same when the answer breaks off before its body is read", async () => {
    const failure = new TypeError("network error");
    const res = new Response("{}");
    vi.spyOn(res, "text").mockRejectedValue(failure);
    vi.stubGlobal("fetch", vi.fn(async () => res));
    const err = await api.board().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NoAnswerError);
    expect((err as Error).cause).toBe(failure);
  });

  it("leaves an answer with an error status as the hive's own HttpError", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Something broke" }), { status: 500 })));
    const err = await api.board().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err).not.toBeInstanceOf(NoAnswerError);
    expect((err as HttpError).message).toBe("Something broke");
    expect((err as HttpError).status).toBe(500);
  });
});

describe("the phone's routes", () => {
  it("reads, patches, subscribes, unsubscribes and tests under /api/phone", async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    await api.phone();
    await api.patchPhone({ app: "installed" });
    await api.putPhonePush({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "k", auth: "a" } });
    await api.deletePhonePush();
    await api.testPhonePush();
    expect(fetch.mock.calls.map((c) => [c[1]?.method, c[0]])).toEqual([
      ["GET", "/api/phone"], ["PATCH", "/api/phone"], ["PUT", "/api/phone/push"], ["DELETE", "/api/phone/push"],
      ["POST", "/api/phone/test"],
    ]);
  });
});
