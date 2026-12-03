// The phone's Settings panel that says what the hive is on this phone
// (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md, The phone's Settings).
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stopPhoneApp } from "../phoneApp";
import { PhoneAppPanel } from "./PhoneAppPanel";

type Kind = "app" | "shortcut" | "tab";
const WEBAPP = [{ platform: "webapp", url: "https://100.74.12.9:4317/manifest.webmanifest" }];
const NOTE =
  "While the app is open, Chrome may add a notification of its own: “Tap to copy the URL for this app”. It's Chrome's, not the hive's. To hide it, touch and hold it in the shade, tap the gear, and turn off just that kind.";
const TAB_NOW = "You're in a Chrome tab now: open Claude Hive from your home screen.";

function listing(read: () => Promise<unknown[]>) {
  Object.defineProperty(navigator, "getInstalledRelatedApps", { value: vi.fn(read), configurable: true, writable: true });
}

function standalone(on: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: on && query === "(display-mode: standalone)",
      addEventListener() {},
      removeEventListener() {},
    }),
  });
}

/** A real app is listed; a shortcut is standalone with nothing listed; a tab is neither. */
function as(kind: Kind, isStandalone = kind !== "tab") {
  listing(async () => (kind === "app" ? WEBAPP : []));
  standalone(isStandalone);
}

/** Normalised text, so a paragraph wrapped in the source matches the spec's one line. */
const text = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

afterEach(() => {
  stopPhoneApp();
  Reflect.deleteProperty(navigator, "getInstalledRelatedApps");
  Reflect.deleteProperty(navigator, "clipboard");
  Reflect.deleteProperty(window, "matchMedia");
  Reflect.deleteProperty(document, "visibilityState");
  vi.restoreAllMocks();
});

describe("PhoneAppPanel", () => {
  it("renders nothing until the first answer", async () => {
    let answer: (apps: unknown[]) => void = () => {};
    listing(() => new Promise((resolve) => (answer = resolve)));
    standalone(true);
    const { container } = render(<PhoneAppPanel />);
    expect(container).toBeEmptyDOMElement();
    await act(async () => answer([]));
    expect(screen.getByRole("heading", { name: "Claude Hive is a Chrome shortcut, not an app" })).toBeInTheDocument();
  });

  it("a shortcut: filed under Chrome, the note, the Sites line, then Try installing it as an app with five steps", async () => {
    as("shortcut");
    render(<PhoneAppPanel />);
    const panel = (await screen.findByRole("heading", { name: "Claude Hive is a Chrome shortcut, not an app" })).closest("section")!;
    const paragraphs = [...panel.querySelectorAll("p")].map(text);
    expect(paragraphs).toEqual([
      "Chrome put the hive on your home screen as a shortcut, so Android files the hive's notifications under Chrome.",
      NOTE,
      "Leave Chrome's Sites notifications on, since the hive's own come through them.",
      "Chrome makes a real app only when Google builds one for this address, and it may not.",
    ]);
    expect(within(panel).getByRole("heading", { name: "Try installing it as an app" })).toBeInTheDocument();
    const steps = within(panel.querySelector("ol")!).getAllByRole("listitem");
    expect(steps.map((li) => text(li))).toEqual([
      "Touch and hold Claude Hive on the home screen, and remove it. The pairing stays, since it lives in Chrome.",
      `In Chrome, open ${window.location.origin}. Copy the address`,
      "Tap ⋮ › Install app, or ⋮ › Add to home screen › Install. Not Create shortcut.",
      "Wait for Chrome to say Claude Hive is installed. Google builds the app, so the phone needs the internet for this.",
      "Open Claude Hive from the home screen. This panel then says which one you got. If it's still a shortcut, Chrome or Google wouldn't make an app for this address, and the shortcut keeps working as it does now.",
    ]);
    expect(steps[1]!.querySelector("code")?.textContent).toBe(window.location.origin);
    expect(within(steps[1]!).getByRole("button", { name: "Copy the address" })).toBeInTheDocument();
  });

  it("a real app in its own window: Settings › Apps and the note, with no tab line", async () => {
    as("app");
    render(<PhoneAppPanel />);
    const panel = (await screen.findByRole("heading", { name: "Claude Hive is installed as an app" })).closest("section")!;
    expect([...panel.querySelectorAll("p")].map(text)).toEqual([
      "Android lists it in Settings › Apps, and its notifications say Claude Hive.",
      NOTE,
    ]);
    expect(panel.querySelector("ol")).toBeNull();
  });

  it("a real app opened in a Chrome tab adds the tab line before the note", async () => {
    as("app", false);
    render(<PhoneAppPanel />);
    const panel = (await screen.findByRole("heading", { name: "Claude Hive is installed as an app" })).closest("section")!;
    expect([...panel.querySelectorAll("p")].map(text)).toEqual([
      "Android lists it in Settings › Apps, and its notifications say Claude Hive.",
      TAB_NOW,
      NOTE,
    ]);
  });

  it("a tab with no app: how to install it, and never the note", async () => {
    as("tab");
    render(<PhoneAppPanel />);
    const panel = (await screen.findByRole("heading", { name: "Claude Hive is open in Chrome" })).closest("section")!;
    expect([...panel.querySelectorAll("p")].map(text)).toEqual([
      "Install it as an app with ☰ › Install as an app, or Chrome's ⋮ › Install app. Add to home screen › Create shortcut makes only a shortcut.",
    ]);
    expect(screen.queryByText(/Tap to copy the URL for this app/)).toBeNull();
  });

  it("turns from the shortcut panel into the app panel when the page comes back to the front, with no reload", async () => {
    as("shortcut");
    render(<PhoneAppPanel />);
    await screen.findByRole("heading", { name: "Claude Hive is a Chrome shortcut, not an app" });
    listing(async () => WEBAPP);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await screen.findByRole("heading", { name: "Claude Hive is installed as an app" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Try installing it as an app" })).toBeNull();
  });

  it("Copy the address writes the origin and says Copied", async () => {
    as("shortcut");
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<PhoneAppPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Copy the address" }));
    expect(writeText).toHaveBeenCalledWith(window.location.origin);
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("with no clipboard, or a refused write, it says Couldn't copy and the address stays on screen", async () => {
    as("shortcut");
    render(<PhoneAppPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Copy the address" }));
    expect(await screen.findByRole("button", { name: "Couldn't copy" })).toBeInTheDocument();
    expect(screen.getByText(window.location.origin).tagName).toBe("CODE");

    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn(() => Promise.reject(new Error("denied"))) },
      configurable: true,
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Copy the address" })).toBeInTheDocument(), {
      timeout: 3000,
    });
    fireEvent.click(screen.getByRole("button", { name: "Copy the address" }));
    expect(await screen.findByRole("button", { name: "Couldn't copy" })).toBeInTheDocument();
    expect(screen.getByText(window.location.origin).tagName).toBe("CODE");
  });
});
