// Unsent text across a restart's reload, the restart wait, and Home's line
// (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, The page).
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse, CardSummary, LastRestart, ProjectSummary, RoleInfo, Rulebook as RulebookData } from "@hive/shared";

vi.mock("../api/events", async () => {
  const t = await import("./restartTest");
  return { useHiveEvents: t.useHiveEvents, useStreamOpen: t.useStreamOpen, subscribe: () => () => {}, onStreamOpen: () => () => {} };
});

import { api } from "../api/client";
import { CardTile } from "./CardTile";
import { ChatLog } from "./ChatLog";
import { MiniTile } from "./MiniTile";
import { NewIdea } from "./NewIdea";
import { NewIdeaProvider } from "./newIdeaContext";
import { RestartLine } from "./RestartLine";
import { RestartProvider } from "./restart";
import { restartInfo } from "./restartFixtures";
import { Rulebook } from "./Rulebook";
import { TextBox } from "./ui/TextBox";
import { saveUnsent } from "./unsentText";

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Box({ keep }: { keep?: string | false }) {
  const [text, setText] = useState("");
  return (
    <TextBox aria-label="Reply" keep={keep} value={text} onChange={(e) => setText(e.target.value)} onSend={() => {}} canSend={false} />
  );
}

describe("unsent text in a TextBox", () => {
  it("is saved before the reload, comes back once, and the copy is removed", async () => {
    const user = userEvent.setup();
    const first = render(<Box />);
    await user.type(screen.getByRole("textbox", { name: "Reply" }), "half a reply");
    saveUnsent();
    expect(sessionStorage.length).toBe(1);
    first.unmount();

    render(<Box />);
    expect(screen.getByRole("textbox", { name: "Reply" })).toHaveValue("half a reply");
    expect(sessionStorage.length).toBe(0);
    cleanup();

    render(<Box />);
    expect(screen.getByRole("textbox", { name: "Reply" })).toHaveValue("");
  });

  // docs/changelog/2026-12-23-the-page-keeps-what-you-typed.md
  it("puts an edit back over the words the box starts with, and saves nothing for one you didn't change", async () => {
    function Idea() {
      const [text, setText] = useState("The saved idea.");
      return <TextBox aria-label="Idea" value={text} onChange={(e) => setText(e.target.value)} onSend={() => {}} canSend={false} />;
    }
    const user = userEvent.setup();
    const first = render(<Idea />);
    saveUnsent();
    expect(sessionStorage.length).toBe(0);
    await user.type(screen.getByRole("textbox"), " And more.");
    saveUnsent();
    first.unmount();
    render(<Idea />);
    expect(screen.getByRole("textbox")).toHaveValue("The saved idea. And more.");
    expect(sessionStorage.length).toBe(0);
  });

  it("saves nothing for an empty box, and nothing for a box that keeps false", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <>
        <Box />
        <Box keep={false} />
      </>,
    );
    const boxes = screen.getAllByRole("textbox");
    await user.type(boxes[1]!, "not kept");
    saveUnsent();
    expect(sessionStorage.length).toBe(0);
    unmount();
  });

  it("keeps two boxes with the same label apart", async () => {
    const user = userEvent.setup();
    const first = render(
      <>
        <Box />
        <Box />
      </>,
    );
    const boxes = screen.getAllByRole("textbox");
    await user.type(boxes[0]!, "one");
    await user.type(boxes[1]!, "two");
    saveUnsent();
    first.unmount();
    render(
      <>
        <Box />
        <Box />
      </>,
    );
    const again = screen.getAllByRole("textbox");
    expect(again[0]).toHaveValue("one");
    expect(again[1]).toHaveValue("two");
  });
});

