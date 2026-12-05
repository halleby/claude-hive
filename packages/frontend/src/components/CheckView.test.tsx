import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CheckRound, CheckRun, TesterRound } from "@hive/shared";
import { CheckView } from "./CheckView";

describe("CheckView", () => {
  it("shows the round, the summary as Markdown and each bug", () => {
    render(
      <CheckView
        check={{
          round: 2,
          summary: "Reviewed **everything** in `src/a.ts`",
          bugs: [{ where: "src/a.ts:12", problem: "Crashes on an empty list" }],
        }}
      />,
    );
    expect(screen.getByText("Round 2")).toBeInTheDocument();
    expect(screen.getByText("everything").tagName).toBe("STRONG");
    expect(screen.getByText("src/a.ts").tagName).toBe("CODE");
    expect(screen.getByText("src/a.ts:12")).toBeInTheDocument();
    expect(screen.getByText("Crashes on an empty list")).toBeInTheDocument();
    expect(screen.queryByText("No bugs.")).toBeNull();
  });

  it("says No bugs. when there are none", () => {
    render(<CheckView check={{ round: 1, summary: "Clean.", bugs: [] }} />);
    expect(screen.getByText("No bugs.")).toBeInTheDocument();
  });
});

const tester = (over: Partial<TesterRound> = {}): TesterRound => ({
  outcome: "checked", reason: "", summary: "Walked the page.", mockup: null, app: [], shared: [], issues: [],
  bullets: [
    { n: 1, key: "a", text: "Open **the page**", result: "pass", evidence: "It opened." },
    { n: 2, key: "b", text: "Press the button", result: "fail", evidence: "Nothing happened." },
    { n: 3, key: "c", text: "Check the font", result: "cant-verify", evidence: "No font to see." },
  ],
  ...over,
});
const round = (over: Partial<CheckRound> = {}): CheckRound => ({ round: 1, summary: "Reviewed.", bugs: [], ...over });

describe("CheckView, the tester's part", () => {
  it("shows each bullet as Pass, Fail or Can't verify with its evidence, and the counts", () => {
    render(<CheckView check={round({ tester: tester() })} />);
    expect(screen.getByText("Reviewer")).toBeInTheDocument();
    expect(screen.getByText("Tester")).toBeInTheDocument();
    expect(screen.getByText("1 passed · 1 failed · 1 can't verify")).toBeInTheDocument();
    expect(screen.getByText("Walked the page.")).toBeInTheDocument();
    expect(screen.getByText("Pass")).toBeInTheDocument();
    expect(screen.getByText("Fail")).toBeInTheDocument();
    expect(screen.getByText("Can't verify")).toBeInTheDocument();
    expect(screen.getByText("Nothing happened.")).toBeInTheDocument();
    expect(screen.getByText("the page").tagName).toBe("STRONG");
  });

  it("says where the bullets are when they are listed elsewhere, and leaves them out", () => {
    render(<CheckView check={round({ tester: tester() })} bulletsElsewhere="Each bullet's result is in Try it skipped above." />);
    expect(screen.getByText("Each bullet's result is in Try it skipped above.")).toBeInTheDocument();
    expect(screen.queryByText("Nothing happened.")).toBeNull();
  });

  it("lists the app processes that didn't come up, with their output", () => {
    render(
      <CheckView
        check={round({ tester: tester({ app: [{ what: "Web", reason: "Exited 1", output: ["boom"] }] }) })}
      />,
    );
    expect(screen.getByText("Didn't come up")).toBeInTheDocument();
    expect(screen.getByText("Web")).toBeInTheDocument();
    expect(screen.getByText("Exited 1")).toBeInTheDocument();
    expect(screen.getByText("boom")).toBeInTheDocument();
  });

  it("says why the tester didn't run, or didn't finish", () => {
    const { rerender } = render(
      <CheckView check={round({ tester: tester({ outcome: "no-page", reason: "The setup has no page to open.", bullets: [] }) })} />,
    );
    expect(screen.getByText("Didn't run")).toBeInTheDocument();
    expect(screen.getByText("The setup has no page to open.")).toBeInTheDocument();
    rerender(<CheckView check={round({ tester: tester({ outcome: "didnt-finish", reason: "Moved on.", bullets: [] }) })} />);
    expect(screen.getByText("Didn't finish")).toBeInTheDocument();
    rerender(<CheckView check={round({ tester: tester({ outcome: "app-failed", reason: "Web didn't start.", app: [] }) })} />);
    expect(screen.getByText("The app didn't start")).toBeInTheDocument();
  });

  it("shows the kept mockup's comparison, the tester's own spec issues and what it changed", () => {
    render(
      <CheckView
        check={round({
          tester: tester({
            mockup: "The header differs.",
            issues: [{ where: "Outcome", problem: "Can't be done", test: "", shared: [], notes: "", guess: "As built" } as never],
            shared: [{ what: "A server table", undone: false }],
          }),
        })}
      />,
    );
    expect(screen.getByText("The header differs.")).toBeInTheDocument();
    expect(screen.getByText("Spec issues reported")).toBeInTheDocument();
    expect(screen.getByText("Can't be done")).toBeInTheDocument();
    expect(screen.getByText("A server table · still changed")).toBeInTheDocument();
  });

  it("lists the small bugs apart from the bugs, saying they don't fail the round", () => {
    render(<CheckView check={round({ smallBugs: [{ where: "docs/a.md:1", problem: "A typo" }] })} />);
    expect(screen.getByText("Small bugs")).toBeInTheDocument();
    expect(screen.getByText(/They don't fail the round/)).toBeInTheDocument();
    expect(screen.getByText("A typo")).toBeInTheDocument();
    expect(screen.getByText("No bugs.")).toBeInTheDocument();
  });
});

describe("CheckView, a round under way", () => {
  const run = (over: Partial<CheckRun> = {}): CheckRun => ({
    round: 2, url: "http://localhost:5200", seeded: true,
    reviewer: { summary: "Reviewer says fine.", bugs: [], smallBugs: [{ where: "a.ts:1", problem: "Small one" }], issues: [] },
    bullets: [{ markdown: "Open the page", key: "k", lead: null }],
    ...over,
  });

  it("shows the reviewer's part and Checking with the bullets and the app's link", () => {
    render(<CheckView check={null} run={run()} />);
    expect(screen.getByText("Round 2")).toBeInTheDocument();
    expect(screen.getByText("Reviewer says fine.")).toBeInTheDocument();
    expect(screen.getByText("Small one")).toBeInTheDocument();
    expect(screen.getByText("Checking")).toBeInTheDocument();
    expect(screen.getByText("Open the page")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "http://localhost:5200" })).toBeInTheDocument();
  });

  it("says Not started, Didn't finish and Paused when nothing runs", () => {
    const idle = { working: false, waiting: null };
    const { rerender } = render(<CheckView check={null} run={run({ bullets: null })} runState={idle} />);
    expect(screen.getByText("Not started")).toBeInTheDocument();
    rerender(<CheckView check={null} run={run()} runState={idle} />);
    expect(screen.getByText("Didn't finish")).toBeInTheDocument();
    rerender(<CheckView check={null} run={run()} runState={{ ...idle, paused: true }} />);
    expect(screen.getByText("Paused")).toBeInTheDocument();
  });
});
