// A project chat's files on the page (docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md).
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FILES_PER_REPLY, type ChatItem, type HiveEvent, type ScratchFiles } from "@hive/shared";
import { api, setMockupKey } from "../api/client";
import * as events from "../api/events";
import { ChatFiles, ChatPicturePicker, fileSize } from "./ChatFiles";
import { ChatLog } from "./ChatLog";
import { stubDialog } from "./imageTestUtils";
import { ProjectChatList } from "./ProjectChatList";
import { useChatFiles } from "./useChatFiles";
import type { ImageTrayState } from "./useImageTray";

const at = "2026-12-24T10:00:00.000Z";
const listing = (paths: string[], extra: Partial<ScratchFiles> = {}): ScratchFiles => ({
  files: paths.map((path) => ({ path, bytes: 1234, modifiedAt: at })), more: 0, stopped: false, ...extra,
});
const reply = (over: Partial<Extract<ChatItem, { kind: "message" }>>): ChatItem =>
  ({ kind: "message", id: "e1", at, from: "project-chat", text: "Here it is.", ...over }) as ChatItem;
const log = (items: ChatItem[]) => render(
  <MemoryRouter>
    <ChatLog items={items} streaming="" streamingFrom="project-chat" activity={null} turnRunning={false} pending={null} onError={() => {}} chatId="ch1" />
  </MemoryRouter>,
);

beforeEach(stubDialog);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setMockupKey(null);
});

