import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RoleInfo, SharedRuleInfo } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { ForYouProvider } from "../components/forYou";
import { RolePrompts } from "./RolePrompts";

const role = (over: Partial<RoleInfo> & { name: string }): RoleInfo => ({
  lane: null,
  model: "opus",
  kind: "work",
  instructions: `Instructions of ${over.name}.`,
  extras: [],
  report: null,
  tools: [],
  taskTools: false,
  ...over,
});

const roles: RoleInfo[] = [
  role({ name: "product-owner", lane: "refine", kind: "conversation", instructions: "You are the **owner**." }),
  role({
    name: "setup",
    lane: "refine",
    model: "sonnet",
    report: { properties: { status: { type: "string", enum: ["done", "blocked"] } } },
    tools: [
      {
        name: "copy_local_files",
        description: "Copies files.",
        input: { properties: { paths: { type: "array", items: { type: "string" }, description: "What to copy." } } },
      },
    ],
  }),
  role({ name: "planner", lane: "plan", extras: ["/home/me/.claude/skills/spec-format/format.md"], report: { properties: {} } }),
  role({ name: "developer", lane: "build", taskTools: true }),
  role({ name: "reviewer", lane: "check", error: "Bad front matter", model: null, kind: null, instructions: "" }),
  role({ name: "designer", lane: "mockup", planned: true, model: null, kind: null, instructions: "" }),
  role({ name: "manager", lane: null, model: "sonnet", kind: "one-off" }),
];

function show(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ForYouProvider>
        <Routes>
          <Route path="/roles" element={<RolePrompts />} />
          <Route path="/roles/:name" element={<RolePrompts />} />
          <Route path="/roles/shared/:shared" element={<RolePrompts />} />
        </Routes>
      </ForYouProvider>
    </MemoryRouter>,
  );
}

afterEach(() => vi.restoreAllMocks());

function mockRoles() {
  vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
  return vi.spyOn(api, "roles").mockResolvedValue({ roles });
}

