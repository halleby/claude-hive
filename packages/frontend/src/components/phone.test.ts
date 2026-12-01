import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PHONE_QUERY, usePhoneWidth } from "./phone";

afterEach(() => vi.unstubAllGlobals());

/** A matchMedia stand-in whose answer the test changes. */
function stubMatchMedia(initial: boolean) {
  const listeners = new Set<() => void>();
  const list = {
    matches: initial,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  };
  const matchMedia = vi.fn(() => list);
  vi.stubGlobal("matchMedia", matchMedia);
  return {
    matchMedia,
    set(next: boolean) {
      list.matches = next;
      listeners.forEach((l) => l());
    },
    listeners,
  };
}

describe("usePhoneWidth", () => {
  it("asks for the 40rem query", () => {
    expect(PHONE_QUERY).toBe("(max-width: 40rem)");
    const stub = stubMatchMedia(true);
    renderHook(() => usePhoneWidth());
    expect(stub.matchMedia).toHaveBeenCalledWith(PHONE_QUERY);
  });

  it("is false where matchMedia is missing", () => {
    vi.stubGlobal("matchMedia", undefined);
    const { result } = renderHook(() => usePhoneWidth());
    expect(result.current).toBe(false);
  });

  it("follows the window as it crosses the breakpoint, and stops listening on unmount", () => {
    const stub = stubMatchMedia(false);
    const { result, unmount } = renderHook(() => usePhoneWidth());
    expect(result.current).toBe(false);
    act(() => stub.set(true));
    expect(result.current).toBe(true);
    act(() => stub.set(false));
    expect(result.current).toBe(false);
    unmount();
    expect(stub.listeners.size).toBe(0);
  });
});
