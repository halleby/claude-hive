// Test doubles: the session runner and trust probe as fakes (tests never call the real Claude API), plus
// throwaway git repos in a temp folder (tests never touch a real project repo).
import { execFileSync } from "node:child_process";
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { connect, createServer, type AddressInfo, type Server } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { SDKUsageReport } from "@anthropic-ai/claude-agent-sdk";
import type {
  ClaudeCommand, HiveEvent, NotifyPlatform, NotifyStatus, PlainIssue, PlaySoundResult, TestNotificationResult,
} from "@hive/shared";
import type {
  RunningTurn, SessionRunner, TranscriptMessage, TranscriptReader, TrustProbe, TurnHandlers, TurnOutcome, TurnRequest,
} from "./sessions/types";
import type { CommandLists } from "./sessions/commands";
import type { HiveDb } from "./db";
import { ImageStore } from "./images/store";
import { PORT_RANGE } from "./preview/ports";
import type { NotificationSender, Note } from "./notifications/sender";
import type { PushFetch } from "./notifications/webPush";
import type { SystemSounds } from "./notifications/sounds";
import type { ReadAccount, UsageRead } from "./usage/classify";
import type { UsageSource } from "./usage/sdkUsage";

export class FakeTurn implements RunningTurn {
  pushed: string[] = [];
  interrupted = false;
  /** Set to make push() report that the input has already ended. */
  inputEnded = false;
  private finish!: (outcome: TurnOutcome) => void;
  readonly done = new Promise<TurnOutcome>((resolve) => (this.finish = resolve));

  constructor(readonly request: TurnRequest, readonly handlers: TurnHandlers) {}

  push(text: string): boolean {
    if (this.inputEnded) return false;
    this.pushed.push(text);
    return true;
  }

  async interrupt(): Promise<void> {
    this.interrupted = true;
    this.finish({ kind: "ok", interrupted: true });
  }

  /** Set by kill(): the hive ended the turn's process as it exits to restart. */
  killed = false;

  kill(): void {
    this.killed = true;
    this.finish({ kind: "ok", interrupted: true });
  }

  /** End the turn; resolves once the hive has handled the outcome. */
  async end(outcome: TurnOutcome = { kind: "ok" }): Promise<void> {
    this.finish(outcome);
    await this.done;
    await settle();
  }
}

/**
 * A spec's `## The result` for a card whose result lands with its commit: sign-off refuses a spec without the section
 * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
 */
export const RESULT_NONE = "## The result\n\n- **What:** The app.\n- **Goes to:** The app.\n- **Steps outside the repo:** none.\n";

/**
 * A spec's differences from the brief when it has none: Review & sign off refuses to sign off by itself on a spec
 * without the section (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md).
 */
export const DIFFERENCES_NONE = "## Differences from the brief\n\nNone.\n";

/**
 * A spec's text with a `## The result` section added at its end: `RESULT_NONE` by default, or the section given. A
 * spec that already has one keeps it. Either way, a spec without `## Differences from the brief` gets
 * `DIFFERENCES_NONE` at its end, so a test that signs off by itself still does.
 */
