// Starts the hive on 127.0.0.1. The page can start sessions that run commands on your machine, so it must never be
// reachable from the network, with one exception (docs/ARCHITECTURE.md, Tech Stack): while Settings' Remote access
// switch is on, a second listener serves the same app on this desktop's NordVPN Meshnet address and nothing else, and
// lets in only a phone you paired (docs/specs/2026-12-01-mobile-view-over-meshnet.md). It never binds 0.0.0.0, so the
// Wi-Fi and LAN addresses are never bound.
import { mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { APP_VERSION, type CardSummary } from "@hive/shared";
import { AdbWatcher } from "./adb/watcher";
import { PhoneLockWatcher } from "./phoneLock";
import { MachineLog } from "./machine";
import { createApp } from "./app";
import { ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { ImageStore } from "./images/store";
import { claimDatabase, lockPath } from "./db/lock";
import { EventHub } from "./events";
import * as git from "./git";
import { MainWrites } from "./git/mainWrites";
import { Hive } from "./hive";
import { Notifier, PhoneNotifier, platformNotifications, Presence } from "./notifications";
import { filePushKeyStore, loadPushKeys } from "./notifications/webPush";
import { RemoteAccess } from "./remote/access";
import { fileCaStore } from "./remote/tls";
import { killRunsToEnd, processApps } from "./preview/apps";
import { ChromeCamera } from "./preview/mockupShot";
import { lsofPorts } from "./preview/ports";
import { findProgramsOnPathOnly } from "./plainNames";
import { Rulebooks } from "./rulebook";
import { LAST_RESTART, RestartController } from "./restart/controller";
import { RestartGate } from "./restart/gate";
import { commitOf, ownCheckout } from "./restart/git";
import { takeRestartRecord } from "./restart/startup";
import { listRoles, listShared, loadRole } from "./sessions/roles";
import { SdkCommandLists } from "./sessions/commands";
import { SdkRunner } from "./sessions/sdkRunner";
import { SdkTranscripts } from "./sessions/sdkTranscripts";
import { SdkTrustProbe } from "./sessions/trustProbe";
import { exitOnStrayRejection } from "./strayRejections";
import { refreshUsageAfterTurns, SdkUsageSource, UsageService } from "./usage";
import { claudePaths, readClaudeUser } from "./usage/account";
import { UsageHistory } from "./usage/history";
import { FIXED_USAGE_FILE } from "./usage/fixed";
import { LimitHold } from "./usage/limitHold";
import { SubscriptionStore } from "./usage/subscriptions";
import { Next } from "./next";

// A promise rejection nobody handled is logged with its stack and ends the hive with code 1, through the exit handler
// below, and the next start recovers its cards (docs/changelog/2026-12-23-stop-never-ends-the-hive.md).
exitOnStrayRejection();
findProgramsOnPathOnly();

const port = Number(process.env.HIVE_PORT ?? 4317);
const devPagePort = Number(process.env.HIVE_DEV_PAGE_PORT ?? 5173);
const dbPath = process.env.HIVE_DB ?? join(homedir(), ".claude-hive", "hive.db");
const pageDir = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../frontend/dist");

// One hive per database, claimed before anything reads the database: a second hive would run the startup recovery
// against the first one's live cards (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md). The claim
// lets go when the process ends, however it ends.
mkdirSync(dirname(dbPath), { recursive: true });
const claim = claimDatabase(dbPath, 5000);
if (!claim) {
  console.error(
    `Another hive is already using ${dbPath} (it holds ${lockPath(dbPath)}). Stop that one first, or give this one a ` +
      "database of its own with HIVE_DB.",
  );
  process.exit(1);
}
// A taken port ends the hive before the startup recovery runs: recovered turns would otherwise start, then die with
// the process, spending the one resume each cut-off turn gets. The listen callback below still catches a port taken
// in between.
const portError = await new Promise<Error | null>((done) => {
  const probe = createServer();
  probe.once("error", done);
  probe.listen(port, "127.0.0.1", () => probe.close(() => done(null)));
});
if (portError) {
  console.error(`Claude Hive couldn't listen on 127.0.0.1:${port}: ${portError.message}`);
  process.exit(1);
}
const db = new HiveDb(dbPath);
// Restart and update (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md): the hive's own checkout and
// the commit it runs, read once at startup, and the gate that holds every turn from the press until the exit.
const checkout = await ownCheckout(fileURLToPath(new URL(".", import.meta.url)));
const runningCommit = checkout ? await commitOf(checkout, "HEAD") : null;
const gate = new RestartGate();
const hub = new EventHub();
// Next, once it runs: the exit ends its ranker with the rest.
let nextRef: Next | null = null;
// The usage service, once made: the exit ends its Claude Code process with the rest
// (docs/specs/2026-12-12-usage-reads-that-hang.md, The usage process).
let usageRef: UsageService | null = null;
// The adb watcher, once started: the exit closes its connection and timers, and leaves adb's server running
// (docs/specs/2026-12-14-phone-connection-status-in-the-header.md).
let adbRef: AdbWatcher | null = null;
const specFormatDir = process.env.HIVE_SPEC_FORMAT_DIR ?? join(homedir(), ".claude", "skills", "spec-format");
const apps = processApps();
// The card apps the hive started end with it; startup starts them again (docs/specs/2026-11-27-try-it-runs-the-app.md).
// So does a landing's test run, which the restart's recovery undoes. A signal listener replaces Node's default exit,
// so the handler exits by itself.
process.on("exit", () => {
  nextRef?.stop();
  usageRef?.stop();
  adbRef?.stop();
  apps.killAll();
  killRunsToEnd();
  claim.release();
});
process.on("SIGINT", () => process.exit(130));
process.on("SIGTERM", () => process.exit(143));
// The plan's usage limit, while it holds: one for the whole hive, shared by the usage service, which reads every minute
// while it stands, and the hive, whose waiting cards carry on when it lifts
// (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md).
const limit = new LimitHold({ db, log: (message) => console.log(message) });
// Plan usage: read at startup, every 5 minutes, and shortly after each session turn ends
// (docs/specs/2026-11-29-usage-status.md). The wrapped runner tells it when turns end, so Hive and ProjectChats don't.
// The hive is made below; the count is read only once reads begin.
let hiveRef: Hive | null = null;
// Claude Code's own folders: its transcripts, for the usage history, and its config, for the signed-in account
// (docs/specs/2026-12-03-usage-history-on-the-usage-page.md).
const claude = claudePaths(process.env, homedir());
const usage = new UsageService({
  // One kept Claude Code process for the reads; it starts on the first read, never in fixed mode.
  source: new SdkUsageSource({ configPath: claude.config, log: (message) => console.log(message) }),
  hub, hold: limit, waitingCount: () => hiveRef?.limitWaiting() ?? 0,
  // Every subscription's last known usage, and Claude Code's own names, which name a personal subscription.
  subscriptions: new SubscriptionStore(db),
  claudeUser: () => readClaudeUser(claude.config),
  // A fixed-usage.json beside the database stands in for /usage, for checking.
  fixedPath: join(dirname(dbPath), FIXED_USAGE_FILE),
  log: (message) => console.log(message),
});
usageRef = usage;
// Every Claude Code session's usage on this PC, from its transcripts: scanned at startup, after each turn and every
// minute, one row per API response in hive.db.
const history = new UsageHistory({
  db, hub, folder: claude.projects, projects: () => db.listProjects().map((p) => ({ name: p.name, path: p.path })),
  log: (message) => console.log(message),
});
// Pasted images, beside hive.db (docs/changelog/2026-12-23-pasted-images.md): the runner reads them as it hands a message
// to Claude Code, and the hive and the chats claim, clone and delete them. Swept at startup and hourly.
const images = new ImageStore({ db, dir: join(dirname(resolve(dbPath)), "images") });
images.start();
const runner = refreshUsageAfterTurns(new SdkRunner(undefined, images), usage, history);
const role = (name: string) => loadRole(name);
// Each project's rulebook, `docs/hive/rulebook.md` on its base, held in memory so turn starts read it at once
// (docs/specs/2026-11-30-project-rulebook-with-rules-per-role.md). The role order is Role prompts', read when a Save
// writes the file.
const mainWrites = new MainWrites();
const rulebooks = new Rulebooks({
  db, hub, git, roleOrder: () => hiveRef?.roles().roles.map((r) => r.name) ?? [], log: (message) => console.log(message), gate, mainWrites,
});
// Project chats run beside the hive, on the same database, event stream and session runner.
// A chat turn that hits the plan's limit sets the one hold, marking nothing as notified, and runs again once it lifts
// (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Retry when the limit lifts).
// The chat's add_idea reaches the hive through a closure: it runs only during a turn, after `hive` exists
// (docs/specs/2026-12-08-project-chat-adds-ideas-when-you-ask.md, Wiring).
const chats = new ProjectChats({
  db, hub, runner, role, rulebook: (projectId) => rulebooks.get(projectId), gate, limit, images,
  addIdea: (chatId: string, title: string, text: string, waitsFor?: string[]): CardSummary =>
    hive.addIdeaFromChat(chatId, title, text, waitsFor),
  tools: (chatId) => hive.chatTools(chatId),
  filesDir: join(dirname(resolve(dbPath)), "chats"),
});
// Who holds the phone, from the Clau kit's lock file, for the card's phone icon on Home.
const phoneLock = new PhoneLockWatcher();
const hive = new Hive({
  db, hub, git, mainWrites, runner, probe: new SdkTrustProbe(), role,
  listRoles: () => listRoles(), listShared: () => listShared(), specFormatDir,
  ports: lsofPorts,
  apps,
  chats,
  transcripts: new SdkTranscripts(),
  limit,
  rulebooks,
  gate,
  phoneLock,
  // The tester's set-aside copies live beside the database, in set-aside/<card>/
  // (docs/specs/2026-12-02-tester-in-check-for-web-apps.md); its mockup links name the hive's own address.
  dataDir: dirname(resolve(dbPath)),
  hiveUrl: `http://localhost:${port}`,
  images,
  commands: new SdkCommandLists(),
  camera: new ChromeCamera(),
});
hiveRef = hive;
// Next (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md): the ideas to
// start next, ranked by a one-off session that runs in the hive's data folder, the work it suggests adding, which Add
// makes an idea as New idea does, and Auto mode, which starts each idle project's first idea through the hive's own Start.
const next = new Next({
  db, hub, runner, role, limit, gate,
  board: () => hive.nextBoard(),
  start: (cardId) => hive.startFromNext(cardId),
  add: (projectId, title, text) => hive.createCard(projectId, title, text).id,
  cwd: dirname(resolve(dbPath)),
  log: (message) => console.log(message),
});
// Built before either recovers after the restart: what was already waiting is seeded as seen, while a turn the
// restart cut off still notifies (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md, The notifier).
const presence = new Presence();
// Windows' toasts on Windows, terminal-notifier on macOS (docs/specs/2026-12-02-notifications-on-windows.md). The
// database's path names this hive's own toasts, so a second hive never withdraws them.
const { sender, sounds } = platformNotifications(process.platform, dbPath);
// Paired phones' notifications, through Web Push: the hive's own VAPID key pair lives beside the database, in a file
// only you can read, made only when missing (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md).
const phones = new PhoneNotifier({
  db, hub, keys: loadPushKeys(filePushKeyStore(join(dirname(dbPath), "remote-push.json")), (message) => console.log(message)),
});
const notifier = new Notifier({
  hive, chats, db, hub, presence, sender, sounds, phones,
  ports: [port, devPagePort], hivePort: port,
  limit: { notice: () => hive.limitNotice() },
  landed: { notices: () => hive.landedNotices() },
});
// Read before any work resumes, so a turn the restart cut off starts with its project's rules.
await rulebooks.refreshAll();
// The Meshnet listener, off until Settings turns it on; it serves the same app as the 127.0.0.1 listener.
// Its own CA lives beside the database, in a file only you can read, so a phone trusts it once for good.
const remote = new RemoteAccess({
  db, hub, port, caStore: fileCaStore(join(dirname(dbPath), "remote-ca.json")), signedOut: (rows) => phones.signedOut(rows),
  expired: (rows) => phones.expired(rows),
});
// What the last restart did, from the helper's record, before anything resumes: Home's line until you close it.
const lastRestart = takeRestartRecord(dirname(resolve(dbPath)), db, { commit: runningCommit, version: APP_VERSION });
// Before anything resumes, the folders a removal left in each project's .claude/worktrees/ go, within 30 s, so the sweep
// meets no turn, setup or request (docs/specs/2026-12-20-landed-cards-leave-no-worktree-folder-on.md, The sweep).
await hive.sweepWorktreeFolders();
// Local data the tester's run set aside goes back first, before any turn resumes on it, paused cards included
// (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, Pause, the restart gate and the limit).
await hive.putBackAfterRestart();
chats.recoverAfterRestart();
hive.recoverAfterRestart();
// The Dropped cards' branches go 30 days after the Drop: once now, then every 6 hours
// (docs/specs/2026-12-16-way-out-for-stopped-cards.md, The branch sweep).
hive.startBranchSweep();
// A chat's pending retry with no hold standing after recovery runs now, as at a lift on its timer.
chats.retryPendingIfNoHold();
// The turns the gate held carry on once recovery is done: the cards', then the chats', oldest first.
const heldStarted = hive.carryOnHeld("restart") + chats.carryOnHeld("restart");
if (lastRestart && heldStarted > 0) db.setSetting(LAST_RESTART, { ...lastRestart, heldStarted });
usage.start();
// The phone on adb, for the desktop header: one connection to adb's server, or a fixed-adb.json beside the database.
const adb = new AdbWatcher({
  hub, dataDir: dirname(resolve(dbPath)), platform: process.platform, env: process.env, log: (message) => console.log(message),
});
adb.start();
adbRef = adb;
phoneLock.start();
// The computer's CPU and memory, logged from here on, for ☰ and the Computer page.
const machine = new MachineLog();
machine.start();
history.start();
rulebooks.start();
const restart = new RestartController({
  hive, chats, gate, hub, db, checkout, runningCommit, version: APP_VERSION, dbPath: resolve(dbPath), port,
  lifecycle: process.env.npm_lifecycle_event, log: (message) => console.log(message),
});
restart.start();
// After recovery and the held turns, so its first check reads the board as it stands.
next.start();
nextRef = next;

const app = createApp(hive, hub, {
  ports: [port, devPagePort], pageDir, chats, usage, notifier, presence, rulebooks, remote, phones, restart, history, next, adb, machine, images,
});
remote.attach(app);
// Express 5 hands a listen error to this callback instead of throwing it, so a port taken since the probe above has to
// end the process here.
app.listen(port, "127.0.0.1", (error) => {
  if (error) {
    console.error(`Claude Hive couldn't listen on 127.0.0.1:${port}: ${error.message}`);
    process.exit(1);
  }
  console.log(`Claude Hive ${APP_VERSION} on http://127.0.0.1:${port} (data: ${dbPath})`);
  void remote.start();
});
