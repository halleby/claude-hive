import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dropQuestion, type CardDetail } from "@hive/shared";
import { api } from "../api/client";
import { DropCard } from "./DropCard";

const detail = {
  id: "c1", lane: "build", branch: "hive/printer-font-c1", title: "Printer font", waitedBy: [], chat: [], turnRunning: false,
  deletedWith: { goes: [{ id: "i1", title: "Phase two" }], stays: [{ id: "i2", title: "Other project" }] },
} as unknown as CardDetail;

afterEach(() => vi.restoreAllMocks());

function Harness({ d = detail, reload = async () => {}, onBusy = () => {} }: {
  d?: CardDetail; reload?: () => Promise<void>; onBusy?: (busy: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Drop</button>
      <DropCard detail={d} open={open} onClose={() => setOpen(false)} onBusy={onBusy} reload={reload} />
    </>
  );
}

const confirmRow = () => screen.getByRole("group", { name: "Confirm Drop" });

describe("DropCard", () => {
  it("asks dropQuestion, naming the idea that goes and the one that stays, and drops on confirm", async () => {
    const drop = vi.spyOn(api, "drop").mockResolvedValue({} as never);
    const reload = vi.fn().mockResolvedValue(undefined);
    render(<Harness reload={reload} />);
    await userEvent.click(screen.getByRole("button", { name: "Drop" }));
    const question = dropQuestion("Printer font", "hive/printer-font-c1", [{ title: "Phase two" }], [{ title: "Other project" }]);
    expect(screen.getByText(question)).toBeInTheDocument();
    expect(confirmRow()).toHaveTextContent("“Phase two”");
    expect(confirmRow()).toHaveTextContent("“Other project”");
    expect(drop).not.toHaveBeenCalled();
    await userEvent.click(within(confirmRow()).getByRole("button", { name: "Drop" }));
    expect(drop).toHaveBeenCalledWith("c1", ["i1"]);
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(screen.queryByRole("group", { name: "Confirm Drop" })).toBeNull();
  });

  it("calls nothing on Cancel", async () => {
    const drop = vi.spyOn(api, "drop").mockResolvedValue({} as never);
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Drop" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(drop).not.toHaveBeenCalled();
    expect(screen.queryByRole("group", { name: "Confirm Drop" })).toBeNull();
  });

  it("shows a refusal under the question, and keeps the question", async () => {
    vi.spyOn(api, "drop").mockRejectedValue(new Error("The card is on main. Delete it instead."));
    const onBusy = vi.fn();
    render(<Harness onBusy={onBusy} />);
    await userEvent.click(screen.getByRole("button", { name: "Drop" }));
    await userEvent.click(within(confirmRow()).getByRole("button", { name: "Drop" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The card is on main. Delete it instead.");
    expect(onBusy.mock.calls).toEqual([[true], [false]]);
    expect(confirmRow()).toBeInTheDocument();
  });

  it("says Dropping… and greys both buttons while the call runs", async () => {
    vi.spyOn(api, "drop").mockReturnValue(new Promise(() => {}));
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Drop" }));
    await userEvent.click(within(confirmRow()).getByRole("button", { name: "Drop" }));
    expect(screen.getByRole("button", { name: "Dropping…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("draws nothing for a card in a lane Drop doesn't cover", async () => {
    render(<Harness d={{ ...detail, lane: "done" } as CardDetail} />);
    await userEvent.click(screen.getByRole("button", { name: "Drop" }));
    expect(screen.queryByRole("group", { name: "Confirm Drop" })).toBeNull();
  });
});
