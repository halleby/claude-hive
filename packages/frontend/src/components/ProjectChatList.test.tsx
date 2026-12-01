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
      <ProjectChatList projectId="p1" chats={chats} currentId={undefined} onNew={() => {}} onDeleted={() => {}} />
    </MemoryRouter>,
  );
}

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
