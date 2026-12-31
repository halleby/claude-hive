// Project chats: the tables, the turn loop, Make it an idea, and the card made from a chat
// (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md).
import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { COMMAND_WITHOUT_IMAGES, type HiveEvent } from "@hive/shared";
import { ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { answerAsMessage, chatAsMessage, chatResult, Hive, resetWhen, talkResult } from "./hive";
import { HIVE_TOOLS } from "./sessions/hiveTools";
import type { Effort, TurnOutcome } from "./sessions/types";
import { LimitHold, type Schedule } from "./usage/limitHold";
import { IDEA_DRAFT_SCHEMA } from "./spec/reports";
import { FakeProbe, FakeRunner, makeRepo, settle, waitFor, type FakeTurn, type TempRepo } from "./testing";

const INSTRUCTIONS: Record<string, string> = {
  "project-chat": "Be the project's chat.",
  "idea-draft": "Draft one idea from this chat.",
  "product-owner": "Be a product owner.",
};
/** Role name → the effort its file sets, for the tests that give one. */
const efforts: Record<string, Effort> = {};
const role = (name: string) => ({
  name, model: "opus", kind: "conversation", instructions: INSTRUCTIONS[name] ?? "", ...(efforts[name] ? { effort: efforts[name] } : {}),
});

const question = {
  questions: [{
    question: "Which part should I explain?", header: "Part", multiSelect: false,
    options: [{ label: "Moves", description: "board/moves.ts" }, { label: "Sessions", description: "the runner" }],
  }],
};
const signal = () => new AbortController().signal;

describe("project chats", () => {
  let db: HiveDb;
  let hub: EventHub;
  let runner: FakeRunner;
  let chats: ProjectChats;
  let hive: Hive;
  let events: HiveEvent[];
  let repos: TempRepo[];
  let projectId: string;
  let projectPath: string;

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    hub = new EventHub();
    runner = new FakeRunner();
    events = [];
    hub.subscribe((e) => events.push(e));
    chats = new ProjectChats({ db, hub, runner, role, log: () => {} });
    hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: "/nonexistent", chats });
    repos = [makeRepo()];
    await hive.addProject(repos[0]!.root);
    projectId = hive.board().projects[0]!.id;
    projectPath = realpathSync(repos[0]!.root);
  });
  afterEach(() => {
    repos.forEach((r) => r.cleanup());
    db.close();
  });

  /** A new chat whose first turn replied and ended. */
  async function chatWithReply(text = "How does a card move from Build to Check? I'm curious.", reply = "Through board/moves.ts.") {
    const { id } = chats.create(projectId, text);
    const turn = runner.last;
    turn.handlers.onSessionCreated();
    turn.handlers.onTextBlock(reply);
    await turn.end();
    return { chatId: id, turn };
  }

  /** Starts a draft turn and ends it with `report`. */
  async function drafted(chatId: string, report: unknown = { status: "done", reason: null, title: "Show the move", text: "Say why a card moved." }) {
    chats.draft(chatId);
    const turn = runner.last;
    await turn.end({ kind: "ok", report });
    return turn;
  }

  const draftOf = (chatId: string) => chats.detail(chatId).draft;
  const stateOf = (chatId: string) => chats.detail(chatId).state;

  // docs/changelog/2026-12-31-effort-per-role.md
  it("runs a draft turn at the draft role's own effort, and a reply at the chat's", async () => {
    Object.assign(efforts, { "project-chat": "xhigh", "idea-draft": "medium", "phases-draft": "low" });
    try {
      const { chatId, turn } = await chatWithReply();
      expect(turn.request).not.toHaveProperty("effort"); // the role's own applies
      expect(turn.request.role.effort).toBe("xhigh");
      expect((await drafted(chatId)).request).toMatchObject({ effort: "medium", role: { name: "project-chat" } });
      const other = await chatWithReply();
      chats.draft(other.chatId, "phases");
      expect(runner.last.request.effort).toBe("low");
    } finally {
      for (const name of Object.keys(efforts)) delete efforts[name];
    }
  });

  // docs/changelog/2026-12-31-back-a-lane-before-sign-off.md
  it("closes a waiting question on Stop, whose abort comes before the turn's end", async () => {
    const { id } = chats.create(projectId, "Ask me.");
    const turn = runner.last;
    const abort = new AbortController();
    void turn.handlers.canUseTool("AskUserQuestion", question, abort.signal);
    await settle();
    expect(chats.detail(id).pending).not.toBeNull();
    abort.abort();
    await settle();
    await chats.stop(id);
    await turn.end();
    expect(chats.detail(id).pending).toBeNull();
    expect(events).toContainEqual({ type: "projectChat.pending", chatId: id, pending: null });
  });

  // docs/changelog/2026-12-23-command-list-with-slash.md
  describe("commands", () => {
    const yours = (chatId: string) =>
      chats.detail(chatId).chat.flatMap((i) => (i.kind === "message" && i.from === "you" ? [i.text] : []));
    const status = (f: () => unknown) => {
      try {
        f();
      } catch (error) {
        return { status: (error as { status?: number }).status, message: (error as Error).message };
      }
      throw new Error("Not refused");
    };

    it("hands a new chat's first command to the runner as typed, without the chat's wrapper", () => {
      const { id } = chats.create(projectId, "/context");
      expect(runner.last.request.message).toBe("/context");
      expect(yours(id)).toEqual(["/context"]);
    });

    it("still wraps a first message of words", () => {
      chats.create(projectId, "/Users/me/notes.md is where I keep it");
      expect(runner.last.request.message).toMatch(/^A chat about the project /);
    });

    it("queues a command sent while a turn runs, and runs it alone after it, then the words that followed", async () => {
      const { id } = chats.create(projectId, "Explain the board.");
      const first = runner.last;
      chats.send(id, "/compact");
      chats.send(id, "Then the lanes.");
      expect(first.pushed).toEqual([]);
      expect(yours(id)).toEqual(["Explain the board.", "/compact", "Then the lanes."]);
      await first.end();
      expect(runner.turns).toHaveLength(2);
      expect(runner.last.request.message).toBe("/compact");
      await runner.last.end();
      expect(runner.turns).toHaveLength(3);
      expect(runner.last.request.message).toBe("Then the lanes.");
    });

    for (const via of ["the reply box", "Chat about this"] as const) {
      it(`leaves a waiting question open for a command from ${via}, and runs it once the answered turn ends`, async () => {
        const { id } = chats.create(projectId, "Ask me.");
        const turn = runner.last;
        const decision = turn.handlers.canUseTool("AskUserQuestion", question, signal());
        await settle();
        const pending = chats.detail(id).pending!;
        if (via === "the reply box") chats.send(id, "/context");
        else chats.answer(id, { itemId: pending.id, chat: "/context" });
        expect(chats.detail(id).pending?.id).toBe(pending.id);
        expect(chats.detail(id).chat.some((i) => i.kind === "message" && i.text.startsWith("Not answered"))).toBe(false);
        expect(yours(id).at(-1)).toBe("/context");
        expect(turn.pushed).toEqual([]);

        chats.answer(id, { itemId: pending.id, answers: { "Which part should I explain?": "Moves" } });
        await expect(decision).resolves.toMatchObject({ behavior: "allow" });
        await turn.end();
        expect(runner.turns).toHaveLength(2);
        expect(runner.last.request.message).toBe("/context");
      });
    }

    it("refuses /hive:, a refused command and a command with images in create and send, writing nothing", async () => {
      const marker = `[[image:${randomUUID()}]]`;
      const before = db.listChats(projectId).length;
      expect(status(() => chats.create(projectId, "/hive:idea"))).toEqual({
        status: 400, message: "/hive:idea is one of the hive's actions: pick it from the list / opens.",
      });
      expect(status(() => chats.create(projectId, "/clear"))).toEqual({ status: 400, message: "/clear would end this chat's session." });
      expect(status(() => chats.create(projectId, `/context ${marker}`))).toEqual({ status: 400, message: COMMAND_WITHOUT_IMAGES });
      expect(db.listChats(projectId)).toHaveLength(before);

      const { chatId } = await chatWithReply();
      const lines = chats.detail(chatId).chat.length;
      expect(status(() => chats.send(chatId, "/hive:phases"))).toMatchObject({ status: 400 });
      expect(status(() => chats.send(chatId, "/settings"))).toEqual({
        status: 400, message: "/settings would change your settings for every session.",
      });
      expect(status(() => chats.send(chatId, `/context\n\n${marker}`))).toEqual({ status: 400, message: COMMAND_WITHOUT_IMAGES });
      expect(chats.detail(chatId).chat).toHaveLength(lines);
      expect(runner.turns).toHaveLength(1);
    });

    it("refuses a refused command through Chat about this, leaving the question as it was", async () => {
      const { id } = chats.create(projectId, "Ask me.");
      void runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      const pending = chats.detail(id).pending!;
      expect(status(() => chats.answer(id, { itemId: pending.id, chat: "/resume" }))).toMatchObject({ status: 400 });
      expect(chats.detail(id).pending?.id).toBe(pending.id);
    });
  });


  describe("the database", () => {
    it("adds cards.chat_id and the chat tables to a database from before them", () => {
      const dir = mkdtempSync(join(tmpdir(), "hive-chats-"));
      const path = join(dir, "hive.db");
      try {
        new HiveDb(path).close();
        const raw = new Database(path);
        raw.exec("DROP TABLE chat_events; DROP TABLE chats; ALTER TABLE cards DROP COLUMN chat_id");
        raw.close();

        const reopened = new HiveDb(path);
        const columns = (reopened.db.prepare("PRAGMA table_info(cards)").all() as { name: string }[]).map((c) => c.name);
        expect(columns).toContain("chat_id");
        reopened.insertProject({ id: "p", name: "flux", path: "/flux", trustWarning: false, color: "blue", icon: "anchor", notify: true });
        reopened.insertChat({ id: "c", projectId: "p", title: "Hi", sessionId: "s" });
        reopened.addChatEvent("c", "chat", { from: "you", text: "Hi" }, "e1");
        expect(reopened.chatItems("c")).toHaveLength(1);
        reopened.close();
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("reads a chat's rows oldest first, and deletes the chat with its rows, unlinking its cards", () => {
      db.insertChat({ id: "c", projectId, title: "Hi", sessionId: "s" });
      db.addChatEvent("c", "chat", { from: "project-chat", text: "second" }, "e2", "2026-11-28T10:02:00.000Z");
      db.addChatEvent("c", "chat", { from: "you", text: "first" }, "e1", "2026-11-28T10:01:00.000Z");
      db.addChatEvent("c", "error", { message: "cut off" }, "e3", "2026-11-28T10:03:00.000Z");
      expect(db.chatItems("c")).toEqual([
        { kind: "message", id: "e1", at: "2026-11-28T10:01:00.000Z", from: "you", text: "first" },
        { kind: "message", id: "e2", at: "2026-11-28T10:02:00.000Z", from: "project-chat", text: "second" },
        { kind: "error", id: "e3", at: "2026-11-28T10:03:00.000Z", message: "cut off", actions: [] },
      ]);
      const card = hive.createCard(projectId, "Idea", "Text.", "c");
      expect(db.getCard(card.id)!.chatId).toBe("c");

      db.deleteChat("c");
      expect(db.getChat("c")).toBeUndefined();
      expect(db.chatItems("c")).toEqual([]);
      expect(db.getCard(card.id)!.chatId).toBeNull();
    });
  });

  describe("turns (Explore)", () => {
    it("titles a new chat from its first sentence and runs it in the project's own folder, with nothing extra", async () => {
      const summary = chats.create(projectId, "How does a card move from Build to Check? I'm curious.");
      expect(summary).toMatchObject({ projectId, title: "How does a card move from Build to Check?", state: "working" });
      const first = runner.last;
      expect(first.request).toMatchObject({ cwd: projectPath, resume: false, role: { name: "project-chat" } });
      expect(first.request.hiveTools).toBeUndefined();
      expect(first.request.outputFormat).toBeUndefined();
      expect(first.request.message).toBe(
        "A chat about the project repo. The person's message: How does a card move from Build to Check? I'm curious.");

      first.handlers.onSessionCreated();
      first.handlers.onTextDelta("Through");
      first.handlers.onTextBlock("Through board/moves.ts.");
      first.handlers.onActivity("reading src/board/moves.ts…");
      await first.end();
      expect(events).toContainEqual({ type: "projectChat.delta", chatId: summary.id, text: "Through" });
      expect(events).toContainEqual({ type: "projectChat.activity", chatId: summary.id, text: "reading src/board/moves.ts…" });
      const detail = chats.detail(summary.id);
      expect(detail.chat.map((c) => c.kind === "message" && [c.from, c.text])).toEqual([
        ["you", "How does a card move from Build to Check? I'm curious."],
        ["project-chat", "Through board/moves.ts."],
      ]);
      expect(detail).toMatchObject({ state: "idle", turnRunning: false, projectName: "repo" });
      expect(detail).not.toHaveProperty("ideas");

      chats.send(summary.id, "And back?");
      expect(runner.last).not.toBe(first);
      expect(runner.last.request).toMatchObject({ sessionId: first.request.sessionId, resume: true, message: "And back?" });
      expect(runner.last.request.outputFormat).toBeUndefined();
    });

    it("lists a project's chats newest first, and refuses an unknown project, chat or empty message", async () => {
      const { chatId: older } = await chatWithReply("One.");
      const { chatId: newer } = await chatWithReply("Two.");
      expect(chats.list(projectId)).toEqual({ projectName: "repo", chats: [expect.objectContaining({ id: newer }), expect.objectContaining({ id: older })] });
      await new Promise((resolve) => setTimeout(resolve, 5)); // a later millisecond than the newer chat's last row
      chats.send(older, "Back to this one.");
      expect(chats.list(projectId).chats.map((c) => c.id)).toEqual([older, newer]);

      expect(() => chats.list("nope")).toThrow(expect.objectContaining({ status: 404 }));
      expect(() => chats.create(projectId, "  ")).toThrow(expect.objectContaining({ status: 400 }));
      expect(() => chats.detail("nope")).toThrow(expect.objectContaining({ status: 404, message: "No such chat." }));
    });

    it("pushes a message sent mid-turn into it, and starts the next turn for one that missed an ending turn", async () => {
      const { id } = chats.create(projectId, "Hi.");
      const turn = runner.last;
      chats.send(id, "Also this.");
      expect(turn.pushed).toEqual(["Also this."]);

      turn.inputEnded = true;
      chats.send(id, "And this.");
      expect(runner.turns).toHaveLength(1);
      await turn.end();
      expect(runner.turns).toHaveLength(2);
      expect(runner.last.request.message).toBe("And this.");
    });

    it("cuts off a running chat at a restart without resuming it, and the next message resumes the same session", async () => {
      const { id } = chats.create(projectId, "Hi.");
      const first = runner.last;
      first.handlers.onSessionCreated();
      // The hive stops: a new ProjectChats on the same database.
      const after = new ProjectChats({ db, hub, runner, role, log: () => {} });
      after.recoverAfterRestart();
      expect(runner.turns).toHaveLength(1);
      const detail = after.detail(id);
      expect(detail.state).toBe("idle");
      expect(detail.chat.at(-1)).toMatchObject({
        kind: "error", message: "The last reply was cut off when the hive stopped. Send a message to carry on.", actions: [],
      });

      after.send(id, "Carry on.");
      expect(runner.last.request).toMatchObject({ sessionId: first.request.sessionId, resume: true, message: "Carry on." });
    });

    it("writes an error line with no actions for a turn that fails, and none for one you stopped", async () => {
      const { id } = chats.create(projectId, "Hi.");
      await runner.last.end({ kind: "error", message: "The session crashed." });
      expect(chats.detail(id).chat.at(-1)).toMatchObject({ kind: "error", message: "The session crashed.", actions: [] });

      chats.send(id, "Again.");
      await chats.stop(id);
      await settle();
      expect(chats.detail(id).chat.at(-1)).toMatchObject({ kind: "message", text: "Again." });
      expect(chats.detail(id).turnRunning).toBe(false);
    });
  });

  describe("unread replies (docs/changelog/2026-12-12-project-chat-unread-replies.md)", () => {
    const summaryOf = (chatId: string) => chats.list(projectId).chats.find((c) => c.id === chatId)!;

    it("marks a reply unread when its turn ends, until you read it, which says so once", async () => {
      const { chatId } = await chatWithReply();
      expect(summaryOf(chatId).unread).toBe(true);
      expect(events.filter((e) => e.type === "projectChat.updated").at(-1)).toMatchObject({ chat: { id: chatId, unread: true } });
      const before = events.length;
      chats.read(chatId);
      expect(summaryOf(chatId).unread).toBeUndefined();
      expect(events.slice(before)).toEqual([{ type: "projectChat.updated", chat: expect.not.objectContaining({ unread: true }) }]);
      chats.read(chatId);
      expect(events).toHaveLength(before + 1); // nothing unread: no event
    });

    it("isn't unread while the next turn runs, nor once you wrote, a turn you stopped or a draft ended", async () => {
      const { chatId } = await chatWithReply();
      chats.send(chatId, "And from Check to Try it?");
      expect(summaryOf(chatId).unread).toBeUndefined(); // working
      await chats.stop(chatId);
      await settle();
      expect(summaryOf(chatId).state).toBe("idle");
      expect(summaryOf(chatId).unread).toBeUndefined(); // you wrote after the last reply, and stopped this one
      await drafted(chatId);
      expect(summaryOf(chatId).unread).toBeUndefined();
    });

    it("marks a failed turn unread, as its error line is news", async () => {
      const { id } = chats.create(projectId, "Hi.");
      await runner.last.end({ kind: "error", message: "The session crashed." });
      expect(summaryOf(id).unread).toBe(true);
    });

    it("isn't unread while a question waits, and answering marks the reply before it read", async () => {
      const { chatId } = await chatWithReply();
      chats.send(chatId, "Ask me something.");
      const decision = runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      expect(summaryOf(chatId).state).toBe("asking");
      expect(summaryOf(chatId).unread).toBeUndefined();
      const itemId = chats.detail(chatId).pending!.id;
      chats.answer(chatId, { itemId, answers: { "Which part should I explain?": "Moves" } });
      await decision;
      expect(db.getChat(chatId)!.readAt).not.toBeNull();
    });

    it("refuses to read a chat that doesn't exist", () => {
      expect(() => chats.read("nope")).toThrow("No such chat.");
    });
  });

  describe("questions (The ●)", () => {
    it("puts a question on the chat and on Home, not on any card, and the answer goes back to the turn", async () => {
      const typed = hive.createCard(projectId, "A typed idea", "Some text.");
      const forYouBefore = hive.forYou();
      expect(forYouBefore.chats).toEqual([]);
      const { id } = chats.create(projectId, "Explain something.");
      const turn = runner.last;
      events.length = 0;

      const decision = turn.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      const detail = chats.detail(id);
      expect(detail.state).toBe("asking");
      expect(detail.pending).toMatchObject({ kind: "question", questions: [{ question: "Which part should I explain?" }] });
      expect(events).toContainEqual({ type: "projectChat.pending", chatId: id, pending: detail.pending });
      expect(events).toContainEqual({ type: "projectChat.updated", chat: expect.objectContaining({ id, state: "asking" }) });
      expect(events.filter((e) => !e.type.startsWith("projectChat."))).toEqual([]);
      // docs/changelog/2026-12-23-waiting-chats-on-home.md: an entry of its own, beside the cards'.
      const asked = db.getChat(id)!.pendingSince!;
      expect(hive.forYou()).toEqual({
        items: forYouBefore.items,
        chats: [{
          chat: { id, projectId, title: detail.title }, projectName: "repo",
          projectColor: hive.board().projects[0]!.color, projectIcon: hive.board().projects[0]!.icon,
          since: asked, text: "Which part should I explain?", pending: detail.pending,
        }],
      });
      expect(hive.card(typed.id).pending).toBeNull();
      expect(hive.board().chats).toContainEqual(expect.objectContaining({ id, state: "asking" }));

      chats.answer(id, { itemId: detail.pending!.id, answers: { "Which part should I explain?": "Moves" } });
      await expect(decision).resolves.toEqual({
        behavior: "allow", updatedInput: { ...question, answers: { "Which part should I explain?": "Moves" } },
      });
      expect(stateOf(id)).toBe("working");
      expect(chats.detail(id).pending).toBeNull();
      expect(chats.detail(id).chat.at(-1)).toMatchObject({ from: "you", text: "Moves" });
      expect(hive.forYou()).toEqual(forYouBefore);
      expect(db.getChat(id)!.pendingSince).toBeNull();
    });

    it("lists the chats that ask on Home by when they asked, not by their last message, and drops a deleted one", async () => {
      const first = chats.create(projectId, "One.").id;
      void runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      const second = chats.create(projectId, "Two.").id;
      void runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      const since = (id: string, at: string) => db.db.prepare("UPDATE chats SET pending_since = ? WHERE id = ?").run(at, id);
      since(first, "2026-12-01T10:00:00.000Z");
      since(second, "2026-12-01T11:00:00.000Z");
      db.updateChat(first, { updatedAt: "2026-12-02T10:00:00.000Z" });
      expect(hive.forYou().chats!.map((c) => c.chat.id)).toEqual([first, second]);
      // A question from before the hive kept the time reads the chat's last change.
      db.db.prepare("UPDATE chats SET pending_since = NULL WHERE id = ?").run(first);
      expect(hive.forYou().chats!.map((c) => [c.chat.id, c.since])).toEqual([
        [second, "2026-12-01T11:00:00.000Z"], [first, "2026-12-02T10:00:00.000Z"],
      ]);
      const gone = chats.delete(second);
      expect(hive.forYou().chats!.map((c) => c.chat.id)).toEqual([first]);
      await gone;
    });

    it("leaves Home at Chat about this's press", async () => {
      const { id } = chats.create(projectId, "Explain something.");
      void runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      expect(hive.forYou().chats).toHaveLength(1);
      chats.answer(id, { itemId: chats.detail(id).pending!.id, talk: true });
      expect(hive.forYou().chats).toEqual([]);
    });

    it("closes the question unanswered on Chat about this, and gives the turn your words with the talk wording", async () => {
      const { id } = chats.create(projectId, "Explain something.");
      const decision = runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      chats.answer(id, { itemId: chats.detail(id).pending!.id, chat: "  What's the difference?  " });
      const result = await decision;
      expect(result).toEqual({ behavior: "deny", message: chatResult("What's the difference?", "talk") });
      expect((result as { message: string }).message.startsWith("The person wants to clarify these questions")).toBe(true);
      expect(result).not.toHaveProperty("interrupt");
      expect(chats.detail(id).pending).toBeNull();
      expect(stateOf(id)).toBe("working");
      expect(chats.detail(id).chat.slice(-2)).toMatchObject([
        { from: "hive", text: "Not answered, to talk it over:\nWhich part should I explain?" },
        { from: "you", text: "What's the difference?" },
      ]);
    });

    // docs/changelog/2026-12-23-chat-about-this-closes-at-the-press.md
    it("closes the question at Chat about this's press, and tells the turn to say it listens and end", async () => {
      const { id } = chats.create(projectId, "Explain something.");
      const first = runner.last;
      const decision = first.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      const itemId = chats.detail(id).pending!.id;
      expect(() => chats.answer(id, { itemId: "stale", talk: true })).toThrow(expect.objectContaining({ status: 404 }));
      chats.answer(id, { itemId, talk: true });
      await expect(decision).resolves.toEqual({ behavior: "deny", message: talkResult() });
      expect(talkResult()).not.toContain("set_status"); // a project chat has none
      expect(chats.detail(id).pending).toBeNull();
      expect(chats.detail(id).chat.at(-1)).toMatchObject({ from: "hive", text: "Not answered, to talk it over:\nWhich part should I explain?" });
      expect(first.pushed).toEqual([]);
      await first.end();
      await settle();
      chats.send(id, "The sessions, please.");
      expect(runner.turns).toHaveLength(2);
      expect(runner.last.request.message).toBe("The sessions, please.");
    });

    it("closes a question whose turn is gone at the press, and starts no turn", async () => {
      const { id } = chats.create(projectId, "Explain something.");
      void runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      const after = new ProjectChats({ db, hub, runner, role, log: () => {} });
      after.recoverAfterRestart();
      after.answer(id, { itemId: after.detail(id).pending!.id, talk: true });
      expect(after.detail(id).pending).toBeNull();
      expect(runner.turns).toHaveLength(1);
    });

    it("talks a question over when you send a message while it waits", async () => {
      const { id } = chats.create(projectId, "Explain something.");
      const decision = runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      chats.send(id, "The sessions, please.");
      await expect(decision).resolves.toEqual({ behavior: "deny", message: chatResult("The sessions, please.", "talk") });
      const chat = chats.detail(id).chat;
      expect(chat.filter((c) => c.kind === "message" && c.from === "you" && c.text === "The sessions, please.")).toHaveLength(1);
      expect(chat.slice(-2)).toMatchObject([
        { from: "hive", text: "Not answered, to talk it over:\nWhich part should I explain?" },
        { from: "you", text: "The sessions, please." },
      ]);
      expect(runner.turns).toHaveLength(1);
      expect(runner.last.pushed).toEqual([]);
    });

    it("refuses an empty chat with 400 and a stale item with 404", async () => {
      const { id } = chats.create(projectId, "Explain something.");
      void runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      const itemId = chats.detail(id).pending!.id;
      expect(() => chats.answer(id, { itemId, chat: "   " })).toThrow(expect.objectContaining({ status: 400 }));
      expect(() => chats.answer(id, { itemId, chat: 42 })).toThrow(expect.objectContaining({ status: 400 }));
      expect(() => chats.answer(id, { itemId: "stale", chat: "Hi" })).toThrow(expect.objectContaining({ status: 404 }));
      expect(() => chats.answer(id, { itemId, answers: "Moves" })).toThrow(expect.objectContaining({ status: 400, message: "Send answers." }));
      expect(chats.detail(id).pending?.id).toBe(itemId);
    });

    it("sends Chat about this on a question whose turn is gone after a restart as a message, on the same session", async () => {
      const { id } = chats.create(projectId, "Explain something.");
      const first = runner.last;
      first.handlers.onSessionCreated();
      void first.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      const pending = chats.detail(id).pending!;

      const after = new ProjectChats({ db, hub, runner, role, log: () => {} });
      after.recoverAfterRestart();
      after.answer(id, { itemId: pending.id, chat: "What are the options?" });
      expect(runner.turns).toHaveLength(2);
      expect(runner.last.request).toMatchObject({
        sessionId: first.request.sessionId, resume: true,
        message: chatAsMessage((pending as { questions: any }).questions, "What are the options?", "talk"),
      });
      expect(runner.last.request.message).toContain("The person wants to clarify these questions");
      expect(after.detail(id).chat.slice(-2)).toMatchObject([
        { from: "hive", text: "Not answered, to talk it over:\nWhich part should I explain?" },
        { from: "you", text: "What are the options?" },
      ]);
    });

    it("sends an answer whose turn is gone after a restart as a message, on the same session", async () => {
      const { id } = chats.create(projectId, "Explain something.");
      const first = runner.last;
      first.handlers.onSessionCreated();
      void first.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      const pending = chats.detail(id).pending!;

      const after = new ProjectChats({ db, hub, runner, role, log: () => {} });
      after.recoverAfterRestart();
      expect(after.detail(id).state).toBe("asking");
      after.answer(id, { itemId: pending.id, answers: { "Which part should I explain?": "Moves" } });
      expect(runner.turns).toHaveLength(2);
      expect(runner.last.request).toMatchObject({
        sessionId: first.request.sessionId, resume: true,
        message: answerAsMessage((pending as { questions: any }).questions, { "Which part should I explain?": "Moves" }),
      });
      expect(after.detail(id).state).toBe("working");
    });

    // docs/changelog/2026-12-23-parallel-questions-and-safer-moves.md
    it("denies a second question while the first waits, so the first can still be answered", async () => {
      const { id } = chats.create(projectId, "Explain something.");
      const first = runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      const pending = chats.detail(id).pending!;
      await expect(runner.last.handlers.canUseTool("AskUserQuestion", question, signal())).resolves
        .toMatchObject({ behavior: "deny", message: expect.stringContaining("Ask this one after its answer.") });
      expect(chats.detail(id).pending?.id).toBe(pending.id);
      chats.answer(id, { itemId: pending.id, answers: { "Which part should I explain?": "Moves" } });
      await expect(first).resolves.toMatchObject({ behavior: "allow" });
    });

    it("denies a permission request: a chat changes nothing", async () => {
      chats.create(projectId, "Hi.");
      await expect(runner.last.handlers.canUseTool("Write", { file_path: "x" }, signal())).resolves.toEqual({
        behavior: "deny", message: "A project chat doesn't change anything.",
      });
    });

    it("drops a question still waiting when its turn ends", async () => {
      const { id } = chats.create(projectId, "Explain something.");
      const decision = runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      await runner.last.end({ kind: "error", message: "It broke." });
      await expect(decision).resolves.toMatchObject({ behavior: "deny" });
      expect(chats.detail(id)).toMatchObject({ state: "idle", pending: null });
    });
  });

  describe("Make it an idea", () => {
    it("refuses a draft with the greyed button's reasons", async () => {
      const { id } = chats.create(projectId, "Hi.");
      expect(() => chats.draft(id)).toThrow(expect.objectContaining({ status: 409, message: "Wait for Claude to finish" }));
      await runner.last.end();
      expect(() => chats.draft(id)).toThrow(expect.objectContaining({ status: 409, message: "Say something first" }));

      const { chatId } = await chatWithReply();
      chats.send(chatId, "Ask me something.");
      void runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      expect(() => chats.draft(chatId)).toThrow(expect.objectContaining({ status: 409, message: "Answer the question first" }));

      const other = await chatWithReply();
      await drafted(other.chatId);
      expect(() => chats.draft(other.chatId)).toThrow(expect.objectContaining({ status: 409, message: "Add or cancel the idea first" }));
    });

    it("drafts quietly in the chat's own session, with the draft instructions and the report", async () => {
      const { chatId, turn: first } = await chatWithReply();
      const before = chats.detail(chatId).chat;
      chats.draft(chatId);
      expect(draftOf(chatId)).toEqual({ status: "drafting", kind: "idea", title: "", text: "", reason: "", phases: [] });
      const turn = runner.last;
      expect(turn.request).toMatchObject({
        sessionId: first.request.sessionId, resume: true, cwd: projectPath, role: { name: "project-chat" },
      });
      expect(turn.request.outputFormat).toBe(IDEA_DRAFT_SCHEMA);
      expect(turn.request.message).toContain("Draft one idea from this chat.");
      expect(turn.request.message).toContain("Ideas already made from this chat:\n- (none)");

      events.length = 0;
      turn.handlers.onTextDelta("Here's");
      turn.handlers.onTextBlock("Here's a draft.");
      turn.handlers.onActivity("reading README.md…");
      await expect(turn.handlers.canUseTool("AskUserQuestion", question, signal())).resolves.toEqual({
        behavior: "deny", message: "Draft from what you have; leave open points in the text.",
      });
      expect(() => chats.send(chatId, "Wait!")).toThrow(expect.objectContaining({ status: 409, message: "Claude is drafting the idea" }));
      await turn.end({ kind: "ok", report: { status: "done", reason: null, title: "Show the move", text: "Say why a card moved." } });

      expect(chats.detail(chatId).chat).toEqual(before);
      expect(events.some((e) => e.type === "projectChat.delta" || e.type === "projectChat.message")).toBe(false);
      expect(events.filter((e) => e.type === "projectChat.activity")).toEqual([{ type: "projectChat.activity", chatId, text: null }]);
      expect(draftOf(chatId)).toEqual({
        status: "ready", kind: "idea", title: "Show the move", text: "Say why a card moved.", reason: "", phases: [],
      });
      expect(events).toContainEqual({ type: "projectChat.updated", chat: expect.objectContaining({ id: chatId, state: "idle" }) });
    });

    it("fails a draft that's blocked, missing or errored, with a reason, and opens the form empty", async () => {
      const a = await chatWithReply();
      await drafted(a.chatId, { status: "blocked", reason: "There's no idea in the chat yet.", title: "", text: "" });
      expect(draftOf(a.chatId)).toEqual({
        status: "failed", kind: "idea", title: "", text: "", reason: "There's no idea in the chat yet.", phases: [],
      });

      const b = await chatWithReply();
      chats.draft(b.chatId);
      await runner.last.end({ kind: "ok" });
      expect(draftOf(b.chatId)).toMatchObject({ status: "failed", reason: "No draft came back." });

      const c = await chatWithReply();
      chats.draft(c.chatId);
      await runner.last.end({ kind: "error", message: "Overloaded." });
      expect(draftOf(c.chatId)).toMatchObject({ status: "failed", reason: "The draft failed: Overloaded." });
      expect(chats.detail(c.chatId).chat.some((item) => item.kind === "error")).toBe(false);
    });

    it("clears the draft when Cancel stops the draft turn, and closes a ready one", async () => {
      const { chatId } = await chatWithReply();
      chats.draft(chatId);
      const turn = runner.last;
      await chats.closeDraft(chatId);
      await settle();
      expect(turn.interrupted).toBe(true);
      expect(draftOf(chatId)).toBeNull();
      expect(chats.detail(chatId).turnRunning).toBe(false);

      await drafted(chatId);
      expect(draftOf(chatId)?.status).toBe("ready");
      await chats.closeDraft(chatId);
      expect(draftOf(chatId)).toBeNull();
    });

    it("lets you chat while a ready draft's form stays open", async () => {
      const { chatId } = await chatWithReply();
      await drafted(chatId);
      chats.send(chatId, "One more thing.");
      expect(runner.last.request.outputFormat).toBeUndefined();
      expect(draftOf(chatId)?.status).toBe("ready");
    });

    it("fails a draft left drafting by a restart", async () => {
      const { chatId } = await chatWithReply();
      chats.draft(chatId);
      const after = new ProjectChats({ db, hub, runner, role, log: () => {} });
      after.recoverAfterRestart();
      expect(after.detail(chatId)).toMatchObject({
        turnRunning: false,
        draft: { status: "failed", reason: "The hive stopped while drafting. Press Make it an idea again." },
      });
      expect(after.detail(chatId).chat.some((item) => item.kind === "error")).toBe(false);
    });
  });

  describe("the card made from a chat", () => {
    it("copies only your and Claude's messages into its Ideas chat, keeping their time, and closes the draft", async () => {
      const { chatId } = await chatWithReply();
      chats.send(chatId, "So it could say why?");
      await runner.last.end({ kind: "error", message: "A hiccup." });
      await drafted(chatId);
      const chatBefore = chats.detail(chatId).chat;

      const card = hive.createCard(projectId, "Say why a card moved", "Show the reason on the card.", chatId);
      expect(db.getCard(card.id)!.chatId).toBe(chatId);
      const copy = hive.card(card.id).chat;
      const messages = chatBefore.filter((c) => c.kind === "message");
      expect(copy.map((c) => c.kind === "message" && [c.from, c.text, c.at])).toEqual(
        messages.map((c) => c.kind === "message" && [c.from, c.text, c.at]));
      expect(copy.map((c) => c.id)).not.toContain(messages[0]!.id);
      expect(db.eventsOf(card.id, ["chat"]).every((e) => e.data.lane === "ideas")).toBe(true);

      const detail = chats.detail(chatId);
      expect(detail.draft).toBeNull();
      // The note links to the card (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md, Amendments).
      const note = { kind: "message", from: "hive", text: "Made an idea: Say why a card moved.", cardId: card.id };
      expect(detail.chat.at(-1)).toMatchObject(note);
      expect(events).toContainEqual({ type: "projectChat.message", chatId, item: expect.objectContaining(note) });
      expect(detail).not.toHaveProperty("ideas");
      expect(events).toContainEqual({ type: "projectChat.updated", chat: expect.objectContaining({ id: chatId }) });
      expect(hive.card(card.id).fromChat).toEqual({ id: chatId, title: detail.title });
    });

    it("shows a deleted card's note as plain text, while its row keeps the card's id", async () => {
      const { chatId } = await chatWithReply();
      const card = hive.createCard(projectId, "Say why a card moved", "Show the reason.", chatId);
      const noteOf = () => chats.detail(chatId).chat.find((item) => item.kind === "message" && item.from === "hive")!;
      expect(noteOf()).toMatchObject({ cardId: card.id });

      await hive.deleteCard(card.id);
      const note = noteOf();
      expect(note).toMatchObject({ kind: "message", from: "hive", text: "Made an idea: Say why a card moved." });
      expect(note).not.toHaveProperty("cardId");
      const row = db.db.prepare("SELECT data FROM chat_events WHERE id = ?").get(note.id) as { data: string };
      expect(JSON.parse(row.data)).toMatchObject({ cardId: card.id });
      // The card's own messages, which never carry a card id, are unchanged.
      expect(chats.detail(chatId).chat.filter((item) => item.kind === "message" && item.from !== "hive")
        .every((item) => !("cardId" in item))).toBe(true);
    });

    it("refuses an unknown chat, and a chat of another project", async () => {
      expect(() => hive.createCard(projectId, "Idea", "Text.", "nope")).toThrow(expect.objectContaining({ status: 404 }));
      const other = makeRepo();
      repos.push(other);
      await hive.addProject(other.root);
      const otherId = hive.board().projects.find((p) => p.id !== projectId)!.id;
      const { chatId } = await chatWithReply();
      expect(() => hive.createCard(otherId, "Idea", "Text.", chatId)).toThrow(
        expect.objectContaining({ status: 409, message: "That chat is about another project." }));
      expect(hive.board().cards).toEqual([]);
    });

    it("lists the ideas already made in the next draft, and the chat still answers", async () => {
      const { chatId } = await chatWithReply();
      await drafted(chatId);
      hive.createCard(projectId, "Say why a card moved", "Show the reason.", chatId);
      chats.send(chatId, "What about the For you page?");
      expect(runner.last.request.outputFormat).toBeUndefined();
      runner.last.handlers.onTextBlock("It lists what waits.");
      await runner.last.end();
      chats.draft(chatId);
      expect(runner.last.request.message).toContain("Ideas already made from this chat:\n- Say why a card moved");
    });

    it("shows the copy in Ideas, then in the look-back, and keeps it when the chat is deleted", async () => {
      const { chatId } = await chatWithReply();
      const card = hive.createCard(projectId, "Say why a card moved", "Show the reason.", chatId);
      expect(hive.card(card.id).chat).toHaveLength(2);
      expect(hive.card(card.id).fromChat).toMatchObject({ id: chatId });

      await hive.moveCard(card.id, "refine");
      await waitFor(() => hive.card(card.id).setup?.status === "done");
      const inRefine = hive.card(card.id);
      expect(inRefine.pastChats.ideas?.map((c) => c.kind === "message" && c.from)).toEqual(["you", "project-chat"]);

      chats.delete(chatId);
      const after = hive.card(card.id);
      expect(after.fromChat).toBeNull();
      expect(after.pastChats.ideas).toHaveLength(2);
      expect(db.getCard(card.id)!.chatId).toBeNull();
    });

    it("gives the product owner the chat first, and a typed idea no chat", async () => {
      const { chatId } = await chatWithReply("How does a card move from Build to Check?", "Through board/moves.ts.");
      const fromChat = hive.createCard(projectId, "Say why a card moved", "Show the reason.", chatId);
      await hive.moveCard(fromChat.id, "refine");
      await waitFor(() => hive.card(fromChat.id).setup?.status === "done");
      const message = runner.turns.find((t) => t.request.role.name === "product-owner")!.request.message;
      expect(message).toContain(
        "Before it was a card, this idea came out of a chat with the project. Read it first, and don't ask again what " +
          "it already settles. The chat may cover other ideas too: this card is only the title and idea above, and the " +
          "rest is background.");
      expect(message).toContain("you: How does a card move from Build to Check?\n\nclaude: Through board/moves.ts.");
      expect(message).not.toContain("Made an idea");

      const typed = hive.createCard(projectId, "Typed", "Typed text.");
      await hive.moveCard(typed.id, "refine");
      await waitFor(() => hive.card(typed.id).setup?.status === "done");
      const typedMessage = runner.turns.filter((t) => t.request.role.name === "product-owner").at(-1)!.request.message;
      expect(typedMessage).not.toContain("Before it was a card");
      expect(typedMessage).not.toContain("you:");
    });
  });

  // Add & start from a chat's form (docs/specs/2026-11-30-add-start-in-new-idea.md, The server).
  describe("Add & start from a chat", () => {
    const notesOf = (chatId: string) =>
      chats.detail(chatId).chat.filter((item) => item.kind === "message" && item.from === "hive");

    /** A chat with a ready draft, and the project's main renamed so a start fails. */
    async function failedStart() {
      const { chatId } = await chatWithReply();
      await drafted(chatId);
      repos[0]!.git("branch", "-m", "main", "trunk");
      events.length = 0;
      const card = await hive.createAndStart(projectId, "Say why a card moved", "Show the reason.", chatId);
      return { chatId, card };
    }

    it("clears the draft, puts the card in Refine, and writes one note that it started", async () => {
      const { chatId } = await chatWithReply();
      await drafted(chatId);
      const card = await hive.createAndStart(projectId, "Say why a card moved", "Show the reason.", chatId);
      expect(card.lane).toBe("refine");
      expect(hive.card(card.id).fromChat).toMatchObject({ id: chatId });
      expect(draftOf(chatId)).toBeNull();
      const notes = notesOf(chatId);
      expect(notes).toEqual([expect.objectContaining({
        text: "Made an idea and started it: Say why a card moved.", cardId: card.id })]);
      await waitFor(() => hive.card(card.id).setup?.status === "done");
    });

    it("leaves the form waiting on the card with the reason after a failed start, and refuses Make it an idea", async () => {
      const { chatId, card } = await failedStart();
      expect(card).toMatchObject({ lane: "ideas" });
      expect(card.moveError).toBeTruthy();
      expect(draftOf(chatId)).toEqual({
        status: "start-failed", kind: "idea", title: "Say why a card moved", text: "Show the reason.", reason: card.moveError,
        cardId: card.id, phases: [],
      });
      expect(notesOf(chatId)).toEqual([expect.objectContaining({ text: "Made an idea: Say why a card moved.", cardId: card.id })]);
      expect(events).toContainEqual({ type: "projectChat.updated", chat: expect.objectContaining({ id: chatId }) });
      expect(() => chats.draft(chatId)).toThrow(expect.objectContaining({ status: 409, message: "Start or close the idea first" }));
    });

    it("refuses another add from the chat while its form waits on the card, for both kinds of add", async () => {
      const { chatId, card } = await failedStart();
      const waiting = draftOf(chatId);
      const notes = notesOf(chatId);
      events.length = 0;
      expect(() => hive.createCard(projectId, "Say why a card moved", "Show the reason.", chatId)).toThrow(
        expect.objectContaining({ status: 409, message: "Start or close the idea first" }));
      await expect(hive.createAndStart(projectId, "Say why a card moved", "Show the reason.", chatId)).rejects.toMatchObject(
        { status: 409, message: "Start or close the idea first" });
      expect(hive.board().cards.map((c) => c.id)).toEqual([card.id]);
      expect(draftOf(chatId)).toEqual(waiting);
      expect(notesOf(chatId)).toEqual(notes);
      expect(events).toEqual([]);

      // A start still under way waits on the card too.
      db.updateChat(chatId, { draft: { ...waiting!, reason: "" } });
      expect(() => hive.createCard(projectId, "Again", "Again.", chatId)).toThrow(expect.objectContaining({ status: 409 }));
      // Once it's closed, the chat adds again.
      await chats.closeDraft(chatId);
      repos[0]!.git("branch", "-m", "trunk", "main");
      expect(hive.createCard(projectId, "Another idea", "Something else.", chatId).lane).toBe("ideas");
    });

    it("closes the waiting form when the card starts from anywhere, and leaves the note as it was", async () => {
      const { chatId, card } = await failedStart();
      repos[0]!.git("branch", "-m", "trunk", "main");
      events.length = 0;
      await hive.moveCard(card.id, "refine");
      expect(draftOf(chatId)).toBeNull();
      expect(events).toContainEqual({ type: "projectChat.updated", chat: expect.objectContaining({ id: chatId }) });
      expect(notesOf(chatId).map((n) => n.kind === "message" && n.text)).toEqual(["Made an idea: Say why a card moved."]);
      expect(hive.board().cards).toHaveLength(1);
      await waitFor(() => hive.card(card.id).setup?.status === "done");
    });

    it("leaves a ready or drafting draft alone when another card of the chat starts", async () => {
      const { chatId } = await chatWithReply();
      const other = hive.createCard(projectId, "An older idea", "Made earlier.", chatId);
      await drafted(chatId);
      await hive.moveCard(other.id, "refine");
      expect(draftOf(chatId)).toMatchObject({ status: "ready", title: "Show the move" });
      await waitFor(() => hive.card(other.id).setup?.status === "done");

      const third = hive.createCard(projectId, "A third idea", "Made later.", chatId);
      chats.draft(chatId);
      await hive.moveCard(third.id, "refine");
      expect(draftOf(chatId)).toMatchObject({ status: "drafting" });
      await waitFor(() => hive.card(third.id).setup?.status === "done");
    });

    it("closes a start-failed form on Close, and the card stays in Ideas", async () => {
      const { chatId, card } = await failedStart();
      await chats.closeDraft(chatId);
      expect(draftOf(chatId)).toBeNull();
      expect(hive.card(card.id)).toMatchObject({ lane: "ideas", moveError: card.moveError });
    });

    it("gives a start the restart cut off its reason, and leaves one with a reason as it was", async () => {
      const { chatId, card } = await failedStart();
      const { chatId: cutOff } = await chatWithReply("What about the For you page?", "It lists what waits.");
      const waiting = {
        status: "start-failed" as const, kind: "idea" as const, title: "Cut off", text: "Its start never ended.", reason: "", cardId: "c1",
        phases: [],
      };
      db.updateChat(cutOff, { draft: waiting });

      const notesBefore = notesOf(chatId);
      const after = new ProjectChats({ db, hub, runner, role, log: () => {} });
      after.recoverAfterRestart();
      expect(after.detail(cutOff).draft).toEqual({ ...waiting, reason: "The hive stopped before it started." });
      expect(after.detail(chatId).draft).toMatchObject({ status: "start-failed", reason: card.moveError, cardId: card.id });
      expect(after.detail(cutOff).chat.some((item) => item.kind === "error")).toBe(false);
      // The cut-off start's move never ended, so the restart writes the note it would have: "Made an idea".
      const cutOffNotes = after.detail(cutOff).chat.filter((item) => item.kind === "message" && item.from === "hive");
      expect(cutOffNotes).toEqual([expect.objectContaining({ text: "Made an idea: Cut off." })]);
      // Its row links to the card; the page shows it as plain text only because card "c1" doesn't exist here.
      const row = db.db.prepare("SELECT data FROM chat_events WHERE id = ?").get(cutOffNotes[0]!.id) as { data: string };
      expect(JSON.parse(row.data)).toMatchObject({ cardId: "c1" });
      // A start that failed already has its note, and gets no second one.
      expect(after.detail(chatId).chat.filter((item) => item.kind === "message" && item.from === "hive")).toEqual(notesBefore);
    });

    it("keeps the restart's note when a later Start clears the cut-off form", async () => {
      const { chatId } = await chatWithReply();
      await drafted(chatId);
      repos[0]!.git("branch", "-m", "main", "trunk");
      const card = await hive.createAndStart(projectId, "Say why a card moved", "Show the reason.", chatId);
      repos[0]!.git("branch", "-m", "trunk", "main");
      // As a restart finds it: the note not written yet, the draft with no reason.
      db.db.prepare("DELETE FROM chat_events WHERE chat_id = ? AND type = 'chat' AND json_extract(data, '$.from') = 'hive'")
        .run(chatId);
      db.updateChat(chatId, { draft: { ...draftOf(chatId)!, reason: "" } });
      chats.recoverAfterRestart();
      await hive.moveCard(card.id, "refine");
      expect(draftOf(chatId)).toBeNull();
      expect(notesOf(chatId)).toEqual([expect.objectContaining({ text: "Made an idea: Say why a card moved.", cardId: card.id })]);
      await waitFor(() => hive.card(card.id).setup?.status === "done");
    });
  });

  // The chat's own add_idea (docs/specs/2026-12-08-project-chat-adds-ideas-when-you-ask.md).
  describe("add_idea", () => {
    let logs: string[];

    // As server.ts builds them: the chat reaches the hive through a closure that runs only during a turn.
    beforeEach(() => {
      logs = [];
      chats = new ProjectChats({
        db, hub, runner, role, log: (m) => logs.push(m), addIdea: (chatId, title, text) => hive.addIdeaFromChat(chatId, title, text),
      });
      hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: "/nonexistent", chats });
    });

    const notesOf = (chatId: string) =>
      chats.detail(chatId).chat.filter((item) => item.kind === "message" && item.from === "hive");
    const addIdea = (turn: FakeTurn, title: string, text: string) => turn.request.hiveTools!.addIdea!({ title, text });

    /** A chat that replied once, then a turn for "add that as an idea", still running. */
    async function asked(ask = "Add that as an idea.") {
      const { chatId } = await chatWithReply("The tiles are too small to read.", "They use --text-sm in Tile.module.css.");
      chats.send(chatId, ask);
      return { chatId, turn: runner.last };
    }

    it("adds the idea to Ideas at once, with the note that links to it, and opens no form", async () => {
      const { chatId, turn } = await asked();
      events.length = 0;
      const answer = await addIdea(turn, " Bigger tile text ", " The tiles are too small. Use a larger size. ");
      expect(answer).toBe("Added the idea “Bigger tile text” to the Ideas lane of repo.");

      const cards = hive.board().cards;
      expect(cards).toHaveLength(1);
      const card = cards[0]!;
      expect(db.getCard(card.id)).toMatchObject({
        projectId, lane: "ideas", ideaTitle: "Bigger tile text", ideaText: "The tiles are too small. Use a larger size.", chatId,
        waitsFor: [],
      });
      const note = { kind: "message", from: "hive", text: "Made an idea: Bigger tile text.", cardId: card.id };
      expect(chats.detail(chatId).chat.at(-1)).toMatchObject(note);
      expect(events).toContainEqual({ type: "card.updated", card: expect.objectContaining({ id: card.id, lane: "ideas" }) });
      expect(events).toContainEqual({ type: "projectChat.message", chatId, item: expect.objectContaining(note) });
      expect(draftOf(chatId)).toBeNull();
      await turn.end();
    });

    it("adds one card per call, in call order, and a refused call doesn't stop the others", async () => {
      const { chatId, turn } = await asked("Add points 2 and 4 as ideas.");
      expect(await addIdea(turn, "Point two", "The second option.")).toBe("Added the idea “Point two” to the Ideas lane of repo.");
      expect(await addIdea(turn, "  ", "No title.")).toBe("Not added: Give the idea a title first.");
      expect(await addIdea(turn, "Point four", "The fourth option.")).toBe("Added the idea “Point four” to the Ideas lane of repo.");
      await turn.end();

      const notes = notesOf(chatId);
      expect(notes.map((n) => n.kind === "message" && n.text)).toEqual(["Made an idea: Point two.", "Made an idea: Point four."]);
      const ids = notes.map((n) => (n.kind === "message" ? n.cardId : undefined));
      expect(ids.map((id) => db.getCard(id!)!.ideaTitle)).toEqual(["Point two", "Point four"]);
      expect(db.listCards()).toHaveLength(2);
    });

    it("copies your ask and the chat's text before the call, not its reply after, and the product owner reads it", async () => {
      const { chatId } = await chatWithReply("How does a card move from Build to Check?", "Through board/moves.ts.");
      chats.send(chatId, "Add that as an idea.");
      const turn = runner.last;
      turn.handlers.onTextBlock("Adding it now.");
      await addIdea(turn, "Say why a card moved", "Show the reason on the card.");
      turn.handlers.onTextBlock("I added “Say why a card moved”.");
      await turn.end();

      const id = hive.board().cards[0]!.id;
      expect(hive.card(id).fromChat).toMatchObject({ id: chatId });
      expect(hive.card(id).chat.map((c) => c.kind === "message" && [c.from, c.text])).toEqual([
        ["you", "How does a card move from Build to Check?"],
        ["project-chat", "Through board/moves.ts."],
        ["you", "Add that as an idea."],
        ["project-chat", "Adding it now."],
      ]);

      await hive.moveCard(id, "refine");
      await waitFor(() => hive.card(id).setup?.status === "done");
      const message = runner.turns.find((t) => t.request.role.name === "product-owner")!.request.message;
      expect(message).toContain("Before it was a card, this idea came out of a chat with the project.");
      expect(message).toContain("you: Add that as an idea.\n\nclaude: Adding it now.");
      expect(message).not.toContain("I added");
    });

    it("is offered on a new chat's turn, a chat from before it, and a draft turn, with the add rule in its description", async () => {
      chats.create(projectId, "Hi.");
      expect(runner.last.request.hiveTools?.addIdea).toBeTypeOf("function");
      await runner.last.end();

      // A chat from before the change: its session exists, and the next message resumes it.
      db.insertChat({ id: "old", projectId, title: "Old", sessionId: "s-old" });
      db.updateChat("old", { existsYet: true });
      chats.send("old", "Add that as an idea.");
      const resumed = runner.last;
      expect(resumed.request).toMatchObject({ sessionId: "s-old", resume: true });
      expect(await addIdea(resumed, "From an old chat", "It adds as a new chat does.")).toBe(
        "Added the idea “From an old chat” to the Ideas lane of repo.");
      await resumed.end();

      const { chatId } = await chatWithReply();
      chats.draft(chatId);
      expect(runner.last.request.hiveTools?.addIdea).toBeTypeOf("function");
      await runner.last.end({ kind: "ok", report: { status: "blocked", reason: "No idea yet.", title: "", text: "" } });

      const { description } = HIVE_TOOLS.add_idea;
      expect(description).toContain("only when the person asks in words");
      expect(description).toContain("whatever your instructions say about changing nothing or about Make it an idea");
      expect(description).toContain("once for each idea");
      expect(description).toContain("Never offer an idea, and never ask whether to add one");
      expect(description).toContain("your reply names each idea added and each idea refused");
    });

    it("refuses in text on a draft turn and for a chat being deleted, and adds nothing", async () => {
      const { chatId } = await chatWithReply();
      chats.draft(chatId);
      const draftTurn = runner.last;
      expect(await addIdea(draftTurn, "Sneaky", "From a draft turn.")).toBe(
        "Not added: this turn drafts for the person's form. Your report is the whole answer.");
      await draftTurn.end({ kind: "ok", report: { status: "done", reason: null, title: "Show the move", text: "Say why." } });

      chats.send(chatId, "Add that as an idea.");
      const turn = runner.last;
      chats.delete(chatId);
      expect(await addIdea(turn, "Too late", "The chat is going.")).toBe("Not added: the chat is being deleted.");
      await turn.end({ kind: "error", message: "Interrupted." });
      expect(db.listCards()).toEqual([]);
    });

    it("answers in text when the add fails another way, and logs it", async () => {
      chats = new ProjectChats({
        db, hub, runner, role, log: (m) => logs.push(m), addIdea: () => { throw new Error("disk full"); },
      });
      const { chatId } = await chatWithReply();
      chats.send(chatId, "Add that as an idea.");
      expect(await addIdea(runner.last, "Idea", "Text.")).toBe("Not added: disk full");
      expect(logs).toEqual([`add_idea in chat ${chatId} failed: Error: disk full`]);
      await runner.last.end();
    });

    it("leaves a ready form as it was, and isn't refused by a form that waits on an Add & start", async () => {
      const { chatId } = await chatWithReply();
      await drafted(chatId);
      const ready = draftOf(chatId);
      chats.send(chatId, "Add the other one as an idea.");
      expect(await addIdea(runner.last, "The other one", "Something else.")).toBe(
        "Added the idea “The other one” to the Ideas lane of repo.");
      await runner.last.end();
      expect(draftOf(chatId)).toEqual(ready);

      repos[0]!.git("branch", "-m", "main", "trunk");
      const started = await hive.createAndStart(projectId, "Show the move", "Say why a card moved.", chatId);
      const waiting = draftOf(chatId);
      expect(waiting).toMatchObject({ status: "start-failed", cardId: started.id });
      chats.send(chatId, "Add a third as an idea.");
      expect(await addIdea(runner.last, "A third", "One more.")).toBe("Added the idea “A third” to the Ideas lane of repo.");
      await runner.last.end();
      expect(draftOf(chatId)).toEqual(waiting);
      expect(db.listCards()).toHaveLength(3);
    });

    it("lists a tool-added idea in the next idea draft and the next phases draft", async () => {
      const { chatId, turn } = await asked();
      await addIdea(turn, "Bigger tile text", "The tiles are too small.");
      await turn.end();

      chats.draft(chatId);
      expect(runner.last.request.message).toContain("Ideas already made from this chat:\n- Bigger tile text");
      await runner.last.end({ kind: "ok", report: { status: "blocked", reason: "The chat holds no new idea.", title: "", text: "" } });
      await chats.closeDraft(chatId);

      chats.draft(chatId, "phases");
      expect(runner.last.request.message).toContain("Ideas already made from this chat:\n- Bigger tile text");
      await runner.last.end({ kind: "ok", report: { status: "blocked", reason: "No phases.", phases: [] } });
    });

    it("refuses at the hive a gone chat, a project being removed, and an empty title", async () => {
      expect(() => hive.addIdeaFromChat("nope", "Idea", "Text.")).toThrow(
        expect.objectContaining({ status: 404, message: "No such chat." }));
      const { chatId } = await chatWithReply();
      expect(() => hive.addIdeaFromChat(chatId, " ", "Text.")).toThrow(
        expect.objectContaining({ status: 400, message: "Give the idea a title first." }));
      expect(() => hive.addIdeaFromChat(chatId, "Idea", " ")).toThrow(
        expect.objectContaining({ status: 400, message: "Type an idea first." }));
      (hive as unknown as { removingProjects: Set<string> }).removingProjects.add(projectId);
      expect(() => hive.addIdeaFromChat(chatId, "Idea", "Text.")).toThrow(
        expect.objectContaining({ status: 404, message: "No such project." }));
      expect(db.listCards()).toEqual([]);
    });
  });

  describe("the board and delete", () => {
    it("reports each chat's state on the board", async () => {
      const { chatId: idle } = await chatWithReply();
      const { id: working } = chats.create(projectId, "Still thinking.");
      const { id: asking } = chats.create(projectId, "Ask me.");
      void runner.last.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();
      const states = Object.fromEntries(hive.board().chats.map((c) => [c.id, c.state]));
      expect(states).toEqual({ [idle]: "idle", [working]: "working", [asking]: "asking" });
    });

    it("deletes a chat mid-turn: its rows go, its waiter is dropped, and the turn's late end writes nothing", async () => {
      const { chatId } = await chatWithReply();
      const card = hive.createCard(projectId, "Idea", "Text.", chatId);
      chats.send(chatId, "Ask me.");
      const turn: FakeTurn = runner.last;
      const decision = turn.handlers.canUseTool("AskUserQuestion", question, signal());
      await settle();

      chats.delete(chatId);
      expect(turn.interrupted).toBe(true);
      await expect(decision).resolves.toMatchObject({ behavior: "deny", interrupt: true });
      expect(events).toContainEqual({ type: "projectChat.deleted", chatId });
      expect(db.getChat(chatId)).toBeUndefined();
      expect(db.chatItems(chatId)).toEqual([]);
      expect(db.getCard(card.id)!.chatId).toBeNull();
      expect(() => chats.detail(chatId)).toThrow(expect.objectContaining({ status: 404 }));

      turn.handlers.onTextBlock("A late block.");
      await turn.end({ kind: "error", message: "Interrupted." });
      expect(db.chatItems(chatId)).toEqual([]);
      expect(chats.isDeleting(chatId)).toBe(false);
      expect(hive.card(card.id).chat).toHaveLength(2);
    });
  });
});

