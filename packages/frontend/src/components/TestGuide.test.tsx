import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardDetail, TickMark } from "@hive/shared";
import { api } from "../api/client";
import { addFailLine, outcomeParts, removeFailLine } from "./outcome";
import { LiveTestGuide } from "./TestGuide";

const SPEC = "# T\n\n## Outcome\n\n**What you get:**\n\n- A button\n\n**How to verify:**\n\n- **First:** do one.\n- Second thing. More.\n- Third thing.\n- Fourth thing.\n";

function card(ticks: Record<string, TickMark> = {}, specText: string | null = SPEC): CardDetail {
  return { id: "c1", ticks, spec: specText === null ? null : { text: specText } } as unknown as CardDetail;
}

function Harness({ detail, reading = false, onReload = () => {} }: { detail: CardDetail; reading?: boolean; onReload?: () => void }) {
  const [text, setText] = useState("");
  const parts = outcomeParts(detail.spec?.text ?? null);
  return (
    <>
      <output data-testid="box">{text}</output>
      <LiveTestGuide
        detail={detail}
        parts={parts}
        text={text}
        addLine={(line) => setText((t) => addFailLine(t, line))}
        removeLine={(line) => setText((t) => removeFailLine(t, line))}
        focusEnd={() => {}}
        reading={reading}
        onReload={onReload}
      />
    </>
  );
}

afterEach(() => vi.restoreAllMocks());

