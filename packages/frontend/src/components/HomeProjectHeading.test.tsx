import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectChatSummary, ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import { HomeProjectHeading, type HeadingGrip } from "./HomeProjectHeading";
import { LAST_CHAT_KEY, rememberChat } from "./lastChat";

// docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md, The heading.

const flux: ProjectSummary = { id: "p1", name: "flux", path: "/r/flux", trustWarning: false, notify: true, color: "teal", icon: "anchor" };
const chat = (id: string, state: ProjectChatSummary["state"], updatedAt = "2026-11-30T10:00:00.000Z"): ProjectChatSummary => ({
  id,
  projectId: "p1",
  title: `Chat ${id}`,
  state,
  updatedAt,
});

beforeEach(() => {
  rememberChat("forget", "forget");
  localStorage.clear();
});

function show(chats: ProjectChatSummary[] = [], ideas = 0, size?: "heading" | "row", grip?: HeadingGrip) {
  return render(
    <MemoryRouter>
      <HomeProjectHeading project={flux} chats={chats} ideas={ideas} size={size} grip={grip} />
    </MemoryRouter>,
  );
}

/** A CSS module's text, read as the styling rules test reads it. */
const css = (name: string) =>
  Object.entries(import.meta.glob<string>(["./*.module.css", "./ui/*.module.css"], { query: "?raw", import: "default", eager: true })).find(
    ([path]) => path.endsWith(name),
  )![1];

const rule = (source: string, selector: string) => {
  const start = source.indexOf(`${selector} {`);
  return start === -1 ? "" : source.slice(start, source.indexOf("}", start));
};

