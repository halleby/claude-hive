// The header's adb item (docs/specs/2026-12-14-phone-connection-status-in-the-header.md, The adb item).
import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdbStatus, HiveEvent } from "@hive/shared";

let handlers: Array<(event: HiveEvent) => void> = [];
vi.mock("../api/events", () => ({
  useHiveEvents: (handler: (event: HiveEvent) => void) => {
    handlers = [handler];
  },
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

import css from "./AdbItem.module.css?raw";
import { api } from "../api/client";
import { AdbProvider } from "./adb";
import { AdbItem } from "./AdbItem";
import { ForYouProvider } from "./forYou";
import { Header } from "./Header";
import { ProjectFilterProvider } from "./projectFilterContext";
import { RemoteContext } from "./remote";

afterEach(() => {
  vi.restoreAllMocks();
  handlers = [];
});

const base: AdbStatus = { found: true, settled: true, devices: [], error: null };
const usb = (over: Partial<AdbStatus["devices"][number]> = {}): AdbStatus["devices"][number] => ({
  serial: "R58M1",
  state: "device",
  transport: "usb",
  model: "Pixel 7",
  ...over,
});

function show(status: AdbStatus, remote = false) {
  const spy = vi.spyOn(api, "adb").mockResolvedValue(status);
  const view = render(
    <RemoteContext.Provider value={{ remote, mockupKey: null }}>
      <AdbProvider>
        <AdbItem />
      </AdbProvider>
    </RemoteContext.Provider>,
  );
  return { spy, view };
}

function fire(event: HiveEvent) {
  act(() => handlers.forEach((h) => h(event)));
}

describe("the adb item", () => {
  it("says No phone in secondary ink, and is no button, link or tab stop", async () => {
    show(base);
    const item = (await screen.findByText("No phone")).parentElement!;
    expect(item.tagName).toBe("SPAN");
    expect(item.className).toContain("item");
    expect(item.getAttribute("role")).toBeNull();
    expect(item.hasAttribute("tabindex")).toBe(false);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(css).toMatch(/\.item\s*{[^}]*color: var\(--color-text-secondary\)/);
    expect(item.querySelector("svg")?.getAttribute("data-icon")).toBe("navigation.adb");
  });

  it("says Phone · USB with the model in its title, refetches on adb.updated and drops an older answer", async () => {
    const { spy } = show({ ...base, devices: [usb()] });
    const label = await screen.findByText("Phone · USB");
    expect(label.parentElement!.getAttribute("title")).toContain("Pixel 7");

    // A slow first answer to the next read, then a quick second one: the second wins.
    let slow!: (s: AdbStatus) => void;
    spy.mockImplementationOnce(() => new Promise<AdbStatus>((resolve) => (slow = resolve)));
    spy.mockResolvedValueOnce({ ...base, devices: [] });
    fire({ type: "adb.updated" });
    fire({ type: "adb.updated" });
    expect(await screen.findByText("No phone")).toBeTruthy();
    await act(async () => slow({ ...base, devices: [usb({ transport: "wireless" })] }));
    expect(screen.getByText("No phone")).toBeTruthy();
    expect(screen.queryByText("Phone · Wireless")).toBeNull();
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("says 2 phones with a line for each in the title and in the hidden copy", async () => {
    show({ ...base, devices: [usb(), usb({ serial: "emulator-5554", transport: "emulator", model: null })] });
    const label = await screen.findByText("2 phones");
    const item = label.parentElement!;
    expect(item.getAttribute("title")!.split("\n")).toHaveLength(2);
    const hidden = item.lastElementChild as HTMLElement;
    expect(hidden.className).toContain("visuallyHidden");
    expect(hidden.textContent).toContain("Pixel 7");
    expect(hidden.textContent).toContain("emulator-5554");
  });

  it("says unauthorized for a USB device that isn't", async () => {
    show({ ...base, devices: [usb({ state: "unauthorized" })] });
    expect(await screen.findByText("Phone · USB · unauthorized")).toBeTruthy();
  });

  it("says adb not answering, with the reason in its title", async () => {
    show({ ...base, error: "connection refused" });
    const label = await screen.findByText("adb not answering");
    expect(label.parentElement!.getAttribute("title")).toContain("connection refused");
  });

  it("hides the label visually between a phone and a wide window, keeping the icon and the title", () => {
    const block = css.match(/@media \(min-width: 40\.01rem\) and \(max-width: 94rem\)\s*{([\s\S]*?)\n}/);
    expect(block).not.toBeNull();
    expect(block![1]).toContain(".label");
    expect(block![1]).toContain("clip-path: inset(50%)");
    expect(block![1]).not.toMatch(/display:\s*none/);
    expect(block![1]).not.toContain(".item");
  });

  it("draws nothing before the first answer, while unsettled and with no adb", async () => {
    let answer!: (s: AdbStatus) => void;
    const spy = vi.spyOn(api, "adb").mockImplementation(() => new Promise<AdbStatus>((r) => (answer = r)));
    const { container } = render(
      <AdbProvider>
        <AdbItem />
      </AdbProvider>,
    );
    expect(container.textContent).toBe("");
    await act(async () => answer({ ...base, settled: false }));
    expect(container.textContent).toBe("");
    spy.mockResolvedValueOnce({ ...base, found: false });
    fire({ type: "adb.updated" });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(container.textContent).toBe("");
    spy.mockResolvedValueOnce(base);
    fire({ type: "adb.updated" });
    expect(await screen.findByText("No phone")).toBeTruthy();
  });

  it("draws nothing on a paired phone and never asks adb", async () => {
    const { spy, view } = show(base, true);
    await act(async () => {});
    expect(view.container.textContent).toBe("");
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("the adb item in the header", () => {
  it("follows the usage meter and comes before New idea, inside the wide span", async () => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    vi.spyOn(api, "adb").mockResolvedValue({ ...base, devices: [usb()] });
    render(
      <MemoryRouter initialEntries={["/"]}>
        <ProjectFilterProvider>
          <ForYouProvider>
            <AdbProvider>
              <Header />
            </AdbProvider>
          </ForYouProvider>
        </ProjectFilterProvider>
      </MemoryRouter>,
    );
    const label = await screen.findByText("Phone · USB");
    const item = label.parentElement!;
    const wide = item.parentElement!;
    expect(wide.className).toContain("wide");
    expect(item.previousElementSibling).not.toBeNull();
    const newIdea = screen.getByRole("button", { name: /new idea/i });
    expect(wide.compareDocumentPosition(newIdea) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(wide.contains(newIdea)).toBe(false);
    expect(item.nextElementSibling).toBeNull();
  });
});
