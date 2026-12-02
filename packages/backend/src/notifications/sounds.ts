// The system sounds a notification can play, and playing one on the machine the hive runs on
// (docs/specs/2026-11-30-notification-sounds-and-texts.md, Settings, stored and served; Playing a sound). On macOS the
// names are what terminal-notifier's -sound accepts: the files in /System/Library/Sounds. The page can't play them
// itself, since Chrome doesn't play .aiff, so afplay does. Windows' sounds are WindowsSounds, in ./windows.ts
// (docs/specs/2026-12-02-notifications-on-windows.md, Sounds).
import { execFile } from "node:child_process";
import { readdirSync } from "node:fs";
// posix: these are macOS paths wherever the hive runs, so they never take Windows' backslashes.
import { posix } from "node:path";
import type { NotifyPlatform, PlaySoundResult } from "@hive/shared";

export const SOUNDS_DIR = "/System/Library/Sounds";
export const AFPLAY = "/usr/bin/afplay";
const PLAY_TIMEOUT_MS = 10_000;
const EXTENSION = ".aiff";

/** The system sounds, as the notifier uses them. Tests use a fake, so they never touch the folder or the speakers. */
export interface SystemSounds {
  /** The system the hive runs on. */
  readonly platform: NotifyPlatform;
  /**
   * The sound names a notification can play besides None and the default: on macOS the names without `.aiff`, sorted,
   * read afresh on every call, and empty when the folder can't be read; on Windows Email, Messaging and Calendar
   * reminder; empty elsewhere.
   */
  list(): string[];
  /** Whether ▶ may play this sound: a listed name, plus `default` on Windows. */
  playable(sound: string): boolean;
  /** Plays one by name, answering once it has finished. A newer play cuts it short, and it then answers ok. */
  play(sound: string): Promise<PlaySoundResult>;
}

/** A running child that can be stopped. */
export interface Playing {
  kill(): unknown;
}

/** execFile with an argument array and no shell; `done` gets the error, if any, and what the child wrote to stderr. */
export type RunFile = (
  file: string,
  args: string[],
  options: { timeout: number },
  done: (error: (Error & { code?: unknown; killed?: boolean; signal?: string | null }) | null, stderr: string) => void,
) => Playing;

export interface SoundDeps {
  platform: NodeJS.Platform;
  readdir: (dir: string) => string[];
  execFile: RunFile;
}

export function defaultSoundDeps(): SoundDeps {
  return {
    platform: process.platform,
    readdir: (dir) => readdirSync(dir),
    execFile: (file, args, options, done) =>
      execFile(file, args, { timeout: options.timeout, encoding: "utf8" }, (error, _stdout, stderr) =>
        done(error, String(stderr ?? ""))),
  };
}

/** The `.aiff` names in the folder, without the extension, sorted. Empty off macOS or when the folder can't be read. */
export function listSystemSounds(deps: Pick<SoundDeps, "platform" | "readdir">): string[] {
  if (deps.platform !== "darwin") return [];
  let names: string[];
  try {
    names = deps.readdir(SOUNDS_DIR);
  } catch {
    return [];
  }
  return names
    .filter((name) => name.endsWith(EXTENSION) && !name.startsWith("."))
    .map((name) => name.slice(0, -EXTENSION.length))
    .filter((name) => name.length > 0)
    .sort((a, b) => a.localeCompare(b, "en"));
}

export class MacSystemSounds implements SystemSounds {
  /** The play still running, if any, and whether a newer one cut it short. */
  private current: { child: Playing | null; cut: boolean } | null = null;

  constructor(private deps: SoundDeps = defaultSoundDeps()) {}

  /** `macos` on macOS. Windows has WindowsSounds, so anywhere else this is `other`. */
  get platform(): NotifyPlatform {
    return this.deps.platform === "darwin" ? "macos" : "other";
  }

  list(): string[] {
    return listSystemSounds(this.deps);
  }

  /** Only a listed name: macOS default has no file, and None is silence. */
  playable(sound: string): boolean {
    return this.list().includes(sound);
  }

  play(sound: string): Promise<PlaySoundResult> {
    if (this.platform !== "macos") return Promise.resolve({ ok: false, message: "Sounds need macOS." });
    const previous = this.current;
    if (previous) {
      previous.cut = true;
      previous.child?.kill();
    }
    const entry: { child: Playing | null; cut: boolean } = { child: null, cut: false };
    this.current = entry;
    return new Promise((resolve) => {
      entry.child = this.deps.execFile(AFPLAY, [posix.join(SOUNDS_DIR, `${sound}${EXTENSION}`)], { timeout: PLAY_TIMEOUT_MS },
        (error, stderr) => {
          if (this.current === entry) this.current = null;
          // Stopped on purpose by a newer play: its tile's playing mark just clears.
          if (!error || entry.cut) return resolve({ ok: true });
          resolve({ ok: false, message: failure(error, stderr) });
        });
    });
  }
}

function failure(error: Error & { code?: unknown; killed?: boolean; signal?: string | null }, stderr: string): string {
  if (typeof error.code === "string") return `afplay couldn't run: ${error.message}`;
  if (error.killed && error.signal === "SIGTERM") {
    return `afplay didn't finish within ${PLAY_TIMEOUT_MS / 1000} seconds.`;
  }
  const said = stderr.trim();
  if (said) return said;
  return typeof error.code === "number" ? `afplay exited with code ${error.code}.` : error.message;
}
