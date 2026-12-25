import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse, CardSummary, ForYouItem } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { ForYouProvider, useForYou } from "../components/forYou";
import { ForYouEntry } from "../components/ForYouEntry";
import { ThemeProvider } from "../components/theme";
import { cameFromForYou } from "../components/fromForYou";
import { PROJECT_FILTER_KEY, ProjectFilterProvider } from "../components/projectFilterContext";
import { resetHomeLayoutForTests } from "../components/homeLayout";
import { ForYou } from "./ForYou";

const base = (id: string, kind: ForYouItem["kind"], lane: ForYouItem["card"]["lane"], text: string): ForYouItem => ({
  card: { id, projectId: "p", title: `Title ${id}`, lane, state: "needs-you", moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [] },
  projectName: "flux",
  projectColor: "blue",
  projectIcon: "anchor",
  since: new Date(Date.now() - 2 * 3_600_000).toISOString(),
  kind,
  text,
  pending: null,
  actions: [],
  app: null,
  once: null,
  mockup: null,
  whatYouGet: null,
  idea: null,
});

// Home's entries start closed: open one by its toggle, as a person does, before reading or pressing its body.
async function openEntry(id: string) {
  fireEvent.click(await screen.findByRole("button", { name: `Details for “Title ${id}”` }));
}

