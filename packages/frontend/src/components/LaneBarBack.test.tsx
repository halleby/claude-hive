// Back to Refine and Back to Mockup on the lane bar (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DROP_SPEC_QUESTION, type CardDetail, type MockupInfo } from "@hive/shared";
import { api } from "../api/client";
import { laneActionsFor } from "./laneActions";
import { LaneBar } from "./LaneBar";

const mockup: MockupInfo = {
  folder: "docs/mockups/c1", current: { kind: "pages", page: "docs/mockups/c1/index.html" }, kept: null, files: ["index.html"],
};
/** The fields the bar's actions read. */
const detail = (over: Partial<CardDetail> = {}) => ({
  id: "c1", projectId: "p1", projectName: "m", title: "T", lane: "spec", state: "needs-you", queuePlace: null, waiting: null,
  waitsFor: [], brief: null, mockup, plan: null, setup: null, checklist: null, apps: [], ticks: {}, issues: [], decisions: [],
  spec: { path: "docs/specs/x.md", text: "# Spec", review: "fresh", signoffAfterReview: false, signoffAfterAnswers: false },
  chat: [], pending: null, turnRunning: false, landed: null, landing: false, sendBack: null, amendment: null, waitedBy: [], ...over,
}) as unknown as CardDetail;
const onMoved = vi.fn();
const show = (d: CardDetail) => render(<LaneBar cardId={d.id} actions={laneActionsFor(d)} onMoved={onMoved} />);
const button = (name: string) => within(screen.getByRole("group", { name: "Lane actions" })).queryByRole("button", { name });

afterEach(() => {
  vi.restoreAllMocks();
  onMoved.mockReset();
});

describe("LaneBar, back a lane before sign-off", () => {
  it("asks before Back to Mockup drops the draft spec, and calls the hive on the yes", async () => {
    const call = vi.spyOn(api, "backToMockup").mockResolvedValue({} as never);
    show(detail());
    await userEvent.click(button("Back to Mockup")!);
    expect(screen.getByText(DROP_SPEC_QUESTION)).toBeInTheDocument();
    expect(call).not.toHaveBeenCalled();
    await userEvent.click(screen.getAllByRole("button", { name: "Back to Mockup" }).at(-1)!);
    await waitFor(() => expect(call).toHaveBeenCalledWith("c1"));
    await waitFor(() => expect(onMoved).toHaveBeenCalled());
  });

  it("goes back to Refine from Mockup at once", async () => {
    const call = vi.spyOn(api, "backToRefine").mockResolvedValue({} as never);
    show(detail({ lane: "mockup", spec: null }));
    await userEvent.click(button("Back to Refine")!);
    await waitFor(() => expect(call).toHaveBeenCalledWith("c1"));
  });

  const rowOf = (name: string) => [...button(name)!.parentElement!.children].map((b) => b.textContent);

  it("starts a second row with Back to Mockup beside Sign off, and keeps one row without a mockup", () => {
    const { unmount } = show(detail());
    expect(rowOf("Sign off")).toEqual(["Sign off", "Review", "Review & sign off"]);
    expect(rowOf("Back to Mockup")).toEqual(["Back to Mockup", "Back to Refine", "Pause"]);
    unmount();
    show(detail({ mockup: null }));
    expect(rowOf("Sign off")).toEqual(["Sign off", "Review", "Review & sign off", "Back to Refine", "Pause"]);
  });

  it("shows neither once the card was signed off", () => {
    show(detail({ signedOffBefore: true }));
    expect(button("Sign off")).not.toBeNull();
    expect(button("Back to Mockup")).toBeNull();
    expect(button("Back to Refine")).toBeNull();
  });
});
