// How the hive starts a shell command and ends everything it started, on macOS/Linux and on Windows. Every command
// the hive runs itself (a card's app in Try it, the tests on Ship's squash) goes through here, so the platform
// difference lives in one file.
//
// - macOS and Linux: `sh -c`, as the head of its own process group, which a signal to `-pid` ends as a whole.
// - Windows: Git for Windows' `sh.exe`, the shell Claude Code's own Bash tool runs commands in, so a command a setup
//   session checked there runs the same way here. Windows has no process groups to signal. There is no gentle stop:
//   SIGTERM and SIGKILL both end the tree at once. Parent ids are all Windows gives to find the tree, and Git Bash
//   breaks that chain: a command that runs through a script (`npm`, `./run.sh`) leaves processes whose parent has
//   ended. So every command gets a mark of its own in its environment, which everything under it inherits, and a
//   scan finds each Git Bash process that carries the mark. The shell and those processes are the roots. One
//   PowerShell call, the tree ender, then ends what is under the roots in rounds: each round lists the processes
//   again and ends the members, also what a member started while the round before ended it. A single
//   `taskkill /T` read the tree once, and a child started after that read ran on in the worktree
//   (docs/changelog/2026-12-17-stop-ends-what-starts-during-the-kill.md). When the call fails before it ends
//   anything, `taskkill /T /F` on the roots ends the tree as before. The hive's exit keeps one scan and one taskkill.
import { execFile, execFileSync, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { asClause, callFailure, encodeCommand, realExec, type Exec } from "./windowsProcesses";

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

/** How many times the tree ender ends what it finds, before it gives up with `left`. */
const ENDER_ROUNDS = 5;

/**
 * Run by PowerShell after a first line that sets `$roots`: ends the tree under those processes in rounds, also what
 * the tree starts while it ends. Each round lists every process and finds the members. A member is a process, an id
 * and a start time together, since Windows gives an ended process's id to a new one, often at once. `$seen` keeps every
 * start time listed for each id. A root joins from the first list only, with its start time from there. Any later
 * process joins when its parent is a member: the latest process with its parent's id that started no later than it.
 * So a new process with an ended member's id joins when its own parent is a member, and a child of a non-member that
 * took a member's id doesn't. The members are kept across rounds, so a child whose parent has ended still joins. When
 * no member is alive, the script prints `done`: an ended process starts nothing, so nothing more can come. Otherwise
 * one `taskkill /F` ends every live member, and `Wait-Process` waits up to 2 s for them. `ending` comes before the
 * first taskkill; after `ENDER_ROUNDS` taskkills the script prints `left` with the ids still alive. A process list that
 * fails ends the script with an error, never with `done`.
 *
 * Keyed by id alone, a new process with an ended member's id was skipped, and its children with it, while the script
 * printed `done`: the restart helper's looping repro left the loop's bash running in 3 of 55 starts under load
 * (docs/changelog/2026-12-20-restart-helper-ends-what-npm-starts.md).
 *
 * taskkill gets no `/T`: it would also end a child that started after the list, which no list then shows, and a
 * process that child started just before it ended would run on with an unknown parent. In 8 Stops of a command that
 * starts a node every 50 ms, `/T` left a node twice; without it, none. A child started after the list lives on to the
 * next round instead, where its parent is a member.
 *
 * It runs in Constrained Language Mode: plain hashtables, arrays and `[int]` casts, and no `Add-Type`,
 * `[pscustomobject]` or `[Console]`. The ids are `[int]` everywhere, since a hashtable tells a `UInt32` key from an
 * `Int32` one.
 *
 * `scripts/restart-hive.mjs` copies it literally, with `ENDER_ROUNDS`, `ENDER_MS` and `rootIds`, and a test keeps the
 * two `treeEnderScript` outputs equal.
 */
const TREE_ENDER = `$ProgressPreference = 'SilentlyContinue'
$members = @{}
$seen = @{}
$said = $false
$result = $null
for ($round = 0; $null -eq $result; $round++) {
  $list = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate -ErrorAction Stop)
  foreach ($p in $list) {
    $id = [int]$p.ProcessId
    $at = $p.CreationDate
    if ($null -eq $at) { continue }
    if (-not $seen.ContainsKey($id)) { $seen[$id] = @() }
    if ($seen[$id] -notcontains $at) { $seen[$id] += $at }
    if ($round -eq 0 -and $roots -contains $id) { $members["$id@$($at.Ticks)"] = $true }
  }
  do {
    $grew = $false
    foreach ($p in $list) {
      $id = [int]$p.ProcessId
      $parent = [int]$p.ParentProcessId
      $at = $p.CreationDate
      if ($null -eq $at -or $id -eq $parent -or $members.ContainsKey("$id@$($at.Ticks)") -or -not $seen.ContainsKey($parent)) { continue }
      $before = $null
      foreach ($t in $seen[$parent]) { if ($t -le $at -and ($null -eq $before -or $t -gt $before)) { $before = $t } }
      if ($null -eq $before -or -not $members.ContainsKey("$parent@$($before.Ticks)")) { continue }
      $members["$id@$($at.Ticks)"] = $true
      $grew = $true
    }
  } while ($grew)
  $live = @(foreach ($p in $list) {
    $at = $p.CreationDate
    if ($null -ne $at -and $members.ContainsKey("$([int]$p.ProcessId)@$($at.Ticks)")) { [int]$p.ProcessId }
  })
  if ($live.Count -eq 0) { $result = 'done'; continue }
  if ($round -ge ${ENDER_ROUNDS}) { $result = "left $($live -join ' ')"; continue }
  if (-not $said) { 'ending'; $said = $true }
  $kill = @('/F')
  foreach ($id in $live) { $kill += '/PID'; $kill += "$id" }
  $null = & taskkill.exe $kill 2>&1
  Wait-Process -Id $live -Timeout 2 -ErrorAction SilentlyContinue
}
$result
`;

/** The tree ender's limit: Stop waits for it. A PowerShell start alone took 1.9 s on a quiet machine. */
const ENDER_MS = 20_000;

/** The ids a script or taskkill may take as roots: positive whole numbers, once each, never the hive's own. */
function rootIds(roots: readonly number[]): number[] {
  return [...new Set(roots.filter((pid) => Number.isSafeInteger(pid) && pid > 0 && pid !== process.pid))];
}

/** The tree ender for these roots. Only positive whole numbers reach the script's text; anything else is dropped. */
export function treeEnderScript(roots: readonly number[]): string {
  return `$roots = @(${rootIds(roots).join(",")})\n${TREE_ENDER}`;
}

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
 * The roots of the commands' whole trees, empty when nothing is left to end: each shell itself while it runs, and the
 * marked processes `scan` lists. An ended shell's id is left out, since Windows may have given it to another program
 * by now.
 */
function rootsOf(children: ChildProcess[], scan: string): number[] {
  const pids: number[] = [];
  for (const child of children) if (child.pid && child.exitCode === null && child.signalCode === null) pids.push(child.pid);
  for (const word of scan.split(/\s+/)) pids.push(Number(word));
  return rootIds(pids);
}

/** taskkill's arguments for the trees under these roots. */
function taskkillArgs(roots: readonly number[]): string[] {
  return [...roots.flatMap((pid) => ["/PID", String(pid)]), "/T", "/F"];
}

/**
 * Makes what ends the trees under these roots on Windows: one PowerShell call of the tree ender. It succeeds when the
 * call exits 0 and its last line is `done` or `left`. When the call fails before the script's `ending` line, it
 * hasn't ended anything, and taskkill ends the roots' trees as before the ender. After `ending` nothing more runs: the
 * roots may have ended up to `ENDER_MS` before, and Windows may have given their ids to other programs. The first time
 * a maker falls back on taskkill, the log says why, once. The promise never rejects.
 */
export function makeTreeEnder({ exec = realExec, log = (line: string) => console.error(line) }: {
  exec?: Exec;
  log?: (line: string) => void;
} = {}): (roots: readonly number[]) => Promise<void> {
  let told = false;
  return async (roots) => {
    const ids = rootIds(roots);
    if (!ids.length) return;
    let stdout = "";
    let failure: string | null = null;
    try {
      const args = ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodeCommand(treeEnderScript(ids))];
      stdout = (await exec("powershell", args, { windowsHide: true, timeout: ENDER_MS })).stdout;
    } catch (error) {
      // what the script printed before it failed or ran out of time still says whether it began to end the tree
      const partial = (error as { stdout?: unknown } | null)?.stdout;
      stdout = typeof partial === "string" ? partial : "";
      failure = callFailure(error);
    }
    const lines = stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const last = lines.at(-1) ?? "";
    if (failure === null && (last === "done" || /^left\b/.test(last))) return;
    if (lines.includes("ending")) return;
    if (!told) {
      told = true;
      const reason = failure ?? "PowerShell's output didn't end with done or left";
      log(`The Windows tree ender didn't run: ${asClause(reason)}. Stop ended the tree with taskkill only.`);
    }
    try {
      await exec("taskkill", taskkillArgs(ids), { windowsHide: true, timeout: TASKKILL_MS });
    } catch {
      // taskkill fails when part of the tree is gone already
    }
  };
}