describe("a reply's files", () => {
  it("shows pictures that open full size, other files as links in a tab, and strikes out what is gone", async () => {
    log([reply({ files: ["board.svg", "old.png", "pages/a b.html"], filesGone: ["old.png"] })]);
    const link = screen.getByRole("link", { name: "pages/a b.html" });
    expect(link).toHaveAttribute("href", "/api/chats/ch1/files/pages/a%20b.html");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener");
    expect(screen.queryByRole("link", { name: /old/ })).toBeNull();
    expect(screen.getByText("old.png").tagName).toBe("S");
    expect(screen.queryByRole("button", { name: "Open old.png" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Open board.svg" }));
    const viewer = screen.getByRole("dialog");
    expect(within(viewer).getByRole("img")).toHaveAttribute("src", "/api/chats/ch1/files/board.svg?v=e1");
    expect(within(viewer).getByText("board.svg")).toBeInTheDocument();
    await userEvent.click(within(viewer).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("puts the files of a turn with no words under the hive's own line, and cuts a long list", () => {
    const files = Array.from({ length: FILES_PER_REPLY + 3 }, (_, i) => `f${i}.txt`);
    log([reply({ from: "hive", text: "Made or changed 23 files.", files })]);
    expect(screen.getAllByRole("link")).toHaveLength(FILES_PER_REPLY);
    expect(screen.getByText("and 3 more")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Files" }).closest('[data-from="hive"]')).toBeNull();
  });

  it("opens under the phone's key, so a page there reads its own files", () => {
    setMockupKey("k1");
    log([reply({ files: ["page.html"] })]);
    expect(screen.getByRole("link", { name: "page.html" })).toHaveAttribute("href", "/api/m/k1/chats/ch1/files/page.html");
  });
});

describe("the Files list", () => {
  it("shows the folder's pictures and files with their sizes, and nothing while it's empty", () => {
    const { rerender, container } = render(<ChatFiles chatId="ch1" listing={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ChatFiles chatId="ch1" listing={listing([])} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ChatFiles chatId="ch1" listing={listing(["a.png", "b.csv"], { more: 1500, stopped: true })} />);
    expect(screen.getByRole("heading", { name: "Files" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open a.png" }).querySelector("img")).toHaveAttribute(
      "src", `/api/chats/ch1/files/a.png?v=${encodeURIComponent(at)}`);
    expect(screen.getByRole("link", { name: "b.csv" })).toBeInTheDocument();
    expect(screen.getByText("1.2 KB")).toBeInTheDocument();
    expect(screen.getByText("and 1,500+ more")).toBeInTheDocument();
  });

  it("is one closed row on a stacked page", async () => {
    vi.stubGlobal("matchMedia", (media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} }));
    render(<ChatFiles chatId="ch1" listing={listing(["a.png", "b.csv"])} />);
    const row = screen.getByRole("button", { name: /^Files/ });
    expect(row).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link")).toBeNull();
    await userEvent.click(row);
    expect(screen.getByRole("link", { name: "b.csv" })).toBeInTheDocument();
  });

  it("fetches again when this chat's folder changes, and not for another chat's", async () => {
    let send: (event: HiveEvent) => void = () => {};
    vi.spyOn(events, "subscribe").mockImplementation((fn) => {
      send = fn;
      return () => {};
    });
    vi.spyOn(events, "onStreamOpen").mockReturnValue(() => {});
    const fetched = vi.spyOn(api, "chatFiles").mockResolvedValueOnce(listing([])).mockResolvedValueOnce(listing(["a.csv"]));
    function Probe() {
      return <ChatFiles chatId="ch1" listing={useChatFiles("ch1")} />;
    }
    render(<Probe />);
    await waitFor(() => expect(fetched).toHaveBeenCalledTimes(1));
    act(() => send({ type: "projectChat.files", chatId: "ch2" }));
    expect(fetched).toHaveBeenCalledTimes(1);
    act(() => send({ type: "projectChat.files", chatId: "ch1" }));
    expect(await screen.findByRole("link", { name: "a.csv" })).toBeInTheDocument();
  });

  it("says a size as people read it", () => {
    expect([812, 1000, 1234, 9960, 999_600, 34_000_000, 5e12].map(fileSize)).toEqual(
      ["812 B", "1.0 KB", "1.2 KB", "10 KB", "1.0 MB", "34 MB", "5000 GB"]);
  });
});

describe("Chat's files in an idea form", () => {
  const tray = (add = vi.fn()) => ({ add }) as unknown as ImageTrayState & { add: typeof add };

  it("isn't there without a picture in the folder", () => {
    const { container } = render(<ChatPicturePicker chatId="ch1" listing={listing(["a.csv"])} tray={tray()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("adds a picture to the idea's images at a press, and closes on Esc", async () => {
    const fetched = vi.fn(async () => new Response(new Blob(["x"], { type: "image/png" })));
    vi.stubGlobal("fetch", fetched);
    const box = tray();
    render(<ChatPicturePicker chatId="ch1" listing={listing(["shots/a.png", "b.csv"])} tray={box} />);
    const opener = screen.getByRole("button", { name: "Chat's files" });
    expect(screen.queryByRole("button", { name: "Add shots/a.png" })).toBeNull();
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("button", { name: "Add shots/a.png" }));
    await waitFor(() => expect(box.add).toHaveBeenCalledTimes(1));
    expect((box.add.mock.calls[0]![0] as File[]).map((f) => f.name)).toEqual(["a.png"]);
    expect(opener.closest("[data-takes-escape]")).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(opener).toHaveAttribute("aria-expanded", "false");
    expect(opener.closest("[data-takes-escape]")).toBeNull();
  });

  it("says when a picture can't be read", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 404 }));
    const box = tray();
    render(<ChatPicturePicker chatId="ch1" listing={listing(["a.png"])} tray={box} />);
    await userEvent.click(screen.getByRole("button", { name: "Chat's files" }));
    await userEvent.click(screen.getByRole("button", { name: "Add a.png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not read a.png.");
    expect(box.add).not.toHaveBeenCalled();
  });
});

describe("Delete on a chat with files", () => {
  it("says how many files go with it", async () => {
    vi.spyOn(api, "chatFiles").mockResolvedValue(listing(["a.csv", "b.csv"]));
    const chat = { id: "ch1", projectId: "p1", title: "Boards", state: "idle", updatedAt: at } as never;
    render(
      <MemoryRouter>
        <ProjectChatList projectId="p1" chats={[chat]} currentId={undefined} onDeleted={() => {}} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete Boards" }));
    expect(await screen.findByText("Delete this chat? Ideas made from it keep their copy. Its 2 files are deleted too.")).toBeInTheDocument();
  });
});