describe("HomeProjectHeading", () => {
  it("names the project in an h3 as a heading: the large mark, then the name", () => {
    show();
    const heading = screen.getByRole("heading", { level: 3, name: "flux" });
    const title = heading.parentElement!;
    expect(title.getAttribute("data-size")).toBe("heading");
    // The mark is the button that opens the picker, before the h3 and outside it, so the heading names only the project.
    const button = within(title).getByRole("button", { name: "Color and icon of flux" });
    const mark = button.firstElementChild!;
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveAttribute("data-project-color", "teal");
    expect(mark).toHaveAttribute("data-size", "lg");
    expect(mark.querySelector("svg")).toHaveAttribute("data-icon", "projects.anchor");
    expect(title.firstElementChild!.contains(button)).toBe(true);
    expect(title.firstElementChild!.nextElementSibling).toBe(heading);
    expect(heading).toHaveTextContent("flux");
    expect(title.querySelector("[data-project-color]:not([data-size])")).toBeNull();
  });

  it("names the project as a quiet row: the small mark, then the name", () => {
    show([], 0, "row");
    const heading = screen.getByRole("heading", { level: 3, name: "flux" });
    const title = heading.parentElement!;
    expect(title.getAttribute("data-size")).toBe("row");
    const mark = within(title).getByRole("button", { name: "Color and icon of flux" }).firstElementChild!;
    expect(mark).toHaveAttribute("data-project-color", "teal");
    expect(mark).toHaveAttribute("data-size", "sm");
    expect(mark.querySelector("svg")).toHaveAttribute("data-size", "sm");
    expect(title.firstElementChild!.nextElementSibling).toBe(heading);
    expect(heading).toHaveTextContent("flux");
  });

  it("links Chat to a new chat, in its plain form, while the project has no chats", () => {
    show([]);
    const link = screen.getByRole("link", { name: "Chat" });
    expect(link.getAttribute("href")).toBe("/projects/p1/chat");
    expect(link.textContent).toBe("Chat");
    expect(link.hasAttribute("data-asking")).toBe(false);
    expect(link.getAttribute("title")).toBeNull();
  });

  it("links Chat to the most recently active chat, in its plain form, while none asks and none is remembered", () => {
    show([chat("c1", "idle", "2026-11-30T09:00:00.000Z"), chat("c2", "working", "2026-11-30T11:00:00.000Z")]);
    const link = screen.getByRole("link", { name: "Chat" });
    expect(link.getAttribute("href")).toBe("/projects/p1/chat/c2");
    expect(link.textContent).toBe("Chat");
    expect(link.hasAttribute("data-asking")).toBe(false);
  });

  it("links Chat to the remembered chat, and follows another tab's pick without remounting", () => {
    localStorage.setItem(LAST_CHAT_KEY, JSON.stringify({ p1: "A" }));
    show([chat("B", "idle", "2026-11-30T11:00:00.000Z"), chat("A", "idle", "2026-11-30T09:00:00.000Z")]);
    expect(screen.getByRole("link", { name: "Chat" }).getAttribute("href")).toBe("/projects/p1/chat/A");
    localStorage.setItem(LAST_CHAT_KEY, JSON.stringify({ p1: "B" }));
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: LAST_CHAT_KEY }));
    });
    expect(screen.getByRole("link", { name: "Chat" }).getAttribute("href")).toBe("/projects/p1/chat/B");
  });

  it("links Chat to the chat that asks, in its asking form with the Board's label and no ●", () => {
    show([chat("c1", "idle"), chat("c2", "asking")]);
    const link = screen.getByRole("link", { name: "Chat, a question waits" });
    expect(link.getAttribute("href")).toBe("/projects/p1/chat/c2");
    expect(link.getAttribute("title")).toBe("Chat, a question waits");
    expect(link.hasAttribute("data-asking")).toBe(true);
    expect(link.textContent).toBe("Chat");
  });

  // docs/changelog/2026-12-12-project-chat-unread-replies.md
  it("links Chat to the chat with a new reply, with the dot after its word and the Board's label, while none asks", () => {
    show([chat("c1", "idle", "2026-11-30T11:00:00.000Z"), { ...chat("c2", "idle"), unread: true }]);
    const link = screen.getByRole("link", { name: "Chat, a new reply" });
    expect(link.getAttribute("href")).toBe("/projects/p1/chat/c2");
    expect(link.getAttribute("title")).toBe("Chat, a new reply");
    expect(link.hasAttribute("data-asking")).toBe(false);
    expect(link.textContent).toBe("Chat");
    expect(link.lastElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("shows no dot on Chat while a chat asks, even when another has a new reply", () => {
    show([{ ...chat("c1", "idle"), unread: true }, chat("c2", "asking")]);
    const link = screen.getByRole("link", { name: "Chat, a question waits" });
    expect(link.lastElementChild?.tagName).not.toBe("SPAN");
  });

  it("links Ideas to the project's Ideas page, with the count beside it when there are any", () => {
    show([], 2);
    const link = screen.getByRole("link", { name: "Ideas, 2" });
    expect(link.getAttribute("href")).toBe("/projects/p1/ideas");
    expect(link.textContent).toBe("Ideas2");
    expect(within(link).getByText("2").className).toMatch(/count/);
  });

  it("reads just Ideas with none", () => {
    show([], 0);
    const link = screen.getByRole("link", { name: "Ideas" });
    expect(link.getAttribute("href")).toBe("/projects/p1/ideas");
    expect(link.textContent).toBe("Ideas");
    expect(link.getAttribute("aria-label")).toBeNull();
  });

  describe("the mark", () => {
    // docs/changelog/2026-12-06-home-headings-open-the-mark-picker.md
    it("opens the project's Color and Icon picker, where Save stores a pick, and Esc gives the cursor back", async () => {
      const update = vi.spyOn(api, "updateProject").mockResolvedValue({ ...flux, color: "pink" });
      show();
      const button = screen.getByRole("button", { name: "Color and icon of flux" });
      expect(button).toHaveAttribute("aria-expanded", "false");
      await userEvent.click(button);
      expect(button).toHaveAttribute("aria-expanded", "true");
      const picker = screen.getByRole("dialog", { name: "Color and icon of flux" });
      expect(within(picker).getByRole("radio", { name: "Teal" })).toBeChecked();
      expect(within(picker).getByRole("radio", { name: "Anchor" })).toBeChecked();
      await userEvent.click(within(picker).getByRole("radio", { name: "Pink" }));
      expect(update).not.toHaveBeenCalled();
      await userEvent.click(within(picker).getByRole("button", { name: "Save" }));
      expect(update).toHaveBeenCalledWith("p1", { color: "pink" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(button.querySelector("[data-project-color]")).toHaveAttribute("data-project-color", "pink");
      // The heading still names only the project.
      expect(screen.getByRole("heading", { level: 3 })).toHaveAccessibleName("flux");
      await userEvent.click(button);
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(button).toHaveFocus();
      update.mockRestore();
    });

    it("draws the small picker for a row", () => {
      show([], 0, "row");
      const button = screen.getByRole("button", { name: "Color and icon of flux" });
      expect(button.parentElement).toHaveAttribute("data-size", "sm");
    });
  });

  describe("the grip", () => {
    it("is a button named for the project, with the title and the keys line, before the name", () => {
      const onPointerDown = vi.fn();
      const onKeyDown = vi.fn();
      show([], 0, undefined, { describedBy: "help", onPointerDown, onKeyDown, lifted: false });
      const grip = screen.getByRole("button", { name: "Move flux" });
      expect(grip.getAttribute("type")).toBe("button");
      expect(grip.getAttribute("title")).toBe("Drag to change the order of projects");
      expect(grip.getAttribute("aria-describedby")).toBe("help");
      expect(grip.hasAttribute("data-lifted")).toBe(false);
      expect(grip.querySelector("svg")?.getAttribute("data-icon")).toBe("controls.reorder");
      expect(grip.compareDocumentPosition(screen.getByRole("heading", { level: 3 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fireEvent.pointerDown(grip);
      fireEvent.keyDown(grip, { key: " " });
      expect(onPointerDown).toHaveBeenCalledTimes(1);
      expect(onKeyDown).toHaveBeenCalledTimes(1);
      // Chat and Ideas stay as they were.
      expect(screen.getByRole("link", { name: "Chat" }).getAttribute("href")).toBe("/projects/p1/chat");
      expect(screen.getByRole("link", { name: "Ideas" }).getAttribute("href")).toBe("/projects/p1/ideas");
    });

    it("stays shown while its project is lifted", () => {
      show([], 0, undefined, { describedBy: "help", lifted: true });
      expect(screen.getByRole("button", { name: "Move flux" }).hasAttribute("data-lifted")).toBe(true);
    });

    it("isn't there without a grip", () => {
      show();
      expect(screen.queryByRole("button", { name: "Move flux" })).toBeNull();
    });

    it("sits in the gutter, transparent until hovered, focused or lifted", () => {
      const source = css("/HomeProjectHeading.module.css");
      const grip = rule(source, ".grip");
      expect(grip).toContain("position: absolute");
      expect(grip).toContain("right: 100%");
      expect(grip).toContain("width: var(--reorder-grip-width)");
      expect(grip).toContain("opacity: 0");
      expect(source.replaceAll("\r\n", "\n")).toContain(".heading:hover .grip,\n.grip:focus-visible,\n.grip[data-lifted] {\n  opacity: 1;");
      expect(rule(source, ".heading")).toContain("position: relative");
    });
  });

  describe("CSS", () => {
    const source = css("/HomeProjectHeading.module.css");

    it("sets the heading's name in the heading face, over the tile titles, in the text color, taking the free width", () => {
      // The font sits on the title around the mark and the name, so the mark's 1lh is the name's line.
      const name = rule(source, ".title");
      expect(name).toContain("font-family: var(--font-head)");
      expect(name).toContain("font-size: var(--text-lg)");
      expect(name).toContain("font-weight: var(--weight-head)");
      expect(name).toContain("line-height: var(--leading-tight)");
      expect(name).toContain("color: var(--color-text)");
      expect(name).toContain("flex: 1");
      expect(name).toContain("min-width: 0");
      expect(source).not.toContain(".dot");
    });

    it("drops Chat and Ideas under a name too long for the line, and never breaks a name mid-word for them", () => {
      expect(rule(source, ".heading")).toContain("flex-wrap: wrap");
      expect(rule(source, ".title")).toContain("flex: 1 1 auto");
      const name = rule(source, ".name");
      expect(name).toContain("overflow-wrap: break-word");
      expect(name).not.toContain("overflow-wrap: anywhere");
      // The mark's button stands in a MarkSlot, which centres the mark on the name's first line.
      show();
      expect(screen.getByRole("button", { name: "Color and icon of flux" }).closest("[data-mark-slot]")).not.toBeNull();
    });

    it("sets a row's name at the UI's size, semibold, as before", () => {
      const row = rule(source, '.title[data-size="row"]');
      expect(row).toContain("font-family: var(--font-ui)");
      expect(row).toContain("font-size: var(--text-md)");
      expect(row).toContain("font-weight: var(--weight-semibold)");
    });

    it("draws Chat and Ideas as small secondary links, and Chat in the needs-you colors while it asks", () => {
      show([chat("c1", "asking")], 2);
      for (const name of ["Chat, a question waits", "Ideas, 2"]) {
        const link = screen.getByRole("link", { name });
        // Button's small secondary look: a 24px control on a wash of the ink, with no edge (ui/Button.module.css).
        expect(link.getAttribute("data-size"), name).toBe("sm");
        expect(link.getAttribute("data-variant"), name).toBe("secondary");
      }
      // The asking form: the needs-you tint, with the hand in front of the words (ui/Button, data-asking).
      expect(screen.getByRole("link", { name: "Chat, a question waits" }).getAttribute("data-asking")).toBe("true");
      expect(screen.getByRole("link", { name: "Ideas, 2" }).hasAttribute("data-asking")).toBe(false);
      const button = css("/ui/Button.module.css");
      expect(rule(button, ".button[data-asking]:hover")).toContain("background: var(--color-needs-you-bg)");
      expect(rule(button, ".button[data-asking]:hover")).toContain("color: var(--color-needs-you-text)");
      expect(rule(button, ".button")).toContain("background: var(--color-button-bg)");
      expect(rule(button, ".button")).toContain("border: var(--border-width) solid transparent");
    });

    it("sets the Ideas count in mono, muted, with tabular figures", () => {
      const count = rule(source, ".count");
      expect(count).toContain("font-family: var(--font-mono)");
      expect(count).toContain("color: var(--color-text-muted)");
      expect(count).toContain("font-size: var(--text-xs)");
      expect(count).toContain("font-variant-numeric: tabular-nums");
    });
  });
});

describe("HomeProjectHeading's fold toggle", () => {
  it("sits after Ideas as a button with aria-expanded and the chevron, named Fold or Unfold and the project", async () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <HomeProjectHeading project={flux} chats={[]} ideas={2} fold={{ folded: false, onToggle, controls: "cards-p1" }} />
      </MemoryRouter>,
    );
    const fold = screen.getByRole("button", { name: "Fold flux" });
    expect(fold).toHaveAttribute("aria-expanded", "true");
    expect(fold).toHaveAttribute("aria-controls", "cards-p1");
    expect(fold.querySelector('svg[data-icon="controls.fold"]')).not.toBeNull();
    const ideas = screen.getByRole("link", { name: "Ideas, 2" });
    expect(ideas.nextElementSibling).toBe(fold);
    expect(ideas.parentElement).toBe(fold.parentElement);
    await userEvent.click(fold);
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(
      <MemoryRouter>
        <HomeProjectHeading project={flux} chats={[]} ideas={2} fold={{ folded: true, onToggle }} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Unfold flux" })).toHaveAttribute("aria-expanded", "false");
  });

  it("isn't there without a fold", () => {
    render(
      <MemoryRouter>
        <HomeProjectHeading project={flux} chats={[]} ideas={0} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: /Fold|Unfold/ })).toBeNull();
  });

  it("turns the chevron to point right while folded, and is a 44px square on a phone", () => {
    const source = Object.entries(
      import.meta.glob<string>("./HomeProjectHeading.module.css", { query: "?raw", import: "default", eager: true }),
    )[0]![1];
    expect(source).toMatch(/\.fold\[aria-expanded="false"\] svg \{\s*transform: rotate\(-90deg\);/);
    const phone = source.slice(source.indexOf("@media (max-width: 40rem)"));
    expect(phone).toContain("width: var(--target-touch)");
  });
});

// docs/changelog/2027-01-02-project-page.md
describe("the way to the project's page", () => {
  const at = (path: string, plain: boolean) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <HomeProjectHeading project={flux} chats={[]} ideas={0} plain={plain} />
      </MemoryRouter>,
    );

  it("is the name, and on Home the mark stays the picker's button", () => {
    at("/", false);
    const link = screen.getByRole("link", { name: "flux" });
    expect(link).toHaveAttribute("href", "/projects/p1");
    expect(link.closest("h3")).not.toBeNull();
    expect(link.contains(screen.getByRole("button", { name: "Color and icon of flux" }))).toBe(false);
  });

  it("is the mark and the name in the rail, and says when that page is open, not when the project's Ideas are", () => {
    const { unmount } = at("/projects/p1", true);
    const link = screen.getByRole("link", { name: "flux" });
    expect(link.querySelector("svg")).toHaveAttribute("data-icon", "projects.anchor");
    expect(link).toHaveAttribute("aria-current", "page");
    unmount();
    at("/projects/p1/ideas", true);
    expect(screen.getByRole("link", { name: "flux" })).not.toHaveAttribute("aria-current");
  });
});
