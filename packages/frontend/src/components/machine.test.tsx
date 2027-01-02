// ☰'s foot and the Computer page (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md).
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MACHINE_KEPT_MS, type BoardResponse, type MachineStatus } from "@hive/shared";
import { api } from "../api/client";
import { AdbProvider } from "./adb";
import * as adbModule from "./adb";
import { Computer } from "../pages/Computer";
import { binEntry } from "./binFixtures";
import { HeaderMenu } from "./HeaderMenu";
import { hourPoints, memoryWords, runsOf } from "./machine";
import { RestartProvider } from "./restart";
import { restartInfo } from "./restartFixtures";
import { MorePages } from "./settings/MorePages";
import { UsageProvider } from "./usage";

vi.mock("../api/events", async (real) => ({ ...(await real<object>()), useHiveEvents: () => {}, useStreamOpen: () => {} }));

const GB = 2 ** 30;
const status = (over: Partial<MachineStatus> = {}): MachineStatus => ({
  now: { at: Date.now(), cpu: 23, memory: 78 }, memoryBytes: 32 * GB, phone: "Phone · USB", phoneLinks: ["usb"], ...over,
});
const phoneWidth = () =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 40rem)", addEventListener() {}, removeEventListener() {},
  }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the hour's points", () => {
  const T = 1_800_000_000_000;
  it("averages each 30 s, leaves out what couldn't be read and what is older than an hour", () => {
    const samples = [
      { at: T - MACHINE_KEPT_MS, cpu: 99, memory: 1 }, { at: T, cpu: 10, memory: null }, { at: T + 5000, cpu: 20, memory: null },
      { at: T + 30_000, cpu: 40, memory: null },
    ];
    expect(hourPoints(samples, "cpu", T + 30_000)).toEqual([{ at: T + 15_000, percent: 15 }, { at: T + 45_000, percent: 40 }]);
    expect(hourPoints(samples, "memory", T + 30_000)).toEqual([]);
  });

  it("breaks the line where the log has a gap", () => {
    const at = (s: number) => ({ at: T + s * 1000, percent: 1 });
    expect(runsOf([at(0), at(30), at(600), at(630)]).map((r) => r.length)).toEqual([2, 2]);
  });

  it("says a share of the memory in GB", () => {
    expect(memoryWords(78, 32 * GB)).toBe("25.0 of 32 GB");
  });
});

