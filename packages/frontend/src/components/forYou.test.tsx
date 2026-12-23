import { act, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse, ForYouChat, ForYouItem, ForYouResponse, HiveEvent } from "@hive/shared";

const listeners = new Set<(event: HiveEvent) => void>();
vi.mock("../api/events", () => ({
  useHiveEvents: (handler: (event: HiveEvent) => void) => {
    listeners.add(handler);
  },
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { entryKey, ForYouProvider, useForYou } from "./forYou";
import { Header } from "./Header";
import { PROJECT_FILTER_KEY, ProjectFilterProvider } from "./projectFilterContext";

const item = (id: string, projectId = "p"): ForYouItem => ({
  card: { id, projectId, title: `T${id}`, lane: "tryit", state: "needs-you", moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [] },
  projectName: "proj",
  projectColor: "blue",
  projectIcon: "anchor",
  since: "2026-11-27T10:00:00Z",
  kind: "try-it",
  text: "Try it out",
  pending: null,
  actions: [],
  app: null,
  once: null,
  mockup: null,
  whatYouGet: null,
  idea: null,
});

beforeEach(() => {
  listeners.clear();
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

function Probe() {
  const { items } = useForYou();
  return <p>count {items.length}</p>;
}

describe("ForYouProvider", () => {
  it("refetches on card.updated and ignores an older response that arrives late", async () => {
    const resolvers: ((r: ForYouResponse) => void)[] = [];
    const spy = vi.spyOn(api, "forYou").mockImplementation(() => new Promise((r) => resolvers.push(r)));
    render(
      <ForYouProvider>
        <Probe />
      </ForYouProvider>,
    );
    expect(spy).toHaveBeenCalledTimes(1);
    act(() => {
      listeners.forEach((l) => l({ type: "card.updated", card: item("a").card }));
    });
    expect(spy).toHaveBeenCalledTimes(2);
    await act(async () => resolvers[1]!({ items: [item("a"), item("b")] }));
    await act(async () => resolvers[0]!({ items: [] }));
    expect(screen.getByText("count 2")).toBeTruthy();
  });

  it("refetches on an error line, which may come with no card.updated, but not on an ordinary message", () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    render(
      <ForYouProvider>
        <Probe />
      </ForYouProvider>,
    );
    expect(spy).toHaveBeenCalledTimes(1);
    act(() => {
      listeners.forEach((l) =>
        l({ type: "chat.message", cardId: "a", item: { kind: "message", id: "m", at: "", from: "hive", text: "Hi" } }),
      );
    });
    expect(spy).toHaveBeenCalledTimes(1);
    act(() => {
      listeners.forEach((l) =>
        l({ type: "chat.message", cardId: "a", item: { kind: "error", id: "e", at: "", message: "Failed.", actions: [] } }),
      );
    });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("reloads on setup.updated", () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    render(
      <ForYouProvider>
        <Probe />
      </ForYouProvider>,
    );
    expect(spy).toHaveBeenCalledTimes(1);
    const setup = {
      status: "running" as const, reason: null, copied: [], leftOut: [], installed: "", start: [], test: "", shared: [], notes: "",
    };
    act(() => {
      listeners.forEach((l) => l({ type: "setup.updated", cardId: "a", setup, port: 5200 }));
    });
    expect(spy.mock.calls.length).toBeGreaterThan(1);
  });

  it("doesn't reload on setup.place: a moving setup queue never reloads Home", () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    render(
      <ForYouProvider>
        <Probe />
      </ForYouProvider>,
    );
    expect(spy).toHaveBeenCalledTimes(1);
    act(() => {
      listeners.forEach((l) => l({ type: "setup.place", cardId: "a", place: 2 }));
      listeners.forEach((l) => l({ type: "setup.place", cardId: "a", place: null }));
    });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("reloads on mockup.updated, so a Mockup entry links to the designer's newest mockup", () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    render(
      <ForYouProvider>
        <Probe />
      </ForYouProvider>,
    );
    const calls = spy.mock.calls.length;
    const mockup = {
      folder: "docs/mockups/x", current: { kind: "pages" as const, page: "docs/mockups/x/b.html" }, kept: null, files: ["b.html"],
    };
    act(() => {
      listeners.forEach((l) => l({ type: "mockup.updated", cardId: "a", mockup }));
    });
    expect(spy.mock.calls.length).toBeGreaterThan(calls);
  });

  // docs/specs/2026-12-01-what-you-get-on-home-s-refine-and-spec-e.md, Keeping it live: an edit to the spec file
  // reaches the spec watcher, which sends spec.updated, so a Spec entry's What you get follows it.
  it("reloads on spec.updated, so a Spec entry's What you get follows the file without a page reload", () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    render(
      <ForYouProvider>
        <Probe />
      </ForYouProvider>,
    );
    const calls = spy.mock.calls.length;
    const spec = {
      path: "docs/specs/x.md", text: "## Outcome\n\n**What you get:**\n\n- New words.\n", review: "none" as const,
      signoffAfterReview: false, signoffAfterAnswers: false,
    };
    act(() => {
      listeners.forEach((l) => l({ type: "spec.updated", cardId: "a", spec }));
    });
    expect(spy.mock.calls.length).toBeGreaterThan(calls);
  });

  it("reloads on app.updated when a process's state or appStopped changes, never on output alone", () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    render(
      <ForYouProvider>
        <Probe />
      </ForYouProvider>,
    );
    const proc = (state: "starting" | "running" | "stopped", output: string[] = []) => ({
      what: "frontend", port: 5201, url: "http://localhost:5201", state, reason: null, output,
    });
    const send = (apps: ReturnType<typeof proc>[], appStopped = false) =>
      act(() => {
        listeners.forEach((l) => l({ type: "app.updated", cardId: "a", apps, appStopped, once: null }));
      });
    // The mocked event hook keeps every render's handler, so a reload is counted as "more calls than before".
    let calls = spy.mock.calls.length;
    const reloaded = () => {
      const more = spy.mock.calls.length > calls;
      calls = spy.mock.calls.length;
      return more;
    };
    send([proc("running")]);
    expect(reloaded()).toBe(true);
    send([proc("running", ["ready in 300 ms"])]);
    send([proc("running", ["ready in 300 ms", "GET /"])]);
    expect(reloaded()).toBe(false);
    send([proc("stopped", ["GET /"])]);
    expect(reloaded()).toBe(true);
    send([proc("stopped")], true);
    expect(reloaded()).toBe(true);
    send([proc("stopped", ["bye"])], true);
    expect(reloaded()).toBe(false);
  });

  it("reloads on app.updated when the run-once's state or outOfDate changes, never on its output alone, nor on ticks.updated", () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    render(
      <ForYouProvider>
        <Probe />
      </ForYouProvider>,
    );
    const once = (state: "waiting" | "running" | "done", outOfDate = false, output: string[] = []) => ({
      what: "Install", command: "x", state, reason: null, startedAt: null, endedAt: null, outOfDate, output,
    });
    const send = (o: ReturnType<typeof once>) =>
      act(() => {
        listeners.forEach((l) => l({ type: "app.updated", cardId: "b", apps: [], appStopped: false, once: o }));
      });
    let calls = spy.mock.calls.length;
    const reloaded = () => {
      const more = spy.mock.calls.length > calls;
      calls = spy.mock.calls.length;
      return more;
    };
    send(once("running"));
    expect(reloaded()).toBe(true);
    send(once("running", false, ["line 1"]));
    send(once("running", false, ["line 1", "line 2"]));
    expect(reloaded()).toBe(false);
    send(once("done", false, ["line 2"]));
    expect(reloaded()).toBe(true);
    send(once("done", true, ["line 2"]));
    expect(reloaded()).toBe(true);
    act(() => {
      listeners.forEach((l) => l({ type: "ticks.updated", cardId: "b", ticks: {} }));
    });
    expect(reloaded()).toBe(false);
  });

  it("is empty and quiet outside a provider", () => {
    render(<Probe />);
    expect(screen.getByText("count 0")).toBeTruthy();
  });

  it("reload() refetches, and does nothing outside a provider", async () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    function Reloader() {
      const { reload } = useForYou();
      return <button onClick={reload}>again</button>;
    }
    const { unmount } = render(
      <ForYouProvider>
        <Reloader />
      </ForYouProvider>,
    );
    expect(spy).toHaveBeenCalledTimes(1);
    act(() => screen.getByRole("button", { name: "again" }).click());
    expect(spy).toHaveBeenCalledTimes(2);
    unmount();
    render(<Reloader />);
    act(() => screen.getByRole("button", { name: "again" }).click());
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("reload() overtaken by an event's load resolves only once the newer response is applied", async () => {
    const resolvers: ((r: ForYouResponse) => void)[] = [];
    vi.spyOn(api, "forYou").mockImplementation(() => new Promise((r) => resolvers.push(r)));
    let reload: () => Promise<void> = async () => {};
    function Grab() {
      reload = useForYou().reload;
      return null;
    }
    render(
      <ForYouProvider>
        <Probe />
        <Grab />
      </ForYouProvider>,
    );
    await act(async () => resolvers[0]!({ items: [] }));
    let settled = false;
    act(() => {
      void reload().then(() => {
        settled = true;
      });
    });
    // The action's own event starts a newer load before the reload's response arrives.
    act(() => {
      listeners.forEach((l) => l({ type: "card.updated", card: item("a").card }));
    });
    // The mocked event hook keeps every render's handler, so one event may start more than one load: the last is newest.
    expect(resolvers.length).toBeGreaterThanOrEqual(3);
    const newest = resolvers.at(-1)!;
    // The reload's own response, and any other overtaken one, is superseded: it isn't shown, and the reload hasn't settled.
    for (const resolve of resolvers.slice(1, -1)) await act(async () => resolve({ items: [item("stale")] }));
    expect(settled).toBe(false);
    expect(screen.getByText("count 0")).toBeTruthy();
    await act(async () => newest({ items: [item("a"), item("b")] }));
    expect(settled).toBe(true);
    expect(screen.getByText("count 2")).toBeTruthy();
  });

  it("reload() overtaken by a load that fails still resolves, with the error set", async () => {
    const calls: { resolve: (r: ForYouResponse) => void; reject: (e: Error) => void }[] = [];
    vi.spyOn(api, "forYou").mockImplementation(
      () => new Promise((resolve, reject) => calls.push({ resolve, reject })),
    );
    let value: ReturnType<typeof useForYou> | null = null;
    function Grab() {
      value = useForYou();
      return null;
    }
    render(
      <ForYouProvider>
        <Grab />
      </ForYouProvider>,
    );
    let settled = false;
    act(() => {
      void value!.reload().then(() => {
        settled = true;
      });
    });
    act(() => {
      listeners.forEach((l) => l({ type: "pending.updated", cardId: "a", pending: null }));
    });
    for (const call of calls.slice(1, -1)) await act(async () => call.reject(new Error("first")));
    expect(settled).toBe(false);
    await act(async () => calls.at(-1)!.reject(new Error("Down.")));
    expect(settled).toBe(true);
    expect(value!.error).toBe("Down.");
    await act(async () => calls[0]!.resolve({ items: [] }));
  });

  it("reload() outside a provider resolves and fetches nothing", async () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    let reload: () => Promise<void> = () => Promise.reject(new Error("not grabbed"));
    function Grab() {
      reload = useForYou().reload;
      return null;
    }
    render(<Grab />);
    await expect(reload()).resolves.toBeUndefined();
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("Header Home link", () => {
  it("shows the count in the name, and hides the pill at zero", async () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [item("a"), item("b")] });
    const { unmount } = render(
      <MemoryRouter>
        <ForYouProvider>
          <Header />
        </ForYouProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("link", { name: "Home, 2 waiting" })).toBeTruthy();
    unmount();
    spy.mockResolvedValue({ items: [] });
    render(
      <MemoryRouter>
        <ForYouProvider>
          <Header />
        </ForYouProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("link", { name: "Home" })).toBeTruthy();
  });
});

describe("Header nav", () => {
  it("lists Home then Board, marks the current one, and links the name to /", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    for (const [path, current] of [["/", "Home"], ["/board", "Board"], ["/next", "Next"]] as const) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[path]}>
          <ForYouProvider>
            <Header />
          </ForYouProvider>
        </MemoryRouter>,
      );
      const nav = screen.getByRole("navigation", { name: "Main" });
      const links = within(nav).getAllByRole("link");
      expect(links.map((l) => l.textContent)).toEqual(["Home", "Board", "Next"]);
      expect(links.map((l) => l.getAttribute("href"))).toEqual(["/", "/board", "/next"]);
      expect(links.filter((l) => l.getAttribute("aria-current") === "page").map((l) => l.textContent)).toEqual([current]);
      expect(screen.getByRole("link", { name: "Claude Hive" }).getAttribute("href")).toBe("/");
      unmount();
    }
  });
});

