// The stacked page's closed chat row (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Stacked, below
// 60rem): "12 messages ·", then what the session does now, "Paused", its last words, or "No messages yet".
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ChatItem } from "@hive/shared";
import { ChatRow, chatRowLine, messageCount } from "./ChatRow";

const say = (from: "you" | "hive" | "spec-writer" | "developer", text: string, id: string): ChatItem =>
  ({ kind: "message", id, at: "t", from, text }) as ChatItem;
const failed: ChatItem = { kind: "error", id: "e1", at: "t", message: "It failed.", actions: ["retry"] };

describe("chatRowLine", () => {
  const items = [say("spec-writer", "\nHere's the spec.\nAnd more.", "s1"), say("you", "Per printer.", "y1"), say("hive", "Signed off.", "h1")];

  it("says the activity line's words while a turn runs, or Thinking… without one", () => {
    expect(chatRowLine({ items, turnRunning: true, activity: "Reading Card.tsx", paused: false })).toBe("Reading Card.tsx");
    expect(chatRowLine({ items, turnRunning: true, activity: null, paused: false })).toBe("Thinking…");
  });

  it("says Paused while the card is paused", () => {
    expect(chatRowLine({ items, turnRunning: false, activity: null, paused: true })).toBe("Paused");
  });

  it("says the first line of the last message from a session, passing yours and the hive's", () => {
    expect(chatRowLine({ items, turnRunning: false, activity: null, paused: false })).toBe("Here's the spec.");
  });

  it("falls back to the newest message when no session spoke, as in Try it's chat of Hive notes", () => {
    const notes = [say("hive", "The app is running on port 5240.", "h1"), say("hive", "The tester passed 5 of 6.\nMore.", "h2")];
    expect(chatRowLine({ items: notes, turnRunning: false, activity: null, paused: false })).toBe("The tester passed 5 of 6.");
    expect(chatRowLine({ items: [say("you", "Hi", "y1"), failed], turnRunning: false, activity: null, paused: false })).toBe("Hi");
  });

  it("says No messages yet only with no message at all", () => {
    expect(chatRowLine({ items: [], turnRunning: false, activity: null, paused: false })).toBe("No messages yet");
    expect(chatRowLine({ items: [failed], turnRunning: false, activity: null, paused: false })).toBe("No messages yet");
  });
});

describe("messageCount", () => {
  it("counts messages, the hive's notes too, and not error lines", () => {
    expect(messageCount([say("you", "a", "1"), say("hive", "b", "2"), say("developer", "c", "3"), failed])).toBe(3);
  });
});

describe("ChatRow", () => {
  it("is one button with the title, the count in mono and the line, controlling the chat", async () => {
    const toggle = vi.fn();
    render(<ChatRow title="Spec writer" open={false} onToggle={toggle} controls="chat-1" count={12} line="Thinking…" />);
    const row = screen.getByRole("button", { name: /^Spec writer/ });
    expect(row).toHaveTextContent("Spec writer12 messages · Thinking…");
    expect(row).toHaveAttribute("aria-expanded", "false");
    expect(row).toHaveAttribute("aria-controls", "chat-1");
    expect(screen.getByText("12").tagName).toBe("SPAN");
    await userEvent.click(row);
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it("says only that there are no messages yet for an empty chat", () => {
    render(<ChatRow title="Landing" open={false} onToggle={() => {}} controls="c" count={0} line="No messages yet" />);
    expect(screen.getByRole("button").textContent).toBe("LandingNo messages yet");
  });

  it("says 1 message, and marks itself open", () => {
    render(<ChatRow title="Developer" open onToggle={() => {}} controls="c" count={1} line="Done." />);
    const row = screen.getByRole("button", { name: /^Developer/ });
    expect(row).toHaveTextContent("1 message · Done.");
    expect(row).toHaveAttribute("aria-expanded", "true");
  });
});
