import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parkQuestion, type CardDetail } from "@hive/shared";
import { api } from "../api/client";
import { planWaitLine } from "./cardFixtures";
import { ParkCard } from "./ParkCard";

const detail = {
  id: "c1", lane: "build", branch: "hive/printer-font-c1", title: "T", waitedBy: [], chat: [], turnRunning: false,
} as unknown as CardDetail;

afterEach(() => vi.restoreAllMocks());

function Harness({ d = detail, onParked = () => {}, reload = async () => {}, onBusy = () => {} }: {
  d?: CardDetail; onParked?: () => void; reload?: () => Promise<void>; onBusy?: (busy: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Park</button>
      <ParkCard detail={d} open={open} onClose={() => setOpen(false)} onBusy={onBusy} reload={reload} onParked={onParked} />
    </>
  );
}

describe("ParkCard", () => {
  it("asks with the branch, parks, then reads the card again and tells the page", async () => {
    const park = vi.spyOn(api, "park").mockResolvedValue(undefined as never);
    const onParked = vi.fn();
    const reload = vi.fn().mockResolvedValue(undefined);
    render(<Harness onParked={onParked} reload={reload} />);
    await userEvent.click(screen.getByRole("button", { name: "Park" }));
    expect(screen.getByText(parkQuestion("hive/printer-font-c1"))).toBeInTheDocument();
    expect(screen.getByText(/its work is kept on hive\/printer-font-c1/)).toBeInTheDocument();
    expect(park).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("group", { name: "Confirm Park" })).getByRole("button", { name: "Park" }));
    expect(park).toHaveBeenCalledWith("c1");
    await vi.waitFor(() => expect(onParked).toHaveBeenCalledTimes(1));
    expect(reload).toHaveBeenCalled();
  });

  it("calls nothing on Cancel", async () => {
    const park = vi.spyOn(api, "park").mockResolvedValue(undefined as never);
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Park" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(park).not.toHaveBeenCalled();
    expect(screen.queryByRole("group", { name: "Confirm Park" })).toBeNull();
  });

  it("shows a refusal under the question, and keeps the question", async () => {
    vi.spyOn(api, "park").mockRejectedValue(new Error("The card is moving. Park it in a moment."));
    const onBusy = vi.fn();
    render(<Harness onBusy={onBusy} />);
    await userEvent.click(screen.getByRole("button", { name: "Park" }));
    await userEvent.click(within(screen.getByRole("group", { name: "Confirm Park" })).getByRole("button", { name: "Park" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The card is moving. Park it in a moment.");
    expect(onBusy.mock.calls).toEqual([[true], [false]]);
  });

  it("says Parking… and greys both buttons while the call runs", async () => {
    vi.spyOn(api, "park").mockReturnValue(new Promise(() => {}));
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Park" }));
    await userEvent.click(within(screen.getByRole("group", { name: "Confirm Park" })).getByRole("button", { name: "Park" }));
    expect(screen.getByRole("button", { name: "Parking…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("closes an idle question when the card is in a lane Park can't leave, and draws nothing for one", async () => {
    render(<Harness d={{ ...detail, lane: "ship" } as CardDetail} />);
    await userEvent.click(screen.getByRole("button", { name: "Park" }));
    expect(screen.queryByRole("group", { name: "Confirm Park" })).toBeNull();
  });

  it("names the card a plan's wait comes with, and today's question with a turn running", async () => {
    const named = { id: "w1", title: "Phase 1", lane: "build" as const, project: null };
    const inPlan = (turnRunning: boolean) =>
      ({ ...detail, lane: "plan", chat: [planWaitLine(named)], turnRunning }) as unknown as CardDetail;
    const first = render(<Harness d={inPlan(false)} />);
    await userEvent.click(screen.getByRole("button", { name: "Park" }));
    expect(screen.getByText(parkQuestion("hive/printer-font-c1", named))).toBeInTheDocument();
    expect(screen.getByText(/waits for “Phase 1”/)).toBeInTheDocument();
    first.unmount();
    render(<Harness d={inPlan(true)} />);
    await userEvent.click(screen.getByRole("button", { name: "Park" }));
    expect(screen.getByText(parkQuestion("hive/printer-font-c1"))).toBeInTheDocument();
  });

  // docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md, The way-on line
  it("still names the wait's card when the hive's aside follows the wait line", async () => {
    const named = { id: "w1", title: "Phase 1", lane: "build" as const, project: null };
    const aside = { kind: "message", id: "a1", at: "t", from: "hive", text: "The worktree is set up.", aside: true };
    const d = { ...detail, lane: "plan", chat: [planWaitLine(named), aside], turnRunning: false } as unknown as CardDetail;
    render(<Harness d={d} />);
    await userEvent.click(screen.getByRole("button", { name: "Park" }));
    expect(screen.getByText(parkQuestion("hive/printer-font-c1", named))).toBeInTheDocument();
  });
});
