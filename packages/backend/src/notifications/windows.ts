// Windows toasts (docs/specs/2026-12-02-notifications-on-windows.md): the sender, the sounds, and the pure functions
// they build their requests with. Every call that touches Windows is one run of packages/backend/assets/windows-toast.ps1
// with the Windows PowerShell 5.1 that ships with Windows (never pwsh 7, whose .NET has no WinRT). The request goes in
// as one base64 argument, so no card title can reach the script as code; the answer is one JSON line.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { join, resolve, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import type { NotifyStatus, PlaySoundResult, TestNotificationResult, WindowsNotifyStatus } from "@hive/shared";
import { execRun, type NotificationSender, type Note, type RunResult } from "./sender";
import type { Playing, SystemSounds } from "./sounds";

/** The app the toasts come from: its AppUserModelId under HKCU\Software\Classes\AppUserModelId, and its name. */
export const AUMID = "ClaudeHive";
export const APP_NAME = "Claude Hive";
const RUN_TIMEOUT_MS = 10_000;
/** A status read older than this is read again; Check again and the test always read afresh. */
const READ_AGAIN_MS = 60_000;

/** The sounds Settings offers on Windows, besides None and the default, in the order it lists them. */
export const WINDOWS_SOUND_NAMES = ["Email", "Messaging", "Calendar reminder"] as const;

/**
 * Each tile's Windows sound event, which the toast's `<audio>` names, and the file under %SystemRoot%\Media that ▶ plays
 * when the registry has no mapping for the event.
 */
export const WINDOWS_SOUNDS: Readonly<Record<string, { label: string; event: string; file: string }>> = {
  default: { label: "Windows default", event: "Notification.Default", file: "Windows Notify System Generic.wav" },
  Email: { label: "Email", event: "Notification.Mail", file: "Windows Notify Email.wav" },
  Messaging: { label: "Messaging", event: "Notification.IM", file: "Windows Notify Messaging.wav" },
  "Calendar reminder": { label: "Calendar reminder", event: "Notification.Reminder", file: "Windows Notify Calendar.wav" },
};

/** Characters XML 1.0 can't hold at all, which would make Windows refuse the whole toast. */
const NOT_XML = /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

/** A value as XML text or an attribute value. */
export function xmlEscape(value: string): string {
  return value.replace(NOT_XML, "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

/** The toast's `<audio>`: silent for None, else the sound's event, Windows default for a name it doesn't know. */
function audio(sound: Note["sound"]): string {
  if (sound === "none") return `<audio silent="true"/>`;
  const event = (WINDOWS_SOUNDS[sound] ?? WINDOWS_SOUNDS.default!).event;
  return `<audio src="ms-winsoundevent:${event}"/>`;
}

/**
 * The toast's XML: the title, the subtitle (left out when empty) and the message, an Open button, and the sound. A
 * click on the toast or on Open hands the page's URL to the browser (protocol activation), so nothing keeps running
 * after the send. No appLogoOverride: the header's icon is the app's own, and no large icon sits beside the text.
 */
export function toastXml(note: Note): string {
  const open = xmlEscape(note.open);
  const texts = [note.title, note.subtitle, note.message].filter((text, i) => i !== 1 || text !== "");
  return [
    `<toast launch="${open}" activationType="protocol">`,
    `<visual><binding template="ToastGeneric">`,
    ...texts.map((text) => `<text>${xmlEscape(text)}</text>`),
    `</binding></visual>`,
    `<actions><action content="Open" activationType="protocol" arguments="${open}"/></actions>`,
    audio(note.sound),
    `</toast>`,
  ].join("");
}

const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

/**
 * A toast's `Tag`: the note's group (`hive-<card id>`, `hive-usage-limit`, `hive-test`…) hashed to 16 hex characters,
 * since Windows caps a tag at 64. A newer toast with the same tag and group replaces the older one.
 */
export function toastTag(group: string): string {
  return sha256(group).slice(0, 16);
}

/**
 * This hive's own toast `Group`: `hive-` and 8 hex characters of a hash of its database path. It's the database's, not
 * the port's: the waits live in the database, so a restart on another port finds its last run's toasts, and a second
 * hive with its own database never touches this one's.
 */
export function hiveGroup(dbPath: string): string {
  return `hive-${sha256(resolve(dbPath)).slice(0, 8)}`;
}

/** The script's one argument: base64 of the request as UTF-8 JSON. */
export function encodeRequest(request: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(request), "utf8").toString("base64");
}

/** Windows PowerShell 5.1, which ships with Windows. */
export function powershellPath(systemRoot: string): string {
  return win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
}

/** The arguments for one run of the script. */
export function scriptArgs(script: string, request: Record<string, unknown>): string[] {
  return ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, encodeRequest(request)];
}

