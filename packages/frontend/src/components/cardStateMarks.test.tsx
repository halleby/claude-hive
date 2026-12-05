// How a card shows its state on the Board's tiles, Home's mini tiles and Home's entries
// (docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md): every style's mark is drawn, tagged data-card-mark,
// and global.css shows only the one Settings' Card state picks. The coupon track, the default, carries the state on its
// own stub; under the other styles it only marks the lane. Stylesheets stay empty in tests, so the rules are read as
// text, as styles/rules.test.ts reads them.
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { CardSummary, ForYouItem } from "@hive/shared";
import { CardTile } from "./CardTile";
import { ForYouEntry } from "./ForYouEntry";
import { LaneSteps } from "./LaneSteps";
import { MiniTile } from "./MiniTile";

const sheets = import.meta.glob<string>(["../styles/*.css", "./*.module.css", "./ui/*.module.css"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const sheet = (name: string) => Object.entries(sheets).find(([path]) => path.endsWith(`/${name}`))![1];
const strip = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "");
/** The body of the rule whose selector list is exactly `selector`, whitespace folded. */
function rule(source: string, selector: string): string {
  const flat = strip(source).replace(/\s+/g, " ");
  const at = flat.indexOf(`${selector} {`);
  return at === -1 ? "" : flat.slice(at + selector.length + 2, flat.indexOf("}", at));
}

const card = (over: Partial<CardSummary> = {}): CardSummary => ({
  id: "c1",
  projectId: "p1",
  title: "Adjustable printer font",
  lane: "refine",
  state: "needs-you",
  moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: null,
  ...over,
});

const current = (container: HTMLElement) => container.querySelector('ol li[data-status="current"]')!;

describe("the coupon track on a Board tile", () => {
  it("carries a needs-you card's state on its own stub, the hand in it, and the lane's place in the tooltip", () => {
    const { container } = render(<CardTile card={card()} />);
    const track = container.querySelector("ol")!;
    expect(track).toHaveAttribute("aria-hidden", "true");
    expect(track).toHaveAttribute("title", "Refine · Needs you");
    expect(current(container)).toHaveAttribute("data-state", "needs-you");
    expect(current(container).querySelector('svg[data-icon="badges.needs-you"]')).not.toBeNull();
    expect(track.querySelectorAll("svg")).toHaveLength(1);
  });

  it("carries the loader on a working card's stub, and a queued card's place in the tooltip", () => {
    const { container } = render(<CardTile card={card({ lane: "ship", state: "working", queuePlace: 2 })} />);
    expect(current(container)).toHaveAttribute("data-state", "working");
    expect(current(container).querySelector('svg[data-icon="badges.working"]')).not.toBeNull();
    expect(container.querySelector("ol")).toHaveAttribute("title", "Ship · Working · Queued · 2nd");
  });

  it("draws no track on an idea or a landed card: only a card in progress has one", () => {
    const { container, rerender } = render(<CardTile card={card({ lane: "ideas" })} onStart={async () => {}} />);
    expect(container.querySelector("ol")).toBeNull();
    rerender(<CardTile card={card({ lane: "done" })} />);
    expect(container.querySelector("ol")).toBeNull();
    rerender(<CardTile card={card({ lane: "done" })} compact />);
    expect(container.querySelector("ol")).toBeNull();
  });

  it("draws no track on a ready idea, whose pill says it needs you", () => {
    const ready = card({ lane: "ideas", waitsFor: { id: "w1", title: "Phase 1", lane: "done" } });
    const { container } = render(
      <MemoryRouter>
        <CardTile card={ready} />
      </MemoryRouter>,
    );
    expect(container.querySelector("ol")).toBeNull();
    expect(screen.getByText("Needs you")).toHaveAttribute("data-card-mark", "pill");
  });

  it("marks a ready idea's hand as having no track, so the coupon track still shows it, and a card in progress's not", () => {
    const ready = card({ lane: "ideas", waitsFor: { id: "w1", title: "Phase 1", lane: "done" } });
    const { container, rerender } = render(
      <MemoryRouter>
        <CardTile card={ready} />
      </MemoryRouter>,
    );
    const hand = container.querySelector('[data-card-mark="icon"]')!;
    expect(hand.querySelector('svg[data-icon="badges.needs-you"]')).not.toBeNull();
    expect(hand).toHaveAttribute("data-untracked");
    rerender(
      <MemoryRouter>
        <CardTile card={card()} />
      </MemoryRouter>,
    );
    expect(container.querySelector('[data-card-mark="icon"]')).not.toHaveAttribute("data-untracked");
  });

  it("strikes a lane the card skipped, from its summary, and draws none when the summary names none", () => {
    const { container, rerender } = render(<CardTile card={card({ lane: "build", state: "working", skipped: ["mockup"] })} />);
    const statuses = () => [...container.querySelectorAll("ol li")].map((li) => li.getAttribute("data-status"));
    expect(statuses().slice(0, 6)).toEqual(["past", "past", "skipped", "past", "past", "current"]);
    rerender(<CardTile card={card({ lane: "build", state: "working" })} />);
    expect(statuses()).not.toContain("skipped");
  });

  it("puts a Comfortable tile's pill on its own line, after the track's row, and a Compact one's beside the track", () => {
    const { container, rerender } = render(<CardTile card={card({ lane: "build", state: "working" })} showLane />);
    const pill = screen.getByText("Working");
    expect(pill.parentElement).toBe(container.querySelector("article"));
    expect(container.querySelector("ol")!.parentElement!.contains(pill)).toBe(false);
    rerender(<CardTile compact card={card({ lane: "build", state: "working" })} />);
    expect(container.querySelector("ol")!.parentElement!.contains(screen.getByRole("img", { name: "Working" }))).toBe(true);
  });

  it("tags the pill and the icon by the title with their Card state marks, and keeps the icon out of the title's name", () => {
    const { container } = render(<CardTile card={card()} onOpen={() => {}} />);
    expect(screen.getByText("Needs you")).toHaveAttribute("data-card-mark", "pill");
    const title = screen.getByRole("button", { name: "Adjustable printer font" });
    const icon = title.querySelector('[data-card-mark="icon"]')!;
    expect(icon.querySelector('svg[data-icon="badges.needs-you"]')).not.toBeNull();
    expect(title.firstElementChild).toBe(icon);
    expect(container.querySelector('[data-card-mark="project"]')).toBeNull();
  });

  it("tags a Compact tile's mark-only pill too", () => {
    render(<CardTile compact card={card()} />);
    expect(screen.getByRole("img", { name: "Needs you" })).toHaveAttribute("data-card-mark", "pill");
  });

  it("gives the whole title as a tooltip on its words, since it wraps to two lines at most", () => {
    render(<CardTile card={card({ title: "A very long title" })} />);
    expect(screen.getByText("A very long title")).toHaveAttribute("title", "A very long title");
  });

  it("puts the lane's name on its own line above the track on a By project tile", () => {
    const { container } = render(<CardTile card={card({ lane: "build", state: "working" })} showLane />);
    const name = screen.getByText("Build");
    expect(name.parentElement).toBe(container.querySelector("article"));
    expect(name.compareDocumentPosition(container.querySelector("ol")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector("ol")!.parentElement!.contains(name)).toBe(false);
  });
});

describe("the coupon track on a mini tile", () => {
  it("strikes a skipped lane, and puts its pill on its own line", () => {
    const { container } = render(
      <MemoryRouter>
        <MiniTile card={card({ lane: "check", skipped: ["mockup"] })} mark={{ color: "green", icon: "anchor" }} />
      </MemoryRouter>,
    );
    expect(container.querySelector('ol li[data-status="skipped"]')).not.toBeNull();
    expect(container.querySelector("ol")!.parentElement!.contains(screen.getByText("Needs you"))).toBe(false);
  });

  it("carries the state on its stub, and tags its pill, its icon and, on a phone, its project's mark", () => {
    const { container } = render(
      <MemoryRouter>
        <MiniTile card={card({ lane: "build", state: "working" })} mark={{ color: "green", icon: "anchor" }} />
      </MemoryRouter>,
    );
    expect(current(container)).toHaveAttribute("data-state", "working");
    expect(current(container).querySelector('svg[data-icon="badges.working"]')).not.toBeNull();
    expect(screen.getByText("Working")).toHaveAttribute("data-card-mark", "pill");
    expect(container.querySelector('[data-card-mark="icon"] svg[data-icon="badges.working"]')).not.toBeNull();
    expect(screen.getByRole("link", { name: "Adjustable printer font, Build, working" })).toBeInTheDocument();
  });
});

describe("the coupon track on a Home entry", () => {
  const item: ForYouItem = {
    card: card({ lane: "tryit" }),
    projectName: "flux",
    projectColor: "amber",
    projectIcon: "anchor",
    since: "2026-11-27T10:00:00Z",
    kind: "try-it",
    text: "Try it out",
    pending: null,
    actions: [],
    app: null,
    once: null,
    mockup: null,
    whatYouGet: null,
    idea: null,
  };

  it("lights the stub of the lane the card waits in, with the tag beside the track", () => {
    const { container } = render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={item} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    expect(container.querySelector("ol")).toHaveAttribute("title", "Try it · Needs you");
    expect(current(container)).toHaveAttribute("data-state", "needs-you");
    const tag = screen.getByText("Try it", { selector: "span[data-tone]" });
    expect(tag).toHaveAttribute("data-card-mark", "tag");
    expect(tag.parentElement).toBe(container.querySelector("ol")!.parentElement);
  });

  it("draws no track for a ready idea, whose tag says Ideas · ready, and strikes a skipped lane on a card's", () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={{ ...item, kind: "ready", card: card({ lane: "ideas" }) }} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    expect(container.querySelector("ol")).toBeNull();
    expect(screen.getByText("Ideas · ready")).toHaveAttribute("data-card-mark", "tag");
    expect(container.querySelector('[data-card-mark="icon"]')).toHaveAttribute("data-untracked");
    rerender(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={{ ...item, card: card({ lane: "tryit", skipped: ["mockup"] }) }} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    expect(container.querySelector('ol li[data-status="skipped"]')).not.toBeNull();
  });

  it("tags the project mark by the project's name and the hand by the title, and keeps the title's link and words", () => {
    const { container } = render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={item} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    const mark = container.querySelector('[data-card-mark="project"]')!;
    expect(within(mark as HTMLElement).queryByText(/./)).toBeNull();
    const block = mark.querySelector('[data-size="sm"][data-project-color="amber"]')!;
    expect(block).not.toBeNull();
    expect(block.querySelector(`svg[data-icon="projects.${item.projectIcon}"]`)).not.toBeNull();
    const link = screen.getByRole("link", { name: "Adjustable printer font" });
    expect(link).toHaveAttribute("title", "Adjustable printer font");
    expect(link.parentElement!.querySelector('[data-card-mark="icon"] svg[data-icon="badges.needs-you"]')).not.toBeNull();
  });
});

describe("the miniature track", () => {
  it("draws the state's icon only on the card's own stub, and only when given a state", () => {
    const { container, rerender } = render(<LaneSteps current="check" compact state="needs-you" />);
    const items = [...container.querySelectorAll("li")];
    expect(items.map((li) => li.querySelector("svg")?.getAttribute("data-icon") ?? null)).toEqual([
      null, null, null, null, null, null, "badges.needs-you", null, null, null,
    ]);
    rerender(<LaneSteps current="check" compact />);
    expect(container.querySelector("svg")).toBeNull();
  });
});

describe("the Card state rules", () => {
  const global = sheet("global.css");
  const tokens = sheet("tokens.css");

  it("keeps the pill for screen readers but hides it from the eye, unless Outlined pill or Pill, rail and icon is picked", () => {
    const body = rule(global, ':root:not([data-card-state="outline"]):not([data-card-state="pill"]) [data-card-mark="pill"]');
    expect(body).toContain("position: absolute;");
    expect(body).toContain("clip-path: inset(50%);");
    expect(body).not.toContain("display: none");
  });

  it("shows the icon by the title only under Icon by title and Rail and icon, and a card's project mark only under Pill, rail and icon", () => {
    expect(
      rule(
        global,
        ':root:not([data-card-state="icon"]):not([data-card-state="rail"]) [data-card-mark="icon"]:not([data-untracked]), :root[data-card-state="outline"] [data-card-mark="icon"], :root[data-card-state="pill"] [data-card-mark="icon"]',
      ),
    ).toContain("display: none;");
    expect(rule(global, ':root:not([data-card-state="pill"]) [data-card-mark="project"]')).toContain("display: none;");
  });

  it("gives the rail a width only under Rail and icon, and Pill, rail and icon", () => {
    expect(tokens).toMatch(/--card-rail-width: 0px;/);
    expect(tokens).toMatch(/--card-rail-width-wide: 0px;/);
    const on = rule(tokens, ':root[data-card-state="rail"], :root[data-card-state="pill"]');
    expect(on).toContain("--card-rail-width: var(--rail-width);");
    expect(on).toContain("--card-rail-width-wide: var(--rail-width-wide);");
    for (const name of ["CardTile.module.css", "MiniTile.module.css"]) {
      expect(rule(sheet(name), ".tile::before")).toContain("width: var(--card-rail-width);");
    }
    expect(rule(sheet("ForYouEntry.module.css"), ".entry::before")).toContain("width: var(--card-rail-width-wide);");
  });

  it("lights the track's own stub as a lamp under the coupon track, and quiets it to the plain outline under the others", () => {
    const steps = sheet("LaneSteps.module.css");
    expect(rule(steps, '.segment[data-status="current"][data-state="needs-you"], .segment[data-status="current"][data-state="stopped"]')).toContain(
      "background: var(--state-lamp);",
    );
    const quiet = rule(steps, ':global(:root[data-card-state]:not([data-card-state="coupon"])) .segment[data-status="current"]');
    expect(quiet).toContain("background: var(--color-surface);");
    expect(quiet).toContain("border-color: var(--color-stub-current-border);");
    expect(rule(steps, ':global(:root[data-card-state]:not([data-card-state="coupon"])) .segmentMark')).toContain("display: none;");
  });

  it("keeps the ten stubs one width, and the lane's name above a mini tile's track, so tracks line up", () => {
    const steps = sheet("LaneSteps.module.css");
    expect(steps).not.toMatch(/min-width: var\(--mini-track-lit/);
    expect(rule(steps, ".segment")).toContain("flex: 1 1 0;");
    expect(rule(steps, '.segment[data-status="skipped"]')).toContain("border-style: dashed;");
    expect(rule(sheet("MiniTile.module.css"), ".meta")).toContain("display: grid;");
  });

  it("outlines a card's pill under Outlined pill", () => {
    expect(rule(sheet("Badge.module.css"), ':global(:root[data-card-state="outline"]) .badge[data-card-mark]')).toContain(
      "background: none;",
    );
  });
});

describe("the Density rules", () => {
  const tokens = sheet("tokens.css");

  it("tightens only padding and gaps in Compact, so what you read keeps its size", () => {
    const compact = rule(tokens, ':root[data-density="compact"]');
    expect(compact).toContain("--home-list-gap: 0;");
    expect(compact).toContain("--entry-padding-block: var(--space-3);");
    expect([...compact.matchAll(/(--[\w-]+):/g)].map((m) => m[1]).filter((name) => !/(padding|gap)/.test(name!))).toEqual([]);
  });

  it("makes a Home entry a row in Compact, with the actions beside the title and track, and a card again on a phone", () => {
    const entry = sheet("ForYouEntry.module.css");
    expect(rule(entry, ':global(:root[data-density="compact"]) .head')).toContain('grid-template-areas: "title title age" "where line main";');
    expect(rule(entry, ':global(:root[data-density="compact"]) .entry[data-open="true"] > .head')).toContain('grid-template-areas: "title age" "where main";');
    expect(rule(entry, ".main")).toContain("grid-area: main;");
    const phone = strip(entry).slice(strip(entry).indexOf("@media (max-width: 40rem)"));
    expect(rule(phone, '.head, :global(:root[data-density="compact"]) .head')).toContain('grid-template-areas: "project age" "title title" "where where" "line line";');
  });
});
