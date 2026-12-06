import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardSummary } from "@hive/shared";
import { cameFromForYou } from "./fromForYou";
import { MiniTile } from "./MiniTile";

const card = (overrides: Partial<CardSummary> = {}): CardSummary => ({
  id: "c1",
  projectId: "p1",
  title: "Make the printer font adjustable",
  lane: "build",
  state: "needs-you",
  moveError: null,
  queuePlace: null, waiting: null, turnStatus: null, waitsFor: null,
  ...overrides,
});

function show(c: CardSummary = card()) {
  return render(
    <MemoryRouter>
      <MiniTile card={c} mark={{ color: "green", icon: "anchor" }} />
    </MemoryRouter>,
  );
}

describe("MiniTile", () => {
  it("shows the title in full in its title attribute, the lane's name, the strip and the badge", () => {
    const { container } = show();
    const title = screen.getByText("Make the printer font adjustable");
    expect(title.getAttribute("title")).toBe("Make the printer font adjustable");
    expect(screen.getByText("Build")).toBeTruthy();
    const strip = container.querySelector("ol");
    expect(strip?.getAttribute("aria-hidden")).toBe("true");
    expect(strip?.querySelector('[data-status="current"]')).toBeTruthy();
    expect(screen.getByText("Needs you").getAttribute("data-tone")).toBe("needs-you");
    expect(screen.queryByText(/Queued/)).toBeNull();
  });

  it("shows the Working pill, and the queue place only when the card is queued", () => {
    show(card({ lane: "ship", state: "working", queuePlace: 2 }));
    expect(screen.getByText("Working").getAttribute("data-tone")).toBe("working");
    expect(screen.getByText("Queued · 2nd")).toBeTruthy();
  });

  it("is one link to the card, with its state's rail and no project color, read as one sentence", () => {
    const { container } = show(card({ title: "Title" }));
    const link = screen.getByRole("link", { name: "Title, Build, needs you" });
    expect(link.getAttribute("href")).toBe("/cards/c1");
    expect(link.getAttribute("data-state")).toBe("needs-you");
    expect(container.querySelector("[data-project-color]")).toBeNull();
    expect(container.firstElementChild).toBe(link);
  });

  it("carries a working card's state for its rail", () => {
    show(card({ title: "Title", state: "working" }));
    expect(screen.getByRole("link", { name: "Title, Build, working" }).getAttribute("data-state")).toBe("working");
  });

  it("adds the queue place to its name", () => {
    show(card({ title: "Title", lane: "ship", state: "working", queuePlace: 2 }));
    expect(screen.getByRole("link", { name: "Title, Ship, working, queued 2nd" })).toBeTruthy();
  });

  it("has no buttons, and nothing else to tab to", () => {
    const { container } = show(card({ lane: "ship", state: "working", queuePlace: 1 }));
    expect(screen.queryAllByRole("button")).toEqual([]);
    const focusable = container.querySelectorAll("a, button, input, select, textarea, [tabindex]");
    expect(focusable).toHaveLength(1);
    expect(focusable[0]!.tagName).toBe("A");
  });

  describe("opening", () => {
    function CardProbe() {
      const location = useLocation();
      return (
        <p>
          at {location.pathname} from for you: {String(cameFromForYou(location.state))}
        </p>
      );
    }
    function Where() {
      return <p>now at {useLocation().pathname}</p>;
    }
    function page() {
      return render(
        <MemoryRouter initialEntries={["/for-you"]}>
          <Where />
          <Routes>
            <Route path="/for-you" element={<MiniTile card={card()} mark={{ color: "green", icon: "anchor" }} />} />
            <Route path="/cards/:id" element={<CardProbe />} />
          </Routes>
        </MemoryRouter>,
      );
    }

    it("opens the card from away from its title, remembering For you", async () => {
      page();
      fireEvent.click(screen.getByText("Build"));
      expect(await screen.findByText("at /cards/c1 from for you: true")).toBeTruthy();
    });

    it("leaves a Cmd-click and a middle click to the browser", () => {
      page();
      const link = screen.getByRole("link");
      const prevented: boolean[] = [];
      // Bubbles up after React Router has seen the click; then stop jsdom's own navigation.
      const listener = (event: Event) => {
        prevented.push(event.defaultPrevented);
        event.preventDefault();
      };
      window.addEventListener("click", listener);
      try {
        fireEvent.click(link, { metaKey: true });
        fireEvent.click(link, { button: 1 });
      } finally {
        window.removeEventListener("click", listener);
      }
      expect(prevented).toEqual([false, false]);
      expect(screen.getByText("now at /for-you")).toBeTruthy();
    });
  });

  it("shows the reset time in mono figures beside the hourglass", () => {
    const waiting = { kind: "limit", name: "5-hour limit", resetsAt: new Date(Date.now() + 60_000).toISOString() } as const;
    show(card({ state: "working", waiting }));
    const link = screen.getByRole("link");
    expect(link.querySelector('svg[data-icon="badges.limit-wait"]')).not.toBeNull();
    expect(link.querySelector('[class*="time"]')).toHaveTextContent(/^\d\d:\d\d$/);
  });

  it("says it waits for the limit, in its name too, and nothing for an api wait", () => {
    const waiting = { kind: "limit", name: "5-hour limit", resetsAt: null } as const;
    const { unmount } = show(card({ state: "working", waiting }));
    expect(screen.getByText("Waiting for the limit")).toBeInTheDocument();
    expect(screen.getByRole("link").querySelector('svg[data-icon="badges.limit-wait"]')).not.toBeNull();
    expect(screen.getByRole("link").getAttribute("aria-label")).toContain("Waiting for the limit");
    unmount();
    show(card({ state: "working", waiting: { kind: "api", attempt: 1, of: 3, at: "2026-11-30T10:00:00Z" } }));
    expect(screen.queryByText(/Waiting for the limit/)).toBeNull();
    expect(screen.getByRole("link").querySelector('svg[data-icon="badges.limit-wait"]')).toBeNull();
  });
});

describe("MiniTile on a phone", () => {
  afterEach(() => vi.unstubAllGlobals());
  const phone = () =>
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const showNamed = (showProject?: boolean) =>
    render(
      <MemoryRouter>
        <MiniTile card={card()} mark={{ color: "green", icon: "anchor" }} projectName="flux" showProject={showProject} />
      </MemoryRouter>,
    );

  it("shows the project's name on the first line, and not on a desktop", () => {
    showNamed().unmount();
    expect(screen.queryByText("flux")).toBeNull();
    phone();
    showNamed();
    expect(screen.getByText("flux")).toBeInTheDocument();
  });

  it("puts the project's small mark before its name, tagged for the Project mark tick", () => {
    phone();
    showNamed();
    const tag = screen.getByRole("link").querySelector('[data-card-mark="project"]')!;
    const mark = tag.firstElementChild!;
    expect(mark).toHaveAttribute("data-project-color", "green");
    expect(mark).toHaveAttribute("data-size", "sm");
    expect(mark.querySelector("svg")).toHaveAttribute("data-icon", "projects.anchor");
    expect(tag.nextSibling?.textContent).toBe("flux");
  });

  it("leaves it out when asked, as By project does", () => {
    phone();
    showNamed(false);
    expect(screen.queryByText("flux")).toBeNull();
  });
});
