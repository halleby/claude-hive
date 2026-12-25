// The header's restart control and the ☰ item (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, The page).
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/events", async () => {
  const t = await import("./restartTest");
  return { useHiveEvents: t.useHiveEvents, useStreamOpen: t.useStreamOpen, subscribe: () => () => {}, onStreamOpen: () => () => {} };
});

import { api, HttpError } from "../api/client";
import { ForYouProvider } from "./forYou";
import { Header } from "./Header";
import { RestartProvider } from "./restart";
import { restartInfo, runningTurn } from "./restartFixtures";

let phone = false;
beforeEach(() => {
  phone = false;
  vi.stubGlobal(
    "matchMedia",
    (query: string) => ({ matches: phone && query.includes("40rem"), addEventListener() {}, removeEventListener() {} }),
  );
  vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount() {
  return render(
    <MemoryRouter>
      <ForYouProvider>
        <RestartProvider>
          <Header />
        </RestartProvider>
      </ForYouProvider>
    </MemoryRouter>,
  );
}

describe("the header's restart control", () => {
  it("says an update is available, singular and plural, and opens the panel", async () => {
    const user = userEvent.setup();
    const check = vi.spyOn(api, "restart").mockResolvedValue(restartInfo());
    mount();
    const button = await screen.findByRole("button", { name: "Update available · 3 commits" });
    expect(button.querySelector("[data-icon='navigation.update']")).not.toBeNull();
    await user.click(button);
    expect(await screen.findByRole("dialog", { name: "Restart and update" })).toBeTruthy();
    expect(check).toHaveBeenLastCalledWith(true);
  });

  it("says 1 commit for one", async () => {
    const info = restartInfo();
    info.origin.count = 1;
    vi.spyOn(api, "restart").mockResolvedValue(info);
    mount();
    expect(await screen.findByRole("button", { name: "Update available · 1 commit" })).toBeTruthy();
  });

  it("says Checking the update while checking", async () => {
    vi.spyOn(api, "restart").mockResolvedValue(restartInfo({ phase: "checking" }));
    mount();
    const button = await screen.findByRole("button", { name: "Checking the update" });
    expect(button.querySelector("[data-icon='badges.working']")).not.toBeNull();
  });

  it("says how many sessions it waits for, and a landing", async () => {
    const info = restartInfo({
      phase: "waiting",
      runningNow: [runningTurn(), runningTurn({ id: "c2" })],
      landing: { cardId: "c9", title: "Landing card" },
    });
    vi.spyOn(api, "restart").mockResolvedValue(info);
    mount();
    expect(await screen.findByRole("button", { name: "Restarting once 2 sessions finish and a landing" })).toBeTruthy();
  });

  it("says 1 session finishes, and a landing alone", async () => {
    const spy = vi.spyOn(api, "restart").mockResolvedValue(restartInfo({ phase: "waiting", runningNow: [runningTurn()] }));
    const { unmount } = mount();
    expect(await screen.findByRole("button", { name: "Restarting once 1 session finishes" })).toBeTruthy();
    unmount();
    spy.mockResolvedValue(restartInfo({ phase: "waiting", landing: { cardId: "c9", title: "x" } }));
    mount();
    expect(await screen.findByRole("button", { name: "Restarting once a landing finishes" })).toBeTruthy();
  });

  it("shows nothing when idle with nothing new, when off, and after a 403", async () => {
    const info = restartInfo();
    info.origin.count = 0;
    const spy = vi.spyOn(api, "restart").mockResolvedValue(info);
    const { unmount } = mount();
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /update|restarting|checking/i })).toBeNull();
    unmount();

    spy.mockResolvedValue(restartInfo({ on: false, offReason: "dev" }));
    const second = mount();
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("button", { name: /update available/i })).toBeNull();
    second.unmount();

    spy.mockRejectedValue(new HttpError("Forbidden", 403));
    mount();
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(3));
    expect(screen.queryByRole("button", { name: /update available/i })).toBeNull();
  });

  it("shows nothing in the header on a phone, where Home has it", async () => {
    phone = true;
    const spy = vi.spyOn(api, "restart").mockResolvedValue(restartInfo());
    mount();
    await screen.findByRole("link", { name: "Home" });
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /update available/i })).toBeNull();
  });
});

describe("the ☰ item", () => {
  async function openMenu(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: "More" }));
  }

  it("says Update beside the new commits, and opens the panel", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "restart").mockResolvedValue(restartInfo());
    mount();
    await screen.findByRole("button", { name: "Update available · 3 commits" });
    await openMenu(user);
    const item = screen.getByRole("button", { name: /Restart and update/ });
    expect(item.textContent).toBe("Update");
    expect(item.closest("li")!.textContent).toContain("3 new commits on main");
    await user.click(item);
    expect(await screen.findByRole("dialog", { name: "Restart and update" })).toBeTruthy();
  });

  it("says Restart beside On the latest main, and that it checks", async () => {
    const user = userEvent.setup();
    const info = restartInfo();
    info.origin.count = 0;
    const spy = vi.spyOn(api, "restart").mockResolvedValue(info);
    mount();
    await waitFor(() => expect(spy).toHaveBeenCalled());
    await openMenu(user);
    const item = await screen.findByRole("button", { name: /Restart and update/ });
    expect(item.textContent).toBe("Restart");
    expect(item.closest("li")!.textContent).toContain("On the latest main");
  });

  it("is greyed under dev, with its reason beside it", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "restart").mockResolvedValue(
      restartInfo({ on: false, offReason: "The hive runs under npm run dev, which reloads by itself." }),
    );
    mount();
    await waitFor(() => expect(api.restart).toHaveBeenCalled());
    await openMenu(user);
    const item = await screen.findByRole("button", { name: /Restart and update/ });
    expect((item as HTMLButtonElement).disabled).toBe(true);
    expect(item.closest("li")!.textContent).toContain("The hive runs under npm run dev, which reloads by itself.");
  });

  it("is not there after a 403", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "restart").mockRejectedValue(new HttpError("Forbidden", 403));
    mount();
    await waitFor(() => expect(api.restart).toHaveBeenCalled());
    await openMenu(user);
    expect(screen.queryByRole("button", { name: /Restart and update/ })).toBeNull();
  });
});