function show() {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <ForYouProvider>
          <ForYou />
        </ForYouProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

// The In progress column loads the board: an empty one, unless a test says otherwise, so nothing reaches fetch.
beforeEach(() => {
  vi.spyOn(api, "board").mockResolvedValue({ projects: [], cards: [], chats: [] });
});

afterEach(() => vi.restoreAllMocks());

describe("ForYou page", () => {
  it("renders tag, project and title, and text per kind, with the title and Open the card as the card's links", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({
      items: [
        base("a", "try-it", "tryit", "Test it by hand"),
        base("b", "sign-off", "spec", "Sign the spec off"),
        base("c", "stuck", "build", "It stopped"),
      ],
    });
    // The Try it entry's test guide, still loading.
    vi.spyOn(api, "card").mockReturnValue(new Promise(() => {}));
    show();
    for (const id of ["a", "b", "c"]) await openEntry(id);
    expect(await screen.findByText("Test it by hand")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Home");
    expect(screen.queryByText(/holding up a card/)).toBeNull();
    expect(screen.getByText("Spec · sign off")).toBeTruthy();
    expect(screen.getByText("Build · stuck")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Title a" }).closest("h3")?.textContent).toBe("Title a");
    expect(screen.getAllByText("flux")).toHaveLength(3);
    expect(screen.getAllByText("2 h ago").length).toBe(3);
    // The title and the open entry's Open the card are the ways to the card, and nothing else says it again.
    expect(screen.queryByRole("link", { name: "Try it" })).toBeNull();
    for (const id of ["a", "b", "c"]) {
      const links = screen.getAllByRole("link").filter((l) => l.getAttribute("href") === `/cards/${id}`);
      expect(links.map((l) => l.textContent)).toEqual([`Title ${id}`, "Open the card"]);
    }
  });

  it("starts the list with the first entry, and with nothing waiting holds only the empty line", async () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [base("a", "stuck", "build", "It stopped")] });
    const { container, unmount } = show();
    const entry = await screen.findByRole("link", { name: "Title a" });
    const list = container.querySelector("main > div")!;
    expect(list.firstElementChild!.contains(entry)).toBe(true);
    unmount();
    spy.mockResolvedValue({ items: [] });
    const second = show();
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    await act(async () => {});
    const empty = second.container.querySelector("main > div")!;
    expect(empty.children).toHaveLength(0);
    expect(empty.textContent).toBe("");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Home");
  });

  // docs/changelog/2026-12-23-waiting-chats-on-home.md
  it("lists a project chat that asks in its place by time among the cards, and opens it to its question", async () => {
    const at = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
    vi.spyOn(api, "forYou").mockResolvedValue({
      items: [{ ...base("a", "stuck", "build", "It stopped"), since: at(5) }, { ...base("b", "stuck", "build", "It stopped"), since: at(1) }],
      chats: [{
        chat: { id: "ch1", projectId: "p", title: "Sizes" }, projectName: "flux", projectColor: "blue", projectIcon: "anchor",
        since: at(3), text: "Which size?",
        pending: { id: "q1", kind: "question", questions: [{ question: "Which size?", header: "Size", multiSelect: false, options: [{ label: "A4", description: "" }] }] },
      }],
    });
    show();
    await screen.findByRole("link", { name: "Sizes" });
    expect(screen.getAllByRole("article").map((a) => within(a).getAllByRole("link")[0]!.textContent)).toEqual(["Title a", "Sizes", "Title b"]);
    expect(screen.queryByText("A4 · or your own words")).not.toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Details for the chat “Sizes”" }));
    expect(screen.getByText("A4 · or your own words")).toBeVisible();
  });

  it("Home has no Next panel", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [base("a", "stuck", "build", "It stopped")] });
    const read = vi.spyOn(api, "next").mockResolvedValue({
      ideas: [{ cardId: "i1", projectId: "p", title: "Idea 1", reason: "First" }],
      suggestions: [{ id: "s1", projectId: "p", title: "Work 1", text: "Do work 1.", source: "docs/TODO.md: Work 1" }],
      rankedAt: new Date().toISOString(), ranking: false, line: null, auto: false,
    });
    try {
      for (const phone of [false, true]) {
        vi.stubGlobal("matchMedia", () => ({ matches: phone, addEventListener() {}, removeEventListener() {} }));
        const { unmount } = show();
        // A phone's title is words, not a link.
        await screen.findByRole("heading", { level: 3, name: "Title a" });
        await waitFor(() => expect(read).toHaveBeenCalled());
        await act(async () => {});
        expect(screen.queryByRole("region", { name: "Next" })).toBeNull();
        expect(screen.queryByRole("region", { name: "Rank" })).toBeNull();
        expect(screen.queryByRole("region", { name: "Scan" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Rank again" })).toBeNull();
        expect(screen.queryByRole("list", { name: "Ideas to start" })).toBeNull();
        unmount();
        read.mockClear();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("opens the card from an entry's link with the state that says it came from For you", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({
      items: [
        base("a", "try-it", "tryit", "Test it by hand"),
        base("b", "sign-off", "spec", "Sign the spec off"),
        base("c", "stuck", "build", "It stopped"),
      ],
    });
    function CardProbe() {
      const location = useLocation();
      return (
        <p>
          at {location.pathname} from for you: {String(cameFromForYou(location.state))}
        </p>
      );
    }
    for (const id of ["a", "b", "c"]) {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter initialEntries={["/"]}>
            <ForYouProvider>
              <Routes>
                <Route path="/" element={<ForYou />} />
                <Route path="/cards/:id" element={<CardProbe />} />
              </Routes>
            </ForYouProvider>
          </MemoryRouter>
        </ThemeProvider>,
      );
      await openEntry(id);
      fireEvent.click(await screen.findByRole("link", { name: `Title ${id}` }));
      expect(await screen.findByText(`at /cards/${id} from for you: true`)).toBeTruthy();
      unmount();
    }
  });

  describe("title link", () => {
    function CardProbe() {
      const location = useLocation();
      return (
        <p>
          at {location.pathname} from for you: {String(cameFromForYou(location.state))}
        </p>
      );
    }
    function Where() {
      return <p>now at {useLocation().pathname}</p>;
    }
    function page() {
      return render(
        <ThemeProvider>
          <MemoryRouter initialEntries={["/"]}>
            <ForYouProvider>
              <Where />
              <Routes>
                <Route path="/" element={<ForYou />} />
                <Route path="/cards/:id" element={<CardProbe />} />
              </Routes>
            </ForYouProvider>
          </MemoryRouter>
        </ThemeProvider>,
      );
    }
    const withAction = () => {
      const a = base("a", "stuck", "build", "It stopped");
      a.actions = [{ id: "retry", label: "Retry", primary: true, enabled: true, reason: null }];
      return a;
    };

    it("opens the card, remembering For you, from an entry that has lane actions", async () => {
      vi.spyOn(api, "forYou").mockResolvedValue({ items: [withAction()] });
      page();
      fireEvent.click(await screen.findByRole("link", { name: "Title a" }));
      expect(await screen.findByText("at /cards/a from for you: true")).toBeTruthy();
    });

    it("leaves a Cmd-click and a middle click to the browser", async () => {
      vi.spyOn(api, "forYou").mockResolvedValue({ items: [withAction()] });
      page();
      const link = await screen.findByRole("link", { name: "Title a" });
      const prevented: boolean[] = [];
      // Bubbles up after React Router has seen the click; then stop jsdom's own navigation.
      const listener = (event: Event) => {
        prevented.push(event.defaultPrevented);
        event.preventDefault();
      };
      window.addEventListener("click", listener);
      try {
        fireEvent.click(link, { metaKey: true });
        fireEvent.click(link, { button: 1 });
      } finally {
        window.removeEventListener("click", listener);
      }
      expect(prevented).toEqual([false, false]);
      expect(screen.getByText("now at /")).toBeTruthy();
    });

    it("opens nothing from the tag, the text line or a question's option", async () => {
      const q = base("q", "question", "build", "Which?");
      q.pending = {
        id: "i1",
        kind: "question",
        questions: [{ question: "Up or down?", header: "Size", multiSelect: false, options: [{ label: "Up", description: "" }] }],
      };
      vi.spyOn(api, "forYou").mockResolvedValue({ items: [withAction(), q] });
      page();
      await openEntry("a");
      await openEntry("q");
      // The tag is in the entry's head, which opens and closes the entry: the second click opens it again.
      fireEvent.click(await screen.findByText("Build · stuck"));
      fireEvent.click(screen.getByText("Build · stuck"));
      fireEvent.click(screen.getByText("It stopped"));
      fireEvent.click(screen.getByRole("button", { name: "Up" }));
      expect(screen.getByText("now at /")).toBeTruthy();
    });
  });

  it("renders PendingCard for a question entry", async () => {
    const q = base("q", "question", "build", "Which font size?");
    q.pending = {
      id: "i1",
      kind: "question",
      questions: [
        { question: "Up or down?", header: "Size", multiSelect: false, options: [{ label: "Up", description: "" }] },
      ],
    };
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [q] });
    show();
    await openEntry("q");
    expect(await screen.findByText("Up or down?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
    expect(screen.getByText("Build · question")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Title q" }).getAttribute("href")).toBe("/cards/q");
  });

  it("drops a failed answer's error once the card asks something else", async () => {
    const question = (id: string): ForYouItem => ({
      ...base("q", "question", "build", "?"),
      pending: {
        id,
        kind: "question",
        questions: [{ question: `Q ${id}`, header: "H", multiSelect: false, options: [{ label: "Up", description: "" }] }],
      },
    });
    vi.spyOn(api, "answer").mockRejectedValue(new Error("That has already been answered."));
    const entry = (item: ForYouItem) => (
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={item} nowMs={Date.now()} />
      </MemoryRouter>
    );
    const view = render(entry(question("i1")));
    fireEvent.click(screen.getByRole("button", { name: "Up" }));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("That has already been answered.")).toBeTruthy();

    // The same entry (keyed by card) now carries the card's next question.
    view.rerender(entry(question("i2")));
    expect(screen.getByText("Q i2")).toBeTruthy();
    expect(screen.queryByText("That has already been answered.")).toBeNull();
  });

  it("fills only an open entry's main action, greys a disabled one with its reason, and none on question or Try it", async () => {
    const spec = base("s", "sign-off", "spec", "Sign the spec off");
    spec.actions = [
      { id: "review", label: "Review", primary: true, enabled: true, reason: null },
      { id: "signoff", label: "Sign off", primary: false, enabled: false, reason: "Run the review first" },
    ];
    const q = base("q", "question", "build", "Which?");
    q.pending = {
      id: "i1",
      kind: "question",
      questions: [{ question: "Up or down?", header: "Size", multiSelect: false, options: [{ label: "Up", description: "" }] }],
    };
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [spec, q, base("t", "try-it", "tryit", "Try")] });
    show();
    for (const id of ["s", "q", "t"]) await openEntry(id);
    expect(await screen.findByText("Sign the spec off")).toBeTruthy();
    const review = screen.getByRole("button", { name: "Review" });
    expect(review.getAttribute("data-variant")).toBe("primary");
    const signoff = screen.getByRole("button", { name: "Sign off" }) as HTMLButtonElement;
    expect(signoff.disabled).toBe(true);
    expect(signoff.getAttribute("data-variant")).toBe("ghost");
    expect(signoff.title).toBe("Run the review first");
    // Its reason is its tooltip: the line under the buttons is the main action's alone, and Review is enabled.
    expect(screen.queryByText(/Run the review first/)).toBeNull();
    // The question entry, first among the quick answers, has only its form's buttons, and the Try it entry none.
    expect(Array.from(document.querySelectorAll("article button:not([aria-expanded])")).map((b) => b.textContent)).toEqual(["Up", "Send", "Chat about this", "Review", "Sign off"]);
  });

  it("presses Review & sign off with a sign-off request, and greys it with Review's reason", async () => {
    const spec = base("s", "sign-off", "spec", "Sign the spec off");
    spec.actions = [
      { id: "review", label: "Review", primary: true, enabled: true, reason: null },
      { id: "review-signoff", label: "Review & sign off", primary: false, enabled: true, reason: null },
    ];
    const grey = base("g", "sign-off", "spec", "Already done");
    grey.actions = [{ id: "review-signoff", label: "Review & sign off", primary: false, enabled: false, reason: "Already reviewed" }];
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [spec, grey] });
    const review = vi.spyOn(api, "review").mockResolvedValue({ ok: true });
    show();
    await openEntry("s");
    await openEntry("g");
    const buttons = await screen.findAllByRole("button", { name: "Review & sign off" });
    expect((buttons[1] as HTMLButtonElement).disabled).toBe(true);
    expect((buttons[1] as HTMLButtonElement).title).toBe("Already reviewed");
    expect(screen.getByText("Already reviewed")).toBeTruthy();
    fireEvent.click(buttons[0]!);
    expect(review).toHaveBeenCalledWith("s", { signoff: true });
  });

  it("presses an action: disables the entry's buttons while it runs, reloads, and drops the entry", async () => {
    const spec = base("s", "your-turn", "refine", "Say Good");
    spec.actions = [
      { id: "good", label: "Good · on to Mockup", primary: true, enabled: true, reason: null },
      { id: "back-to-spec", label: "Back to Spec", primary: false, enabled: true, reason: null },
    ];
    const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items: [spec] });
    let finish!: () => void;
    const good = vi.spyOn(api, "good").mockImplementation(() => new Promise((r) => (finish = () => r({} as never))));
    show();
    await openEntry("s");
    fireEvent.click(await screen.findByRole("button", { name: "Good · on to Mockup" }));
    expect(good).toHaveBeenCalledWith("s", { skipMockup: false });
    expect((screen.getByRole("button", { name: "Good · on to Mockup" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Back to Spec" }) as HTMLButtonElement).disabled).toBe(true);
    forYou.mockResolvedValue({ items: [] });
    finish();
    await waitFor(() => expect(forYou).toHaveBeenCalledTimes(2));
    // Its place holds one line that says what the press did.
    await waitFor(() => expect(document.querySelector("article")).toBeNull());
    expect(within(document.querySelector("main > div") as HTMLElement).getByRole("status").textContent).toBe("Title sGood. The designer starts on the mockup.");
  });

  it("calls the matching api for Back to Spec, and shows a refusal in the entry", async () => {
    const spec = base("s", "stuck", "plan", "Blocked");
    spec.actions = [{ id: "back-to-spec", label: "Back to Spec", primary: false, enabled: true, reason: null }];
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [spec] });
    const back = vi.spyOn(api, "backToSpec").mockRejectedValue(new Error("The card moved on."));
    show();
    await openEntry("s");
    fireEvent.click(await screen.findByRole("button", { name: "Back to Spec" }));
    expect(back).toHaveBeenCalledWith("s");
    expect(await screen.findByText("The card moved on.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Back to Spec" }) as HTMLButtonElement).disabled).toBe(false);
  });

  describe("In progress column", () => {
    const summary = (id: string, projectId: string, lane: CardSummary["lane"], state: CardSummary["state"]): CardSummary => ({
      id,
      projectId,
      title: `Title ${id}`,
      lane,
      state,
      moveError: null,
      queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
    });
    const board: BoardResponse = {
      projects: [
        { id: "p", name: "flux", path: "/r/flux", trustWarning: false, notify: true, color: "blue", icon: "anchor" },
        { id: "q", name: "hive", path: "/r/hive", trustWarning: false, notify: true, color: "green", icon: "anchor" },
      ],
      cards: [summary("a", "p", "build", "needs-you"), summary("w", "q", "plan", "working")],
      chats: [],
    };

    it("shows a card that waits for you once, as its entry, with the cards that work beside it", async () => {
      vi.spyOn(api, "board").mockResolvedValue(board);
      vi.spyOn(api, "forYou").mockResolvedValue({ items: [base("a", "stuck", "build", "It stopped")] });
      show();
      const entryTitle = await screen.findByRole("link", { name: "Title a" });
      expect(await screen.findByRole("link", { name: "Title w, Plan, working" })).toBeTruthy();
      expect(screen.queryByRole("link", { name: "Title a, Build, needs you" })).toBeNull();
      // What waits for you comes first, for the eye and for Tab.
      const column = screen.getByRole("complementary", { name: "In progress" });
      expect(entryTitle.compareDocumentPosition(column) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("opens a card from its mini tile's meta row, remembering For you", async () => {
      vi.spyOn(api, "board").mockResolvedValue(board);
      vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
      function CardProbe() {
        const location = useLocation();
        return (
          <p>
            at {location.pathname} from for you: {String(cameFromForYou(location.state))}
          </p>
        );
      }
      render(
        <ThemeProvider>
          <MemoryRouter initialEntries={["/"]}>
            <ForYouProvider>
              <Routes>
                <Route path="/" element={<ForYou />} />
                <Route path="/cards/:id" element={<CardProbe />} />
              </Routes>
            </ForYouProvider>
          </MemoryRouter>
        </ThemeProvider>,
      );
      const tile = await screen.findByRole("link", { name: "Title w, Plan, working" });
      fireEvent.click(within(tile).getByText("Working"));
      expect(await screen.findByText("at /cards/w from for you: true")).toBeTruthy();
    });
  });

  it("shows the empty state", async () => {
    const spy = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    show();
    await waitFor(() => expect(spy).toHaveBeenCalled());
    await act(async () => {});
    expect(document.querySelector("main > div")!.children).toHaveLength(0);
  });
});

// An empty Home is a still page under a solid header (docs/specs/2026-12-02-remove-home-s-comb-backdrop.md): no comb
// behind it, no see-through header, and nothing for a click or an arriving entry to fade.
describe("a still Home", () => {
  const EMPTY = "Nothing is waiting for you. Everything is running on its own.";
  const attributes = (el: Element) => [...el.attributes].map((a) => `${a.name}=${a.value}`).sort();

  it("with nothing waiting: the line in <main>'s list, a header with no data-clear, no canvas, and a click on bare background changes nothing (Verify 1)", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    const { container } = show();
    await waitFor(() => expect(api.forYou).toHaveBeenCalled());
    await act(async () => {});
    await screen.findByText("No cards in progress.");
    const main = container.querySelector("main")!;
    const list = container.querySelector("main > div")!;
    expect(list.textContent).toBe("");
    expect(list.children).toHaveLength(0);
    expect(container.querySelector("header")!.hasAttribute("data-clear")).toBe(false);
    expect(container.querySelector("canvas")).toBeNull();
    const before = container.innerHTML;
    fireEvent.click(main);
    fireEvent.click(list);
    expect(container.innerHTML).toBe(before);
  });

  it("an entry that arrives takes the top at once, and the header stays as it was (Verify 2)", async () => {
    const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    let reloadHome: () => Promise<void> = async () => {};
    function Reload() {
      reloadHome = useForYou().reload;
      return null;
    }
    const { container } = render(
      <ThemeProvider>
        <MemoryRouter>
          <ForYouProvider>
            <Reload />
            <ForYou />
          </ForYouProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    await waitFor(() => expect(forYou).toHaveBeenCalled());
    await act(async () => {});
    const header = container.querySelector("header")!;
    const before = { className: header.className, attributes: attributes(header) };
    expect(header.hasAttribute("data-clear")).toBe(false);

    forYou.mockResolvedValue({ items: [base("a", "stuck", "build", "It stopped")] });
    await act(async () => {
      await reloadHome();
    });
    const list = container.querySelector("main > div")!;
    expect(list.firstElementChild!.contains(screen.getByRole("link", { name: "Title a" }))).toBe(true);
    expect(screen.queryByText(EMPTY)).toBeNull();
    const after = container.querySelector("header")!;
    expect(after).toBe(header);
    expect({ className: after.className, attributes: attributes(after) }).toEqual(before);
    expect(after.hasAttribute("data-clear")).toBe(false);
    expect(container.querySelector("canvas")).toBeNull();
  });
});

describe("ForYou page at phone width", () => {
  afterEach(() => vi.unstubAllGlobals());

  const phone = (matches: boolean) =>
    vi.stubGlobal("matchMedia", () => ({ matches, addEventListener() {}, removeEventListener() {} }));

  it("renders PhoneHome in place of the column and the list", async () => {
    phone(true);
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [base("a", "try-it", "tryit", "Test it by hand")] });
    show();
    await openEntry("a");
    expect(await screen.findByText("Test it by hand")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Sort Home" })).toBeTruthy();
    expect(screen.queryByRole("complementary")).toBeNull();
    // The header stays.
    expect(screen.getByRole("link", { name: /Home/ })).toBeTruthy();
  });

  it("leaves Home as it is on a desktop width", async () => {
    phone(false);
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [base("a", "try-it", "tryit", "Test it by hand")] });
    show();
    await openEntry("a");
    expect(await screen.findByText("Test it by hand")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Sort Home" })).toBeNull();
    expect(screen.getByRole("complementary")).toBeTruthy();
  });
});

