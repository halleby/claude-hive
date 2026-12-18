// How a card shows its state on the Board's tiles, Home's mini tiles and Home's entries
// (docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md, docs/changelog/2026-12-05-card-state-marks-you-mix.md):
// every mark is drawn, tagged data-card-mark, and the stylesheets show each mark Settings' Card state ticks. With Lit
// track ticked, the default, the track carries the state on its own stub; without it the track only marks the lane.
// Stylesheets stay empty in tests, so the rules are read as text, as styles/rules.test.ts reads them.
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardSummary, ForYouItem } from "@hive/shared";
import { CardTile } from "./CardTile";
import { ForYouEntry } from "./ForYouEntry";
import { LaneSteps } from "./LaneSteps";
import { MiniTile } from "./MiniTile";

const sheets = import.meta.glob<string>(["../styles/*.css", "./*.module.css", "./ui/*.module.css", "../pages/ForYou.module.css"], {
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
  moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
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
    const ready = card({ lane: "ideas", waitsFor: [{ id: "w1", title: "Phase 1", lane: "done", project: null }] });
    const { container } = render(
      <MemoryRouter>
        <CardTile card={ready} />
      </MemoryRouter>,
    );
    expect(container.querySelector("ol")).toBeNull();
    expect(screen.getByText("Needs you")).toHaveAttribute("data-card-mark", "pill");
  });

  it("marks a ready idea's hand as having no track, so the coupon track still shows it, and a card in progress's not", () => {
    const ready = card({ lane: "ideas", waitsFor: [{ id: "w1", title: "Phase 1", lane: "done", project: null }] });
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
    // The slim bar has no icons: the lane's line says the state instead
    // (docs/changelog/2026-12-15-slim-bar-in-homes-in-progress-column.md).
    expect(current(container).querySelector("svg")).toBeNull();
    expect(screen.getByText("Build")).toHaveTextContent(/^Build · Working$/);
    expect(screen.getByText("Working")).toHaveAttribute("data-card-mark", "pill");
    expect(container.querySelector('[data-card-mark="icon"] svg[data-icon="badges.working"]')).not.toBeNull();
    expect(screen.getByRole("link", { name: "Adjustable printer font, Build, working" })).toBeInTheDocument();
  });
});

