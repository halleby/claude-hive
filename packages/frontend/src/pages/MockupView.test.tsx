// The mockup's page: one tab per version over that version's kept frame
// (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md). The events module runs for real over a fake
// EventSource, fresh for each case, so its presence state doesn't carry between cases.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import type { CardDetail, HiveEvent, MockupInfo } from "@hive/shared";

class FakeSource {
  static all: FakeSource[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  readyState = 0;
  constructor(public url: string) {
    FakeSource.all.push(this);
  }
  close() {}
}

const VERSION_LIST = [
  { name: "A · Slider", folder: "a", page: "docs/mockups/c1/a/index.html" },
  { name: "B · Field", folder: "b", page: "docs/mockups/c1/b/index.html" },
  { name: "C · Stepper", folder: "c", page: "docs/mockups/c1/c/index.html" },
];
const VERSIONS: MockupInfo = {
  folder: "docs/mockups/c1",
  current: { kind: "versions", versions: VERSION_LIST },
  kept: null,
  files: [],
};

function detail(mockup: MockupInfo | null = VERSIONS): CardDetail {
  return {
    id: "c1", projectId: "p1", projectName: "flux", projectColor: "blue", projectIcon: "anchor",
    title: "Adjustable font", ideaTitle: "i", ideaText: "i", lane: "mockup", state: "needs-you",
    moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
    branch: null, worktreePath: null, brief: null, mockup, spec: null, specPath: null, plan: null, build: null,
    check: null, setup: null, setupPlace: null, port: null, feedback: null, shipAfterCheck: false, checklist: null,
    apps: [], appStopped: false, once: null, ticks: {}, issues: [], decisions: [], chat: [], pastChats: {},
    history: { plans: [], builds: [], checks: [], tryit: [] }, pending: null, turnRunning: false, landed: null,
    landing: false, sendBack: null, amendment: null, fromChat: null, sessionCount: 0, waitedBy: [],
  } as CardDetail;
}

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.pathname + location.search}</output>;
}

async function load(search = "", card: CardDetail = detail()) {
  vi.resetModules();
  const client = await import("../api/client");
  vi.spyOn(client.api, "card").mockResolvedValue(card);
  const presence = vi.spyOn(client.api, "presence").mockResolvedValue(undefined);
  const { MockupView } = await import("./MockupView");
  const view = render(
    <MemoryRouter initialEntries={[`/cards/c1/mockup${search}`]}>
      <Routes>
        <Route path="/cards/:id/mockup" element={<MockupView />} />
      </Routes>
      <Address />
    </MemoryRouter>,
  );
  const emit = (event: HiveEvent) => act(() => FakeSource.all[0]!.onmessage!({ data: JSON.stringify(event) }));
  return { view, presence, emit };
}

/** The page's first draw: under the whole suite's load it can take longer than a find's default second. */
const SLOW = { timeout: 5000 };
const address = () => screen.getByTestId("address").textContent;
const frames = (container: HTMLElement) => [...container.querySelectorAll("iframe")];
const shownFrame = (container: HTMLElement) => frames(container).find((frame) => !frame.hidden);

// The first import transforms the page and its parts; each case's own import then only evaluates them.
beforeAll(async () => {
  await import("./MockupView");
}, 30_000);

