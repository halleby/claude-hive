// The one button on a question's or stuck card's row (docs/design-check-2026-12-10.md, M38).
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ForYouItem } from "@hive/shared";
import { ForYouEntry } from "./ForYouEntry";
import { frontOf } from "./homeFront";

const item = {
  card: { id: "c1", projectId: "p", title: "Seed it", lane: "build", state: "needs-you", moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [] },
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
    expect(frontOf(item, false)).toEqual({ act: "open", label: "See why" });
    expect(frontOf({ ...item, kind: "question" }, false)).toEqual({ act: "open", label: "Answer" });
    expect(frontOf({ ...item, kind: "permission" }, false)).toEqual({ act: "open", label: "Answer" });
    expect(frontOf({ ...item, kind: "try-it" }, false)).toEqual({ act: "open", label: "See what to try" });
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

  it("puts the focus on the toggle on a phone too, where a fold's head stands before it", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const whatYouGet = { from: "brief", bullets: ["A dial"] };
    const pending = {
      id: "q1", kind: "question",
      questions: [{ question: "Field or slider?", header: "Control", multiSelect: false, options: [{ label: "Field", description: "" }] }],
    };
    render(
      <MemoryRouter>
        <Harness entry={{ ...item, kind: "question", pending, whatYouGet } as unknown as ForYouItem} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Answer “Seed it”" }));
    expect(screen.getByRole("button", { name: "Details for “Seed it”" })).toHaveFocus();
    vi.unstubAllGlobals();
  });

  // docs/changelog/2026-12-25-home-that-leads.md: the first press picks, and Send is another button in its place.
  it("keeps the focus on the button as a recommended answer is picked, ready to send", async () => {
    const pending = {
      id: "q1", kind: "question",
      questions: [{ question: "Field or slider?", header: "Control", multiSelect: false, options: [{ label: "Field (Recommended)", description: "" }, { label: "Slider", description: "" }] }],
    };
    render(
      <MemoryRouter>
        <Harness entry={{ ...item, kind: "question", pending } as unknown as ForYouItem} />
      </MemoryRouter>,
    );
    screen.getByRole("button", { name: "Field" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Send “Field”" })).toHaveFocus();
    // Enter still held from the pick doesn't press Send; a new press does.
    const send = screen.getByRole("button", { name: "Send “Field”" });
    expect(fireEvent.keyDown(send, { key: "Enter", repeat: true })).toBe(false);
    expect(fireEvent.keyDown(send, { key: "Enter" })).toBe(true);
    expect(screen.getByRole("button", { name: "Details for “Seed it”" })).toHaveAttribute("aria-expanded", "false");
  });
});
