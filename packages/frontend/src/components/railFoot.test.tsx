// The rail's foot and its edge (docs/changelog/2027-01-01-rail-you-resize.md): usage as two windows side by side, the
// pages about the hive by name, and a width you change by dragging the edge or with the keys.
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_VERSION, type AdbStatus, type HiveEvent, type UsageInfo, type UsageWindow } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: (_handler: (event: HiveEvent) => void) => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));
let usage: UsageInfo;
vi.mock("./usage", () => ({ useUsage: () => usage }));

import meterCss from "./UsageMeter.module.css?raw";
import { api } from "../api/client";
import { AdbProvider } from "./adb";
import {
  DESK_LAYOUT_KEY, RAIL_QUERY, RAIL_WIDTH, RAIL_WIDTH_KEY, fitRailWidth, readRailWidth, resetDeskLayoutForTests, storeRailWidth, useRailWidth,
} from "./deskLayout";
import { ForYouProvider } from "./forYou";
import { Header } from "./Header";
import { ProjectFilterProvider } from "./projectFilterContext";
import { RailLinks } from "./RailLinks";
import { UsageAccountLine, UsageMeter } from "./UsageMeter";

const HOUR = 3_600_000;
const session: UsageWindow = { kind: "session", label: "Current session", percent: 43, resetsAt: new Date(Date.now() + 2 * HOUR + 60_000).toISOString(), severity: "normal" };
const week: UsageWindow = { kind: "weekly_all", label: "Current week (all models)", percent: 61, resetsAt: new Date(Date.now() + 50 * HOUR).toISOString(), severity: "warning" };
const fable: UsageWindow = { ...week, kind: "weekly_scoped", label: "Current week (Fable)", model: "Fable", percent: 2, severity: "normal" };
const read: UsageInfo = { status: "ok", windows: [session, week], tips: null, readAt: null, error: null, nextReadAt: null, limit: null };

/** A window of one width in pixels, wide enough for the rail or not. */
function windowOf(px: number, rail = true) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: px });
  vi.stubGlobal(
    "matchMedia",
    vi.fn((media: string) => ({ media, matches: rail && media === RAIL_QUERY, addEventListener: () => {}, removeEventListener: () => {} })),
  );
}

beforeEach(() => {
  usage = read;
  localStorage.clear();
  resetDeskLayoutForTests();
  document.documentElement.style.removeProperty("--desk-rail-width");
  windowOf(1440);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetDeskLayoutForTests();
  document.documentElement.style.removeProperty("--desk-rail-width");
});

describe("usage in the rail's foot", () => {
  const show = () =>
    render(
      <MemoryRouter>
        <UsageMeter layout="rail" />
      </MemoryRouter>,
    );

  it("draws session and week, each its name, its figure, a bar and when it resets in words, with no gauge", () => {
    show();
    const meter = screen.getByRole("link", { name: "Usage: session 43% used, week 61% used" });
    expect(meter).toHaveAttribute("href", "/usage");
    expect(meter).toHaveAttribute("data-layout", "rail");
    const windows = Array.from(meter.querySelectorAll("[data-name]"));
    expect(windows.map((one) => one.getAttribute("data-name"))).toEqual(["Session", "Week"]);
    expect(windows[0]!.textContent).toMatch(/^Session43%resets in 2h/);
    expect(windows[1]!.textContent).toMatch(/^Week61%resets in 2d/);
    // One bar each, and no gauge before them: the two names say what the bars are.
    expect(meter.querySelectorAll("svg")).toHaveLength(2);
    expect(windows[1]).toHaveAttribute("data-severity", "warning");
  });

  it("says a window that is resetting in words too, and gives Fable's week a line with no bar", () => {
    usage = { ...read, windows: [{ ...session, resetsAt: new Date(Date.now() - 1000).toISOString() }, week, fable] };
    show();
    const meter = screen.getByRole("link");
    expect(within(meter).getByText("resets now")).toBeInTheDocument();
    const third = meter.querySelector('[data-name="Fable"]')!;
    expect(third.textContent).toBe("Fable2%");
    expect(third.querySelector("svg")).toBeNull();
  });

  it("gives the one window of a read without the other the whole foot, and two their halves", () => {
    const across = () => Array.from(screen.getByRole("link").querySelectorAll("[data-across]")).map((one) => one.getAttribute("data-name"));
    const at = meterCss.indexOf('.meter[data-layout="rail"] .window[data-across] {');
    expect(meterCss.slice(at, meterCss.indexOf("}", at))).toContain("grid-column: 1 / -1");
    // Claude Code's read can come without a session window.
    usage = { ...read, windows: [week, fable] };
    const { unmount } = show();
    expect(across()).toEqual(["Week", "Fable"]);
    unmount();
    usage = { ...read, windows: [session, week, fable] };
    show();
    expect(across()).toEqual(["Fable"]);
  });

  it("takes the rows' form for a note, which has no form of its own in the rail", () => {
    usage = { ...read, status: "reading", windows: [] };
    show();
    expect(screen.getByText("Reading usage…").closest("[data-layout]")).toHaveAttribute("data-layout", "rows");
  });

  it("lays a window out as name and figure, then the bar, then the reset, two windows side by side", () => {
    const at = meterCss.indexOf('.meter[data-layout="rail"] {');
    expect(meterCss.slice(at, meterCss.indexOf("}", at))).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
    const one = meterCss.indexOf('.meter[data-layout="rail"] .window {');
    const rule = meterCss.slice(one, meterCss.indexOf("}", one));
    expect(rule).toContain('"label percent"');
    expect(rule).toContain('"bar bar"');
    expect(rule).toContain('"reset reset"');
  });
});

