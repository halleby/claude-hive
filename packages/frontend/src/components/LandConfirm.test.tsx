import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ForYouItem, ShipPlan } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { ForYouEntry } from "./ForYouEntry";
import { ForYouProvider } from "./forYou";

const item: ForYouItem = {
  card: { id: "c1", projectId: "p", title: "Fix fonts", lane: "ship", state: "needs-you", moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [] },
  projectName: "flux",
  projectColor: "blue",
  projectIcon: "anchor",
  since: new Date().toISOString(),
  kind: "land",
  text: "Ready to land",
  pending: null,
  actions: [
    { id: "land", label: "Land on main", primary: true, enabled: true, reason: null },
    { id: "back-to-tryit", label: "Back to Try it", primary: false, enabled: true, reason: null },
  ],
  app: null,
  once: null,
  mockup: null,
  whatYouGet: null,
  idea: null,
};

const plan = (over: Partial<ShipPlan> = {}): ShipPlan => ({
  base: "origin/main",
  uncommitted: [],
  unpushed: 0,
  tests: "npm test",
  noTestsReason: null,
  checkoutBlocks: false,
  wouldQueue: null,
  ...over,
});

function show() {
  return render(
    <MemoryRouter>
      <ForYouProvider>
        <ForYouEntry open onOpenChange={() => {}} item={item} nowMs={Date.now()} />
      </ForYouProvider>
    </MemoryRouter>,
  );
}

async function open() {
  fireEvent.click(screen.getByRole("button", { name: "Land on main" }));
  return screen.findByRole("group", { name: "Land Fix fonts on main" });
}

/** The row has read the plan: its own button can be pressed. */
const ready = (row: HTMLElement, name = "Land on main") =>
  waitFor(() => expect(within(row).getByRole("button", { name })).toBeEnabled());

afterEach(() => vi.restoreAllMocks());

describe("LandConfirm in a For you entry", () => {
  it("opens on Land on main without posting, reads the plan and lists its warnings, not the steps it always takes", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan({ tests: null, noTestsReason: "No test command.", unpushed: 2 }));
    const land = vi.spyOn(api, "land");
    show();
    await open();
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "Land Fix fonts on main?")).toBeTruthy();
    expect(await screen.findByText(/No tests will run: No test command\./)).toBeTruthy();
    expect(screen.queryByText("Land on main will:")).toBeNull();
    expect(screen.queryByText(/Squash the card onto/)).toBeNull();
    expect(screen.getAllByText(/2 commits that aren't on origin/).length).toBeGreaterThan(0);
    expect(land).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Back to Try it" })).toBeNull();
  });

  // docs/changelog/2026-12-11-short-question-before-landing.md
  it("is only its question and its buttons when nothing is unusual", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan());
    show();
    const row = await open();
    await ready(row);
    expect(row).toHaveTextContent(/^Land Fix fonts on main\?Land on mainCancel$/);
  });

  it("keeps the button greyed in its place while the plan is read, and lands nothing", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    let read!: (p: ShipPlan) => void;
    vi.spyOn(api, "shipPlan").mockReturnValue(new Promise((resolve) => (read = resolve)));
    const land = vi.spyOn(api, "land");
    show();
    const row = await open();
    const button = within(row).getByRole("button", { name: "Land on main" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(land).not.toHaveBeenCalled();
    read(plan());
    await ready(row);
    expect(within(row).getByRole("button", { name: "Land on main" })).toBe(button);
  });

  it("says the card would join the queue, with Land on main still enabled", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan({ wouldQueue: 2 }));
    show();
    const row = await open();
    expect(
      await screen.findByText("Another card of this project is landing: this card will join the queue, 2nd in line."),
    ).toBeTruthy();
    expect((within(row).getByRole("button", { name: "Land on main" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("closes on Cancel and on Escape without landing", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan());
    const land = vi.spyOn(api, "land");
    show();
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group")).toBeNull();
    await open();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("group")).toBeNull();
    expect(land).not.toHaveBeenCalled();
  });

  it("lands on confirm, then reloads", async () => {
    const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan());
    const land = vi.spyOn(api, "land").mockResolvedValue({ ok: true });
    show();
    const row = await open();
    await ready(row);
    const before = forYou.mock.calls.length;
    // The question stands in the entry's own button's place.
    expect(screen.getAllByRole("button", { name: "Land on main" })).toEqual([within(row).getByRole("button", { name: "Land on main" })]);
    fireEvent.click(within(row).getByRole("button", { name: "Land on main" }));
    await waitFor(() => expect(land).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(forYou.mock.calls.length).toBe(before + 1));
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("greys Land on main for uncommitted files and lands with a discard", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan({ uncommitted: ["M src/a.ts"] }));
    const land = vi.spyOn(api, "land").mockResolvedValue({ ok: true });
    show();
    const row = await open();
    expect(await screen.findByText("M src/a.ts")).toBeTruthy();
    const landBtn = Array.from(row.querySelectorAll("button")).find((b) => b.textContent === "Land on main")!;
    expect((landBtn as HTMLButtonElement).disabled).toBe(true);
    expect(landBtn.title).toBe("Uncommitted work in the card's worktree won't land.");
    expect(screen.getByText("Land on main: Uncommitted work in the card's worktree won't land.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard them and land" }));
    await waitFor(() => expect(land).toHaveBeenCalledWith("c1", true));
  });

  it("shows a failed plan read with Cancel, and a refused land in the open row", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    const shipPlan = vi.spyOn(api, "shipPlan").mockRejectedValue(new Error("Could not read the plan."));
    show();
    await open();
    expect(await screen.findByText("Could not read the plan.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    shipPlan.mockResolvedValue(plan());
    vi.spyOn(api, "land").mockRejectedValue(new Error("Another card is landing."));
    const row = await open();
    await ready(row);
    fireEvent.click(within(row).getByRole("button", { name: "Land on main" }));
    expect(await screen.findByText("Another card is landing.")).toBeTruthy();
    expect(screen.getByRole("group")).toBeTruthy();
  });
});

