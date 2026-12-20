// Each place that draws a mark beside a name stands it in a MarkSlot, as the slot's only child
// (docs/specs/2026-12-15-project-marks-the-same-size-and-in-line.md, On the name: ui/MarkSlot).
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardResponse, CardDetail, ProjectIdeas, ProjectSummary } from "@hive/shared";
import type { CardLive } from "./cardState";

vi.mock("./Header", () => ({ Header: () => null }));
vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));
const liveCard = vi.hoisted(() => ({ current: null as CardLive | null }));
vi.mock("./useCardLive", () => ({
  useCardLive: () => ({ live: liveCard.current, error: null, reload: async () => {}, gone: false }),
}));

import { api } from "../api/client";
import { Card } from "../pages/Card";
import { Ideas } from "../pages/Ideas";
import { Projects } from "../pages/Projects";
import { FolderHead } from "./FolderHead";
import { FolderRow } from "./FolderRow";
import { HomeProjectHeading } from "./HomeProjectHeading";
import { NewIdeaProvider } from "./newIdeaContext";
import { CardBand } from "./PageFrame";
import { ProjectFilter } from "./ProjectFilter";
import { ProjectFilterProvider } from "./projectFilterContext";
import { ProjectHeading } from "./ProjectHeading";

const flux: ProjectSummary = { id: "p1", name: "flux", path: "/w/flux", trustWarning: false, notify: true, color: "teal", icon: "anchor" };
const hive: ProjectSummary = { id: "p2", name: "hive", path: "/w/hive", trustWarning: false, notify: true, color: "blue", icon: "anchor" };
const one: ProjectSummary = { id: "p3", name: "one", path: "/w/apps/one", trustWarning: false, notify: true, color: "red", icon: "anchor" };
const two: ProjectSummary = { id: "p4", name: "two", path: "/w/apps/two", trustWarning: false, notify: true, color: "green", icon: "anchor" };

/** The slot around `inner`: of the right size, with `inner` as its only child. */
function expectSlotted(inner: Element | null, size: "lg" | "md" | "sm") {
  expect(inner).not.toBeNull();
  const slot = inner!.parentElement!;
  expect(slot).toHaveAttribute("data-mark-slot");
  expect(slot).toHaveAttribute("data-size", size);
  expect(slot.children).toHaveLength(1);
  expect(slot.firstElementChild).toBe(inner);
}

