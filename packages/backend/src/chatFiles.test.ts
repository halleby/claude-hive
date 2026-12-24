// A project chat's scratch folder in its turns: what a reply made, the list, deleting, and serving the files over HTTP
// (docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { splitImages, type CardSummary, type ChatItem, type HiveEvent } from "@hive/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectChats } from "./chats";
import { SCRATCH_LOOK_MS } from "./chats/scratch";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import { ImageStore } from "./images/store";
import { startHarness, type Harness } from "./remote/harness";
import { FakeRunner } from "./testing";

type Message = Extract<ChatItem, { kind: "message" }>;

describe("a project chat's files", () => {
  let root: string;
  let filesDir: string;
  let db: HiveDb;
  let runner: FakeRunner;
  let chats: ProjectChats;
  let events: HiveEvent[];
  const make = () => {
    const hub = new EventHub();
    hub.subscribe((e) => events.push(e));
    return new ProjectChats({
      db, hub, runner, log: () => {}, filesDir,
      role: (name) => ({ name, model: "opus", kind: "conversation", instructions: `You are ${name}.` }),
    });
  };
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "hive-chat-files-"));
    filesDir = join(root, "chats");
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p1", name: "flux", path: root, trustWarning: false, color: "blue", icon: "anchor", notify: true });
    runner = new FakeRunner();
    events = [];
    chats = make();
  });
  afterEach(() => {
    vi.useRealTimers();
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  const write = (id: string, path: string, text = "x") => {
    mkdirSync(join(filesDir, id, path, ".."), { recursive: true });
    writeFileSync(join(filesDir, id, path), text);
  };
  const messages = (id: string) => chats.detail(id).chat.filter((item): item is Message => item.kind === "message");
  const fileEvents = () => events.filter((e) => e.type === "projectChat.files").length;

  it("names the folder to the session, and lets its file tools write only there", () => {
    const { id } = chats.create("p1", "Draw the board.");
    const { request } = runner.last;
    expect(existsSync(join(filesDir, id))).toBe(true);
    expect(request.writesOnlyIn).toBe(join(filesDir, id));
    expect(request.extraInstructions).toContain(`# Your scratch folder\n\n${join(filesDir, id)}\n`);
  });

  it("puts what a turn made or changed on its last reply, and not what it left alone", async () => {
    const { id } = chats.create("p1", "Draw the board.");
    write(id, "old.svg");
    write(id, "same.txt");
    runner.last.handlers.onTextBlock("Here it is.");
    await runner.last.end();
    expect(messages(id).at(-1)).toMatchObject({ text: "Here it is.", files: ["old.svg", "same.txt"] });

    chats.send(id, "Bigger.");
    runner.last.handlers.onTextBlock("Working on it.");
    write(id, "old.svg", "bigger");
    write(id, "pages/new.html");
    runner.last.handlers.onTextBlock("Done.");
    const before = fileEvents();
    await runner.last.end();
    expect(messages(id).slice(-2)).toMatchObject([{ text: "Working on it." }, { text: "Done.", files: ["old.svg", "pages/new.html"] }]);
    expect(messages(id).at(-2)!.files).toBeUndefined();
    expect(fileEvents()).toBe(before + 1);
  });

  it("gives files a line of their own when the turn wrote nothing, also a stopped or failed one", async () => {
    const { id } = chats.create("p1", "Draw the board.");
    write(id, "half.svg");
    await runner.last.end({ kind: "error", message: "It broke." });
    expect(messages(id).at(-1)).toMatchObject({ from: "hive", text: "Made or changed 1 file.", files: ["half.svg"] });
  });

  it("says which of a reply's files are gone", async () => {
    const { id } = chats.create("p1", "Draw the board.");
    write(id, "a.svg");
    write(id, "b.svg");
    runner.last.handlers.onTextBlock("Two.");
    await runner.last.end();
    expect(messages(id).at(-1)!.filesGone).toBeUndefined();
    rmSync(join(filesDir, id, "a.svg"));
    expect(messages(id).at(-1)).toMatchObject({ files: ["a.svg", "b.svg"], filesGone: ["a.svg"] });
    expect(chats.files(id)).toMatchObject({ files: [{ path: "b.svg", bytes: 1 }], more: 0, stopped: false });
  });

  it("tells the page while the turn works, only when the folder changed", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { id } = chats.create("p1", "Draw the board.");
    const { handlers } = runner.last;
    handlers.onMessage();
    vi.advanceTimersByTime(SCRATCH_LOOK_MS);
    expect(fileEvents()).toBe(0);
    write(id, "a.svg");
    handlers.onMessage();
    handlers.onMessage();
    vi.advanceTimersByTime(SCRATCH_LOOK_MS);
    expect(fileEvents()).toBe(1);
  });

  it("gives a draft turn no folder, and refuses it any write", async () => {
    const { id } = chats.create("p1", "Draw the board.");
    runner.last.handlers.onTextBlock("Here.");
    await runner.last.end();
    chats.draft(id);
    expect(runner.last.request.writesOnlyIn).toBeNull();
    expect(runner.last.request.extraInstructions ?? "").not.toContain("scratch");
  });

  it("deletes the folder with the chat, and again when its turn wrote after that", async () => {
    const { id } = chats.create("p1", "Draw the board.");
    const { id: other } = chats.create("p1", "Another.");
    write(id, "a.svg");
    write(other, "b.svg");
    const turn = runner.turns.find((t) => t.request.writesOnlyIn === join(filesDir, id))!;
    chats.delete(id);
    expect(existsSync(join(filesDir, id))).toBe(false);
    write(id, "late.svg");
    await turn.end();
    expect(readdirSync(filesDir)).toEqual([other]);
  });

  it("finishes at the next start a removal that something held up, and touches no other folder", () => {
    write("held", "a.svg");
    writeFileSync(join(filesDir, "held.gone"), "");
    writeFileSync(join(filesDir, "done.gone"), "");
    write("of-another-hive", "keep.svg");
    make();
    expect(readdirSync(filesDir)).toEqual(["of-another-hive"]);
  });

  it("makes no files without a folder for them", () => {
    chats = new ProjectChats({
      db, hub: new EventHub(), runner, log: () => {},
      role: (name) => ({ name, model: "opus", kind: "conversation", instructions: "" }),
    });
    const { id } = chats.create("p1", "Hi.");
    expect(runner.last.request.writesOnlyIn).toBeNull();
    expect(chats.files(id)).toEqual({ files: [], more: 0, stopped: false });
    expect(chats.file(id, "a.svg")).toBeNull();
  });

  it("keeps a chat's rows readable when a file's time goes back", async () => {
    const { id } = chats.create("p1", "Draw the board.");
    write(id, "a.svg");
    utimesSync(join(filesDir, id, "a.svg"), new Date(0), new Date(0));
    await runner.last.end();
    expect(messages(id).at(-1)!.files).toEqual(["a.svg"]);
  });
});