describe("the account over the rail's usage", () => {
  const name = `${"Ana ".repeat(12)}Example`;
  it("names the account and its plan, and the whole of it in the tooltip", () => {
    usage = { ...read, account: { id: "a1", name, plan: "Max plan" } };
    const { container } = render(<UsageAccountLine />);
    const line = container.querySelector("p")!;
    expect(line.textContent).toBe(`${name}Max plan`);
    expect(line).toHaveAttribute("title", `Signed in to ${name} (Max plan)`);
  });

  it("leaves the plan out when there is none, and draws nothing without an account", () => {
    usage = { ...read, account: { id: "a1", name: "Ana", plan: null } };
    const { container, unmount } = render(<UsageAccountLine />);
    expect(container.textContent).toBe("Ana");
    unmount();
    usage = { ...read, account: null };
    expect(render(<UsageAccountLine />).container.textContent).toBe("");
  });
});

describe("the pages at the rail's foot", () => {
  const phone: AdbStatus = { found: true, settled: true, error: null, devices: [{ serial: "R58M1", state: "device", transport: "wireless", model: "Pixel 7" }] };

  function renderLinks(path = "/board") {
    vi.spyOn(api, "bin").mockResolvedValue([]);
    return render(
      <MemoryRouter initialEntries={[path]}>
        <AdbProvider>
          <RailLinks />
        </AdbProvider>
      </MemoryRouter>,
    );
  }

  it("names Settings and Computer as links, and the version as a figure", async () => {
    vi.spyOn(api, "adb").mockReturnValue(new Promise(() => {}));
    renderLinks();
    const hive = screen.getByRole("navigation", { name: "The hive" });
    expect(within(hive).getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(within(hive).getByRole("link", { name: "Computer" })).toHaveAttribute("href", "/computer");
    expect(within(hive).queryByRole("link", { name: /Bin/ })).toBeNull();
    expect(within(hive).getByText(APP_VERSION)).toBeInTheDocument();
  });

  it("marks Settings as the current page on the pages behind it", () => {
    vi.spyOn(api, "adb").mockReturnValue(new Promise(() => {}));
    renderLinks("/roles");
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Computer" })).not.toHaveAttribute("aria-current");
  });

  it("shows the bin only while it holds a card, with how many", async () => {
    vi.spyOn(api, "adb").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "bin").mockResolvedValue([{}, {}] as never);
    render(
      <MemoryRouter>
        <AdbProvider>
          <RailLinks />
        </AdbProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("link", { name: /^Bin\b.*2.*cards to restore$/ })).toHaveAttribute("href", "/bin");
  });

  it("draws the phone on adb at the end of Computer's row, named in words", async () => {
    vi.spyOn(api, "adb").mockResolvedValue(phone);
    renderLinks();
    const icons = await screen.findByRole("img", { name: "Phone · Wireless" });
    expect(icons.closest("a")).toHaveAttribute("href", "/computer");
  });

  it("says every device by name to who points at the icons", async () => {
    const usb = { serial: "R58M2", state: "unauthorized", transport: "usb" as const, model: null };
    vi.spyOn(api, "adb").mockResolvedValue({ ...phone, devices: [...phone.devices, usb] });
    renderLinks();
    expect(await screen.findByRole("img", { name: "2 phones" })).toHaveAttribute("title", "Pixel 7 · Wireless\nR58M2 · USB · unauthorized");
  });
});

