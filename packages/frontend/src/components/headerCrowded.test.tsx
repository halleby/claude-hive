// The version shows in the header, or in ☰ when the header is short of room: never both.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APP_VERSION } from "@hive/shared";

const state = vi.hoisted(() => ({ crowded: false }));
vi.mock("./headerCrowded", () => ({ useHeaderCrowded: () => state.crowded }));

import { Header } from "./Header";
import { ForYouProvider } from "./forYou";
import { api } from "../api/client";

vi.mock("../api/events", () => ({
  useHiveEvents: () => {},
  useStreamOpen: () => {},
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
}));

function versions() {
  return screen.queryAllByText(APP_VERSION);
}

describe("the version's place", () => {
  beforeEach(() => {
    vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
  });

  it("is the header's alone while the header has room", async () => {
    state.crowded = false;
    render(
      <MemoryRouter>
        <ForYouProvider>
          <Header />
        </ForYouProvider>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(versions()).toHaveLength(1);
    expect(document.querySelector("header")!.hasAttribute("data-crowded")).toBe(false);
    expect(versions()[0]!.closest("ul")).toBeNull();
  });

  it("is in ☰ alone while the header is short of room", async () => {
    state.crowded = true;
    render(
      <MemoryRouter>
        <ForYouProvider>
          <Header />
        </ForYouProvider>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    // Both are in the DOM; the header's is hidden by the data-crowded rule (Header.module.css).
    expect(document.querySelector("header")!.hasAttribute("data-crowded")).toBe(true);
    expect(versions().filter((el) => el.closest("ul"))).toHaveLength(1);
  });
});
