// Prepare again & land on Home and from the / list (docs/changelog/2026-12-25-ship-prepares-the-worktree-again.md).
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import type { ShipPlan } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {}, useStreamOpen: () => {}, subscribe: () => () => {}, onStreamOpen: () => () => {},
}));

import { api } from "../api/client";
import { LandConfirm } from "./LandConfirm";
import { LANE_ACTION_CALLS } from "./laneActions";
import { listQuestion } from "./hiveCommands";

const plan: ShipPlan = {
  base: "origin/main", uncommitted: [], unpushed: 0, tests: "npm test", noTestsReason: null, checkoutBlocks: false, wouldQueue: null,
};
const row = (over: Partial<ShipPlan>) => {
  vi.spyOn(api, "shipPlan").mockResolvedValue({ ...plan, ...over });
  const props = { card: { id: "c1", title: "Fix fonts" }, onLanded: () => {}, onCancel: () => {} };
  render(<MemoryRouter><LandConfirm {...(props as never as Parameters<typeof LandConfirm>[0])} /></MemoryRouter>);
};

afterEach(() => vi.restoreAllMocks());

it("stands beside Land on main in Home's confirm row after a failed test run, and lands with the setup run again", async () => {
  const land = vi.spyOn(api, "land").mockResolvedValue(undefined as never);
  row({ prepare: true });
  const button = await screen.findByRole("button", { name: "Prepare again & land" });
  expect(screen.getByRole("button", { name: "Land on main" })).toBeEnabled();
  fireEvent.click(button);
  await waitFor(() => expect(land).toHaveBeenCalledWith("c1", false, false, false, true));
});

it("isn't in the row without a failed test run", async () => {
  row({});
  await waitFor(() => expect(screen.getByRole("button", { name: "Land on main" })).toBeEnabled());
  expect(screen.queryByRole("button", { name: "Prepare again & land" })).toBeNull();
});

it("presses with `prepare`, and asks first from the / list", async () => {
  const land = vi.spyOn(api, "land").mockResolvedValue(undefined as never);
  await LANE_ACTION_CALLS["prepare-and-land"]!("c1");
  expect(land).toHaveBeenCalledWith("c1", false, false, false, true);
  expect(listQuestion("prepare-and-land", { title: "Fix fonts" } as never)).toBe(
    "Prepare the card's worktree again and land “Fix fonts” on main?");
});
