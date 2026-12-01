import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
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
