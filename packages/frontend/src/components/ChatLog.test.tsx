import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatAuthor, ChatItem, PendingItem } from "@hive/shared";
import { ChatItems, ChatLog } from "./ChatLog";
import { imageUrl } from "../api/client";
import { planWaitLine } from "./cardFixtures";

afterEach(() => vi.restoreAllMocks());

const message = (id: string, from: ChatAuthor, text: string, cardId?: string): ChatItem => ({
  kind: "message",
  id,
  at: "t",
  from,
  text,
  ...(cardId ? { cardId } : {}),
});

function items(list: ChatItem[]) {
  return render(
    <MemoryRouter>
      <ChatItems items={list} />
    </MemoryRouter>,
  ).container;
}

function log(streaming: string, streamingFrom: ChatAuthor = "project-chat") {
  return render(
    <MemoryRouter>
      <ChatLog
        items={[]}
        streaming={streaming}
        streamingFrom={streamingFrom}
        activity={null}
        turnRunning
        pending={null}
        onError={() => {}}
      />
    </MemoryRouter>,
  ).container;
}

const RICH = "Some **bold** and `code`:\n\n- one\n- two\n\nSee [the docs](https://docs.example/x).";

describe("images in your messages", () => {
  const id = "0b6d7c4e-1f2a-4b3c-8d9e-0a1b2c3d4e5f";
  it("shows a marker as a thumbnail for you, and leaves another author's text alone", () => {
    const container = items([message("1", "you", `Look\n\n[[image:${id}]]`), message("2", "product-owner", "ok")]);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(imageUrl(id));
    expect(container.textContent).not.toContain("[[image");
    expect(container.textContent).toContain("Look");
  });
  it("draws a bubble of only thumbnails for images alone", () => {
    const container = items([message("1", "you", `[[image:${id}]]`)]);
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.querySelector("p")).toBeNull();
  });
});

