// Project chats: a Claude session per chat, with no card behind it, run in the project's own folder
// (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md). Its own small turn loop on the session runner,
// mirroring Hive.startTurn and deliver: nothing here knows about lanes, cards' sessions or For you.
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  FILES_PER_REPLY, filesMadeLine, IDEA_DRAFTING, IMAGES_PER_BOX, PHASES_DRAFTING, commandWord, ideaDraftBlock, isScratchImage, isTalk,
  joinImages, takeFollowUp, type CardSummary, type ChatAuthor, type ChatItem, type IdeaDraft, type PendingItem, type ProjectChatDetail,
  type ProjectChatList, type ProjectChatSummary, type RestartHeld, type RestartRunning, type Rulebook,
  type ScratchFiles,
} from "@hive/shared";
import type { ChatRow, HiveDb } from "../db";
import { titleFromIdea } from "../db/titleFromIdea";
import type { EventHub } from "../events";
import {
  answerAsMessage, answersWithImagesLater, chatAsMessage, chatNote, chatResult, commandAtRestart, commandHeldLine, commandRefusal,
  heldMessageLine, HttpError, imagesFollowUp, imagesLater, joinsHeld, liftWhy, ROLE_TURNS, summarizeAnswers, talkResult,
  toQuestions, type HeldWhy,
} from "../hive";
import { ImageStore } from "../images/store";
import { drawSvg } from "../preview/mockupShot";
import type { RestartGate } from "../restart/gate";
import type { LimitHold } from "../usage/limitHold";
import type { HiveTools, Role, RunningTurn, SessionRunner, ToolDecision, TurnOutcome } from "../sessions/types";
import { riderRules, rulesBlock } from "../rulebook/format";
import { parseIdeaDraftReport, parsePhasesDraftReport } from "../spec/reports";
import type { HiveToolName } from "../sessions/hiveTools";
import { replacedLines, type ReplacedIdea } from "./replaced";
import { resolveScratch, ScratchFolders, type ScratchTurn } from "./scratch";
import { chatSummary } from "./summary";

export interface ProjectChatsDeps {
  db: HiveDb;
  hub: EventHub;
  runner: SessionRunner;
  /** Loads a role by name: "project-chat" for every turn, "idea-draft" for the instructions of a draft message. */
  role: (name: string) => Role;
  /**
   * The project's rulebook as last read (docs/specs/2026-11-30-project-rulebook-with-rules-per-role.md): server.ts
   * passes the hive's Rulebooks; without it, a chat gets no project rules.
   */
  rulebook?: (projectId: string) => Rulebook | null;
  log?: (message: string) => void;
  /**
   * The restart's gate (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md): while it's up, a chat's
   * message is held until the restart, and a draft is refused. Without it, nothing is held.
   */
  gate?: RestartGate;
  /**
   * Pasted images (docs/changelog/2026-12-23-pasted-images.md): server.ts passes the hive's; without it, a store in a
   * temporary folder is made on first use.
   */
  images?: ImageStore;
  /**
   * The hive's one limit hold: a chat turn that hits the plan's limit sets it, marking nothing as notified, and is sent
   * again when it lifts (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Retry when the limit lifts).
   * server.ts passes the hive's.
   */
  limit?: LimitHold;
  /**
   * Hive.addIdeaFromChat, for the chat's own add_idea (docs/specs/2026-12-08-project-chat-adds-ideas-when-you-ask.md).
   * server.ts passes it; without it, the chat is offered no add_idea.
   */
  addIdea?: (chatId: string, title: string, text: string, waitsFor?: string[]) => CardSummary;
  /**
   * Hive.chatTools, the chat's other tools (docs/changelog/2026-12-23-project-chat-starts-and-edits-ideas.md): each
   * answers in text or throws its refusal. server.ts passes it; without it, the chat is offered none of them.
   */
  tools?: (chatId: string) => ChatTools;
  /**
   * Where each chat's scratch folder is made, `<filesDir>/<chat id>/`
   * (docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md). server.ts passes `chats` in the hive's data
   * folder; without it, a chat makes no files.
   */
  filesDir?: string;
  /** Draws an SVG as a PNG, for an idea's pictures: `drawSvg` in the installed browser unless a test says otherwise. */
  drawSvg?: (svg: Buffer) => Promise<Buffer>;
}

/** The tools of a project chat beside add_idea, bound to the chat. */
export type ChatTools = Required<Pick<HiveTools, "listCards" | "readCard" | "addPhases" | "startIdea" | "editIdea">>;

/**
 * The most ideas a chat's start_idea starts in one turn. A start makes a worktree and runs a session, and text the chat
 * read could ask for one as you can, so the count is held here and not only in the tool's words.
 */
export const STARTS_PER_TURN = 3;

/** Why held chat turns carry on, in the chat's note. */
const HELD_LEAD: Record<HeldWhy, string> = {
  restart: "The hive restarted",
  cancel: "The restart was cancelled",
  failed: "The update didn't pass its checks",
};

/** Make it an idea and Make it phases while the gate is up: a draft is one click to redo. */
export const DRAFT_BEFORE_RESTART = "The hive is about to restart. Try again after it.";

type DraftKind = "idea" | "phases";

const CHAT_ROLE = "project-chat";
const DRAFT_ROLE = "idea-draft";
const PHASES_ROLE = "phases-draft";

/** A chat's running turn. A draft turn is quiet: nothing it writes goes into the chat. */
interface ChatTurn {
  turn: RunningTurn;
  draft: DraftKind | null;
  /** When it started, ISO: the restart panel's minutes running. */
  startedAt: string;
}

/** What a chat's session is told about its folder, on every turn, since an older chat was told it may make no file. */
const scratchBlock = (dir: string) => [
  "# Your scratch folder",
  "",
  `${dir}`,
  "",
  "This folder is this chat's own, outside the repo. Make, change and delete files in it, and nowhere else, whatever you",
  "said about files earlier in this chat.",
].join("\n");

/** What a waiting question gets: your answers, your words to talk it over, or Chat about this's press, with none. */
type QuestionReply = { answers: Record<string, string> } | { chat: string } | { talk: true };

/** A live turn waiting on the chat's question. */
interface Waiter {
  itemId: string;
  resolve(reply: QuestionReply): void;
  /** Ends the wait with a denial: the turn ended, or the chat is being deleted. */
  cancel(): void;
}