describe("unsent text in New idea", () => {
  const project = { id: "p1", name: "flux", path: "/r/p1" } as unknown as ProjectSummary;
  const form = () =>
    render(
      <NewIdeaProvider>
        <NewIdea />
      </NewIdeaProvider>,
    );

  it("saves the title and the idea, and fills them when the form next opens", async () => {
    vi.spyOn(api, "board").mockResolvedValue({ projects: [project], cards: [], chats: [] } as BoardResponse);
    vi.spyOn(api, "waitOptions").mockResolvedValue({ options: [] });
    const user = userEvent.setup();
    const first = form();
    await user.click(screen.getByRole("button", { name: "New idea" }));
    await user.type(await screen.findByLabelText("Title"), "Bigger font");
    await user.type(screen.getByLabelText("Idea"), "Make it adjustable.");
    saveUnsent();
    first.unmount();

    form();
    expect(sessionStorage.length).toBe(2);
    await user.click(screen.getByRole("button", { name: "New idea" }));
    expect(await screen.findByLabelText("Title")).toHaveValue("Bigger font");
    expect(screen.getByLabelText("Idea")).toHaveValue("Make it adjustable.");
    expect(sessionStorage.length).toBe(0);
  });
});

describe("unsent text in the rulebook editor", () => {
  const project: ProjectSummary = { id: "p1", name: "flux", path: "~/work/flux", trustWarning: false, notify: true, color: "blue", icon: "anchor" };
  const roles = [] as RoleInfo[];
  const book: RulebookData = {
    path: "docs/hive/rulebook.md",
    blob: "blob1",
    groups: [{ role: null, rules: ["Use the existing button styles"] }],
    unread: 0,
    changed: null,
  };

  async function show() {
    vi.spyOn(api, "rulebook").mockResolvedValue(book);
    vi.spyOn(api, "roles").mockResolvedValue({ roles });
    const view = render(<Rulebook project={project} />);
    await waitFor(() => expect(screen.queryByText("Loading the rulebook…")).toBeNull());
    return view;
  }

  it("saves an edit and gives it back, once, when Edit is pressed after the reload", async () => {
    const user = userEvent.setup();
    const first = await show();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    await user.type(box, " and more");
    saveUnsent();
    expect(sessionStorage.length).toBe(1);
    first.unmount();

    await show();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Use the existing button styles and more");
    expect(sessionStorage.length).toBe(0);
  });

  it("saves nothing for an editor with no change", async () => {
    const user = userEvent.setup();
    await show();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    saveUnsent();
    expect(sessionStorage.length).toBe(0);
  });
});

