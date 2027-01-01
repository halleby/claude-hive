import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectChatDetail, ProjectChatSummary } from "@hive/shared";

vi.mock("../api/events", () => ({
  subscribe: () => () => {},
  onStreamOpen: () => () => {},
  useHiveEvents: () => {},
  useStreamOpen: () => {},
}));

import { api } from "../api/client";
import { ProjectChat } from "./ProjectChat";

const summary = (id: string, title: string): ProjectChatSummary => ({
  id,
  projectId: "p1",
  title,
  state: "idle",
  updatedAt: new Date().toISOString(),
});

const detail = (over: Partial<ProjectChatDetail> = {}): ProjectChatDetail => ({
  ...summary("c1", "How does the market work"),
  projectName: "flux",
  chat: [
    { kind: "message", id: "m1", at: "t", from: "you", text: "How does the market work?" },
    { kind: "message", id: "m2", at: "t", from: "project-chat", text: "It matches orders." },
  ],
  pending: null,
  turnRunning: false,
  draft: null,
  ...over,
});

function open(path: string, over?: Partial<ProjectChatDetail>) {
  vi.spyOn(api, "projectChat").mockResolvedValue(detail(over));
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/projects/:projectId/chat" element={<ProjectChat />} />
        <Route path="/projects/:projectId/chat/:chatId" element={<ProjectChat />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(api, "board").mockResolvedValue({ projects: [], cards: [], chats: [] });
  vi.spyOn(api, "projectChats").mockResolvedValue({ projectName: "flux", chats: [summary("c1", "How does the market work")] });
});
afterEach(() => vi.restoreAllMocks());

describe("ProjectChat's heads", () => {
  it("titles the page Chat, with the project's name under it and New chat on the title's row", async () => {
    open("/projects/p1/chat/c1");
    const title = await screen.findByRole("heading", { level: 1, name: "Chat" });
    const head = title.parentElement!.parentElement!;
    expect(await within(head).findByText("flux")).toBeInTheDocument();
    expect(title.parentElement).toContainElement(screen.getByRole("button", { name: "New chat" }));
  });

  it("titles the pane with the open chat's own title, and a new chat's with New chat", async () => {
    const { unmount } = open("/projects/p1/chat/c1");
    expect(await screen.findByRole("heading", { level: 2, name: "How does the market work" })).toBeInTheDocument();
    unmount();
    open("/projects/p1/chat");
    expect(await screen.findByRole("heading", { level: 2, name: "New chat" })).toBeInTheDocument();
  });

  it("puts Make it an idea and Make it phases in the pane's head, with why they're greyed in words beside them", async () => {
    open("/projects/p1/chat/c1", { turnRunning: true, state: "working" });
    const head = (await screen.findByRole("heading", { level: 2, name: "How does the market work" })).parentElement!;
    const idea = within(head).getByRole("button", { name: "Make it an idea" });
    expect(idea).toBeDisabled();
    expect(within(head).getByRole("button", { name: "Make it phases" })).toBeDisabled();
    expect(within(head).getByText("Wait for Claude to finish")).toBeInTheDocument();
    // Stop stands alone by the reply, outside the head.
    const stop = screen.getByRole("button", { name: "Stop" });
    expect(head).not.toContainElement(stop);
  });

  it("says nothing beside the two buttons while they can be pressed", async () => {
    open("/projects/p1/chat/c1");
    const head = (await screen.findByRole("heading", { level: 2, name: "How does the market work" })).parentElement!;
    expect(within(head).getByRole("button", { name: "Make it an idea" })).toBeEnabled();
    expect(head.textContent).toBe("How does the market workMake it an ideaMake it phases");
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
  });
});
