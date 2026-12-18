import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { LaneSteps } from "./LaneSteps";

const css = import.meta.glob<string>("./LaneSteps.module.css", { query: "?raw", import: "default", eager: true })[
  "./LaneSteps.module.css"
]!;

/** The body of the first rule whose selector is exactly `selector`. */
const cssRule = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? "" : css.slice(start, css.indexOf("}", start));
};

const strip = (props: Partial<Parameters<typeof LaneSteps>[0]>) =>
  render(
    <MemoryRouter>
      <LaneSteps current="spec" navigable {...props} />
    </MemoryRouter>,
  );

describe("LaneSteps", () => {
  it("draws a skipped lane as skipped, plain text and never a link", () => {
    strip({ skipped: ["mockup"] });
    const list = screen.getByRole("list", { name: "Lanes" });
    const mockup = within(list).getByText("Mockup");
    expect(mockup).not.toHaveAttribute("href");
    expect(mockup.closest("li")).toHaveAttribute("data-status", "skipped");
    expect(within(list).queryByRole("link", { name: /Mockup/ })).toBeNull();
    expect(within(list).getByRole("link", { name: "Refine" })).toBeInTheDocument();
  });

  it("links Mockup like any past lane when it wasn't skipped", () => {
    strip({});
    expect(screen.getByRole("link", { name: "Mockup" })).toHaveAttribute("href", "/?lane=mockup");
  });

  it("reads a skipped lane as 'Mockup, skipped', with only its name struck through", () => {
    strip({ skipped: ["mockup"] });
    const list = screen.getByRole("list", { name: "Lanes" });
    const mockup = within(list).getAllByRole("listitem")[2]!;
    expect(mockup).toHaveTextContent(/^Mockup, skipped$/);
    // The note is its own element beside the name, so the strike-through and the visible name stay "Mockup"
    const note = within(mockup).getByText(", skipped");
    const name = within(mockup).getByText("Mockup");
    expect(note.parentElement).toBe(mockup);
    expect(name.contains(note)).toBe(false);
    expect(within(list).getAllByRole("listitem").filter((li) => li.textContent?.includes("skipped"))).toEqual([mockup]);
    expect(cssRule('.step[data-status="skipped"] .name')).toContain("text-decoration: line-through");
    expect(cssRule('.step[data-status="skipped"]')).not.toContain("line-through");
    expect(cssRule(".hidden")).toContain("clip-path: inset(50%)");
  });

  it("draws each lane's icon at 14px before its name, the icon hidden and the name the link's", () => {
    strip({ current: "check" });
    const list = screen.getByRole("list", { name: "Lanes" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => [...li.querySelectorAll("svg")].map((svg) => svg.getAttribute("data-icon")))).toEqual(
      ["ideas", "refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship", "done"].map((lane) => [`lanes.${lane}`]),
    );
    for (const li of items) {
      const svg = li.querySelector("svg")!;
      expect(svg).toHaveAttribute("data-size", "md");
      expect(svg).toHaveAttribute("aria-hidden", "true");
      // The icon comes first, in the link where the lane is one
      expect((li.querySelector("a") ?? li).firstElementChild).toBe(svg);
    }
    expect(within(list).getByRole("link", { name: "Refine" }).querySelector("svg")).toHaveAttribute("data-icon", "lanes.refine");
    expect(within(list).getByRole("link", { name: "Mockup" })).toBeInTheDocument();
    expect(within(list).getByRole("link", { name: "Build" })).toBeInTheDocument();
  });

  it("underlines only a link's name on hover, and draws coming and skipped lanes' icons faint", () => {
    expect(cssRule(".link:hover .name")).toContain("text-decoration: underline");
    expect(cssRule(".link:hover .name")).toContain("text-underline-offset: var(--link-underline-offset)");
    expect(cssRule(".link:hover")).toContain("text-decoration: none");
    expect(css).toMatch(/\.step\[data-status="future"\] \.icon,\s*\.step\[data-status="skipped"\] \.icon\s*\{[^}]*color: var\(--color-faint\)/);
    expect(css).not.toContain("::before");
  });

  it("draws no icon in the compact strip", () => {
    const { container } = strip({ compact: true });
    expect(container.querySelector("svg")).toBeNull();
  });

  it("marks past, current, skipped and future by data-status, never as text", () => {
    strip({ skipped: ["mockup"] });
    const list = screen.getByRole("list", { name: "Lanes" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("data-status"))).toEqual([
      "past",
      "past",
      "skipped",
      "current",
      "future",
      "future",
      "future",
      "future",
      "future",
      "future",
    ]);
    expect(items.map((li) => li.textContent)).toEqual([
      "Ideas",
      "Refine",
      "Mockup, skipped",
      "Spec",
      "Plan",
      "Build",
      "Check",
      "Try it",
      "Ship",
      "Done",
    ]);
    // No glyph marks a lane: the icons are svg, and hidden
    expect(list.textContent).not.toMatch(/[✓●–]/);
    for (const li of items) expect(li.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(items[3]).toHaveAttribute("aria-current", "step");
  });

  it("draws a skipped lane as skipped in the compact strip", () => {
    const { container } = strip({ compact: true, skipped: ["mockup"] });
    const segments = container.querySelectorAll("li");
    expect(Array.from(segments).map((s) => s.getAttribute("data-status")).slice(0, 4)).toEqual([
      "past",
      "past",
      "skipped",
      "current",
    ]);
  });
});

describe("LaneSteps, a route's coming lanes", () => {
  it("strikes a coming skipped lane through, plain text and never a link", () => {
    strip({ current: "spec", skipped: ["plan", "tryit"] });
    const list = screen.getByRole("list", { name: "Lanes" });
    for (const name of ["Plan", "Try it"]) {
      const item = within(list).getByText(name).closest("li")!;
      expect(item).toHaveAttribute("data-status", "skipped");
      expect(item).toHaveTextContent(`${name}, skipped`);
      expect(within(list).queryByRole("link", { name: new RegExp(name) })).toBeNull();
    }
    expect(within(list).getByText("Build").closest("li")).toHaveAttribute("data-status", "future");
  });

  it("still draws a past skipped lane as skipped and the rest as past", () => {
    strip({ current: "build", skipped: ["plan"] });
    const list = screen.getByRole("list", { name: "Lanes" });
    expect(within(list).getByText("Plan").closest("li")).toHaveAttribute("data-status", "skipped");
    expect(within(list).getByText("Spec").closest("li")).toHaveAttribute("data-status", "past");
  });
});

describe("LaneSteps, paused", () => {
  it("names the card's stub 'Build, paused' and keeps it the plain current outline", () => {
    strip({ current: "build", state: "paused" });
    const list = screen.getByRole("list", { name: "Lanes" });
    const stub = within(list).getByText("Build").closest("li")!;
    expect(stub).toHaveAttribute("data-state", "paused");
    expect(stub).toHaveAttribute("title", "Build · paused");
    expect(stub).toHaveTextContent("Build, paused");
    // No lamp rule for paused: only needs you and stopped are lit.
    expect(css).not.toMatch(/data-state="paused"/);
  });

  it("draws the miniature's stub with the pause icon and a tooltip that says paused", () => {
    const { container } = render(<LaneSteps current="build" compact state="paused" />);
    expect(container.querySelector("ol")).toHaveAttribute("title", "Build · paused");
    expect(container.querySelector('li[data-state="paused"] svg')).not.toBeNull();
  });
});

describe("LaneSteps, stopped and dropped", () => {
  it("names a stopped card's stub 'Build, Stopped' and lights it as the stopped lamp", () => {
    strip({ current: "build", state: "stopped" });
    const list = screen.getByRole("list", { name: "Lanes" });
    const stub = within(list).getByText("Build").closest("li")!;
    expect(stub).toHaveAttribute("data-state", "stopped");
    expect(stub).toHaveAttribute("title", "Build · Stopped");
    expect(stub).toHaveTextContent("Build, Stopped");
    expect(css).toMatch(/data-state="stopped"\] \{\s+border-color: var\(--state-lamp\)/);
  });

  it("draws the miniature's stopped stub with the octagon", () => {
    const { container } = render(<LaneSteps current="build" compact state="stopped" />);
    expect(container.querySelector("ol")).toHaveAttribute("title", "Build · Stopped");
    expect(container.querySelector('li[data-state="stopped"] svg')).not.toBeNull();
  });

  it("says Dropped on a Dropped card's Done stub, and never lights it", () => {
    strip({ current: "done", state: "dropped", skipped: ["tryit", "ship"] });
    const list = screen.getByRole("list", { name: "Lanes" });
    const stub = within(list).getByText("Done").closest("li")!;
    expect(stub).toHaveAttribute("data-state", "dropped");
    expect(stub).toHaveAttribute("title", "Done · Dropped");
    expect(stub).toHaveTextContent("Done, Dropped");
    expect(css).not.toMatch(/data-state="dropped"/);
    expect(within(list).getByText("Ship").closest("li")).toHaveAttribute("data-status", "skipped");
  });
});
