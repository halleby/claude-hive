// Each card's own block of ports, and stopping what still listens on them when the card leaves Build, Check or Try it
// (docs/specs/2026-11-27-worktree-setup-and-try-it.md). The preview service will grow here.
//
// "From inside its worktree" is a listener's working folder. macOS gives it through lsof. On Windows the folder is
// read from the process itself, through a C# reader that PowerShell compiles (windowsProcesses.ts), and the command
// line and the parents still decide when it can't be read or lies elsewhere
// (docs/specs/2026-12-02-stop-stray-listeners-on-windows-by-their.md).
import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { sep } from "node:path";
import { promisify } from "node:util";
import { CARD_PORTS } from "@hive/shared";
import { endTree } from "./shell";
import { makeProcessReader, startedAt, type WinProcess } from "./windowsProcesses";

const run = promisify(execFile);

/** The range card port blocks come from: 80 blocks of 10. */
export const PORT_RANGE = { first: 5200, last: 5999 } as const;

/** A process the hive stopped, and the port it was listening on. */
export interface StoppedListener {
  port: number;
  pid: number;
}

/** The ports a card may use and stopping what's left on them; behind an interface so tests don't run lsof. */
export interface PortService {
  /** The first port of a free block of CARD_PORTS: not taken by another card, and nothing listening on any of it. */
  assign(taken: number[]): Promise<number | null>;
  /**
   * Stops what listens on these ports from inside the worktree: SIGTERM, then SIGKILL after `graceMs`. A process
   * whose working folder is elsewhere (another program that took the port later, your own copy) is left alone.
   */
  stopListeners(ports: number[], worktree: string, graceMs?: number): Promise<StoppedListener[]>;
}

/** The card's ports, from the first one. */
export const cardPorts = (first: number) => Array.from({ length: CARD_PORTS }, (_, i) => first + i);

const WINDOWS = process.platform === "win32";

/**
 * The listening process ids in `netstat -ano` output for one TCP port, IPv4 and IPv6. A line reads
 * `TCP    [::1]:5200    [::]:0    LISTENING    1234`. A listener is known by having no other end (`0.0.0.0:0` or
 * `[::]:0`), not by its state: Windows writes the state in its own language (`ABHÖREN` in German), in one word or
 * several, so the process id is read from the end of the line.
 */
export function netstatListeners(stdout: string, port: number): number[] {
  const pids = new Set<number>();
  for (const line of stdout.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols[0] !== "TCP" || cols.length < 5 || !/^(0\.0\.0\.0|\[::\]):0$/.test(cols[2]!)) continue;
    if (!cols[1]?.endsWith(`:${port}`)) continue;
    const pid = Number(cols[cols.length - 1]);
    if (Number.isInteger(pid) && pid > 0) pids.add(pid);
  }
  return [...pids];
}

/** `netstat -ano` for TCP and TCPv6 together; a TCPv6 read that fails counts as empty. Throws when TCP's fails. */
async function readNetstat(): Promise<string> {
  const { stdout } = await run("netstat", ["-ano", "-p", "TCP"], { windowsHide: true });
  const v6 = await run("netstat", ["-ano", "-p", "TCPv6"], { windowsHide: true }).catch(() => ({ stdout: "" }));
  return `${stdout}\n${v6.stdout}`;
}

/** The ids of the processes listening on a TCP port. */
export async function listeners(port: number): Promise<number[]> {
  if (WINDOWS) {
    try {
      return netstatListeners(await readNetstat(), port);
    } catch {
      return [];
    }
  }
  try {
    const { stdout } = await run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"]);
    return stdout.split("\n").map(Number).filter((pid) => Number.isInteger(pid) && pid > 0);
  } catch {
    return []; // lsof exits 1 when nothing matches
  }
}

/** The process list and the listeners' folders, one PowerShell call per sweep; logs once a start if it can't read. */
const readProcesses = makeProcessReader();

/**
 * Whether a working folder is a folder or inside it, as NTFS compares names: without case, with `/` read as `\`,
 * and with Windows' trailing `\` dropped. `card-1` doesn't hold `card-10`. A folder that wasn't read is inside nothing.
 */
export function folderInside(folder: string | null, inside: string): boolean {
  const plain = (path: string) => path.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  if (!folder) return false;
  const [at, root] = [plain(folder), plain(inside)];
  if (!at || !root) return false;
  return at === root || at.startsWith(`${root}\\`);
}

/**
 * Whether a Windows listener is the card's: its working folder is inside the worktree, or else it, or a process above
 * it, names the worktree as `windowsStartedInside` reads it. Either one is enough, so whatever the command-line match
 * stopped before the folder could be read is still stopped.
 */
export function windowsListenerInside(
  pid: number, folder: string | null, inside: string, processes: Map<number, WinProcess>,
): boolean {
  return folderInside(folder, inside) || windowsStartedInside(pid, inside, processes);
}

/**
 * Whether a Windows process was started from inside a folder, as its command line and its parents tell it: the
 * fallback for a listener whose working folder couldn't be read (another user's, elevated, a PowerShell that couldn't
 * run the reader) or lies elsewhere. The process, or one of the processes above it, names the folder in its command
 * line or runs a program from inside it. A dev server started through its package's own script does. One that names
 * no path, such as `python -m http.server`, isn't recognised by this alone: the safe way to be wrong, since the other
 * way would stop the person's own copy.
 *
 * The folder is looked for as written by Windows (`C:\repo\card`), with `/` (`C:/repo/card`) and as Git Bash writes
 * it (`/c/repo/card`), and only as a whole name: `card-1` isn't found in `card-10`. A parent that started after its
 * child is no parent: Windows keeps a parent's id after it ends and gives the id to a new process.
 */