const isAnswers = (v: unknown): v is Record<string, string> =>
  typeof v === "object" && v !== null && !Array.isArray(v) && Object.values(v).every((a) => typeof a === "string");

export class ProjectChats {
  // Everything below is keyed by chat id: a chat has one session, so one turn at a time.
  private turns = new Map<string, ChatTurn>();
  private waiters = new Map<string, Waiter>();
  /** Chat id → the question whose canUseTool call was aborted, until its turn ends. */
  private aborted = new Map<string, string>();
  private stopping = new Set<string>(); // chats whose turn you stopped, or Cancel stopped while drafting
  private followUps = new Map<string, string[]>(); // messages that missed a turn already ending
  private deleting = new Set<string>(); // chats being deleted: late callbacks for them stand down
  // Turns ended by kill() as the hive exits to restart: their end writes nothing, so the chat stays marked running.
  private killed = new Set<RunningTurn>();

  private folders: ScratchFolders | null = null;

  constructor(private deps: ProjectChatsDeps) {
    if (deps.filesDir) {
      this.folders = new ScratchFolders({
        root: deps.filesDir,
        changed: (chatId) => {
          if (!this.deleting.has(chatId)) deps.hub.emit({ type: "projectChat.files", chatId });
        },
        log: (message) => this.log(message),
      });
      this.folders.finishRemovals();
    }
    deps.limit?.onLift((reason, lifted) => this.retryOnLift(liftWhy(reason, lifted)));
  }

  private get db() {
    return this.deps.db;
  }

  private ownImages: ImageStore | null = null;

  /** Claims the images your words name for the chat, before the words are written: a refusal stores nothing. */
  private claimImages(chatId: string, ...texts: string[]): void {
    for (const text of texts) this.images.claim(text, { kind: "chat", id: chatId });
  }

  /** The image store: `images`, or one in a temporary folder, made on first use. */
  private get images(): ImageStore {
    if (this.deps.images) return this.deps.images;
    this.ownImages ??= new ImageStore({
      db: this.db, dir: join(mkdtempSync(join(tmpdir(), "hive-chat-images-")), "images"), log: (m) => this.log(m),
    });
    return this.ownImages;
  }

  private log(message: string) {
    (this.deps.log ?? console.error)(message);
  }

  // ---------- reads ----------

  list(projectId: string): ProjectChatList {
    const project = this.db.getProject(projectId);
    if (!project) throw new HttpError(404, "No such project.");
    return {
      projectName: project.name,
      chats: this.db.listChats(projectId).filter((c) => !this.deleting.has(c.id)).map(chatSummary),
    };
  }

  detail(chatId: string): ProjectChatDetail {
    const row = this.requireChat(chatId);
    return {
      ...chatSummary(row),
      projectName: this.db.getProject(row.projectId)?.name ?? "",
      pending: row.pending,
      turnRunning: row.turnRunning,
      draft: row.draft,
      // A "Made an idea" note links to its card while the card exists; a deleted card's line comes back as plain text.
      chat: this.db.chatItems(chatId).map((item) =>
        this.withFilesGone(chatId, item.kind === "message" && item.cardId && !this.db.getCard(item.cardId) ? withoutCard(item) : item)),
    };
  }

  /** A reply's files that the folder no longer holds are named, so the page doesn't link to them. */
  private withFilesGone(chatId: string, item: ChatItem): ChatItem {
    if (item.kind !== "message" || !item.files) return item;
    const dir = this.folders?.dir(chatId);
    const filesGone = item.files.slice(0, FILES_PER_REPLY).filter((path) => !dir || resolveScratch(dir, path) === null);
    return filesGone.length > 0 ? { ...item, filesGone } : item;
  }

  /** What the chat's scratch folder holds. */
  files(chatId: string): ScratchFiles {
    this.requireChat(chatId);
    return this.folders?.files(chatId) ?? { files: [], more: 0, stopped: false };
  }

  /**
   * An idea's words with pictures of the chat's folder, stored as pasted images are, so every session that reads the idea
   * sees them. An SVG goes in as a PNG, since a session reads none.
   */
  private async withPictures(chatId: string, text: string, paths: readonly string[] = []): Promise<string> {
    if (paths.length > IMAGES_PER_BOX) throw new HttpError(400, `An idea takes ${IMAGES_PER_BOX} pictures at most.`);
    // Every path is looked up first, so a wrong one stores nothing.
    const files = paths.map((path) => {
      const found = isScratchImage(path) ? this.file(chatId, path) : null;
      if (!found) throw new HttpError(404, `There's no picture ${path} in your scratch folder.`);
      return { path, file: join(found.root, found.file) };
    });
    const ids: string[] = [];
    for (const { path, file } of files) {
      const bytes = readFileSync(file);
      if (!/\.svg$/i.test(path)) {
        ids.push(this.images.add(bytes).id);
        continue;
      }
      const png = await (this.deps.drawSvg ?? drawSvg)(bytes).catch((error: unknown) => {
        this.log(`Drawing ${path} of chat ${chatId} failed: ${String(error)}`);
        throw new HttpError(422, `${path} couldn't be drawn. Save it as a PNG, or add the idea without it.`);
      });
      ids.push(this.images.add(png).id);
    }
    return joinImages(text, ids);
  }

  /** One file of the chat's folder to serve or read, or null. */
  file(chatId: string, path: string): { root: string; file: string } | null {
    this.requireChat(chatId);
    return this.folders ? resolveScratch(this.folders.dir(chatId), path) : null;
  }

  isDeleting(chatId: string): boolean {
    return this.deleting.has(chatId);
  }

  // ---------- talking ----------

  /** A new chat with its first message: the row, your message, and the first turn. */
  create(projectId: string, text: unknown): ProjectChatSummary {
    const project = this.db.getProject(projectId);
    if (!project) throw new HttpError(404, "No such project.");
    const message = typeof text === "string" ? text.trim() : "";
    if (!message) throw new HttpError(400, "Type a message first.");
    this.refuseCommand(null, message);
    const id = randomUUID();
    this.db.transaction(() => {
      this.db.insertChat({ id, projectId, title: titleFromIdea(message), sessionId: randomUUID() });
      this.claimImages(id, message);
    });
    this.addChat(id, "you", message);
    this.emitUpdated(id);
    // A command goes as typed, so it runs as one: the session reads the project from its folder.
    this.begin(id, commandWord(message) !== null ? message
      : `A chat about the project ${project.name}. The person's message: ${message}`);
    return chatSummary(this.db.getChat(id)!);
  }