describe("Home under the Projects filter", () => {
  const twoProjects: BoardResponse = {
    projects: [
      { id: "p1", name: "flux", path: "/r/p1", trustWarning: false, notify: true, color: "blue", icon: "anchor" },
      { id: "p2", name: "hive", path: "/r/p2", trustWarning: false, notify: true, color: "orange", icon: "anchor" },
    ],
    cards: [],
    chats: [],
  };

  function renderFiltered() {
    vi.spyOn(api, "board").mockResolvedValue(twoProjects);
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [item("a", "p1"), item("b", "p2"), item("c", "p2")] });
    return render(
      <MemoryRouter>
        <ProjectFilterProvider>
          <ForYouProvider>
            <Header />
            <Probe />
          </ForYouProvider>
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
  }

  it("counts only the shown projects' items, in the list and on the header's link", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p2"]));
    renderFiltered();
    expect(await screen.findByRole("link", { name: "Home, 1 waiting" })).toBeTruthy();
    expect(screen.getByText("count 1")).toBeTruthy();
  });

  // docs/changelog/2026-12-23-waiting-chats-on-home.md
  it("lists the chats that ask among the cards, the longest wait first, and counts the shown ones", async () => {
    const chat = (id: string, projectId: string, since: string): ForYouChat => ({
      chat: { id, projectId, title: `Chat ${id}` }, projectName: "proj", projectColor: "blue", projectIcon: "anchor",
      since, text: "Which?", pending: { id: `q-${id}`, kind: "question", questions: [] },
    });
    function Keys() {
      return <p>{useForYou().entries.map(entryKey).join(" ")}</p>;
    }
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p1"]));
    vi.spyOn(api, "board").mockResolvedValue(twoProjects);
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({
      items: [item("a", "p1"), item("b", "p2")],
      chats: [chat("early", "p2", "2026-11-27T09:00:00.123Z"), chat("hidden", "p1", "2026-11-27T09:00:00Z"), chat("same", "p2", "2026-11-27T10:00:00Z")],
    });
    render(
      <MemoryRouter>
        <ProjectFilterProvider>
          <ForYouProvider>
            <Header />
            <Keys />
          </ForYouProvider>
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText("chat:early b chat:same")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Home, 3 waiting" })).toBeTruthy();
    // A question that comes or goes, and a chat that goes, read the list again.
    for (const event of [{ type: "projectChat.pending", chatId: "early", pending: null }, { type: "projectChat.deleted", chatId: "same" }] as HiveEvent[]) {
      spy.mockClear();
      act(() => listeners.forEach((l) => l(event)));
      expect(spy).toHaveBeenCalled();
    }
  });

  it("counts every item with no filter stored", async () => {
    renderFiltered();
    expect(await screen.findByRole("link", { name: "Home, 3 waiting" })).toBeTruthy();
    expect(screen.getByText("count 3")).toBeTruthy();
  });
});

describe("ForYouProvider, projects", () => {
  it("refetches when a project is recolored or removed", () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    render(
      <ForYouProvider>
        <Probe />
      </ForYouProvider>,
    );
    act(() => {
      listeners.forEach((l) =>
        l({ type: "project.updated", project: { id: "p", name: "proj", path: "/p", trustWarning: false, notify: true, color: "pink", icon: "anchor" } }),
      );
    });
    expect(spy).toHaveBeenCalledTimes(2);
    act(() => {
      listeners.forEach((l) => l({ type: "project.deleted", projectId: "p" }));
    });
    expect(spy).toHaveBeenCalledTimes(3);
  });
});