describe("project chats and the plan's usage limit", () => {
  const LIMIT_TEXT = "You've hit your 5-hour limit · resets 3:50pm (Europe/Copenhagen)";
  let db: HiveDb;
  let hub: EventHub;
  let runner: FakeRunner;
  let limit: LimitHold;
  let timers: { fn: () => void; done: boolean }[];
  let chats: ProjectChats;
  let hive: Hive;
  let repos: TempRepo[];
  let dirs: string[];
  let projectId: string;
  let RESET: string;

  const timer: Schedule = (_ms, fn) => {
    const t = { fn, done: false };
    timers.push(t);
    return () => (t.done = true);
  };
  const limitHit = (resetsAt: string | null = RESET): TurnOutcome => ({
    kind: "error", message: LIMIT_TEXT,
    apiError: { kind: "limit", error: "rate_limit", text: LIMIT_TEXT, limit: { type: "five_hour", resetsAt } },
  });
  const build = (database: HiveDb) => {
    limit = new LimitHold({ db: database, timer });
    const c = new ProjectChats({ db: database, hub, runner, role, log: () => {}, limit });
    const h = new Hive({ db: database, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: "/nonexistent", limit, chats: c });
    return { c, h };
  };
  const hiveLines = (chatId: string) =>
    chats.detail(chatId).chat.flatMap((i) => (i.kind === "message" && i.from === "hive" ? [i.text] : []));

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    hub = new EventHub();
    runner = new FakeRunner();
    timers = [];
    dirs = [];
    RESET = new Date(Date.now() + 72 * 60_000).toISOString();
    ({ c: chats, h: hive } = build(db));
    repos = [makeRepo()];
    await hive.addProject(repos[0]!.root);
    projectId = hive.board().projects[0]!.id;
  });
  afterEach(() => {
    // The database first: Windows can't remove a folder whose database file is still open.
    db.close();
    repos.forEach((r) => r.cleanup());
    dirs.forEach((d) => rmSync(d, { recursive: true, force: true }));
  });

  /** A chat whose first turn hit the limit. */
  async function hitChat(message = "Hello there.") {
    const { id } = chats.create(projectId, message);
    const turn = runner.last;
    turn.handlers.onSessionCreated();
    await turn.end(limitHit());
    return { chatId: id, turn };
  }

  it("refuses a command while the retry waits for the limit", async () => {
    const { chatId } = await hitChat("Hello there.");
    const lines = chats.detail(chatId).chat.length;
    expect(() => chats.send(chatId, "/usage")).toThrow(expect.objectContaining({
      status: 409, message: "The 5-hour limit holds, and this chat carries on when it lifts. Run /usage after that.",
    }));
    expect(chats.detail(chatId).chat).toHaveLength(lines);
    expect(runner.turns).toHaveLength(1);
  });

  it("keeps Claude Code's error line with no actions, sets the hold quietly and marks the chat", async () => {
    const { chatId } = await hitChat();
    expect(chats.detail(chatId).chat.at(-1)).toMatchObject({ kind: "error", message: LIMIT_TEXT, actions: [] });
    expect(limit.standing()).toMatchObject({ type: "five_hour" });
    expect(limit.notice()).toBeNull();
    expect(db.getChat(chatId)!.retryOnLift).not.toBeNull();
  });

  // docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md: a chat's hit marks nothing as notified.
  it("leaves the Usage limit notification to the first hands-off card that waits on a chat's hold", async () => {
    await hitChat();
    expect(limit.notice()).toBeNull();
    limit.cardWaits("planner-card");
    expect(limit.notice()).toMatchObject({ key: `limit:five_hour@${RESET}`, firstCardId: "planner-card" });
  });

  it("sends the last message again on the same session when Retry all lifts the hold", async () => {
    const { chatId, turn } = await hitChat("Hello there.");
    limit.retryAll();
    expect(runner.turns).toHaveLength(2);
    expect(runner.last.request).toMatchObject({ sessionId: turn.request.sessionId, resume: true });
    expect(runner.last.request.message).toBe(turn.request.message);
    expect(hiveLines(chatId)).toContain("You pressed Retry all. The chat carries on.");
    expect(db.getChat(chatId)!.retryOnLift).toBeNull();
  });

  it("keeps a message sent meanwhile, starts no turn, and sends both as one turn at the lift", async () => {
    const { chatId, turn } = await hitChat("Hello there.");
    chats.send(chatId, "And one more thing.");
    expect(runner.turns).toHaveLength(1);
    expect(hiveLines(chatId).at(-1)).toBe(
      `The 5-hour limit holds, so this is sent ${resetWhen(RESET)}, or as soon as the limit lifts. Retry all sends it now.`,
    );
    limit.retryAll();
    expect(runner.turns).toHaveLength(2);
    expect(runner.last.request.message).toBe(`${turn.request.message}\n\nAnd one more thing.`);
  });

  // docs/changelog/2026-12-24-pieces-that-met.md
  it("sends words typed after a waiting command as a turn of their own", async () => {
    const { chatId } = await hitChat("/review-x");
    chats.send(chatId, "Also check Y.");
    limit.retryAll();
    expect(runner.turns).toHaveLength(2);
    expect(runner.last.request.message).toBe("/review-x");
    await runner.last.end();
    expect(runner.last.request.message).toBe("Also check Y.");
    expect(db.getChat(chatId)).toMatchObject({ retryOnLift: null, afterRetry: [] });
  });

  it("runs a command queued behind a turn that hit the limit only after that turn's retry", async () => {
    const { id: chatId } = chats.create(projectId, "Hello there.");
    const turn = runner.last;
    turn.handlers.onSessionCreated();
    chats.send(chatId, "/usage");
    await turn.end(limitHit());
    expect(runner.turns).toHaveLength(1);
    expect(db.getChat(chatId)).toMatchObject({ afterRetry: ["/usage"], retryOnLift: expect.any(String) });
    limit.retryAll();
    expect(runner.last.request.message).toBe(turn.request.message);
    await runner.last.end();
    expect(runner.turns).toHaveLength(3);
    expect(runner.last.request.message).toBe("/usage");
  });

  // docs/changelog/2026-12-23-a-waiting-chat-reply-survives-a-draft.md
  it("keeps the waiting message through Make it an idea at the limit, and sends it at the lift", async () => {
    const { chatId, turn } = await hitChat("Hello there.");
    // The chat has an earlier reply, so the form can open.
    db.addChatEvent(chatId, "chat", { from: "project-chat", text: "Hi." }, "r1");
    chats.draft(chatId);
    await runner.last.end(limitHit());
    expect(chats.detail(chatId).draft).toMatchObject({ status: "failed" });
    expect(db.getChat(chatId)).toMatchObject({ lastMessage: turn.request.message, retryOnLift: expect.any(String) });
    limit.retryAll();
    expect(runner.turns).toHaveLength(3);
    expect(runner.last.request.message).toBe(turn.request.message);
  });

  it("sends the waiting message once the draft ends when the limit lifts while it drafts", async () => {
    const { chatId, turn } = await hitChat("Hello there.");
    db.addChatEvent(chatId, "chat", { from: "project-chat", text: "Hi." }, "r1");
    chats.draft(chatId);
    const drafting = runner.last;
    limit.retryAll();
    expect(runner.turns).toHaveLength(2);
    await drafting.end({ kind: "ok", report: { status: "done", reason: null, title: "A", text: "B" } });
    expect(chats.detail(chatId).draft).toMatchObject({ status: "ready", title: "A" });
    expect(runner.turns).toHaveLength(3);
    expect(runner.last.request.message).toBe(turn.request.message);
  });

  it("sends as usual when the mark is stale because no hold stands", async () => {
    const { chatId } = await hitChat();
    limit.retryAll();
    expect(runner.turns).toHaveLength(2);
    await runner.last.end();
    // A mark left behind with no hold standing (the hive stopped partway through a lift): your message starts a turn.
    db.updateChat(chatId, { retryOnLift: new Date().toISOString() });
    expect(limit.standing()).toBeNull();
    chats.send(chatId, "Fresh.");
    expect(runner.turns).toHaveLength(3);
    expect(runner.last.request.message).toBe("Fresh.");
    expect(db.getChat(chatId)!.retryOnLift).toBeNull();
  });

  it("fails a draft that hits the limit as today, sets the hold, and leaves no pending retry", async () => {
    const { id: chatId } = chats.create(projectId, "Hello there.");
    runner.last.handlers.onSessionCreated();
    runner.last.handlers.onTextBlock("A reply.");
    await runner.last.end();
    chats.draft(chatId);
    await runner.last.end(limitHit());
    expect(chats.detail(chatId).draft).toMatchObject({ status: "failed", reason: `The draft failed: ${LIMIT_TEXT}` });
    expect(limit.standing()).not.toBeNull();
    expect(db.getChat(chatId)!.retryOnLift).toBeNull();
    limit.retryAll();
    expect(runner.turns).toHaveLength(2);
  });

  it("keeps the retry when Make it an idea runs, so the lift sends the message once the draft ends", async () => {
    const { chatId, turn } = await hitChat();
    // The draft button needs a reply from Claude in the chat.
    db.addChatEvent(chatId, "chat", { from: "project-chat", text: "A reply." }, "r1");
    chats.draft(chatId);
    expect(db.getChat(chatId)!.retryOnLift).not.toBeNull();
    const turns = runner.turns.length;
    limit.retryAll();
    expect(runner.turns).toHaveLength(turns);
    await runner.last.end({ kind: "ok", report: { status: "done", reason: null, title: "A", text: "B" } });
    expect(runner.turns).toHaveLength(turns + 1);
    expect(runner.last.request.message).toBe(turn.request.message);
  });

  it("runs nothing, and throws nothing, when the chat is deleted before the lift", async () => {
    const { chatId } = await hitChat();
    chats.delete(chatId);
    expect(() => limit.retryAll()).not.toThrow();
    expect(runner.turns).toHaveLength(1);
  });

  describe("restarts", () => {
    function fileDb() {
      const dir = mkdtempSync(join(tmpdir(), "hive-chats-"));
      dirs.push(dir);
      return join(dir, "hive.db");
    }
    /** server.ts's order. */
    const startup = (c: ProjectChats, h: Hive) => {
      c.recoverAfterRestart();
      h.recoverAfterRestart();
      c.retryPendingIfNoHold();
    };

    async function pendingOnFile(resetsAt: string | null) {
      db.close();
      const path = fileDb();
      db = new HiveDb(path);
      runner = new FakeRunner();
      ({ c: chats, h: hive } = build(db));
      db.insertProject({ id: "p", name: "flux", path: repos[0]!.root, trustWarning: false, color: "blue", icon: "anchor", notify: true });
      const { id } = chats.create("p", "Hello there.");
      runner.last.handlers.onSessionCreated();
      await runner.last.end(limitHit(resetsAt));
      const first = runner.last;
      db.close();
      db = new HiveDb(path);
      runner = new FakeRunner();
      return { id, first, path };
    }

    it("runs a pending retry whose hold's reset has passed once, with no cut-off line", async () => {
      const past = new Date(Date.now() - 10 * 60_000).toISOString();
      const { id, first } = await pendingOnFile(past);
      const { c, h } = build(db);
      chats = c;
      startup(c, h);
      expect(runner.turns).toHaveLength(1);
      expect(runner.last.request).toMatchObject({ sessionId: first.request.sessionId, resume: true, message: first.request.message });
      expect(c.detail(id).chat.some((i) => i.kind === "error" && /cut off/.test(i.message))).toBe(false);
      c.retryPendingIfNoHold();
      expect(runner.turns).toHaveLength(1);
    });

    it("runs a pending retry with no hold stored at startup", async () => {
      const { id } = await pendingOnFile(RESET);
      db.setSetting("usageLimit", null);
      const { c, h } = build(db);
      chats = c;
      startup(c, h);
      expect(runner.turns).toHaveLength(1);
      expect(c.detail(id).chat.flatMap((i) => (i.kind === "message" && i.from === "hive" ? [i.text] : [])))
        .toContain("The usage limit has reset. The chat carries on.");
    });

    it("resends the chat's last message on Retry all after a restart with the hold standing", async () => {
      const { id, first } = await pendingOnFile(RESET);
      const { c, h } = build(db);
      chats = c;
      startup(c, h);
      expect(limit.standing()).not.toBeNull();
      expect(runner.turns).toHaveLength(0);
      limit.retryAll();
      expect(runner.turns).toHaveLength(1);
      expect(runner.last.request).toMatchObject({ sessionId: first.request.sessionId, message: first.request.message });
      expect(c.detail(id).chat.flatMap((i) => (i.kind === "message" && i.from === "hive" ? [i.text] : [])))
        .toContain("You pressed Retry all. The chat carries on.");
    });
  });
});
