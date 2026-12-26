import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_NOTIFY_TEXTS } from "@hive/shared";
import type {
  HiveEvent,
  NotifyStatus,
  ProjectSummary,
  SettingsResponse,
} from "@hive/shared";

vi.mock("../components/Header", () => ({ Header: () => null }));

const listeners = new Set<(event: HiveEvent) => void>();
vi.mock("../api/events", async () => {
  const { useEffect, useRef } = await import("react");
  return {
    // Both the provider and the page listen, so each registers once and keeps its latest handler.
    useHiveEvents: (handler: (event: HiveEvent) => void) => {
      const ref = useRef(handler);
      ref.current = handler;
      useEffect(() => {
        const l = (event: HiveEvent) => ref.current(event);
        listeners.add(l);
        return () => void listeners.delete(l);
      }, []);
    },
    useStreamOpen: () => {},
  };
});

import { api } from "../api/client";
import { RemoteContext } from "../components/remote";
import { NotifySettingsProvider } from "../components/notifySettings";
import { resetOpenFoldsForTests } from "../components/openFolds";
import { stopPhoneApp } from "../components/phoneApp";
import { THEME_KEY, ThemeProvider } from "../components/theme";
import { Settings } from "./Settings";

const good: NotifyStatus = {
  platform: "macos",
  canSend: true,
  windows: null,
  helper: { path: "/x", version: "3.0.0" },
  helperTooOld: false,
  lastFailure: null,
  lastSentAt: null,
};
const make = (
  over: Partial<SettingsResponse["notifications"]> = {},
  status: NotifyStatus = good,
): SettingsResponse => ({
  notifications: {
    enabled: true,
    kinds: {
      questions: true,
      stuck: true,
      "usage-limit": true,
      "your-turn": true,
      ready: true,
      "chat-questions": true,
      landed: true,
    },
    sound: "default",
    texts: { ...DEFAULT_NOTIFY_TEXTS },
    quietInFront: true,
    ...over,
  },
  status,
  sounds: ["Basso", "Glass"],
});
const flux: ProjectSummary = {
  id: "p1",
  name: "flux",
  path: "~/flux",
  trustWarning: false,
  notify: true,
  color: "blue",
  icon: "anchor",
};

function emit(event: HiveEvent) {
  act(() => {
    for (const l of listeners) l(event);
  });
}

function renderPage() {
  render(
    <ThemeProvider>
      <MemoryRouter>
        <NotifySettingsProvider>
          <Settings />
        </NotifySettingsProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

/** Opens a fold of the Notifications panel that starts closed. Only "What to notify about" is open at first. */
async function openFold(name: string) {
  const head = screen.getByRole("button", { name: new RegExp(`^${name}`) });
  if (head.getAttribute("aria-expanded") === "false") await userEvent.click(head);
}

/** Shows the page loaded, with "Sound and quiet" and "What a notification says" opened unless `folds` is false. */
async function show(response = make(), folds = true) {
  vi.spyOn(api, "settings").mockResolvedValue(response);
  vi.spyOn(api, "listProjects").mockResolvedValue({ projects: [flux] });
  renderPage();
  await screen.findByText("Send notifications");
  if (folds) {
    await openFold("Sound and quiet");
    await openFold("What a notification says");
  }
  // The text fields take the saved texts in an effect after the load: wait for them, not for a fixed time.
  await waitFor(() => {
    const title = screen.queryByRole("textbox", { name: "Title" });
    if (title) expect(title).toHaveValue(response.notifications.texts.title);
  });
}

/** A matchMedia that answers the dark-scheme query, which the test switches; every other query doesn't match. */
function fakeSystem(dark: boolean) {
  const DARK = "(prefers-color-scheme: dark)";
  type Listener = (event: MediaQueryListEvent) => void;
  const make = (media: string, matches: boolean) => {
    const changes = new Set<Listener>();
    return {
      changes,
      query: {
        matches,
        media,
        addEventListener: (_type: string, l: Listener) => changes.add(l),
        removeEventListener: (_type: string, l: Listener) => changes.delete(l),
      },
    };
  };
  const queries = { [DARK]: make(DARK, dark) };
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (media: string) => (queries[media as keyof typeof queries] ?? make(media, false)).query,
  });
  const fire = (key: string, next: boolean) => {
    const q = queries[key as keyof typeof queries];
    q.query.matches = next;
    act(() => q.changes.forEach((l) => l({ matches: next, media: key } as MediaQueryListEvent)));
  };
  return {
    set: (next: boolean) => fire(DARK, next),
  };
}