/** What a run of the script answered: its JSON, or why it failed, in the words Settings shows. */
export type ScriptAnswer = { ok: true; answer: Record<string, unknown> } | { ok: false; message: string };

/** The last line of stdout that parses as a JSON object, or null. */
function lastJson(stdout: string): Record<string, unknown> | null {
  const lines = stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(lines[i]!) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      // Not JSON: an earlier line may be.
    }
  }
  return null;
}

/** A run of the script, read: `{ ok: false, error }`, a non-zero exit, a timeout and a script that couldn't run fail. */
export function readAnswer(result: RunResult): ScriptAnswer {
  if (result.error) return { ok: false, message: `PowerShell couldn't run: ${result.error}` };
  if (result.timedOut) return { ok: false, message: `PowerShell didn't finish within ${RUN_TIMEOUT_MS / 1000} seconds.` };
  const answer = lastJson(result.stdout);
  if (answer && answer.ok === false) {
    const error = typeof answer.error === "string" && answer.error.trim() ? answer.error.trim() : "an unknown error";
    return { ok: false, message: `PowerShell stopped with "${error}"` };
  }
  if (result.code !== 0) {
    const said = result.stderr.trim().split(/\r?\n/)[0]?.trim();
    return {
      ok: false,
      message: said ? `PowerShell stopped with "${said}"` : `PowerShell exited with code ${result.code ?? "unknown"}.`,
    };
  }
  if (!answer || answer.ok !== true) return { ok: false, message: "PowerShell stopped without an answer." };
  return { ok: true, answer };
}

/** `ToastNotifier.Setting` as the script reports it; anything else is unknown. */
function readSetting(value: unknown): WindowsNotifyStatus["setting"] {
  return value === "on" || value === "off-for-app" || value === "off-for-every-app" ? value : "unknown";
}

export interface WindowsDeps {
  /** Runs a file with an argument array and no shell. */
  run: (file: string, args: string[], options: { timeout: number }) => Promise<RunResult>;
  now: () => Date;
  log: (message: string) => void;
  /** %SystemRoot%, where Windows PowerShell and the Media folder are. */
  systemRoot: string;
  /** The absolute path of windows-toast.ps1. */
  script: string;
  /** The absolute path of the PNG the toast's header shows: the same hive-icon.png macOS's notifications carry. */
  icon: string;
  /** The hive's database, whose path names this hive's toast group. */
  dbPath: string;
}

const ASSETS = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../assets");

export function defaultWindowsDeps(dbPath: string, log: (message: string) => void = (m) => console.log(m)): WindowsDeps {
  return {
    run: execRun,
    now: () => new Date(),
    log,
    systemRoot: process.env.SystemRoot ?? "C:\\Windows",
    script: join(ASSETS, "windows-toast.ps1"),
    icon: join(ASSETS, "hive-icon.png"),
    dbPath,
  };
}

/** How the log names a note: its title, and its subtitle when it has one. */
function noteName(note: Note): string {
  return note.subtitle ? `${note.title} · ${note.subtitle}` : note.title;
}