export function withResult(text: string, section: string = RESULT_NONE): string {
  const resulted = /^##[ \t]+The result[ \t]*$/m.test(text) ? text : `${text.replace(/\s*$/, "")}\n\n${section}`;
  if (/^##[ \t]+Differences from the brief[ \t]*$/m.test(resulted)) return resulted;
  return `${resulted.replace(/\s*$/, "")}\n\n${DIFFERENCES_NONE}`;
}

/** A setup report that sets nothing up, for the fake runner's default setup turns. */
export const EMPTY_SETUP_REPORT = {
  status: "done", blockedReason: null, installed: "Nothing to install.", start: [], test: "", shared: [], notes: "",
};

export class FakeRunner implements SessionRunner {
  turns: FakeTurn[] = [];
  /**
   * The worktree setup's turns, kept apart so a test about other lanes never meets one as `last`. Unless
   * `holdSetup` is set, each one ends at once with EMPTY_SETUP_REPORT.
   */
  setupTurns: FakeTurn[] = [];
  holdSetup = false;

  start(request: TurnRequest, handlers: TurnHandlers): RunningTurn {
    const turn = new FakeTurn(request, handlers);
    if (request.role.name === "setup") {
      this.setupTurns.push(turn);
      if (!this.holdSetup) setTimeout(() => void turn.end({ kind: "ok", report: EMPTY_SETUP_REPORT }), 0);
      return turn;
    }
    this.turns.push(turn);
    return turn;
  }

  get last(): FakeTurn {
    const turn = this.turns.at(-1);
    if (!turn) throw new Error("No turn has started");
    return turn;
  }
}

/**
 * Transcripts as a fake, keyed by session id (tests never read ~/.claude/projects). A session that was never `put`, or
 * was `remove`d, reads as a file that isn't there.
 */
export class FakeTranscripts implements TranscriptReader {
  private sessions = new Map<string, { title: string | null; messages: TranscriptMessage[] }>();
  /** Every read, with the folder it was asked to look in. */
  reads: { sessionId: string; cwd: string }[] = [];

  put(sessionId: string, messages: TranscriptMessage[], title: string | null = "A session"): void {
    this.sessions.set(sessionId, { title, messages });
  }

  remove(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  async info(sessionId: string, cwd: string): Promise<{ title: string } | null> {
    this.reads.push({ sessionId, cwd });
    const s = this.sessions.get(sessionId);
    return s && s.title !== null ? { title: s.title } : null;
  }

  async messages(sessionId: string, cwd: string): Promise<TranscriptMessage[]> {
    this.reads.push({ sessionId, cwd });
    return this.sessions.get(sessionId)?.messages ?? [];
  }
}

/**
 * An image store in a temporary folder (tests never touch ~/.claude-hive), on the test's database. Pass the same one to
 * the hive and the chats when a test moves images between them.
 */
export function tempImageStore(db: HiveDb): ImageStore {
  return new ImageStore({ db, dir: join(mkdtempSync(join(tmpdir(), "hive-images-")), "images") });
}

/** The smallest PNG there is: a 1×1 pixel. */
export const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

export class FakeProbe implements TrustProbe {
  calls: string[] = [];
  constructor(public loads = true) {}
  async loadsProjectClaudeMd(root: string): Promise<boolean> {
    this.calls.push(root);
    return this.loads;
  }
}

/** A `/usage` read that came back with the session and all-models week rows (docs/specs/2026-11-29-usage-status.md). */
export const FAKE_ACCOUNT: ReadAccount = { organization: "Acme", subscriptionType: "Claude Max", email: "you@example.com" };

export function okUsageRead(session = 16, week = 2, text = "", account: ReadAccount = FAKE_ACCOUNT): UsageRead {
  const row = (kind: string, group: string, percent: number, resets_at: string) =>
    ({ kind, group, percent, resets_at, scope: null, severity: "normal", is_active: kind === "session" });
  const report = {
    session: { total_cost_usd: 0, total_api_duration_ms: 0, total_duration_ms: 0, total_lines_added: 0, total_lines_removed: 0, model_usage: {} },
    rate_limits: {
      limits: [
        row("session", "session", session, "2026-11-29T10:00:00.000Z"),
        row("weekly_all", "weekly", week, "2026-12-06T02:00:00.000Z"),
      ],
    },
  } as SDKUsageReport;
  return { kind: "done", resultSubtype: "success", report, text, account };
}

/** The command lists as a fake: the scripted list for a folder, `[]` for any other, and the folders read, in order. */
export class FakeCommandLists implements CommandLists {
  reads: string[] = [];
  private lists = new Map<string, ClaudeCommand[]>();

  set(dir: string, list: ClaudeCommand[]): void {
    this.lists.set(dir, list);
  }

  async list(dir: string): Promise<ClaudeCommand[]> {
    this.reads.push(dir);
    return this.lists.get(dir) ?? [];
  }
}

/** The usage source as a fake: answers its scripted reads in order (then `okUsageRead()`), and counts the calls. */
export class FakeUsageSource implements UsageSource {
  calls = 0;
  reads: UsageRead[] = [];
  /** Set to hold each read until `release()`. */
  held = false;
  private waiting: (() => void)[] = [];

  async read(): Promise<UsageRead> {
    this.calls++;
    const answer = this.reads.shift() ?? okUsageRead();
    if (this.held) await new Promise<void>((resolve) => this.waiting.push(resolve));
    return answer;
  }

  /** Let every held read answer. */
  release(): void {
    for (const resolve of this.waiting.splice(0)) resolve();
  }
}

/**
 * Holds one call of a test double until `release()`, to stop a slow step half way (a sign-off's spec commit). `arm`
 * picks the call; the first one that matches waits, and every call after it passes, so a restarted hive that shares
 * the double runs its own call for real while the first stays held.
 */
export function holdOnce<A extends unknown[]>() {
  let match: ((...args: A) => boolean) | null = null;
  let open = () => {};
  let gate = Promise.resolve();
  let signal = () => {};
  let reached = Promise.resolve();
  return {
    /** Hold the next call `matches` accepts. */
    arm(matches: (...args: A) => boolean = () => true): void {
      match = matches;
      gate = new Promise((resolve) => (open = resolve));
      reached = new Promise((resolve) => (signal = resolve));
    },
    /** Resolves once the armed call is held. */
    reached: (): Promise<void> => reached,
    /** Let the held call go on. */
    release: (): void => open(),
    /** For the double: waits while this call is the held one, else returns at once. */
    async pass(...args: A): Promise<void> {
      if (!match || !match(...args)) return;
      match = null;
      signal();
      await gate;
    },
  };
}

/**
 * The card waits for you: ● needs you, or ■ stopped on an error line (docs/specs/2026-12-16-way-out-for-stopped-cards.md).
 * Tests wait on it where a turn's end leaves the card with you either way.
 */
export const waitsOnYou = (card: { state: string }): boolean => card.state === "needs-you" || card.state === "stopped";

/** Whether `events` told the page the card waits for you: ● needs you or ■ stopped on the board, or turn.ended. */
export const waitedForYou = (events: HiveEvent[], cardId: string): boolean =>
  events.some((e) => (e.type === "turn.ended" && e.cardId === cardId)
    || (e.type === "card.updated" && e.card.id === cardId && (e.card.state === "needs-you" || e.card.state === "stopped")));

/**
 * The notification sender as a fake: records every note it's asked to send, and answers with `next` (default ok). The
 * test scripts its status; a send that fails sets `lastFailure`, as the real sender does. By default it's macOS's
 * sender, with no withdraw or prune. `{ toasts: true }` makes it Windows': it can withdraw and prune, recording each,
 * and `calls` holds its sends, withdrawals and prunes in the order they were asked for.
 */
export class FakeSender implements NotificationSender {
  sent: Note[] = [];
  next: TestNotificationResult = { ok: true };
  statusCalls: { fresh: boolean | "page" }[] = [];
  state: NotifyStatus = {
    platform: "macos", canSend: true, helper: { path: "/opt/homebrew/bin/terminal-notifier", version: "3.1.0" },
    helperTooOld: false, windows: null, lastFailure: null, lastSentAt: null,
  };
  /** `send:<group>`, `withdraw:<group>` and `prune:<groups>`, in call order. */
  calls: string[] = [];
  withdrawn: string[] = [];
  pruned: string[][] = [];
  withdraw?: (group: string) => Promise<void>;
  prune?: (keepGroups: string[]) => Promise<void>;

  constructor(options: { toasts?: boolean } = {}) {
    if (!options.toasts) return;
    this.state = { ...this.state, platform: "windows", helper: null, windows: { setting: "on", doNotDisturb: false } };
    this.withdraw = async (group) => {
      this.calls.push(`withdraw:${group}`);
      this.withdrawn.push(group);
    };
    this.prune = async (keepGroups) => {
      this.calls.push(`prune:${keepGroups.join(",")}`);
      this.pruned.push([...keepGroups]);
    };
  }

  async send(note: Note): Promise<TestNotificationResult> {
    if (!this.current().canSend) return { ok: false, message: "Can't send." };
    this.calls.push(`send:${note.group}`);
    this.sent.push(note);
    const result = this.next;
    const at = new Date().toISOString();
    if (result.ok) this.state = { ...this.state, lastFailure: null, lastSentAt: at };
    else this.state = { ...this.state, lastFailure: { at, message: result.message, blocked: false } };
    return result;
  }

  async status(options: { fresh: boolean | "page" }): Promise<NotifyStatus> {
    this.statusCalls.push(options);
    return this.current();
  }

  /** The scripted status, read as the real macOS sender reads it: with no helper found, nothing can be sent. */
  private current(): NotifyStatus {
    const status = structuredClone(this.state);
    if (status.platform === "macos" && status.helper === null) status.canSend = false;
    return status;
  }
}

/** The system sounds, faked: a settable list and platform, plays recorded and answered from `next`. */
export class FakeSounds implements SystemSounds {
  platform: NotifyPlatform = "macos";
  sounds: string[] = ["Basso", "Glass", "Hero", "Tink"];
  played: string[] = [];
  next: PlaySoundResult = { ok: true };

  list(): string[] {
    return [...this.sounds];
  }

  /** A listed name, and Windows default on Windows, as the real sounds decide. */
  playable(sound: string): boolean {
    return this.sounds.includes(sound) || (this.platform === "windows" && sound === "default");
  }

  async play(sound: string): Promise<PlaySoundResult> {
    this.played.push(sound);
    return this.next;
  }
}

/** Let promise callbacks run. */
export const settle = () => new Promise((resolve) => setImmediate(resolve));

/**
 * How long `waitFor` waits by default. A git command takes 110-350 ms to start on a busy Windows machine, so one line
 * recorded on main (fetch, commit, push, move main) takes 7-9 s there (docs/changelog/2026-12-13-longer-test-waits-on-windows.md).
 */
const WAIT_MS = process.platform === "win32" ? 30_000 : 10_000;

/** Wait until `condition` holds, for work that runs real git processes in the background (Build's start and end). */
export async function waitFor(condition: () => boolean, timeoutMs = WAIT_MS): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** `waitFor` for a condition that has to be awaited, such as `acceptsConnections`. */
export async function waitForAsync(condition: () => Promise<boolean>, timeoutMs = 10_000): Promise<void> {
  const start = Date.now();
  while (!(await condition())) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** Whether something accepts connections on 127.0.0.1:`port`, found by connecting to it: works where lsof doesn't (Windows). */
export function acceptsConnections(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host: "127.0.0.1" });
    // A connect that neither succeeds nor fails (a filtered port) counts as nothing listening, so waitForAsync's own
    // timeout still applies.
    socket.setTimeout(2_000, () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

/**
 * `n` distinct ports on 127.0.0.1 that the system hands out free, never one in the cards' range, for a test to listen
 * on. A port the system hands out is never one a live listener holds, so a server a test left running, or the suite
 * in another worktree, can't fail the test (docs/specs/2026-12-06-ship-s-test-run-stops-failing-on-flaky-t.md).
 * Every server stays open until all `n` are found, so the ports differ, and all are closed before it returns.
 */
export async function freePorts<N extends number>(n: N): Promise<Ports<N>> {
  const servers: Server[] = [];
  const ports: number[] = [];
  try {
    while (ports.length < n) {
      const opened = await Promise.allSettled(Array.from({ length: n - ports.length }, listenOnFreePort));
      for (const result of opened) if (result.status === "fulfilled") servers.push(result.value);
      const failed = opened.find((result) => result.status === "rejected");
      if (failed) throw failed.reason;
      for (const result of opened) {
        const { port } = (result as PromiseFulfilledResult<Server>).value.address() as AddressInfo;
        if (port < PORT_RANGE.first || port > PORT_RANGE.last) ports.push(port);
      }
    }
  } finally {
    await Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  }
  return ports as Ports<N>;
}

/** `n` ports as a tuple of that length, so `const [a, b] = await freePorts(2)` gives two numbers. */
type Ports<N extends number, T extends number[] = []> =
  number extends N ? number[] : T["length"] extends N ? T : Ports<N, [...T, number]>;

const listenOnFreePort = () => new Promise<Server>((resolve, reject) => {
  const server = createServer();
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => resolve(server));
});

/** The ids of the issues a spec keeper message asks to judge, in order (docs/specs/2026-11-28-spec-keeper.md). */
export const keeperIssueIds = (message: string): string[] =>
  [...message.matchAll(/^- id (\S+), found in /gm)].map((m) => m[1]!);

export interface KeeperJudgmentInput {
  verdict?: "spec-wrong" | "code-wrong" | "no-change";
  level?: "minor" | "changes-signoff" | "severe";
  reason?: string;
  recommendation?: string;
  repeats?: string | null;
  /**
   * The judgment's plain words, sent as given (malformed ones too, for the lenient parse). Left out by default, so a
   * test gets the look from before plain words.
   */
  plain?: PlainIssue | null | unknown;
  /** A severe judgment's way out, sent as given (an invalid one too, for the parse). Left out by default. */
  wayOut?: unknown;
}

/** A full set of plain words for a keeper judgment (docs/specs/2026-11-29-readable-spec-keeper-questions.md). */
export function plainWords(overrides: Partial<PlainIssue> = {}): PlainIssue {
  return {
    headline: "Font sizes are saved in a file, not a table",
    spec: "The spec says each printer's font size is saved with the printer.",
    built: "The sizes are saved together in one settings file.",
    advice: "Keep it as built: it works the same for you, and the spec can say so.",
    specChanges: "The sizes stay in one file, and the spec says so.",
    codeChanges: "The developer moves the sizes onto each printer, as the spec says.",
    ...overrides,
  };
}

/**
 * A spec keeper report judging every issue its message lists, each as `judge` says for its index; by default
 * `no-change` and `minor`, which settles an issue without moving anything, with no plain words.
 */
export function keeperReport(message: string, judge: (index: number, issueId: string) => KeeperJudgmentInput = () => ({})) {
  return {
    status: "done", blockedReason: null, summary: "Judged.",
    judgments: keeperIssueIds(message).map((issueId, i) => ({
      issueId, verdict: "no-change", level: "minor", reason: "Not about the spec.", recommendation: "", repeats: null,
      ...judge(i, issueId),
    })),
  };
}

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" }).trim();

export interface TempRepo {
  root: string;
  git: (...args: string[]) => string;
  cleanup(): void;
}

/** A throwaway repo with one commit on `branch` (default main). */
export function makeRepo(options: { branch?: string; claudeMd?: boolean } = {}): TempRepo {
  const base = mkdtempSync(join(tmpdir(), "hive-test-"));
  const root = join(base, "repo");
  mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", options.branch ?? "main");
  // One write instead of a `git config` process per key, as each git process takes 110-350 ms to start on Windows
  // (docs/changelog/2026-12-19-backend-tests-beside-two-suites.md). A local identity, so the hive's own commits
  // (sign-off) work without the machine's global git config. And files come out of git as written, whatever the
  // machine's core.autocrlf: on Windows it's often true, and the repo's worktrees would then check out "card\r\n" where
  // a test wrote "card\n". Git reads a second [core] section as part of the first.
  appendFileSync(join(root, ".git", "config"),
    "[user]\n\tname = Test\n\temail = test@example.com\n[core]\n\tautocrlf = false\n");
  writeFileSync(join(root, "app.txt"), "hello\n");
  if (options.claudeMd) writeFileSync(join(root, "CLAUDE.md"), "# Test project\n");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  return { root, git: (...args) => git(root, ...args), cleanup: () => removeTemp(base) };
}

/**
 * A bare repo on `main` at `path`, for a test's origin, with `maintenance.auto` off in its own config. Each push into it
 * runs `receive-pack` there, which starts a `git maintenance run --auto` child that the push waits for. The env's
 * `maintenance.auto` in vitest.config.ts doesn't reach it: `receive-pack` reads the bare's config, and git unsets
 * `GIT_CONFIG_COUNT` for it (docs/changelog/2026-12-16-tests-pass-under-load-on-windows.md,
 * docs/changelog/2026-12-19-backend-tests-beside-two-suites.md).
 */
export function makeBareRemote(path: string): void {
  git(dirname(path), "init", "-q", "--bare", "-b", "main", path);
  appendFileSync(join(path, "config"), "[maintenance]\n\tauto = false\n");
}

/**
 * Gives the repo at `root` an `origin`: a bare clone of it at `bare`, as `makeBareRemote` and a push of `main` would
 * leave them. The bare's `main` is the repo's, the repo knows `origin/main`, and `maintenance.auto` is off in the
 * bare's config. It starts 3 git processes (the clone, its `upload-pack`, `update-ref`) where `init`, `remote add`,
 * `push` and `fetch` started 8 to 11; the remote's lines are written as `git remote add` writes them, backslashes
 * doubled. `--no-hardlinks` keeps each repo's files its own, so Windows can delete one while git reads the other
 * (docs/changelog/2026-12-20-backend-tests-beside-three-suites.md).
 */
export function addOrigin(root: string, bare: string): void {
  git(dirname(bare), "clone", "-q", "--bare", "--no-hardlinks", root, bare);
  appendFileSync(join(bare, "config"), "[maintenance]\n\tauto = false\n");
  appendFileSync(join(root, ".git", "config"),
    `[remote "origin"]\n\turl = ${bare.replace(/\\/g, "\\\\")}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`);
  git(root, "update-ref", "refs/remotes/origin/main", "main");
}

/**
 * Removes a throwaway folder, trying again for a few seconds while Windows refuses it (EPERM, EBUSY): a folder can't be
 * deleted there while a process still runs in it, and the hive's own background git (a worktree setup's
 * `listLocalFiles`, the post-turn `mergeInProgress`) may still be finishing when a test ends. Elsewhere the first try
 * succeeds. Ten tries, 100 ms longer each, stay well inside the 10 s hook limit
 * (docs/specs/2026-12-01-bring-in-martin-s-18-new-commits-in-the.md, Windows).
 */
export function removeTemp(path: string): void {
  rmSync(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

/**
 * Whether this machine lets a test create a symlink. Windows refuses (EPERM) unless Developer Mode is on or the process
 * is elevated. A test that needs one starts with `skip(!CAN_SYMLINK, NO_SYMLINKS)`, so it runs wherever symlinks work
 * and says why it was skipped where they don't. The probe's folder is removed with retries, and a folder Windows still
 * refuses is left in the temp folder: every file that imports this one runs the probe, so a failed cleanup here would
 * fail that file at import (docs/changelog/2026-12-16-tests-pass-under-load-on-windows.md).
 */
export const CAN_SYMLINK: boolean = (() => {
  const dir = mkdtempSync(join(tmpdir(), "hive-symlink-probe-"));
  try {
    writeFileSync(join(dir, "target"), "");
    symlinkSync(join(dir, "target"), join(dir, "link"));
    return true;
  } catch {
    return false;
  } finally {
    try {
      removeTemp(dir);
    } catch {
      // a probe folder left behind costs nothing
    }
  }
})();
export const NO_SYMLINKS = "this machine can't create symlinks (Windows without Developer Mode)";

/** Why a test of POSIX file modes (the exec bit, a read-only folder) can't run on Windows. */
export const NO_POSIX_MODES = "Windows has no POSIX file modes";

/** A throwaway spec-format folder with a format.md and a review.md. */
export function makeSpecFormat(): { dir: string; cleanup(): void } {
  const dir = mkdtempSync(join(tmpdir(), "hive-spec-format-"));
  writeFileSync(join(dir, "format.md"), "# What a spec contains\nWrite a spec.\n");
  writeFileSync(join(dir, "review.md"), "# The fresh-eyes review\n## For the reviewer\nReview it.\n");
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

// ---------- Web Push (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md) ----------

/** A phone's push subscription whose ECDH key and auth secret the test holds, so it can read what the hive sent. */
export interface FakeSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  /** The `PushSubscription.toJSON()` shape a phone PUTs. */
  json: { endpoint: string; keys: { p256dh: string; auth: string } };
  /** An aes128gcm body sealed for this subscription, opened as the phone's browser would. */
  decrypt(body: Uint8Array): Buffer;
}

export function fakeSubscription(endpoint = `https://fcm.googleapis.com/fcm/send/${randomBytes(8).toString("hex")}`,
  fixed: { privateKey?: Buffer; auth?: Buffer } = {}): FakeSubscription {
  const ecdh = createECDH("prime256v1");
  if (fixed.privateKey) ecdh.setPrivateKey(fixed.privateKey);
  else ecdh.generateKeys();
  const auth = fixed.auth ?? randomBytes(16);
  const p256dh = ecdh.getPublicKey().toString("base64url");
  return {
    endpoint, p256dh, auth: auth.toString("base64url"),
    json: { endpoint, keys: { p256dh, auth: auth.toString("base64url") } },
    decrypt: (body) => decryptPush(Buffer.from(body), ecdh.getPrivateKey(), auth),
  };
}

/**
 * The receiving side of RFC 8291 and RFC 8188: the header's salt and the sender's key, the same key schedule, one
 * record, and its padding and 0x02 delimiter taken off. Throws when the body doesn't open.
 */
export function decryptPush(body: Buffer, uaPrivateKey: Buffer, authSecret: Buffer): Buffer {
  const salt = body.subarray(0, 16);
  const recordSize = body.readUInt32BE(16);
  const idLength = body.readUInt8(20);
  const asPublic = body.subarray(21, 21 + idLength);
  const record = body.subarray(21 + idLength);
  if (record.length > recordSize) throw new Error("the record is longer than its size");
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(uaPrivateKey);
  const uaPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(asPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "latin1"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", secret, authSecret, keyInfo, 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0", "latin1"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0", "latin1"), 12));
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(record.subarray(record.length - 16));
  const padded = Buffer.concat([decipher.update(record.subarray(0, record.length - 16)), decipher.final()]);
  let end = padded.length - 1;
  while (end >= 0 && padded[end] === 0) end--;
  if (padded[end] !== 0x02) throw new Error("the last record has no 0x02 delimiter");
  return padded.subarray(0, end);
}

/** One request the fake push service took. */
export interface PushRequest {
  url: string;
  headers: Record<string, string>;
  body: Uint8Array;
  redirect: string;
  signal: AbortSignal;
}

/**
 * A push service for tests: it records each POST and answers 201, or what `answer` says for that request (a status,
 * or "hang" to wait until the request's signal gives up). `opened(sub)` decrypts every message sent to a subscription.
 */
export class FakePushService {
  requests: PushRequest[] = [];
  answer: (request: PushRequest) => number | "hang" = () => 201;

  readonly fetch: PushFetch = async (url, init) => {
    const request: PushRequest = { url, headers: init.headers, body: init.body, redirect: init.redirect, signal: init.signal };
    this.requests.push(request);
    const answer = this.answer(request);
    if (answer === "hang") {
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(init.signal.reason ?? new Error("aborted")));
      });
    }
    return { status: answer, body: null };
  };

  /** The requests to one subscription, each with its payload decrypted and parsed. */
  opened(sub: FakeSubscription): { request: PushRequest; payload: any }[] {
    return this.requests
      .filter((r) => r.url === new URL(sub.endpoint).href)
      .map((request) => ({ request, payload: JSON.parse(sub.decrypt(request.body).toString("utf8")) }));
  }
}