beforeEach(() => {
  FakeSource.all = [];
  localStorage.clear();
  vi.stubGlobal("EventSource", FakeSource);
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("which version shows", () => {
  it("shows the address's version, and remembers it", async () => {
    const { view } = await load("?version=b");
    expect(await screen.findByRole("tab", { name: "B · Field" }, SLOW)).toHaveAttribute("aria-selected", "true");
    expect(shownFrame(view.container)).toHaveAttribute("src", "/api/cards/c1/mockup/b/index.html");
    expect(shownFrame(view.container)).toHaveAttribute("title", "B · Field");
    expect(address()).toBe("/cards/c1/mockup?version=b");
    expect(JSON.parse(localStorage.getItem("hive.mockupVersion")!)).toEqual({ c1: "b" });
    expect(document.title).toBe("B · Field · Adjustable font · Claude Hive");
  });

  it("shows the version this browser showed last when the address has none, and writes it to the address", async () => {
    localStorage.setItem("hive.mockupVersion", JSON.stringify({ c1: "c", other: "a" }));
    const { view } = await load();
    expect(await screen.findByRole("tab", { name: "C · Stepper" }, SLOW)).toHaveAttribute("aria-selected", "true");
    expect(shownFrame(view.container)).toHaveAttribute("src", "/api/cards/c1/mockup/c/index.html");
    await waitFor(() => expect(address()).toBe("/cards/c1/mockup?version=c"));
  });

  it("shows the first version with nothing remembered", async () => {
    const { view } = await load();
    expect(await screen.findByRole("tab", { name: "A · Slider" }, SLOW)).toHaveAttribute("aria-selected", "true");
    expect(shownFrame(view.container)).toHaveAttribute("src", "/api/cards/c1/mockup/a/index.html");
    await waitFor(() => expect(address()).toBe("/cards/c1/mockup?version=a"));
    expect(JSON.parse(localStorage.getItem("hive.mockupVersion")!)).toEqual({ c1: "a" });
  });

  it("falls back past an address folder and a remembered folder that are no longer versions", async () => {
    localStorage.setItem("hive.mockupVersion", JSON.stringify({ c1: "c" }));
    await load("?version=gone");
    expect(await screen.findByRole("tab", { name: "C · Stepper" }, SLOW)).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(address()).toBe("/cards/c1/mockup?version=c"));
  });

  it("falls back to the first when the remembered folder is gone too", async () => {
    localStorage.setItem("hive.mockupVersion", JSON.stringify({ c1: "old" }));
    await load("?version=gone");
    expect(await screen.findByRole("tab", { name: "A · Slider" }, SLOW)).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(address()).toBe("/cards/c1/mockup?version=a"));
  });
});

