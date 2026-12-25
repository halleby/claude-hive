import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import css from "./ForYouEntry.module.css?raw";
import { briefDifferences, laneActions, whatYouGet, type ForYouItem, type MockupInfo } from "@hive/shared";
import { api, imageUrl } from "../api/client";
import { planWaitLine } from "./cardFixtures";
import { ForYouEntry, tagText } from "./ForYouEntry";
import styles from "./ForYouEntry.module.css";
import { MockupPanel } from "./MockupPanel";
import { SpecView } from "./SpecView";
import { RemoteContext } from "./remote";

const item: ForYouItem = {
  card: { id: "c1", projectId: "p", title: "Seed it", lane: "tryit", state: "needs-you", moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [] },
  projectName: "flux",
  projectColor: "amber",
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
};

describe("ForYouEntry", () => {
  it("carries a status rail and shows its project's color only as the mark by its name", () => {
    const { container } = render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={item} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    const entry = screen.getByRole("article");
    expect(entry).toHaveAttribute("data-state", "needs-you");
    expect(entry).not.toHaveAttribute("data-project-color");
    const marks = container.querySelectorAll("[data-project-color]");
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveAttribute("data-project-color", "amber");
    expect(marks[0]).toHaveAttribute("data-size", "sm");
    expect(marks[0]).toHaveAttribute("aria-hidden", "true");
    expect(marks[0]!.closest('[data-card-mark="project"]')).not.toBeNull();
    expect(marks[0]!.querySelector(`svg[data-icon="projects.${item.projectIcon}"]`)).not.toBeNull();
    expect(screen.getByText("Try it", { selector: "span[data-tone]" })).toHaveAttribute("data-tone", "needs-you");
    // The project stands on the line over the title, by its mark, and the title is the card's alone.
    expect(marks[0]!.closest('[data-card-mark="project"]')!.parentElement).toHaveTextContent(/^flux$/);
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(/^Seed it$/);
  });

  it("keeps a stuck card in the needs-you rail and pill, as its tile shows it, while Stopped doesn't exist", () => {
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={{ ...item, kind: "stuck" }} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("article")).toHaveAttribute("data-state", "needs-you");
    expect(screen.getByText("Try it · stuck")).toHaveAttribute("data-tone", "needs-you");
    expect(document.querySelector('[data-state="stopped"], [data-tone="stopped"]')).toBeNull();
  });

  it("links the card's title to the card, and not the project's name", () => {
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={item} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Seed it" });
    expect(link).toHaveAttribute("href", "/cards/c1");
    expect(link).not.toHaveTextContent("flux");
  });

  const show = (entry: ForYouItem) =>
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={entry} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
  const accept = { id: "accept", label: "Accept", primary: false, enabled: true, reason: null } as const;

  it("shows a Try it entry's app link, opening the address in a new tab", () => {
    show({ ...item, actions: [accept], app: { url: "http://localhost:5231/" } });
    const link = screen.getByRole("link", { name: "http://localhost:5231/" });
    expect(link).toHaveAttribute("href", "http://localhost:5231/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer");
  });

  it("shows a Try it entry's run-once line under the server link, red only when it's an alert", () => {
    const { unmount } = show({
      ...item,
      app: { url: "http://localhost:5231/" },
      once: { line: "Install: failed", alert: true },
    });
    const line = screen.getByText("Install: failed");
    expect(line).toHaveAttribute("data-tone", "alert");
    expect(line.previousElementSibling).toHaveTextContent("http://localhost:5231/");
    unmount();

    show({ ...item, once: { line: "Install: done", alert: false } });
    expect(screen.getByText("Install: done")).not.toHaveAttribute("data-tone");
  });

  it("shows no run-once line when there is none", () => {
    show({ ...item, once: null });
    expect(screen.queryByText(/Install/)).toBeNull();
  });

  it("shows the app's state line instead of a link", () => {
    const { unmount } = show({ ...item, actions: [accept], app: { line: "App stopped" } });
    expect(screen.getByText("App stopped")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /localhost|App stopped/ })).toBeNull();
    unmount();

    show({ ...item, app: null });
    expect(screen.queryByText(/^App /)).toBeNull();
    // The title, and Open the card at the entry's end.
    expect(screen.getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")])).toEqual([["Seed it", "/cards/c1"], ["Open the card", "/cards/c1"]]);
  });

  it("presses Accept through api.accept with no confirm step", async () => {
    const accepted = vi.spyOn(api, "accept").mockResolvedValue({} as Awaited<ReturnType<typeof api.accept>>);
    show({ ...item, actions: [accept], app: { url: "http://localhost:5231/" } });
    await userEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(accepted).toHaveBeenCalledWith("c1");
    expect(screen.queryByRole("button", { name: /Land|Confirm/ })).toBeNull();
    accepted.mockRestore();
  });

  // docs/changelog/2026-12-10-upstream-through-013e445.md, Accept & land on main
  it("opens the confirm row for Accept & land on main, leaving api.accept uncalled until its button, and Cancel closes it", async () => {
    vi.spyOn(api, "shipPlan").mockResolvedValue({
      base: "origin/main", uncommitted: [], unpushed: 0, tests: "npm test", noTestsReason: null, checkoutBlocks: false, wouldQueue: null,
    });
    const accepted = vi.spyOn(api, "accept").mockResolvedValue({} as Awaited<ReturnType<typeof api.accept>>);
    const land = { id: "accept-land", label: "Accept & land on main", primary: true, enabled: true, reason: null } as const;
    show({ ...item, actions: [land, accept] });
    await userEvent.click(screen.getByRole("button", { name: "Accept & land on main" }));
    expect(await screen.findByRole("group", { name: "Accept Seed it and land it on main" })).toBeInTheDocument();
    expect(accepted).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group")).toBeNull();
    expect(accepted).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Accept & land on main" }));
    await waitFor(() => expect(within(screen.getByRole("group")).getByRole("button", { name: "Accept & land on main" })).toBeEnabled());
    await userEvent.click(within(screen.getByRole("group")).getByRole("button", { name: "Accept & land on main" }));
    expect(accepted).toHaveBeenCalledWith("c1", { land: true });
    vi.restoreAllMocks();
  });

  it("links a Try it entry's title and Open the card to the card, and nothing else does", () => {
    show({ ...item, actions: [accept], app: { url: "http://localhost:5231/" } });
    expect(screen.getByRole("link", { name: "Seed it" })).toHaveAttribute("href", "/cards/c1");
    expect(screen.getAllByRole("link").filter((l) => l.getAttribute("href") === "/cards/c1").map((l) => l.textContent)).toEqual(["Seed it", "Open the card"]);
    expect(screen.queryByRole("link", { name: "Try it" })).toBeNull();
  });

  it("greys Accept with the card page's reason on a failed pick, beside Retry, Back to Build and Back to Spec", async () => {
    const backToBuild = vi.spyOn(api, "backToBuild").mockResolvedValue({} as Awaited<ReturnType<typeof api.backToBuild>>);
    show({
      ...item,
      kind: "stuck",
      text: "The spec keeper couldn't read your feedback.",
      actions: [
        { ...accept, enabled: false, reason: "Send your feedback, or edit it away first." },
        { id: "retry", label: "Retry", primary: false, enabled: true, reason: null },
        { id: "back-to-build", label: "Back to Build", primary: false, enabled: true, reason: null },
        { id: "back-to-spec", label: "Back to Spec", primary: false, enabled: true, reason: null },
      ],
      app: { url: "http://localhost:5231/" },
    });
    const entry = within(screen.getByRole("article"));
    // The entry's toggle opens and closes it: the list is the entry's own buttons (approved with the collapsed entries).
    // A stopped card leads with Retry (docs/changelog/2026-12-25-home-that-leads.md); the quiet row has the others.
    expect(entry.getAllByRole("button").filter((b) => !b.hasAttribute("aria-expanded")).map((b) => b.textContent)).toEqual(["Retry", "Accept", "Back to Build", "Back to Spec"]);
    expect(entry.getByRole("button", { name: "Accept" })).toBeDisabled();
    expect(entry.getByText("Send your feedback, or edit it away first.")).toBeInTheDocument();
    await userEvent.click(entry.getByRole("button", { name: "Back to Build" }));
    expect(backToBuild).toHaveBeenCalledWith("c1");
    backToBuild.mockRestore();
  });

  const asking = {
    ...item,
    lane: undefined,
    kind: "question",
    pending: {
      id: "q1",
      kind: "question",
      questions: [{ question: "Which?", header: "H", multiSelect: false, options: [{ label: "A", description: "" }] }],
    },
  } as unknown as ForYouItem;

  // docs/changelog/2026-12-23-chat-about-this-closes-at-the-press.md
  it("closes the question at Chat about this, and opens the card page to write", async () => {
    const answer = vi.spyOn(api, "answer").mockResolvedValue(undefined);
    function Where() {
      const location = useLocation();
      return <p data-testid="where">{`${location.pathname} ${JSON.stringify(location.state)}`}</p>;
    }
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={asking} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
        <Where />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Chat about this" }));
    expect(answer).toHaveBeenCalledExactlyOnceWith("q1", { talk: true });
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent('/cards/c1 {"from":"for-you","home":"/","talk":true}'));
    answer.mockRestore();
  });

  it("holds the talk box for a question you talk over, behind Reply", async () => {
    const answer = vi.spyOn(api, "answer").mockResolvedValue(undefined);
    const talking = { ...asking, text: "Not answered, to talk it over: Which?", pending: { ...asking.pending, talking: true } } as ForYouItem;
    const entry = (open: boolean) => (
      <MemoryRouter>
        <ForYouEntry open={open} onOpenChange={() => {}} item={talking} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>
    );
    const { rerender } = render(entry(false));
    expect(screen.getByRole("button", { name: "Reply “Seed it”" })).toBeInTheDocument();
    rerender(entry(true));
    expect(screen.queryByRole("button", { name: "A" })).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Your message"), "wait{Enter}");
    expect(answer).toHaveBeenCalledWith("q1", { chat: "wait" });
    answer.mockRestore();
  });

  it("offers Send & sign off on a Spec question that offers it, and posts signoff through api.answer", async () => {
    const answer = vi.spyOn(api, "answer").mockResolvedValue(undefined);
    const asking = {
      ...item,
      kind: "question",
      pending: {
        id: "q1",
        kind: "question",
        offersSignoff: true,
        questions: [{ question: "Which?", header: "H", multiSelect: false, options: [{ label: "A", description: "" }] }],
      },
    } as ForYouItem;
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={asking} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Send" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "A" }));
    await userEvent.click(screen.getByRole("button", { name: "Send & sign off" }));
    expect(answer).toHaveBeenCalledWith("q1", { answers: { "Which?": "A" }, signoff: true });
    answer.mockRestore();
  });

  it("shows an explained keeper question as the card does, and answers through api.answer", async () => {
    const answer = vi.spyOn(api, "answer").mockResolvedValue(undefined);
    const issue = {
      id: "iss-1", foundIn: "build", where: "Key decisions", problem: "Silent on order", guess: "Alphabetical",
      status: "waiting", answer: null,
      judgment: {
        verdict: "spec-wrong", level: "changes-signoff", reason: "r", recommendation: "Keep it", repeats: null,
        plain: { headline: "Order of the list", spec: "Says nothing.", built: "Sorted A to Z.", advice: "Keep it.", specChanges: "a", codeChanges: "b" },
      },
    };
    const asking = {
      ...item,
      kind: "question",
      pending: {
        id: "q1",
        kind: "question",
        issueIds: ["iss-1"],
        explained: [{ issue, recommended: "Keep it as built", repeatOf: null }],
        questions: [
          {
            question: "1. Order of the list",
            header: "Spec issue",
            multiSelect: false,
            options: [
              { label: "Keep it as built", description: "d1" },
              { label: "Change the code", description: "d2" },
            ],
          },
        ],
      },
    } as unknown as ForYouItem;
    const { container } = render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={asking} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    expect(screen.getByText("1. Order of the list")).toBeInTheDocument();
    expect(screen.getByText("What the spec says")).toBeInTheDocument();
    const keep = screen.getByRole("button", { name: "Keep it as built (Recommended)" });
    expect(screen.queryByText("Recommended")).toBeNull();
    // An ordinary button whose label carries (Recommended): no tag, chip, outline or data-recommended.
    expect(keep).toHaveAttribute("data-variant", "secondary");
    expect(keep).not.toHaveAttribute("data-recommended");
    expect(keep.className).not.toMatch(/recommended/i);
    expect(keep.querySelector('[class*="chip"], [class*="tag"]')).toBeNull();
    expect(container.querySelector("details")).not.toHaveAttribute("open");
    await userEvent.click(keep);
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(answer).toHaveBeenCalledWith("q1", { answers: { "1. Order of the list": "Keep it as built" } });
    answer.mockRestore();
  });

  it("renders Markdown in a waiting question's text, as the card does", () => {
    const asking: ForYouItem = {
      ...item,
      kind: "question",
      pending: {
        id: "q1",
        kind: "question",
        questions: [
          {
            question: "Keep **bold** in `code`?",
            header: "H",
            multiSelect: false,
            options: [{ label: "A", description: "Use **it**." }],
          },
        ],
      },
    } as ForYouItem;
    const { container } = show(asking);
    const legend = container.querySelector("legend")!;
    expect(legend.querySelector("strong")).toHaveTextContent("bold");
    expect(legend.querySelector("code")).toHaveTextContent("code");
    expect(legend).not.toHaveTextContent("**");
  });

  // docs/specs/2026-11-30-mockup-entry-on-for-you-links-to-the-moc.md
  describe("a Mockup entry", () => {
    const folder = "docs/mockups/font-c1";
    const named = (current: MockupInfo["current"]): MockupInfo => ({ folder, current, kept: null, files: ["index.html"] });
    const pages = named({ kind: "pages", page: `${folder}/index.html` });
    const keep = { id: "keep", label: "Good · keep in docs/mockups", primary: true, enabled: true, reason: null } as const;
    const dontKeep = { id: "dont-keep", label: "Good · don't keep", primary: false, enabled: true, reason: null } as const;
    const mockupItem: ForYouItem = {
      ...item,
      card: { ...item.card, lane: "mockup" },
      kind: "your-turn",
      text: "Reply to the designer, or say Good.",
      actions: [keep, dontKeep],
      mockup: pages,
    };
    const asking: ForYouItem = {
      ...mockupItem,
      kind: "question",
      pending: {
        id: "q1",
        kind: "question",
        questions: [{ question: "Field or slider?", header: "Look", multiSelect: false, options: [{ label: "Field", description: "" }] }],
      },
      actions: [],
      mockup: named(null),
    };
    const follows = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

    it("links every version from one Open the mockup ↗, then a Pick per version, when the designer made versions", () => {
      const versions = named({
        kind: "versions",
        versions: [
          { name: "A · Slider", folder: "a-slider", page: `${folder}/a-slider/index.html` },
          { name: "B · Field", folder: "b-field", page: `${folder}/b-field/index.html` },
        ],
      });
      show({ ...mockupItem, mockup: versions });
      const entry = within(screen.getByRole("article"));
      const links = entry.getAllByRole("link", { name: "Open the mockup ↗" });
      expect(links).toHaveLength(1);
      expect(links[0]).toHaveAttribute("href", "/cards/c1/mockup");
      expect(links[0]).toHaveAttribute("target", "mockup-c1");
      expect(links[0]).not.toHaveAttribute("rel");
      expect(entry.queryByText(/Its bar switches/)).toBeNull();
      expect(entry.getByText("A · Slider")).toBeInTheDocument();
      expect(entry.getByText("B · Field")).toBeInTheDocument();
      expect(entry.queryByRole("link", { name: "Open ↗" })).toBeNull();
      expect(entry.getAllByRole("button", { name: "Pick" })).toHaveLength(2);
    });

    it("links Open the mockup ↗ under its line and above the buttons, in a new tab, where the card page links", () => {
      show(mockupItem);
      const entry = within(screen.getByRole("article"));
      const text = entry.getByText("Reply to the designer, or say Good.");
      const link = entry.getByRole("link", { name: "Open the mockup ↗" });
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener");
      expect(follows(text, link)).toBe(true);
      // Good stays at the row's end, so the body's first button is the one that doesn't keep.
      expect(follows(link, entry.getByRole("button", { name: "Good · don't keep" }))).toBe(true);

      const panel = render(<MockupPanel cardId="c1" mockup={pages} />);
      const panelHref = within(panel.container).getByRole("link", { name: "Open the mockup ↗" }).getAttribute("href");
      expect(link.getAttribute("href")).toBe(panelHref);
      expect(panelHref).toBe("/api/cards/c1/mockup/index.html");
    });

    it("opens a Claude Design link as it is, not through a hive route", () => {
      const url = "https://claude.ai/design/p/abc123";
      show({ ...mockupItem, mockup: named({ kind: "link", url }) });
      expect(screen.getByRole("link", { name: "Open the mockup ↗" })).toHaveAttribute("href", url);
    });

    it("says No mockup yet, muted, under a question asked before any mockup, with no link", () => {
      show(asking);
      const entry = within(screen.getByRole("article"));
      const line = entry.getByText("No mockup yet");
      expect(line).toHaveClass(styles.appLine!);
      expect(follows(entry.getByText("Field or slider?"), line)).toBe(true);
      expect(entry.queryByRole("link", { name: "Open the mockup ↗" })).toBeNull();
    });

    it("says No mockup yet for a Mockup card with no stored mockup", () => {
      show({ ...mockupItem, mockup: null });
      expect(screen.getByText("No mockup yet")).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Open the mockup ↗" })).toBeNull();
    });

    it("still links the mockup on a stuck entry, under Retry and above its other buttons", () => {
      show({
        ...mockupItem,
        kind: "stuck",
        text: "The designer's turn failed.",
        actions: [keep, dontKeep, { id: "retry", label: "Retry", primary: false, enabled: true, reason: null }],
      });
      const entry = within(screen.getByRole("article"));
      const link = entry.getByRole("link", { name: "Open the mockup ↗" });
      const [first, ...others] = entry.getAllByRole("button").filter((b) => !b.hasAttribute("aria-expanded"));
      expect(first).toHaveTextContent(/^Retry$/);
      expect(others).toHaveLength(2);
      expect(follows(first!, link)).toBe(true);
      for (const other of others) expect(follows(link, other)).toBe(true);
    });

    it("shows neither the link nor the line outside Mockup", () => {
      const { unmount } = show({ ...item, actions: [accept], mockup: pages });
      expect(screen.queryByText(/Open the mockup|No mockup yet/)).toBeNull();
      unmount();
      show({ ...mockupItem, card: { ...item.card, lane: "spec" }, kind: "sign-off", text: "Sign off.", actions: [], mockup: pages });
      expect(screen.queryByText(/Open the mockup|No mockup yet/)).toBeNull();
    });
  });

  // docs/specs/2026-12-01-what-you-get-on-home-s-refine-and-spec-e.md, The entry.
  describe("what you get", () => {
    const specText = [
      "# Printer font size",
      "",
      "Intro.",
      "",
      "## Outcome",
      "",
      "**What you get:**",
      "",
      "- **A size per printer,** from 8 to 24, set in `printer.fontSize` and kept when the printer is",
      "  renamed or moved to another room.",
      "- Existing printers get 12.",
      "",
      "**How to verify:**",
      "",
      "- Print a label at 20.",
      "",
      "## Key decisions",
      "",
      "- **Per printer** (new).",
    ].join("\n");
    const signOff = { id: "signoff", label: "Sign off", primary: true, enabled: true, reason: null } as const;
    const specItem: ForYouItem = {
      ...item,
      card: { ...item.card, lane: "spec" },
      kind: "sign-off",
      text: "Reviewed. Sign off, or reply to the spec writer.",
      actions: [signOff],
      whatYouGet: { from: "spec", markdown: whatYouGet(specText)! },
    };
    const good = { id: "good", label: "Good · on to Mockup", primary: true, enabled: true, reason: null } as const;
    const briefItem: ForYouItem = {
      ...item,
      card: { ...item.card, lane: "refine" },
      kind: "your-turn",
      text: "Reply to the product owner, or say Good.",
      actions: [good],
      whatYouGet: { from: "brief", bullets: ["Each printer has its own size", "Sizes like **24** stay as typed"] },
    };
    const follows = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

    it("shows a Spec entry's What you get in a panel between its line and its buttons, bold as bold, a wrapped bullet whole", () => {
      show(specItem);
      const entry = within(screen.getByRole("article"));
      const panel = entry.getByRole("region", { name: "What you get" });
      expect(panel).toHaveClass(styles.whatYouGet!);
      expect(within(panel).getByRole("heading", { level: 4, name: "What you get" })).toBeInTheDocument();
      expect(follows(entry.getByText("Reviewed. Sign off, or reply to the spec writer."), panel)).toBe(true);
      // Sign off stays at the row's end; the body's own buttons come after the panel.
      expect(follows(entry.getByRole("button", { name: "Sign off" }), panel)).toBe(true);

      const items = within(panel).getAllByRole("listitem");
      expect(items).toHaveLength(2);
      expect(within(items[0]!).getByText("A size per printer,").tagName).toBe("STRONG");
      expect(within(items[0]!).getByText("printer.fontSize").tagName).toBe("CODE");
      expect(items[0]!.textContent).toContain("kept when the printer is\nrenamed or moved");
      expect(panel.querySelector("br")).toBeNull();
      expect(panel).not.toHaveTextContent("How to verify");
      expect(panel).not.toHaveTextContent("Per printer");
    });

    it("draws it with no box of its own, since the entry is the box, under a secondary label in the label face", () => {
      const rule = (selector: string) => css.slice(css.indexOf(`${selector} {`)).split("}")[0] ?? "";
      expect(rule(".whatYouGet")).toMatch(/max-width:\s*var\(--measure\)/);
      expect(rule(".whatYouGet")).not.toMatch(/background|border|padding/);
      expect(rule(".whatYouGetLabel")).toMatch(/color:\s*var\(--color-text-secondary\)/);
      expect(rule(".whatYouGetLabel")).toMatch(/font-family:\s*var\(--font-label\)/);
      expect(rule(".whatYouGetLabel")).toMatch(/font-size:\s*var\(--text-md\)/);
    });

    it("lists the same bullets, in the same words and markup, as the card page's Spec view shows under What you get", () => {
      show(specItem);
      const panelList = within(screen.getByRole("region", { name: "What you get" })).getByRole("list");

      const view = render(<SpecView spec={{ path: "docs/specs/font.md", text: specText }} />);
      // The open chapters come first, and the Outcome's first list is What you get.
      const viewList = view.container.querySelector("ul")!;
      expect(viewList.previousElementSibling).toHaveTextContent("What you get:");
      expect(panelList.innerHTML).toBe(viewList.innerHTML);
    });

    it("shows a Refine entry's What done looks like as plain bullets, one item each", () => {
      show(briefItem);
      const panel = screen.getByRole("region", { name: "What done looks like" });
      expect(within(panel).getByRole("heading", { level: 4, name: "What done looks like" })).toBeInTheDocument();
      const items = within(panel).getAllByRole("listitem");
      expect(items.map((li) => li.textContent)).toEqual(["Each printer has its own size", "Sizes like **24** stay as typed"]);
      expect(panel.querySelector("strong")).toBeNull();
      expect(within(panel).getByRole("list")).toHaveClass(styles.whatYouGetList!);
    });

    it("says No spec yet or No brief yet, muted, with no panel", () => {
      const { unmount } = show({ ...specItem, kind: "your-turn", whatYouGet: { line: "No spec yet" } });
      expect(screen.getByText("No spec yet")).toHaveClass(styles.appLine!);
      expect(screen.queryByRole("region")).toBeNull();
      unmount();

      show({ ...briefItem, whatYouGet: { line: "No brief yet" } });
      expect(screen.getByText("No brief yet")).toHaveClass(styles.appLine!);
      expect(screen.queryByRole("region")).toBeNull();
    });

    it("folds to one line under a question's card, and sits above a stuck entry's error line, with Retry over it", async () => {
      const { unmount } = show({
        ...specItem,
        kind: "question",
        pending: {
          id: "q1",
          kind: "question",
          questions: [{ question: "What should existing printers get?", header: "Default", multiSelect: false, options: [{ label: "12", description: "" }] }],
        },
        actions: [],
      });
      let entry = within(screen.getByRole("article"));
      const fold = entry.getByRole("button", { name: "What you get" });
      expect(fold).toHaveAttribute("aria-expanded", "false");
      expect(entry.queryByRole("region", { name: "What you get" })).toBeNull();
      expect(follows(entry.getByText("What should existing printers get?"), fold)).toBe(true);
      await userEvent.click(fold);
      expect(within(entry.getByRole("region", { name: "What you get" })).getAllByRole("listitem")).toHaveLength(2);
      unmount();

      vi.spyOn(api, "retry").mockRejectedValue(new Error("The retry failed."));
      const retry = { id: "retry", label: "Retry", primary: false, enabled: true, reason: null } as const;
      show({ ...specItem, kind: "stuck", text: "The spec writer's turn failed.", actions: [retry] });
      entry = within(screen.getByRole("article"));
      await userEvent.click(entry.getByRole("button", { name: "Retry" }));
      const panel = entry.getByRole("region", { name: "What you get" });
      expect(follows(entry.getByText("The spec writer's turn failed."), panel)).toBe(true);
      expect(follows(panel, await entry.findByRole("alert"))).toBe(true);
      expect(follows(entry.getByRole("button", { name: "Retry" }), panel)).toBe(true);
    });

    it("shows no panel and no line on a Try it, Mockup or Ship entry", () => {
      for (const lane of ["tryit", "mockup", "ship"] as const) {
        const { unmount } = show({ ...item, card: { ...item.card, lane }, whatYouGet: null });
        expect(screen.queryByRole("region")).toBeNull();
        expect(screen.queryByText(/^(No spec yet|No brief yet|Nothing under)/)).toBeNull();
        unmount();
      }
    });
  });

  describe("an action its session says to wait on", () => {
    const good = {
      id: "good", label: "Good · on to Mockup", primary: true, enabled: true, reason: null,
      confirm: "The product owner is waiting for your reply: where the guidance lives",
    } as const;
    const entry: ForYouItem = { ...item, card: { ...item.card, lane: "refine" }, kind: "your-turn", actions: [good] };

    it("opens the confirm row instead of calling, and the row's button calls", async () => {
      const call = vi.spyOn(api, "good").mockResolvedValue(undefined as never);
      show(entry);
      await userEvent.click(screen.getByRole("button", { name: "Good · on to Mockup" }));
      expect(call).not.toHaveBeenCalled();
      const row = screen.getByRole("group", { name: "Confirm Good · on to Mockup" });
      expect(row).toHaveTextContent("The product owner is waiting for your reply: where the guidance lives");
      // The hand, the wording, the action's own label and icon as the primary button, and Cancel.
      expect(row.querySelector('svg[data-icon="badges.needs-you"]')).not.toBeNull();
      const primary = within(row).getByRole("button", { name: "Good · on to Mockup" });
      expect(primary).toHaveAttribute("data-variant", "primary");
      expect(primary.querySelector('svg[data-icon="laneActions.good"]')).not.toBeNull();
      expect(within(row).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
      await userEvent.click(within(row).getByRole("button", { name: "Good · on to Mockup" }));
      expect(call).toHaveBeenCalledWith("c1", { skipMockup: false });
    });

    it("Cancel closes the row without calling", async () => {
      const call = vi.spyOn(api, "good").mockResolvedValue(undefined as never);
      show(entry);
      await userEvent.click(screen.getByRole("button", { name: "Good · on to Mockup" }));
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("group", { name: "Confirm Good · on to Mockup" })).toBeNull();
      expect(call).not.toHaveBeenCalled();
    });

    it("Escape closes the row without calling", async () => {
      const call = vi.spyOn(api, "good").mockResolvedValue(undefined as never);
      show(entry);
      await userEvent.click(screen.getByRole("button", { name: "Good · on to Mockup" }));
      expect(screen.getByRole("group", { name: "Confirm Good · on to Mockup" })).toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("group", { name: "Confirm Good · on to Mockup" })).toBeNull();
      expect(call).not.toHaveBeenCalled();
    });

    it("tags a Refine entry waiting for your reply Refine · your turn", () => {
      show(entry);
      expect(screen.getByText("Refine · your turn")).toBeInTheDocument();
    });

    it("labels a ready entry, and links its title to the card", () => {
      show({ ...entry, kind: "ready", actions: [{ ...good, confirm: undefined }] });
      expect(screen.getByText("Refine · ready")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Seed it" })).toHaveAttribute("href", "/cards/c1");
    });
  });

  describe("a ready idea", () => {
    const ready: ForYouItem = {
      ...item,
      card: { ...item.card, lane: "ideas", title: "Phase 2", waitsFor: [{ id: "w1", title: "Phase 1", lane: "done", project: null }] },
      kind: "ready",
      text: "“Phase 1” is on main. Start it when you're ready.",
      actions: [{ id: "start", label: "Start", primary: true, enabled: true, reason: null }],
      idea: "Add the second screen.\nKeep it small.",
    };

    it("says Ideas · ready, shows the idea in its panel, and links its title to the card", () => {
      show(ready);
      expect(screen.getByText("Ideas · ready")).toBeInTheDocument();
      expect(screen.getByText("“Phase 1” is on main. Start it when you're ready.")).toBeInTheDocument();
      const panel = screen.getByRole("region", { name: "The idea" });
      expect(within(panel).getByRole("heading", { name: "The idea" })).toBeInTheDocument();
      expect(panel.textContent).toContain("Add the second screen.\nKeep it small.");
      expect(screen.getByRole("link", { name: "Phase 2" })).toHaveAttribute("href", "/cards/c1");
      expect(screen.getAllByRole("link", { name: /^Open the/ }).map((l) => l.textContent)).toEqual(["Open the card"]);
    });

    it("shows a pasted image as a thumbnail, not as marker text", () => {
      const id = "0b6d7c4e-1f2a-4b3c-8d9e-0a1b2c3d4e5f";
      show({ ...ready, idea: `Add it.\n\n[[image:${id}]]` });
      const panel = screen.getByRole("region", { name: "The idea" });
      expect(panel.querySelector("img")?.getAttribute("src")).toBe(imageUrl(id));
      expect(panel.textContent).not.toContain("[[image");
    });

    it("has no panel for an entry with no idea", () => {
      show({ ...ready, idea: null });
      expect(screen.queryByRole("region", { name: "The idea" })).toBeNull();
    });

    it("presses Start as the move to Refine", async () => {
      const move = vi.spyOn(api, "moveCard").mockResolvedValue(undefined);
      show(ready);
      await userEvent.click(screen.getByRole("button", { name: "Start" }));
      expect(move).toHaveBeenCalledWith("c1", { lane: "refine" });
    });
  });
});

