import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { startPhoneApp, stopPhoneApp, useInstallOffer } from "./phoneApp";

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

  it("reports installed while display-mode standalone matches", () => {
    installWorker();
    setGlobal("matchMedia", (query: string) => ({
      matches: query === "(display-mode: standalone)",
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    window.matchMedia = globalThis.matchMedia;
    startPhoneApp(vi.fn());
    expect(patch).toHaveBeenCalledWith({ app: "installed", permission: "default" });
  });

  it("reports again as installed on appinstalled, and drops the held offer", () => {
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
    expect(patch).toHaveBeenCalledWith({ app: "installed", permission: "default" });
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