describe("the tabs", () => {
  it("draws a tab list named Versions, the selected tab alone in the Tab order, each tab controlling its frame", async () => {
    const { view } = await load("?version=a");
    const list = await screen.findByRole("tablist", { name: "Versions" }, SLOW);
    const tabs = screen.getAllByRole("tab");
    expect(list).toContainElement(tabs[0]!);
    expect(tabs.map((tab) => tab.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    const frame = shownFrame(view.container)!;
    expect(tabs[0]).toHaveAttribute("aria-controls", frame.id);
    expect(frame).toHaveAttribute("aria-labelledby", tabs[0]!.id);
    expect(frame).toHaveAttribute("role", "tabpanel");
    expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-forms allow-popups allow-modals");
    expect(screen.getByRole("img", { name: "Claude Hive" })).toBeInTheDocument();
    expect(screen.getByText("Adjustable font")).toBeInTheDocument();
  });

  it("keeps the earlier frame in the page, hidden, when a tab shows another version", async () => {
    const { view } = await load("?version=a");
    fireEvent.click(await screen.findByRole("tab", { name: "B · Field" }, SLOW));
    expect(screen.getByRole("tab", { name: "B · Field" })).toHaveAttribute("aria-selected", "true");
    expect(address()).toBe("/cards/c1/mockup?version=b");
    const [a, b] = frames(view.container);
    expect(a).toHaveAttribute("src", "/api/cards/c1/mockup/a/index.html");
    expect(a!.hidden).toBe(true);
    expect(b).toHaveAttribute("src", "/api/cards/c1/mockup/b/index.html");
    expect(b!.hidden).toBe(false);
    fireEvent.click(screen.getByRole("tab", { name: "A · Slider" }));
    expect(frames(view.container)[0]).toBe(a);
    expect(a!.hidden).toBe(false);
    expect(b!.hidden).toBe(true);
  });

  it("moves the selection and the focus with ← → round the ends, and Home and End", async () => {
    await load("?version=a");
    const a = await screen.findByRole("tab", { name: "A · Slider" }, SLOW);
    const b = screen.getByRole("tab", { name: "B · Field" });
    const c = screen.getByRole("tab", { name: "C · Stepper" });
    a.focus();
    fireEvent.keyDown(a, { key: "ArrowRight" });
    expect(b).toHaveAttribute("aria-selected", "true");
    expect(b).toHaveFocus();
    fireEvent.keyDown(b, { key: "End" });
    expect(c).toHaveAttribute("aria-selected", "true");
    expect(c).toHaveFocus();
    fireEvent.keyDown(c, { key: "ArrowRight" });
    expect(a).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(a, { key: "ArrowLeft" });
    expect(c).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(c, { key: "Home" });
    expect(a).toHaveAttribute("aria-selected", "true");
    expect(a).toHaveFocus();
    expect(address()).toBe("/cards/c1/mockup?version=a");
  });
});

describe("live", () => {
  it("drops the bar and shows the page alone when a pick makes the mockup a page", async () => {
    const { view, emit } = await load("?version=b");
    await screen.findByRole("tablist", {}, SLOW);
    emit({
      type: "mockup.updated",
      cardId: "c1",
      mockup: { ...VERSIONS, current: { kind: "pages", page: "docs/mockups/c1/b/index.html" }, picked: { name: "B · Field", others: ["a", "c"], told: false } },
    });
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(frames(view.container)).toHaveLength(1);
    expect(frames(view.container)[0]).toHaveAttribute("src", "/api/cards/c1/mockup/b/index.html");
    expect(frames(view.container)[0]).toHaveAttribute("title", "B · Field");
    await waitFor(() => expect(address()).toBe("/cards/c1/mockup"));
    expect(document.title).toBe("Adjustable font · Claude Hive");
  });

  it("keeps the shown version through a new set of versions while its folder is still one, and drops a gone frame", async () => {
    const { view, emit } = await load("?version=b");
    fireEvent.click(await screen.findByRole("tab", { name: "A · Slider" }, SLOW));
    fireEvent.click(screen.getByRole("tab", { name: "B · Field" }));
    expect(frames(view.container)).toHaveLength(2);
    emit({ type: "mockup.updated", cardId: "c1", mockup: { ...VERSIONS, current: { kind: "versions", versions: VERSION_LIST.slice(1) } } });
    expect(screen.getByRole("tab", { name: "B · Field" })).toHaveAttribute("aria-selected", "true");
    expect(frames(view.container).map((frame) => frame.getAttribute("src"))).toEqual(["/api/cards/c1/mockup/b/index.html"]);
  });
});

describe("the other states", () => {
  it("says when the card has no mockup yet", async () => {
    await load("", detail(null));
    expect(await screen.findByText("This card has no mockup yet.", {}, SLOW)).toBeInTheDocument();
  });

  it("links a Claude Design mockup in a new tab", async () => {
    await load("", detail({ ...VERSIONS, current: { kind: "link", url: "https://claude.ai/design/abc" } }));
    expect(await screen.findByText(/This mockup is a Claude Design link:/, {}, SLOW)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "https://claude.ai/design/abc" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener");
  });

  it("says when the card is gone", async () => {
    const { emit } = await load("?version=a");
    await screen.findByRole("tablist", {}, SLOW);
    emit({ type: "card.deleted", cardId: "c1" } as HiveEvent);
    expect(screen.getByText("This card is gone.")).toBeInTheDocument();
  });
});

describe("presence", () => {
  it("posts inFront false while it shows, also with the focus, and its real state again after unmount", async () => {
    const { view, presence } = await load("?version=a");
    await screen.findByRole("tablist", {}, SLOW);
    expect(presence).toHaveBeenLastCalledWith(expect.objectContaining({ inFront: false }));
    act(() => FakeSource.all[0]!.onopen!());
    expect(presence).toHaveBeenLastCalledWith(expect.objectContaining({ inFront: false }));
    expect(presence).not.toHaveBeenCalledWith(expect.objectContaining({ inFront: true }));
    view.unmount();
    expect(presence).toHaveBeenLastCalledWith(expect.objectContaining({ inFront: true }));
  });
});
