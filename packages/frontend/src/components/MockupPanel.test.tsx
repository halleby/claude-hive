import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { MockupInfo } from "@hive/shared";
import { MockupLookBack, MockupPanel } from "./MockupPanel";

const pages = (over: Partial<MockupInfo> = {}): MockupInfo => ({
  folder: "docs/mockups/c1",
  current: { kind: "pages", page: "docs/mockups/c1/index.html" },
  kept: null,
  files: ["index.html"],
  ...over,
});

describe("MockupPanel", () => {
  it("links a page to the served URL in a new tab, with the path and the reload hint", () => {
    render(<MockupPanel cardId="c1" mockup={pages()} />);
    const link = screen.getByRole("link", { name: "Open the mockup ↗" });
    expect(link).toHaveAttribute("href", "/api/cards/c1/mockup/index.html");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener");
    expect(screen.getByText("docs/mockups/c1/index.html")).toBeInTheDocument();
    expect(screen.getByText("Reload the tab after the designer's changes.")).toBeInTheDocument();
  });

  it("encodes each path segment but keeps the slashes", () => {
    const page = "docs/mockups/c1/my screens/a#b.html";
    render(<MockupPanel cardId="c1" mockup={pages({ current: { kind: "pages", page } })} />);
    expect(screen.getByRole("link", { name: "Open the mockup ↗" })).toHaveAttribute(
      "href",
      "/api/cards/c1/mockup/my%20screens/a%23b.html",
    );
  });

  it("opens a link in a new tab and shows its URL", () => {
    const url = "https://claude.ai/design/abc";
    render(<MockupPanel cardId="c1" mockup={pages({ current: { kind: "link", url }, files: [] })} />);
    const link = screen.getByRole("link", { name: "Open the mockup ↗" });
    expect(link).toHaveAttribute("href", url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener");
    expect(screen.getByText(url)).toBeInTheDocument();
    expect(screen.queryByText(/Reload the tab/)).toBeNull();
  });

  it("explains a link with no exported files", () => {
    const link = pages({ current: { kind: "link", url: "https://claude.ai/x" }, files: [] });
    render(<MockupPanel cardId="c1" mockup={link} />);
    expect(
      screen.getByText(
        "The hive can't open this link. Give the designer a path to exported screens, or the spec goes by the chat alone.",
      ),
    ).toBeInTheDocument();
  });

  it("doesn't explain a link that has exported files", () => {
    const link = pages({ current: { kind: "link", url: "https://claude.ai/x" }, files: ["a.png"] });
    render(<MockupPanel cardId="c1" mockup={link} />);
    expect(screen.queryByText(/The hive can't open this link/)).toBeNull();
  });

  it("shows the placeholder until the designer names a mockup", () => {
    const { rerender } = render(<MockupPanel cardId="c1" mockup={pages({ current: null })} />);
    expect(screen.getByText("The designer's mockup shows here once it has one.")).toBeInTheDocument();
    rerender(<MockupPanel cardId="c1" mockup={null} />);
    expect(screen.getByText("The designer's mockup shows here once it has one.")).toBeInTheDocument();
  });
});

describe("MockupLookBack", () => {
  it("lists a kept mockup's files as links while the worktree is there", () => {
    render(
      <MockupLookBack
        cardId="c1"
        hasWorktree
        mockup={pages({ kept: true, files: ["index.html", "my shots/a#1.png"] })}
      />,
    );
    expect(screen.getByText("Kept in docs/mockups/c1/")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "index.html" })).toHaveAttribute("href", "/api/cards/c1/mockup/index.html");
    expect(screen.getByRole("link", { name: "my shots/a#1.png" })).toHaveAttribute(
      "href",
      "/api/cards/c1/mockup/my%20shots/a%231.png",
    );
  });

  it("says where a kept mockup is on main once the worktree is gone", () => {
    render(<MockupLookBack cardId="c1" hasWorktree={false} mockup={pages({ kept: true, files: [] })} />);
    expect(screen.getByText("Kept: on main at docs/mockups/c1/.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  // docs/changelog/2026-12-23-the-picked-mockup-keeps-its-picture.md
  it("shows the picture taken at Good, kept or not, also once the pages are gone", () => {
    const { rerender } = render(<MockupLookBack cardId="c1" hasWorktree={false} mockup={pages({ kept: false, files: [], shot: "s1" })} />);
    const picture = () => screen.getByRole("img", { name: "The mockup, as it was at Good" });
    expect(picture()).toHaveAttribute("src", "/api/cards/c1/mockup-shot/s1");
    rerender(<MockupLookBack cardId="c1" hasWorktree={false} mockup={pages({ kept: true, files: [], shot: "s1" })} />);
    expect(picture()).toBeInTheDocument();
  });

  it("says a mockup wasn't kept, with its pages while they exist", () => {
    render(<MockupLookBack cardId="c1" hasWorktree mockup={pages({ kept: false })} />);
    expect(screen.getByText("Not kept.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the mockup ↗" })).toHaveAttribute("href", "/api/cards/c1/mockup/index.html");
  });

  it("says when the pages of a mockup that wasn't kept are gone", () => {
    render(<MockupLookBack cardId="c1" hasWorktree mockup={pages({ kept: false, files: [] })} />);
    expect(screen.getByText(/Its pages are gone\./)).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows a link mockup's URL as a link", () => {
    const url = "https://claude.ai/design/abc";
    render(
      <MockupLookBack cardId="c1" hasWorktree mockup={pages({ kept: true, current: { kind: "link", url }, files: [] })} />,
    );
    expect(screen.getByRole("link", { name: url })).toHaveAttribute("href", url);
  });

  it("says when nothing was named", () => {
    render(<MockupLookBack cardId="c1" hasWorktree mockup={pages({ kept: false, current: null, files: [] })} />);
    expect(screen.getByText("No mockup was made.")).toBeInTheDocument();
  });
});

describe("MockupPanel, versions", () => {
  afterEach(() => vi.restoreAllMocks());
  const versions = (over: Partial<MockupInfo> = {}): MockupInfo => ({
    folder: "docs/mockups/c1",
    current: {
      kind: "versions",
      versions: [
        { name: "A · Slider", folder: "a-slider", page: "docs/mockups/c1/a-slider/index.html" },
        { name: "B · Field", folder: "b-field", page: "docs/mockups/c1/b-field/index.html" },
      ],
    },
    kept: null,
    files: [],
    ...over,
  });

  it("opens every version from one link into the viewer's named tab, then lists each version by its name", () => {
    render(<MockupPanel cardId="c1" mockup={versions()} pick={{ reason: null }} />);
    const link = screen.getByRole("link", { name: "Open the mockup ↗" });
    expect(screen.getAllByRole("link", { name: "Open the mockup ↗" })).toHaveLength(1);
    expect(link).toHaveAttribute("href", "/cards/c1/mockup");
    expect(link).toHaveAttribute("target", "mockup-c1");
    // noopener would put the tab in a new browsing context group, and a second click would open another tab.
    expect(link).not.toHaveAttribute("rel");
    expect(screen.getByText("Its bar switches between the 2 versions. Reload the tab after the designer's changes.")).toBeInTheDocument();
    expect(screen.getByText("A · Slider")).toBeInTheDocument();
    expect(screen.getByText("B · Field")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open ↗" })).toBeNull();
  });

  it("asks before it picks, then calls pickVersion with the folder", async () => {
    const pick = vi.spyOn(api, "pickVersion").mockResolvedValue({});
    render(<MockupPanel cardId="c1" mockup={versions()} pick={{ reason: null }} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Pick" })[1]!);
    expect(pick).not.toHaveBeenCalled();
    expect(screen.getByText("Pick “B · Field”? The hive deletes the other versions: “A · Slider”.")).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("group", { name: "Confirm Pick" })).getByRole("button", { name: "Pick" }));
    expect(pick).toHaveBeenCalledWith("c1", "b-field");
  });

  it("shows a refusal on the row", async () => {
    vi.spyOn(api, "pickVersion").mockRejectedValue(new Error("Wait for the designer to finish"));
    render(<MockupPanel cardId="c1" mockup={versions()} pick={{ reason: null }} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Pick" })[0]!);
    await userEvent.click(within(screen.getByRole("group", { name: "Confirm Pick" })).getByRole("button", { name: "Pick" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Wait for the designer to finish");
  });

  it("greys Pick with the reason, and draws no Pick without a pick prop", () => {
    const { rerender } = render(<MockupPanel cardId="c1" mockup={versions()} pick={{ reason: "Answer the designer first" }} />);
    const buttons = screen.getAllByRole("button", { name: "Pick" });
    expect(buttons[0]).toBeDisabled();
    expect(buttons[0]).toHaveAttribute("title", "Answer the designer first");
    rerender(<MockupPanel cardId="c1" mockup={versions()} pick={null} />);
    expect(screen.queryByRole("button", { name: "Pick" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Open ↗" })).toBeNull();
    expect(screen.getAllByRole("link", { name: "Open the mockup ↗" })).toHaveLength(1);
  });

  it("says what was picked, in the panel and in the look-back", () => {
    const picked = pages({ picked: { name: "B · Field", others: ["A · Slider"], told: true } });
    const line = "You picked “B · Field” of 2 versions.";
    const { unmount } = render(<MockupPanel cardId="c1" mockup={picked} />);
    expect(screen.getByText(line)).toBeInTheDocument();
    unmount();
    render(<MockupLookBack cardId="c1" hasWorktree mockup={picked} />);
    expect(screen.getByText(line)).toBeInTheDocument();
  });
});
