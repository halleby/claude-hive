// Presence (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md, Presence): a tab counts only while its event
// stream is open.
import { describe, expect, it, vi } from "vitest";
import { Presence } from "./presence";

describe("presence", () => {
  it("ignores a report for a tab with no stream open", () => {
    const presence = new Presence();
    presence.report("a", true);
    expect(presence.anyInFront()).toBe(false);
    presence.open("a");
    expect(presence.anyInFront()).toBe(false);
    presence.report("a", true);
    expect(presence.anyInFront()).toBe(true);
  });

  it("keeps a tab with two streams until both close", () => {
    const presence = new Presence();
    presence.open("a");
    presence.open("a");
    presence.report("a", true);
    presence.close("a");
    expect(presence.anyInFront()).toBe(true);
    presence.close("a");
    expect(presence.anyInFront()).toBe(false);
    // Gone: a late report doesn't bring it back.
    presence.report("a", true);
    expect(presence.anyInFront()).toBe(false);
  });

  it("stops counting a tab in front once its last stream closes", () => {
    const presence = new Presence();
    presence.open("a");
    presence.open("b");
    presence.report("a", true);
    presence.close("a");
    expect(presence.anyInFront()).toBe(false);
    presence.close("b");
    presence.close("b");
    expect(presence.anyInFront()).toBe(false);
  });

  it("clears a tab that reports it's no longer in front, while another tab can still be", () => {
    const presence = new Presence();
    presence.open("a");
    presence.open("b");
    presence.report("a", true);
    presence.report("b", true);
    presence.report("a", false);
    expect(presence.anyInFront()).toBe(true);
    presence.report("b", false);
    expect(presence.anyInFront()).toBe(false);
  });
});

// A phone's held waits go once no tab is in front (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md).
describe("presence tells when the last tab leaves the front", () => {
  it("fires once when the last tab in front reports it isn't", () => {
    const presence = new Presence();
    const left = vi.fn();
    presence.onLeftFront(left);
    presence.open("a");
    presence.report("a", true);
    presence.report("a", false);
    expect(left).toHaveBeenCalledTimes(1);
    presence.report("a", false);
    expect(left).toHaveBeenCalledTimes(1);
  });

  it("fires when the last tab in front closes its stream", () => {
    const presence = new Presence();
    const left = vi.fn();
    presence.onLeftFront(left);
    presence.open("a");
    presence.open("a");
    presence.report("a", true);
    presence.close("a");
    expect(left).not.toHaveBeenCalled();
    presence.close("a");
    expect(left).toHaveBeenCalledTimes(1);
  });

  it("doesn't fire while another tab stays in front, nor for a tab that was never in front", () => {
    const presence = new Presence();
    const left = vi.fn();
    presence.onLeftFront(left);
    presence.open("a");
    presence.open("b");
    presence.report("a", true);
    presence.report("b", true);
    presence.report("a", false);
    presence.close("a");
    expect(left).not.toHaveBeenCalled();
    presence.open("c");
    presence.close("c");
    expect(left).not.toHaveBeenCalled();
    presence.report("b", false);
    expect(left).toHaveBeenCalledTimes(1);
  });

  it("stops telling a listener that unsubscribed", () => {
    const presence = new Presence();
    const left = vi.fn();
    presence.onLeftFront(left)();
    presence.open("a");
    presence.report("a", true);
    presence.report("a", false);
    expect(left).not.toHaveBeenCalled();
  });
});
