// How the hive starts a shell command and ends everything it started, on macOS/Linux and on Windows. Every command
// the hive runs itself (a card's app in Try it, the tests on Ship's squash) goes through here, so the platform
// difference lives in one file.
//
// - macOS and Linux: `sh -c`, as the head of its own process group, which a signal to `-pid` ends as a whole.
// - Windows: Git for Windows' `sh.exe`, the shell Claude Code's own Bash tool runs commands in, so a command a setup
//   session checked there runs the same way here. Windows has no process groups to signal; the tree under the shell
//   is ended with `taskkill /T /F`. There is no gentle stop: SIGTERM and SIGKILL both end the tree at once.
//   `taskkill /T` follows parent ids, and Git Bash breaks that chain: a command that runs through a script (`npm`,
//   `./run.sh`) leaves processes whose parent has ended, which `/T` from the shell never reaches. So every command
//   gets a mark of its own in its environment, which everything under it inherits, and ending the tree also ends
//   each Git Bash process that carries the mark, with what is under it.
import { execFile, execFileSync, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

const WINDOWS = process.platform === "win32";

/** The environment variable that marks everything under one `spawnShell` command on Windows. */
const TREE_VAR = "HIVE_TREE";

/** Each Windows command's own mark. */
const trees = new WeakMap<ChildProcess, string>();

/**
 * Run by sh.exe with the seconds it waits for progress as `$1`, the folder that lists the processes as `$2` (`/proc`
 * when empty), and the marks' `NAME=value` lines after them: prints the Windows process id of every Git Bash process
 * whose environment holds one of those lines. Git Bash lists only its own kind of process; the others are under one
 * of them.
 *
 * Each process is read in a job of its own: reading the environment of a leftover program whose Git Bash parent has
 * ended hangs up the reader, and one `grep` over all of them then finds nothing, for every command, until that
 * leftover is gone. It uses only the shell's own commands, so it needs nothing on PATH.
 *
 * The jobs write into one pipe: `+` as each starts, `=` as each ends, and the id each finds. The reading end passes
 * the ids on. It stops when the pipe closes, once every job has ended, or when nothing has come through for `$1`
 * seconds, which leaves only readers that hang. A fixed limit cut off scans that were still finding processes: on a
 * busy machine, starting the jobs alone took up to 15 s (docs/changelog/2026-12-13-scan-ends-when-it-stops-moving.md).
 */
const MARKED = [
  't=$1; r=${2:-/proc}; shift 2',
  '{ for p in "$r"/[0-9]*; do',
  '  echo +',
  '  ( while IFS= read -r -d "" v; do',
  '      for m do if [ "$v" = "$m" ]; then read -r w < "$p/winpid" && echo "$w"; break 2; fi; done',
  '    done < "$p/environ"; echo = ) 2>/dev/null &',
  'done; } | while IFS= read -r -t "$t" line; do case "$line" in +|=) ;; *) echo "$line" ;; esac; done',
].join("\n");

/** Seconds the scan waits with nothing coming through before it leaves the jobs still running as hung readers. */
export const SCAN_IDLE_S = 5;

/** A last limit on the whole scan. A scan ends once its jobs have ended or gone quiet, so it shouldn't come into it. */
const SCAN_MS = 30_000;

/**
 * The exit's time for its scan and taskkill together. The restart helper ends the old hive by force once it has run
 * 30 s past the hand-over (`pidWaitMs` in scripts/restart-hive.mjs), and the apps still on the list would then run on.
 * So the two stay under that, and taskkill gets whatever the scan leaves: one taskkill ends every app's tree.
 */
const EXIT_MS = 25_000;

/** The scan's share of `EXIT_MS` at most, so taskkill keeps `TASKKILL_MS` or more. */
const EXIT_SCAN_MS = 15_000;

/** taskkill's limit: Stop waits for it, and one that hangs mustn't hang Stop or the exit. */
const TASKKILL_MS = 10_000;

/** Where the scan looks and how long it waits: tests give a folder laid out as Git Bash's `/proc`, with `/` in its path. */
interface ScanAt {
  root?: string;
  idleS?: number;
}

/** sh.exe's arguments for the scan. */
function markedArgs(marks: string[], { root, idleS = SCAN_IDLE_S }: ScanAt = {}): string[] {
  return ["-c", MARKED, "hive", String(idleS), root ?? "", ...marks];
}

/**
 * The Windows process ids the scan printed, one per line, also when it failed or reached `SCAN_MS`: what it printed
 * holds either way.
 */
export function scanMarked(sh: string, marks: string[], at: ScanAt = {}): Promise<string> {
  return new Promise((resolve) => {
    execFile(sh, markedArgs(marks, at), { windowsHide: true, timeout: SCAN_MS }, (_error, stdout) => {
      resolve(String(stdout ?? ""));
    });
  });
}

/** sh.exe and the marks that find these commands' marked processes, or null when there is nothing to ask. */
function scanOf(children: ChildProcess[]): { sh: string; marks: string[] } | null {
  const marks = children.flatMap((child) => {
    const tree = trees.get(child);
    return tree ? [`${TREE_VAR}=${tree}`] : [];
  });
  const sh = findWindowsSh();
  return marks.length && sh ? { sh, marks } : null;
}

/**
 * taskkill's arguments for the commands' whole trees, or null when nothing is left to end: each shell itself while it
 * runs, and the marked processes `scan` lists. An ended shell's id is left out, since Windows may have given it to
 * another program by now.
 */
function taskkillArgs(children: ChildProcess[], scan: string): string[] | null {
  const pids = new Set<number>();
  for (const child of children) if (child.pid && child.exitCode === null && child.signalCode === null) pids.add(child.pid);
  for (const word of scan.split(/\s+/)) {
    const pid = Number(word);
    if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) pids.add(pid);
  }
  return pids.size ? [...[...pids].flatMap((pid) => ["/PID", String(pid)]), "/T", "/F"] : null;
}

