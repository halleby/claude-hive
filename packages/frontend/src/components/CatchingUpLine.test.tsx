// The paired phone's "Catching up…" line (docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md, The
// "Catching up…" line).
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HiveEvent } from "@hive/shared";

vi.mock("../api/events", () => ({
  useHiveEvents: (_handler: (event: HiveEvent) => void) => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
  onStreamError: () => () => {},
}));

import { api } from "../api/client";
import { setCatchingUp } from "../api/catchingUp";
import { CatchingUpLine } from "./CatchingUpLine";
import { ForYouProvider } from "./forYou";
import { Header } from "./Header";
import { RemoteContext } from "./remote";

afterEach(() => {
  act(() => setCatchingUp(false));
  vi.restoreAllMocks();
});

describe("CatchingUpLine", () => {
  it("renders nothing while not catching up", () => {
    const { container } = render(<CatchingUpLine />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says Catching up… as a status while catching up, and goes when it ends", () => {
    render(<CatchingUpLine />);
    act(() => setCatchingUp(true));
    const line = screen.getByRole("status");
    expect(line.textContent).toBe("Catching up…");
    act(() => setCatchingUp(false));
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("the header's Catching up… line", () => {
  function renderHeader(remote: boolean) {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
    return render(
      <MemoryRouter>
        <RemoteContext.Provider value={{ remote, mockupKey: null }}>
          <ForYouProvider>
            <Header />
          </ForYouProvider>
        </RemoteContext.Provider>
      </MemoryRouter>,
    );
  }

  it("shows inside the header in the paired phone app", async () => {
    renderHeader(true);
    act(() => setCatchingUp(true));
    const line = await screen.findByText("Catching up…");
    expect(line.closest("header")).not.toBeNull();
    expect(line.parentElement?.lastElementChild).toBe(line);
  });

  it("never shows on a page that isn't the paired phone's", async () => {
    renderHeader(false);
    act(() => setCatchingUp(true));
    await act(async () => {});
    expect(screen.queryByText("Catching up…")).toBeNull();
  });
});