describe("the slim bar on a mini tile, at every width", () => {
  afterEach(() => vi.unstubAllGlobals());
  const tile = (over: Partial<CardSummary>) =>
    render(
      <MemoryRouter>
        <MiniTile card={card(over)} mark={{ color: "green", icon: "anchor" }} />
      </MemoryRouter>,
    );

  it("draws the slim bar on a desktop, with the state's word after the lane's name", () => {
    const { container } = tile({ lane: "check" });
    expect(container.querySelector("ol")).toHaveAttribute("data-slim", "true");
    expect(container.querySelector("ol svg")).toBeNull();
    expect(current(container)).toHaveAttribute("data-state", "needs-you");
    expect(screen.getByText("Check")).toHaveTextContent(/^Check · Needs you$/);
  });

  it("says a paused card's state in the line too", () => {
    tile({ lane: "plan", state: "working", paused: { since: "2026-12-15T14:02:00Z", stopped: null, leftQueue: false } });
    expect(screen.getByText("Plan")).toHaveTextContent(/^Plan · Paused$/);
  });

  it("keeps the lane alone over the slim bar on a phone", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const { container } = tile({ lane: "build", state: "working" });
    expect(container.querySelector("ol")).toHaveAttribute("data-slim", "true");
    expect(screen.getByText("Build")).toHaveTextContent(/^Build$/);
  });

  it("hides the state's word, its dot with it, when Pill is ticked", () => {
    expect(rule(sheet("MiniTile.module.css"), ':global(:root[data-card-marks~="pill"]) .state')).toContain("display: none;");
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

describe("the slim bar, a phone's miniature track", () => {
  it("draws the ten lanes with no icon, and marks itself for its own look", () => {
    const { container } = render(<LaneSteps current="check" compact slim state="needs-you" skipped={["mockup"]} />);
    expect(container.querySelector("ol")).toHaveAttribute("data-slim", "true");
    expect(container.querySelectorAll("li")).toHaveLength(10);
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector('li[data-state="needs-you"]')).toHaveAttribute("data-status", "current");
  });

  it("lights the card's own lane only when it needs you, and only while Lit track is ticked", () => {
    const steps = sheet("LaneSteps.module.css");
    expect(rule(steps, '.strip[data-slim] > .segment[data-status="current"][data-state="needs-you"]')).toContain(
      "background: var(--state-lamp);",
    );
    expect(
      rule(
        steps,
        '.strip[data-slim] > .segment[data-status="current"], :global(:root[data-card-marks]:not([data-card-marks~="track"])) .strip[data-slim] > .segment[data-status="current"]',
      ),
    ).toContain("background: var(--color-text);");
  });

  // docs/specs/2026-12-16-way-out-for-stopped-cards.md, The stopped state
  it("lights a stopped card's own lane too", () => {
    const steps = sheet("LaneSteps.module.css");
    expect(rule(steps, '.strip[data-slim] > .segment[data-status="current"][data-state="stopped"]')).toContain(
      "background: var(--state-lamp);",
    );
  });
});

describe("the Card state rules", () => {
  const global = sheet("global.css");
  const tokens = sheet("tokens.css");

  it("keeps the pill for screen readers but hides it from the eye, unless Pill is ticked", () => {
    const body = rule(global, ':root:not([data-card-marks~="pill"]) [data-card-mark="pill"]');
    expect(body).toContain("position: absolute;");
    expect(body).toContain("clip-path: inset(50%);");
    expect(body).not.toContain("display: none");
  });

  it("shows the icon by the title only when Icon by title is ticked, and on a card with no track also under Lit track; a card's project mark only when Project mark is ticked", () => {
    expect(
      rule(
        global,
        ':root:not([data-card-marks~="icon"]) [data-card-mark="icon"]:not([data-untracked]), :root[data-card-marks]:not([data-card-marks~="icon"]):not([data-card-marks~="track"]) [data-card-mark="icon"][data-untracked]',
      ),
    ).toContain("display: none;");
    expect(rule(global, ':root:not([data-card-marks~="project"]) [data-card-mark="project"]')).toContain("display: none;");
  });

  it("names no old Card state style anywhere: every rule asks for a mark", () => {
    for (const [path, source] of Object.entries(sheets)) {
      expect(strip(source), path).not.toContain("data-card-state");
    }
  });

  it("gives the rail a width only when Rail is ticked", () => {
    expect(tokens).toMatch(/--card-rail-width: 0px;/);
    expect(tokens).toMatch(/--card-rail-width-wide: 0px;/);
    const on = rule(tokens, ':root[data-card-marks~="rail"]');
    expect(on).toContain("--card-rail-width: var(--rail-width);");
    expect(on).toContain("--card-rail-width-wide: var(--rail-width-wide);");
    for (const name of ["CardTile.module.css", "MiniTile.module.css"]) {
      expect(rule(sheet(name), ".tile::before")).toContain("width: var(--card-rail-width);");
    }
    expect(rule(sheet("ForYouEntry.module.css"), ".entry::before")).toContain("width: var(--card-rail-width-wide);");
  });

  it("lights the track's own stub as a lamp while Lit track is ticked, and quiets it to the plain outline when it isn't", () => {
    const steps = sheet("LaneSteps.module.css");
    expect(rule(steps, '.segment[data-status="current"][data-state="needs-you"], .segment[data-status="current"][data-state="stopped"]')).toContain(
      "background: var(--state-lamp);",
    );
    const quiet = rule(steps, ':global(:root[data-card-marks]:not([data-card-marks~="track"])) .segment[data-status="current"]');
    expect(quiet).toContain("background: var(--color-surface);");
    expect(quiet).toContain("border-color: var(--color-stub-current-border);");
    expect(rule(steps, ':global(:root[data-card-marks]:not([data-card-marks~="track"])) .segmentMark')).toContain("display: none;");
  });

  it("stands a tile's button or track at its foot, so those of tiles side by side line up", () => {
    expect(rule(sheet("CardTile.module.css"), ".meta")).toContain("margin-top: auto;");
  });

  it("keeps the ten stubs one width, and the lane's name above a mini tile's track, so tracks line up", () => {
    const steps = sheet("LaneSteps.module.css");
    expect(steps).not.toMatch(/min-width: var\(--mini-track-lit/);
    expect(rule(steps, ".segment")).toContain("flex: 1 1 0;");
    // Too narrow for that, a tile's own stub is as wide as its icon, so the state never shows by colour alone.
    const narrow = strip(steps).slice(strip(steps).indexOf("@container (max-width: 10rem)"));
    expect(rule(narrow, ".segment:has(.segmentMark)")).toContain("flex: none;");
    expect(rule(steps, ".segmentMark")).not.toContain("display: none;");
    expect(rule(steps, '.segment[data-status="skipped"]')).toContain("border-style: dashed;");
    expect(rule(sheet("MiniTile.module.css"), ".meta")).toContain("display: grid;");
  });

  it("outlines a card's pill when Pill is ticked with Outlined", () => {
    const outlined = rule(sheet("Badge.module.css"), ':global(:root[data-card-marks~="pill"][data-card-pill="outline"]) .badge[data-card-mark]');
    expect(outlined).toContain("background: none;");
    expect(outlined).toContain("box-shadow: inset 0 0 0 var(--border-width) currentColor;");
  });

  it("draws a Home entry's tag as plain words, with no icon, unless Pill is ticked", () => {
    const entry = sheet("ForYouEntry.module.css");
    const plain = rule(entry, ':global(:root:not([data-card-marks~="pill"])) .tag');
    expect(plain).toContain("background: none;");
    expect(plain).toContain("padding: 0;");
    expect(plain).toContain("color: var(--color-text-secondary);");
    expect(rule(entry, ':global(:root:not([data-card-marks~="pill"])) .tag > svg')).toContain("display: none;");
  });
});

describe("the Card state rules applied to a page", () => {
  // jsdom matches selectors as a browser does, so each mix is checked against the marks a tile draws, with the rules'
  // own selectors (the tests above hold the sheets to them). A mark is hidden when its hiding rule matches it.
  const global = sheet("global.css");
  const tokens = sheet("tokens.css");
  const steps = sheet("LaneSteps.module.css");
  const PILL_HIDDEN = ':root:not([data-card-marks~="pill"]) [data-card-mark="pill"]';
  const ICON_HIDDEN =
    ':root:not([data-card-marks~="icon"]) [data-card-mark="icon"]:not([data-untracked]), :root[data-card-marks]:not([data-card-marks~="icon"]):not([data-card-marks~="track"]) [data-card-mark="icon"][data-untracked]';
  const PROJECT_HIDDEN = ':root:not([data-card-marks~="project"]) [data-card-mark="project"]';
  const RAIL_ON = ':root[data-card-marks~="rail"]';
  const TRACK_QUIET = ':root[data-card-marks]:not([data-card-marks~="track"])';

  function mark(attributes: Record<string, string>): HTMLElement {
    const el = document.createElement("span");
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    return document.body.appendChild(el);
  }

  function page(marks: string | null) {
    const root = document.documentElement;
    if (marks === null) delete root.dataset.cardMarks;
    else root.dataset.cardMarks = marks;
    return {
      pill: !mark({ "data-card-mark": "pill" }).matches(PILL_HIDDEN),
      icon: !mark({ "data-card-mark": "icon" }).matches(ICON_HIDDEN),
      untrackedIcon: !mark({ "data-card-mark": "icon", "data-untracked": "true" }).matches(ICON_HIDDEN),
      project: !mark({ "data-card-mark": "project" }).matches(PROJECT_HIDDEN),
      rail: root.matches(RAIL_ON),
      litTrack: !root.matches(TRACK_QUIET),
    };
  }

  afterEach(() => {
    delete document.documentElement.dataset.cardMarks;
    document.body.replaceChildren();
  });

  it("uses the selectors the sheets hold", () => {
    expect(rule(global, PILL_HIDDEN)).not.toBe("");
    expect(rule(global, ICON_HIDDEN)).not.toBe("");
    expect(rule(global, PROJECT_HIDDEN)).not.toBe("");
    expect(rule(tokens, RAIL_ON)).not.toBe("");
    expect(rule(steps, `:global(${TRACK_QUIET}) .segmentMark`)).not.toBe("");
  });

  it("shows every ticked mark, and only those", () => {
    expect(page("track rail")).toEqual({ pill: false, icon: false, untrackedIcon: true, project: false, rail: true, litTrack: true });
    expect(page("icon pill project")).toEqual({ pill: true, icon: true, untrackedIcon: true, project: true, rail: false, litTrack: false });
    expect(page("rail")).toEqual({ pill: false, icon: false, untrackedIcon: false, project: false, rail: true, litTrack: false });
    expect(page("rail pill project")).toEqual({ pill: true, icon: false, untrackedIcon: false, project: true, rail: true, litTrack: false });
  });

  it("matches whole tokens only, so no mark's name lights another", () => {
    expect(page("tracks pills")).toEqual({ pill: false, icon: false, untrackedIcon: false, project: false, rail: false, litTrack: false });
  });

  it("reads a missing attribute as the default, Lit track, so a page never paints wrong before the script runs", () => {
    expect(page(null)).toEqual(page("track"));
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

  it("lays a Home entry out in the same columns in both densities, and stacks it on a phone", () => {
    const entry = sheet("ForYouEntry.module.css");
    // The list's columns, so every row's age and main action line up.
    expect(rule(sheet("ForYou.module.css"), ".list")).toContain(
      "grid-template-columns: auto minmax(0, 1fr) auto fit-content(var(--entry-action-max-width));",
    );
    expect(rule(entry, ".entry")).toContain("grid-template-columns: subgrid;");
    expect(rule(entry, ".head")).toContain('grid-template-areas: "title age main" "where age main";');
    expect(rule(entry, ':global(:root[data-density="compact"]) .head')).toBe("");
    expect(rule(entry, ".main")).toContain("grid-area: main;");
    // One track width, whatever the tag beside it.
    expect(rule(entry, ".where > ol")).toContain("width: var(--entry-track-width);");
    const phone = strip(entry).slice(strip(entry).indexOf("@media (max-width: 40rem)"));
    expect(rule(phone, ".head")).toContain(
      'grid-template-areas: "project tag age ." "title title title title" "foot foot foot foot" "track track track track";',
    );
  });
});