export function windowsStartedInside(pid: number, inside: string, processes: Map<number, WinProcess>): boolean {
  const lower = inside.toLowerCase().replace(/[\\/]+$/, "");
  const slashed = lower.split("\\").join("/");
  const needles = [...new Set([lower, slashed, slashed.replace(/^([a-z]):\//, "/$1/")])];
  let at = processes.get(pid);
  for (let depth = 0; at && depth < 8; depth++) {
    const text = `${at.CommandLine ?? ""}\n${at.ExecutablePath ?? ""}`.toLowerCase();
    if (needles.some((n) => namesFolder(text, n))) return true;
    if (at.ParentProcessId === at.ProcessId) break;
    const parent = processes.get(at.ParentProcessId);
    if (!parent) break;
    const [born, parentBorn] = [startedAt(at), startedAt(parent)];
    if (born !== null && parentBorn !== null && parentBorn > born) break;
    at = parent;
  }
  return false;
}

/** Whether a text names a folder as a whole path: what follows it ends the name, or goes on inside the folder. */
function namesFolder(text: string, folder: string): boolean {
  if (!folder) return false;
  for (let i = text.indexOf(folder); i >= 0; i = text.indexOf(folder, i + 1)) {
    const next = text[i + folder.length];
    if (next === undefined || /[\\/"'\s;&|)>,]/.test(next)) return true;
  }
  return false;
}

/** A process's working folder, or null if it can't be read (it ended, or belongs to another user). */
async function workingFolder(pid: number): Promise<string | null> {
  try {
    const { stdout } = await run("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"]);
    const line = stdout.split("\n").find((l) => l.startsWith("n"));
    return line ? line.slice(1) : null;
  } catch {
    return null;
  }
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The Windows sweep: netstat is read once for every port, and a sweep that finds no listener starts no PowerShell.
 * Then one PowerShell call reads the process list and the listeners' folders, and each listener that is the card's
 * (`windowsListenerInside`) has its tree ended at once by the tree ender Stop uses, which goes on until nothing of the
 * tree is alive. taskkill's `/T` missed what a listener started while it ended
 * (docs/changelog/2026-12-23-leftover-listeners-end-with-all-they-started.md).
 */
async function stopWindowsListeners(ports: number[], inside: string): Promise<StoppedListener[]> {
  let netstat: string;
  try {
    netstat = await readNetstat();
  } catch {
    return [];
  }
  const listening: StoppedListener[] = [];
  for (const port of ports) {
    for (const pid of netstatListeners(netstat, port)) {
      if (pid === process.pid || listening.some((l) => l.pid === pid)) continue;
      listening.push({ port, pid });
    }
  }
  if (listening.length === 0) return [];
  const report = await readProcesses(listening.map((l) => l.pid));
  const folders = new Map(await Promise.all(listening.map(async ({ pid }) => {
    const folder = report.folders.get(pid) ?? null;
    return [pid, folder ? await realpath(folder).catch(() => folder) : null] as const;
  })));
  const found = listening.filter(({ pid }) =>
    windowsListenerInside(pid, folders.get(pid) ?? null, inside, report.processes));
  await endTree(found.map(({ pid }) => pid));
  return found;
}

export const lsofPorts: PortService = {
  async assign(taken) {
    const used = new Set(taken);
    for (let first = PORT_RANGE.first; first + CARD_PORTS - 1 <= PORT_RANGE.last; first += CARD_PORTS) {
      if (used.has(first)) continue;
      const busy = await Promise.all(cardPorts(first).map(listeners));
      if (busy.every((pids) => pids.length === 0)) return first;
    }
    return null;
  },

  async stopListeners(ports, worktree, graceMs = 5000) {
    const inside = await realpath(worktree).catch(() => worktree);
    // No gentle stop on Windows: the tree ender ends each listener's whole tree at once.
    if (WINDOWS) return stopWindowsListeners(ports, inside);
    const found: StoppedListener[] = [];
    for (const port of ports) {
      for (const pid of await listeners(port)) {
        if (pid === process.pid || found.some((f) => f.pid === pid)) continue;
        const cwd = await workingFolder(pid);
        if (!cwd) continue;
        const real = await realpath(cwd).catch(() => cwd);
        if (real === inside || real.startsWith(inside + sep)) found.push({ port, pid });
      }
    }
    for (const { pid } of found) {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        // it ended already
      }
    }
    const deadline = Date.now() + graceMs;
    while (found.some(({ pid }) => alive(pid)) && Date.now() < deadline) await pause(100);
    for (const { pid } of found) {
      if (!alive(pid)) continue;
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // it ended between the check and the kill
      }
    }
    return found;
  },
};

/** For tests: hands out blocks without looking at the machine, and stops nothing. */
export function fakePorts(): PortService & { stopped: { ports: number[]; worktree: string }[] } {
  const stopped: { ports: number[]; worktree: string }[] = [];
  return {
    stopped,
    async assign(taken) {
      for (let first = PORT_RANGE.first; first + CARD_PORTS - 1 <= PORT_RANGE.last; first += CARD_PORTS) {
        if (!taken.includes(first)) return first;
      }
      return null;
    },
    async stopListeners(ports, worktree) {
      stopped.push({ ports, worktree });
      return [];
    },
  };
}
