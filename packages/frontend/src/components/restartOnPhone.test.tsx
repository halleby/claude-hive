// Restart and update on a paired phone (docs/changelog/2026-12-24-restart-and-update-from-a-paired-phone.md).
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LastRestart, RestartInfo } from "@hive/shared";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/events", async () => {
  const t = await import("./restartTest");
  return { useHiveEvents: t.useHiveEvents, useStreamOpen: t.useStreamOpen, subscribe: () => () => {}, onStreamOpen: () => () => {} };
});

import { api } from "../api/client";
import { ForYouProvider } from "./forYou";
import { Header } from "./Header";
import { RemoteContext } from "./remote";
import { RestartProvider } from "./restart";
import { RestartControl } from "./RestartControl";
import { RestartLine } from "./RestartLine";
import { restartInfo, runningTurn } from "./restartFixtures";
import { stream } from "./restartTest";

/** The window's width: a phone upright, or one held sideways, which gets the wide layout. */
let upright = true;
beforeEach(() => {
  upright = true;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: upright && query === "(max-width: 40rem)", addEventListener() {}, removeEventListener() {},
  }));
  vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount(info: RestartInfo, remote = true) {
  vi.spyOn(api, "restart").mockResolvedValue(info);
  render(
    <MemoryRouter>
      <RemoteContext.Provider value={{ remote, mockupKey: null }}>
        <ForYouProvider>
          <RestartProvider>
            <Header />
            <RestartLine />
            <RestartControl place="home" />
          </RestartProvider>
        </ForYouProvider>
      </RemoteContext.Provider>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: /update available|checking|restarting/i }));
  return within(await screen.findByRole("dialog", { name: "Restart and update" }));
}

const failure = { step: "typecheck" as const, message: "Typecheck failed. The hive keeps running 2c6a542.", output: [] };