  /**
   * Your message: it talks a waiting question over (as Chat about this does), or joins the running turn, waits for a
   * turn that is ending, or starts a new one. Refused while the quiet draft turn runs, which must not get a chat message.
   */
  send(chatId: string, text: unknown): void {
    const message = typeof text === "string" ? text.trim() : "";
    if (!message) throw new HttpError(400, "Type a message first.");
    const row = this.requireChat(chatId);
    if (row.draft?.status === "drafting") throw new HttpError(409, row.draft.kind === "phases" ? PHASES_DRAFTING : IDEA_DRAFTING);
    this.refuseCommand(row, message);
    this.claimImages(chatId, message);
    // You wrote in it, so you've seen what it said.
    this.db.updateChat(chatId, { readAt: new Date().toISOString() });
    // A message sent while a question waits closes it unanswered, as on a card (docs/specs/2026-11-29-chat-about-this.md).
    // A command leaves it open and waits behind it (docs/changelog/2026-12-23-command-list-with-slash.md).
    if (commandWord(message) === null && row.pending?.kind === "question") {
      this.answerQuestion(row, row.pending.id, { chat: message });
      return;
    }
    this.addChat(chatId, "you", message);
    // A retry waits for the limit to lift: your message goes in with it, or behind it where a command must run alone. A
    // stale mark (no hold) sends as usual.
    const hold = this.deps.limit?.standing() ?? null;
    if (row.retryOnLift && hold && !this.turns.has(chatId)) {
      this.db.updateChat(chatId, row.afterRetry.length > 0 || !joinsHeld(row.lastMessage ?? "", message)
        ? { afterRetry: [...row.afterRetry, message] }
        : { lastMessage: row.lastMessage ? `${row.lastMessage}\n\n${message}` : message });
      this.addChat(chatId, "hive", heldMessageLine(hold));
      this.emitUpdated(chatId);
      return;
    }
    this.deliver(chatId, message);
    this.emitUpdated(chatId);
  }

  /**
   * Your answer to the chat's question, `{ itemId, answers }`, your words to talk it over, `{ itemId, chat }`, or Chat
   * about this's press, `{ itemId, talk: true }`. A turn that's gone (a restart) gets an answer or words as a message,
   * and nothing for a press: your next message follows the question in the transcript.
   */
  answer(chatId: string, body: unknown): void {
    const row = this.requireChat(chatId);
    const { itemId, answers, chat } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    if (!row.pending || row.pending.id !== itemId) throw new HttpError(404, "Nothing is waiting with that id.");
    if (isTalk(body)) {
      this.answerQuestion(row, row.pending.id, { talk: true });
      return;
    }
    if (body !== null && typeof body === "object" && "chat" in body) {
      const text = typeof chat === "string" ? chat.trim() : "";
      if (!text) throw new HttpError(400, "Write a message first.");
      // A command through Chat about this leaves the question open, with no note and no result for the turn that
      // asked: it waits behind the question, or starts a turn when that turn is gone.
      this.refuseCommand(row, text);
      if (commandWord(text) !== null) {
        this.db.updateChat(chatId, { readAt: new Date().toISOString() });
        this.addChat(chatId, "you", text);
        this.deliver(chatId, text);
        this.emitUpdated(chatId);
        return;
      }
      this.answerQuestion(row, row.pending.id, { chat: text });
      return;
    }
    if (!isAnswers(answers)) throw new HttpError(400, "Send answers.");
    this.answerQuestion(row, row.pending.id, { answers });
  }

  /**
   * A command's rules, before anything is written (docs/changelog/2026-12-23-command-list-with-slash.md): no `/hive:`, no
   * refused command, no images, and none where it would be joined to a held message: while a retry waits for the plan's
   * limit, or the hive is about to restart. `row` is null for a new chat's first message.
   */
  private refuseCommand(row: ChatRow | null, text: string): void {
    const refusal = commandRefusal(text, "this chat", "");
    if (refusal) throw new HttpError(400, refusal);
    const word = commandWord(text);
    if (word === null) return;
    const hold = this.deps.limit?.standing() ?? null;
    if (row?.retryOnLift && hold && !this.turns.has(row.id)) {
      throw new HttpError(409, commandHeldLine(hold, "this chat", word));
    }
    if (this.deps.gate?.up || (row && this.db.heldForChat(row.id))) throw new HttpError(409, commandAtRestart(word));
  }

  /** Writes your answer, or the not-answered note and your words, into the chat and hands it to the session. */
  private answerQuestion(row: ChatRow, itemId: string, reply: QuestionReply): void {
    const chatId = row.id;
    const pending = row.pending as Extract<PendingItem, { kind: "question" }>;
    if (!("talk" in reply)) this.claimImages(chatId, ...("chat" in reply ? [reply.chat] : Object.values(reply.answers)));
    this.db.updateChat(chatId, { pending: null, readAt: new Date().toISOString() });
    this.deps.hub.emit({ type: "projectChat.pending", chatId, pending: null });
    if ("answers" in reply) {
      this.addChat(chatId, "you", summarizeAnswers(reply.answers));
    } else {
      this.addChat(chatId, "hive", chatNote(pending.questions));
      if ("chat" in reply) this.addChat(chatId, "you", reply.chat);
    }
    const waiter = this.waiters.get(chatId);
    if (waiter && waiter.itemId === itemId) {
      this.waiters.delete(chatId);
      waiter.resolve(reply);
      // A tool result is only text: the images follow as a message that joins the running turn.
      const images = "talk" in reply ? null : imagesFollowUp(pending.questions, reply);
      if (images) this.deliver(chatId, images);
    } else if (!("talk" in reply)) {
      this.deliver(chatId, "chat" in reply
        ? chatAsMessage(pending.questions, reply.chat, "talk")
        : answerAsMessage(pending.questions, reply.answers));
    }
    this.emitUpdated(chatId);
  }

  /**
   * You have the chat in view (docs/changelog/2026-12-12-project-chat-unread-replies.md): its last reply is read, so
   * Chat's mark and its notification go. A chat with nothing unread changes nothing.
   */
  read(chatId: string): void {
    const row = this.requireChat(chatId);
    if (!chatSummary(row).unread) return;
    this.db.updateChat(chatId, { readAt: new Date().toISOString() });
    this.emitUpdated(chatId);
  }