const pickerButton = (name: string) => screen.getByRole("button", { name: `Color and icon of ${name}` });
const markOf = (root: Element) => root.querySelector("[data-project-color]");

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the mark slot in each place", () => {
  it("Home's project heading holds the picker's button, large, and a row's small", () => {
    const { unmount } = render(
      <MemoryRouter>
        <HomeProjectHeading project={flux} chats={[]} ideas={0} />
      </MemoryRouter>,
    );
    expectSlotted(pickerButton("flux"), "lg");
    unmount();
    render(
      <MemoryRouter>
        <HomeProjectHeading project={flux} chats={[]} ideas={0} size="row" />
      </MemoryRouter>,
    );
    expectSlotted(pickerButton("flux"), "sm");
  });

  it("a Projects row holds the picker's button, large", async () => {
    vi.spyOn(api, "rulebook").mockResolvedValue({ path: "docs/hive/rulebook.md", blob: null, groups: [], unread: 0, changed: null });
    vi.spyOn(api, "roles").mockResolvedValue({ roles: [] });
    vi.spyOn(api, "listProjects").mockResolvedValue({ projects: [flux] });
    render(
      <MemoryRouter>
        <Projects />
      </MemoryRouter>,
    );
    const row = await screen.findByRole("region", { name: "flux" });
    expectSlotted(within(row).getByRole("button", { name: "Color and icon of flux" }), "lg");
  });

  it("the Board's project heading holds the mark, large", () => {
    render(<ProjectHeading project={flux} onBoard={() => {}} />);
    expectSlotted(markOf(screen.getByRole("heading", { name: "flux" })), "lg");
  });

  it("a folder's row and its head hold the folder mark, large", () => {
    const { unmount } = render(
      <MemoryRouter>
        <FolderRow name="apps" address="apps" folderKey="apps" projects={2} inProgress={0} needsYou={null} />
      </MemoryRouter>,
    );
    const rowMark = screen.getByRole("link").querySelector("[data-mark-slot]")!.firstElementChild;
    expectSlotted(rowMark, "lg");
    unmount();
    render(
      <MemoryRouter>
        <FolderHead name="apps" projects={2} inProgress={0} outside={null} />
      </MemoryRouter>,
    );
    expectSlotted(screen.getByRole("heading", { name: "apps" }).closest("div")!.parentElement!.querySelector("[data-mark-slot]")!.firstElementChild, "lg");
  });

  it("a card's own pages' band holds the card's mark, medium", () => {
    render(
      <MemoryRouter>
        <CardBand cardId="c1" card={{ title: "Adjustable font", projectColor: "blue", projectIcon: "anchor" }} />
      </MemoryRouter>,
    );
    expectSlotted(markOf(screen.getByRole("link")), "md");
  });

  it("the card page's band holds the project's mark, medium", () => {
    const detail = {
      id: "c1", projectId: "p1", projectName: "flux", projectColor: "blue", projectIcon: "anchor", title: "Adjustable font",
      ideaTitle: "i", ideaText: "i", lane: "refine", state: "needs-you", moveError: null, queuePlace: null, waiting: null,
      turnStatus: null, waitsFor: [], branch: null, worktreePath: null, brief: null, mockup: null, spec: null, specPath: null,
      plan: null, build: null, check: null, setup: null, setupPlace: null, port: null, feedback: null, shipAfterCheck: false, checklist: null,
      apps: [], appStopped: false, once: null, ticks: {}, issues: [], decisions: [], chat: [], pastChats: {},
      history: { plans: [], builds: [], checks: [], tryit: [] }, pending: null, turnRunning: false, landed: null, landing: false,
      sendBack: null, amendment: null, fromChat: null, sessionCount: 0, waitedBy: [],
    } as unknown as CardDetail;
    liveCard.current = { detail, streaming: "", activity: null, activityWait: false };
    render(
      <MemoryRouter initialEntries={["/cards/c1"]}>
        <Routes>
          <Route path="/cards/:id" element={<Card />} />
        </Routes>
      </MemoryRouter>,
    );
    const band = screen.getByTitle("flux");
    expectSlotted(markOf(band), "md");
  });

  it("the Ideas head holds the project's mark, medium", async () => {
    const result: ProjectIdeas = { project: flux, ideas: [] };
    vi.spyOn(api, "projectIdeas").mockResolvedValue(result);
    vi.spyOn(api, "waitOptions").mockResolvedValue({ options: [] });
    render(
      <MemoryRouter initialEntries={["/projects/p1/ideas"]}>
        <ProjectFilterProvider>
          <NewIdeaProvider>
            <Routes>
              <Route path="/projects/:projectId/ideas" element={<Ideas />} />
            </Routes>
          </NewIdeaProvider>
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
    const name = await screen.findByText("flux");
    expectSlotted(markOf(name), "md");
  });

  it("the Projects filter holds a project's mark small and a folder's mark large", async () => {
    const board: BoardResponse = { projects: [hive, one, two, flux], cards: [], chats: [] };
    vi.spyOn(api, "board").mockResolvedValue(board);
    render(
      <MemoryRouter>
        <ProjectFilterProvider>
          <ProjectFilter />
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
    const open = await screen.findByRole("button", { name: /^Projects:/ });
    open.click();
    const panel = await screen.findByRole("group", { name: "Show projects" });
    const label = (name: string) => within(panel).getByText(name, { selector: "span" }).closest("label")!;
    expectSlotted(markOf(label("flux")), "sm");
    expectSlotted(label("apps").querySelector("[data-mark-slot]")!.firstElementChild, "lg");
  });
});
