import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router";
import { imageUrl } from "../api/client";
import { IdeaView, ParkedLine } from "./IdeaView";

describe("IdeaView", () => {
  it("shows the title as a heading and the text with its line breaks", () => {
    render(<IdeaView title="Bigger font" text={"Line one.\nLine two."} />);
    expect(screen.getByRole("heading", { name: "Bigger font" })).toBeInTheDocument();
    expect(screen.getByText(/Line one\./).textContent).toBe("Line one.\nLine two.");
  });
});

describe("ParkedLine", () => {
  const parks = [{ lane: "build" as const, branch: "hive/x", at: "2026-12-03T10:00:00Z" }];

  it("says where the card was parked from, when, and where the work is kept", () => {
    render(
      <MemoryRouter>
        <ParkedLine cardId="c1" parks={parks} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/^Parked from Build on 3 Dec\. The work is kept on hive\/x\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "History" })).toHaveAttribute("href", "/cards/c1/history");
  });

  it("names the last park, and draws nothing without one", () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <ParkedLine cardId="c1" parks={[...parks, { lane: "spec", branch: "hive/x-2", at: "2026-12-04T10:00:00Z" }]} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Parked from Spec on 4 Dec\. The work is kept on hive\/x-2/)).toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <ParkedLine cardId="c1" parks={undefined} />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("IdeaView images", () => {
  it("shows a marker as a thumbnail, not as text", () => {
    const id = "0b6d7c4e-1f2a-4b3c-8d9e-0a1b2c3d4e5f";
    const { container } = render(<IdeaView title="T" text={`Words\n\n[[image:${id}]]`} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(imageUrl(id));
    expect(screen.queryByText(/\[\[image/)).toBeNull();
    expect(screen.getByText("Words")).toBeInTheDocument();
  });
});
