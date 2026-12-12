// The notifier (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md, How to verify): a real Hive and project
// chats on a fake runner, and a fake sender and sounds, so nothing reaches Notification Center or the speakers. The
// settle delay is short here. The sound and texts: docs/specs/2026-11-30-notification-sounds-and-texts.md.
import { realpathSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatItem, ForYouItem, HiveEvent, SettingsResponse } from "@hive/shared";
import { ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import {
  MacSystemSounds, Notifier, platformNotifications, Presence, TerminalNotifierSender, WindowsSounds, WindowsToastSender,
  type LimitNotice,
  replyLine,
} from "./notifications";
import type { RunResult } from "./notifications/sender";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import type { Role } from "./sessions/types";
import {
  FakeProbe, FakeRunner, FakeSender, FakeSounds, makeRepo, makeSpecFormat, waitFor, type TempRepo,
} from "./testing";

const SETTLE = 40;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Long enough for any wait to have settled and been sent. */
const quiet = () => pause(SETTLE * 5);
const signal = () => new AbortController().signal;
const role = (name: string): Role => ({ name, model: "opus", kind: "conversation", instructions: `Be the ${name}.` });
const ask = (question: string) => ({
  questions: [{ question, header: "Q", multiSelect: false, options: [{ label: "Yes", description: "" }, { label: "No", description: "" }] }],
});

describe("notifications", () => {
  let db: HiveDb;
  let hub: EventHub;
  let runner: FakeRunner;
  let chats: ProjectChats;
  let hive: Hive;
  let sender: FakeSender;
  let sounds: FakeSounds;
  let presence: Presence;
  let notifier: Notifier | null;
  let format: ReturnType<typeof makeSpecFormat>;
  let events: HiveEvent[];
  const repos: TempRepo[] = [];
  const hives: Hive[] = [];

  const newHive = () => {
    const made = new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-11-29", ports: fakePorts(), apps: fakeApps(), chats,
    });
    hives.push(made);
    return made;
  };
  const start = (over: Hive = hive, settleMs = SETTLE, limit?: { notice(): LimitNotice | null }) => {
    notifier = new Notifier({
      hive: over, chats, db, hub, sender, sounds, presence, ports: [4317, 5173], hivePort: 4317, settleMs, log: () => {},
      limit,
    });
    return notifier;
  };

  beforeEach(() => {
    db = new HiveDb(":memory:");
    hub = new EventHub();
    events = [];
    hub.subscribe((e) => events.push(e));
    runner = new FakeRunner();
    format = makeSpecFormat();
    chats = new ProjectChats({ db, hub, runner, role, log: () => {} });
    hive = newHive();
    sender = new FakeSender();
    sounds = new FakeSounds();
    presence = new Presence();
    notifier = null;
  });
  afterEach(() => {
    notifier?.close();
    for (const h of hives.splice(0)) h.close();
    for (const r of repos.splice(0)) r.cleanup();
    format.cleanup();
    db.close();
  });

  async function project() {
    const repo = makeRepo();
    repos.push(repo);
    await hive.addProject(repo.root);
    return hive.board().projects.find((p) => p.path === realpathSync(repo.root))!;
  }

  /** A card in Refine with its product owner's first turn running. */
  async function inRefine(projectId: string, title = "Printer font size") {
    const card = hive.createCard(projectId, title, "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = runner.last;
    po.handlers.onSessionCreated();
    return { id: card.id, po };
  }

  /** A Refine card whose product owner's turn has ended: it waits for your reply. */
  async function waiting(projectId: string, title?: string) {
    const card = await inRefine(projectId, title);
    await card.po.end();
    return card;
  }

  /** You reply, and the product owner's next turn ends: a new wait on the same card. */
  async function replyAndWait(id: string) {
    await hive.sendMessage(id, "Per printer.");
    await runner.last.end();
  }

  describe("a Refine card's first turn ends (How to verify 1)", () => {
    it("sends one notification in For you's words that opens the card, and nothing more while it waits", async () => {
      const p = await project();
      start();
      const { id } = await waiting(p.id);
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toEqual({
        title: "repo",
        subtitle: "Printer font size",
        message: "Reply to the product owner, or say Good.",
        open: `http://127.0.0.1:4317/cards/${id}`,
        group: `hive-${id}`,
        sound: "default",
      });
      hub.emit({ type: "card.updated", card: hive.board().cards[0]! });
      await quiet();
      expect(sender.sent).toHaveLength(1);
    });

    it("links to the origin the page reported, and plays no sound when Sound is off", async () => {
      const p = await project();
      start();
      presence.open("tab");
      notifier!.reportPresence("tab", false, "http://localhost:5173");
      await notifier!.patchSettings({ sound: "none" });
      const { id } = await waiting(p.id);
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toMatchObject({ open: `http://localhost:5173/cards/${id}`, sound: "none" });
    });
  });

  describe("the page in front, and one notification per wait (How to verify 2)", () => {
    it("stays quiet while a tab is in front, and sends once Stay quiet is off", async () => {
      const p = await project();
      start();
      presence.open("tab");
      notifier!.reportPresence("tab", true, "http://127.0.0.1:4317");
      const { id } = await waiting(p.id);
      await quiet();
      expect(sender.sent).toEqual([]);

      await notifier!.patchSettings({ quietInFront: false });
      await replyAndWait(id);
      await waitFor(() => sender.sent.length === 1);
      await quiet();
      expect(sender.sent).toHaveLength(1);
    });

    it("sends again once the tab's stream closes, since a closed page can't keep the hive quiet", async () => {
      const p = await project();
      start();
      presence.open("tab");
      notifier!.reportPresence("tab", true, undefined);
      presence.close("tab");
      await waiting(p.id);
      await waitFor(() => sender.sent.length === 1);
    });

    it("notifies a new wait on the same card again", async () => {
      const p = await project();
      start();
      const { id } = await waiting(p.id);
      await waitFor(() => sender.sent.length === 1);
      await replyAndWait(id);
      await waitFor(() => sender.sent.length === 2);
      await quiet();
      expect(sender.sent).toHaveLength(2);
    });

    it("sends nothing for a wait that ends within the settle delay", async () => {
      const p = await project();
      start(hive, 300);
      const { id, po } = await inRefine(p.id);
      await po.end();
      await hive.sendMessage(id, "Per printer.");
      await pause(700);
      expect(sender.sent).toEqual([]);
    });
  });

  // docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Ready, on Home.
  describe("an idea whose card lands", () => {
    it("sends one Ready for you notification once the card it waits for is on main", async () => {
      const p = await project();
      const a = hive.createCard(p.id, "Phase 1", "The first phase.").id;
      db.updateCard(a, { lane: "ship", state: "working" });
      const b = hive.createCard(p.id, "Phase 2", "The second phase.", null, undefined, [a]).id;
      start();
      await quiet();
      expect(sender.sent).toEqual([]);
      const landing = hive as unknown as { finishLanding(id: string, landed: object): Promise<void> };
      await landing.finishLanding(a, {
        commit: "abc1234def", subject: "Phase 1", base: "main", remote: false, checkout: "updated",
      });
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toMatchObject({
        subtitle: "Phase 2", message: "“Phase 1” is on main. Start it when you're ready.", group: `hive-${b}`,
      });
      hub.emit({ type: "card.updated", card: hive.board().cards.find((c) => c.id === b)! });
      await quiet();
      expect(sender.sent).toHaveLength(1);
    });
  });

  // docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, How to verify
  describe("an idea that waits for two cards", () => {
    it("sends one notification when the second lands, from another project, and none on later events", async () => {
      const p = await project();
      const q = await project();
      const a = hive.createCard(p.id, "Phase 1", "The first phase.").id;
      const far = hive.createCard(q.id, "Far", "Another project's.").id;
      for (const id of [a, far]) db.updateCard(id, { lane: "ship", state: "working" });
      const b = hive.createCard(p.id, "Phase 2", "The second phase.", null, undefined, [a, far]).id;
      start();
      const landing = hive as unknown as { finishLanding(id: string, landed: object): Promise<void> };
      const landed = { commit: "abc1234def", subject: "It", base: "main", remote: false, checkout: "updated" };
      await landing.finishLanding(a, landed);
      await quiet();
      expect(sender.sent).toEqual([]);
      await landing.finishLanding(far, landed);
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toMatchObject({
        subtitle: "Phase 2", message: "Both cards it waited for are on main. Start it when you're ready.", group: `hive-${b}`,
      });
      for (const id of [a, b, far]) hub.emit({ type: "card.updated", card: hive.board().cards.find((c) => c.id === id)! });
      await quiet();
      expect(sender.sent).toHaveLength(1);
    });
  });

  describe("a restart, and project chats (How to verify 3)", () => {
    it("sends nothing for what was already waiting when the notifier starts", async () => {
      const p = await project();
      await waiting(p.id, "First");
      await waiting(p.id, "Second");
      expect(hive.forYou().items).toHaveLength(2);
      start();
      await quiet();
      expect(sender.sent).toEqual([]);
    });

    it("still notifies a turn the restart cut off, once recovery stops the card", async () => {
      const p = await project();
      await waiting(p.id, "Waiting");
      const cut = await inRefine(p.id, "Cut off");
      // The hive stops while the product owner's turn runs; a new one starts on the same database.
      const restarted = newHive();
      start(restarted);
      restarted.recoverAfterRestart();
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toMatchObject({
        subtitle: "Cut off",
        message: expect.stringContaining("cut off"),
        open: `http://127.0.0.1:4317/cards/${cut.id}`,
      });
      await quiet();
      expect(sender.sent).toHaveLength(1);
    });

    it("sends a project chat's question, titled with the chat, opening the chat", async () => {
      const p = await project();
      start();
      const { id } = chats.create(p.id, "Explain the board to me. Then ask.");
      void runner.last.handlers.canUseTool("AskUserQuestion", ask("Which part should I explain?"), signal());
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toEqual({
        title: "repo",
        subtitle: `Chat: ${chats.detail(id).title}`,
        message: "Which part should I explain?",
        open: `http://127.0.0.1:4317/projects/${p.id}/chat/${id}`,
        group: `hive-${id}`,
        sound: "default",
      });
    });

    it("seeds a chat's question that was waiting at startup", async () => {
      const p = await project();
      chats.create(p.id, "Explain the board to me.");
      void runner.last.handlers.canUseTool("AskUserQuestion", ask("Which part?"), signal());
      await waitFor(() => db.listChats()[0]!.pending !== null);
      start();
      await quiet();
      expect(sender.sent).toEqual([]);
    });
  });

  describe("the switches (How to verify 4)", () => {
    it("silences Your turn while another project's card question still notifies, and never sends the silenced wait", async () => {
      const a = await project();
      const b = await project();
      start();
      await notifier!.patchSettings({ kinds: { "your-turn": false } });
      await waiting(a.id, "Quiet");
      const asking = await inRefine(b.id, "Asking");
      void asking.po.handlers.canUseTool("AskUserQuestion", ask("Per printer or all?"), signal());
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toMatchObject({ subtitle: "Asking", message: "Per printer or all?" });

      await notifier!.patchSettings({ kinds: { "your-turn": true } });
      await quiet();
      expect(sender.sent).toHaveLength(1);
    });

    it("still notifies a project whose stored notify is false: the switch is kept but not read", async () => {
      const a = await project();
      const b = await project();
      start();
      hive.updateProject(a.id, { notify: false });
      await waiting(a.id, "Quiet");
      await waiting(b.id, "Loud");
      await waitFor(() => sender.sent.length === 2);
      expect(sender.sent.map((s) => s.subtitle).sort()).toEqual(["Loud", "Quiet"]);
    });

    it("sends nothing while notifications are off, and nothing later for what waited meanwhile", async () => {
      const p = await project();
      start();
      await notifier!.patchSettings({ enabled: false });
      const { id } = await waiting(p.id);
      await quiet();
      await notifier!.patchSettings({ enabled: true });
      await quiet();
      expect(sender.sent).toEqual([]);
      await replyAndWait(id);
      await waitFor(() => sender.sent.length === 1);
    });

    it("sends nothing when the helper can't be used", async () => {
      const p = await project();
      sender.state = { ...sender.state, helper: null };
      start();
      await waiting(p.id);
      await quiet();
      expect(sender.sent).toEqual([]);
    });

    it("cuts a message over 200 characters, with an ellipsis", async () => {
      const p = await project();
      start();
      const { po } = await inRefine(p.id);
      await po.end({ kind: "error", message: `The turn failed: ${"x".repeat(300)}` });
      await waitFor(() => sender.sent.length === 1);
      const message = sender.sent[0]!.message;
      expect([...message]).toHaveLength(200);
      expect(message.endsWith("…")).toBe(true);
      expect(message.startsWith("The turn failed: xxx")).toBe(true);
    });

    it("sends settings.updated with the failure when a send fails", async () => {
      const p = await project();
      sender.next = { ok: false, message: "Notifications are turned off for this application." };
      start();
      await waiting(p.id);
      await waitFor(() => events.some((e) => e.type === "settings.updated" && e.settings.status.lastFailure !== null));
      const update = events.findLast((e) => e.type === "settings.updated") as { settings: SettingsResponse };
      expect(update.settings.status.lastFailure).toMatchObject({
        message: "Notifications are turned off for this application.",
      });
      expect(update.settings.notifications.enabled).toBe(true);
    });
  });

  describe("settings and the test notification", () => {
    it("serves the switches with a fresh status, and sends settings.updated on every patch", async () => {
      start();
      const before = await notifier!.settings();
      expect(before.notifications.enabled).toBe(true);
      expect(sender.statusCalls.at(-1)).toEqual({ fresh: "page" });
      events.length = 0;
      const after = await notifier!.patchSettings({ sound: "none" });
      expect(after.notifications.sound).toBe("none");
      expect(after.sounds).toEqual(["Basso", "Glass", "Hero", "Tink"]);
      expect(events).toEqual([{ type: "settings.updated", settings: after }]);
      await expect(notifier!.patchSettings({ sound: "off" })).rejects.toMatchObject({ status: 400 });
      await expect(notifier!.patchSettings({ sound: false })).rejects.toMatchObject({ status: 400 });
    });

    it("sends a test that reads as the card example and opens Settings, whatever the switches say", async () => {
      start();
      await notifier!.patchSettings({ enabled: false });
      expect(await notifier!.test()).toEqual({ ok: true });
      expect(sender.sent).toEqual([{
        title: "flux", subtitle: "Adjustable printer font size", message: "Round the font size up or down?",
        open: "http://127.0.0.1:4317/settings", group: "hive-test", sound: "default",
      }]);
      sender.next = { ok: false, message: "boom" };
      expect(await notifier!.test()).toEqual({ ok: false, message: "boom" });
    });

    it("fills the test with the saved texts and plays the saved sound (How to verify 2)", async () => {
      start();
      await notifier!.patchSettings({ sound: "Glass", texts: { title: "{project} · {lane}", message: "{kind}: {what}" } });
      expect(await notifier!.test()).toEqual({ ok: true });
      expect(sender.sent).toEqual([{
        title: "flux · Build", subtitle: "Adjustable printer font size", message: "Questions: Round the font size up or down?",
        open: "http://127.0.0.1:4317/settings", group: "hive-test", sound: "Glass",
      }]);
    });

    it("looks for the helper afresh before a test send, so an install or uninstall since the page loaded counts", async () => {
      const files = new Set<string>();
      const runs: string[][] = [];
      const ok: RunResult = { code: 0, stdout: "", stderr: "", timedOut: false, error: null };
      const real = new TerminalNotifierSender({
        platform: "darwin",
        exists: (path) => files.has(path),
        run: async (file, args) => {
          if (!files.has(file)) return { ...ok, code: null, error: `spawn ${file} ENOENT` };
          runs.push(args);
          return args[0] === "-version" ? { ...ok, stdout: "terminal-notifier 3.1.0.\n" } : ok;
        },
        path: "/usr/bin",
        now: () => new Date(),
        log: () => {},
        image: null,
      });
      notifier = new Notifier({
        hive, chats, db, hub, sender: real, sounds, presence, ports: [4317], hivePort: 4317, settleMs: SETTLE, log: () => {},
      });

      // The page loads: not installed. You install it, and press Send a test notification within the minute.
      expect((await notifier.settings()).status.helper).toBeNull();
      files.add("/opt/homebrew/bin/terminal-notifier");
      expect(await notifier.test()).toEqual({ ok: true });
      expect(runs.some((args) => args.includes("Adjustable printer font size"))).toBe(true);

      // The page loads again: installed. You uninstall it, and press the button again within the minute.
      expect((await notifier.settings()).status.helper).not.toBeNull();
      files.clear();
      expect(await notifier.test()).toEqual({ ok: false, message: "terminal-notifier isn't installed, so nothing is sent." });
      const after = await notifier.settings();
      expect(after.status).toMatchObject({ helper: null, lastFailure: null });
    });

    it("drops a saved page origin on a port this run doesn't use", () => {
      db.setSetting("pageOrigin", "http://127.0.0.1:5999");
      start();
      expect(db.getSetting("pageOrigin")).toBeUndefined();
    });
  });

  describe("the sound and the texts (docs/specs/2026-11-30-notification-sounds-and-texts.md)", () => {
    /** A For you that lists what the test puts in it, for a card in a lane the real board would take long to reach. */
    const listing = (items: ForYouItem[]) => ({ forYou: () => ({ items }) }) as unknown as Hive;
    const buildQuestion = (overrides: Partial<ForYouItem> = {}): ForYouItem => ({
      card: { id: "c1", projectId: "p1", title: "Printer font size", lane: "build", state: "needs-you", moveError: null, queuePlace: null },
      projectName: "flux",
      projectColor: "blue",
      since: "2026-11-30T08:00:00.000Z",
      kind: "question",
      text: "Round the font size up or down?",
      pending: null,
      actions: [],
      ...overrides,
    } as ForYouItem);

    it("sends a Build card's question with the picked sound and its own project and lane (How to verify 2)", async () => {
      const items: ForYouItem[] = [];
      start(listing(items));
      await notifier!.patchSettings({ sound: "Glass", texts: { title: "{project} · {lane}", subtitle: "{card} ({kind})" } });
      items.push(buildQuestion());
      hub.emit({ type: "card.updated", card: buildQuestion().card });
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toEqual({
        title: "flux · Build",
        subtitle: "Printer font size (Questions)",
        message: "Round the font size up or down?",
        open: "http://127.0.0.1:4317/cards/c1",
        group: "hive-c1",
        sound: "Glass",
      });
    });

    it("applies texts saved during the settle delay to the wait that's sent", async () => {
      const items: ForYouItem[] = [];
      start(listing(items), SETTLE * 3);
      items.push(buildQuestion({ card: { ...buildQuestion().card, lane: "tryit" }, kind: "try-it", text: "Try the app." }));
      hub.emit({ type: "card.updated", card: buildQuestion().card });
      await pause(SETTLE);
      expect(sender.sent).toEqual([]);
      await notifier!.patchSettings({ texts: { title: "{lane}: {project}" } });
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toMatchObject({ title: "Try it: flux", subtitle: "Printer font size", message: "Try the app." });
    });

    it("fills a project chat's lane as empty and its kind as Project chat questions, and leaves an empty subtitle out (How to verify 3)", async () => {
      const p = await project();
      start();
      await notifier!.patchSettings({ texts: { title: "[{lane}] {project}", subtitle: "", message: "{kind} · {what}" } });
      chats.create(p.id, "Explain the board to me. Then ask.");
      void runner.last.handlers.canUseTool("AskUserQuestion", ask("Which part should I explain?"), signal());
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toMatchObject({
        title: "[] repo",
        subtitle: "",
        message: "Project chat questions · Which part should I explain?",
      });
    });

    it("sends a project chat's reply you haven't seen under Your turn in a chat, and withdraws it once you read it", async () => {
      sender = new FakeSender({ toasts: true });
      const p = await project();
      start();
      await notifier!.patchSettings({ texts: { title: "{project}", subtitle: "{card}", message: "{kind} · {what}" } });
      const { id } = chats.create(p.id, "How does a card move? Explain it.");
      runner.last.handlers.onTextBlock("## Through board/moves.ts\n\nEach report field decides it.");
      await runner.last.end();
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toMatchObject({
        title: "repo",
        subtitle: "Chat: How does a card move?",
        message: "Your turn in a chat · Replied: Through board/moves.ts",
        open: `http://127.0.0.1:4317/projects/${p.id}/chat/${id}`,
        group: `hive-${id}`,
      });
      chats.read(id);
      await waitFor(() => sender.withdrawn.includes(`hive-${id}`));
      await quiet();
      expect(sender.sent).toHaveLength(1);
    });

    it("sends no reply you read within the settle delay, as when the chat is in front of you", async () => {
      const p = await project();
      start(hive, SETTLE * 3);
      const { id } = chats.create(p.id, "How does a card move? Explain it.");
      await runner.last.end();
      chats.read(id);
      await quiet();
      expect(sender.sent).toEqual([]);
    });

    it("sends, and shows, a stored sound missing from the folder as macOS default, and keeps it stored", async () => {
      const p = await project();
      db.setSetting("notifications", { sound: "Glass" });
      sounds.sounds = ["Basso"];
      start();
      expect((await notifier!.settings()).notifications.sound).toBe("default");
      const patched = await notifier!.patchSettings({ quietInFront: false });
      expect(patched.notifications.sound).toBe("default");
      expect(db.getSetting<{ sound: unknown }>("notifications")!.sound).toBe("Glass");
      await waiting(p.id);
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]!.sound).toBe("default");
      // The sound comes back, and so does the choice.
      sounds.sounds = ["Basso", "Glass"];
      expect((await notifier!.settings()).notifications.sound).toBe("Glass");
    });

    it("reads an old Sound switch as None or macOS default, and the untouched texts as today's (How to verify 1)", async () => {
      start();
      db.setSetting("notifications", { sound: false });
      expect((await notifier!.settings()).notifications).toMatchObject({
        sound: "none", texts: { title: "{project}", subtitle: "{card}", message: "{what}" },
      });
      db.setSetting("notifications", { sound: true });
      expect((await notifier!.settings()).notifications.sound).toBe("default");
    });

    it("plays a listed sound through the sounds, whatever the switches say, and touches no setting (How to verify 1)", async () => {
      start();
      await notifier!.patchSettings({ enabled: false });
      const before = db.getSetting("notifications");
      events.length = 0;
      expect(await notifier!.playSound({ sound: "Glass" })).toEqual({ ok: true });
      expect(sounds.played).toEqual(["Glass"]);
      expect(db.getSetting("notifications")).toEqual(before);
      expect(events).toEqual([]);
      expect(sender.sent).toEqual([]);
      sounds.next = { ok: false, message: "afplay exited with code 1." };
      expect(await notifier!.playSound({ sound: "Hero" })).toEqual({ ok: false, message: "afplay exited with code 1." });
    });

    it("refuses to play None, macOS default, an unknown name or a non-string with 400", async () => {
      start();
      for (const body of [{ sound: "none" }, { sound: "default" }, { sound: "Loud" }, { sound: 3 }, {}, null]) {
        await expect(notifier!.playSound(body)).rejects.toMatchObject({ status: 400 });
      }
      expect(sounds.played).toEqual([]);
    });

    it("answers that sounds need macOS or Windows elsewhere", async () => {
      sounds.platform = "other";
      start();
      expect(await notifier!.playSound({ sound: "Glass" })).toEqual({ ok: false, message: "Sounds need macOS or Windows." });
      expect(sounds.played).toEqual([]);
    });
  });

  describe("the hive's icon on notifications (docs/specs/2026-11-30-hive-icon-in-the-header-as-favicon-and-i.md)", () => {
    const IMAGE = "/hive/assets/hive-icon.png";
    const HELPER = "/opt/homebrew/bin/terminal-notifier";
    /** A real sender on fake deps where the helper and the image both exist; `runs` holds every send's arguments. */
    const withImage = () => {
      const runs: string[][] = [];
      const ok: RunResult = { code: 0, stdout: "", stderr: "", timedOut: false, error: null };
      const real = new TerminalNotifierSender({
        platform: "darwin",
        exists: (path) => path === HELPER || path === IMAGE,
        run: async (_file, args) => {
          if (args[0] === "-version") return { ...ok, stdout: "terminal-notifier 3.1.0.\n" };
          runs.push(args);
          return ok;
        },
        path: "/usr/bin",
        now: () => new Date(),
        log: () => {},
        image: IMAGE,
      });
      notifier = new Notifier({
        hive, chats, db, hub, sender: real, sounds, presence, ports: [4317, 5173], hivePort: 4317, settleMs: SETTLE, log: () => {},
      });
      return runs;
    };

    it("runs the helper with -contentImage for Settings' test notification (How to verify 3)", async () => {
      const runs = withImage();
      expect(await notifier!.test()).toEqual({ ok: true });
      expect(runs).toHaveLength(1);
      expect(runs[0]!.slice(-2)).toEqual(["-contentImage", IMAGE]);
    });

    it("runs the helper with -contentImage for a Refine card's For you notification (How to verify 4)", async () => {
      const p = await project();
      const runs = withImage();
      await waiting(p.id);
      await waitFor(() => runs.length === 1);
      expect(runs[0]!.slice(-2)).toEqual(["-contentImage", IMAGE]);
      expect(runs[0]).toContain("Reply to the product owner, or say Good.");
    });
  });

  describe("the usage-limit notice (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md)", () => {
    const usageEvent = (): HiveEvent => ({
      type: "usage.updated",
      usage: { status: "ok", windows: [], tips: null, readAt: null, error: null, nextReadAt: null, limit: null },
    });
    let current: LimitNotice | null;
    const notice = (over: Partial<LimitNotice> = {}): LimitNotice => ({
      key: "limit:five_hour@2026-11-30T15:50:00Z", cardId: "card-1", projectId: "p", project: "repo", card: "Printer font size",
      lane: "Build", what: "5-hour limit hit \u00b7 resets 15:50", ...over,
    });
    const limit = { notice: () => current };
    const tick = () => hub.emit({ type: "turn.ended", cardId: "c1" });

    beforeEach(() => {
      current = null;
    });

    it("sends one notification, named after the project and card, and nothing more while the key stands", async () => {
      const p = await project();
      current = notice({ projectId: p.id });
      start(hive, SETTLE, limit);
      // The standing notice at startup is seeded: a new key is what sends.
      current = notice({ projectId: p.id, key: "limit:five_hour@new" });
      tick();
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toEqual({
        title: "repo", subtitle: "Printer font size", message: "5-hour limit hit \u00b7 resets 15:50",
        open: "http://127.0.0.1:4317/cards/card-1", group: "hive-usage-limit", sound: "default",
      });
      tick();
      hub.emit(usageEvent());
      await quiet();
      expect(sender.sent).toHaveLength(1);
    });

    it("fills {kind} as Usage limit", async () => {
      const p = await project();
      start(hive, SETTLE, limit);
      await notifier!.patchSettings({ texts: { title: "{kind}" } });
      current = notice({ projectId: p.id });
      hub.emit(usageEvent());
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]!.title).toBe("Usage limit");
    });

    it("sends again for a new key, and for the same key once the notice has gone and come back", async () => {
      const p = await project();
      start(hive, SETTLE, limit);
      current = notice({ projectId: p.id });
      hub.emit(usageEvent());
      await waitFor(() => sender.sent.length === 1);
      current = notice({ projectId: p.id, key: "limit:five_hour@later" });
      hub.emit(usageEvent());
      await waitFor(() => sender.sent.length === 2);
      // The notifier forgets a wait that ended, so the same key coming back is a new wait.
      current = null;
      hub.emit(usageEvent());
      await quiet();
      current = notice({ projectId: p.id, key: "limit:five_hour@later" });
      hub.emit(usageEvent());
      await waitFor(() => sender.sent.length === 3);
    });

    it("is silenced by the Usage limit switch, and goes out for a project whose stored notify is false", async () => {
      const p = await project();
      start(hive, SETTLE, limit);
      await notifier!.patchSettings({ kinds: { "usage-limit": false } });
      current = notice({ projectId: p.id });
      hub.emit(usageEvent());
      await quiet();
      expect(sender.sent).toEqual([]);
      await notifier!.patchSettings({ kinds: { "usage-limit": true } });
      hive.updateProject(p.id, { notify: false });
      current = notice({ projectId: p.id, key: "limit:five_hour@other" });
      hub.emit(usageEvent());
      await waitFor(() => sender.sent.length === 1);
    });

    it("sends nothing for a notice that already stands when the notifier starts", async () => {
      const p = await project();
      current = notice({ projectId: p.id });
      start(hive, SETTLE, limit);
      hub.emit(usageEvent());
      await quiet();
      expect(sender.sent).toEqual([]);
    });

    it("looks again on usage.updated alone", async () => {
      const p = await project();
      start(hive, SETTLE, limit);
      await quiet();
      current = notice({ projectId: p.id });
      hub.emit(usageEvent());
      await waitFor(() => sender.sent.length === 1);
    });
  });

  describe("a paused card (docs/specs/2026-12-04-pause-a-card.md)", () => {
    it("withdraws a sent wait on Pause, sends nothing while paused, and notifies again on Resume", async () => {
      sender = new FakeSender({ toasts: true });
      const p = await project();
      start();
      const { id } = await waiting(p.id);
      await waitFor(() => sender.sent.length === 1);
      const group = sender.sent[0]!.group;
      await hive.pause(id);
      await waitFor(() => sender.withdrawn.includes(group!));
      await quiet();
      expect(sender.sent).toHaveLength(1);
      await hive.resume(id);
      await waitFor(() => sender.sent.length === 2);
      expect(sender.sent[1]).toMatchObject({ group });
    });
  });

  describe("Windows toasts (docs/specs/2026-12-02-notifications-on-windows.md)", () => {
    let items: ForYouItem[];
    /** How many times the notifier has read For you: once at startup, then once a check. */
    let reads: number;
    const listing = () => ({ forYou: () => { reads++; return { items }; } }) as unknown as Hive;
    const question = (id: string, since = "2026-12-02T08:00:00.000Z"): ForYouItem => ({
      card: { id, projectId: "p1", title: `Card ${id}`, lane: "build", state: "needs-you", moveError: null, queuePlace: null },
      projectName: "flux",
      projectColor: "blue",
      since,
      kind: "question",
      text: "Round the font size up or down?",
      pending: null,
      actions: [],
    } as unknown as ForYouItem);
    const look = () => hub.emit({ type: "turn.ended", cardId: "c1" });
    /** The notifier on a Windows sender, over a For you the test lists. */
    const startToasts = (settleMs = SETTLE) => {
      sender = new FakeSender({ toasts: true });
      return start(listing(), settleMs);
    };

    beforeEach(() => {
      items = [];
      reads = 0;
    });

    it("sends when the status says canSend, with no helper, and silences when it says it can't (How to verify 1)", async () => {
      startToasts();
      items.push(question("c1"));
      look();
      await waitFor(() => sender.sent.length === 1);
      expect(sender.sent[0]).toMatchObject({ group: "hive-c1", open: "http://127.0.0.1:4317/cards/c1" });
      notifier!.close();
      sender.state = { ...sender.state, canSend: false };
      items = [question("c2")];
      start(listing());
      items.push(question("c3"));
      look();
      await quiet();
      expect(sender.sent.map((n) => n.group)).toEqual(["hive-c1"]);
    });

    it("withdraws a sent wait once it ends, asked before that check's sends (How to verify 2)", async () => {
      startToasts(SETTLE * 3);
      items.push(question("c1"));
      look();
      await waitFor(() => sender.sent.length === 1);
      // c2 is met in one check while c1 still waits; c1 ends before the next, which withdraws c1 and sends c2.
      items.push(question("c2"));
      const before = reads;
      look();
      await waitFor(() => reads > before);
      items = items.filter((i) => i.card.id !== "c1");
      await waitFor(() => sender.sent.length === 2);
      expect(sender.calls).toEqual(["prune:", "send:hive-c1", "withdraw:hive-c1", "send:hive-c2"]);
      expect(sender.withdrawn).toEqual(["hive-c1"]);
      await quiet();
      expect(sender.withdrawn).toEqual(["hive-c1"]);
    });

    it("withdraws the old toast and sends the new one when a card's wait ends and its next starts at once", async () => {
      startToasts();
      items.push(question("c1"));
      look();
      await waitFor(() => sender.sent.length === 1);
      items = [question("c1", "2026-12-02T09:00:00.000Z")];
      look();
      await waitFor(() => sender.sent.length === 2);
      expect(sender.calls).toEqual(["prune:", "send:hive-c1", "withdraw:hive-c1", "send:hive-c1"]);
    });

    it("prunes at startup, keeping the waits seeded then, and withdraws a seeded wait once it ends", async () => {
      items = [question("c1"), question("c2")];
      startToasts();
      expect(sender.pruned).toEqual([["hive-c1", "hive-c2"]]);
      items = [question("c2")];
      look();
      await waitFor(() => sender.withdrawn.length === 1);
      expect(sender.withdrawn).toEqual(["hive-c1"]);
      expect(sender.sent).toEqual([]);
    });

    it("never withdraws a wait it silenced or failed to send", async () => {
      startToasts();
      await notifier!.patchSettings({ kinds: { questions: false } });
      items.push(question("c1"));
      look();
      await quiet();
      await notifier!.patchSettings({ kinds: { questions: true } });
      sender.next = { ok: false, message: "PowerShell stopped with \"boom\"" };
      items.push(question("c2"));
      look();
      await waitFor(() => sender.sent.length === 1);
      items = [];
      look();
      await quiet();
      expect(sender.withdrawn).toEqual([]);
    });

    it("calls nothing on macOS's sender, which can't withdraw or prune, and nothing throws", async () => {
      items = [question("c1")];
      start(listing());
      items = [question("c2")];
      look();
      await waitFor(() => sender.sent.length === 1);
      items = [];
      look();
      await quiet();
      expect(sender.calls).toEqual(["send:hive-c2"]);
    });

    it("sends no test while Windows has notifications off for Claude Hive or for every app, and says so (How to verify 4)", async () => {
      startToasts();
      sender.state = { ...sender.state, windows: { setting: "off-for-app", doNotDisturb: false } };
      expect(await notifier!.test()).toEqual({
        ok: false, message: "The test didn't show: Windows has notifications turned off for Claude Hive.",
      });
      sender.state = { ...sender.state, windows: { setting: "off-for-every-app", doNotDisturb: false } };
      expect(await notifier!.test()).toEqual({
        ok: false, message: "The test didn't show: Windows has notifications turned off for every app.",
      });
      expect(sender.sent).toEqual([]);
      expect(sender.statusCalls).toContainEqual({ fresh: true });
    });

    it("sends the test under Do not disturb and says so, and sends it while the setting is unknown (How to verify 3)", async () => {
      startToasts();
      sender.state = { ...sender.state, windows: { setting: "on", doNotDisturb: true } };
      expect(await notifier!.test()).toEqual({ ok: true, doNotDisturb: true });
      sender.state = { ...sender.state, windows: { setting: "unknown", doNotDisturb: null } };
      expect(await notifier!.test()).toEqual({ ok: true });
      expect(sender.sent.map((n) => n.group)).toEqual(["hive-test", "hive-test"]);
    });

    it("reads the status as a page load, and afresh for Check again (How to verify 3)", async () => {
      startToasts();
      await notifier!.settings();
      expect(sender.statusCalls.at(-1)).toEqual({ fresh: "page" });
      await notifier!.settings({ check: true });
      expect(sender.statusCalls.at(-1)).toEqual({ fresh: true });
    });

    it("plays Windows default and a listed sound, and refuses None and unknown names in system-sound words (How to verify 3)", async () => {
      sounds.platform = "windows";
      sounds.sounds = ["Email", "Messaging", "Calendar reminder"];
      startToasts();
      expect(await notifier!.playSound({ sound: "default" })).toEqual({ ok: true });
      expect(await notifier!.playSound({ sound: "Email" })).toEqual({ ok: true });
      expect(sounds.played).toEqual(["default", "Email"]);
      for (const sound of ["none", "Glass"]) {
        await expect(notifier!.playSound({ sound })).rejects.toMatchObject({
          status: 400, message: `There's no system sound called ${sound} to play.`,
        });
      }
      await expect(notifier!.playSound({})).rejects.toMatchObject({
        status: 400, message: "Send { sound } with the name of a system sound.",
      });
    });

    it("picks Windows' sender and sounds on win32, and terminal-notifier's elsewhere", () => {
      const windows = platformNotifications("win32", "C:\\hive\\hive.db");
      expect(windows.sender).toBeInstanceOf(WindowsToastSender);
      expect(windows.sounds).toBeInstanceOf(WindowsSounds);
      for (const platform of ["darwin", "linux"] as const) {
        const picked = platformNotifications(platform, "/tmp/hive.db");
        expect(picked.sender).toBeInstanceOf(TerminalNotifierSender);
        expect(picked.sounds).toBeInstanceOf(MacSystemSounds);
      }
    });
  });

  it("doesn't look at For you again for a session's feed events, which never change it", async () => {
    start();
    await quiet();
    const forYou = vi.spyOn(hive, "forYou");
    hub.emit({ type: "session.updated", cardId: "c1", sessionId: "s1" });
    hub.emit({ type: "session.delta", cardId: "c1", sessionId: "s1", text: "Reading" });
    hub.emit({ type: "session.activity", cardId: "c1", sessionId: "s1", text: "reading a.ts…" });
    await quiet();
    expect(forYou).not.toHaveBeenCalled();
    hub.emit({ type: "turn.ended", cardId: "c1" });
    await quiet();
    expect(forYou).toHaveBeenCalled();
  });

  it("doesn't look at For you again when the projects are reordered, since Home's waits don't depend on the order", async () => {
    start();
    await quiet();
    const forYou = vi.spyOn(hive, "forYou");
    hub.emit({ type: "projects.reordered", projectIds: ["p2", "p1"] });
    await quiet();
    expect(forYou).not.toHaveBeenCalled();
    hub.emit({ type: "turn.ended", cardId: "c1" });
    await quiet();
    expect(forYou).toHaveBeenCalled();
  });
});

