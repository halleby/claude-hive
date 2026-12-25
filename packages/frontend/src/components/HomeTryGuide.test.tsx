// What to try, on Home (docs/changelog/2026-12-25-home-that-leads.md).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardDetail } from "@hive/shared";
import { api } from "../api/client";
import { cardDetail } from "./cardFixtures";
import { HomeTryGuide } from "./HomeTryGuide";

const SPEC = "# T\n\n## Outcome\n\n**How to verify:**\n\n- Open it. Checked by: the tester.\n- It refuses the 33rd. Checked by: a test.\n- Print it. Checked by: you.\n";
const check = {
  round: 2, summary: "", bugs: [], smallBugs: [],
  tester: {
    outcome: "checked", reason: "", summary: "", mockup: null, app: [], shared: [], issues: [],
    bullets: [{ n: 1, key: "Open it. Checked by: the tester.", text: "", result: "pass", evidence: "ok" }],
  },
};

const guide = (open: boolean) => (
  <MemoryRouter>
    <HomeTryGuide cardId="c1" open={open} visit="v1" cardPath="/cards/c1" />
  </MemoryRouter>
);
const show = (open = true) => render(guide(open));

afterEach(() => vi.restoreAllMocks());

const card = (spec: string | null = SPEC) =>
  cardDetail({ lane: "tryit", spec: spec === null ? null : { text: spec }, check } as unknown as Partial<CardDetail>);

describe("the test guide on Home", () => {
  it("shows the bullets that are yours, and folds the ones the tester passed and the ones tests check", async () => {
    vi.spyOn(api, "card").mockResolvedValue(card());
    show();
    const yours = await screen.findByRole("region", { name: "Yours to try" });
    expect(within(yours).getAllByRole("listitem")).toHaveLength(1);
    expect(within(yours).getByText(/Print it/)).toBeInTheDocument();
    expect(screen.queryByText(/Open it/)).toBeNull();
    const passed = screen.getByRole("button", { name: /^The tester passed 1/ });
    expect(passed).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: /^Tests check 1/ })).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(passed);
    expect(screen.getByText(/Open it/)).toBeInTheDocument();
  });

  it("saves a tick, says where a Fail is written, and takes the tick back when the save fails", async () => {
    vi.spyOn(api, "card").mockResolvedValue(card());
    const setTick = vi.spyOn(api, "setTick").mockResolvedValue({ ok: true });
    show();
    const fail = await screen.findByRole("button", { name: "Fail" });
    await userEvent.click(fail);
    expect(setTick).toHaveBeenCalledWith("c1", { bullet: expect.stringContaining("Print it"), mark: "fail" });
    expect(fail).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("link", { name: "Open the card" })).toHaveAttribute("href", "/cards/c1");

    setTick.mockRejectedValue(new Error("The card moved on."));
    await userEvent.click(screen.getByRole("button", { name: "Pass" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The card moved on.");
    expect(fail).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Pass" })).toHaveAttribute("aria-pressed", "false");
  });

  it("reads the card only once its entry opens, and says so when it can't", async () => {
    const read = vi.spyOn(api, "card").mockRejectedValue(new Error("gone"));
    const { rerender } = show(false);
    expect(read).not.toHaveBeenCalled();
    rerender(guide(true));
    await waitFor(() => expect(screen.getByText(/Couldn't load the test guide/)).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Open the card" })).toBeInTheDocument();
  });
});