describe("RolePrompts page", () => {
  it("says a project's rulebook is added after the instructions", async () => {
    mockRoles();
    show("/roles");
    await screen.findByRole("navigation", { name: "Roles" });
    expect(screen.getByText(/Each project's rulebook, edited on Projects, is added after these instructions\./)).toBeTruthy();
  });

  it("groups by lane, shows only the names, and selects the first role on /roles", async () => {
    const spy = mockRoles();
    show("/roles");
    const nav = await screen.findByRole("navigation", { name: "Roles" });
    const labels = ["Refine", "Plan", "Build", "Check", "Mockup", "Across lanes"];
    for (const label of labels) expect(within(nav).getByText(label)).toBeTruthy();
    expect(within(nav).getByRole("link", { name: "Setup" })).toBeTruthy();
    expect(within(nav).queryByText(/Opus|Sonnet|copy_local_files/)).toBeNull();
    const current = within(nav).getByRole("link", { current: "page" });
    expect(current.textContent).toBe("Product owner");
    expect(screen.getByText(/Added to the end of Claude Code's own system prompt/).closest("nav, section")).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "Product owner" })).toBeTruthy();
    expect(screen.getByText("owner").tagName).toBe("STRONG");
  });

  it("selects by the URL and shows chips, path and the sections", async () => {
    mockRoles();
    show("/roles/setup");
    const heading = await screen.findByRole("heading", { name: "Setup" });
    const panel = heading.closest("section")!;
    expect(within(panel).getByText("Refine lane")).toBeTruthy();
    expect(within(panel).getByText("Sonnet")).toBeTruthy();
    expect(within(panel).getByText("Work session")).toBeTruthy();
    expect(within(panel).getByText("roles/setup.md")).toBeTruthy();
    expect(within(panel).queryByText(/Added to the end/)).toBeNull();
    expect(within(panel).getByRole("heading", { name: "Report" })).toBeTruthy();
    expect(within(panel).getByText("one of done, blocked")).toBeTruthy();
    expect(within(panel).getByRole("heading", { name: "Hive tools" })).toBeTruthy();
    expect(within(panel).getByText("copy_local_files", { selector: "span" })).toBeTruthy();
    expect(within(panel).getByText("What to copy.")).toBeTruthy();
    expect(within(panel).queryByRole("heading", { name: "Also appended" })).toBeNull();
    expect(screen.getByRole("link", { current: "page" }).textContent).toContain("Setup");
  });

  // docs/changelog/2026-12-31-effort-per-role.md
  it("shows a role's effort after its model, and no chip for a role without one", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "roles").mockResolvedValue({ roles: [role({ name: "planner", lane: "plan", effort: "xhigh" }), role({ name: "developer", lane: "build" })] });
    const { unmount } = show("/roles/planner");
    const chip = await screen.findByText("Xhigh effort");
    expect(chip.previousElementSibling?.textContent).toBe("Opus");
    unmount();
    show("/roles/developer");
    await screen.findByRole("heading", { name: "Developer" });
    expect(screen.queryByText(/effort$/)).toBeNull();
  });

  it("shows the extras with their full path, and leaves out empty sections", async () => {
    mockRoles();
    show("/roles/planner");
    expect(await screen.findByText("/home/me/.claude/skills/spec-format/format.md")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Also appended" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Hive tools" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Task-list tools" })).toBeNull();
  });

  it("says when a role's sessions get Claude Code's task-list tools", async () => {
    mockRoles();
    show("/roles/developer");
    expect(await screen.findByRole("heading", { name: "Task-list tools" })).toBeTruthy();
    expect(screen.getByText(/task-list tools are switched on for these sessions/)).toBeTruthy();
  });

  it("greys out a planned role and explains it in the panel", async () => {
    mockRoles();
    show("/roles/designer");
    const link = (await screen.findAllByRole("link", { name: /Designer/ }))[0]!;
    expect(link).toHaveAttribute("data-planned", "true");
    expect(link.textContent).toContain("Not written yet");
    expect(screen.getByText(/there's no/)).toBeTruthy();
    expect(screen.getByText("Mockup lane")).toBeTruthy();
  });

  it("shows an errored role's error in the list and alone in the panel", async () => {
    mockRoles();
    show("/roles/reviewer");
    await screen.findByRole("heading", { name: "Reviewer" });
    expect(screen.getAllByText("Bad front matter")).toHaveLength(2);
  });

  it("keeps the list for an unknown name", async () => {
    mockRoles();
    show("/roles/nobody");
    expect(await screen.findByText("There's no role called nobody.")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Roles" })).toBeTruthy();
    expect(screen.queryByRole("link", { current: "page" })).toBeNull();
  });

  it("shows a failed fetch as an alert", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "roles").mockRejectedValue(new Error("Request failed (500)"));
    show("/roles");
    expect((await screen.findByRole("alert")).textContent).toBe("Request failed (500)");
  });
});

describe("RolePrompts shared files", () => {
  const sharedFiles: SharedRuleInfo[] = [
    { id: "hands-off", title: "Hands-off roles", summary: "How hands-off roles report.", path: "roles/shared/hands-off.md", roles: ["developer", "planner", "setup"], text: "Report **blocked** when stuck." },
    { id: "sizing", title: "Sizing the work", summary: "How to size a card.", path: "roles/shared/sizing.md", roles: ["planner"], text: "Sizes." },
    { id: "talk", title: "Talk roles", summary: "How talk roles end a turn.", path: "roles/shared/talk.md", roles: ["product-owner", "designer"], text: "Talk." },
  ];
  const withShared: RoleInfo[] = roles.map((r) =>
    r.name === "developer"
      ? { ...r, shared: ["hands-off", "sizing"], extras: ["/home/me/.claude/skills/spec-format/format.md"] }
      : r.name === "setup"
        ? { ...r, ridesIn: "spec-writer", shared: ["hands-off"] }
        : r,
  );
  function mockShared() {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "roles").mockResolvedValue({ roles: withShared, shared: sharedFiles });
  }

  it("lists the shared group first, with role counts", async () => {
    mockShared();
    show("/roles");
    const nav = await screen.findByRole("navigation", { name: "Roles" });
    const labels = Array.from(nav.querySelectorAll("span")).map((s) => s.textContent);
    expect(labels[0]).toBe("Shared by several roles");
    expect(within(nav).getByRole("link", { name: /Hands-off roles/ }).textContent).toContain("3 roles");
    expect(within(nav).getByRole("link", { name: /Sizing the work/ }).textContent).toContain("1 roles");
    expect(within(nav).getByRole("link", { name: /Talk roles/ }).textContent).toContain("2 roles");
    expect(within(nav).getByRole("link", { current: "page" }).textContent).toBe("Product owner");
  });

  it("shows a shared file's panel", async () => {
    mockShared();
    show("/roles/shared/hands-off");
    const panel = (await screen.findByRole("heading", { name: "Hands-off roles", level: 2 })).closest("section")!;
    expect(within(panel).getByText("Shared")).toBeTruthy();
    expect(within(panel).getByText("roles/shared/hands-off.md")).toBeTruthy();
    expect(within(panel).getByText("Given to")).toBeTruthy();
    expect(within(panel).getByRole("link", { name: "Developer" })).toHaveAttribute("href", "/roles/developer");
    expect(within(panel).getByText("blocked").tagName).toBe("STRONG");
    expect(within(panel).getByRole("heading", { name: "Where it goes" })).toBeTruthy();
    expect(screen.getByRole("link", { current: "page" }).textContent).toContain("Hands-off roles");
  });

  it("lists a role's shared files before its spec-format extras", async () => {
    mockShared();
    show("/roles/developer");
    const panel = (await screen.findByRole("heading", { name: "Developer", level: 2 })).closest("section")!;
    const link = within(panel).getByRole("link", { name: "Hands-off roles" });
    expect(link).toHaveAttribute("href", "/roles/shared/hands-off");
    expect(within(panel).getByRole("link", { name: "Sizing the work" })).toHaveAttribute("href", "/roles/shared/sizing");
    expect(within(panel).getByText("How to size a card.")).toBeTruthy();
    const format = within(panel).getByText("/home/me/.claude/skills/spec-format/format.md");
    expect(link.compareDocumentPosition(format) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(panel).queryByText(/rides in another session/)).toBeNull();
  });

  it("says a rider's shared files ride in the other session's message", async () => {
    mockShared();
    show("/roles/setup");
    expect(
      await screen.findByText(/This role rides in another session's message, so these ride in that message too/),
    ).toBeTruthy();
  });

  it("mentions roles/shared/ in the subtitle and keeps the rulebook line", async () => {
    mockShared();
    show("/roles");
    await screen.findByRole("navigation", { name: "Roles" });
    expect(screen.getByText(/Rules several roles share are written once, in/).textContent).toContain("roles/shared/");
    expect(screen.getByText(/Each project's rulebook, edited on Projects, is added after these instructions\./)).toBeTruthy();
  });

  it("shows a note for an unknown shared id", async () => {
    mockShared();
    show("/roles/shared/nope");
    expect(await screen.findByText("There's no shared file called nope.")).toBeTruthy();
  });
});