describe("ChatItems", () => {
  it.each(["spec-writer", "you"] as const)("renders a message from %s as Markdown", (from) => {
    const container = items([message("m1", from, RICH)]);
    expect(container.querySelector('[data-variant="chat"]')).not.toBeNull();
    expect(container.querySelector("strong")).toHaveTextContent("bold");
    expect(container.querySelector("code")).toHaveTextContent("code");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["one", "two"]);
    const link = screen.getByRole("link", { name: "the docs" });
    expect(link).toHaveAttribute("href", "https://docs.example/x");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("shows two lines split by one line break on separate lines in your bubble", () => {
    const container = items([message("m1", "you", "first line\nsecond line")]);
    const paragraph = container.querySelector('[data-from="you"] p')!;
    expect(paragraph.querySelector("br")).not.toBeNull();
    expect(paragraph.firstChild?.textContent).toBe("first line");
    expect(paragraph.lastChild?.textContent).toMatch(/second line$/);
  });

  it("keeps a hive note plain, and a message with a cardId the link to its card", () => {
    const container = items([
      message("n1", "hive", "A **plain** note"),
      message("n2", "project-chat", "Made an idea: **T**", "c9"),
    ]);
    const note = container.querySelector('p[data-from="hive"]')!;
    expect(note).toHaveTextContent("A **plain** note");
    expect(note.querySelector("strong")).toBeNull();
    const link = screen.getByRole("link", { name: "Made an idea: **T**" });
    expect(link).toHaveAttribute("href", "/cards/c9");
    expect(link).not.toHaveAttribute("target");
    expect(container.querySelector('[data-variant="chat"]')).toBeNull();
  });

  it("links only the first line of a note about a card, and keeps what an edit replaced as plain text after it", () => {
    const container = items([message("n1", "hive", "Changed an idea: T.\nText was: one\ntwo", "c9")]);
    expect(screen.getByRole("link")).toHaveTextContent(/^Changed an idea: T\.$/);
    expect(container.querySelector('p[data-from="hive"]')!.textContent).toContain("T.\nText was: one\ntwo");
  });

  it("keeps an error line plain text, with no buttons", () => {
    const container = items([{ kind: "error", id: "e1", at: "t", message: "Failed: **x**", actions: ["retry"] }]);
    const bubble = container.querySelector('[data-from="error"]')! as HTMLElement;
    expect(bubble.querySelector("p")).toHaveTextContent("Failed: **x**");
    expect(bubble.querySelector('[data-variant="chat"]')).toBeNull();
    expect(within(bubble).queryByRole("button")).toBeNull();
  });
});

describe("ChatLog's streaming bubble", () => {
  it("renders the reply being written as Markdown", () => {
    const container = log("# Draft brief\n\nThe problem is");
    expect(container.querySelector("[data-streaming]")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Draft brief" })).toBeInTheDocument();
  });

  it("renders an unclosed code fence as a code block to the end", () => {
    const container = log("Here:\n\n```ts\nconst a = 1;\nconst b");
    const code = container.querySelector("[data-streaming] pre > code");
    expect(code).not.toBeNull();
    expect(code).toHaveTextContent("const a = 1; const b");
  });
});

describe("ChatLog's activity line", () => {
  const renderLog = (over: Partial<Parameters<typeof ChatLog>[0]> = {}) =>
    render(
      <MemoryRouter>
        <ChatLog
          items={[]}
          streaming=""
          streamingFrom="product-owner"
          activity={null}
          turnRunning
          pending={null}
          onError={() => {}}
          {...over}
        />
      </MemoryRouter>,
    );
  const line = (container: HTMLElement) => container.querySelector("p[data-working], p:has(> span)")!;

  it("moves on Thinking…, keeps the same element for a tool line, and goes when text streams in", () => {
    const { container, rerender } = renderLog();
    const p = screen.getByText("Thinking…").closest("p")!;
    expect(p).toHaveAttribute("data-working");
    expect(p.querySelector("svg")).not.toBeNull();
    const span = screen.getByText("Thinking…");
    const again = (props: Partial<Parameters<typeof ChatLog>[0]>) =>
      rerender(
        <MemoryRouter>
          <ChatLog items={[]} streaming="" streamingFrom="product-owner" activity={null} turnRunning pending={null} onError={() => {}} {...props} />
        </MemoryRouter>,
      );
    again({ activity: "reading src/x.ts…" });
    expect(screen.getByText("reading src/x.ts…")).toBe(span);
    expect(screen.getByText("reading src/x.ts…").closest("p")).toBe(p);
    again({ streaming: "Some text" });
    expect(container.querySelector("p[data-working]")).toBeNull();
    expect(screen.queryByText("Thinking…")).toBeNull();
  });

  it("shows a limit wait and an api wait still: the hourglass in front, no hive mark", () => {
    const limit = renderLog({ waiting: { kind: "limit", name: "5-hour limit", resetsAt: "2026-11-30T15:50:00Z" } });
    const p = line(limit.container);
    expect(p).not.toHaveAttribute("data-working");
    expect(p).toHaveAttribute("data-wait");
    expect(p.querySelectorAll("svg")).toHaveLength(1);
    expect(p.querySelector("svg")).toHaveAttribute("data-icon", "badges.limit-wait");
    expect(p.querySelector("polygon")).toBeNull();
    limit.unmount();
    const api = renderLog({ waiting: { kind: "api", attempt: 1, of: 3, at: new Date(Date.now() + 24_000).toISOString() } });
    expect(api.container.querySelector("p[data-working]")).toBeNull();
    expect(api.container.querySelector("polygon")).toBeNull();
    expect(api.container.querySelector("svg")).toHaveAttribute("data-icon", "badges.limit-wait");
    expect(api.container.textContent).toMatch(/again in/);
  });

  it("shows an activity flagged as a wait still, with the hourglass, and the same activity without the flag moving", () => {
    const wait = renderLog({ activity: "Trying the committer again in 30 s", activityWait: true });
    const waiting = wait.container.querySelector("p[data-wait]")!;
    expect(waiting).toHaveTextContent("Trying the committer again in 30 s");
    expect(waiting).not.toHaveAttribute("data-working");
    expect(waiting.querySelector("svg")).toHaveAttribute("data-icon", "badges.limit-wait");
    expect(waiting.querySelector("polygon")).toBeNull();
    wait.unmount();
    renderLog({ activity: "Trying the committer again in 30 s" });
    expect(screen.getByText("Trying the committer again in 30 s").closest("p")).toHaveAttribute("data-working");
  });

  it("stills a tool's line left above a permission or question that waits for you, and moves it again once answered", () => {
    const permission: PendingItem = { id: "p1", kind: "permission", toolName: "Bash", detail: "npm test" };
    const { rerender } = renderLog({ activity: "running npm test…", pending: permission });
    const p = screen.getByText("running npm test…").closest("p")!;
    expect(p).not.toHaveAttribute("data-working");
    expect(p.querySelector("svg")).toBeNull();
    const question: PendingItem = {
      id: "q1",
      kind: "question",
      questions: [{ question: "Round up or down?", header: "Rounding", options: [{ label: "Up", description: "" }], multiSelect: false }],
    };
    const again = (pending: PendingItem | null) =>
      rerender(
        <MemoryRouter>
          <ChatLog items={[]} streaming="" streamingFrom="product-owner" activity="running npm test…" turnRunning pending={pending} onError={() => {}} />
        </MemoryRouter>,
      );
    again(question);
    expect(screen.getByText("running npm test…").closest("p")).not.toHaveAttribute("data-working");
    again(null);
    expect(screen.getByText("running npm test…").closest("p")).toHaveAttribute("data-working");
  });

  it("moves in a project chat, which has no activityWait", () => {
    renderLog({ streamingFrom: "project-chat" });
    expect(screen.getByText("Thinking…").closest("p")).toHaveAttribute("data-working");
  });
});

describe("a plan's wait line", () => {
  it("says the lead, what's missing, the card it comes with and the advice, as a status", () => {
    const container = items([planWaitLine()]);
    const status = within(container).getByRole("status");
    expect(status).toHaveTextContent("The plan has to wait for code that isn't in this card's worktree.");
    expect(status).toHaveTextContent("Missing the printer table");
    expect(status).toHaveTextContent("It comes with “Phase 1” (Build).");
    expect(status).toHaveTextContent("Retry once “Phase 1” has landed: every planner turn first brings in the latest main.");
    expect(status).toHaveTextContent("Or Park the card: in Ideas it waits for that card");
    expect(within(status).getByRole("link", { name: "“Phase 1”" })).toHaveAttribute("href", "/cards/w1");
  });

  it("says a card that landed is on main now, with its lane, and advises Retry", () => {
    // docs/changelog/2026-12-23-planner-brings-in-the-latest-main.md
    const status = within(items([planWaitLine({ id: "w1", title: "Phase 1", lane: "done" })])).getByRole("status");
    expect(status).toHaveTextContent("It comes with “Phase 1” (Done).");
    expect(status).toHaveTextContent("“Phase 1” is on main now, so Retry: every planner turn first brings in the latest main.");
    expect(status).not.toHaveTextContent("Park");
  });

  it("is drawn as a wait (the needs-you tint), never as an error", () => {
    const container = items([planWaitLine()]);
    expect(container.querySelector('[data-from="wait"]')).not.toBeNull();
    expect(container.querySelector('[data-from="error"]')).toBeNull();
  });

  it("carries no buttons: the page draws the wait's actions in its lane bar", () => {
    const container = items([planWaitLine()]);
    expect(within(container).queryByRole("button")).toBeNull();
  });

  it("shows the message as written, with no link, when it names no card", () => {
    const container = items([planWaitLine(null)]);
    expect(within(container).getByRole("status")).toHaveTextContent("Missing the printer table.");
    expect(within(container).queryByRole("link")).toBeNull();
  });
});

describe("ChatLog with the lead outside", () => {
  const question: PendingItem = {
    id: "q1",
    kind: "question",
    questions: [{ question: "Round up or down?", header: "Rounding", options: [{ label: "Up", description: "" }], multiSelect: false }],
  };
  const err = (id: string): ChatItem => ({ kind: "error", id, at: "t", message: `Failed ${id}`, actions: [] });
  const renderLog = (over: Partial<Parameters<typeof ChatLog>[0]> = {}) =>
    render(
      <MemoryRouter>
        <ChatLog items={[]} streaming="" streamingFrom="developer" activity={null} turnRunning={false} pending={null} onError={() => {}} {...over} />
      </MemoryRouter>,
    );

  it("draws the question card in the log by default, and leaves it out with leadOutside", () => {
    renderLog({ pending: question });
    expect(screen.getByText("Round up or down?")).toBeInTheDocument();
    cleanup();
    renderLog({ pending: question, leadOutside: true });
    expect(screen.queryByText("Round up or down?")).toBeNull();
  });

  it("leaves out a last error or wait line, and keeps an error line that isn't last", () => {
    renderLog({ items: [err("a"), message("m", "developer", "Hello"), err("b")], leadOutside: true });
    expect(screen.getByText("Failed a")).toBeInTheDocument();
    expect(screen.getByText("Hello")).toBeInTheDocument();
    expect(screen.queryByText("Failed b")).toBeNull();
    cleanup();
    const { container } = renderLog({ items: [message("m", "developer", "Hello"), planWaitLine()], leadOutside: true });
    expect(container.querySelector('[data-from="wait"]')).toBeNull();
    cleanup();
    renderLog({ items: [err("a"), message("m", "developer", "Hello"), err("b")] });
    expect(screen.getByText("Failed b")).toBeInTheDocument();
  });

  // The page leads with the question alone, so an error line behind it stays at the log's end.
  it("keeps a last error line in the log while a question waits, and leaves out only the question card", () => {
    renderLog({ items: [message("m", "developer", "Hello"), err("b")], pending: question, leadOutside: true });
    expect(screen.getByText("Failed b")).toBeInTheDocument();
    expect(screen.queryByText("Round up or down?")).toBeNull();
  });

  it("keeps the activity line inside the log, and gives an error line no buttons", () => {
    renderLog({ items: [err("a")], turnRunning: true });
    const log = screen.getByRole("log");
    expect(within(log).getByText("Thinking…")).toBeInTheDocument();
    expect(within(log).queryByRole("button")).toBeNull();
  });
});

describe("run-grouped names", () => {
  const nameOf = (container: HTMLElement, index: number) => container.querySelectorAll('[data-from="developer"]:not([class*="bubble"])')[index];
  const labels = (container: HTMLElement) => Array.from(container.querySelectorAll("span")).filter((s) => /^(Developer|You)$/.test(s.textContent ?? ""));
  const hidden = (el: Element) => el.className.includes("visuallyHidden");

  it("hides the second name of two messages from one author, but keeps it for screen readers", () => {
    const container = items([message("a", "developer", "One"), message("b", "developer", "Two")]);
    const names = labels(container);
    expect(names).toHaveLength(2);
    expect(hidden(names[0]!)).toBe(false);
    expect(hidden(names[1]!)).toBe(true);
    expect(container).toHaveTextContent("DeveloperOneDeveloperTwo");
    expect(nameOf(container, 0)).toBeDefined();
  });

  it("shows the name again after a Hive note or an error line, and after another author", () => {
    const container = items([
      message("a", "developer", "One"),
      message("n", "hive", "A note"),
      message("b", "developer", "Two"),
      { kind: "error", id: "e", at: "t", message: "Failed", actions: [] },
      message("c", "developer", "Three"),
      message("d", "you", "Reply"),
      message("e2", "developer", "Four"),
    ]);
    const names = labels(container);
    expect(names.map(hidden)).toEqual([false, false, false, false, false]);
  });

  it("applies the same rule to the streaming bubble, against the last item", () => {
    const run = (list: ChatItem[]) =>
      render(
        <MemoryRouter>
          <ChatLog items={list} streaming="Writing" streamingFrom="developer" activity={null} turnRunning pending={null} onError={() => {}} />
        </MemoryRouter>,
      ).container;
    const after = run([message("a", "developer", "One")]);
    expect(hidden(labels(after)[1]!)).toBe(true);
    cleanup();
    const afterNote = run([message("a", "developer", "One"), message("n", "hive", "Note")]);
    expect(hidden(labels(afterNote)[1]!)).toBe(false);
  });
});
