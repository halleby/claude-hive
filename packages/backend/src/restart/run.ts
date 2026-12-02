// Runs one check of the restart (the typecheck, the page build) as a child of the hive, with a time limit and a way to
// stop it: Cancel ends a check that runs (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, Waiting
// for what's running). On Windows npm and npx are .cmd files, so they run through `cmd.exe /d /c`, as `hive` runs them.
import { spawn } from "node:child_process";

export interface CommandResult {
  ok: boolean;
  /** The last 40 lines of its output, stdout and stderr together. */
  output: string[];
  /** Why it failed, in a few words: "exit code 2", "it ran past 5 min", "it was stopped". */
  reason: string | null;
}

export type CommandRunner = (
  command: string[], cwd: string, limitMs: number, signal: AbortSignal,
) => Promise<CommandResult>;

/** How many output lines a failure keeps. */
export const OUTPUT_LINES = 40;

/** A 40-line ring of a stream's lines. */
export class OutputRing {
  private lines: string[] = [];
  private partial = "";

  push(chunk: string): void {
    const parts = (this.partial + chunk).split(/\r?\n/);
    this.partial = parts.pop() ?? "";
    for (const line of parts) this.add(line);
  }

  private add(line: string): void {
    this.lines.push(line);
    if (this.lines.length > OUTPUT_LINES) this.lines.shift();
  }

  done(): string[] {
    if (this.partial) {
      this.add(this.partial);
      this.partial = "";
    }
    return [...this.lines];
  }
}

/** The command as the platform runs it: through `cmd.exe /d /c` on Windows for npm and npx. */
export function platformCommand(command: string[], platform: NodeJS.Platform = process.platform): [string, string[]] {
  const [file, ...args] = command;
  if (platform === "win32" && (file === "npm" || file === "npx")) return ["cmd.exe", ["/d", "/c", file, ...args]];
  return [file!, args];
}

/** Ends a child and everything it started: its tree on Windows, its process group elsewhere. */
function endTree(pid: number | undefined): void {
  if (!pid) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/F", "/T", "/PID", String(pid)], { windowsHide: true, stdio: "ignore" }).on("error", () => {});
    } else {
      process.kill(-pid, "SIGKILL");
    }
  } catch {
    // already gone
  }
}

export const runCommand: CommandRunner = (command, cwd, limitMs, signal) =>
  new Promise((resolve) => {
    const ring = new OutputRing();
    const [file, args] = platformCommand(command);
    let settled = false;
    let why: string | null = null;
    const child = spawn(file, args, {
      cwd, env: process.env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32",
    });
    const finish = (ok: boolean, reason: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      resolve({ ok, output: ring.done(), reason });
    };
    const timer = setTimeout(() => {
      why = `it ran past ${Math.round(limitMs / 60_000)} min`;
      endTree(child.pid);
    }, limitMs);
    timer.unref?.();
    const onAbort = () => {
      why = "it was stopped";
      endTree(child.pid);
    };
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
    child.stdout?.setEncoding("utf8").on("data", (chunk: string) => ring.push(chunk));
    child.stderr?.setEncoding("utf8").on("data", (chunk: string) => ring.push(chunk));
    child.on("error", (error) => finish(false, error.message));
    child.on("close", (code) => {
      if (why) finish(false, why);
      else finish(code === 0, code === 0 ? null : `exit code ${code}`);
    });
  });