beforeEach(() => {
  listeners.clear();
  localStorage.clear();
  resetOpenFoldsForTests();
  delete document.documentElement.dataset.theme;
});
/** The browser's own platform string, as the Theme note reads it. */
function stubPlatform(platform: string) {
  Object.defineProperty(navigator, "platform", { configurable: true, value: platform });
}

afterEach(() => {
  delete (navigator as { platform?: string }).platform;
  vi.restoreAllMocks();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("Remote access panel", () => {
  it("sits between Theme and the notification panels", async () => {
    vi.spyOn(api, "remote").mockResolvedValue({ on: false, address: null, problem: null, pairing: null, certificate: null, phones: [] });
    await show();
    const theme = screen.getByRole("group", { name: "Theme" });
    const remote = await screen.findByText("Off: the hive answers only on this desktop.");
    const notify = screen.getByText("Send notifications");
    expect(theme.compareDocumentPosition(remote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(remote.compareDocumentPosition(notify) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

// Home's comb is gone, and its switch with it (docs/specs/2026-12-02-remove-home-s-comb-backdrop.md, Verify 3).
describe("no Animation panel", () => {
  it("has no Animation title and no switch for Home, and Remote access follows the Theme panel directly", async () => {
    vi.spyOn(api, "remote").mockResolvedValue({ on: false, address: null, problem: null, pairing: null, certificate: null, phones: [] });
    await show();
    const remote = await screen.findByText("Off: the hive answers only on this desktop.");
    expect(screen.queryByRole("heading", { name: "Animation" })).toBeNull();
    expect(screen.queryByText("Animation")).toBeNull();
    expect(screen.queryByRole("switch", { name: "Animate Home while nothing waits for you" })).toBeNull();
    const theme = screen.getByRole("group", { name: "Theme" }).closest("section")!;
    expect(theme.nextElementSibling!.contains(remote)).toBe(true);
  });
});

describe("Theme panel", () => {
  it("shows before the notification settings have loaded, ahead of their panels", async () => {
    vi.spyOn(api, "settings").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "listProjects").mockResolvedValue({ projects: [flux] });
    renderPage();
    const group = screen.getByRole("group", { name: "Theme" });
    const loading = screen.getByText("Loading the settings…");
    expect(group.compareDocumentPosition(loading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["Light", "Dark", "Match system"]);
  });

  it("comes before the notification panels once they show", async () => {
    await show();
    const group = screen.getByRole("group", { name: "Theme" });
    const panel = screen.getByRole("heading", { name: "Notifications" });
    expect(group.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("presses Dark, Light, Dark: the pressed button, <html data-theme> and the stored choice follow each click", async () => {
    await show();
    const group = screen.getByRole("group", { name: "Theme" });
    const pressed = () =>
      within(group)
        .getAllByRole("button")
        .filter((b) => b.getAttribute("aria-pressed") === "true")
        .map((b) => b.textContent);
    expect(pressed()).toEqual(["Match system"]);
    for (const [label, value] of [
      ["Dark", "dark"],
      ["Light", "light"],
      ["Dark", "dark"],
    ] as const) {
      await userEvent.click(within(group).getByRole("button", { name: label }));
      expect(pressed()).toEqual([label]);
      expect(document.documentElement.dataset.theme).toBe(value);
      expect(localStorage.getItem(THEME_KEY)).toBe(value);
    }
  });

  it("notes that Light and Dark are kept in this browser", async () => {
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(screen.getByText("Kept in this browser.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(screen.getByText("Kept in this browser.")).toBeInTheDocument();
  });

  it("says what macOS is now under Match system, live", async () => {
    stubPlatform("MacIntel");
    const system = fakeSystem(true);
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Match system" }));
    expect(
      screen.getByText("Follows macOS, and switches when macOS does. macOS is dark now."),
    ).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe("dark");
    system.set(false);
    expect(
      screen.getByText("Follows macOS, and switches when macOS does. macOS is light now."),
    ).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("names the theme in the subtitle", async () => {
    await show();
    expect(screen.getByText("How the hive looks, and notifications when a card needs you.")).toBeInTheDocument();
  });
});

describe("Settings page", () => {
  it("says terminal-notifier is missing, with the fix", async () => {
    await show(make({}, { ...good, helper: null }));
    expect(
      screen.getByText(/terminal-notifier isn't installed, so nothing is sent/),
    ).toBeInTheDocument();
    expect(screen.getByText("brew install terminal-notifier").tagName).toBe(
      "CODE",
    );
  });

  it("says an old version is too old", async () => {
    await show(
      make(
        {},
        {
          ...good,
          helperTooOld: true,
          helper: { path: "/x", version: "2.0.0" },
        },
      ),
    );
    expect(
      screen.getByText(/terminal-notifier 2.0.0 is too old/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("brew upgrade terminal-notifier"),
    ).toBeInTheDocument();
  });

  it("says notifications reach you when nothing is wrong", async () => {
    await show();
    expect(screen.getByText(/Notifications reach you/)).toBeInTheDocument();
  });

  it("shows a failed test's message from the API, and a thrown error", async () => {
    await show();
    const spy = vi
      .spyOn(api, "testNotification")
      .mockResolvedValue({ ok: false, message: "no helper" });
    await userEvent.click(
      screen.getByRole("button", { name: "Send a test notification" }),
    );
    expect(await screen.findByText("no helper")).toBeInTheDocument();
    spy.mockRejectedValue(new Error("offline"));
    await userEvent.click(
      screen.getByRole("button", { name: "Send a test notification" }),
    );
    expect(await screen.findByText("offline")).toBeInTheDocument();
  });

  it("sends only the flipped kind, and shows the new state at once", async () => {
    await show();
    const patch = vi
      .spyOn(api, "patchSettings")
      .mockResolvedValue(
        make({
          kinds: {
            questions: false,
            stuck: true,
            "usage-limit": true,
            "your-turn": true,
            ready: true,
            "chat-questions": true,
            landed: true,
          },
        }),
      );
    await userEvent.click(screen.getByRole("switch", { name: /Questions/ }));
    expect(patch).toHaveBeenCalledWith({ kinds: { questions: false } });
    await waitFor(() =>
      expect(
        screen.getByRole("switch", { name: /^Questions/ }),
      ).not.toBeChecked(),
    );
  });

  it("has no Projects panel and no per-project switch on the desktop", async () => {
    await show();
    expect(screen.queryByRole("heading", { name: "Projects" })).toBeNull();
    expect(screen.queryByRole("switch", { name: /flux/ })).toBeNull();
  });

  it("disables the other panels while notifications are off", async () => {
    await show(make({ enabled: false }));
    expect(
      screen.getByRole("switch", { name: "Send notifications" }),
    ).toBeEnabled();
    for (const name of [/Questions/]) {
      expect(screen.getByRole("switch", { name })).toBeDisabled();
    }
    // Stay quiet also holds paired phones' waits back, so it stays settable while the desktop's notifications are off.
    expect(screen.getByRole("switch", { name: /Stay quiet/ })).toBeEnabled();
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
    expect(screen.getByRole("button", { name: "Play Glass" })).toBeDisabled();
    // What a notification says stays editable: paired phones use these texts too.
    for (const name of ["Title", "Subtitle", "Message"]) expect(screen.getByRole("textbox", { name })).toBeEnabled();
    expect(screen.getByRole("button", { name: "{card}" })).toBeEnabled();
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("{what}");
    expect(screen.getByText("what it wants, as Home words it")).toBeInTheDocument();
    expect(screen.queryByText(/For you's words/)).toBeNull();
  });

  it("lets Stay quiet be turned off while the desktop's notifications are off, since it holds the phones back too", async () => {
    await show(make({ enabled: false }));
    const patch = vi.spyOn(api, "patchSettings").mockResolvedValue(make({ enabled: false, quietInFront: false }));
    const stayQuiet = screen.getByRole("switch", { name: /Stay quiet/ });
    expect(stayQuiet).toBeChecked();
    await userEvent.click(stayQuiet);
    expect(patch).toHaveBeenCalledWith({ quietInFront: false });
    await waitFor(() => expect(screen.getByRole("switch", { name: /Stay quiet/ })).not.toBeChecked());
  });

  it("lets the texts be edited and saved while the desktop's notifications are off, since phones use them too", async () => {
    await show(make({ enabled: false }));
    const patch = vi.spyOn(api, "patchSettings").mockResolvedValue(
      make({ enabled: false, texts: { title: "T", subtitle: "{card}", message: "{what}" } }),
    );
    await userEvent.clear(field("Title"));
    await userEvent.type(field("Title"), "T");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(patch).toHaveBeenCalledWith({ texts: { title: "T", subtitle: "{card}", message: "{what}" } });
  });

  it("follows settings.updated", async () => {
    await show();
    emit({ type: "settings.updated", settings: make({ sound: "none" }) });
    await waitFor(() => expect(radio("None")).toBeChecked());
  });

  it("checks the picked sound and shows the default texts", async () => {
    await show();
    expect(radio("macOS default")).toBeChecked();
    expect(field("Title")).toHaveValue("{project}");
    expect(field("Subtitle")).toHaveValue("{card}");
    expect(field("Message")).toHaveValue("{what}");
    cleanup();
    await show(make({ sound: "none" }));
    expect(radio("None")).toBeChecked();
  });

  it("plays a sound with its ▶ without picking it", async () => {
    await show();
    const play = vi.spyOn(api, "playSound").mockResolvedValue({ ok: true });
    const patch = vi.spyOn(api, "patchSettings");
    await userEvent.click(screen.getByRole("button", { name: "Play Glass" }));
    expect(play).toHaveBeenCalledWith("Glass");
    expect(patch).not.toHaveBeenCalled();
    expect(radio("macOS default")).toBeChecked();
    expect(screen.queryByRole("button", { name: "Play None" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Play macOS default/ })).toBeNull();
  });

  it("marks the tile while it plays, and shows a failed play", async () => {
    await show();
    let finish!: (r: { ok: false; message: string }) => void;
    vi.spyOn(api, "playSound").mockReturnValue(new Promise((r) => (finish = r)));
    await userEvent.click(screen.getByRole("button", { name: "Play Glass" }));
    expect(radio("Glass").closest("[data-playing]")).not.toBeNull();
    await act(async () => finish({ ok: false, message: "afplay failed" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("afplay failed");
    expect(radio("Glass").closest("[data-playing]")).toBeNull();
    vi.spyOn(api, "playSound").mockRejectedValue(new Error("offline"));
    await userEvent.click(screen.getByRole("button", { name: "Play Basso" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
  });

  it("saves a picked sound at once, and puts the old tile back when the save fails", async () => {
    await show();
    const patch = vi.spyOn(api, "patchSettings").mockResolvedValue(make({ sound: "Glass" }));
    await userEvent.click(radio("Glass"));
    expect(patch).toHaveBeenCalledWith({ sound: "Glass" });
    expect(radio("Glass")).toBeChecked();
    await waitFor(() => expect(radio("Glass")).toBeChecked());
    patch.mockRejectedValue(new Error("nope"));
    await userEvent.click(radio("Basso"));
    expect(await screen.findByRole("alert")).toHaveTextContent("nope");
    expect(radio("Glass")).toBeChecked();
  });

  it("keeps Save off until a field changes, then saves all three texts, also on Enter", async () => {
    await show();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    expect(screen.queryByText(/Not saved yet/)).toBeNull();
    const patch = vi.spyOn(api, "patchSettings").mockResolvedValue(
      make({ texts: { title: "T", subtitle: "{card}", message: "{what}" } }),
    );
    await userEvent.clear(field("Title"));
    await userEvent.type(field("Title"), "T");
    expect(screen.getByText("Not saved yet. The examples show what you typed.")).toBeInTheDocument();
    await userEvent.click(save);
    expect(patch).toHaveBeenCalledWith({ texts: { title: "T", subtitle: "{card}", message: "{what}" } });
    await waitFor(() => expect(screen.queryByText(/Not saved yet/)).toBeNull());
    patch.mockClear();
    await userEvent.type(field("Message"), "!{Enter}");
    expect(patch).toHaveBeenCalledWith({ texts: { title: "T", subtitle: "{card}", message: "{what}!" } });
  });

  it("words the test line from the sound, and adds the unsaved line", async () => {
    await show(make({ sound: "Glass" }));
    vi.spyOn(api, "testNotification").mockResolvedValue({ ok: true });
    const send = screen.getByRole("button", { name: "Send a test notification" });
    await userEvent.click(send);
    const line = await screen.findByRole("status");
    expect(line).toHaveTextContent(
      "Test notification sent, with the Glass sound. It reads as the card example under What a notification says.",
    );
    expect(line).not.toHaveTextContent("saved texts");
    await userEvent.type(field("Message"), "x");
    await userEvent.click(send);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("It used the saved texts, not what you typed."));
    emit({ type: "settings.updated", settings: make({ sound: "none" }) });
    await userEvent.click(send);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("with no sound."));
    emit({ type: "settings.updated", settings: make({ sound: "default" }) });
    await userEvent.click(send);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("with the macOS default sound."));
  });

  it("lists seven kinds with Usage limit after Stuck, and a third example for it", async () => {
    await show();
    const stuck = screen.getByRole("switch", { name: /^Stuck/ });
    const limit = screen.getByRole("switch", { name: /^Usage limit/ });
    const turn = screen.getByRole("switch", { name: /^Your turn in a chat/ });
    expect(stuck.compareDocumentPosition(limit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(limit.compareDocumentPosition(turn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      screen.getByText("The plan's usage limit stops your cards: once each time it's hit, with when it resets"),
    ).toBeInTheDocument();
    expect(screen.getByText("5-hour limit hit · resets 15:50")).toBeInTheDocument();
  });

  it("hints at an unknown placeholder, and the examples show it as typed", async () => {
    await show();
    await userEvent.type(field("Message"), " {{nope}");
    expect(screen.getByText("{nope} isn't a placeholder, so it shows as typed.")).toBeInTheDocument();
    expect(screen.getAllByText("Round the font size up or down? {nope}")).toHaveLength(1);
  });

  it("leaves out an empty subtitle, and reads an empty title as Claude Hive", async () => {
    await show();
    expect(screen.getAllByText("Adjustable printer font size")).toHaveLength(1);
    await userEvent.clear(field("Subtitle"));
    expect(screen.queryByText("Adjustable printer font size")).toBeNull();
    expect(screen.queryByText("Chat: Printer settings cleanup")).toBeNull();
    expect(screen.queryByText("Search Done cards by commit")).toBeNull();
    await userEvent.clear(field("Title"));
    expect(screen.getAllByText("Claude Hive")).toHaveLength(4);
  });

  it("inserts a placeholder at the caret of the last field, Message before any", async () => {
    await show();
    await userEvent.click(screen.getByRole("button", { name: "{lane}" }));
    expect(field("Message")).toHaveValue("{what}{lane}");
    await userEvent.clear(field("Subtitle"));
    await userEvent.type(field("Subtitle"), "ab");
    (field("Subtitle") as HTMLInputElement).setSelectionRange(1, 1);
    await userEvent.click(screen.getByRole("button", { name: "{kind}" }));
    expect(field("Subtitle")).toHaveValue("a{kind}b");
    expect(field("Subtitle")).toHaveFocus();
    expect((field("Subtitle") as HTMLInputElement).selectionStart).toBe(7);
    expect(field("Message")).toHaveValue("{what}{lane}");
  });

  it("resets to the defaults without saving, then saves them", async () => {
    await show(make({ texts: { title: "A", subtitle: "B", message: "C" } }));
    const reset = screen.getByRole("button", { name: "Reset to defaults" });
    expect(reset).toBeEnabled();
    const patch = vi.spyOn(api, "patchSettings").mockResolvedValue(make());
    await userEvent.click(reset);
    expect(patch).not.toHaveBeenCalled();
    expect(field("Title")).toHaveValue("{project}");
    expect(reset).toBeDisabled();
    expect(screen.getAllByText("flux")).toHaveLength(3); // the three banners
    expect(screen.getAllByText("Adjustable printer font size")).toHaveLength(1);
    expect(screen.getAllByText("Round the font size up or down?")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(patch).toHaveBeenCalledWith({ texts: DEFAULT_NOTIFY_TEXTS });
  });

  it("replaces untouched fields on settings.updated and keeps an edited one", async () => {
    await show();
    await userEvent.type(field("Message"), "!");
    emit({ type: "settings.updated", settings: make({ texts: { title: "New", subtitle: "Sub", message: "Other" } }) });
    await waitFor(() => expect(field("Title")).toHaveValue("New"));
    expect(field("Subtitle")).toHaveValue("Sub");
    expect(field("Message")).toHaveValue("{what}!");
  });
});

const radio = (name: string) => screen.getByRole("radio", { name: new RegExp(`^${name}`) });
const field = (name: string) => screen.getByRole("textbox", { name });

describe("Settings page on Windows", () => {
  const windowsStatus = (
    windows: NotifyStatus["windows"] = { setting: "on", doNotDisturb: false },
  ): NotifyStatus => ({
    platform: "windows",
    canSend: true,
    helper: null,
    helperTooOld: false,
    windows,
    lastFailure: null,
    lastSentAt: null,
  });
  const makeWindows = (over: Partial<SettingsResponse["notifications"]> = {}, status = windowsStatus()) => ({
    ...make(over, status),
    sounds: ["Email", "Messaging", "Calendar reminder"],
  });
  const sendTest = async () => {
    await userEvent.click(screen.getByRole("button", { name: "Send a test notification" }));
    return screen.findByRole("status");
  };

  it("Check again reads afresh with check=1, and a plain load does not", async () => {
    const spy = vi.spyOn(api, "settings").mockResolvedValue(makeWindows());
    vi.spyOn(api, "listProjects").mockResolvedValue({ projects: [flux] });
    renderPage();
    await screen.findByText("Send notifications");
    expect(spy).toHaveBeenLastCalledWith(undefined);
    await userEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith({ check: true }));
  });

  it("sends GET /settings?check=1 through the client for a check", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify(makeWindows()), { status: 200, headers: { "content-type": "application/json" } }),
    );
    await api.settings({ check: true });
    await api.settings();
    const urls = fetchSpy.mock.calls.map((call) => String(call[0]));
    expect(urls[0]).toMatch(/\/settings\?check=1$/);
    expect(urls[1]).toMatch(/\/settings$/);
  });

  it("points at Notification Center instead of macOS's blocking note", async () => {
    await show(makeWindows());
    expect(
      screen.getByText(/look in Notification Center \(Windows key \+ N\): Windows keeps toasts there/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/terminal-notifier › Allow notifications/)).toBeNull();
  });

  it("names the Windows default sound, or the Email sound, in the test line", async () => {
    await show(makeWindows());
    vi.spyOn(api, "testNotification").mockResolvedValue({ ok: true });
    expect(await sendTest()).toHaveTextContent(
      "Test notification sent, with the Windows default sound. It reads as the card example under What a notification says.",
    );
    emit({ type: "settings.updated", settings: makeWindows({ sound: "Email" }) });
    await userEvent.click(screen.getByRole("button", { name: "Send a test notification" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("with the Email sound."));
  });

  it("adds the Do not disturb sentence when the test went to Notification Center", async () => {
    await show(makeWindows());
    vi.spyOn(api, "testNotification").mockResolvedValue({ ok: true, doNotDisturb: true });
    expect(await sendTest()).toHaveTextContent(
      "Test notification sent, with the Windows default sound. Do not disturb is on, so Windows put it straight in Notification Center, without a sound.",
    );
  });

  it("shows a turned-off app with its fix path, and Do not disturb with its own", async () => {
    await show(makeWindows({}, windowsStatus({ setting: "off-for-app", doNotDisturb: true })));
    expect(screen.getByText("Windows has notifications turned off for Claude Hive.")).toBeInTheDocument();
    expect(screen.getByText("Settings › System › Notifications › Claude Hive").tagName).toBe("CODE");
    expect(screen.getByText(/Do not disturb is on: toasts go straight to Notification Center/)).toBeInTheDocument();
    expect(screen.getByText("Settings › System › Notifications › Do not disturb").tagName).toBe("CODE");
  });

  it("shows a failed test's message", async () => {
    await show(makeWindows());
    vi.spyOn(api, "testNotification").mockResolvedValue({ ok: false, message: "PowerShell stopped" });
    await userEvent.click(screen.getByRole("button", { name: "Send a test notification" }));
    expect(await screen.findByText("PowerShell stopped")).toBeInTheDocument();
  });

  it("offers the Windows sounds, and plays the default with its play button", async () => {
    await show(makeWindows());
    expect(radio("Windows default")).toBeChecked();
    expect(screen.getByText("Windows sounds")).toBeInTheDocument();
    const play = vi.spyOn(api, "playSound").mockResolvedValue({ ok: true });
    await userEvent.click(screen.getByRole("button", { name: "Play default" }));
    expect(play).toHaveBeenCalledWith("default");
    await userEvent.click(screen.getByRole("button", { name: "Play Email" }));
    expect(play).toHaveBeenCalledWith("Email");
  });

  it("draws each example as a toast, and leaves an empty subtitle out", async () => {
    await show(makeWindows());
    const toasts = document.querySelectorAll("img[src='/favicon.svg']");
    expect(toasts).toHaveLength(4);
    const toast = toasts[0]!.closest("div")!.parentElement!;
    expect(toasts[0]).toHaveAttribute("alt", "");
    expect(within(toast).getByText("Claude Hive")).toBeInTheDocument();
    expect(within(toast).getByText("Round the font size up or down?")).toBeInTheDocument();
    expect(within(toast).getByText("Adjustable printer font size")).toBeInTheDocument();
    const open = within(toast).getByText("Open");
    expect(open.closest("button")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByText("now")).toBeNull();
    await userEvent.clear(field("Subtitle"));
    expect(screen.queryByText("Adjustable printer font size")).toBeNull();
    expect(screen.queryByText("Search Done cards by commit")).toBeNull();
  });

  it("keeps the macOS banner on macOS", async () => {
    await show();
    expect(document.querySelectorAll("img[src='/favicon.svg']")).toHaveLength(0);
    expect(screen.getAllByText("now")).toHaveLength(4);
  });
});

describe("Theme note by browser system", () => {
  async function note(platform: string) {
    stubPlatform(platform);
    fakeSystem(false);
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Match system" }));
  }

  it("follows Windows on a Windows browser", async () => {
    await note("Win32");
    expect(screen.getByText("Follows Windows, and switches when Windows does. Windows is light now.")).toBeInTheDocument();
  });

  it("follows macOS on a Mac browser", async () => {
    await note("MacIntel");
    expect(screen.getByText("Follows macOS, and switches when macOS does. macOS is light now.")).toBeInTheDocument();
  });

  it("says your system otherwise, capitalised at a sentence start", async () => {
    await note("Linux x86_64");
    expect(
      screen.getByText("Follows your system, and switches when your system does. Your system is light now."),
    ).toBeInTheDocument();
  });
});

describe("Settings on a paired phone and on the desktop", () => {
  // What the hive is on this phone is read once per test (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md).
  afterEach(() => {
    stopPhoneApp();
    Reflect.deleteProperty(navigator, "getInstalledRelatedApps");
  });

  it("on a remote page: Theme, the Remote access line and the phone's panels, in place of the desktop's, under the new subtitle", async () => {
    // A real app, which Chrome lists: the Android texts are a real app's.
    Object.defineProperty(navigator, "getInstalledRelatedApps", {
      value: async () => [{ platform: "webapp", url: "https://100.74.12.9:4317/manifest.webmanifest" }],
      configurable: true,
      writable: true,
    });
    vi.spyOn(api, "phone").mockResolvedValue({
      publicKey: "AQID",
      subscribed: false,
      notify: { enabled: true, kinds: {} as never, projects: {}, status: true },
      problem: null,
    });
    vi.spyOn(api, "listProjects").mockResolvedValue({ projects: [flux] });
    vi.spyOn(api, "settings").mockResolvedValue(make());
    render(
      <ThemeProvider>
        <MemoryRouter>
          <RemoteContext.Provider value={{ remote: true, mockupKey: "k" }}>
            <NotifySettingsProvider>
              <Settings />
            </NotifySettingsProvider>
          </RemoteContext.Provider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    expect(screen.getByText("How the hive looks, and this phone's notifications.")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
    expect(screen.getByText("Remote access is managed on your desktop.")).toBeInTheDocument();
    expect(await screen.findByText("Off. Android asks you once, when you turn them on.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What to notify about" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "In the notification shade" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Projects" })).toBeNull();
    expect(screen.queryByRole("switch", { name: /flux/ })).toBeNull();
    expect(screen.queryByText("Can notifications reach you?")).toBeNull();
    expect(screen.queryByText("What a notification says")).toBeNull();
    expect(screen.queryByText("Send notifications")).toBeNull();
  });

  // docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md, The phone's Settings.
  it("on a remote page, the panel that says what the hive is on this phone follows the Remote access line", async () => {
    vi.spyOn(api, "phone").mockResolvedValue({
      publicKey: "AQID",
      subscribed: false,
      notify: { enabled: true, kinds: {} as never, projects: {}, status: true },
      problem: null,
    });
    vi.spyOn(api, "listProjects").mockResolvedValue({ projects: [flux] });
    vi.spyOn(api, "settings").mockResolvedValue(make());
    render(
      <ThemeProvider>
        <MemoryRouter>
          <RemoteContext.Provider value={{ remote: true, mockupKey: "k" }}>
            <NotifySettingsProvider>
              <Settings />
            </NotifySettingsProvider>
          </RemoteContext.Provider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    const remote = screen.getByText("Remote access is managed on your desktop.").closest("section")!;
    // No related-apps read and no standalone window here: a Chrome tab.
    const panel = (await screen.findByRole("heading", { name: "Claude Hive is open in Chrome" })).closest("section")!;
    expect(remote.nextElementSibling).toBe(panel);
  });

  it("on the desktop, no panel says what the hive is on a phone", async () => {
    vi.spyOn(api, "remote").mockResolvedValue({ on: false, address: null, problem: null, pairing: null, certificate: null, phones: [] });
    await show();
    await screen.findByText("Off: the hive answers only on this desktop.");
    expect(screen.queryByRole("heading", { name: /^Claude Hive is / })).toBeNull();
    expect(screen.queryByText(/Tap to copy the URL for this app/)).toBeNull();
  });

  it("on the desktop: Stay quiet and What a notification says mention the paired phones", async () => {
    await show();
    expect(screen.getByText("How the hive looks, and notifications when a card needs you.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Paired phones stay quiet too while it's in front of you here, and get what they held back once it isn't, or after 5 minutes.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Paired phones use these texts too: the title is Android's title, and the subtitle and the message are its text."),
    ).toBeInTheDocument();
  });
});

describe("Notifications panel folds", () => {
  const head = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });

  it("is one panel: the switch first, then whether it reaches you, then three folds, only the kinds open", async () => {
    await show(make(), false);
    const panel = screen.getByRole("heading", { name: "Notifications" }).closest("section")!;
    expect(screen.queryByRole("heading", { name: "Can notifications reach you?" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "How" })).toBeNull();
    const send = within(panel).getByRole("switch", { name: "Send notifications" });
    const reach = within(panel).getByText(/^Notifications reach you\./);
    expect(send.compareDocumentPosition(reach) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Send a test notification" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Check again" })).toBeInTheDocument();
    expect(within(panel).getAllByRole("button", { expanded: true }).length + within(panel).getAllByRole("button", { expanded: false }).length).toBe(3);
    expect(head("What to notify about")).toHaveAttribute("aria-expanded", "true");
    expect(head("Sound and quiet")).toHaveAttribute("aria-expanded", "false");
    expect(head("What a notification says")).toHaveAttribute("aria-expanded", "false");
    // aria-controls names the body.
    const body = document.getElementById(head("Sound and quiet").getAttribute("aria-controls")!)!;
    expect(body).toHaveAttribute("hidden");
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("sums up each fold on its head", async () => {
    await show(make({ kinds: { questions: true, stuck: false, "usage-limit": true, "your-turn": false, ready: true, "chat-questions": true, landed: true }, sound: "none" }), false);
    expect(head("What to notify about")).toHaveTextContent("5 of 7 on");
    expect(head("Sound and quiet")).toHaveTextContent("No sound · quiet while the hive is in front of you");
    expect(head("What a notification says")).toHaveTextContent(
      [DEFAULT_NOTIFY_TEXTS.title, DEFAULT_NOTIFY_TEXTS.subtitle, DEFAULT_NOTIFY_TEXTS.message].filter(Boolean).join(" · "),
    );
    cleanup();
    await show(make({ kinds: { questions: false, stuck: false, "usage-limit": false, "your-turn": false, ready: false, "chat-questions": false, landed: false }, quietInFront: false, sound: "default" }), false);
    expect(head("What to notify about")).toHaveTextContent("All off");
    expect(head("Sound and quiet")).toHaveTextContent("macOS default");
    expect(head("Sound and quiet")).not.toHaveTextContent("quiet while");
  });

  it("says All 7 on when every kind is on", async () => {
    await show(make(), false);
    expect(head("What to notify about")).toHaveTextContent("All 7 on");
  });

  it("closes and opens a fold on its head, and remembers it in this browser", async () => {
    await show(make(), false);
    await userEvent.click(head("What to notify about"));
    expect(head("What to notify about")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("switch", { name: /^Questions/ })).toBeNull();
    await userEvent.click(head("Sound and quiet"));
    expect(screen.getByRole("switch", { name: /Stay quiet/ })).toBeInTheDocument();
    cleanup();
    resetOpenFoldsForTests();
    await show(make(), false);
    expect(head("What to notify about")).toHaveAttribute("aria-expanded", "false");
    expect(head("Sound and quiet")).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps text typed in a fold that is closed after, and shows it in the summary", async () => {
    await show(make(), false);
    await userEvent.click(head("What a notification says"));
    const title = screen.getByRole("textbox", { name: "Title" });
    await userEvent.clear(title);
    await userEvent.type(title, "Typed title");
    await userEvent.click(head("What a notification says"));
    expect(screen.queryByRole("textbox", { name: "Title" })).toBeNull();
    expect(head("What a notification says")).toHaveTextContent("Typed title");
    await userEvent.click(head("What a notification says"));
    expect(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Typed title");
    expect(screen.getByText("Not saved yet. The examples show what you typed.")).toBeInTheDocument();
  });

  it("keeps the reach line, with its problem and fix, while every fold is closed", async () => {
    await show(make({}, { ...good, helper: null, canSend: false }), false);
    for (const name of ["What to notify about"]) await userEvent.click(head(name));
    expect(screen.getByRole("button", { name: "Send a test notification" })).toBeInTheDocument();
    expect(screen.getAllByText(/terminal-notifier/i).length).toBeGreaterThan(0);
  });
});