/**
 * The tree ender every `killTree` on Windows uses, and the sweep of a card's ports, so its log line comes once per start
 * of the hive.
 */
export const endTree = makeTreeEnder();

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
 * promise settles once the tree has ended: the scan for the marked processes took up to 15 s on a busy machine, and
 * the tree ender after it has up to `ENDER_MS`, about 2.5–3 s on a quiet one. It ends the tree in rounds until a list
 * shows no member alive, or gives up after `ENDER_ROUNDS` with the ids still alive. When it fails before it ends
 * anything, taskkill ends the roots' trees, with up to `TASKKILL_MS`. A caller that waits for the exit counts from
 * there. Elsewhere it settles at once. It never rejects.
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
      const roots = rootsOf([child], scan);
      if (!roots.length) return resolve();
      void endTree(roots).then(resolve);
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
 * the exit has `EXIT_MS` for both, however many apps run. It runs no tree ender: a PowerShell start would take that
 * time from taskkill, and the race the ender closes needs a stop inside a command's first steps.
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
  const roots = rootsOf(started, marked);
  if (!roots.length) return;
  try {
    const left = EXIT_MS - (Date.now() - began);
    execFileSync("taskkill", taskkillArgs(roots), { windowsHide: true, stdio: "ignore", timeout: Math.max(TASKKILL_MS, left) });
  } catch {
    // part of the tree is gone already
  }
}