  async stop(chatId: string): Promise<void> {
    this.requireChat(chatId);
    const running = this.turns.get(chatId);
    if (!running) return;
    this.stopping.add(chatId);
    await running.turn.interrupt();
  }

  // ---------- Make it an idea, Make it phases ----------

  /**
   * Starts the quiet draft turn of either kind, refused with the greyed button's reason (docs/specs/…, Make it an
   * idea). Phases: docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Make it phases.
   */
  draft(chatId: string, kind: DraftKind = "idea"): void {
    const row = this.requireChat(chatId);
    if (this.deps.gate?.up) throw new HttpError(409, DRAFT_BEFORE_RESTART);
    const reason = ideaDraftBlock({
      hasReply: this.db.chatItems(chatId).some((item) => item.kind === "message" && item.from === "project-chat"),
      turnRunning: row.turnRunning || this.turns.has(chatId),
      asking: row.pending !== null,
      draftOpen: row.draft !== null,
      startFailed: row.draft?.status === "start-failed",
      draftKind: row.draft?.kind,
    });
    if (reason) throw new HttpError(409, reason);
    // Loaded before the draft is marked, so a broken role file leaves no form stuck on Drafting….
    const draftRole = kind === "phases" ? PHASES_ROLE : DRAFT_ROLE;
    const instructions = this.deps.role(draftRole).instructions;
    const made = this.db.cardsFromChat(chatId).map((card) => `- ${card.ideaTitle}`);
    const rules = riderRules(this.deps.rulebook?.(row.projectId) ?? null, draftRole);
    const message = [
      instructions,
      "",
      ...(rules ? [rules, ""] : []),
      "Ideas already made from this chat:",
      made.length ? made.join("\n") : "- (none)",
      "",
      kind === "phases" ? "List the phases now, and end with your report." : "Draft the idea now, and end with your report.",
    ].join("\n");
    this.setDraft(chatId, { status: "drafting", kind, title: "", text: "", reason: "", phases: [] });
    try {
      this.startTurn(chatId, message, kind);
    } catch (error) {
      this.setDraft(chatId, failed(`The draft couldn't start: ${(error as Error).message}`, kind));
    }
  }

  /** Cancel: closes the form. While drafting, it stops the draft turn, whose end clears the draft. */
  async closeDraft(chatId: string): Promise<void> {
    const row = this.requireChat(chatId);
    const running = this.turns.get(chatId);
    if (row.draft?.status === "drafting" && running?.draft) {
      this.stopping.add(chatId);
      await running.turn.interrupt();
      return;
    }
    this.setDraft(chatId, null);
  }

  /**
   * Hive.createCard made a card from the chat: the chat gets a note, which links to the card. `started`: Add & start
   * moved it to Refine too (docs/specs/2026-11-30-add-start-in-new-idea.md).
   */
  ideaMade(chatId: string, title: string, cardId: string, started = false): void {
    if (!this.db.getChat(chatId) || this.deleting.has(chatId)) return;
    this.noteIdea(chatId, title, cardId, started);
    this.emitUpdated(chatId);
  }

  /** The chat's note that it made an idea, linking to the card. */
  private noteIdea(chatId: string, title: string, cardId: string, started: boolean): void {
    const said = started ? "Made an idea and started it" : "Made an idea";
    this.addChat(chatId, "hive", `${said}: ${/[.!?]$/.test(title) ? title : `${title}.`}`, { cardId });
  }

  /** The chat's tool started or changed one of its ideas: a note that links to the card, then what a change replaced. */
  ideaNote(chatId: string, said: string, title: string, cardId: string, replaced: ReplacedIdea = {}): void {
    if (!this.db.getChat(chatId) || this.deleting.has(chatId)) return;
    const first = `${said}: ${/[.!?]$/.test(title) ? title : `${title}.`}`;
    this.addChat(chatId, "hive", [first, ...replacedLines(replaced)].join("\n"), { cardId });
    this.emitUpdated(chatId);
  }

  /** Make it phases added phase `n` of `of`: the chat gets a note, which links to the card. */
  phaseMade(chatId: string, n: number, of: number, title: string, cardId: string, started: boolean): void {
    if (!this.db.getChat(chatId) || this.deleting.has(chatId)) return;
    const said = started ? `Made phase ${n} of ${of} and started it` : `Made phase ${n} of ${of}`;
    this.addChat(chatId, "hive", `${said}: ${/[.!?]$/.test(title) ? title : `${title}.`}`, { cardId });
    this.emitUpdated(chatId);
  }

  /**
   * The card entered Refine, from anywhere: a form that waits to start it closes. Any other draft, such as a newer
   * one, is left alone.
   */
  ideaStarted(chatId: string, cardId: string): void {
    if (!this.waitsOn(chatId, cardId)) return;
    this.setDraft(chatId, null);
  }

  /**
   * Add & start's start failed: the form that waits on the card says why. Only while it still waits on that card, so
   * a Close in another tab during the start stays closed.
   */
  ideaStartFailed(chatId: string, cardId: string, reason: string): void {
    const draft = this.waitsOn(chatId, cardId);
    if (!draft) return;
    this.setDraft(chatId, { ...draft, reason });
  }

  /** The chat's start-failed draft when it waits on this card, or null. */
  private waitsOn(chatId: string, cardId: string): IdeaDraft | null {
    if (this.deleting.has(chatId)) return null;
    const draft = this.db.getChat(chatId)?.draft;
    return draft?.status === "start-failed" && draft.cardId === cardId ? draft : null;
  }

  // ---------- delete and restart ----------

  /**
   * Deletes the chat: its turn is interrupted without waiting, its waiter dropped, and its rows deleted, with cards
   * made from it unlinked. The late end of the turn finds no row and stands down.
   */
  delete(chatId: string): void {
    this.requireChat(chatId);
    this.deleting.add(chatId);
    const running = this.turns.get(chatId);
    if (running) {
      running.turn.interrupt().catch((error: unknown) => this.log(`Interrupting chat ${chatId} failed: ${String(error)}`));
    }
    this.waiters.get(chatId)?.cancel();
    this.waiters.delete(chatId);
    this.followUps.delete(chatId);
    // The chat's images go with its rows; their files once the rows are gone. A card's copy has its own.
    this.images.unlink(this.db.deleteChat(chatId));
    this.folders?.remove(chatId); // a turn that still runs may write once more: its end removes it again
    this.deps.hub.emit({ type: "projectChat.deleted", chatId });
    if (!running) this.deleting.delete(chatId);
  }

