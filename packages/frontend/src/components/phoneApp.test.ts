import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { APP_KIND_CAP_MS, appKind, startPhoneApp, stopPhoneApp, useAppKind, useInstallOffer } from "./phoneApp";

interface FakeWorker {
  register: ReturnType<typeof vi.fn>;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
}

function installWorker(): FakeWorker {
  const worker: FakeWorker = {
    register: vi.fn(async () => ({})),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  Object.defineProperty(navigator, "serviceWorker", { value: worker, configurable: true });
  return worker;
}

function setGlobal(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

let patch: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  patch = vi.spyOn(api, "patchPhone").mockResolvedValue({} as never);
  setGlobal("Notification", { permission: "default" });
});

afterEach(() => {
  stopPhoneApp();
  vi.restoreAllMocks();
  document.head.innerHTML = "";
  document.documentElement.removeAttribute("style");
  delete document.documentElement.dataset.theme;
  Reflect.deleteProperty(navigator, "serviceWorker");
  Reflect.deleteProperty(globalThis, "Notification");
  Reflect.deleteProperty(window, "matchMedia");
});

describe("phoneApp", () => {
  it("does nothing until it's started: no manifest link, no worker, no report", () => {
    const worker = installWorker();
    expect(document.querySelector('link[rel="manifest"]')).toBeNull();
    expect(worker.register).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });

  it("started once paired: adds the manifest link once, registers /sw.js and reports the app and permission", () => {
    const worker = installWorker();
    startPhoneApp(vi.fn());
    startPhoneApp(vi.fn());
    expect(document.querySelectorAll('link[rel="manifest"]')).toHaveLength(1);
    expect(document.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe("/manifest.webmanifest");
    expect(worker.register).toHaveBeenCalledTimes(1);
    expect(worker.register).toHaveBeenCalledWith("/sw.js");
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith({ app: "browser", permission: "default" });
  });

  it("reports shortcut while display-mode standalone matches and no real app is listed", () => {
    installWorker();
    setGlobal("matchMedia", (query: string) => ({
      matches: query === "(display-mode: standalone)",
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    window.matchMedia = globalThis.matchMedia;
    startPhoneApp(vi.fn());
    expect(patch).toHaveBeenCalledWith({ app: "shortcut", permission: "default" });
  });

  it("reports again on appinstalled as what the read gives, browser in a tab, and drops the held offer", () => {
    installWorker();
    startPhoneApp(vi.fn());
    patch.mockClear();
    const { result } = renderHook(() => useInstallOffer());
    act(() => {
      window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt: vi.fn() }));
    });
    expect(result.current.canInstall).toBe(true);
    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    expect(patch).toHaveBeenCalledWith({ app: "browser", permission: "default" });
    expect(result.current.canInstall).toBe(false);
  });

  it("holds beforeinstallprompt without cancelling it, and install() calls prompt() once", async () => {
    installWorker();
    startPhoneApp(vi.fn());
    const { result } = renderHook(() => useInstallOffer());
    expect(result.current.canInstall).toBe(false);
    const prompt = vi.fn(async () => ({ outcome: "accepted" }));
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(result.current.canInstall).toBe(true);
    await act(async () => {
      await result.current.install();
    });
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(result.current.canInstall).toBe(false);
    await act(async () => {
      await result.current.install();
    });
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it("sets theme-color from --color-page and again when the theme changes", async () => {
    installWorker();
    document.documentElement.style.setProperty("--color-page", "#eef1f5");
    startPhoneApp(vi.fn());
    const meta = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
    expect(meta().content).toBe("#eef1f5");
    document.documentElement.style.setProperty("--color-page", "#101214");
    document.documentElement.dataset.theme = "dark";
    await vi.waitFor(() => expect(meta().content).toBe("#101214"));
  });

  it("navigates in place on a worker { open } message, and ignores other messages", () => {
    const worker = installWorker();
    const navigate = vi.fn();
    startPhoneApp(navigate);
    const onMessage = worker.addEventListener.mock.calls.find((c) => c[0] === "message")![1] as (e: unknown) => void;
    onMessage({ data: { open: "/cards/c1" } });
    onMessage({ data: { other: true } });
    onMessage({ data: { open: "https://elsewhere.example" } });
    onMessage({ data: null });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/cards/c1");
  });

  it("runs without throwing in a browser with no service worker or Notification", () => {
    Reflect.deleteProperty(globalThis, "Notification");
    expect(() => startPhoneApp(vi.fn())).not.toThrow();
    expect(document.querySelector('link[rel="manifest"]')).not.toBeNull();
    expect(patch).toHaveBeenCalledWith({ app: "browser" });
  });

  it("a failed report or registration doesn't surface", async () => {
    const worker = installWorker();
    worker.register.mockRejectedValue(new Error("no"));
    patch.mockRejectedValue(new Error("down"));
    expect(() => startPhoneApp(vi.fn())).not.toThrow();
    await Promise.resolve();
  });
});

// ---- what the hive is on this phone (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md) ----

describe("appKind and useAppKind", () => {
  type Related = Array<{ platform: string; url?: string; id?: string }>;
  const WEBAPP: Related = [{ platform: "webapp", url: "https://100.74.12.9:4317/manifest.webmanifest" }];

  /** Chrome's related-apps read, answering `apps`; replaced by the next call. */
  function listing(apps: Related | (() => Promise<Related>)) {
    const read = vi.fn(typeof apps === "function" ? apps : async () => apps);
    Object.defineProperty(navigator, "getInstalledRelatedApps", { value: read, configurable: true, writable: true });
    return read;
  }

  function standalone(on: boolean) {
    setGlobal("matchMedia", (query: string) => ({
      matches: on && query === "(display-mode: standalone)",
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  }

  function visible(state: "visible" | "hidden") {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, "getInstalledRelatedApps");
    Reflect.deleteProperty(document, "visibilityState");
  });

  it("is app whenever a webapp entry is listed, standalone or not", async () => {
    listing(WEBAPP);
    standalone(true);
    await expect(appKind()).resolves.toBe("app");
    standalone(false);
    await expect(appKind()).resolves.toBe("app");
    listing([{ platform: "play", id: "com.example" }, ...WEBAPP]);
    await expect(appKind()).resolves.toBe("app");
  });

  it("is shortcut when standalone with nothing listed, and tab when not standalone", async () => {
    listing([]);
    standalone(true);
    await expect(appKind()).resolves.toBe("shortcut");
    standalone(false);
    await expect(appKind()).resolves.toBe("tab");
    listing([{ platform: "play", id: "com.example" }]);
    standalone(true);
    await expect(appKind()).resolves.toBe("shortcut");
  });

  it("without the API: shortcut when standalone, tab otherwise", async () => {
    standalone(true);
    await expect(appKind()).resolves.toBe("shortcut");
    standalone(false);
    await expect(appKind()).resolves.toBe("tab");
  });

  it("falls back when the read rejects or throws", async () => {
    standalone(true);
    listing(() => Promise.reject(new Error("no")));
    await expect(appKind()).resolves.toBe("shortcut");
    listing(() => {
      throw new Error("no");
    });
    await expect(appKind()).resolves.toBe("shortcut");
    standalone(false);
    await expect(appKind()).resolves.toBe("tab");
  });

  it("falls back when the read hangs past 3 s", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    standalone(true);
    listing(() => new Promise<Related>(() => {}));
    let answer: string | null = null;
    void appKind().then((k) => (answer = k));
    await vi.advanceTimersByTimeAsync(APP_KIND_CAP_MS - 1);
    expect(answer).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toBe("shortcut");
  });

  it("start reports shortcut, browser or installed from the read, each with the permission", async () => {
    installWorker();
    listing([]);
    standalone(true);
    startPhoneApp(vi.fn());
    await vi.waitFor(() => expect(patch).toHaveBeenCalledWith({ app: "shortcut", permission: "default" }));
    stopPhoneApp();
    patch.mockClear();

    standalone(false);
    startPhoneApp(vi.fn());
    await vi.waitFor(() => expect(patch).toHaveBeenCalledWith({ app: "browser", permission: "default" }));
    stopPhoneApp();
    patch.mockClear();

    listing(WEBAPP);
    setGlobal("Notification", { permission: "granted" });
    startPhoneApp(vi.fn());
    await vi.waitFor(() => expect(patch).toHaveBeenCalledWith({ app: "installed", permission: "granted" }));
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it("without the API, start reports a standalone page as shortcut before it returns", () => {
    installWorker();
    standalone(true);
    startPhoneApp(vi.fn());
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith({ app: "shortcut", permission: "default" });
  });

  it("re-reads when the page comes back to the front, and reports once when the kind changed", async () => {
    installWorker();
    listing([]);
    standalone(true);
    startPhoneApp(vi.fn());
    await vi.waitFor(() => expect(patch).toHaveBeenCalledWith({ app: "shortcut", permission: "default" }));
    patch.mockClear();

    // Reinstalled as a real app while the page was away.
    const read = listing(WEBAPP);
    visible("hidden");
    expect(read).not.toHaveBeenCalled();
    visible("visible");
    await vi.waitFor(() => expect(patch).toHaveBeenCalledWith({ app: "installed", permission: "default" }));
    expect(patch).toHaveBeenCalledTimes(1);

    // Back again with nothing changed: read, and not reported.
    visible("visible");
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it("appinstalled in a tab reports browser, since Google hasn't built the app yet", async () => {
    installWorker();
    listing([]);
    startPhoneApp(vi.fn());
    await vi.waitFor(() => expect(patch).toHaveBeenCalledWith({ app: "browser", permission: "default" }));
    patch.mockClear();
    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    await vi.waitFor(() => expect(patch).toHaveBeenCalledWith({ app: "browser", permission: "default" }));
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it("useAppKind is null until the first answer, then the kind, and follows a reinstall without a reload", async () => {
    let answer: (apps: Related) => void = () => {};
    listing(() => new Promise<Related>((resolve) => (answer = resolve)));
    standalone(true);
    const { result, unmount } = renderHook(() => useAppKind());
    expect(result.current).toBeNull();
    await act(async () => answer([]));
    expect(result.current).toBe("shortcut");

    listing(WEBAPP);
    await act(async () => visible("visible"));
    await vi.waitFor(() => expect(result.current).toBe("app"));
    // The hook alone reads; only the started app side reports.
    expect(patch).not.toHaveBeenCalled();

    unmount();
    const read = listing([]);
    visible("visible");
    await Promise.resolve();
    expect(read).not.toHaveBeenCalled();
  });

  it("stopPhoneApp forgets the kind and the visibility listener", async () => {
    installWorker();
    standalone(false);
    startPhoneApp(vi.fn());
    const { result } = renderHook(() => useAppKind());
    expect(result.current).toBe("tab");
    act(() => stopPhoneApp());
    expect(result.current).toBeNull();
    const read = listing([]);
    visible("visible");
    await Promise.resolve();
    expect(read).not.toHaveBeenCalled();
  });
});
