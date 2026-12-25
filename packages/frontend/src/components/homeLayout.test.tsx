// Settings' Home, List or One at a time (docs/changelog/2026-12-25-home-that-leads.md).
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOME_LAYOUT_KEY, resetHomeLayoutForTests, useHomeLayout } from "./homeLayout";

beforeEach(() => {
  localStorage.clear();
  resetHomeLayoutForTests();
});
afterEach(() => vi.restoreAllMocks());

describe("Home's layout", () => {
  it("is the list until you pick, and an unknown value is the list", () => {
    localStorage.setItem(HOME_LAYOUT_KEY, "grid");
    expect(renderHook(() => useHomeLayout()).result.current.layout).toBe("list");
  });

  it("keeps the pick in this browser, for every reader", () => {
    const one = renderHook(() => useHomeLayout());
    const two = renderHook(() => useHomeLayout());
    act(() => one.result.current.setLayout("one"));
    expect(two.result.current.layout).toBe("one");
    expect(localStorage.getItem(HOME_LAYOUT_KEY)).toBe("one");
  });

  it("still switches for this visit when storage refuses", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    const { result } = renderHook(() => useHomeLayout());
    act(() => result.current.setLayout("one"));
    expect(result.current.layout).toBe("one");
  });
});