  /**
   * A chat left running when the hive stopped is cleared and told so; it isn't resumed, the same as a chat lane. A
   * draft left drafting fails. A waiting question stays: its answer goes to the session as a message. An Add & start
   * whose start the restart cut off gets its reason, so the form offers Start and Close on the card already added,
   * and the chat gets the note its move would have written, "Made an idea", linking to the card.
   */
  recoverAfterRestart(): void {
    for (const row of this.db.listChats()) {
      if (row.draft?.status === "start-failed" && !row.draft.reason) {
        this.db.updateChat(row.id, { draft: { ...row.draft, reason: "The hive stopped before it started." } });
        if (row.draft.cardId) this.noteIdea(row.id, row.draft.title, row.draft.cardId, false);
      }
      const drafting = row.draft?.status === "drafting";
      if (!row.turnRunning && !drafting) continue;
      this.db.updateChat(row.id, { turnRunning: false });
      if (drafting) {
        const kind = row.draft!.kind;
        this.db.updateChat(row.id, {
          draft: failed(`The hive stopped while drafting. Press ${kind === "phases" ? "Make it phases" : "Make it an idea"} again.`, kind),
        });
      } else {
        this.addError(row.id, "The last reply was cut off when the hive stopped. Send a message to carry on.");
        // The cut-off line is news, as a reply is: the chat shows it unread until you look.
        this.db.updateChat(row.id, { repliedAt: new Date().toISOString() });
      }
    }
  }

  // ---------- the restart's gate (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md) ----------

  /** A message while the gate is up: the chat's held row takes it, with one note for the first. */
  private holdForRestart(chatId: string, message: string): void {
    const existing = this.db.heldForChat(chatId);
    if (existing && joinsHeld(existing.message, message)) {
      this.db.appendHeld(existing.id, message, "you");
    } else {
      this.db.insertHeld({ chatId, sessionId: null, what: "turn", message, origin: "you" });
    }
    if (!existing) {
      const n = this.deps.gate?.liveCount() ?? 0;
      const lead = n > 0
        ? `The hive restarts once ${n} ${n === 1 ? "session finishes" : "sessions finish"}, so your message waits.`
        : "The hive is about to restart, so your message waits.";
      this.addChat(chatId, "hive", `${lead} The project chat gets it after the restart.`);
    }
    this.db.updateChat(chatId, { turnRunning: false });
    this.emitUpdated(chatId);
  }

  /** Every live chat turn, drafts included, for the restart panel. A chat reply never resumes after a restart. */
  liveWork(): RestartRunning[] {
    const out: RestartRunning[] = [];
    for (const [chatId, running] of this.turns) {
      if (this.killed.has(running.turn)) continue;
      const row = this.db.getChat(chatId);
      if (!row) continue;
      out.push({
        kind: "chat", id: chatId, projectId: row.projectId, lane: null,
        who: running.draft ? (running.draft === "phases" ? "phases draft" : "idea draft") : "project chat",
        title: row.title, startedAt: running.startedAt, asks: row.pending !== null, resumes: false,
      });
    }
    return out;
  }

  /** The chat turns the gate holds, oldest first. */
  heldList(): RestartHeld[] {
    const listed = new Set<string>();
    return this.db.listHeld().flatMap((row): RestartHeld[] => {
      // Messages that hold a command have a row for each part, and the chat is one line.
      if (!row.chatId || listed.has(row.chatId)) return [];
      listed.add(row.chatId);
      const chat = this.db.getChat(row.chatId);
      return chat ? [{ kind: "chat", id: chat.id, title: chat.title, who: "project chat", since: row.since }] : [];
    });
  }

  /** As the hive exits to restart: messages that missed an ending turn become held rows. Returns how many rows it made. */
  holdFollowUps(): number {
    let made = 0;
    for (const [chatId, messages] of this.followUps) {
      if (!this.db.getChat(chatId) || this.deleting.has(chatId)) continue;
      // A row for each group, as a turn's end takes them, so a command still runs on its own after the restart.
      for (let next = takeFollowUp(messages); next; next = takeFollowUp(next.rest)) {
        const existing = this.db.heldForChat(chatId);
        if (existing && joinsHeld(existing.message, next.message)) {
          this.db.appendHeld(existing.id, next.message, "you");
          continue;
        }
        this.db.insertHeld({ chatId, sessionId: null, what: "turn", message: next.message, origin: "you" });
        made++;
      }
    }
    this.followUps.clear();
    return made;
  }

  /** As the hive exits to restart: every chat turn's process ends with nothing written back. Returns how many. */
  standDownAll(): number {
    let killed = 0;
    for (const [chatId, running] of this.turns) {
      if (this.killed.has(running.turn)) continue;
      this.killed.add(running.turn);
      killed++;
      try {
        running.turn.kill();
      } catch (error) {
        this.log(`Ending chat ${chatId}'s process failed: ${String(error)}`);
      }
    }
    return killed;
  }

  /**
   * The held chat turns carry on, oldest first, each with a note: after the restart (once recoverAfterRestart has run),
   * on Cancel, or after a failed check. Returns how many started.
   */
  carryOnHeld(why: HeldWhy): number {
    let started = 0;
    for (const row of this.db.listHeld()) {
      if (!row.chatId) continue;
      this.db.deleteHeld(row.id);
      const chatId = row.chatId;
      if (!this.db.getChat(chatId) || this.deleting.has(chatId)) continue;
      started++;
      this.addChat(chatId, "hive", `${HELD_LEAD[why]}, so the project chat gets your message now.`);
      this.deliver(chatId, row.message);
      this.emitUpdated(chatId);
    }
    return started;
  }

  // ---------- retry when the limit lifts ----------

  /** At startup, after the hive's own recovery: pending retries with no hold standing run now, as at a lift by timer. */
  retryPendingIfNoHold(): void {
    if (this.deps.limit?.standing()) return;
    this.retryOnLift(liftWhy("timer", null));
  }

  /**
   * The limit lifted: every chat with a pending retry, oldest first, sends its last message again. The field goes first,
   * so it runs once; under the restart's gate, begin() holds it as the chat's held row.
   */
  private retryOnLift(why: string): void {
    const pending = this.db.listChats()
      .filter((c) => c.retryOnLift)
      .sort((a, b) => a.retryOnLift!.localeCompare(b.retryOnLift!));
    for (const chat of pending) this.retryChat(chat, why);
  }

