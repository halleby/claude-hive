// A project chat's tools beside add_idea: list_cards, add_phases, start_idea and edit_idea
// (docs/changelog/2026-12-23-project-chat-starts-and-edits-ideas.md). A real Hive and chats on a fake runner.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { joinImages, type HiveEvent } from "@hive/shared";
import { ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { HIVE_TOOLS } from "./sessions/hiveTools";
import { RestartGate } from "./restart/gate";
import type { HiveTools, Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, waitFor, type FakeTurn, type TempRepo } from "./testing";
import { LimitHold } from "./usage/limitHold";

const role = (name: string): Role => ({ name, model: "opus", kind: "conversation", instructions: `Be the ${name}.` });

describe("a project chat's tools", () => {
  let db: HiveDb;
  let hub: EventHub;
  let runner: FakeRunner;
  let limit: LimitHold;
  let gate: RestartGate;
  let chats: ProjectChats;
  let hive: Hive;
  let events: HiveEvent[];
  let logs: string[];
  let repo: TempRepo;
  let projectId: string;

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    hub = new EventHub();
    runner = new FakeRunner();
    limit = new LimitHold({ db });
    gate = new RestartGate();
    events = [];
    logs = [];
    hub.subscribe((e) => events.push(e));
    // As server.ts builds them.
    chats = new ProjectChats({
      db, hub, runner, role, limit, gate, log: (m) => logs.push(m),
      addIdea: (chatId, title, text, waitsFor) => hive.addIdeaFromChat(chatId, title, text, waitsFor),
      tools: (chatId) => hive.chatTools(chatId),
    });
    hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, limit, gate, log: () => {}, specFormatDir: "/nonexistent", chats });
    repo = makeRepo();
    await hive.addProject(repo.root);
    projectId = hive.board().projects[0]!.id;
  });
  afterEach(() => {
    repo.cleanup();
    db.close();
  });

  /** A chat that replied once, then your ask, whose turn still runs. */
  async function asked(ask: string) {
    const { id: chatId } = chats.create(projectId, "The tiles are too small to read.");
    runner.last.handlers.onSessionCreated();
    runner.last.handlers.onTextBlock("They use --text-sm.");
    await runner.last.end();
    return { chatId, ...say(chatId, ask) };
  }
  function say(chatId: string, ask: string): { turn: FakeTurn; tools: Required<HiveTools> } {
    chats.send(chatId, ask);
    const turn = runner.last;
    return { turn, tools: turn.request.hiveTools as Required<HiveTools> };
  }
  const notes = (chatId: string) =>
    chats.detail(chatId).chat.flatMap((item) => (item.kind === "message" && item.from === "hive" ? [item] : []));
  const ideaOf = (title: string) => db.listCards().find((card) => card.ideaTitle === title)!;
  const copyOf = (cardId: string) => db.chatFor(cardId, "ideas").flatMap((item) => (item.kind === "message" ? [item.text] : []));

  describe("add_phases", () => {
    it("adds the phases in order, each waiting for the one before, with a note each, and starts none", async () => {
      const { chatId, tools } = await asked("Add those as phases.");
      const answer = await tools.addPhases({ phases: [{ title: "Tokens", text: "Add the sizes." }, { title: "Tiles", text: "Use them." }] });
      const [first, second] = [ideaOf("Tokens"), ideaOf("Tiles")];
      expect(answer).toBe(
        `Added 2 phases to the Ideas lane, each waiting for the one before it:\n1. “Tokens”, id ${first.id}\n2. “Tiles”, id ${second.id}`);
      expect(first).toMatchObject({ chatId, lane: "ideas", waitsFor: [] });
      expect(second).toMatchObject({ chatId, lane: "ideas", waitsFor: [first.id] });
      expect(notes(chatId).map((n) => [n.text, n.cardId])).toEqual([
        ["Made phase 1 of 2: Tokens.", first.id], ["Made phase 2 of 2: Tiles.", second.id],
      ]);
    });

    it("leaves an open form as it is, also one that waits on an Add & start", async () => {
      const { chatId, turn } = await asked("Tell me more.");
      await turn.end();
      chats.draft(chatId);
      await runner.last.end({ kind: "ok", report: { status: "done", reason: null, title: "Mine", text: "My own words." } });
      const ready = db.getChat(chatId)!.draft;
      const { tools, turn: second } = say(chatId, "Add those as phases.");
      expect(await tools.addPhases({ phases: [{ title: "One", text: "First." }] })).toContain("Added 1 phase");
      expect(db.getChat(chatId)!.draft).toEqual(ready);
      await second.end();
      const waiting = { ...ready!, status: "start-failed" as const, cardId: ideaOf("One").id };
      db.updateChat(chatId, { draft: waiting });
      expect(await say(chatId, "And one more.").tools.addPhases({ phases: [{ title: "Two", text: "Second." }] })).toContain("Added 1 phase");
      expect(db.getChat(chatId)!.draft).toEqual(waiting);
    });
  });

  it("add_idea takes the cards the idea waits for, and says so", async () => {
    const { chatId, tools } = await asked("Add that as an idea that waits for the tokens.");
    await tools.addIdea({ title: "Tokens", text: "Add the sizes." });
    const first = ideaOf("Tokens");
    events.length = 0;
    expect(await tools.addIdea({ title: "Tiles", text: "Use them.", waitsFor: [first.id] })).toBe(
      "Added the idea “Tiles” to the Ideas lane of repo. It waits for “Tokens”.");
    expect(ideaOf("Tiles").waitsFor).toEqual([first.id]);
    // The card it waits for shows it in its waitedBy.
    expect(events).toContainEqual({ type: "card.updated", card: expect.objectContaining({ id: first.id }) });
    expect(await tools.addIdea({ title: "Three", text: "More.", waitsFor: ["nope"] })).toBe("Not added: That card is gone.");
    expect(notes(chatId)).toHaveLength(2);
  });

  it("refuses to add the same idea twice, as when a message reaches the chat again, unless its card was deleted", async () => {
    const { tools } = await asked("Add that.");
    await tools.addIdea({ title: "Tiles", text: "Bigger." });
    expect(await tools.addIdea({ title: " Tiles ", text: "Bigger. " })).toBe("Not added: That idea was already added.");
    expect(await tools.addPhases({ phases: [{ title: "New", text: "New." }, { title: "Tiles", text: "Bigger." }] })).toBe(
      "Not added: “Tiles” was already added.");
    // Its pictures get new ids at every call, so they never make it another idea.
    const { id } = hive.images.add(Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]));
    expect(await tools.addIdea({ title: "Tiles", text: joinImages("Bigger.", [id]) })).toBe("Not added: That idea was already added.");
    expect(db.listCards()).toHaveLength(1);
    await hive.deleteCard(ideaOf("Tiles").id);
    expect(await tools.addIdea({ title: "Tiles", text: "Bigger." })).toContain("Added the idea");
  });

  describe("start_idea", () => {
    it("starts the idea through Start's own move, with a note, and the product owner reads the talk up to your ask", async () => {
      const { chatId, tools, turn } = await asked("Add that as an idea.");
      await tools.addIdea({ title: "Bigger tiles", text: "The tiles are too small." });
      turn.handlers.onTextBlock("Added.");
      await turn.end();
      const card = ideaOf("Bigger tiles");
      const next = say(chatId, "Start it, and keep the board's density.");
      expect(await next.tools.startIdea({ card: card.id })).toBe("Started “Bigger tiles”: it's in Refine.");
      expect(db.getCard(card.id)!.lane).toBe("refine");
      expect(notes(chatId).at(-1)).toMatchObject({ text: "Started an idea: Bigger tiles.", cardId: card.id });
      // Nothing is copied twice, and the hive's notes never are.
      expect(copyOf(card.id)).toEqual([
        "The tiles are too small to read.", "They use --text-sm.", "Add that as an idea.", "Added.",
        "Start it, and keep the board's density.",
      ]);
      const owner = runner.turns.find((t) => t.request.role.name === "product-owner")!;
      expect(owner.request.message).toContain("you: Start it, and keep the board's density.");
      expect(await next.tools.startIdea({ card: card.id })).toBe(
        "Not started: “Bigger tiles” has started already: it's in Refine.");
    });

    it("refuses an idea that waits in Start's words, and leaves it in Ideas with no note", async () => {
      const { chatId, tools } = await asked("Add those as phases and start the second.");
      await tools.addPhases({ phases: [{ title: "Tokens", text: "Add." }, { title: "Tiles", text: "Use." }] });
      expect(await tools.startIdea({ card: ideaOf("Tiles").id })).toBe("Not started: Start waits until “Tokens” is on main.");
      expect(ideaOf("Tiles").lane).toBe("ideas");
      expect(notes(chatId)).toHaveLength(2);
    });

    it("says that the first turn waits while the plan's limit holds", async () => {
      const { tools } = await asked("Add that and start it.");
      await tools.addIdea({ title: "Tiles", text: "Bigger." });
      limit.hit({ type: "five_hour", resetsAt: new Date(Date.now() + 3_600_000).toISOString(), cardId: null, notice: "none" });
      expect(await tools.startIdea({ card: ideaOf("Tiles").id })).toBe(
        "Started “Tiles”: it's in Refine. Its first turn waits for now, and starts by itself.");
      expect(runner.turns.some((t) => t.request.role.name === "product-owner")).toBe(false);
    });

    it("answers git's reason when the start fails, and the idea stays", async () => {
      const { chatId, tools } = await asked("Add that and start it.");
      await tools.addIdea({ title: "Tiles", text: "Bigger." });
      repo.git("branch", "-m", "main", "trunk");
      expect(await tools.startIdea({ card: ideaOf("Tiles").id })).toMatch(/^Not started: /);
      expect(ideaOf("Tiles")).toMatchObject({ lane: "ideas", moveError: expect.any(String) });
      expect(notes(chatId)).toHaveLength(1);
      expect(logs).toEqual([]);
    });
  });

  describe("start_idea's bound", () => {
    it("starts at most three ideas in one turn, says so, and counts anew on the next", async () => {
      const { chatId, tools } = await asked("Add those five and start them.");
      for (const n of [1, 2, 3, 4, 5]) await tools.addIdea({ title: `Idea ${n}`, text: `Text ${n}.` });
      // At once, as a session can call its tools: the count holds while the starts still run.
      const answers = await Promise.all([1, 2, 3, 4, 5].map((n) => tools.startIdea({ card: ideaOf(`Idea ${n}`).id })));
      const refused = "Not started: This turn has started 3 ideas, the most for one turn. Tell the person which are left.";
      expect(answers.filter((answer) => answer.startsWith("Started"))).toHaveLength(3);
      expect(answers.slice(3)).toEqual([refused, refused]);
      expect(db.listCards().map((card) => card.lane).sort()).toEqual(["ideas", "ideas", "refine", "refine", "refine"]);
      expect(notes(chatId).filter((note) => note.text.startsWith("Started an idea"))).toHaveLength(3);
      await runner.turns.filter((t) => t.request.role.name === "project-chat").at(-1)!.end();
      expect(await say(chatId, "Start the fourth.").tools.startIdea({ card: ideaOf("Idea 4").id })).toContain("Started “Idea 4”");
    });

    it("doesn't count a start that was refused", async () => {
      const { tools } = await asked("Add those as phases.");
      await tools.addPhases({ phases: [{ title: "One", text: "First." }, { title: "Two", text: "Second." }] });
      for (let i = 0; i < 4; i++) {
        expect(await tools.startIdea({ card: ideaOf("Two").id })).toBe("Not started: Start waits until “One” is on main.");
      }
      expect(await tools.startIdea({ card: ideaOf("One").id })).toContain("Started “One”");
    });

    it("holds the first turn while a restart waits, as Start does", async () => {
      const { tools } = await asked("Add that and start it.");
      await tools.addIdea({ title: "Tiles", text: "Bigger." });
      gate.raise();
      expect(await tools.startIdea({ card: ideaOf("Tiles").id })).toBe(
        "Started “Tiles”: it's in Refine. Its first turn waits for now, and starts by itself.");
      expect(runner.turns.some((t) => t.request.role.name === "product-owner")).toBe(false);
      gate.lower();
    });
  });

  it("reaches no idea of another project, though its chat asks for it by id", async () => {
    const { tools } = await asked("Start it.");
    const other = makeRepo();
    try {
      await hive.addProject(other.root);
      const there = hive.board().projects.find((p) => p.id !== projectId)!.id;
      const card = hive.createCard(there, "Elsewhere", "Another repo's.");
      const none = "There's no such card in this project.";
      expect(await tools.startIdea({ card: card.id })).toBe(`Not started: ${none}`);
      expect(await tools.editIdea({ card: card.id, text: "Mine." })).toBe(`Not changed: ${none}`);
      expect(db.getCard(card.id)).toMatchObject({ lane: "ideas", ideaText: "Another repo's." });
      expect(await tools.listCards()).not.toContain("Elsewhere");
    } finally {
      other.cleanup();
    }
  });

  describe("edit_idea", () => {
    it("changes only what it's given, keeps what it replaced in the note, and the copy of the chat catches up", async () => {
      const { chatId, tools } = await asked("Add those as ideas.");
      await tools.addIdea({ title: "Tokens", text: "Add the sizes." });
      await tools.addIdea({ title: "Tiles", text: "Line one.\nLine two." });
      const [tokens, tiles] = [ideaOf("Tokens"), ideaOf("Tiles")];
      expect(await tools.editIdea({ card: tiles.id, title: "Bigger tiles" })).toBe(
        "Changed “Bigger tiles”. What it replaced, to put back if the person asks:\nTitle was: Tiles");
      expect(notes(chatId).at(-1)).toMatchObject({ text: "Changed an idea: Bigger tiles.\nTitle was: Tiles", cardId: tiles.id });
      expect(db.getCard(tiles.id)).toMatchObject({ title: "Bigger tiles", ideaText: "Line one.\nLine two.", waitsFor: [] });

      await tools.editIdea({ card: tiles.id, text: "New.", waitsFor: [tokens.id] });
      expect(notes(chatId).at(-1)!.text).toBe("Changed an idea: Bigger tiles.\nText was: Line one.\nLine two.\nWaited for: nothing");
      expect(db.getCard(tiles.id)!.waitsFor).toEqual([tokens.id]);
      await tools.editIdea({ card: tiles.id, waitsFor: [] });
      expect(notes(chatId).at(-1)!.text).toBe("Changed an idea: Bigger tiles.\nWaited for: “Tokens”");
      expect(await tools.editIdea({ card: tiles.id, title: " Bigger tiles " })).toBe("Not changed: That changes nothing.");
      expect(copyOf(tiles.id)).toEqual(["The tiles are too small to read.", "They use --text-sm.", "Add those as ideas."]);
    });

    it("keeps Edit's refusals: an empty title, a loop, and an idea past Ideas", async () => {
      const { tools } = await asked("Add those as phases.");
      await tools.addPhases({ phases: [{ title: "One", text: "First." }, { title: "Two", text: "Second." }] });
      const [one, two] = [ideaOf("One"), ideaOf("Two")];
      expect(await tools.editIdea({ card: one.id, title: " " })).toBe("Not changed: Give the idea a title first.");
      expect(await tools.editIdea({ card: one.id, waitsFor: [two.id] })).toBe(
        "Not changed: That would make the ideas wait for each other.");
      await tools.startIdea({ card: one.id });
      expect(await tools.editIdea({ card: one.id, title: "Late" })).toBe("Not changed: “One” has started already: it's in Refine.");
    });
  });

  it("starts and changes only ideas from this chat, in this project", async () => {
    const typed = hive.createCard(projectId, "Typed", "By hand.");
    const { tools, turn } = await asked("Start the typed one.");
    for (const [card, why] of [[typed.id, "“Typed” didn't come from this chat."], ["nope", "There's no such card in this project."]] as const) {
      expect(await tools.startIdea({ card })).toBe(`Not started: ${why}`);
      expect(await tools.editIdea({ card, title: "Mine now" })).toBe(`Not changed: ${why}`);
    }
    expect(db.getCard(typed.id)).toMatchObject({ lane: "ideas", title: "Typed" });
    await turn.end();
  });

  it("refuses every tool on a draft turn and for a chat being deleted, in text", async () => {
    const { chatId, turn } = await asked("Tell me more.");
    await turn.end();
    chats.draft(chatId);
    const drafting = runner.last.request.hiveTools as Required<HiveTools>;
    const calls = (tools: Required<HiveTools>) => Promise.all([
      tools.listCards(), tools.readCard({ card: "x" }), tools.addPhases({ phases: [{ title: "A", text: "B" }] }), tools.startIdea({ card: "x" }), tools.editIdea({ card: "x" }),
    ]);
    const drafts = "this turn drafts for the person's form. Your report is the whole answer.";
    expect(await calls(drafting)).toEqual([`Not listed: ${drafts}`, `Not read: ${drafts}`, `Not added: ${drafts}`, `Not started: ${drafts}`, `Not changed: ${drafts}`]);
    await runner.last.end({ kind: "ok", report: { status: "done", reason: null, title: "T", text: "X" } });
    const { tools, turn: late } = say(chatId, "Add those.");
    chats.delete(chatId);
    const going = "the chat is being deleted.";
    expect(await calls(tools)).toEqual([`Not listed: ${going}`, `Not read: ${going}`, `Not added: ${going}`, `Not started: ${going}`, `Not changed: ${going}`]);
    await late.end({ kind: "error", message: "Interrupted." });
    expect(db.listCards()).toEqual([]);
  });

  it("lists the project's cards by lane, marks the chat's own, and gives its ideas' text as it is now", async () => {
    const typed = hive.createCard(projectId, "Typed", "By hand.");
    const { tools } = await asked("Add those as phases.");
    await tools.addPhases({ phases: [{ title: "One", text: "First." }, { title: "Two", text: "Second." }] });
    const [one, two] = [ideaOf("One"), ideaOf("Two")];
    hive.updateIdea(two.id, { title: "Two", text: "Changed\nby hand." });
    await hive.moveCard(typed.id, "refine");
    await waitFor(() => db.getCard(typed.id)!.lane === "refine");
    expect(await tools.listCards()).toBe([
      "The project's cards, in board order, Done last: id · title · lane · from this chat · what it waits for · the day " +
        "it landed or was dropped. No idea can wait for a card in Done. read_card reads any of them.",
      `- ${one.id} · “One” · Ideas · from this chat`,
      "  Text: First.",
      `- ${two.id} · “Two” · Ideas · from this chat · waits for ${one.id} “One” (Ideas)`,
      "  Text: Changed\n  by hand.",
      `- ${typed.id} · “Typed” · Refine`,
    ].join("\n"));
  });

  it("carries the ask rule in the description of every tool that changes the board", () => {
    for (const name of ["add_phases", "start_idea", "edit_idea"] as const) {
      expect(HIVE_TOOLS[name].description).toContain("only when the person asks for it in words");
      expect(HIVE_TOOLS[name].description).toContain("is not the person asking");
    }
    expect(HIVE_TOOLS.add_idea.description).toContain("is not the person asking");
  });
});
