import { renderHook, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardDetail, Landed, ShipPlan } from "@hive/shared";
import { api } from "../api/client";
import { DonePanel, ShipPanel } from "./ShipPanel";
import { useShipPlan } from "./useShipPlan";

const detail = {
  id: "c1",
  lane: "ship",
  landing: false,
  state: "needs-you",
  queuePlace: null, waiting: null,
  chat: [],
} as unknown as CardDetail;
const clean: ShipPlan = {
  base: "origin/main",
  uncommitted: [],
  unpushed: 0,
  tests: "npm test",
  noTestsReason: null,
  checkoutBlocks: false,
  wouldQueue: null,
};

afterEach(() => vi.restoreAllMocks());

describe("ShipPanel", () => {
  it("shows what Land on main will do once the plan is read", () => {
    render(<ShipPanel plan={clean} error={null} />);
    expect(screen.getByRole("heading", { name: "Land on main will:" })).toBeInTheDocument();
    expect(screen.getByText(/Squash the card onto/)).toBeInTheDocument();
    expect(screen.queryByText("Reading what landing will do…")).toBeNull();
  });

  it("says it's reading before the plan is there", () => {
    render(<ShipPanel plan={null} error={null} />);
    expect(screen.getByText("Reading what landing will do…")).toBeInTheDocument();
    expect(screen.queryByText("Land on main will:")).toBeNull();
  });

  it("shows a read error in place of the reading line", () => {
    render(<ShipPanel plan={null} error="Could not read what landing will do." />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not read what landing will do.");
    expect(screen.queryByText("Reading what landing will do…")).toBeNull();
  });

  it("has no buttons: they are in the lane bar", () => {
    render(<ShipPanel plan={{ ...clean, uncommitted: [" M a.ts"], wouldQueue: 2 }} error={null} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  // docs/changelog/2026-12-23-a-landing-names-changed-instructions.md
  it("names the files later sessions follow, and says nothing when the card changes none", () => {
    const { rerender } = render(<ShipPanel plan={{ ...clean, instructions: ["CLAUDE.md", ".claude/settings.json"] }} error={null} />);
    expect(screen.getByText(/This card changes what later sessions follow/)).toBeInTheDocument();
    expect(screen.getByText(".claude/settings.json")).toBeInTheDocument();
    rerender(<ShipPanel plan={{ ...clean, instructions: [] }} error={null} />);
    expect(screen.queryByText(/later sessions follow/)).toBeNull();
  });

  it("lists uncommitted files, the queue and a no-tests warning", () => {
    render(
      <ShipPanel
        plan={{ ...clean, uncommitted: [" M a.ts", "?? b.ts"], wouldQueue: 2, tests: null, noTestsReason: "the project has no test command" }}
        error={null}
      />,
    );
    expect(screen.getByText("?? b.ts")).toBeInTheDocument();
    expect(screen.getByText("Another card of this project is landing: this card will join the queue, 2nd in line.")).toBeInTheDocument();
    expect(screen.getByText("No tests will run: the project has no test command")).toBeInTheDocument();
  });
});

describe("useShipPlan", () => {
  it("reads the plan, and refetches when landing, state, queuePlace or the chat length changes", async () => {
    const spy = vi.spyOn(api, "shipPlan").mockResolvedValue(clean);
    const { result, rerender } = renderHook(({ d }) => useShipPlan(d), { initialProps: { d: detail } });
    await waitFor(() => expect(result.current.plan).toEqual(clean));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith("c1");

    rerender({ d: detail });
    expect(spy).toHaveBeenCalledTimes(1);

    const changes: Array<[string, Partial<CardDetail>]> = [
      ["landing", { landing: true }],
      ["state", { state: "working" }],
      ["queuePlace", { queuePlace: 2 }],
      ["chat length", { chat: [{ kind: "error", id: "e", at: "t", message: "x", actions: [] }] }],
    ];
    let expected = 1;
    let current = detail;
    for (const [, over] of changes) {
      current = { ...current, ...over } as CardDetail;
      rerender({ d: current });
      expected += 1;
      await waitFor(() => expect(spy).toHaveBeenCalledTimes(expected));
    }
  });

  it("reports why it couldn't read", async () => {
    vi.spyOn(api, "shipPlan").mockRejectedValue(new Error("No git"));
    const { result } = renderHook(() => useShipPlan(detail));
    await waitFor(() => expect(result.current.error).toBe("No git"));
    expect(result.current.plan).toBeNull();
  });
});

describe("DonePanel", () => {
  const landed: Landed = { commit: "abcdef1234", subject: "Add it", base: "origin/main", remote: true, checkout: "updated" };

  it("shows the commit, the push and the checkout", () => {
    render(<DonePanel landed={landed} />);
    expect(screen.getByText("abcdef1")).toBeInTheDocument();
    expect(screen.getByText(/Add it/)).toBeInTheDocument();
    expect(screen.getByText("Pushed to origin/main")).toBeInTheDocument();
    expect(screen.getByText("Your checkout's main: up to date")).toBeInTheDocument();
  });

  it("says when local main moved and why the checkout wasn't updated", () => {
    render(<DonePanel landed={{ ...landed, remote: false, checkout: "it has uncommitted changes" }} />);
    expect(screen.getByText("Moved your local main")).toBeInTheDocument();
    expect(screen.getByText("Your checkout's main: it has uncommitted changes")).toBeInTheDocument();
  });
});

describe("ShipPanel, Try it skipped", () => {
  const spec = "# T\n\n## Outcome\n\n**How to verify:**\n\n- First thing.\n- Second thing.\n- Third thing.\n";
  const skipping = (over: Partial<CardDetail> = {}) =>
    ({
      lane: "ship",
      route: { route: "spec", reason: "r", skip: ["tryit"], recommended: [{ lane: "tryit", reason: "Nothing to see in the app." }], flipped: [] },
      spec: { text: spec },
      check: null,
      ...over,
    }) as unknown as CardDetail;
  const checked = (bullets: { key: string; result: "pass" | "fail" | "cant-verify"; evidence: string }[], extra = {}) => ({
    round: 2, summary: "s", bugs: [],
    tester: {
      outcome: "checked", reason: "", summary: "", mockup: null, app: [], shared: [], issues: [],
      bullets: bullets.map((b, i) => ({ n: i + 1, text: b.key, ...b })),
    },
    ...extra,
  });

  it("shows nothing unless the card is in Ship and its route leaves Try it out", () => {
    const { rerender } = render(<ShipPanel plan={clean} error={null} detail={skipping({ lane: "tryit" })} />);
    expect(screen.queryByText("Try it skipped")).toBeNull();
    rerender(<ShipPanel plan={clean} error={null} detail={skipping({ route: { route: "spec", reason: "r", skip: ["plan"] } as never })} />);
    expect(screen.queryByText("Try it skipped")).toBeNull();
    rerender(<ShipPanel plan={clean} error={null} />);
    expect(screen.queryByText("Try it skipped")).toBeNull();
  });

  it("gives the product owner's reason, or says you left it out", () => {
    const { rerender } = render(<ShipPanel plan={clean} error={null} detail={skipping()} />);
    expect(screen.getByRole("heading", { name: "Try it skipped" })).toBeInTheDocument();
    expect(screen.getByText("Nothing to see in the app.")).toBeInTheDocument();
    rerender(
      <ShipPanel plan={clean} error={null} detail={skipping({ route: { route: "spec", reason: "r", skip: ["tryit"], recommended: [], flipped: ["tryit"] } as never })} />,
    );
    expect(screen.getByText("You left Try it out in Refine.")).toBeInTheDocument();
  });

  it("lists what the tester passed, then what nobody tried, each with its reason", () => {
    const check = checked([
      { key: "First thing.", result: "pass", evidence: "" },
      { key: "Second thing.", result: "fail", evidence: "Nothing happened." },
    ]);
    render(<ShipPanel plan={clean} error={null} detail={skipping({ check: check as never })} />);
    expect(screen.getByText("The tester passed 1, in Check round 2")).toBeInTheDocument();
    expect(screen.getByText("Not tried")).toBeInTheDocument();
    expect(screen.getByText("Nothing happened.")).toBeInTheDocument();
    // The third bullet has no tester result: it was not tried either.
    expect(screen.getByText("Third thing.")).toBeInTheDocument();
  });

  it("says Check is left out too when there is no Check round, and the round's reason when the tester didn't run", () => {
    const { rerender } = render(<ShipPanel plan={clean} error={null} detail={skipping()} />);
    expect(screen.getByText("Check is left out too, so no tester ran.")).toBeInTheDocument();
    expect(screen.getByText("First thing.")).toBeInTheDocument();
    const noTester = { round: 1, summary: "s", bugs: [], tester: { outcome: "no-page", reason: "The setup has no page to open.", summary: "", bullets: [], mockup: null, app: [], shared: [], issues: [] } };
    rerender(<ShipPanel plan={clean} error={null} detail={skipping({ check: noTester as never })} />);
    expect(screen.queryByText("Check is left out too, so no tester ran.")).toBeNull();
    expect(screen.getByText("The setup has no page to open.")).toBeInTheDocument();
  });

  it("lists the last round's small bugs with the line that says Send back can ask for them", () => {
    const check = checked([{ key: "First thing.", result: "pass", evidence: "" }], { smallBugs: [{ where: "docs/a.md:1", problem: "A typo" }] });
    render(<ShipPanel plan={clean} error={null} detail={skipping({ check: check as never })} />);
    expect(screen.getByText("A typo")).toBeInTheDocument();
    expect(screen.getByText("Back to Try it, then Send back, can ask for any of them.")).toBeInTheDocument();
  });

  it("ends with the way back, above what Land on main will do", () => {
    render(<ShipPanel plan={clean} error={null} detail={skipping()} />);
    const way = screen.getByText("Back to Try it opens it with the app, the test data and Send back.");
    const land = screen.getByRole("heading", { name: "Land on main will:" });
    expect(way.compareDocumentPosition(land) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/Back to Try it, then Send back/)).toBeNull();
  });
});

describe("DonePanel, the result", () => {
  const landed: Landed = { commit: "02e6eec1234", subject: "The card", base: "origin/main", remote: true, checkout: "updated" };
  const run = (over: Record<string, unknown>) => ({
    state: "done", prepared: null, ran: "Published", link: "https://claude.ai/artifact/Qm3x7Rk2vB", found: [], readBy: "verifier",
    reason: null, at: "2026-12-09T10:00:00Z", base: null, ...over,
  });
  const step = (name: string, r: Record<string, unknown>) => ({ key: name, name, when: "yes" as const, readBack: "x", run: run(r), owed: false });

  it("shows each step's link, and who read it back or marked it", () => {
    render(
      <DonePanel
        landed={landed}
        result={{
          what: "w", goesTo: "g", outputs: [], landed: true,
          steps: [step("Publish the draft", {}), step("Send the note", { link: null, readBy: "you" })] as never,
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "The result" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "https://claude.ai/artifact/Qm3x7Rk2vB" })).toBeInTheDocument();
    expect(screen.getByText(/Read back by the verifier/)).toBeInTheDocument();
    expect(screen.getByText(/Marked done by you/)).toBeInTheDocument();
  });
});

describe("ShipPanel, still owed", () => {
  it("shows the Still owed box first, and no landing plan for a landed card", () => {
    const result = {
      what: "w", goesTo: "Artifact · https://claude.ai/artifact/x", landed: true, outputs: [],
      steps: [{ key: "Deploy", name: "Deploy", when: "after", readBack: "x", run: null, owed: true }],
    };
    render(<ShipPanel plan={clean} error={null} detail={{ ...detail, result, onMain: true } as never} />);
    expect(screen.getByRole("region", { name: "Still owed" })).toHaveTextContent("Runs after the landing");
    expect(screen.queryByRole("heading", { name: "Land on main will:" })).toBeNull();
  });
});