describe("the rail's width", () => {
  it("fits a width into 14 to 26rem, and leaves the page 60rem beside it", () => {
    expect(fitRailWidth(5, 1920)).toBe(RAIL_WIDTH.min);
    expect(fitRailWidth(40, 1920)).toBe(RAIL_WIDTH.max);
    expect(fitRailWidth(20, 1920)).toBe(20);
    // 1300px is 81.25rem: 21.25 are left for the rail
    expect(fitRailWidth(26, 1300)).toBe(21.25);
    // A window too narrow for any of it still gives the rail its least
    expect(fitRailWidth(20, 1000)).toBe(RAIL_WIDTH.min);
  });

  it("keeps a width in this browser, reads only one inside the limits, and forgets it with null", () => {
    expect(readRailWidth()).toBeNull();
    storeRailWidth(22.5);
    expect(localStorage.getItem(RAIL_WIDTH_KEY)).toBe("22.5");
    expect(readRailWidth()).toBe(22.5);
    localStorage.setItem(RAIL_WIDTH_KEY, "90");
    expect(readRailWidth()).toBeNull();
    localStorage.setItem(RAIL_WIDTH_KEY, "wide");
    expect(readRailWidth()).toBeNull();
    storeRailWidth(20);
    storeRailWidth(null);
    expect(localStorage.getItem(RAIL_WIDTH_KEY)).toBeNull();
  });

  it("starts at 17rem with nothing written on <html>, follows the pointer, and keeps where it is dropped", () => {
    const { result } = renderHook(() => useRailWidth());
    expect(result.current.width).toBe(RAIL_WIDTH.start);
    expect(document.documentElement.style.getPropertyValue("--desk-rail-width")).toBe("");
    act(() => result.current.drag(320));
    // The pointer moves the rail without a render, and nothing is kept until it is let go.
    expect(document.documentElement.style.getPropertyValue("--desk-rail-width")).toBe("20rem");
    expect(localStorage.getItem(RAIL_WIDTH_KEY)).toBeNull();
    act(() => result.current.drop());
    expect(result.current.width).toBe(20);
    expect(localStorage.getItem(RAIL_WIDTH_KEY)).toBe("20");
    act(() => result.current.reset());
    expect(result.current.width).toBe(RAIL_WIDTH.start);
    expect(localStorage.getItem(RAIL_WIDTH_KEY)).toBeNull();
    expect(document.documentElement.style.getPropertyValue("--desk-rail-width")).toBe("");
  });

  it("takes width back in a narrower window, and keeps what you picked for a wider one", () => {
    localStorage.setItem(RAIL_WIDTH_KEY, "26");
    const { result } = renderHook(() => useRailWidth());
    expect(result.current.width).toBe(26);
    act(() => {
      windowOf(1300);
      window.dispatchEvent(new Event("resize"));
    });
    expect(result.current.width).toBe(21.25);
    expect(document.documentElement.style.getPropertyValue("--desk-rail-width")).toBe("21.25rem");
    expect(localStorage.getItem(RAIL_WIDTH_KEY)).toBe("26");
  });
});