describe("LiveTestGuide", () => {
  // docs/changelog/2026-12-23-each-bullet-says-who-checks-it.md
  it("lists your bullets first, then the tester's, then the ones tests check", () => {
    const spec = "# T\n\n## Outcome\n\n**How to verify:**\n\n- Open it. Checked by: the tester.\n- It refuses the 33rd. Checked by: a test.\n- Print it. Checked by: you.\n";
    const tester = {
      outcome: "checked", reason: "", summary: "", mockup: null, app: [], shared: [], issues: [],
      bullets: [{ n: 1, key: "Open it. Checked by: the tester.", text: "", result: "pass", evidence: "ok" }],
    };
    const detail = { ...card({}, spec), check: { round: 2, summary: "", bugs: [], smallBugs: [], tester } } as unknown as CardDetail;
    render(<Harness detail={detail} />);
    const headings = ["Yours to try", "The tester passed 1, in Check round 2", "Tests check 1, read in Check round 2"];
    for (const heading of headings) expect(screen.getByText(heading)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => [li.getAttribute("value"), li.textContent!.replace(/^PassFail/, "")])).toEqual([
      ["3", "Print it. Checked by: you."],
      ["1", "Open it. Checked by: the tester."],
      ["2", "It refuses the 33rd. Checked by: a test."],
    ]);
  });

  it("counts the ticks", async () => {
    vi.spyOn(api, "setTick").mockResolvedValue({ ok: true });
    render(<Harness detail={card()} />);
    expect(screen.getByText("None ticked yet")).toBeInTheDocument();
    const [pass1, pass2] = screen.getAllByRole("button", { name: "Pass" });
    await userEvent.click(pass1!);
    await userEvent.click(pass2!);
    await userEvent.click(screen.getAllByRole("button", { name: "Fail" })[2]!);
    expect(screen.getByText("2 passed · 1 failed · 1 to go")).toBeInTheDocument();
  });

  it("presses, unmarks and switches, sending each press with the bullet's key", async () => {
    const setTick = vi.spyOn(api, "setTick").mockResolvedValue({ ok: true });
    render(<Harness detail={card()} />);
    const pass = screen.getAllByRole("button", { name: "Pass" })[0]!;
    const fail = screen.getAllByRole("button", { name: "Fail" })[0]!;
    await userEvent.click(pass);
    expect(pass).toHaveAttribute("aria-pressed", "true");
    expect(setTick).toHaveBeenLastCalledWith("c1", { bullet: "**First:** do one.", mark: "pass" });
    await userEvent.click(fail);
    expect(pass).toHaveAttribute("aria-pressed", "false");
    expect(fail).toHaveAttribute("aria-pressed", "true");
    expect(setTick).toHaveBeenLastCalledWith("c1", { bullet: "**First:** do one.", mark: "fail" });
    await userEvent.click(fail);
    expect(fail).toHaveAttribute("aria-pressed", "false");
    expect(setTick).toHaveBeenLastCalledWith("c1", { bullet: "**First:** do one.", mark: null });
  });

  // docs/changelog/2026-12-23-the-page-keeps-what-you-typed.md
  it("takes a failed Fail's line out of the feedback again", async () => {
    vi.spyOn(api, "setTick").mockRejectedValue(new Error("Nope"));
    render(<Harness detail={card()} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Fail" })[0]!);
    expect(await screen.findByText("Nope")).toBeInTheDocument();
    expect(screen.getByTestId("box")).toHaveTextContent(/^$/);
  });

  it("shows a failed tick's error under the guide and loads the card again", async () => {
    vi.spyOn(api, "setTick").mockRejectedValue(new Error("Nope"));
    const onReload = vi.fn();
    render(<Harness detail={card()} onReload={onReload} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Pass" })[0]!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nope");
    expect(onReload).toHaveBeenCalled();
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Pass" })[0]).toHaveAttribute("aria-pressed", "false"));
  });

  it("disables every tick button while your words are being read", () => {
    render(<Harness detail={card()} reading />);
    for (const button of [...screen.getAllByRole("button", { name: "Pass" }), ...screen.getAllByRole("button", { name: "Fail" })]) {
      expect(button).toBeDisabled();
    }
  });

  it("draws Pass's and Fail's marks in CSS from data-kind, never a glyph in the text", () => {
    render(<Harness detail={card()} />);
    const pass = screen.getAllByRole("button", { name: "Pass" })[0]!;
    const fail = screen.getAllByRole("button", { name: "Fail" })[0]!;
    expect(pass).toHaveTextContent(/^Pass$/);
    expect(fail).toHaveTextContent(/^Fail$/);
    expect(pass).toHaveAttribute("data-kind", "pass");
    expect(fail).toHaveAttribute("data-kind", "fail");
    const css = import.meta
      .glob<string>("./TestGuide.module.css", { query: "?raw", import: "default", eager: true })["./TestGuide.module.css"]!
      .replace(/\r\n/g, "\n");
    expect(css).toContain('.tick[data-kind="pass"]::before {');
    expect(css).toContain('.tick[data-kind="fail"]::before {');
  });

  it("says In your feedback, then Not in your feedback with Add it again", async () => {
    vi.spyOn(api, "setTick").mockResolvedValue({ ok: true });
    render(<Harness detail={card()} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Fail" })[1]!);
    expect(screen.getByTestId("box")).toHaveTextContent("✗ 2. Second thing. —");
    expect(screen.getByText("In your feedback")).toBeInTheDocument();
  });

  it("shows the whole Outcome as text when there are no bullets", () => {
    render(<Harness detail={card({}, "## Outcome\n\n- Just this\n")} />);
    expect(screen.getByText("Just this")).toBeInTheDocument();
    expect(screen.queryByText("How to verify")).toBeNull();
    expect(screen.queryByRole("button", { name: "Pass" })).toBeNull();
  });

  it("says when the spec has no Outcome section", () => {
    render(<Harness detail={card({}, null)} />);
    expect(screen.getByText("The spec has no Outcome section.")).toBeInTheDocument();
  });
});

describe("LiveTestGuide, the tester's groups", () => {
  const checkOf = (results: Record<string, "pass" | "fail" | "cant-verify">, evidence = "It failed."): CardDetail["check"] =>
    ({
      round: 3, summary: "s", bugs: [],
      tester: {
        outcome: "checked", reason: "", summary: "", mockup: null, app: [], shared: [], issues: [],
        bullets: Object.entries(results).map(([key, result], i) => ({ n: i + 1, key, text: key, result, evidence })),
      },
    }) as CardDetail["check"];
  const withCheck = (check: CardDetail["check"], ticks: Record<string, TickMark> = {}) =>
    ({ ...card(ticks), check }) as CardDetail;

  it("lists Yours to try first, with the tester's reason, then what the tester passed", () => {
    const check = checkOf({
      "**First:** do one.": "pass",
      "Second thing. More.": "fail",
      "Third thing.": "pass",
    });
    render(<Harness detail={withCheck(check)} />);
    const headings = screen.getAllByText(/^(Yours to try|The tester passed)/).map((h) => h.textContent);
    expect(headings).toEqual(["Yours to try", "The tester passed 2, in Check round 3"]);
    expect(screen.getByText("It failed.")).toBeInTheDocument();
    // Fourth thing has no result (reworded since): it is yours to try as well.
    const yours = document.querySelector("ol")!;
    expect(yours.textContent).toContain("Second thing.");
    expect(yours.textContent).toContain("Fourth thing.");
    expect(yours.textContent).not.toContain("Third thing.");
  });

  it("keeps Pass and Fail on every bullet, passed ones too", () => {
    render(<Harness detail={withCheck(checkOf({ "**First:** do one.": "pass" }))} />);
    expect(screen.getAllByRole("button", { name: "Pass" })).toHaveLength(4);
    expect(screen.getAllByRole("button", { name: "Fail" })).toHaveLength(4);
  });

  it("writes a Fail's line with the bullet's place in the spec, not in the guide", async () => {
    vi.spyOn(api, "setTick").mockResolvedValue({ ok: true });
    // Bullets 1 and 2 passed, so bullet 3 is the first in the guide; its line still says 3.
    render(<Harness detail={withCheck(checkOf({ "**First:** do one.": "pass", "Second thing. More.": "pass" }))} />);
    const groups = screen.getAllByRole("group", { name: /^Check \d$/ });
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual(["Check 3", "Check 4", "Check 1", "Check 2"]);
    await userEvent.click(within(groups[0]!).getByRole("button", { name: "Fail" }));
    expect(screen.getByTestId("box")).toHaveTextContent("✗ 3. Third thing. —");
  });

  it("shows why the tester didn't run, above the plain list", () => {
    const check = { round: 1, summary: "s", bugs: [], tester: { outcome: "no-page", reason: "The setup has no page to open.", summary: "", bullets: [], mockup: null, app: [], shared: [], issues: [] } };
    render(<Harness detail={withCheck(check as never)} />);
    expect(screen.getByText("The setup has no page to open.")).toBeInTheDocument();
    expect(screen.queryByText(/^Yours to try/)).toBeNull();
    expect(screen.getAllByRole("button", { name: "Pass" })).toHaveLength(4);
  });
});