describe("ForYou inside a folder", () => {
  // docs/specs/2026-12-06-project-folders-on-home.md, Home for one folder. clau-apps sits in C:\code beside claude-hive.
  const project = (id: string, name: string, path: string) =>
    ({ id, name, path, trustWarning: false, notify: true, color: "blue", icon: "anchor" }) as BoardResponse["projects"][number];
  const folderBoard: BoardResponse = {
    projects: [
      project("p-hive", "claude-hive", "C:\\code\\claude-hive"),
      project("p-doe", "claudoes", "C:\\code\\clau-apps\\claudoes"),
      project("p-focus", "claufocus", "C:\\code\\clau-apps\\claufocus"),
    ],
    cards: [] as CardSummary[],
    chats: [],
  };
  const inProject = (id: string, projectId: string): ForYouItem => {
    const item = base(id, "stuck", "build", "It stopped");
    item.card = { ...item.card, projectId };
    return item;
  };

  function Where() {
    const location = useLocation();
    const navigate = useNavigate();
    return (
      <>
        <p data-testid="where">{location.pathname + location.search}</p>
        <button type="button" onClick={() => void navigate(-1)}>
          Browser back
        </button>
      </>
    );
  }

  function showAt(entries: string[]) {
    return render(
      <ThemeProvider>
        <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
          <ProjectFilterProvider>
            <ForYouProvider>
              <Where />
              <Routes>
                <Route path="/" element={<ForYou />} />
                <Route path="*" element={<p>elsewhere</p>} />
              </Routes>
            </ForYouProvider>
          </ProjectFilterProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
  }

  const where = () => screen.getByTestId("where").textContent;
  const list = () => document.querySelector("main > div") as HTMLElement;
  const entryTitles = () => within(list()).queryAllByRole("link", { name: /^Title / }).map((link) => link.textContent);

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(api, "board").mockResolvedValue(folderBoard);
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  });

  it("lists only the folder's entries under its note, and says how many more wait elsewhere", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({
      items: [inProject("in", "p-focus"), inProject("out", "p-hive")],
    });
    showAt(["/?folder=clau-apps"]);
    await waitFor(() => expect(list().textContent).toContain("Only clau-apps."));
    await waitFor(() => expect(entryTitles()).toEqual(["Title in"]));
    expect(list().textContent).toContain("Only clau-apps. 1 more waits for you in other projects. Back to Home");
    expect(within(list()).getByRole("link", { name: "Back to Home" }).getAttribute("href")).toBe("/");
    expect(list().textContent).not.toContain("Nothing in clau-apps");
    // A fresh load at the folder's address stays inside.
    expect(where()).toBe("/?folder=clau-apps");
  });

  it("counts only the folder's cards as working, one at a time", async () => {
    localStorage.setItem("hive.homeLayout", "one");
    resetHomeLayoutForTests();
    const working = (id: string, projectId: string) =>
      ({ ...inProject(id, projectId).card, state: "working", title: `Title ${id}` }) as CardSummary;
    vi.spyOn(api, "board").mockResolvedValue({
      ...folderBoard,
      cards: [working("w1", "p-doe"), working("w2", "p-hive"), working("w3", "p-hive")],
    });
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    showAt(["/?folder=clau-apps"]);
    expect(await screen.findByText("1 card is working. The next one that needs you opens here.")).toBeInTheDocument();
    localStorage.removeItem("hive.homeLayout");
    resetHomeLayoutForTests();
  });

  it("says 2 more wait, and nothing inside waits, in words", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({
      items: [inProject("a", "p-hive"), inProject("b", "p-hive")],
    });
    showAt(["/?folder=clau-apps"]);
    await waitFor(() => expect(list().textContent).toContain("2 more wait for you in other projects."));
    expect(list().textContent).toContain("Nothing in clau-apps waits for you.");
    expect(entryTitles()).toEqual([]);
  });

  it("reads Only clau-apps. Back to Home with nothing waiting elsewhere", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [inProject("in", "p-doe")] });
    showAt(["/?folder=clau-apps"]);
    await waitFor(() => expect(entryTitles()).toEqual(["Title in"]));
    expect(list().querySelector("p")?.textContent).toBe("Only clau-apps. Back to Home");
  });

  it("replaces an address for an unknown folder with /, so Back doesn't return to it", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [inProject("out", "p-hive")] });
    showAt(["/elsewhere", "/?folder=nope"]);
    await waitFor(() => expect(where()).toBe("/"));
    expect(list().textContent).not.toContain("Only");
    fireEvent.click(screen.getByRole("button", { name: "Browser back" }));
    expect(where()).toBe("/elsewhere");
  });

  it("replaces the address of a folder whose projects are all hidden", async () => {
    localStorage.setItem(PROJECT_FILTER_KEY, JSON.stringify(["p-doe", "p-focus"]));
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    showAt(["/?folder=clau-apps"]);
    await waitFor(() => expect(where()).toBe("/"));
  });

  it("keeps an entry opened at / open after going into the folder and out again", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({
      items: [inProject("in", "p-focus"), inProject("out", "p-hive")],
    });
    showAt(["/"]);
    await openEntry("in");
    const toggle = () => screen.getByRole("button", { name: "Details for “Title in”" });
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(await screen.findByRole("link", { name: /^Open clau-apps: / }));
    expect(where()).toBe("/?folder=clau-apps");
    await waitFor(() => expect(entryTitles()).toEqual(["Title in"]));
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(within(list()).getByRole("link", { name: "Back to Home" }));
    expect(where()).toBe("/");
    await waitFor(() => expect(entryTitles()).toEqual(["Title in", "Title out"]));
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(window.scrollTo).toHaveBeenCalledTimes(2);
  });
});