  /**
   * One chat's pending retry. While its draft turn runs, the retry waits for the draft to end
   * (docs/changelog/2026-12-23-a-waiting-chat-reply-survives-a-draft.md).
   */
  private retryChat(chat: ChatRow, why: string): void {
    if (chat.draft?.status === "drafting" && !this.deleting.has(chat.id)) return;
    try {
      this.db.updateChat(chat.id, { retryOnLift: null });
      if (this.deleting.has(chat.id) || this.turns.has(chat.id) || chat.turnRunning) return;
      this.addChat(chat.id, "hive", `${why} The chat carries on.`);
      this.begin(chat.id, chat.lastMessage ?? "");
      this.emitUpdated(chat.id);
    } catch (error) {
      this.log(`Retrying chat ${chat.id} after the limit failed: ${String(error)}`);
    }
  }

  // ---------- turns ----------

  /**
   * A message for the session: it joins the running turn, or waits for it to end, or starts a new turn. A command never
   * joins a running turn, and whatever comes after it waits behind it
   * (docs/changelog/2026-12-23-command-list-with-slash.md).
   */
  private deliver(chatId: string, message: string): void {
    const running = this.turns.get(chatId);
    if (!running) return this.begin(chatId, message);
    const queued = this.followUps.get(chatId) ?? [];
    if (commandWord(message) === null && queued.length === 0 && running.turn.push(message)) return;
    this.followUps.set(chatId, [...queued, message]);
  }

  /** Starts a chat turn; one that can't start becomes an error line instead of a failed request. */
  private begin(chatId: string, message: string): void {
    try {
      this.startTurn(chatId, message, null);
    } catch (error) {
      this.addError(chatId, `Your message couldn't be sent: ${(error as Error).message}`);
      this.emitUpdated(chatId);
    }
  }

  private startTurn(chatId: string, message: string, draft: DraftKind | null): void {
    const row = this.db.getChat(chatId)!;
    const project = this.db.getProject(row.projectId)!;
    // A draft's message isn't yours: the message a reply at the limit waits to send again stays.
    if (draft === null) this.db.updateChat(chatId, { lastMessage: message });
    // While the restart's gate is up, your message waits in the chat's held row, and its session gets it after the
    // restart, on Cancel, or after a failed check (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md).
    if (this.deps.gate?.up && draft === null) {
      this.holdForRestart(chatId, message);
      return;
    }
    // Resolved before the turn is marked running, so a broken role file leaves no running turn behind.
    const role = this.deps.role(CHAT_ROLE);
    // A draft turn rides with its own role file's effort (docs/changelog/2026-12-31-effort-per-role.md).
    const effort = draft ? this.deps.role(draft === "phases" ? PHASES_ROLE : DRAFT_ROLE).effort : undefined;
    const rules = rulesBlock(this.deps.rulebook?.(row.projectId) ?? null, CHAT_ROLE);
    const hiveTools = this.chatTools(chatId, draft);
    // A draft turn answers with a report, and makes no files.
    const scratch = draft === null ? this.folders?.begin(chatId) ?? null : null;
    const extra = [scratch ? scratchBlock(scratch.dir) : null, rules].filter(Boolean).join("\n\n");
    let lastReply: string | null = null;
    this.db.updateChat(chatId, { turnRunning: true });
    this.emitUpdated(chatId);
    // A draft turn's output, a deleted chat's late output, and anything after the turn's end go nowhere.
    let live = true;
    const loud = () => live && draft === null && !this.deleting.has(chatId);

    let turn: RunningTurn;
    try {
      turn = this.deps.runner.start(
        {
          sessionId: row.sessionId,
          resume: row.existsYet,
          cwd: project.path,
          role,
          message,
          ...(draft ? { outputFormat: ROLE_TURNS[draft === "phases" ? PHASES_ROLE : DRAFT_ROLE]!.report! } : {}),
          ...(extra ? { extraInstructions: extra } : {}),
          writesOnlyIn: scratch?.dir ?? null,
          ...(effort ? { effort } : {}),
          ...(hiveTools ? { hiveTools } : {}),
        },
        {
          onTextDelta: (text) => {
            if (loud()) this.deps.hub.emit({ type: "projectChat.delta", chatId, text });
          },
          onTextBlock: (text) => {
            if (loud()) lastReply = this.addChat(chatId, "project-chat", text);
          },
          onActivity: (text) => {
            if (loud()) this.deps.hub.emit({ type: "projectChat.activity", chatId, text });
          },
          onChecklist: () => {},
          // A project chat has no feed page (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md, Non-goals).
          // Each message is a moment the session may have made a file.
          onMessage: () => {
            if (loud()) scratch?.look();
          },
          onSessionCreated: () => {
            if (live && !this.deleting.has(chatId)) this.db.updateChat(chatId, { existsYet: true });
          },
          canUseTool: (toolName, input, signal) => this.canUseTool(chatId, draft !== null, toolName, input, signal),
        },
      );
    } catch (error) {
      scratch?.end();
      // The turn never started: take its mark back, the way a turn's normal end does. Callers report it.
      this.db.updateChat(chatId, { turnRunning: false });
      this.emitUpdated(chatId);
      throw error;
    }
    this.turns.set(chatId, { turn, draft, startedAt: new Date().toISOString() });
    if (draft === null) {
      // What waited behind the turn that hit the limit goes once this one ends.
      const { retryOnLift, afterRetry } = this.db.getChat(chatId) ?? row;
      if (retryOnLift) this.db.updateChat(chatId, { retryOnLift: null });
      if (afterRetry.length > 0) {
        this.followUps.set(chatId, [...afterRetry, ...(this.followUps.get(chatId) ?? [])]);
        this.db.updateChat(chatId, { afterRetry: [] });
      }
    }

    void turn.done
      .catch((error: unknown): TurnOutcome => ({
        kind: "error",
        message: error instanceof Error ? error.message : String(error),
      }))
      .then((outcome) => {
        live = false;
        const made = scratch?.end() ?? [];
        // A turn killed as the hive exits to restart writes nothing: the chat stays marked running, and the next start
        // gives it its cut-off line.
        if (this.killed.has(turn)) return;
        const endWork = this.deps.gate?.begin();
        try {
          this.onTurnEnded(chatId, turn, draft, outcome, scratch ? { made, lastReply } : null);
        } finally {
          endWork?.();
        }
      })
      // Nothing thrown while handling a turn's end may become an unhandled rejection, which would stop the hive.
      .catch((error: unknown) => this.log(`Handling the end of a turn in chat ${chatId} failed: ${String(error)}`));
  }

