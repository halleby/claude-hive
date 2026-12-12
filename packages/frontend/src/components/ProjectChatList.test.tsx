import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { ProjectChatSummary } from "@hive/shared";
import { ProjectChatList } from "./ProjectChatList";

const chat = (id: string, state: ProjectChatSummary["state"]): ProjectChatSummary => ({
  id,
  projectId: "p1",
  title: `Chat ${id}`,
  state,
  updatedAt: "2026-12-01T10:00:00Z",
});

function show(chats: ProjectChatSummary[]) {
  return render(
    <MemoryRouter>
      <ProjectChatList projectId="p1" chats={chats} currentId={undefined} onDeleted={() => {}} />
    </MemoryRouter>,
  );
}

describe("ProjectChatList's new-reply dot (docs/changelog/2026-12-12-project-chat-unread-replies.md)", () => {
  it("sets a chat with a new reply in bold with an img named 'A new reply', and marks no other", () => {
    show([{ ...chat("a", "idle"), unread: true }, chat("b", "idle")]);
    expect(screen.getAllByRole("img", { name: "A new reply" })).toHaveLength(1);
    expect(screen.getByText("Chat a")).toHaveAttribute("data-unread", "true");
    expect(screen.getByText("Chat b")).not.toHaveAttribute("data-unread");
  });

  it("leaves the chat you have open unmarked, since you see its reply", () => {
    render(
      <MemoryRouter>
        <ProjectChatList projectId="p1" chats={[{ ...chat("a", "idle"), unread: true }]} currentId="a" onDeleted={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("img", { name: "A new reply" })).toBeNull();
    expect(screen.getByText("Chat a")).not.toHaveAttribute("data-unread");
  });

  it("draws the dot in the new-reply colour, round and its own size, and the title semibold", () => {
    const styles = import.meta.glob<string>(["./ui/UnreadDot.module.css", "./ProjectChatList.module.css"], {
      query: "?raw",
      import: "default",
      eager: true,
    });
    const dot = styles["./ui/UnreadDot.module.css"]!;
    expect(dot).toContain("background: var(--color-unread)");
    expect(dot).toContain("width: var(--unread-dot-size)");
    expect(dot).toContain("border-radius: var(--radius-pill)");
    expect(styles["./ProjectChatList.module.css"]).toMatch(/\.title\[data-unread\] \{\s*font-weight: var\(--weight-semibold\);/);
  });
});

describe("ProjectChatList's asking mark", () => {
  it("shows the needs-you hand in an img named 'A question waits' for an asking chat, and nothing else marks it", () => {
    const { container } = show([chat("a", "asking"), chat("b", "idle"), chat("c", "working")]);
    const mark = screen.getByRole("img", { name: "A question waits" });
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(mark.querySelector('svg[data-icon="badges.needs-you"]')).not.toBeNull();
    expect(mark.querySelector("svg")).toHaveAttribute("data-size", "md");
    expect(container.querySelectorAll('svg[data-icon="badges.needs-you"]')).toHaveLength(1);
  });

  it("shows no hand for a chat that isn't asking", () => {
    const { container } = show([chat("b", "idle")]);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector('svg[data-icon="badges.needs-you"]')).toBeNull();
  });
});
