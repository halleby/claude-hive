import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectChatSummary, ProjectSummary } from "@hive/shared";
import { LAST_CHAT_KEY, rememberChat } from "./lastChat";
import { chatPath, ProjectHeading } from "./ProjectHeading";

const project: ProjectSummary = { id: "p1", name: "flux", path: "~/work/flux", trustWarning: false, notify: true, color: "teal", icon: "anchor" };
const chat = (id: string, state: ProjectChatSummary["state"], updatedAt = "2026-11-30T10:00:00.000Z"): ProjectChatSummary => ({
  id,
  projectId: "p1",
  title: id,
  state,
  updatedAt,
});

beforeEach(() => {
  rememberChat("forget", "forget");
  localStorage.clear();
});

function renderHeading(chats: ProjectChatSummary[]) {
  const onChat = vi.fn();
  render(<ProjectHeading project={project} onBoard={() => {}} chats={chats} onChat={onChat} />);
  return onChat;
}

describe("ProjectHeading", () => {
  it("shows the project's large mark before its name, and no path line while the folder is named as the project, the path being the name's title", () => {
    render(<ProjectHeading project={project} onBoard={vi.fn()} />);
    const heading = screen.getByRole("heading", { name: "flux" });
    const mark = heading.querySelector("[data-project-color]")!;
    expect(mark).toHaveAttribute("data-project-color", "teal");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveAttribute("data-size", "lg");
    expect(mark.querySelector("svg")).toHaveAttribute("data-icon", `projects.${project.icon}`);
    expect(mark.closest("[data-mark-slot]")!.nextElementSibling).toHaveTextContent("flux");
    expect(screen.queryByText("~/work/flux")).toBeNull();
    expect(heading).toHaveAttribute("title", "~/work/flux");
  });

  it("sets the name in the heading face, at the larger size", () => {
    const source = Object.entries(
      import.meta.glob<string>("./ProjectHeading.module.css", { query: "?raw", import: "default", eager: true }),
    )[0]![1];
    const start = source.indexOf(".name {");
    const name = source.slice(start, source.indexOf("}", start));
    expect(name).toContain("font-family: var(--font-head)");
    expect(name).toContain("font-size: var(--text-xl)");
    expect(name).toContain("font-weight: var(--weight-head)");
  });

  it("shows the trust warning through TrustWarning", () => {
    render(<ProjectHeading project={{ ...project, trustWarning: true }} onBoard={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Check again" })).toBeInTheDocument();
  });
});

describe("ProjectHeading's Chat button", () => {
  it("opens a new chat when the project has no chats, in its plain form", async () => {
    const onChat = renderHeading([]);
    const button = screen.getByRole("button", { name: "Chat" });
    expect(button).not.toHaveAttribute("data-asking");
    await userEvent.click(button);
    expect(onChat).toHaveBeenCalledWith("/projects/p1/chat");
  });

  it("opens the most recently active chat when none asks and none is remembered, in its plain form", async () => {
    const onChat = renderHeading([
      chat("c1", "idle", "2026-11-30T09:00:00.000Z"),
      chat("c2", "working", "2026-11-30T11:00:00.000Z"),
    ]);
    const button = screen.getByRole("button", { name: "Chat" });
    expect(button).not.toHaveAttribute("data-asking");
    expect(button).not.toHaveTextContent("●");
    await userEvent.click(button);
    expect(onChat).toHaveBeenCalledWith("/projects/p1/chat/c2");
  });

  it("opens the remembered chat even when another is newer", async () => {
    localStorage.setItem(LAST_CHAT_KEY, JSON.stringify({ p1: "A" }));
    const onChat = renderHeading([
      chat("B", "idle", "2026-11-30T11:00:00.000Z"),
      chat("A", "idle", "2026-11-30T09:00:00.000Z"),
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Chat" }));
    expect(onChat).toHaveBeenCalledWith("/projects/p1/chat/A");
  });

  it("opens the chat that asks, in its asking form and 'Chat, a question waits'", async () => {
    const onChat = renderHeading([chat("c1", "idle"), chat("c2", "asking")]);
    const button = screen.getByRole("button", { name: "Chat, a question waits" });
    expect(button).toHaveAttribute("title", "Chat, a question waits");
    expect(button).toHaveAttribute("data-asking", "true");
    expect(button).not.toHaveTextContent("●");
    await userEvent.click(button);
    expect(onChat).toHaveBeenCalledWith("/projects/p1/chat/c2");
  });

  // docs/changelog/2026-12-12-project-chat-unread-replies.md
  it("opens the chat with a new reply, with the dot after its word and 'Chat, a new reply', while none asks", async () => {
    const onChat = renderHeading([chat("c1", "idle", "2026-11-30T11:00:00.000Z"), { ...chat("c2", "idle"), unread: true }]);
    const button = screen.getByRole("button", { name: "Chat, a new reply" });
    expect(button).toHaveAttribute("title", "Chat, a new reply");
    expect(button).not.toHaveAttribute("data-asking");
    expect(button).toHaveTextContent(/^Chat$/);
    expect(button.lastElementChild).toHaveAttribute("aria-hidden", "true");
    await userEvent.click(button);
    expect(onChat).toHaveBeenCalledWith("/projects/p1/chat/c2");
  });

  it("keeps its asking form, with no dot, while one chat asks and another has a new reply", () => {
    renderHeading([{ ...chat("c1", "idle"), unread: true }, chat("c2", "asking")]);
    const button = screen.getByRole("button", { name: "Chat, a question waits" });
    expect(button).toHaveAttribute("data-asking", "true");
    expect(button.querySelector('span[aria-hidden="true"]:not(:has(svg))')).toBeNull();
  });
});

describe("chatPath", () => {
  const A = chat("A", "idle", "2026-11-30T09:00:00.000Z");
  const B = chat("B", "idle", "2026-11-30T11:00:00.000Z");
  const path = (id: string) => `/projects/p1/chat/${id}`;

  it("opens the remembered chat over a newer one", () => {
    expect(chatPath("p1", [A, B], "A")).toBe(path("A"));
  });

  it("opens an asking chat over the remembered one", () => {
    expect(chatPath("p1", [A, chat("B", "asking", B.updatedAt)], "A")).toBe(path("B"));
  });

  it("opens the remembered chat when it is one of several asking", () => {
    const a = chat("A", "asking", A.updatedAt);
    const c = chat("C", "asking", "2026-11-30T12:00:00.000Z");
    expect(chatPath("p1", [a, c], "A")).toBe(path("A"));
  });

  it("opens the asking chat with the larger updatedAt, wherever it is in the list", () => {
    const a = chat("A", "asking", A.updatedAt);
    const c = chat("C", "asking", "2026-11-30T12:00:00.000Z");
    expect(chatPath("p1", [c, a], null)).toBe(path("C"));
    expect(chatPath("p1", [a, c], null)).toBe(path("C"));
  });

  it("falls back to the latest chat for a remembered id that is gone, ignoring list order", () => {
    expect(chatPath("p1", [A, B], "gone")).toBe(path("B"));
    expect(chatPath("p1", [B, A], "gone")).toBe(path("B"));
  });

  it("opens a chat with a new reply over the remembered one, and an asking chat over both", () => {
    const replied = { ...chat("C", "idle", "2026-11-30T08:00:00.000Z"), unread: true as const };
    expect(chatPath("p1", [A, B, replied], "A")).toBe(path("C"));
    expect(chatPath("p1", [A, chat("B", "asking", B.updatedAt), replied], "A")).toBe(path("B"));
  });

  it("opens the remembered chat when it is one of several with a new reply", () => {
    expect(chatPath("p1", [{ ...A, unread: true }, { ...B, unread: true }], "A")).toBe(path("A"));
    expect(chatPath("p1", [{ ...A, unread: true }, { ...B, unread: true }], null)).toBe(path("B"));
  });

  it("opens a new chat when there are none", () => {
    expect(chatPath("p1", [], "A")).toBe("/projects/p1/chat");
  });

  it("keeps the earlier chat in the list on equal updatedAt", () => {
    const x = chat("X", "idle", "t");
    const y = chat("Y", "idle", "t");
    expect(chatPath("p1", [x, y], null)).toBe(path("X"));
  });
});
