// A paired phone that isn't used for 90 days (docs/changelog/2026-12-23-unused-phones-expire.md), over a real Meshnet
// listener. The last use is set back rather than the clock forward, since the listener's certificate follows the clock.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EXPIRED_STATUS } from "./notifications/phones";
import { NOT_PAIRED, PHONE_EXPIRY_MS } from "./remote/access";
import { openPhoneStream, startHarness, type Harness } from "./remote/harness";

describe("a phone that isn't used for 90 days", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness({ remoteOn: true });
  });
  afterEach(() => h.close());

  const idOf = (cookie: string) => cookie.split(".")[0]!;
  const unusedFor = (cookie: string, ms: number) =>
    h.db.touchPhone(idOf(cookie), new Date(h.clock.now - ms).toISOString());

  it("gets in one second before the 90 days are up, and its 90 days start again", async () => {
    const { cookie } = await h.pairPhone();
    unusedFor(cookie, PHONE_EXPIRY_MS - 1000);
    expect((await h.phone("GET", "/api/for-you", { cookie })).status).toBe(200);
    expect(h.db.phone(idOf(cookie))!.lastSeenAt).toBe(new Date(h.clock.now).toISOString());
  });

  it("is refused everything after that, told why, and not brought back by asking", async () => {
    const { cookie, mockupKey } = await h.pairPhone();
    unusedFor(cookie, PHONE_EXPIRY_MS);
    const lastSeenAt = h.db.phone(idOf(cookie))!.lastSeenAt;
    const status = await h.phone("GET", "/api/pair", { cookie });
    expect(status.body).toEqual({ remote: true, paired: false, signedOut: false, expired: true });
    expect(status.headers["set-cookie"]).toBeUndefined();
    for (const path of ["/api/for-you", "/api/events", "/api/phone"]) {
      const r = await h.phone("GET", path, { cookie });
      expect(r.status, path).toBe(401);
      expect(r.body, path).toEqual({ error: NOT_PAIRED, paired: false, signedOut: false, expired: true });
      expect(r.headers["set-cookie"], path).toBeUndefined();
    }
    expect((await h.phone("GET", `/api/m/${mockupKey}/cards/${h.card.id}/mockup/style.css`)).status).toBe(401);
    expect(h.db.phone(idOf(cookie))!.lastSeenAt).toBe(lastSeenAt);
  });

  it("says nothing of it to a cookie with a wrong secret", async () => {
    const { cookie } = await h.pairPhone();
    unusedFor(cookie, PHONE_EXPIRY_MS);
    const r = await h.phone("GET", "/api/pair", { cookie: `${idOf(cookie)}.${"x".repeat(43)}` });
    expect(r.body).toEqual({ remote: true, paired: false, signedOut: false });
  });

  it("reads as expired in Settings, and a used phone doesn't", async () => {
    const old = await h.pairPhone();
    await h.pairPhone();
    unusedFor(old.cookie, PHONE_EXPIRY_MS);
    const phones = (await h.local("GET", "/api/remote")).body.phones;
    expect(phones.map((p: { expired?: true }) => p.expired)).toEqual([true, undefined]);
  });

  it("ends its open event stream, sends one last status and drops its subscription; the other phone keeps both", async () => {
    const old = await h.pairSubscribedPhone();
    const used = await h.pairSubscribedPhone();
    const oldStream = await openPhoneStream(h, old.cookie);
    const usedStream = await openPhoneStream(h, used.cookie);
    unusedFor(old.cookie, PHONE_EXPIRY_MS);
    await h.remote.check();
    await oldStream.ended;
    await h.phones.idle();
    const last = () => h.pushService.opened(old.sub).filter((o) => o.payload.type === "status" && o.payload.status === EXPIRED_STATUS);
    expect(last()).toHaveLength(1);
    expect(h.db.phone(idOf(old.cookie))!.push).toBeUndefined();
    expect(h.db.phone(idOf(used.cookie))!.push).toBeDefined();
    expect(usedStream.open()).toBe(true);
    expect((await h.phone("GET", "/api/for-you", { cookie: used.cookie })).status).toBe(200);
    // Told once, not at each look.
    await h.remote.check();
    await h.phones.idle();
    expect(last()).toHaveLength(1);
  });

  it("starts the 90 days of a phone with no last use at the hive's next start", async () => {
    const { cookie } = await h.pairPhone();
    h.db.touchPhone(idOf(cookie), "");
    await h.remote.stop();
    await h.remote.start();
    expect(h.db.phone(idOf(cookie))!.lastSeenAt).toBe(new Date(h.clock.now).toISOString());
    expect((await h.phone("GET", "/api/for-you", { cookie })).status).toBe(200);
  });

  it("pairs again with one row, not two, and leaves the other phones", async () => {
    const old = await h.pairPhone();
    const used = await h.pairPhone();
    unusedFor(old.cookie, PHONE_EXPIRY_MS);
    const code = h.remote.openPairing().pairing!.link.split("/pair/")[1]!;
    const r = await h.phone("POST", "/api/pair", { cookie: old.cookie, json: { code } });
    expect(r.status).toBe(200);
    expect(h.db.phone(idOf(old.cookie))).toBeUndefined();
    expect(h.db.phone(idOf(used.cookie))).toBeDefined();
    expect(h.db.listPhones()).toHaveLength(2);
    expect((await h.phone("GET", "/api/pair", { cookie: old.cookie })).body).toEqual({ remote: true, paired: false, signedOut: true });
  });
});
