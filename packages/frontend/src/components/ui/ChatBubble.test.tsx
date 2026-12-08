import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { ChatBubble } from "./ChatBubble";

const proto = HTMLElement.prototype;
const originals = {
  scrollHeight: Object.getOwnPropertyDescriptor(proto, "scrollHeight"),
  clientHeight: Object.getOwnPropertyDescriptor(proto, "clientHeight"),
};

function stubHeights(scroll: number, client: number) {
  Object.defineProperty(proto, "scrollHeight", { configurable: true, get: () => scroll });
  Object.defineProperty(proto, "clientHeight", { configurable: true, get: () => client });
}

afterEach(() => {
  for (const key of ["scrollHeight", "clientHeight"] as const) {
    const original = originals[key];
    if (original) Object.defineProperty(proto, key, original);
    else delete (proto as unknown as Record<string, unknown>)[key];
  }
});

describe("ChatBubble's continued name", () => {
  it("keeps the name in the page's text but hides it on screen", () => {
    render(<ChatBubble from="developer" continued>Two</ChatBubble>);
    const name = screen.getByText("Developer");
    expect(name.className).toMatch(/visuallyHidden/);
  });

  it("shows the name when the message isn't continued", () => {
    render(<ChatBubble from="developer">One</ChatBubble>);
    expect(screen.getByText("Developer").className).not.toMatch(/visuallyHidden/);
  });
});

describe("ChatBubble's hive note", () => {
  it("shows Show all only when the clamp cuts the note, and Show less once open", async () => {
    stubHeights(80, 40);
    render(<ChatBubble from="hive">A long note</ChatBubble>);
    const more = screen.getByRole("button", { name: "Show all" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(more);
    expect(screen.getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(screen.getByRole("button", { name: "Show less" }));
    expect(screen.getByRole("button", { name: "Show all" })).toBeInTheDocument();
  });

  it("shows no button when the note fits", () => {
    stubHeights(40, 40);
    render(<ChatBubble from="hive">Short</ChatBubble>);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/Hive:/)).toBeInTheDocument();
  });
});
