import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { briefDifferences } from "@hive/shared";
import { SpecSays } from "./SpecSays";

afterEach(cleanup);

const SPEC = [
  "# T",
  "",
  "## Differences from the brief",
  "",
  "- **Out of scope**",
  "  - Brief: The preview stays as it is.",
  "  - Spec: The preview uses the printer's size.",
  "  - Why: Otherwise the preview and the paper differ.",
  "- **What done looks like**",
  "  - Brief: The size runs from 8 to 24.",
  "  - Spec: The size runs from 8 to 32.",
  "  - Settled: You asked for 32 in the Spec chat.",
  "",
].join("\n");
const retelling = { text: "Each printer gets its own size.", current: true };

describe("SpecSays", () => {
  it("shows the retelling and, live, the count, the open item with its Why and the settled one with its reason", () => {
    render(<SpecSays retelling={retelling} differences={briefDifferences(SPEC)} place="live" />);
    expect(screen.getByRole("heading", { level: 3, name: "The reviewer's retelling" })).toBeInTheDocument();
    expect(screen.getByText("Each printer gets its own size.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: /Differences from the brief/ })).toHaveTextContent("2 · 1 not settled");
    expect(screen.getByText("Not settled")).toBeInTheDocument();
    expect(screen.getByText("Otherwise the preview and the paper differ.")).toBeInTheDocument();
    expect(screen.getByText("Sign off as it is, or reply in the chat to change it.")).toBeInTheDocument();
    expect(screen.getByText("Settled")).toBeInTheDocument();
    expect(screen.getByText("You asked for 32 in the Spec chat.")).toBeInTheDocument();
    expect(screen.getByText("“The preview stays as it is.”")).toBeInTheDocument();
  });

  it("says the retelling is out of date, and that none is stored yet", () => {
    const { rerender } = render(<SpecSays retelling={{ text: "x", current: false }} differences={briefDifferences(SPEC)} place="live" />);
    expect(screen.getByText("The spec has changed since the reviewer read it.")).toBeInTheDocument();
    rerender(<SpecSays retelling={null} differences={briefDifferences(SPEC)} place="live" />);
    expect(screen.getByText("The blind review writes its retelling here when it runs.")).toBeInTheDocument();
  });

  it("says None. as the spec deciding nothing differently, and an error as Not listed", () => {
    const { rerender } = render(<SpecSays retelling={null} differences={briefDifferences("## Differences from the brief\n\nNone.\n")} place="live" />);
    expect(screen.getByText("The spec decides nothing differently from the brief.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: /Differences from the brief/ })).toHaveTextContent("None");
    rerender(<SpecSays retelling={null} differences={briefDifferences("# T")} place="live" />);
    expect(screen.getByRole("heading", { level: 3, name: /Differences from the brief/ })).toHaveTextContent("Not listed");
    expect(screen.getByText(/Read the spec, then press Sign off\./)).toBeInTheDocument();
  });

  it("looks back quietly: an open item says it was signed off as it is, with its Why alone", () => {
    render(<SpecSays retelling={retelling} differences={briefDifferences(SPEC)} place="back" />);
    expect(screen.getByText("Signed off as it is")).toBeInTheDocument();
    expect(screen.queryByText("Not settled")).toBeNull();
    expect(screen.getByText("Otherwise the preview and the paper differ.")).toBeInTheDocument();
    expect(screen.queryByText(/reply in the chat/)).toBeNull();
  });

  it("looks back without a false Not listed, and draws nothing with neither part", () => {
    const { container, rerender } = render(<SpecSays retelling={retelling} differences={briefDifferences("# T")} place="back" />);
    expect(screen.getByRole("heading", { level: 3, name: "The reviewer's retelling" })).toBeInTheDocument();
    expect(screen.queryByText("Not listed")).toBeNull();
    rerender(<SpecSays retelling={null} differences={briefDifferences("# T")} place="back" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says a list that doesn't read live, and looks back at it without asking for Sign off", () => {
    const broken = briefDifferences("# T\n\n## Differences from the brief\n\nThe spec follows the brief.\n");
    const { rerender } = render(<SpecSays retelling={retelling} differences={broken} place="live" />);
    expect(screen.getByText(/isn't a difference/)).toHaveTextContent(/Read the spec, then press Sign off\.$/);
    rerender(<SpecSays retelling={retelling} differences={broken} place="back" />);
    expect(screen.getByRole("heading", { level: 3, name: /Differences from the brief/ })).toHaveTextContent("Not listed");
    expect(screen.getByText(/isn't a difference/)).not.toHaveTextContent("press Sign off");
  });

  it("leaves out the Why and Settled lines on Home", () => {
    render(<SpecSays retelling={retelling} differences={briefDifferences(SPEC)} place="home" />);
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("Not settled")).toBeInTheDocument();
    expect(screen.queryByText("Otherwise the preview and the paper differ.")).toBeNull();
    expect(screen.queryByText("You asked for 32 in the Spec chat.")).toBeNull();
    expect(screen.queryByText(/reply in the chat/)).toBeNull();
  });
});
