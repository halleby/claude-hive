// A hands-off lane's chat with nothing to draw gives its column up on a wide window (Card.module.css, data-no-chat).
import { describe, expect, it } from "vitest";
import type { CardDetail } from "@hive/shared";
import type { CardLive } from "../components/cardState";
import { emptyChat } from "./Card";

const live = (detail: Partial<CardDetail>, over: Partial<CardLive> = {}): CardLive =>
  ({
    detail: { lane: "ship", chat: [], turnRunning: false, waiting: null, paused: null, ...detail } as CardDetail,
    streaming: "",
    activity: null,
    activityWait: false,
    ...over,
  }) as CardLive;

describe("emptyChat", () => {
  it("is true in a lane with no reply box, with nothing said and nothing running", () => {
    for (const lane of ["plan", "build", "check", "ship"] as const) expect(emptyChat(live({ lane }))).toBe(true);
  });

  it("is false once a line is said, a turn runs, or the session streams or shows its activity", () => {
    expect(emptyChat(live({ chat: [{ kind: "message", from: "hive", text: "Main was already in." }] as CardDetail["chat"] }))).toBe(false);
    expect(emptyChat(live({ turnRunning: true }))).toBe(false);
    expect(emptyChat(live({}, { streaming: "Reading" }))).toBe(false);
    expect(emptyChat(live({}, { activity: "Reading the plan" }))).toBe(false);
  });

  it("is false where you write: the talk lanes' reply box and Try it's feedback form", () => {
    for (const lane of ["refine", "mockup", "spec", "tryit"] as const) expect(emptyChat(live({ lane }))).toBe(false);
  });

  it("is false while the card waits or is paused, since the chat says so", () => {
    expect(emptyChat(live({ waiting: { kind: "restart" } as CardDetail["waiting"] }))).toBe(false);
    expect(emptyChat(live({ paused: { since: "2027-01-01T10:00:00Z" } as CardDetail["paused"] }))).toBe(false);
  });
});
