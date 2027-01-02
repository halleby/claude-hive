// The Computer page on a paired phone, which gets no /api/adb (docs/changelog/2027-01-02-device-names-on-a-paired-phone.md).
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../api/events", async (real) => ({ ...(await real<object>()), useHiveEvents: () => {}, useStreamOpen: () => {} }));

import { api } from "../api/client";
import { Computer } from "./Computer";

afterEach(() => vi.restoreAllMocks());

it("lists each device by the name the computer's status gives, with its connection", async () => {
  vi.spyOn(api, "machineHistory").mockResolvedValue({ since: Date.now(), samples: [] });
  vi.spyOn(api, "machine").mockResolvedValue({
    now: null, memoryBytes: 2 ** 35, phone: "2 phones", phoneLinks: ["wireless"],
    devices: [{ words: "Pixel 9 Pro · Wireless", links: ["wireless"] }, { words: "Phone · USB · unauthorized", links: [] }],
  });
  render(<MemoryRouter><Computer /></MemoryRouter>);
  const rows = await screen.findAllByRole("listitem");
  expect(rows.map((row) => row.textContent)).toEqual(["Pixel 9 Pro · Wireless", "Phone · USB · unauthorized"]);
  expect(rows.map((row) => [...row.querySelectorAll("svg")].map((svg) => svg.getAttribute("data-icon")))).toEqual([
    ["navigation.adb", "navigation.adb-wireless"], ["navigation.adb"],
  ]);
  expect(screen.queryByText("2 phones")).toBeNull();
});
