// The restarting screen and the reload rule (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, The page).
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_VERSION, restartTimeLimit, type RestartingScreen } from "@hive/shared";

vi.mock("../api/events", async () => {
  const t = await import("./restartTest");
  return { useHiveEvents: t.useHiveEvents, useStreamOpen: t.useStreamOpen, subscribe: () => () => {}, onStreamOpen: () => () => {} };
});

import { api } from "../api/client";
import { RELOADED_KEY, RestartProvider } from "./restart";
import { restartInfo } from "./restartFixtures";
import { stream } from "./restartTest";

const reload = vi.fn();
const screenPayload: RestartingScreen = {
  toCommit: "e5b07d4aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  count: 3,
  install: false,
  limitMs: restartTimeLimit(false),
  logPath: "C:\\hive\\logs\\restart-1.log",
  commands: ["npm start"],
};

beforeEach(() => {
  sessionStorage.clear();
  reload.mockReset();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("location", { ...window.location, pathname: "/", reload });
  vi.spyOn(api, "restart").mockResolvedValue(restartInfo());
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mount() {
  render(
    <RestartProvider>
      <p>The page</p>
    </RestartProvider>,
  );
  await waitFor(() => expect(api.restart).toHaveBeenCalled());
}

describe("the restarting screen", () => {
  it("shows the commit line, the reload line and a clock, then says the hive hasn't come back", async () => {
    await mount();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    act(() => stream.fire({ type: "restart.updated", restarting: { ...screenPayload, install: true } }));
    expect(screen.getByText("Restarting the hive")).toBeTruthy();
    expect(screen.getByText("Updating to e5b07d4, with 3 new commits, and installing dependencies first.")).toBeTruthy();
    expect(screen.getByText("This page reloads by itself when the hive is back.")).toBeTruthy();
    expect(screen.getByLabelText("Time since the restart began").textContent).toBe("0:00");
    act(() => void vi.advanceTimersByTime(5_000));
    expect(screen.getByLabelText("Time since the restart began").textContent).toBe("0:05");
    expect(screen.queryByText("The hive hasn't come back.")).toBeNull();
    act(() => void vi.advanceTimersByTime(screenPayload.limitMs));
    expect(screen.getByText("The hive hasn't come back.")).toBeTruthy();
    expect(screen.getByText("C:\\hive\\logs\\restart-1.log")).toBeTruthy();
    expect(screen.getByText("npm start")).toBeTruthy();
  });

  it("says Restarting on a commit for a plain restart", async () => {
    await mount();
    act(() => stream.fire({ type: "restart.updated", restarting: { ...screenPayload, count: 0 } }));
    expect(screen.getByText("Restarting on e5b07d4.")).toBeTruthy();
  });

  it("refetches on a restart.updated without a screen", async () => {
    await mount();
    const calls = vi.mocked(api.restart).mock.calls.length;
    act(() => stream.fire({ type: "restart.updated" }));
    await waitFor(() => expect(vi.mocked(api.restart).mock.calls.length).toBe(calls + 1));
    expect(screen.queryByText("Restarting the hive")).toBeNull();
  });
});

describe("the reload on a stream reconnect", () => {
  it("doesn't reload when the version is the page's and no screen showed", async () => {
    vi.spyOn(api, "health").mockResolvedValue({ status: "ok", version: APP_VERSION });
    await mount();
    act(() => stream.open());
    await waitFor(() => expect(api.health).toHaveBeenCalled());
    await Promise.resolve();
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads when the screen showed, even on the same version, and again on the next restart", async () => {
    vi.spyOn(api, "health").mockResolvedValue({ status: "ok", version: APP_VERSION });
    await mount();
    act(() => stream.fire({ type: "restart.updated", restarting: screenPayload }));
    act(() => stream.open());
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem(RELOADED_KEY)).toBe(APP_VERSION);
    act(() => stream.fire({ type: "restart.updated", restarting: screenPayload }));
    expect(sessionStorage.getItem(RELOADED_KEY)).toBeNull();
    act(() => stream.open());
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
  });

  it("reloads once for a different server version, and not again for the same one", async () => {
    vi.spyOn(api, "health").mockResolvedValue({ status: "ok", version: "v9.9.9-1-gabcdef0" });
    await mount();
    act(() => stream.open());
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem(RELOADED_KEY)).toBe("v9.9.9-1-gabcdef0");
    act(() => stream.open());
    await waitFor(() => expect(api.health).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the health read fails", async () => {
    vi.spyOn(api, "health").mockRejectedValue(new Error("down"));
    await mount();
    act(() => stream.open());
    await waitFor(() => expect(api.health).toHaveBeenCalled());
    await Promise.resolve();
    expect(reload).not.toHaveBeenCalled();
  });
});

// docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md, Following a new version.
describe("at phone width", () => {
  function phoneWidth() {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 40rem)",
      addEventListener() {},
      removeEventListener() {},
    }));
  }
  function mountAtPhoneWidth() {
    render(
      <RestartProvider>
        <p>The page</p>
      </RestartProvider>,
    );
  }

  it("reloads once when /api/health reports another version, and never reads /api/restart", async () => {
    phoneWidth();
    vi.spyOn(api, "health").mockResolvedValue({ status: "ok", version: "v9.9.9-1-gabcdef0" });
    mountAtPhoneWidth();
    act(() => stream.open());
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem(RELOADED_KEY)).toBe("v9.9.9-1-gabcdef0");
    act(() => stream.open());
    await waitFor(() => expect(api.health).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(api.restart).not.toHaveBeenCalled();
  });

  it("doesn't reload on the page's own version", async () => {
    phoneWidth();
    vi.spyOn(api, "health").mockResolvedValue({ status: "ok", version: APP_VERSION });
    mountAtPhoneWidth();
    act(() => stream.open());
    await waitFor(() => expect(api.health).toHaveBeenCalled());
    await Promise.resolve();
    expect(reload).not.toHaveBeenCalled();
    expect(api.restart).not.toHaveBeenCalled();
  });

  it("shows no restarting screen for a restart.updated that carries one", async () => {
    phoneWidth();
    vi.spyOn(api, "health").mockResolvedValue({ status: "ok", version: APP_VERSION });
    mountAtPhoneWidth();
    act(() => stream.fire({ type: "restart.updated", restarting: screenPayload }));
    expect(screen.queryByText("Restarting the hive")).toBeNull();
    // No screen showed, so the same version's reconnect doesn't reload either.
    act(() => stream.open());
    await waitFor(() => expect(api.health).toHaveBeenCalled());
    await Promise.resolve();
    expect(reload).not.toHaveBeenCalled();
    expect(api.restart).not.toHaveBeenCalled();
  });
});