export class WindowsToastSender implements NotificationSender {
  private readonly deps: WindowsDeps;
  /** This hive's own toast group: remove and prune touch nothing else. */
  readonly group: string;
  private lastFailure: NotifyStatus["lastFailure"] = null;
  private lastSentAt: string | null = null;
  /** The last status read, and when it was made. */
  private read: { at: number; windows: WindowsNotifyStatus } | null = null;
  private reading: Promise<void> | null = null;
  /** prune, withdraw and send run one at a time, in the order they were asked for. */
  private tail: Promise<unknown> = Promise.resolve();

  constructor(deps: Partial<WindowsDeps> & { dbPath: string }) {
    this.deps = { ...defaultWindowsDeps(deps.dbPath, deps.log), ...deps };
    this.group = hiveGroup(this.deps.dbPath);
  }

  /**
   * What Settings shows. `fresh: true` (Check again, the test) reads afresh; anything else, a page load included, reuses
   * a read under a minute old, and reads when there's none. Reads at the same time share one run. It never waits for
   * the queue.
   */
  async status(options: { fresh: boolean | "page" }): Promise<NotifyStatus> {
    const stale = this.read === null || this.deps.now().getTime() - this.read.at > READ_AGAIN_MS;
    if (options.fresh === true || stale) await this.readStatus();
    const windows = this.read?.windows ?? { setting: "unknown", doNotDisturb: null };
    return {
      platform: "windows",
      canSend: true,
      helper: null,
      helperTooOld: false,
      windows: { ...windows },
      lastFailure: this.lastFailure ? { ...this.lastFailure } : null,
      lastSentAt: this.lastSentAt,
    };
  }

  /**
   * Shows the toast. It's sent even when Windows has toasts off for Claude Hive: Windows drops it, and turning them
   * back on works at once.
   */
  send(note: Note): Promise<TestNotificationResult> {
    return this.queue(async () => {
      const result = await this.call({
        op: "show", aumid: AUMID, name: APP_NAME, icon: this.deps.icon, xml: toastXml(note), tag: toastTag(note.group),
        group: this.group,
      });
      const at = this.deps.now().toISOString();
      if (!result.ok) {
        this.lastFailure = { at, message: result.message, blocked: false };
        this.deps.log(`Notification "${noteName(note)}" didn't go out: ${result.message}`);
        return { ok: false, message: result.message };
      }
      this.lastFailure = null;
      this.lastSentAt = at;
      this.deps.log(`Notification sent: ${noteName(note)}`);
      return { ok: true };
    });
  }

  /** Takes a note group's toast out of Notification Center. A failure is only logged. */
  withdraw(group: string): Promise<void> {
    return this.queue(async () => {
      const result = await this.call({ op: "remove", aumid: AUMID, tag: toastTag(group), group: this.group });
      if (!result.ok) this.deps.log(`Notifications: the toast for ${group} wasn't withdrawn: ${result.message}`);
    });
  }

  /** Removes every toast in this hive's group but those of `keepGroups`. A failure is only logged. */
  prune(keepGroups: string[]): Promise<void> {
    return this.queue(async () => {
      const result = await this.call({ op: "prune", aumid: AUMID, group: this.group, keep: keepGroups.map(toastTag) });
      if (!result.ok) this.deps.log(`Notifications: old toasts weren't cleared: ${result.message}`);
      else if (typeof result.answer.removed === "number" && result.answer.removed > 0) {
        this.deps.log(`Notifications: cleared ${result.answer.removed} toast(s) whose wait ended.`);
      }
    });
  }

  private queue<T>(job: () => Promise<T>): Promise<T> {
    const next = this.tail.then(job, job);
    this.tail = next.catch(() => undefined);
    return next;
  }