describe("waits for the restart", () => {
  const waiting = { kind: "restart" } as const;
  const card: CardSummary = {
    id: "c1",
    projectId: "p1",
    title: "Dark theme",
    lane: "build",
    state: "working",
    moveError: null,
    queuePlace: null,
    waiting,
    turnStatus: null,
    waitsFor: [],
  };

  it("shows on a card tile with the hourglass", () => {
    const { container } = render(<CardTile card={card} />);
    expect(screen.getByText("Waits for the restart")).toBeTruthy();
    expect(container.querySelector("[data-icon='badges.restart-wait']")).not.toBeNull();
  });

  it("shows on a mini tile with the hourglass, and in its name", () => {
    const { container } = render(
      <MemoryRouter>
        <MiniTile card={card} mark={{ color: "blue", icon: "anchor" }} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Waits for the restart")).toBeTruthy();
    expect(container.querySelector("[data-icon='badges.restart-wait']")).not.toBeNull();
    expect(screen.getByRole("link").getAttribute("aria-label")).toContain("Waits for the restart");
  });

  it("shows in a chat's log", () => {
    render(
      <MemoryRouter>
        <ChatLog items={[]} streaming="" streamingFrom="project-chat" activity={null} turnRunning waiting={waiting} pending={null} onError={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Waits for the restart")).toBeTruthy();
  });
});

describe("Home's line", () => {
  const commit = (n: number) => ({ sha: `${n}`.repeat(40), subject: `Commit ${n}`, at: new Date().toISOString() });
  const last = (over: Partial<LastRestart>): LastRestart => ({
    kind: "updated",
    from: "2c6a542bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    to: "e5b07d4aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    version: "v0.1.0-134-ge5b07d4",
    newCommits: [commit(1), commit(2), commit(3)],
    count: 3,
    resumed: 0,
    waitsForYou: 0,
    heldStarted: 0,
    failedStep: null,
    down: false,
    output: [],
    log: null,
    at: new Date().toISOString(),
    ...over,
  });

  async function show(lastRestart: LastRestart) {
    vi.spyOn(api, "restart").mockResolvedValue(restartInfo({ lastRestart }));
    render(
      <RestartProvider>
        <RestartLine />
      </RestartProvider>,
    );
    return screen.findByLabelText("The last restart");
  }

  it("says Updated with the version and What's new, which shows the commits", async () => {
    const user = userEvent.setup();
    const line = await show(last({ resumed: 1, waitsForYou: 1, heldStarted: 2 }));
    expect(line.textContent).toContain("Updated. The hive restarted on v0.1.0-134-ge5b07d4, with 3 new commits.");
    expect(line.textContent).toContain("1 turn cut off has resumed. 1 waits for you.");
    expect(line.textContent).toContain("The held turns have started.");
    expect(within(line).queryByText("Commit 1")).toBeNull();
    await user.click(within(line).getByRole("button", { name: "What's new" }));
    expect(within(line).getByText("Commit 1")).toBeTruthy();
  });

  it("says Restarted, and leaves out the turns sentence when both counts are 0", async () => {
    const line = await show(last({ kind: "restarted", count: 0, newCommits: [] }));
    expect(line.textContent).toContain("Restarted on v0.1.0-134-ge5b07d4.");
    expect(line.textContent).not.toContain("cut off");
    expect(line.textContent).not.toContain("held turns");
    expect(within(line).queryByRole("button", { name: "What's new" })).toBeNull();
  });

  it("says a rollback in the stopped tint, with the step, the output and the log", async () => {
    const user = userEvent.setup();
    const line = await show(
      last({ kind: "rolled-back", failedStep: "install", output: ["npm ERR! boom"], log: "C:\\hive\\logs\\r.log" }),
    );
    expect(line.getAttribute("data-tone")).toBe("stopped");
    expect(line.querySelector("[data-icon='badges.stopped']")).not.toBeNull();
    expect(line.textContent).toContain(
      "The update didn't start, so the hive went back to 2c6a542 and started that again. Installing dependencies failed.",
    );
    expect(within(line).queryByText("npm ERR! boom")).toBeNull();
    await user.click(within(line).getByRole("button", { name: "Show the output" }));
    expect(within(line).getByText("npm ERR! boom")).toBeTruthy();
    expect(within(line).getByText("C:\\hive\\logs\\r.log")).toBeTruthy();
  });

  it("says the old version didn't start either when the hive was down", async () => {
    const line = await show(last({ kind: "rolled-back", failedStep: "start", down: true }));
    expect(line.textContent).toMatch(/The update didn't start, and \w{7} didn't start again either, so the hive\s+was started by hand\./);
    expect(line.textContent).not.toContain("started that again");
  });

  it("Close sends DELETE and the line goes", async () => {
    const user = userEvent.setup();
    const close = vi.spyOn(api, "closeLastRestart").mockResolvedValue(restartInfo());
    const line = await show(last({}));
    await user.click(within(line).getByRole("button", { name: "Close" }));
    expect(close).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByLabelText("The last restart")).toBeNull());
  });

  it("shows nothing on a phone", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const spy = vi.spyOn(api, "restart").mockResolvedValue(restartInfo({ lastRestart: last({}) }));
    render(
      <RestartProvider>
        <RestartLine />
      </RestartProvider>,
    );
    await act(async () => {});
    expect(spy).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("The last restart")).toBeNull();
  });
});

// docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md, Following a new version.
describe("unsent text at phone width", () => {
  it("is saved before the version reload", async () => {
    const { stream } = await import("./restartTest");
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 40rem)",
      addEventListener() {},
      removeEventListener() {},
    }));
    let savedAtReload: number | null = null;
    const reload = vi.fn(() => {
      savedAtReload = sessionStorage.length;
    });
    vi.stubGlobal("location", { ...window.location, pathname: "/", reload });
    vi.spyOn(api, "health").mockResolvedValue({ status: "ok", version: "v9.9.9-1-gabcdef0" });
    const restart = vi.spyOn(api, "restart").mockResolvedValue(restartInfo());
    const user = userEvent.setup();
    render(
      <RestartProvider>
        <Box />
      </RestartProvider>,
    );
    await user.type(screen.getByRole("textbox", { name: "Reply" }), "half a reply");
    act(() => stream.open());
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    // The reply's copy plus the reload mark.
    expect(savedAtReload).toBe(2);
    const values = Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.getItem(sessionStorage.key(i)!));
    expect(values).toContain("half a reply");
    expect(restart).not.toHaveBeenCalled();
  });
});
