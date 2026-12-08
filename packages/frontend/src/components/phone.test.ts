import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isStandalone, PHONE_QUERY, STACKED_QUERY, STANDALONE_QUERY, usePhoneWidth, useStackedWidth, useStandalone } from "./phone";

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

describe("useStackedWidth (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md)", () => {
  it("asks for the 60rem query", () => {
    expect(STACKED_QUERY).toBe("(max-width: 60rem)");
    const stub = stubMatchMedia(true);
    const { result } = renderHook(() => useStackedWidth());
    expect(stub.matchMedia).toHaveBeenCalledWith(STACKED_QUERY);
    expect(result.current).toBe(true);
  });

  it("is false where matchMedia is missing", () => {
    vi.stubGlobal("matchMedia", undefined);
    const { result } = renderHook(() => useStackedWidth());
    expect(result.current).toBe(false);
  });

  it("follows the window as it crosses 60rem, and stops listening on unmount", () => {
    const stub = stubMatchMedia(false);
    const { result, unmount } = renderHook(() => useStackedWidth());
    act(() => stub.set(true));
    expect(result.current).toBe(true);
    unmount();
    expect(stub.listeners.size).toBe(0);
  });
});

describe("the installed app (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md)", () => {
  it("asks for display-mode standalone", () => {
    expect(STANDALONE_QUERY).toBe("(display-mode: standalone)");
    const stub = stubMatchMedia(true);
    expect(isStandalone()).toBe(true);
    expect(stub.matchMedia).toHaveBeenCalledWith(STANDALONE_QUERY);
  });

  it("is false where matchMedia is missing", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(isStandalone()).toBe(false);
    const { result } = renderHook(() => useStandalone());
    expect(result.current).toBe(false);
  });

  it("follows the display mode as it changes, and stops listening on unmount", () => {
    const stub = stubMatchMedia(false);
    const { result, unmount } = renderHook(() => useStandalone());
    expect(result.current).toBe(false);
    act(() => stub.set(true));
    expect(result.current).toBe(true);
    unmount();
    expect(stub.listeners.size).toBe(0);
  });
});
