// Notifications on paired phones, end to end through the Notifier (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md,
// How to verify): a real Hive and project chats on a fake runner, the desktop's fake sender, and a fake push service
// whose messages each phone's own keys decrypt. The settle delay and the hold are short here.
import { realpathSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PhoneNotifyPatch } from "@hive/shared";
import { ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { Notifier, PhoneNotifier, Presence } from "./notifications";
import { SIGNED_OUT_STATUS } from "./notifications/phones";
import { createPushKeys, loadPushKeys, memoryPushKeyStore } from "./notifications/webPush";
import { fakeApps } from "./preview/apps";
import { fakePorts } from "./preview/ports";
import { RemoteAccess } from "./remote/access";
import type { Role } from "./sessions/types";
import {
  FakeProbe, FakePushService, FakeRunner, FakeSender, FakeSounds, fakeSubscription, makeRepo, makeSpecFormat, waitFor,
  type FakeSubscription, type TempRepo,
} from "./testing";

const SETTLE = 40;
const HOLD = 600;
const GAP = 200;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const role = (name: string): Role => ({ name, model: "opus", kind: "conversation", instructions: `Be the ${name}.` });
const keys = loadPushKeys(memoryPushKeyStore(createPushKeys()));

describe("notifications on paired phones", () => {
  let db: HiveDb;
  let hub: EventHub;
  let runner: FakeRunner;
  let chats: ProjectChats;
  let hive: Hive;
  let sender: FakeSender;
  let presence: Presence;
  let service: FakePushService;
  let phones: PhoneNotifier;
  let notifier: Notifier | null;
  let format: ReturnType<typeof makeSpecFormat>;
  const repos: TempRepo[] = [];
  let phoneCount = 0;

  const startPhones = () => {
    phones = new PhoneNotifier({
      db, hub, keys, fetch: service.fetch, settleMs: SETTLE, holdMs: HOLD, statusGapMs: GAP, log: () => {},
    });
    return phones;
  };
  const start = () => {
    notifier = new Notifier({
      hive, chats, db, hub, sender, sounds: new FakeSounds(), presence, phones, ports: [4317, 5173], hivePort: 4317,
      settleMs: SETTLE, log: () => {},
    });
    return notifier;
  };
  /** A paired phone that turned notifications on, with its own switches. */
  const addPhone = (notify?: PhoneNotifyPatch): FakeSubscription => {
    const id = `phone-${++phoneCount}`;
    db.insertPhone({
      id, name: "Android · Chrome", secretHash: `h-${id}`, mockupKey: `k-${id}`, pairedAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
    });
    const sub = fakeSubscription();
    db.setPhonePush(id, { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth });
    if (notify) db.setPhoneNotify(id, notify);
    return sub;
  };
  const waits = (sub: FakeSubscription) => service.opened(sub).map((o) => o.payload).filter((p) => p.type === "wait");
  const statuses = (sub: FakeSubscription) =>
    service.opened(sub).map((o) => o.payload).filter((p) => p.type === "status").map((p) => p.status as string);
  /** Long enough for any wait to have settled and been sent, and its push answered. */
  const settled = async () => {
    await pause(SETTLE * 5);
    await phones.idle();
  };

  beforeEach(() => {
    db = new HiveDb(":memory:");
    hub = new EventHub();
    runner = new FakeRunner();
    format = makeSpecFormat();
    chats = new ProjectChats({ db, hub, runner, role, log: () => {} });
    hive = new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir,
      today: () => "2026-12-02", ports: fakePorts(), apps: fakeApps(), chats,
    });
    sender = new FakeSender();
    presence = new Presence();
    service = new FakePushService();
    startPhones();
    notifier = null;
  });
  afterEach(() => {
    notifier?.close();
    phones.close();
    hive.close();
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

  /** A card in Refine with its product owner's first turn running: working. */
  async function inRefine(projectId: string, title = "Printer font size") {
    const card = hive.createCard(projectId, title, "Make the printer font adjustable.");
    await hive.moveCard(card.id, "refine");
    await waitFor(() => hive.card(card.id).setup?.status === "done");
    const po = runner.last;
    po.handlers.onSessionCreated();
    return { id: card.id, po };
  }

  /** A Refine card whose product owner's first turn has ended: it waits for your reply. */
  async function waiting(projectId: string, title?: string) {
    const card = await inRefine(projectId, title);
    await card.po.end();
    return card;
  }

  it("pushes a Refine card's first turn ending, in the desktop's words, to open the card (How to verify 2)", async () => {
    const p = await project();
    const sub = addPhone();
    start();
    const { id } = await waiting(p.id);
    await waitFor(() => waits(sub).length === 1);
    expect(waits(sub)[0]).toEqual({
      type: "wait", title: "repo", body: "Printer font size\nReply to the product owner, or say Good.",
      path: `/cards/${id}`, tag: `hive-${id}`, status: "1 needs you",
    });
    const pushed = service.opened(sub).find((o) => o.payload.type === "wait")!;
    expect(pushed.request.headers).toMatchObject({ Urgency: "high", TTL: "86400" });
    expect(sender.sent).toHaveLength(1);
    await settled();
    expect(waits(sub)).toHaveLength(1);
    // The wait carried the status: no status-only push says the same thing.
    expect(statuses(sub)).not.toContain("1 needs you");
  });

  it.each([
    ["the desktop's notifications are off", { enabled: false }],
    ["the desktop's Your turn switch is off", { kinds: { "your-turn": false } }],
  ])("still pushes to the phone when %s", async (_what, patch) => {
    const p = await project();
    const sub = addPhone();
    start();
    await notifier!.patchSettings(patch);
    await waiting(p.id);
    await waitFor(() => waits(sub).length === 1);
    await settled();
    expect(sender.sent).toEqual([]);
  });

  it("pushes to the phone, and the desktop sends too, for a project whose stored notify is false; the phone still pushes when the desktop can't send", async () => {
    const p = await project();
    const sub = addPhone();
    hive.updateProject(p.id, { notify: false });
    start();
    await waiting(p.id, "One");
    await waitFor(() => waits(sub).length === 1);
    hive.updateProject(p.id, { notify: true });
    sender.state = { ...sender.state, helper: null };
    await waiting(p.id, "Two");
    await waitFor(() => waits(sub).length === 2);
    await settled();
    // Only "One" reached the desktop: the stored switch isn't read, and "Two" met a helper that can't send.
    expect(sender.sent.map((m) => m.subtitle)).toEqual(["One"]);
  });

  it("keeps only the phone quiet when its own switch stops a wait, and never sends that wait later (How to verify 3); a stored project switch is not read", async () => {
    const p = await project();
    const projectOff = addPhone({ projects: { [p.id]: false } });
    const kindOff = addPhone({ kinds: { "your-turn": false } });
    const off = addPhone({ enabled: false });
    const on = addPhone();
    start();
    await waiting(p.id);
    await waitFor(() => waits(on).length === 1);
    await waitFor(() => waits(projectOff).length === 1);
    expect(sender.sent).toHaveLength(1);
    for (const sub of [kindOff, off]) expect(waits(sub)).toEqual([]);
    db.listPhones().forEach((row) => db.setPhoneNotify(row.id, {}));
    hub.emit({ type: "card.updated", card: hive.board().cards[0]! });
    await settled();
    for (const sub of [kindOff, off]) expect(waits(sub)).toEqual([]);
  });

  it("holds a wait while Stay quiet keeps the desktop quiet, and sends it once the page leaves the front (How to verify 3)", async () => {
    const p = await project();
    const sub = addPhone({ status: false });
    start();
    presence.open("tab");
    notifier!.reportPresence("tab", true, undefined);
    await waiting(p.id);
    await settled();
    expect(sender.sent).toEqual([]);
    expect(waits(sub)).toEqual([]);
    notifier!.reportPresence("tab", false, undefined);
    await waitFor(() => waits(sub).length === 1, SETTLE * 4);
    // The desktop dropped it for good.
    await settled();
    expect(sender.sent).toEqual([]);
  });

  it("sends a held wait once the page's stream closes", async () => {
    const p = await project();
    const sub = addPhone({ status: false });
    start();
    presence.open("tab");
    notifier!.reportPresence("tab", true, undefined);
    await waiting(p.id);
    await settled();
    expect(waits(sub)).toEqual([]);
    presence.close("tab");
    await waitFor(() => waits(sub).length === 1, SETTLE * 4);
  });

  it("sends a held wait after the hold, with the page still in front", async () => {
    const p = await project();
    const sub = addPhone({ status: false });
    start();
    presence.open("tab");
    notifier!.reportPresence("tab", true, undefined);
    await waiting(p.id);
    await settled();
    expect(waits(sub)).toEqual([]);
    await waitFor(() => waits(sub).length === 1, HOLD * 3);
    expect(sender.sent).toEqual([]);
  });

  it("lets held waits go once Stay quiet is switched off", async () => {
    const p = await project();
    const sub = addPhone({ status: false });
    start();
    presence.open("tab");
    notifier!.reportPresence("tab", true, undefined);
    await waiting(p.id);
    await settled();
    expect(waits(sub)).toEqual([]);
    await notifier!.patchSettings({ quietInFront: false });
    await waitFor(() => waits(sub).length === 1, SETTLE * 4);
  });

  it("never sends a held wait that ended before it could go", async () => {
    const p = await project();
    const sub = addPhone({ status: false });
    start();
    presence.open("tab");
    notifier!.reportPresence("tab", true, undefined);
    const { id } = await waiting(p.id);
    await settled();
    hive.sendMessage(id, "Per printer.");
    await settled();
    notifier!.reportPresence("tab", false, undefined);
    await pause(HOLD * 2);
    await phones.idle();
    expect(waits(sub)).toEqual([]);
  });

  it("counts a paused card as neither working nor needing you (docs/specs/2026-12-04-pause-a-card.md)", async () => {
    const one = await project();
    // Your turn's wait isn't pushed, so the status line goes on its own, as in the next case.
    const sub = addPhone({ kinds: { "your-turn": false } });
    start();
    await waitFor(() => statuses(sub).includes("Idle"));
    const { id } = await waiting(one.id, "Needs you one");
    await waitFor(() => statuses(sub).at(-1) === "1 needs you", GAP * 10);
    await hive.pause(id);
    await waitFor(() => statuses(sub).at(-1) === "Idle", GAP * 10);
  });

  it("puts Home's count in the shade, across every project, silent and under hive-status (How to verify 4)", async () => {
    const one = await project();
    const two = await project();
    const sub = addPhone({ kinds: { "your-turn": false } });
    start();
    await waitFor(() => statuses(sub).includes("Idle"));
    hive.createCard(one.id, "Just an idea", "Not started.");
    await inRefine(one.id, "Working one");
    await waiting(two.id, "Needs you one");
    await waitFor(() => statuses(sub).at(-1) === "1 working · 1 needs you", GAP * 10);
    const last = service.opened(sub).at(-1)!;
    expect(last.request.headers).toMatchObject({ Urgency: "normal", Topic: "hive-status" });
    // While the page is in front too: it makes no sound.
    presence.open("tab");
    notifier!.reportPresence("tab", true, undefined);
    await inRefine(two.id, "Working two");
    await waitFor(() => statuses(sub).at(-1) === "2 working · 1 needs you", GAP * 10);
  });

  // docs/changelog/2026-12-23-waiting-chats-on-home.md
  it("counts a project chat that asks as needs you in the shade, and no longer once it's answered", async () => {
    const p = await project();
    const sub = addPhone({ kinds: { "chat-questions": false, "your-turn": false } });
    start();
    await waitFor(() => statuses(sub).includes("Idle"));
    const { id } = chats.create(p.id, "Explain the board to me.");
    const question = { questions: [{ question: "Which part?", header: "Part", multiSelect: false, options: [{ label: "Moves", description: "" }] }] };
    void runner.last.handlers.canUseTool("AskUserQuestion", question, new AbortController().signal);
    await waitFor(() => statuses(sub).at(-1) === "1 needs you", GAP * 10);
    chats.answer(id, { itemId: chats.detail(id).pending!.id, answers: { "Which part?": "Moves" } });
    await waitFor(() => statuses(sub).at(-1) === "Idle", GAP * 10);
  });

  it("gives each phone the status once after a restart, and nothing for the waits seeded then", async () => {
    const p = await project();
    await waiting(p.id);
    const sub = addPhone();
    start();
    await waitFor(() => statuses(sub).length === 1);
    expect(statuses(sub)).toEqual(["1 needs you"]);
    notifier!.close();
    phones.close();
    startPhones();
    start();
    await waitFor(() => statuses(sub).length === 2);
    await settled();
    expect(statuses(sub)).toEqual(["1 needs you", "1 needs you"]);
    expect(waits(sub)).toEqual([]);
  });

  it.each([
    ["Sign out all phones", (remote: RemoteAccess) => remote.signOutAll()],
    ["Remote access off", (remote: RemoteAccess) => remote.setOn(false)],
  ])("%s sends each phone with the line on one last status, then nothing more (How to verify 4)", async (_what, signOut) => {
    const p = await project();
    const lineOn = addPhone();
    const lineOff = addPhone({ status: false });
    start();
    await waitFor(() => statuses(lineOn).length === 1);
    const remote = new RemoteAccess({ db, hub, port: 0, signedOut: (rows) => phones.signedOut(rows), log: () => {} });
    await signOut(remote);
    await phones.idle();
    expect(db.listPhones()).toEqual([]);
    expect(statuses(lineOn)).toEqual(["Idle", SIGNED_OUT_STATUS]);
    expect(service.opened(lineOff)).toEqual([]);
    const before = service.requests.length;
    await waiting(p.id);
    await pause(GAP * 3);
    await phones.idle();
    expect(service.requests).toHaveLength(before);
    expect(sender.sent).toHaveLength(1);
    await remote.stop();
  });
});