describe("the rail's edge", () => {
  function renderRail() {
    localStorage.setItem(DESK_LAYOUT_KEY, "rail");
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "board").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "listProjects").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "adb").mockReturnValue(new Promise(() => {}));
    return render(
      <MemoryRouter initialEntries={["/settings"]}>
        <ProjectFilterProvider>
          <ForYouProvider>
            <Header />
          </ForYouProvider>
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
  }

  it("is a separator you can reach with Tab, that says the width and its limits", async () => {
    renderRail();
    const edge = await screen.findByRole("separator", { name: "Rail width" });
    expect(edge).toHaveAttribute("aria-orientation", "vertical");
    expect(edge).toHaveAttribute("tabindex", "0");
    expect(edge).toHaveAttribute("aria-valuemin", "14");
    expect(edge).toHaveAttribute("aria-valuemax", "26");
    expect(edge).toHaveAttribute("aria-valuenow", "17");
  });

  it("moves a rem with the arrow keys, goes to its ends with Home and End, and takes the usual width back with Enter", async () => {
    renderRail();
    const edge = await screen.findByRole("separator", { name: "Rail width" });
    fireEvent.keyDown(edge, { key: "ArrowRight" });
    fireEvent.keyDown(edge, { key: "ArrowRight" });
    expect(edge).toHaveAttribute("aria-valuenow", "19");
    expect(localStorage.getItem(RAIL_WIDTH_KEY)).toBe("19");
    expect(document.documentElement.style.getPropertyValue("--desk-rail-width")).toBe("19rem");
    fireEvent.keyDown(edge, { key: "ArrowLeft" });
    expect(edge).toHaveAttribute("aria-valuenow", "18");
    fireEvent.keyDown(edge, { key: "Home" });
    expect(edge).toHaveAttribute("aria-valuenow", "14");
    fireEvent.keyDown(edge, { key: "End" });
    expect(edge).toHaveAttribute("aria-valuenow", "26");
    fireEvent.keyDown(edge, { key: "Enter" });
    expect(edge).toHaveAttribute("aria-valuenow", "17");
    expect(localStorage.getItem(RAIL_WIDTH_KEY)).toBeNull();
  });

  it("takes the usual width back on a double click", async () => {
    localStorage.setItem(RAIL_WIDTH_KEY, "22");
    renderRail();
    const edge = await screen.findByRole("separator", { name: "Rail width" });
    expect(edge).toHaveAttribute("aria-valuenow", "22");
    fireEvent.doubleClick(edge);
    expect(edge).toHaveAttribute("aria-valuenow", "17");
  });

  /** The edge with a pointer it can hold, which jsdom doesn't give, and a rail whose own edge stands at `right` px. */
  async function heldEdge(right: number) {
    const edge = await screen.findByRole("separator", { name: "Rail width" });
    let held = false;
    edge.setPointerCapture = () => void (held = true);
    edge.releasePointerCapture = () => void (held = false);
    edge.hasPointerCapture = () => held;
    edge.parentElement!.getBoundingClientRect = () => ({ left: 0, right, width: right }) as DOMRect;
    return edge;
  }

  it("follows the pointer from the rail's own edge, at the distance it was grabbed", async () => {
    renderRail();
    const edge = await heldEdge(272);
    // Grabbed 4px past the rail's edge and moved 48px: the rail is 48px wider, 20rem.
    fireEvent.pointerDown(edge, { pointerId: 1, button: 0, clientX: 276 });
    fireEvent.pointerMove(edge, { pointerId: 1, clientX: 324 });
    expect(document.documentElement.style.getPropertyValue("--desk-rail-width")).toBe("20rem");
    fireEvent.pointerUp(edge, { pointerId: 1, clientX: 324 });
    expect(edge).toHaveAttribute("aria-valuenow", "20");
    expect(localStorage.getItem(RAIL_WIDTH_KEY)).toBe("20");
  });

  it("keeps the width you picked when the edge is pressed and never moved", async () => {
    localStorage.setItem(RAIL_WIDTH_KEY, "26");
    windowOf(1300);
    renderRail();
    const edge = await heldEdge(340);
    expect(edge).toHaveAttribute("aria-valuenow", "21.25");
    fireEvent.pointerDown(edge, { pointerId: 1, button: 0, clientX: 342 });
    fireEvent.pointerUp(edge, { pointerId: 1, clientX: 342 });
    // This window fits 21.25rem of it: a press alone doesn't write that over the 26 a wider window gives back.
    expect(localStorage.getItem(RAIL_WIDTH_KEY)).toBe("26");
  });

  it("draws usage in its rail form in the foot", async () => {
    renderRail();
    expect(await screen.findByRole("link", { name: "Usage: session 43% used, week 61% used" })).toHaveAttribute("data-layout", "rail");
  });
});
