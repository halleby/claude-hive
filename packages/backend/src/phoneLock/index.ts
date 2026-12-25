// Which folder holds the phone (docs/changelog/2026-12-25-the-card-that-holds-the-phone.md). A session takes the Clau
// kit's phone lock before it uses the phone over adb (`build_slot.py --phone --hold MIN`), and the kit names the holder
// in `~/.clau-build-slots/phone/owner`. The hive only reads that file: it never takes, tries or ends the lock.
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, posix, win32 } from "node:path";

export const PHONE_LOCK_POLL_MS = 3000;
/** How long past its end a hold may still read as held: the holder looks at the clock once a second. */
const GRACE_MS = 60_000;

const HOLD = " :: hold until ";
const OWNER = " :: owner";

export interface PhoneHold {
  pid: number;
  /** The folder the hold was taken from. */
  folder: string;
  /** When it ends, in milliseconds since the epoch. */
  until: number;
  /** The person took it themself (`--owner`), so no session holds the phone. */
  owner: boolean;
}

/**
 * The owner file: the holder's pid, then `<folder> :: hold until HH:MM`, with ` :: owner` when the person took it. The
 * end has no date, so it is the first HH:MM from `writtenAt`, when the file was written. Null for anything else.
 */
export function parseHold(text: string, writtenAt: number): PhoneHold | null {
  const [first = "", label = ""] = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const pid = /^\d+$/.test(first) ? Number(first) : 0;
  const at = label.lastIndexOf(HOLD);
  if (pid === 0 || at <= 0) return null;
  const rest = label.slice(at + HOLD.length);
  const owner = rest.endsWith(OWNER);
  const clock = /^(\d\d):(\d\d)$/.exec(owner ? rest.slice(0, -OWNER.length) : rest);
  if (!clock) return null;
  const end = new Date(writtenAt);
  end.setHours(Number(clock[1]), Number(clock[2]), 59, 999);
  if (end.getTime() < writtenAt) end.setDate(end.getDate() + 1);
  return { pid, folder: label.slice(0, at), until: end.getTime(), owner };
}

/** Whether `folder` is `root` or lies below it. Windows paths compare without case, and with either slash. */
export function isWithin(folder: string, root: string, platform: NodeJS.Platform = process.platform): boolean {
  const path = platform === "win32" ? win32 : posix;
  const plain = (p: string) => {
    const full = path.resolve(p);
    return platform === "win32" ? full.toLowerCase() : full;
  };
  const inside = path.relative(plain(root), plain(folder));
  return inside === "" || (inside !== ".." && !inside.startsWith(`..${path.sep}`) && !path.isAbsolute(inside));
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // It runs, but as someone else.
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** The part of the watcher the hive reads. */
export interface PhoneLock {
  /** The folder of the session that holds the phone; null while none does. */
  holder(): string | null;
  onChange(fn: () => void): void;
}

export interface PhoneLockOptions {
  env?: NodeJS.ProcessEnv;
  pollMs?: number;
  now?: () => number;
  alive?: (pid: number) => boolean;
}

export class PhoneLockWatcher implements PhoneLock {
  private readonly file: string;
  private readonly pollMs: number;
  private readonly now: () => number;
  private readonly alive: (pid: number) => boolean;
  private held: string | null = null;
  private listener: () => void = () => {};
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(options: PhoneLockOptions = {}) {
    const env = options.env ?? process.env;
    // CLAU_BUILD_SLOTS moves the locks, for the kit's script and here alike.
    this.file = join(env.CLAU_BUILD_SLOTS || join(homedir(), ".clau-build-slots"), "phone", "owner");
    this.pollMs = options.pollMs ?? PHONE_LOCK_POLL_MS;
    this.now = options.now ?? Date.now;
    this.alive = options.alive ?? pidAlive;
  }

  start(): void {
    this.stop();
    this.look();
    this.timer = setInterval(() => this.look(), this.pollMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  holder(): string | null {
    return this.held;
  }

  onChange(fn: () => void): void {
    this.listener = fn;
  }

  /** Reads the file again, and tells the hive when another folder holds the phone, or none does. */
  look(): void {
    const folder = this.read();
    if (folder === this.held) return;
    this.held = folder;
    this.listener();
  }

  private read(): string | null {
    let hold: PhoneHold | null;
    try {
      hold = parseHold(readFileSync(this.file, "utf8"), statSync(this.file).mtimeMs);
    } catch {
      return null; // no hold, or the holder is ending: the kit removes the whole folder
    }
    if (!hold || hold.owner) return null;
    // A holder killed outright leaves its file behind: its pid is gone, or taken by another program past the end.
    return this.now() <= hold.until + GRACE_MS && this.alive(hold.pid) ? hold.folder : null;
  }
}
