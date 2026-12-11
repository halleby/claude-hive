// The one button on a question's or stuck card's row (docs/design-check-2026-12-10.md, M38).
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { ForYouItem } from "@hive/shared";
import { ForYouEntry, openLabel } from "./ForYouEntry";

const item = {
  card: { id: "c1", projectId: "p", title: "Seed it", lane: "build", state: "needs-you", moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: null },
  projectName: "flux", projectColor: "amber", projectIcon: "anchor", since: "2026-11-27T10:00:00Z",
  kind: "stuck", text: "The turn failed.", pending: null, actions: [], app: null, once: null, mockup: null, whatYouGet: null, idea: null,
} as unknown as ForYouItem;

function Harness({ entry }: { entry: ForYouItem }) {
  const [open, setOpen] = useState(false);
  return <ForYouEntry item={entry} nowMs={Date.parse("2026-11-27T11:00:00Z")} open={open} onOpenChange={setOpen} />;
}

afterEach(cleanup);

describe("a row that waits for an answer", () => {
  it("names the button by kind", () => {
    expect(openLabel(item)).toBe("See why");
    expect(openLabel({ ...item, kind: "question" })).toBe("Answer");
    expect(openLabel({ ...item, kind: "permission" })).toBe("Answer");
    expect(openLabel({ ...item, kind: "try-it" })).toBeNull();
  });

  it("names the card, opens the entry and goes, with the focus on the entry's own toggle", async () => {
    render(
      <MemoryRouter>
        <Harness entry={item} />
      </MemoryRouter>,
    );
    const button = screen.getByRole("button", { name: "See why “Seed it”" });
    expect(within(button).getByText("See why")).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    expect(screen.queryByRole("button", { name: "See why “Seed it”" })).toBeNull();
    const toggle = screen.getByRole("button", { name: "Details for “Seed it”" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveFocus();
  });
});