describe("LandConfirm's icons", () => {
  it("draws the land icon on Land on main, adding no text, and the discard icon on Discard them and land", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan({ uncommitted: ["a.ts"] }));
    show();
    const group = await open();
    const land = await screen.findByRole("button", { name: "Discard them and land" });
    expect(land).toHaveTextContent(/^Discard them and land$/);
    expect(land.querySelector('svg[data-icon="laneActions.discard-and-land"]')).not.toBeNull();
    const buttons = Array.from(group.querySelectorAll("button"));
    const landButton = buttons.find((b) => b.textContent === "Land on main");
    expect(landButton?.querySelector('svg[data-icon="laneActions.land"]')).not.toBeNull();
  });
});

describe("LandConfirm with a step still owed", () => {
  it("names the owed step and sends owed with the landing", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan());
    const land = vi.spyOn(api, "land").mockResolvedValue({ ok: true });
    const owedItem: ForYouItem = {
      ...item,
      card: { ...item.card, owed: { name: "Publish the draft", when: "yes", state: null } },
    };
    render(
      <MemoryRouter>
        <ForYouProvider>
          <ForYouEntry open onOpenChange={() => {}} item={owedItem} nowMs={Date.now()} />
        </ForYouProvider>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Land on main" }));
    const row = await screen.findByRole("group", { name: "Land Fix fonts on main" });
    expect(screen.getByText(/Land on main with a step still owed\? “Publish the draft” hasn't run\./)).toBeTruthy();
    await ready(row);
    fireEvent.click(within(row).getByRole("button", { name: "Land on main" }));
    await waitFor(() => expect(land).toHaveBeenCalledWith("c1", false, true));
  });

  it("says where the card stays, and asks nothing, when the step runs after the landing", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan());
    const after: ForYouItem = { ...item, card: { ...item.card, owed: { name: "Deploy", when: "after", state: null } } };
    render(
      <MemoryRouter>
        <ForYouProvider>
          <ForYouEntry open onOpenChange={() => {}} item={after} nowMs={Date.now()} />
        </ForYouProvider>
      </MemoryRouter>,
    );
    const row = await open();
    expect(within(row).getByText("The card stays in Ship, on Home, until “Deploy” is done.")).toBeTruthy();
    expect(within(row).queryByText(/still owed\?/)).toBeNull();
  });
});