describe("Restart and update on a paired phone", () => {
  it("shows the notice once, on Home upright and in the header sideways", async () => {
    mount(restartInfo());
    const notice = await screen.findByRole("button", { name: "Update available · 3 commits" });
    expect(notice.closest("header")).toBeNull();
  });

  it("shows it in the header when the phone is held sideways", async () => {
    upright = false;
    mount(restartInfo());
    const notice = await screen.findByRole("button", { name: "Update available · 3 commits" });
    expect(notice.closest("header")).not.toBeNull();
  });

  it("opens from ☰ too, over a scrim that closes it", async () => {
    const user = mount(restartInfo());
    await screen.findByRole("button", { name: "Update available · 3 commits" });
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: /^Restart and update/ }));
    expect(await screen.findByText("Add the thing")).toBeTruthy();
    await user.click(screen.getByTestId("restart-scrim"));
    expect(screen.queryByRole("dialog", { name: "Restart and update" })).toBeNull();
  });

  it("asks before Restart and update, and Cancel starts nothing", async () => {
    const start = vi.spyOn(api, "startRestart").mockResolvedValue(restartInfo({ phase: "checking" }));
    const user = mount(restartInfo());
    const panel = await open(user);
    await user.click(panel.getByRole("button", { name: "Restart and update" }));
    const ask = () => within(panel.getByRole("group", { name: "Confirm Restart and update" }));
    expect(ask().getByText(/^Update and restart the hive\?/)).toBeTruthy();
    await user.click(ask().getByRole("button", { name: "Cancel" }));
    expect(start).not.toHaveBeenCalled();

    await user.click(panel.getByRole("button", { name: "Restart and update" }));
    await user.click(ask().getByRole("button", { name: "Restart and update" }));
    expect(start).toHaveBeenCalledTimes(1);
    expect(await panel.findByRole("button", { name: "Restart now" })).toBeTruthy();
    expect(panel.queryByRole("group")).toBeNull();
  });

  it("asks before Restart now with what it cuts off, and Cancel ends the restart at once", async () => {
    const info = restartInfo({
      phase: "waiting", runningNow: [runningTurn()], restartNow: { enabled: true, reason: null, cuts: 1, resumes: 1, waitsForYou: 0 },
    });
    const now = vi.spyOn(api, "restartNow").mockResolvedValue({ ...info, nowPressed: true });
    const cancel = vi.spyOn(api, "cancelRestart").mockResolvedValue(restartInfo());
    const user = mount(info);
    const panel = await open(user);
    await user.click(panel.getByRole("button", { name: "Restart now" }));
    const ask = within(panel.getByRole("group", { name: "Confirm Restart now" }));
    expect(ask.getByText("Restart the hive now? Restart now cuts 1 turn off. 1 resumes after the restart.")).toBeTruthy();
    expect(now).not.toHaveBeenCalled();
    await user.click(ask.getByRole("button", { name: "Restart now" }));
    expect(now).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(panel.queryByRole("group")).toBeNull());
    await user.click(panel.getByRole("button", { name: "Cancel" }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("drops an open question when the phase changes", async () => {
    const info = restartInfo({ phase: "waiting", runningNow: [runningTurn()] });
    const user = mount(info);
    const panel = await open(user);
    await user.click(panel.getByRole("button", { name: "Restart now" }));
    vi.mocked(api.restart).mockResolvedValue(restartInfo());
    act(() => stream.fire({ type: "restart.updated" }));
    expect(await panel.findByRole("button", { name: "Restart and update" })).toBeTruthy();
    expect(panel.queryByRole("group")).toBeNull();
  });

  it("closes a failed check on the phone only, and Try again asks", async () => {
    const drop = vi.spyOn(api, "cancelRestart").mockResolvedValue(restartInfo());
    const start = vi.spyOn(api, "startRestart").mockResolvedValue(restartInfo({ phase: "checking" }));
    const user = mount(restartInfo({ failure }));
    let panel = await open(user);
    expect(panel.getByText("Read its output on your computer, in this panel.")).toBeTruthy();
    await user.click(panel.getByRole("button", { name: "Close" }));
    expect(drop).not.toHaveBeenCalled();
    panel = await open(user);
    await user.click(panel.getByRole("button", { name: "Try again" }));
    expect(start).not.toHaveBeenCalled();
    await user.click(within(panel.getByRole("group")).getByRole("button", { name: "Restart and update" }));
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("shows the restarting screen, and says to look at the computer when the hive stays away", async () => {
    mount(restartInfo());
    await waitFor(() => expect(api.restart).toHaveBeenCalled());
    act(() =>
      stream.fire({
        type: "restart.updated",
        restarting: { toCommit: "e5b07d4aaaa", count: 3, install: false, limitMs: 0, logPath: null, commands: [] },
      }),
    );
    expect(screen.getByText("Restarting the hive")).toBeTruthy();
    expect(screen.getByText("Start it on your computer. This page reloads by itself once it runs.")).toBeTruthy();
  });

  it("says on Home that an update rolled back, with its log on the computer", async () => {
    const last: LastRestart = {
      kind: "rolled-back", from: "2c6a542bbbb", to: "e5b07d4aaaa", version: "v0.1.0", newCommits: [], count: 3, resumed: 0,
      waitsForYou: 0, heldStarted: 0, failedStep: "start", down: false, output: [], log: null, at: "2026-12-24T10:00:00Z",
    };
    mount(restartInfo({ lastRestart: last }));
    const line = within(await screen.findByRole("region", { name: "The last restart" }));
    expect(line.getByText(/The restart's log is on your computer\./)).toBeTruthy();
    expect(line.queryByRole("button", { name: "Show the output" })).toBeNull();
    expect(line.getByRole("button", { name: "Close" })).toBeTruthy();
  });

  it("asks nothing on the desktop, also in a narrow window", async () => {
    const start = vi.spyOn(api, "startRestart").mockResolvedValue(restartInfo({ phase: "checking" }));
    const user = mount(restartInfo(), false);
    const panel = await open(user);
    await user.click(panel.getByRole("button", { name: "Restart and update" }));
    expect(start).toHaveBeenCalledTimes(1);
  });
});