  private readStatus(): Promise<void> {
    if (this.reading) return this.reading;
    this.reading = (async () => {
      const result = await this.call({ op: "status", aumid: AUMID });
      let windows: WindowsNotifyStatus = { setting: "unknown", doNotDisturb: null };
      if (result.ok) {
        const dnd = result.answer.doNotDisturb;
        windows = { setting: readSetting(result.answer.setting), doNotDisturb: typeof dnd === "boolean" ? dnd : null };
      } else {
        this.deps.log(`Notifications: Windows' notification settings couldn't be read: ${result.message}`);
      }
      this.read = { at: this.deps.now().getTime(), windows };
    })().finally(() => {
      this.reading = null;
    });
    return this.reading;
  }

  private async call(request: Record<string, unknown>): Promise<ScriptAnswer> {
    const result = await this.deps.run(powershellPath(this.deps.systemRoot), scriptArgs(this.deps.script, request),
      { timeout: RUN_TIMEOUT_MS });
    return readAnswer(result);
  }
}

/** Runs a file with an argument array and no shell, and can be stopped; `done` gets stdout. */
export type RunKillable = (
  file: string,
  args: string[],
  options: { timeout: number },
  done: (result: RunResult) => void,
) => Playing;

export interface WindowsSoundDeps {
  run: RunKillable;
  systemRoot: string;
  script: string;
}

export function defaultWindowsSoundDeps(): WindowsSoundDeps {
  return {
    run: (file, args, options, done) =>
      execFile(file, args, { timeout: options.timeout, encoding: "utf8", windowsHide: true }, (error, stdout, stderr) => {
        const failed = error as (NodeJS.ErrnoException & { killed?: boolean; signal?: string; code?: unknown }) | null;
        done({
          code: !failed ? 0 : typeof failed.code === "number" ? failed.code : null,
          stdout: String(stdout ?? ""),
          stderr: String(stderr ?? ""),
          timedOut: !!failed && failed.killed === true && failed.signal === "SIGTERM",
          error: !!failed && typeof failed.code === "string" ? failed.message : null,
        });
      }),
    systemRoot: process.env.SystemRoot ?? "C:\\Windows",
    script: join(ASSETS, "windows-toast.ps1"),
  };
}

/** Windows' sounds: ▶ plays the file Windows maps the sound's event to, as the toast would. */
export class WindowsSounds implements SystemSounds {
  readonly platform = "windows" as const;
  /** The play still running, if any, and whether a newer one cut it short. */
  private current: { child: Playing | null; cut: boolean } | null = null;

  constructor(private deps: WindowsSoundDeps = defaultWindowsSoundDeps()) {}

  list(): string[] {
    return [...WINDOWS_SOUND_NAMES];
  }

  /** A listed sound, or Windows default. */
  playable(sound: string): boolean {
    return sound === "default" || this.list().includes(sound);
  }

  play(sound: string): Promise<PlaySoundResult> {
    const entry = WINDOWS_SOUNDS[sound];
    if (!entry || !this.playable(sound)) {
      return Promise.resolve({ ok: false, message: `There's no system sound called ${sound} to play.` });
    }
    const previous = this.current;
    if (previous) {
      previous.cut = true;
      previous.child?.kill();
    }
    const playing: { child: Playing | null; cut: boolean } = { child: null, cut: false };
    this.current = playing;
    const request = { op: "play", event: entry.event, fallback: win32.join(this.deps.systemRoot, "Media", entry.file) };
    return new Promise((resolve) => {
      playing.child = this.deps.run(powershellPath(this.deps.systemRoot), scriptArgs(this.deps.script, request),
        { timeout: RUN_TIMEOUT_MS }, (result) => {
          if (this.current === playing) this.current = null;
          // Stopped on purpose by a newer play: its tile's playing mark just clears.
          if (playing.cut) return resolve({ ok: true });
          const read = readAnswer(result);
          if (!read.ok) return resolve({ ok: false, message: read.message });
          if (read.answer.played === false) {
            return resolve({
              ok: false,
              message: `Windows plays no sound for ${entry.label}: Sound settings set it to (None).`,
            });
          }
          resolve({ ok: true });
        });
    });
  }
}