describe("LandConfirm in Accept & land on main mode", () => {
  const tryItItem: ForYouItem = {
    ...item,
    card: { ...item.card, lane: "tryit" },
    kind: "try-it",
    actions: [
      { id: "accept-land", label: "Accept & land on main", primary: true, enabled: true, reason: null },
      { id: "accept", label: "Accept", primary: false, enabled: true, reason: null },
    ],
  };
  const showTryIt = (shown: ForYouItem = tryItItem) =>
    render(
      <MemoryRouter>
        <ForYouProvider>
          <ForYouEntry open onOpenChange={() => {}} item={shown} nowMs={Date.now()} />
        </ForYouProvider>
      </MemoryRouter>,
    );
  const openAccept = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Accept & land on main" }));
    return screen.findByRole("group", { name: "Accept Fix fonts and land it on main" });
  };
  const landButtons = (row: HTMLElement) =>
    Array.from(row.querySelectorAll("button")).filter((b) => b.textContent === "Accept & land on main") as HTMLButtonElement[];

  it("asks with its own heading, offers one button then Cancel, and accepts with land: true then reloads", async () => {
    const forYou = vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan());
    const accept = vi.spyOn(api, "accept").mockResolvedValue({} as never);
    showTryIt();
    const row = await openAccept();
    expect(accept).not.toHaveBeenCalled();
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "Accept Fix fonts and land it on main?")).toBeTruthy();
    await ready(row, "Accept & land on main");
    expect(Array.from(row.querySelectorAll("button")).map((b) => b.textContent)).toEqual(["Accept & land on main", "Cancel"]);
    const before = forYou.mock.calls.length;
    fireEvent.click(landButtons(row)[0]!);
    await waitFor(() => expect(accept).toHaveBeenCalledWith("c1", { land: true }));
    await waitFor(() => expect(forYou.mock.calls.length).toBe(before + 1));
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("Cancel and Escape leave api.accept uncalled", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan());
    const accept = vi.spyOn(api, "accept");
    showTryIt();
    await openAccept();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group")).toBeNull();
    await openAccept();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("group")).toBeNull();
    expect(accept).not.toHaveBeenCalled();
  });

  it("greys the button for uncommitted work, and offers Discard them and land, which accepts with land and discard", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan({ uncommitted: ["?? after.png"] }));
    const accept = vi.spyOn(api, "accept").mockResolvedValue({} as never);
    const land = vi.spyOn(api, "land");
    showTryIt();
    const row = await openAccept();
    expect(await screen.findByText("?? after.png")).toBeTruthy();
    expect(Array.from(row.querySelectorAll("button")).map((b) => b.textContent))
      .toEqual(["Accept & land on main", "Discard them and land", "Cancel"]);
    const words = "Uncommitted work in the card's worktree won't land.";
    expect(landButtons(row)[0]!.disabled).toBe(true);
    expect(landButtons(row)[0]!.title).toBe(words);
    expect(screen.getByText(`Accept & land on main: ${words}`)).toBeTruthy();
    fireEvent.click(landButtons(row)[0]!);
    expect(accept).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Discard them and land" }));
    await waitFor(() => expect(accept).toHaveBeenCalledWith("c1", { land: true, discard: true }));
    expect(land).not.toHaveBeenCalled();
  });

  it("greys the button for unpushed commits and for a checkout that blocks", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    const shipPlan = vi.spyOn(api, "shipPlan").mockResolvedValue(plan({ unpushed: 2 }));
    showTryIt();
    let row = await openAccept();
    await screen.findAllByText(/2 commits that aren't on origin/);
    expect(landButtons(row)[0]!.disabled).toBe(true);
    expect(landButtons(row)[0]!.title).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    shipPlan.mockResolvedValue(plan({ checkoutBlocks: true }));
    row = await openAccept();
    await screen.findAllByText(/main checked out with uncommitted changes/);
    expect(landButtons(row)[0]!.disabled).toBe(true);
    expect(landButtons(row)[0]!.title).toBeTruthy();
  });

  it("shows a refused accept in the open row", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan());
    vi.spyOn(api, "accept").mockRejectedValue(new Error("Tests are failing."));
    showTryIt();
    const row = await openAccept();
    await ready(row, "Accept & land on main");
    fireEvent.click(landButtons(row)[0]!);
    expect(await screen.findByText("Tests are failing.")).toBeTruthy();
    expect(screen.getByRole("group")).toBeTruthy();
  });

  it("asks about a step still owed, and sends owed with the press", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan());
    const accept = vi.spyOn(api, "accept").mockResolvedValue({} as never);
    showTryIt({ ...tryItItem, card: { ...tryItItem.card, owed: { name: "Publish the draft", when: "yes", state: null } } });
    const row = await openAccept();
    expect(screen.getByText(/Land on main with a step still owed\? “Publish the draft” hasn't run\./)).toBeTruthy();
    await ready(row, "Accept & land on main");
    fireEvent.click(landButtons(row)[0]!);
    await waitFor(() => expect(accept).toHaveBeenCalledWith("c1", { land: true, owed: true }));
  });
});

