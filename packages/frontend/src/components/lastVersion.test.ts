// The viewer's memory of the version shown last per card
// (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md, Which version shows).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAST_VERSION_KEY, lastVersion, rememberVersion } from "./lastVersion";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("lastVersion", () => {
  it("is null with nothing remembered", () => {
    expect(lastVersion("c1")).toBeNull();
  });

  it("keeps one folder per card, and leaves the other cards' as they were", () => {
    rememberVersion("c1", "a-slider");
    rememberVersion("c2", "b-field");
    rememberVersion("c1", "c-stepper");
    expect(lastVersion("c1")).toBe("c-stepper");
    expect(lastVersion("c2")).toBe("b-field");
    expect(JSON.parse(localStorage.getItem(LAST_VERSION_KEY)!)).toEqual({ c1: "c-stepper", c2: "b-field" });
  });

  it("reads broken JSON, a non-object and a non-string value as none", () => {
    localStorage.setItem(LAST_VERSION_KEY, "{not json");
    expect(lastVersion("c1")).toBeNull();
    localStorage.setItem(LAST_VERSION_KEY, JSON.stringify(["a"]));
    expect(lastVersion("c1")).toBeNull();
    localStorage.setItem(LAST_VERSION_KEY, JSON.stringify("a"));
    expect(lastVersion("c1")).toBeNull();
    localStorage.setItem(LAST_VERSION_KEY, JSON.stringify({ c1: 3, c2: "b" }));
    expect(lastVersion("c1")).toBeNull();
    expect(lastVersion("c2")).toBe("b");
  });

  it("writes over a broken value", () => {
    localStorage.setItem(LAST_VERSION_KEY, "{not json");
    rememberVersion("c1", "a");
    expect(lastVersion("c1")).toBe("a");
  });

  it("reads as none when storage throws, and keeps nothing when it refuses a write", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(lastVersion("c1")).toBeNull();
    vi.restoreAllMocks();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(() => rememberVersion("c1", "a")).not.toThrow();
    expect(lastVersion("c1")).toBeNull();
  });
});