describe("a picture of the chat's folder in an idea", () => {
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  let root: string;
  let db: HiveDb;
  let runner: FakeRunner;
  let images: ImageStore;
  let drawn: Buffer[];
  let added: string[];
  let id: string;
  const tools = () => runner.last.request.hiveTools!;
  const imagesIn = (text: string) => splitImages(text).ids.map((image) => images.read(image)!.bytes);
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "hive-chat-pictures-"));
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p1", name: "flux", path: root, trustWarning: false, color: "blue", icon: "anchor", notify: true });
    runner = new FakeRunner();
    images = new ImageStore({ db, dir: join(root, "images") });
    drawn = [];
    added = [];
    const none = async () => "";
    const chats = new ProjectChats({
      db, hub: new EventHub(), runner, log: () => {}, filesDir: join(root, "chats"), images,
      role: (name) => ({ name, model: "opus", kind: "conversation", instructions: "" }),
      addIdea: (_chat, title, text) => {
        added.push(text);
        return { title, projectId: "p1", waitsFor: [] } as unknown as CardSummary;
      },
      tools: () => ({
        listCards: none, readCard: none, startIdea: none, editIdea: none,
        addPhases: async ({ phases }) => {
          added.push(...phases.map((phase) => phase.text));
          return "Added.";
        },
      }),
      drawSvg: async (svg) => {
        if (svg.toString() === "bad") throw new Error("no");
        drawn.push(svg);
        return PNG;
      },
    });
    id = chats.create("p1", "Draw the board.").id;
    const dir = join(root, "chats", id);
    writeFileSync(join(dir, "board.png"), PNG);
    writeFileSync(join(dir, "board.svg"), "<svg/>");
    writeFileSync(join(dir, "bad.svg"), "bad");
    writeFileSync(join(dir, "fake.png"), "not a picture");
    writeFileSync(join(root, "chats", "outside.png"), PNG);
  });
  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("stores the picture for the idea, an SVG as the PNG drawn from it", async () => {
    expect(await tools().addIdea!({ title: "Lanes", text: "Show them.", images: ["board.png", "board.svg"] })).toContain("Added the idea");
    expect(splitImages(added[0]!).words).toBe("Show them.");
    expect(imagesIn(added[0]!)).toEqual([PNG, PNG]);
    expect(drawn.map(String)).toEqual(["<svg/>"]);
    await tools().addPhases!({ phases: [{ title: "1", text: "One.", images: ["board.png"] }, { title: "2", text: "Two." }] });
    expect(imagesIn(added[1]!)).toEqual([PNG]);
    expect(added[2]).toBe("Two.");
  });

  it("adds nothing for a picture that isn't in the folder, isn't one, or can't be drawn", async () => {
    const add = (path: string) => tools().addIdea!({ title: "Lanes", text: "Show them.", images: [path] });
    for (const path of ["none.png", "../outside.png", "..\\outside.png", join(root, "chats", "outside.png")]) {
      expect(await add(path)).toBe(`Not added: There's no picture ${path} in your scratch folder.`);
    }
    expect(await add("fake.png")).toMatch(/^Not added: Only PNG/);
    expect(await add("bad.svg")).toMatch(/^Not added: bad.svg couldn't be drawn/);
    expect(added).toEqual([]);
  });
});