  /**
   * The chat's own tools, from ROLE_TURNS, bound to the chat on every turn, draft turns too: a fixed list keeps the
   * prompt cache, and a resumed session never loses a tool its history calls. A draft turn's call is refused in text
   * (docs/specs/2026-12-08-project-chat-adds-ideas-when-you-ask.md, The chat's side).
   */
  private chatTools(chatId: string, draft: DraftKind | null): HiveTools | undefined {
    const { addIdea } = this.deps;
    const others = this.deps.tools?.(chatId);
    if (!addIdea && !others) return undefined;
    const answer = async (tool: HiveToolName, not: string, work: () => string | Promise<string>): Promise<string> => {
      if (draft !== null) return `${not}: this turn drafts for the person's form. Your report is the whole answer.`;
      if (this.deleting.has(chatId) || !this.db.getChat(chatId)) return `${not}: the chat is being deleted.`;
      try {
        return await work();
      } catch (error) {
        // The tool answers in text whatever went wrong, so nothing throws into the session.
        if (!(error instanceof HttpError)) this.log(`${tool} in chat ${chatId} failed: ${String(error)}`);
        return `${not}: ${error instanceof Error ? error.message : String(error)}`;
      }
    };
    let starts = 0; // this turn's, a start under way included: the tools are bound anew for every turn
    return {
      ...(addIdea ? {
        addIdea: ({ title, text, waitsFor, images }) => answer("add_idea", "Not added", async () => {
          const card = addIdea(chatId, title, await this.withPictures(chatId, text, images), waitsFor);
          const project = this.db.getProject(card.projectId)?.name ?? "";
          const waits = card.waitsFor.map((link) => `“${link.title}”`).join(", ");
          return `Added the idea “${card.title}” to the Ideas lane of ${project}.${waits ? ` It waits for ${waits}.` : ""}`;
        }),
      } : {}),
      ...(others ? {
        listCards: () => answer("list_cards", "Not listed", () => others.listCards()),
        readCard: (input) => answer("read_card", "Not read", () => others.readCard(input)),
        addPhases: (input) => answer("add_phases", "Not added", async () => {
          const phases: { title: string; text: string }[] = [];
          for (const { title, text, images } of input.phases) phases.push({ title, text: await this.withPictures(chatId, text, images) });
          return others.addPhases({ ...input, phases });
        }),
        startIdea: (input) => answer("start_idea", "Not started", async () => {
          if (starts >= STARTS_PER_TURN) {
            throw new HttpError(409, `This turn has started ${STARTS_PER_TURN} ideas, the most for one turn. Tell the person which are left.`);
          }
          starts++;
          try {
            return await others.startIdea(input);
          } catch (error) {
            starts--;
            throw error;
          }
        }),
        editIdea: (input) => answer("edit_idea", "Not changed", () => others.editIdea(input)),
      } : {}),
    };
  }

  private onTurnEnded(
    chatId: string, turn: RunningTurn, draft: DraftKind | null, outcome: TurnOutcome,
    scratch: { made: string[]; lastReply: string | null } | null,
  ): void {
    if (this.turns.get(chatId)?.turn === turn) this.turns.delete(chatId);
    const stopped = this.stopping.delete(chatId);
    // A deleted chat: nothing is written back.
    if (this.deleting.has(chatId) || !this.db.getChat(chatId)) {
      this.deleting.delete(chatId);
      this.followUps.delete(chatId);
      this.folders?.remove(chatId);
      return;
    }
    if (scratch) this.showFiles(chatId, scratch.made, scratch.lastReply);
    // A reply ended: unread until you look, unless you stopped it yourself, it's a draft (the form shows it), or it hit
    // the plan's limit and runs again by itself once the limit lifts.
    const limited = outcome.kind === "error" && outcome.apiError?.kind === "limit";
    const replied = draft === null && !stopped && !limited;
    this.db.updateChat(chatId, { turnRunning: false, ...(replied ? { repliedAt: new Date().toISOString() } : {}) });
    // The plan's limit: the one hive hold is set, marking nothing as notified, so the first hands-off card that waits on
    // it still sends the Usage limit notification; a chat turn is sent again when it lifts.
    if (outcome.kind === "error" && !stopped && outcome.apiError?.kind === "limit" && this.deps.limit) {
      this.deps.limit.hit({
        type: outcome.apiError.limit?.type ?? "unknown", resetsAt: outcome.apiError.limit?.resetsAt ?? null, cardId: null,
        notice: "none",
      });
      if (draft === null) this.db.updateChat(chatId, { retryOnLift: new Date().toISOString() });
    }
    // A question still waiting on this turn goes with it (it failed, or was stopped before it could ask).
    const waiter = this.waiters.get(chatId);
    const aborted = this.aborted.get(chatId);
    this.aborted.delete(chatId);
    if (waiter || (aborted !== undefined && this.db.getChat(chatId)?.pending?.id === aborted)) {
      this.waiters.delete(chatId);
      waiter?.cancel();
      this.db.updateChat(chatId, { pending: null });
      this.deps.hub.emit({ type: "projectChat.pending", chatId, pending: null });
    }

    if (draft) this.onDraftEnded(chatId, draft, outcome, stopped);
    else if (outcome.kind === "error" && !stopped) this.addError(chatId, outcome.message);

    this.deps.hub.emit({ type: "projectChat.activity", chatId, text: null });
    this.emitUpdated(chatId);

    // This turn hit the limit and runs again once it lifts: a follow-up started now would take that retry's place, so they
    // wait for it, stored, as the limit can outlast this run of the hive.
    const waits = this.db.getChat(chatId);
    const behind = this.followUps.get(chatId);
    if (waits?.retryOnLift && behind) {
      this.followUps.delete(chatId);
      this.db.updateChat(chatId, { afterRetry: [...waits.afterRetry, ...behind] });
    }

    // A group at a time: the words up to a command joined, then the command alone. While the restart's gate is up no
    // turn starts, so each group becomes a held row of its own at once.
    let began = false;
    for (
      let next = takeFollowUp(this.followUps.get(chatId) ?? []); next;
      next = this.deps.gate?.up ? takeFollowUp(next.rest) : null
    ) {
      if (next.rest.length) this.followUps.set(chatId, next.rest);
      else this.followUps.delete(chatId);
      this.begin(chatId, next.message);
      began = true;
    }
    if (began) return;
    // The limit lifted while the draft ran: the reply that waited for it goes now.
    const row = draft === null || this.deps.limit?.standing() ? undefined : this.db.getChat(chatId);
    if (row?.retryOnLift) this.retryChat(row, liftWhy("timer", null));
  }

