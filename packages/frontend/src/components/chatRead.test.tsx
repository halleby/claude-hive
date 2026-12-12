// docs/changelog/2026-12-12-project-chat-unread-replies.md: a chat's reply is read once the chat is in front of you.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { useReadWhileInView } from "./chatRead";

let focused = true;
let visibility: DocumentVisibilityState = "visible";

beforeEach(() => {
  focused = true;
  visibility = "visible";
  vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  vi.spyOn(api, "readChat").mockResolvedValue({});
});
afterEach(() => vi.restoreAllMocks());

describe("useReadWhileInView", () => {
  it("reads an unread chat at once while the page is in front, and only once", () => {
    const { rerender } = renderHook(({ unread }) => useReadWhileInView("c1", unread), { initialProps: { unread: true } });
    expect(api.readChat).toHaveBeenCalledWith("c1");
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(api.readChat).toHaveBeenCalledTimes(1);
    rerender({ unread: false });
    expect(api.readChat).toHaveBeenCalledTimes(1);
  });

  it("waits while the window is in the background, and reads once it's back in front", () => {
    focused = false;
    renderHook(() => useReadWhileInView("c1", true));
    expect(api.readChat).not.toHaveBeenCalled();
    focused = true;
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(api.readChat).toHaveBeenCalledWith("c1");
  });

  it("waits while the tab is hidden, and reads once it's visible", () => {
    visibility = "hidden";
    renderHook(() => useReadWhileInView("c1", true));
    expect(api.readChat).not.toHaveBeenCalled();
    visibility = "visible";
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(api.readChat).toHaveBeenCalledTimes(1);
  });

  it("reads nothing for a chat with nothing unread, or no chat", () => {
    renderHook(() => useReadWhileInView("c1", false));
    renderHook(() => useReadWhileInView(undefined, true));
    expect(api.readChat).not.toHaveBeenCalled();
  });

  it("asks again on the next focus after a failed read", async () => {
    vi.mocked(api.readChat).mockRejectedValueOnce(new Error("offline"));
    renderHook(() => useReadWhileInView("c1", true));
    await act(async () => {});
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(api.readChat).toHaveBeenCalledTimes(2);
  });
});
