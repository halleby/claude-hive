import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ForYouChat } from "@hive/shared";
import { ForYouChatEntry } from "./ForYouChatEntry";

// docs/changelog/2026-12-23-waiting-chats-on-home.md
const chat: ForYouChat = {
  chat: { id: "c1", projectId: "p1", title: "How do we store sizes?" },
  projectName: "flux",
  projectColor: "blue",
  projectIcon: "anchor",
  since: "2026-11-27T10:00:00Z",
  text: "Shared, or per **printer**? (and 1 more)",
  pending: {
    id: "q1",
    kind: "question",
    questions: [
      { question: "Shared, or per **printer**?", header: "Scope", multiSelect: false, options: [{ label: "Shared", description: "" }, { label: "Per printer", description: "" }] },
      { question: "Which unit?", header: "Unit", multiSelect: false, options: [{ label: "mm", description: "" }] },
    ],
  },
};

function show(open = false, showProject = true) {
  const onOpenChange = vi.fn();
  const view = render(
    <MemoryRouter>
      <ForYouChatEntry chat={chat} nowMs={Date.parse("2026-11-27T12:00:00Z")} open={open} onOpenChange={onOpenChange} showProject={showProject} />
    </MemoryRouter>,
  );
  return { ...view, onOpenChange };
}

afterEach(() => vi.unstubAllGlobals());

describe("ForYouChatEntry", () => {
  it("shows the project, the chat, its age and its question on one row, and both links open the chat", () => {
    show();
    expect(screen.getByText("Chat · question")).toBeInTheDocument();
    expect(screen.getByText("2 h ago")).toBeInTheDocument();
    expect(screen.getByText(chat.text)).toBeInTheDocument();
    const title = screen.getByRole("link", { name: "How do we store sizes?" });
    expect(title.closest("h3")).toHaveTextContent(/^How do we store sizes\?$/);
    expect(screen.getByText("flux")).toBeInTheDocument();
    for (const link of [title, screen.getByRole("link", { name: "Open the chat “How do we store sizes?”" })]) {
      expect(link).toHaveAttribute("href", "/projects/p1/chat/c1");
    }
  });

  it("opens to its questions, read only: nothing on Home answers them", () => {
    show(true);
    const asked = within(screen.getByRole("region", { name: "The chat's question" }));
    expect(asked.getByText("Scope")).toBeInTheDocument();
    expect(asked.getByText("printer").tagName).toBe("STRONG");
    expect(asked.getByText("Shared · Per printer · or your own words")).toBeInTheDocument();
    expect(asked.getByText("Which unit?")).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("opens and closes with its toggle and a click on its head, but not with a link in it", async () => {
    const { onOpenChange } = show();
    await userEvent.click(screen.getByRole("button", { name: "Details for the chat “How do we store sizes?”" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    await userEvent.click(screen.getByText("2 h ago"));
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole("link", { name: "How do we store sizes?" }));
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("on a phone puts the project on the top line, or leaves it to By project's heading", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const { unmount } = show();
    expect(screen.getByText("flux")).toBeInTheDocument();
    unmount();
    show(false, false);
    expect(screen.queryByText("flux")).toBeNull();
  });
});
