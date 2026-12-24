// Signing out one paired phone (docs/changelog/2026-12-23-sign-out-one-phone.md), over a real Meshnet listener.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SIGNED_OUT_STATUS } from "./notifications/phones";
import { NOT_PAIRED, PHONE_GONE } from "./remote/access";
import { openPhoneStream, startHarness, type Harness } from "./remote/harness";

describe("Sign out on one phone", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness({ remoteOn: true });
  });
  afterEach(() => h.close());

  const idOf = (cookie: string) => cookie.split(".")[0]!;
  const last = (sub: Parameters<Harness["pushService"]["opened"]>[0]) =>
    h.pushService.opened(sub).filter((o) => o.payload.type === "status" && o.payload.status === SIGNED_OUT_STATUS);

  it("ends that phone's session, stream, key and subscription at once, and leaves the other phone's", async () => {
    const gone = await h.pairSubscribedPhone();
    const kept = await h.pairSubscribedPhone();
    const goneStream = await openPhoneStream(h, gone.cookie);
    const keptStream = await openPhoneStream(h, kept.cookie);
    const r = await h.local("DELETE", `/api/remote/phones/${idOf(gone.cookie)}`);
    expect(r.status).toBe(200);
    expect(r.body.phones.map((p: { id: string }) => p.id)).toEqual([idOf(kept.cookie)]);
    await goneStream.ended;

    const after = await h.phone("GET", "/api/for-you", { cookie: gone.cookie });
    expect(after.status).toBe(401);
    expect(after.body).toEqual({ error: NOT_PAIRED, paired: false, signedOut: true });
    expect((await h.phone("GET", `/api/m/${gone.mockupKey}/cards/${h.card.id}/mockup/style.css`)).status).toBe(401);
    expect(h.db.phone(idOf(gone.cookie))).toBeUndefined();

    expect(keptStream.open()).toBe(true);
    expect((await h.phone("GET", "/api/for-you", { cookie: kept.cookie })).status).toBe(200);
    expect((await h.phone("GET", `/api/m/${kept.mockupKey}/cards/${h.card.id}/mockup/style.css`)).status).toBe(200);
    expect(h.db.phone(idOf(kept.cookie))!.push).toBeDefined();
    await h.phones.idle();
    expect(last(gone.sub)).toHaveLength(1);
    expect(last(kept.sub)).toHaveLength(0);
  });

  it("leaves an open offer, so the next phone can still pair", async () => {
    const { cookie } = await h.pairPhone();
    const code = h.remote.openPairing().pairing!.link.split("/pair/")[1]!;
    await h.local("DELETE", `/api/remote/phones/${idOf(cookie)}`);
    expect((await h.phone("POST", "/api/pair", { json: { code } })).status).toBe(200);
  });

  it("answers 404 for a phone that's already gone", async () => {
    const r = await h.local("DELETE", "/api/remote/phones/nobody");
    expect(r.status).toBe(404);
    expect(r.body.error).toBe(PHONE_GONE);
  });

  it("is the desktop's alone: a phone can sign out neither another nor itself", async () => {
    const one = await h.pairPhone();
    const two = await h.pairPhone();
    for (const id of [idOf(one.cookie), idOf(two.cookie)]) {
      expect((await h.phone("DELETE", `/api/remote/phones/${id}`, { cookie: one.cookie })).status).toBe(403);
    }
    expect(h.db.listPhones()).toHaveLength(2);
  });
});
