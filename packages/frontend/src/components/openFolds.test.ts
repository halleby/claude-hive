// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPEN_FOLDS_KEY, resetOpenFoldsForTests, useOpenFolds } from "./openFolds";

const stored = () => JSON.parse(localStorage.getItem(OPEN_FOLDS_KEY) ?? "null");

beforeEach(() => {
  localStorage.clear();
  resetOpenFoldsForTests();
});
afterEach(() => vi.restoreAllMocks());

describe("open folds", () => {
  it("round-trips lane:panel keys", () => {
    const { result } = renderHook(() => useOpenFolds());
    act(() => result.current.toggle("tryit:check"));
    expect(result.current.isOpen("tryit:check")).toBe(true);
    expect(stored()).toEqual(["tryit:check"]);
    resetOpenFoldsForTests();
    const again = renderHook(() => useOpenFolds());
    expect(again.result.current.isOpen("tryit:check")).toBe(true);
    act(() => again.result.current.toggle("tryit:check"));
    expect(again.result.current.isOpen("tryit:check")).toBe(false);
    expect(stored()).toEqual([]);
  });

  it.each([[null], ["{broken"], ['{"a":1}'], ["[1,2]"]])("reads %s as all closed", (raw) => {
    if (raw !== null) localStorage.setItem(OPEN_FOLDS_KEY, raw);
    const { result } = renderHook(() => useOpenFolds());
    expect(result.current.isOpen("tryit:check")).toBe(false);
  });

  it("keeps folds for the visit when storage throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    const { result } = renderHook(() => useOpenFolds());
    act(() => result.current.toggle("build:plan"));
    expect(result.current.isOpen("build:plan")).toBe(true);
  });

  it("keeps each other's writes across two folds on one page", () => {
    const a = renderHook(() => useOpenFolds());
    const b = renderHook(() => useOpenFolds());
    act(() => a.result.current.toggle("tryit:check"));
    act(() => b.result.current.toggle("tryit:build"));
    expect(stored()).toEqual(["tryit:check", "tryit:build"]);
    expect(a.result.current.isOpen("tryit:build")).toBe(true);
  });
});