describe("LandConfirm when the setup didn't finish", () => {
  const QUESTION = "Land with no tests? The setup didn't finish.";
  const untestedPlan = () =>
    plan({ untested: true, tests: null, noTestsReason: "the worktree has no finished setup" });
  const tryItItem: ForYouItem = {
    ...item,
    card: { ...item.card, lane: "tryit" },
    kind: "try-it",
    actions: [{ id: "accept-land", label: "Accept & land on main", primary: true, enabled: true, reason: null }],
  };
  const render_ = (shown: ForYouItem) =>
    render(
      <MemoryRouter>
        <ForYouProvider>
          <ForYouEntry open onOpenChange={() => {}} item={shown} nowMs={Date.now()} />
        </ForYouProvider>
      </MemoryRouter>,
    );

  it("asks once, leaves out the no-tests line, and sends untested with Land on main", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(untestedPlan());
    const land = vi.spyOn(api, "land").mockResolvedValue({ ok: true });
    show();
    const row = await open();
    await ready(row);
    expect(within(row).getByRole("note")).toHaveTextContent(QUESTION);
    expect(screen.queryByText(/No tests will run: the worktree has no finished setup/)).toBeNull();
    fireEvent.click(within(row).getByRole("button", { name: "Land on main" }));
    await waitFor(() => expect(land).toHaveBeenCalledWith("c1", false, false, true));
  });

  it("sends untested with Discard them and land", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue({ ...untestedPlan(), uncommitted: ["M src/a.ts"] });
    const land = vi.spyOn(api, "land").mockResolvedValue({ ok: true });
    show();
    const row = await open();
    await ready(row, "Discard them and land");
    fireEvent.click(within(row).getByRole("button", { name: "Discard them and land" }));
    await waitFor(() => expect(land).toHaveBeenCalledWith("c1", true, false, true));
  });

  it("sends land and untested with Accept & land on main", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(untestedPlan());
    const accept = vi.spyOn(api, "accept").mockResolvedValue({} as never);
    render_(tryItItem);
    fireEvent.click(screen.getByRole("button", { name: "Accept & land on main" }));
    const row = await screen.findByRole("group", { name: "Accept Fix fonts and land it on main" });
    await ready(row, "Accept & land on main");
    expect(within(row).getByRole("note")).toHaveTextContent(QUESTION);
    fireEvent.click(within(row).getByRole("button", { name: "Accept & land on main" }));
    await waitFor(() => expect(accept).toHaveBeenCalledWith("c1", { land: true, untested: true }));
  });

  it("calls nothing on Cancel", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(untestedPlan());
    const land = vi.spyOn(api, "land");
    const accept = vi.spyOn(api, "accept");
    show();
    const row = await open();
    await ready(row);
    fireEvent.click(within(row).getByRole("button", { name: "Cancel" }));
    expect(land).not.toHaveBeenCalled();
    expect(accept).not.toHaveBeenCalled();
  });

  it("asks nothing and sends nothing extra when the setup is done", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "shipPlan").mockResolvedValue(plan({ untested: false }));
    const land = vi.spyOn(api, "land").mockResolvedValue({ ok: true });
    show();
    const row = await open();
    await ready(row);
    expect(within(row).queryByRole("note")).toBeNull();
    fireEvent.click(within(row).getByRole("button", { name: "Land on main" }));
    await waitFor(() => expect(land).toHaveBeenCalledWith("c1"));
  });
});

// docs/changelog/2026-12-23-the-page-keeps-what-you-typed.md
it("reads what landing will do again after a refusal, so Discard them and land shows", async () => {
  vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
  vi.spyOn(api, "shipPlan").mockResolvedValueOnce(plan()).mockResolvedValue(plan({ uncommitted: ["a.txt"] }));
  vi.spyOn(api, "land").mockRejectedValue(new Error("The worktree has uncommitted work."));
  show();
  const row = await open();
  await waitFor(() => expect(within(row).getByRole("button", { name: "Land on main" })).toBeEnabled());
  fireEvent.click(within(row).getByRole("button", { name: "Land on main" }));
  expect(await within(row).findByText("The worktree has uncommitted work.")).toBeInTheDocument();
  expect(await within(row).findByRole("button", { name: /Discard them and land/ })).toBeInTheDocument();
});