  /** The files a turn made or changed, a stopped or failed one too, go on its last reply, or on a line of their own. */
  private showFiles(chatId: string, made: string[], lastReply: string | null): void {
    if (made.length > 0 && !(lastReply && this.db.setChatEventFiles(lastReply, made))) {
      this.addChat(chatId, "hive", filesMadeLine(made.length), { files: made });
    }
    this.deps.hub.emit({ type: "projectChat.files", chatId });
  }

  /** ready with the drafted title and text, or phases; failed with the reason; nothing when it was stopped. */
  private onDraftEnded(chatId: string, kind: DraftKind, outcome: TurnOutcome, stopped: boolean): void {
    if (stopped || (outcome.kind === "ok" && outcome.interrupted)) {
      this.db.updateChat(chatId, { draft: null });
      return;
    }
    if (outcome.kind === "error") {
      this.db.updateChat(chatId, { draft: failed(`The draft failed: ${outcome.message}`, kind) });
      return;
    }
    if (kind === "phases") {
      const result = parsePhasesDraftReport(outcome.report);
      this.db.updateChat(chatId, {
        draft: "reason" in result
          ? failed(result.reason, kind)
          : { status: "ready", kind, title: "", text: "", reason: "", phases: result.phases },
      });
      return;
    }
    const result = parseIdeaDraftReport(outcome.report);
    this.db.updateChat(chatId, {
      draft: "reason" in result ? failed(result.reason) : { status: "ready", kind: "idea", title: result.title, text: result.text, reason: "", phases: [] },
    });
  }

  private async canUseTool(
    chatId: string, draft: boolean, toolName: string, input: Record<string, unknown>, signal: AbortSignal,
  ): Promise<ToolDecision> {
    if (this.deleting.has(chatId) || !this.db.getChat(chatId)) {
      return { behavior: "deny", message: "The chat is being deleted.", interrupt: true };
    }
    // Anything else that reaches here is a permission request auto mode passed on: a chat never needs to change anything.
    // Its own folder never asks: the runner's hook lets the file tools write there (writesOnlyIn).
    if (toolName !== "AskUserQuestion") {
      return {
        behavior: "deny",
        message: this.folders && !draft
          ? `A project chat changes nothing outside its scratch folder, ${this.folders.dir(chatId)}.`
          : "A project chat doesn't change anything.",
      };
    }
    if (draft) return { behavior: "deny", message: "Draft from what you have; leave open points in the text." };

    // A chat shows one question at a time. A second one asked beside it would replace it, and the first would wait for good.
    if (this.waiters.has(chatId)) {
      return { behavior: "deny", message: "Another question of yours still waits for the person. Ask this one after its answer." };
    }

    const item: PendingItem = { id: randomUUID(), kind: "question", questions: toQuestions(input.questions) };
    this.db.updateChat(chatId, { pending: item });
    this.deps.hub.emit({ type: "projectChat.pending", chatId, pending: item });
    this.emitUpdated(chatId);

    let reply: QuestionReply;
    try {
      reply = await new Promise<QuestionReply>((resolve, reject) => {
        this.waiters.set(chatId, { itemId: item.id, resolve, cancel: () => reject(new Error("cancelled")) });
        if (signal.aborted) reject(new Error("aborted"));
        else signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      });
    } catch {
      if (this.waiters.get(chatId)?.itemId === item.id) this.waiters.delete(chatId);
      // Stop aborts the call before the turn ends, and the turn's end closes the question.
      this.aborted.set(chatId, item.id);
      return { behavior: "deny", message: "The question was withdrawn.", interrupt: true };
    }
    // Chat about this, pressed or in words: no interrupt, so the turn says it's listening, or replies to your words.
    // Images in them follow in a message of their own (answerQuestion), and the result says so.
    if ("talk" in reply) return { behavior: "deny", message: talkResult() };
    if ("chat" in reply) return { behavior: "deny", message: chatResult(imagesLater(reply.chat), "talk") };
    return { behavior: "allow", updatedInput: { ...input, answers: answersWithImagesLater(reply.answers) } };
  }

  // ---------- helpers ----------

  /**
   * A message row, and its id. `cardId` is set only on a "Made an idea" note, and stays in the row for good; `files` only
   * on the hive's line for a turn that made files and wrote nothing.
   */
  private addChat(
    chatId: string, from: ChatAuthor, text: string, extra: { cardId?: string; files?: string[] } = {},
  ): string {
    const item: ChatItem = { kind: "message", id: randomUUID(), at: new Date().toISOString(), from, text, ...extra };
    this.db.addChatEvent(chatId, "chat", { from, text, ...extra }, item.id, item.at);
    this.deps.hub.emit({ type: "projectChat.message", chatId, item });
    return item.id;
  }

  /** An error line. A chat has no lane actions: you carry on by sending a message. */
  private addError(chatId: string, message: string): void {
    const item: ChatItem = { kind: "error", id: randomUUID(), at: new Date().toISOString(), message, actions: [] };
    this.db.addChatEvent(chatId, "error", { message }, item.id, item.at);
    this.deps.hub.emit({ type: "projectChat.message", chatId, item });
  }

  private setDraft(chatId: string, draft: IdeaDraft | null): void {
    this.db.updateChat(chatId, { draft });
    this.emitUpdated(chatId);
  }

  private emitUpdated(chatId: string): void {
    const row = this.db.getChat(chatId);
    if (row) this.deps.hub.emit({ type: "projectChat.updated", chat: chatSummary(row) });
  }

  private requireChat(chatId: string): ChatRow {
    const row = this.deleting.has(chatId) ? undefined : this.db.getChat(chatId);
    if (!row) throw new HttpError(404, "No such chat.");
    return row;
  }
}

const failed = (reason: string, kind: DraftKind = "idea"): IdeaDraft => ({ status: "failed", kind, title: "", text: "", reason, phases: [] });

/** A note without its card link, for a card that no longer exists. */
function withoutCard(item: Extract<ChatItem, { kind: "message" }>): ChatItem {
  const { cardId: _gone, ...rest } = item;
  return rest;
}