let cachedSh: string | null | undefined;

/**
 * Git for Windows' sh.exe, or null when it can't be found. Looked for in: `HIVE_SH`, Claude Code's own
 * `CLAUDE_CODE_GIT_BASH_PATH`, the Git install `git --exec-path` belongs to, and the usual install folders.
 * `bin/sh.exe` is preferred over `usr/bin/sh.exe`: it sets up PATH for the tools a POSIX command expects.
 */
export function findWindowsSh(env: NodeJS.ProcessEnv = process.env): string | null {
  if (cachedSh !== undefined) return cachedSh;
  const candidates: string[] = [];
  if (env.HIVE_SH) candidates.push(env.HIVE_SH);
  if (env.CLAUDE_CODE_GIT_BASH_PATH) candidates.push(env.CLAUDE_CODE_GIT_BASH_PATH);
  try {
    // e.g. C:/Program Files/Git/mingw64/libexec/git-core: the install root is three folders up.
    const execPath = execFileSync("git", ["--exec-path"], { encoding: "utf8", windowsHide: true }).trim();
    const root = dirname(dirname(dirname(execPath)));
    candidates.push(join(root, "bin", "sh.exe"), join(root, "usr", "bin", "sh.exe"));
  } catch {
    // git isn't on PATH; the usual folders are still tried
  }
  for (const base of [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs")]) {
    if (base) candidates.push(join(base, "Git", "bin", "sh.exe"), join(base, "Git", "usr", "bin", "sh.exe"));
  }
  cachedSh = candidates.find((c) => existsSync(c)) ?? null;
  return cachedSh;
}

/**
 * Starts a shell command in a folder, with its output piped. Throws when it can't start at all; on Windows that
 * includes a machine without Git for Windows' sh.exe.
 */
export function spawnShell(command: string, cwd: string): ChildProcess {
  if (!WINDOWS) {
    return spawn("sh", ["-c", command], { cwd, detached: true, stdio: ["ignore", "pipe", "pipe"], env: process.env });
  }
  const sh = findWindowsSh();
  if (!sh) throw new Error("Git for Windows' sh.exe wasn't found. Install Git for Windows, or set HIVE_SH to sh.exe.");
  const tree = randomUUID();
  const child = spawn(sh, ["-c", command], {
    cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, [TREE_VAR]: tree },
  });
  trees.set(child, tree);
  return child;
}

/**
 * Ends a process `spawnShell` started and everything under it. On Windows both signals end the tree at once, and the
 * promise settles once taskkill has run: the scan for the marked processes before it took up to 15 s on a busy
 * machine, and taskkill itself has up to `TASKKILL_MS`, so a caller that waits for the exit counts from there.
 * Elsewhere it settles at once. It never rejects.
 */
export function killTree(child: ChildProcess, signal: "SIGTERM" | "SIGKILL"): Promise<void> {
  if (!child.pid) return Promise.resolve();
  if (!WINDOWS) {
    try {
      process.kill(-child.pid, signal);
    } catch {
      // the group is gone already
    }
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    const end = (scan: string) => {
      const args = taskkillArgs([child], scan);
      if (!args) return resolve();
      // taskkill fails when part of the tree is gone already. Stop waits for it, so it gets a time limit too.
      execFile("taskkill", args, { windowsHide: true, timeout: TASKKILL_MS }, () => resolve());
    };
    const scan = scanOf([child]);
    if (!scan) return end("");
    // Whatever the scan printed is used, also when it failed or ran out of time: the shell's own tree still ends.
    void scanMarked(scan.sh, scan.marks).then(end);
  });
}

/**
 * As `killTree` with SIGKILL for each of `children`, but done before it returns: for the hive's own exit, when nothing
 * async still runs. On Windows one scan finds every child's marked processes and one taskkill ends them all, since
 * the exit has `EXIT_MS` for both, however many apps run.
 */
export function killTreesSync(children: ChildProcess[]): void {
  const started = children.filter((child) => child.pid);
  if (!started.length) return;
  if (!WINDOWS) {
    for (const child of started) {
      try {
        process.kill(-child.pid!, "SIGKILL");
      } catch {
        // the group is gone already
      }
    }
    return;
  }
  const began = Date.now();
  let marked = "";
  const scan = scanOf(started);
  if (scan) {
    try {
      marked = execFileSync(scan.sh, markedArgs(scan.marks), {
        windowsHide: true, timeout: EXIT_SCAN_MS, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
      });
    } catch (error) {
      // the scan failed or ran out of time: what it printed is still used, and the shell's own tree still ends
      const partial = (error as { stdout?: unknown }).stdout;
      marked = typeof partial === "string" ? partial : "";
    }
  }
  const args = taskkillArgs(started, marked);
  if (!args) return;
  try {
    const left = EXIT_MS - (Date.now() - began);
    execFileSync("taskkill", args, { windowsHide: true, stdio: "ignore", timeout: Math.max(TASKKILL_MS, left) });
  } catch {
    // part of the tree is gone already
  }
}