describe("serving a project chat's files", () => {
  let h: Harness;
  let id: string;
  beforeEach(async () => {
    h = await startHarness({ remoteOn: true });
    id = h.chats.create(h.db.listProjects()[0]!.id, "Draw the board.").id;
    const dir = join(h.filesDir, id);
    writeFileSync(join(dir, "page.html"), "<h1>v1</h1>");
    writeFileSync(join(dir, ".env"), "SECRET=1");
    writeFileSync(join(h.filesDir, "outside.txt"), "outside");
  });
  afterEach(() => h.close());

  it("sends a file sandboxed and never cached, and a 404 for anything else", async () => {
    const r = await h.local("GET", `/api/chats/${id}/files/page.html`);
    expect(r.status).toBe(200);
    expect(r.headers["content-security-policy"]).toBe("sandbox allow-scripts allow-forms allow-popups allow-modals");
    expect(r.headers["cache-control"]).toBe("no-store");
    expect((await h.local("GET", `/api/chats/${id}/files`)).body.files).toMatchObject([{ path: "page.html" }]);
    for (const path of [".env", "%2E%2E/outside.txt", "none.html", "page.html%3A%3A$DATA", "..%5Coutside.txt"]) {
      expect((await h.local("GET", `/api/chats/${id}/files/${path}`)).status, path).toBe(404);
    }
    expect((await h.local("GET", "/api/chats/nope/files/page.html")).status).toBe(404);
  });

  it("lets a sandboxed page read its own files, and nothing else of the hive", async () => {
    const asPage = { origin: "null", "sec-fetch-site": "cross-site" };
    expect((await h.local("GET", `/api/chats/${id}/files/page.html`, { headers: asPage })).status).toBe(200);
    for (const path of [`/api/chats/${id}`, `/api/chats/${id}/files`, "/api/board"]) {
      expect((await h.local("GET", path, { headers: asPage })).status, path).toBe(403);
    }
    expect((await h.local("GET", `/api/chats/${id}/files/page.html`, { headers: { origin: "https://example.com" } })).status).toBe(403);
    expect((await h.local("POST", `/api/chats/${id}/files/page.html`, { headers: asPage, json: {} })).status).toBe(403);
  });

  it("gives a paired phone's sandboxed page its files under the phone's key, and nobody else", async () => {
    const { cookie, mockupKey } = await h.pairPhone();
    const keyed = `/api/m/${mockupKey}/chats/${id}/files`;
    expect((await h.phone("GET", `${keyed}/page.html`, { headers: { origin: "null" } })).status).toBe(200);
    expect((await h.phone("GET", `/api/chats/${id}/files/page.html`, { cookie })).status).toBe(200);
    expect((await h.phone("GET", `/api/chats/${id}/files/page.html`)).status).toBe(401);
    expect((await h.phone("GET", `/api/m/wrong/chats/${id}/files/page.html`)).status).toBe(401);
    expect((await h.phone("GET", `/api/m/${mockupKey}/chats/${id}`)).status).toBe(401);
    expect((await h.local("GET", `/api/m/wrong/chats/${id}/files/page.html`)).status).toBe(404);
  });
});