describe("ForYouEntry over Meshnet and on a phone", () => {
  const nowMs = Date.parse("2026-11-27T11:00:00Z");
  const accept = { id: "accept", label: "Accept", primary: false, enabled: true, reason: null } as const;
  const tryIt = { ...item, actions: [accept], app: { url: "http://localhost:5213/" } };
  const phone = (matches: boolean) =>
    vi.stubGlobal("matchMedia", () => ({ matches, addEventListener() {}, removeEventListener() {} }));
  afterEach(() => vi.unstubAllGlobals());

  it("says where the app runs, in place of the link, for a phone over Meshnet", () => {
    render(
      <RemoteContext.Provider value={{ remote: true, mockupKey: "k" }}>
        <MemoryRouter>
          <ForYouEntry open onOpenChange={() => {}} item={tryIt} nowMs={nowMs} />
        </MemoryRouter>
      </RemoteContext.Provider>,
    );
    expect(screen.getByText("The app runs on your desktop, at localhost:5213.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /localhost/ })).toBeNull();
  });

  it("keeps a state line as it is over Meshnet", () => {
    render(
      <RemoteContext.Provider value={{ remote: true, mockupKey: "k" }}>
        <MemoryRouter>
          <ForYouEntry open onOpenChange={() => {}} item={{ ...tryIt, app: { line: "App stopped" } }} nowMs={nowMs} />
        </MemoryRouter>
      </RemoteContext.Provider>,
    );
    expect(screen.getByText("App stopped")).toBeInTheDocument();
  });

  it("keeps the link on the desktop, and the actions press as before over Meshnet", async () => {
    const { unmount } = render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={tryIt} nowMs={nowMs} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "http://localhost:5213/" })).toBeInTheDocument();
    unmount();
    const accepted = vi.spyOn(api, "accept").mockResolvedValue({} as Awaited<ReturnType<typeof api.accept>>);
    render(
      <RemoteContext.Provider value={{ remote: true, mockupKey: "k" }}>
        <MemoryRouter>
          <ForYouEntry open onOpenChange={() => {}} item={tryIt} nowMs={nowMs} />
        </MemoryRouter>
      </RemoteContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(accepted).toHaveBeenCalledWith("c1");
  });

  it("on a phone the title is plain words, so a tap on it opens the entry, and the project stands over it", () => {
    phone(true);
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={item} nowMs={nowMs} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(/^Seed it$/);
    expect(screen.queryByRole("link", { name: "Seed it" })).toBeNull();
    expect(screen.getByRole("link", { name: "Open the card" })).toHaveAttribute("href", "/cards/c1");
    expect(screen.getByText("flux")).toBeInTheDocument();
  });

  // docs/changelog/2026-12-11-slim-bar-on-the-phones-home.md: the button stands beside the entry's words, over the track.
  it("on a phone draws the button without its icon, at the foot under the line and a slim track across the entry", () => {
    phone(true);
    render(
      <MemoryRouter>
        <ForYouEntry
          open={false}
          onOpenChange={() => {}}
          item={{ ...item, card: { ...item.card, lane: "ship" }, kind: "land", actions: [{ id: "land", label: "Land on main", primary: true, enabled: true, reason: null }] }}
          nowMs={nowMs}
        />
      </MemoryRouter>,
    );
    const button = screen.getByRole("button", { name: "Land on main" });
    expect(button.querySelector("svg")).toBeNull();
    const foot = button.closest(`.${styles.foot}`)!;
    expect(foot).toContainElement(screen.getByRole("button", { name: "Details for “Seed it”" }));
    const line = document.querySelector(`.${styles.line}`)!;
    expect(line).toHaveTextContent(item.text);
    const track = document.querySelector("ol")!;
    expect(line.compareDocumentPosition(track) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(track.compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(track).toHaveAttribute("data-slim", "true");
    expect(track.querySelector("svg")).toBeNull();
    const query = css.slice(css.indexOf("@media (max-width: 40rem)"));
    expect(query).toMatch(/\.track\s*\{\s*max-width: none;/);
  });

  it("on a phone hides the project mark when asked, as By project does", () => {
    phone(true);
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={item} nowMs={nowMs} showProject={false} />
      </MemoryRouter>,
    );
    expect(screen.queryByText("flux")).toBeNull();
  });
});

describe("ForYouEntry's lane-action icons", () => {
  it("draws the main action's icon before its label, and the quiet row's others as words, adding no text to a button", () => {
    const actions = [
      { id: "accept", label: "Accept", primary: true, enabled: true, reason: null },
      { id: "retry", label: "Retry", primary: false, enabled: true, reason: null },
    ] as ForYouItem["actions"];
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={{ ...item, actions }} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    for (const action of actions) {
      const button = screen.getByRole("button", { name: action.label });
      expect(button).toHaveTextContent(new RegExp(`^${action.label}$`));
      expect(button.querySelector(`svg[data-icon="laneActions.${action.id}"]`) !== null).toBe(action.id === "accept");
      expect(button).toHaveAttribute("data-variant", action.id === "accept" ? "primary" : "ghost");
    }
  });
});

describe("ForYouEntry, lanes the route leaves out", () => {
  const refine = (skip?: ("plan" | "check" | "tryit")[]): ForYouItem => ({
    ...item,
    card: { ...item.card, lane: "refine", route: { route: "spec", reason: "Small.", skip } },
    kind: "ready",
  });
  const show = (entry: ForYouItem) =>
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={entry} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );

  it("says which lanes a Refine entry's route leaves out", () => {
    show(refine(["plan", "tryit"]));
    expect(screen.getByText("Leaves out Plan and Try it.")).toBeInTheDocument();
  });

  it("shows no line when the route leaves nothing out, or has no skip", () => {
    show(refine([]));
    expect(screen.queryByText(/Leaves out/)).toBeNull();
    cleanup();
    show(refine(undefined));
    expect(screen.queryByText(/Leaves out/)).toBeNull();
  });
});

describe("ForYouEntry, Pause", () => {
  const withPause = (over: Partial<ForYouItem["actions"][number]> = {}): ForYouItem => ({
    ...item,
    actions: [{ id: "pause", label: "Pause", enabled: true, primary: false, reason: null, confirm: null, ...over } as ForYouItem["actions"][number]],
  });

  it("presses Pause through the card's pause call", async () => {
    const pause = vi.spyOn(api, "pause").mockResolvedValue({} as never);
    render(
      <MemoryRouter>
        {/* Pause sits in the entry's body, so the entry is open (docs/specs/2026-12-04-collapsed-entries-on-home.md). */}
        <ForYouEntry open onOpenChange={() => {}} item={withPause()} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(pause).toHaveBeenCalledWith("c1");
  });

  it("asks first on a queued Ship card, and pauses only once you confirm", async () => {
    const pause = vi.spyOn(api, "pause").mockResolvedValue({} as never);
    render(
      <MemoryRouter>
        <ForYouEntry
          open
          onOpenChange={() => {}}
          item={withPause({ confirm: "Pause takes the card out of the Land on main queue. After Resume, press Land on main again." })}
          nowMs={Date.parse("2026-11-27T11:00:00Z")}
        />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(pause).not.toHaveBeenCalled();
    expect(screen.getByText(/takes the card out of the Land on main queue/)).toBeInTheDocument();
  });
});

describe("ForYouEntry, a plan that waits", () => {
  const waitEntry: ForYouItem = {
    ...item,
    card: { ...item.card, lane: "plan" },
    kind: "plan-waits",
    actions: laneActions({
      lane: "plan", lastChat: planWaitLine(), branch: "hive/x", turnRunning: false, pending: false, spec: null,
      landing: false, shipPlan: null, hasFeedback: false,
    }),
  };
  const mount = () =>
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={waitEntry} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );

  it("is tagged Plan · waits, and offers Park, Retry and Back to Spec in that order", () => {
    expect(tagText(waitEntry)).toBe("Plan · waits");
    mount();
    const wanted = ["Park", "Retry", "Back to Spec"];
    expect(screen.getAllByRole("button").map((b) => b.textContent ?? "").filter((t) => wanted.includes(t))).toEqual(wanted);
  });

  it("asks Park's question naming the card it waits for, then calls api.park", async () => {
    const call = vi.spyOn(api, "park").mockResolvedValue(undefined as never);
    mount();
    await userEvent.click(screen.getByRole("button", { name: "Park" }));
    expect(call).not.toHaveBeenCalled();
    const row = screen.getByRole("group", { name: "Confirm Park" });
    expect(row).toHaveTextContent("Park this card? It goes back to Ideas and waits for “Phase 1”. Its work is kept on hive/x.");
    await userEvent.click(within(row).getByRole("button", { name: "Park" }));
    expect(call).toHaveBeenCalledWith("c1");
  });
});

// docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Where it shows: Home's Spec entry
describe("ForYouEntry's pause switch", () => {
  const nowMs = Date.parse("2026-11-27T11:00:00Z");
  const signOff = { id: "signoff", label: "Sign off", primary: true, enabled: true, reason: null } as const;
  const review = { id: "review", label: "Review", primary: false, enabled: true, reason: null } as const;
  const accept = { id: "accept", label: "Accept", primary: false, enabled: true, reason: null } as const;
  const show = (entry: ForYouItem) =>
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={entry} nowMs={nowMs} />
      </MemoryRouter>,
    );
  const specItem: ForYouItem = {
    ...item, card: { ...item.card, lane: "spec", pauseBeforePlanner: true }, kind: "sign-off", actions: [review, signOff],
  };
  const phone = (matches: boolean) =>
    vi.stubGlobal("matchMedia", () => ({ matches, addEventListener() {}, removeEventListener() {} }));
  afterEach(() => vi.unstubAllGlobals());

  // A collapsed Spec row's main action is Sign off, which reads the switch: the row says in words that it's on, and the
  // opened entry holds the switch, where a click on it doesn't close the entry.
  it("is words on a collapsed row whose button is Sign off, and the switch once the entry opens, with the card's value", async () => {
    const onOpenChange = vi.fn();
    vi.spyOn(api, "setPauseBeforePlanner").mockResolvedValue({} as never);
    const entryAt = (open: boolean, entry = specItem) => (
      <MemoryRouter>
        <ForYouEntry open={open} onOpenChange={onOpenChange} item={entry} nowMs={nowMs} />
      </MemoryRouter>
    );
    const view = render(entryAt(false));
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByRole("button", { name: "Sign off" })).toBeInTheDocument();
    expect(screen.getByText("Pauses before the planner.").parentElement).toHaveClass(styles.notes!);
    view.rerender(entryAt(false, { ...specItem, card: { ...specItem.card, pauseBeforePlanner: false } }));
    expect(screen.queryByText(/Pauses before/)).toBeNull();

    view.rerender(entryAt(true));
    const sw = screen.getByRole("switch", { name: "Pause before the planner" });
    expect(sw).toBeChecked();
    expect(screen.queryByText(/Pauses before/)).toBeNull();
    expect(sw.closest(`.${styles.quiet}`)).not.toBeNull();
    await userEvent.click(sw);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("is absent from a collapsed row whose main action isn't Sign off", () => {
    const landing: ForYouItem = {
      ...item, card: { ...item.card, lane: "ship", pauseBeforePlanner: true }, kind: "land",
      actions: [{ id: "land", label: "Land on main", primary: true, enabled: true, reason: null }],
    };
    render(
      <MemoryRouter>
        <ForYouEntry open={false} onOpenChange={() => {}} item={landing} nowMs={nowMs} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Land on main" })).toBeTruthy();
    expect(screen.queryByText(/Pauses before/)).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("ends the open entry's quiet row, compact, showing the card's value", () => {
    show(specItem);
    const sw = screen.getByRole("switch", { name: "Pause before the planner" });
    expect(sw).toBeChecked();
    const label = sw.closest("label")!;
    expect(label).toHaveAttribute("data-compact");
    const wrap = label.parentElement!;
    expect(wrap.parentElement).toHaveClass(styles.quiet!);
    expect(wrap.parentElement!.lastElementChild).toBe(wrap);
    expect(wrap).toHaveClass(styles.pause!);
    expect(css).toMatch(/\.pause\s*\{\s*margin-left:\s*auto;/);
  });

  it("names the developer on a route that leaves out Plan", () => {
    show({ ...specItem, card: { ...specItem.card, route: { route: "spec", reason: "r", recommended: [], skip: ["plan"], flipped: [] } } });
    expect(screen.getByRole("switch", { name: "Pause before the developer" })).toBeInTheDocument();
  });

  it("is a row of its own on a phone", () => {
    phone(true);
    show(specItem);
    const wrap = screen.getByRole("switch", { name: "Pause before the planner" }).closest("label")!.parentElement!;
    expect(wrap).toHaveClass(styles.pause!);
    expect(css.slice(css.indexOf("@media (max-width: 40rem)"))).toMatch(/\.pause\s*\{\s*flex-basis:\s*100%;/);
  });

  it("is absent from other entries, from a Spec entry without Sign off, and its greyed reasons name no Sign off & pause", () => {
    const { unmount } = show({ ...item, actions: [accept] });
    expect(screen.queryByRole("switch")).toBeNull();
    unmount();
    show({ ...specItem, actions: [review] });
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText(/Sign off & pause/)).toBeNull();
  });
});

describe("ForYouEntry, a step still owed", () => {
  const yes: ForYouItem = {
    ...item,
    kind: "your-yes",
    text: "“Publish the draft” waits for your yes.",
    actions: [
      { id: "run-step", label: "Run the step", primary: true, enabled: true, reason: null, confirm: "Run “Publish the draft”? It goes to claude.ai/artifact/x, and nothing undoes it." },
      { id: "mark-done", label: "Mark it done", primary: false, enabled: true, reason: null, confirm: "Mark “Publish the draft” done? No read-back runs, and History says you marked it." },
    ],
    result: { what: "The page", goesTo: "Artifact · https://claude.ai/artifact/x", prepared: "drafts/p.html", owed: { name: "Publish the draft", when: "yes", state: null } },
  };

  it("tags the entry and opens the confirm row on Run the step, and Confirm posts run-step", async () => {
    const runStep = vi.spyOn(api, "runStep").mockResolvedValue({} as never);
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={yes} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    expect(tagText(yes)).toBe("Try it · your yes");
    expect(tagText({ ...yes, kind: "still-owed", card: { ...yes.card, lane: "ship" } })).toBe("Ship · still owed");
    const draft = screen.getByRole("link", { name: /Open the draft/ });
    expect(draft).toHaveAttribute("href", "/api/cards/c1/result/drafts/p.html");
    await userEvent.click(screen.getByRole("button", { name: "Run the step" }));
    expect(runStep).not.toHaveBeenCalled();
    expect(screen.getByText(/Run “Publish the draft”\? It goes to/)).toBeInTheDocument();
    const row = screen.getByText(/Run “Publish the draft”\? It goes to/).closest("[data-takes-escape], div")!.parentElement ?? document.body;
    await userEvent.click(within(row as HTMLElement).getAllByRole("button", { name: "Run the step" }).at(-1)!);
    expect(runStep).toHaveBeenCalledWith("c1");
  });
});

describe("ForYouEntry, Try it's result", () => {
  const show = (result: ForYouItem["result"]) =>
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={{ ...item, result }} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );

  it("waits in a fold under the guide when nothing in it needs you", async () => {
    show({ what: "The label page", goesTo: "The app", prepared: null, owed: null });
    expect(screen.queryByText("Goes to")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /The result/ }));
    expect(screen.getByText("Goes to")).toBeInTheDocument();
  });

  it("stands open over the guide when there is a draft to look at", () => {
    show({ what: "The page", goesTo: "Artifact", prepared: "drafts/p.html", owed: null });
    expect(screen.getByRole("region", { name: "The result" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open the draft/ })).toBeInTheDocument();
  });
});

describe("ForYouEntry, a stopped card", () => {
  const stopped: ForYouItem = {
    ...item,
    card: { ...item.card, lane: "build", state: "stopped" },
    kind: "stuck",
  };

  it("draws the stopped rail, pill and stub, as the card's tile does", () => {
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={stopped} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("article")).toHaveAttribute("data-state", "stopped");
    expect(screen.getByText("Build · stuck")).toHaveAttribute("data-tone", "stopped");
    expect(document.querySelector('li[data-state="stopped"]')).not.toBeNull();
    expect(document.querySelector('svg[data-icon="badges.stopped"]')).not.toBeNull();
  });
});

// docs/changelog/2026-12-23-file-list-with-at.md: the talk box on Home lists the card's files.
describe("ForYouEntry's talk box @ list", () => {
  it("lists the entry's card's files", async () => {
    const files = vi.spyOn(api, "files").mockResolvedValue({ entries: [{ path: "docs/CONCEPT.md", folder: false, hit: [0, 4] }], more: 0, from: "worktree", projectName: "flux" });
    const asking = {
      ...item,
      kind: "question",
      pending: {
        id: "q1",
        kind: "question",
        questions: [{ question: "Which?", header: "H", multiSelect: false, options: [{ label: "A", description: "" }] }],
        talking: true,
      },
    } as ForYouItem;
    render(
      <MemoryRouter>
        <ForYouEntry item={asking} nowMs={Date.parse("2026-11-27T11:00:00Z")} open onOpenChange={() => {}} />
      </MemoryRouter>,
    );
    await userEvent.type(screen.getByLabelText("Your message"), "@conc");
    expect(files).toHaveBeenLastCalledWith({ cardId: "c1" }, "conc");
    const list = await screen.findByRole("listbox");
    expect(list.closest("[data-place]")).toHaveAttribute("data-place", "below");
    files.mockRestore();
  });
});

describe("ForYouEntry, what the spec really says", () => {
  const differences = briefDifferences(
    "## Differences from the brief\n\n- **Out of scope**\n  - Brief: A.\n  - Spec: B.\n  - Why: Because.\n",
  );
  const specItem: ForYouItem = {
    ...item,
    card: { ...item.card, lane: "spec" },
    kind: "sign-off",
    text: "Reviewed. Sign off, or reply to the spec writer.",
    whatYouGet: { from: "spec", markdown: "- one" },
    says: { retelling: { text: "It builds B.", current: true }, differences },
  };
  const show = (entry: ForYouItem) =>
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={entry} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );

  it("leads with the unsettled differences, What you get beside them, and folds the retelling, without the Why", async () => {
    show(specItem);
    const entry = within(screen.getByRole("article"));
    const fold = entry.getByRole("button", { name: /^The reviewer's retelling/ });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(fold);
    const retelling = entry.getByRole("region", { name: "The reviewer's retelling" });
    const diffs = entry.getByRole("region", { name: "Differences from the brief" });
    const get = entry.getByRole("region", { name: "What you get" });
    expect(retelling).toHaveClass(styles.whatYouGet!);
    expect(diffs).toHaveClass(styles.whatYouGet!);
    expect(within(retelling).getByText("It builds B.")).toBeInTheDocument();
    expect(within(diffs).getByText("Not settled")).toBeInTheDocument();
    expect(within(diffs).queryByText("Because.")).toBeNull();
    const follows = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(diffs, get)).toBe(true);
    expect(follows(get, retelling)).toBe(true);
  });

  it("draws neither section without says", () => {
    show({ ...specItem, says: null });
    expect(screen.queryByRole("region", { name: "The reviewer's retelling" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Differences from the brief" })).toBeNull();
  });
});
