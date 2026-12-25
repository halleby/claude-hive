// The phone icon on a card that holds the phone (docs/changelog/2026-12-25-the-card-that-holds-the-phone.md).
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { expect, it } from "vitest";
import type { CardSummary } from "@hive/shared";
import { EntryShell } from "./EntryShell";
import { MiniTile } from "./MiniTile";

const card = (holdsPhone?: boolean) =>
  ({ id: "c1", projectId: "p1", title: "Printer font size", lane: "check", state: "working", queuePlace: null, waiting: null, holdsPhone }) as unknown as CardSummary;

it("marks a card in progress while it holds the phone, in its name too", () => {
  const { container, rerender } = render(<MiniTile card={card(true)} />, { wrapper: MemoryRouter });
  expect(container.querySelector("[data-icon='navigation.adb']")).not.toBeNull();
  expect(screen.getByRole("link").getAttribute("aria-label")).toMatch(/, holds the phone$/);
  rerender(<MiniTile card={card()} />);
  expect(container.querySelector("[data-icon='navigation.adb']")).toBeNull();
  expect(screen.getByRole("link").getAttribute("aria-label")).not.toMatch(/phone/);
});

it("marks a Home entry the same way", () => {
  const entry = (holdsPhone: boolean) => (
    <EntryShell
      kind="question" state="needs-you" project={{ name: "flux", color: "blue", icon: "printer" as never }} tag="Check · question"
      title="Printer font size" to="/cards/c1" since={new Date(0).toISOString()} nowMs={0} line={null} track={null} open={false}
      onOpenChange={() => {}} toggleName="Details" action={null} holdsPhone={holdsPhone}
    >
      {null}
    </EntryShell>
  );
  const { rerender } = render(entry(true), { wrapper: MemoryRouter });
  expect(screen.getByRole("img", { name: "Holds the phone" })).toBeInTheDocument();
  rerender(entry(false));
  expect(screen.queryByRole("img", { name: "Holds the phone" })).toBeNull();
});