describe("replyLine (docs/changelog/2026-12-12-project-chat-unread-replies.md)", () => {
  const reply = (text: string) => ({ kind: "message", id: "m", at: "t", from: "project-chat", text }) as const;
  const error = (message: string): ChatItem => ({ kind: "error", id: "e", at: "t", message, actions: [] });
  const you = (text: string) => ({ kind: "message", id: "y", at: "t", from: "you", text }) as const;

  it("takes the last reply's first line with its Markdown marks gone", () => {
    expect(replyLine([reply("## Through board/moves.ts\n\nEach report field decides it.")])).toBe("Replied: Through board/moves.ts");
    expect(replyLine([reply("**Short answer:** yes, `moves.ts` decides.")])).toBe("Replied: Short answer: yes, moves.ts decides.");
    expect(replyLine([reply("> - quoted bullet")])).toBe("Replied: quoted bullet");
    expect(replyLine([reply("-v makes it verbose")])).toBe("Replied: -v makes it verbose");
  });

  it("says Failed for a turn that ended on an error line, and skips your own messages", () => {
    expect(replyLine([reply("Old answer."), error("The session crashed.")])).toBe("Failed: The session crashed.");
    expect(replyLine([reply("The answer."), you("Thanks.")])).toBe("Replied: The answer.");
  });

  it("cuts a long line at 140 characters, and says Replied. with nothing to quote", () => {
    const line = replyLine([reply("a".repeat(200))]);
    expect(line).toHaveLength("Replied: ".length + 140);
    expect(line.endsWith("…")).toBe(true);
    expect(replyLine([])).toBe("Replied.");
    expect(replyLine([reply("  \n**\n")])).toBe("Replied.");
  });
});