describe("☰", () => {
  const open = async (path = "/") => {
    render(<MemoryRouter initialEntries={[path]}><HeaderMenu /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
  };

  it("ends in the computer's CPU, RAM and phone, as one link to the last hour", async () => {
    vi.spyOn(api, "machine").mockResolvedValue(status());
    await open();
    const link = await screen.findByRole("link", { name: /Computer/ });
    expect(link).toHaveAttribute("href", "/computer");
    expect(link).toHaveTextContent("ComputerCPU23%RAM78%");
    const phone = screen.getByRole("img", { name: "Phone · USB" });
    expect([...phone.querySelectorAll("svg")].map((svg) => svg.getAttribute("data-icon"))).toEqual(["navigation.adb", "navigation.adb-usb"]);
    expect(screen.getAllByRole("link").at(-1)).toBe(link);
    await userEvent.click(link);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows no phone while none is connected, and says a dash for a figure it can't read", async () => {
    vi.spyOn(api, "machine").mockResolvedValue(status({ phone: "No phone", phoneLinks: [], now: null }));
    await open();
    expect(await screen.findByRole("link", { name: /Computer/ })).toHaveTextContent("ComputerCPU–RAM–");
    expect(document.querySelector("[data-icon^='navigation.adb']")).toBeNull();
  });

  it("has Board, Next and Projects as tiles on a phone, and marks the page you're on", async () => {
    phoneWidth();
    vi.spyOn(api, "board").mockResolvedValue({ projects: [], cards: [], chats: [] } as unknown as BoardResponse);
    await open("/board");
    expect(screen.getByRole("link", { name: "Board" })).toHaveAttribute("data-current", "true");
    expect(screen.getByRole("link", { name: "Next" })).not.toHaveAttribute("data-current");
    expect(screen.getByRole("link", { name: "Projects" })).toHaveAttribute("href", "/projects");
  });

  it.each([
    ["Restart", "On the latest main", restartInfo({ origin: { ...restartInfo().origin, count: 0, newCommits: [] } })],
    ["Update", "3 new commits on main", restartInfo()],
    ["Show", "Restarting", restartInfo({ phase: "waiting" })],
  ])("has %s at its top, beside the line %s", async (button, line, info) => {
    vi.spyOn(api, "restart").mockResolvedValue(info);
    render(<MemoryRouter><RestartProvider><HeaderMenu /></RestartProvider></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    const restart = await screen.findByRole("button", { name: "Restart and update" });
    expect(restart).toHaveTextContent(button);
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(restart.compareDocumentPosition(screen.getAllByRole("link")[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says when the last usage read failed, beside the figures it kept", async () => {
    phoneWidth();
    vi.spyOn(api, "usage").mockResolvedValue({
      status: "failed", windows: [{ kind: "session", label: "Current session", percent: 42, resetsAt: null, severity: "normal" }],
      tips: null, readAt: null, error: "gone", nextReadAt: null, limit: null,
    });
    render(<MemoryRouter><UsageProvider><HeaderMenu /></UsageProvider></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    await waitFor(() => expect(screen.getByRole("link", { name: /Usage/ })).toHaveTextContent("Session 42%The last read failed."));
  });

  it("lists the bin only while it holds a card", async () => {
    vi.spyOn(api, "bin").mockResolvedValue([binEntry()]);
    await open();
    expect(await screen.findByRole("link", { name: /Bin/ })).toHaveTextContent("Bin1 card to restore");
  });

  it("marks Settings as current on the pages behind it", async () => {
    await open("/roles/developer");
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("data-current", "true");
    expect(screen.queryByRole("link", { name: /Bin/ })).toBeNull();
  });
});

describe("Settings' first panel", () => {
  it("links to Role prompts, Stats and Bin", async () => {
    vi.spyOn(api, "bin").mockResolvedValue([binEntry(), binEntry({ card: { id: "c2" } })]);
    render(<MemoryRouter><MorePages /></MemoryRouter>);
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/roles", "/stats", "/bin"]);
    expect(await screen.findByText("2 deleted cards you can restore")).toBeInTheDocument();
  });
});

describe("the Computer page", () => {
  const show = () => render(<MemoryRouter><Computer /></MemoryRouter>);
  const now = Date.now();

  it("shows both figures now, their hour, and the figure where you point", async () => {
    vi.spyOn(api, "machine").mockResolvedValue(status());
    vi.spyOn(api, "machineHistory").mockResolvedValue({
      since: now - 2 * MACHINE_KEPT_MS,
      samples: [{ at: now - 1_800_000, cpu: 60, memory: 50 }, { at: now, cpu: 20, memory: 78 }],
    });
    show();
    const cpu = (await screen.findByRole("heading", { name: "CPU" })).closest("section")!;
    const ram = screen.getByRole("heading", { name: "RAM" }).closest("section")!;
    expect(cpu).toHaveTextContent("20%now");
    expect(cpu).toHaveTextContent("Average 40% · highest 60%");
    await waitFor(() => expect(ram).toHaveTextContent("78%now · 25.0 of 32 GB"));
    expect(screen.getByRole("heading", { name: "Devices on ADB" })).toBeInTheDocument();
    expect(screen.queryByText(/The log starts/)).toBeNull();
    const chart = within(cpu).getByRole("img", { name: "CPU over the last hour" }).parentElement!;
    fireEvent.pointerMove(chart, { clientX: 330 });
    expect(cpu).toHaveTextContent(/60%at \d\d:\d\d/);
    expect(within(cpu).getByTestId("picked-point")).toBeInTheDocument();
    fireEvent.pointerLeave(chart);
    expect(cpu).toHaveTextContent("20%now");
  });

  // docs/changelog/2027-01-02-quiet-projects-and-pages-beside-the-rail.md
  it("names each device on adb on its own line, and keeps the one line of words where adb names none", async () => {
    vi.spyOn(api, "machine").mockResolvedValue(status({ phone: "3 phones" }));
    vi.spyOn(api, "machineHistory").mockResolvedValue({ since: now, samples: [] });
    vi.spyOn(api, "adb").mockResolvedValue({
      found: true, settled: true, error: null,
      devices: [
        { serial: "A", state: "device", transport: "wireless", model: "Pixel 9 Pro" },
        { serial: "B", state: "unauthorized", transport: "usb", model: null },
        { serial: "emulator-5554", state: "device", transport: "emulator", model: "sdk gphone64" },
      ],
    });
    const { unmount } = render(<MemoryRouter><AdbProvider><Computer /></AdbProvider></MemoryRouter>);
    const rows = await screen.findAllByRole("listitem");
    const panel = rows[0]!.closest("section")!;
    expect(within(panel).getByRole("heading", { name: "Devices on ADB" })).toBeInTheDocument();
    expect(rows.map((row) => row.textContent)).toEqual(["Pixel 9 Pro · Wireless", "B · USB · unauthorized", "sdk gphone64 · Emulator"]);
    const icons = rows.map((row) => [...row.querySelectorAll("svg")].map((svg) => svg.getAttribute("data-icon")));
    expect(icons).toEqual([["navigation.adb", "navigation.adb-wireless"], ["navigation.adb"], ["navigation.adb"]]);
    expect(panel).not.toHaveTextContent("3 phones");
    unmount();
    // A paired phone gets no names.
    show();
    expect(await screen.findByText("3 phones")).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("leaves no row behind when two devices that share a serial go", async () => {
    vi.spyOn(api, "machine").mockResolvedValue(status({ phone: "3 phones" }));
    vi.spyOn(api, "machineHistory").mockResolvedValue({ since: now, samples: [] });
    const board = { serial: "0123456789ABCDEF", state: "device", transport: "usb" as const, model: "Board" };
    const pixel = { serial: "A", state: "device", transport: "usb" as const, model: "Pixel 7" };
    const adb = vi.spyOn(adbModule, "useAdb");
    adb.mockReturnValue({ found: true, settled: true, error: null, devices: [board, board, pixel] });
    const page = () => <MemoryRouter><Computer /></MemoryRouter>;
    const { rerender } = render(page());
    expect(await screen.findAllByRole("listitem")).toHaveLength(3);
    adb.mockReturnValue({ found: true, settled: true, error: null, devices: [pixel] });
    rerender(page());
    expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual(["Pixel 7 · USB"]);
  });

  it("counts a short peak as the highest, though the line averages it away", async () => {
    const at = Math.floor(now / 30_000) * 30_000;
    vi.spyOn(api, "machine").mockResolvedValue(status());
    vi.spyOn(api, "machineHistory").mockResolvedValue({
      since: now, samples: [{ at, cpu: 10, memory: 50 }, { at: at + 5000, cpu: 10, memory: 50 }, { at: at + 10_000, cpu: 100, memory: 50 }],
    });
    show();
    const cpu = (await screen.findByRole("heading", { name: "CPU" })).closest("section")!;
    expect(cpu).toHaveTextContent("100%now");
    expect(cpu).toHaveTextContent("Average 40% · highest 100%");
  });

  it("follows the point under the pointer as new samples change it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const at = Math.floor(now / 30_000) * 30_000;
      const samples = [{ at, cpu: 20, memory: 50 }];
      vi.spyOn(api, "machine").mockResolvedValue(status());
      const read = vi.spyOn(api, "machineHistory").mockResolvedValue({ since: now, samples });
      show();
      const cpu = (await screen.findByRole("heading", { name: "CPU" })).closest("section")!;
      fireEvent.pointerMove(within(cpu).getByRole("img").parentElement!, { clientX: 600 });
      expect(cpu).toHaveTextContent(/20%at \d\d:\d\d/);
      read.mockResolvedValue({ since: now, samples: [...samples, { at: at + 5000, cpu: 80, memory: 50 }] });
      await vi.advanceTimersByTimeAsync(5000);
      await waitFor(() => expect(cpu).toHaveTextContent(/50%at \d\d:\d\d/));
    } finally {
      vi.useRealTimers();
    }
  });

  it("says when a log younger than an hour starts, and when the hive doesn't answer", async () => {
    vi.spyOn(api, "machine").mockResolvedValue(status());
    vi.spyOn(api, "machineHistory").mockResolvedValue({ since: now - 60_000, samples: [] });
    const { unmount } = show();
    expect(await screen.findByText(/The log starts at \d\d:\d\d, when the hive started\./)).toBeInTheDocument();
    expect(screen.getAllByText("The first figure comes in a few seconds.")).toHaveLength(2);
    unmount();
    vi.spyOn(api, "machineHistory").mockRejectedValue(new Error("gone"));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("The hive doesn't answer.");
  });
});
