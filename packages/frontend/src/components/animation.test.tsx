import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReducedMotion } from "./animation";

const REDUCED = "(prefers-reduced-motion: reduce)";

/** A matchMedia whose reduced-motion query the test switches, firing its change listeners. */
function fakeMotion(reduced: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const query = {
    matches: reduced,
    media: REDUCED,
    addEventListener: (_type: string, l: (event: MediaQueryListEvent) => void) => listeners.add(l),
    removeEventListener: (_type: string, l: (event: MediaQueryListEvent) => void) => listeners.delete(l),
  };
  Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: vi.fn(() => query) });
  return {
    listeners,
    set(next: boolean) {
      query.matches = next;
      act(() => listeners.forEach((l) => l({ matches: next, media: REDUCED } as MediaQueryListEvent)));
    },
  };
}

function noSystem() {
  delete (window as { matchMedia?: unknown }).matchMedia;
}

beforeEach(() => {
  noSystem();
});
afterEach(() => {
  vi.restoreAllMocks();
  noSystem();
});

describe("useReducedMotion", () => {
  it("is false without matchMedia", () => {
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
  });

  it("starts from the query and follows its change events", () => {
    const motion = fakeMotion(true);
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(true);
    motion.set(false);
    expect(result.current).toBe(false);
    motion.set(true);
    expect(result.current).toBe(true);
  });

  it("removes its listener on unmount", () => {
    const motion = fakeMotion(false);
    const { unmount } = renderHook(() => useReducedMotion());
    expect(motion.listeners.size).toBe(1);
    unmount();
    expect(motion.listeners.size).toBe(0);
  });
});
