// The rail's Projects head (docs/changelog/2027-01-02-project-page-in-ctrl-k.md): lit on the Projects page and the pages
// under a project, but not on a project's own page, where the project's row in the list is.
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { HiveEvent } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: (_handler: (event: HiveEvent) => void) => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));
vi.mock("./usage", () => ({
  useUsage: () => ({ status: "ok", windows: [], tips: null, readAt: null, error: null, nextReadAt: null, limit: null }),
}));

import { api } from "../api/client";
import { DESK_LAYOUT_KEY, RAIL_QUERY, resetDeskLayoutForTests } from "./deskLayout";
import { ForYouProvider } from "./forYou";
import { Header } from "./Header";
import { ProjectFilterProvider } from "./projectFilterContext";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(DESK_LAYOUT_KEY, "rail");
  resetDeskLayoutForTests();
  vi.stubGlobal("matchMedia", (media: string) => ({
    media, matches: media === RAIL_QUERY, addEventListener: () => {}, removeEventListener: () => {},
  }));
  vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
  for (const read of ["board", "listProjects", "adb"] as const) vi.spyOn(api, read).mockReturnValue(new Promise<never>(() => {}));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  resetDeskLayoutForTests();
});

it.each([
  ["/projects", true],
  ["/projects/p1", false],
  ["/projects/p1/", false],
  ["/projects/p1/ideas", true],
  ["/projects/p1/chat/c1", true],
  ["/board", false],
])("on %s it is lit: %s", async (path, lit) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ProjectFilterProvider>
        <ForYouProvider>
          <Header />
        </ForYouProvider>
      </ProjectFilterProvider>
    </MemoryRouter>,
  );
  const link = await screen.findByRole("link", { name: "Projects" });
  expect(link.getAttribute("aria-current")).toBe(lit ? "page" : null);
});
