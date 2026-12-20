// The scan for a command's marked processes (preview/shell.ts), run by the real shell against a folder laid out as Git
// Bash's /proc: a folder per process with its environ and its winpid. A FIFO in place of an environ makes a reader
// that waits for a writer, as a reader of a leftover program hangs
// (docs/changelog/2026-12-13-scan-ends-when-it-stops-moving.md).
import { execFile, execFileSync, spawn, type ChildProcess, type ExecFileOptions } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  SCAN_IDLE_S, findWindowsSh, killTree, makeTreeEnder, scanMarked, spawnShell, treeEnderScript,
} from "./shell";
import { encodeCommand, PLAIN_SCRIPT, startedAt, type Exec, type WinProcess } from "./windowsProcesses";
import { acceptsConnections, freePorts, removeTemp, waitForAsync } from "../testing";

const sh = process.platform === "win32" ? findWindowsSh() : "bash";
const MARK = "HIVE_TREE=a";
/** Windows' shell takes seconds to start on a busy machine. */
const limit = (ms: number) => (process.platform === "win32" ? ms * 2 : ms);

describe.runIf(sh)("the scan for marked processes", () => {
  let root: string;
  let fifos: string[];
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "hive-proc-")).replace(/\\/g, "/");
    fifos = [];
  });
  afterEach(() => {
    // A reader still waiting on a FIFO gets its end of file, so no job is left behind. Opened for reading and writing,
    // the FIFO doesn't wait for a reader that has gone.
    for (const fifo of fifos) release(fifo);
    rmSync(root, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
  });

  /**
   * Opens a FIFO for reading and writing, which gives a reader still waiting on it its end of file. Under load Git
   * Bash's open of the FIFO can fail (sh exits 1) while it hands the FIFO over from that reader, so it tries again, up
   * to five times (docs/changelog/2026-12-16-tests-pass-under-load-on-windows.md).
   */
  const release = (fifo: string) => {
    for (let attempt = 1; ; attempt++) {
      try {
        execFileSync(sh!, ["-c", ': <> "$1"', "hive", fifo], { stdio: "ignore", timeout: 10_000 });
        return;
      } catch (error) {
        if (attempt === 5) throw error;
      }
    }
  };

  /** A process folder: its environ holds `env`, or is a FIFO with `env` null; its Windows id is the pid plus 1000. */
  const proc = (pid: number, env: string[] | null) => {
    const dir = `${root}/${pid}`;
    mkdirSync(dir);
    writeFileSync(`${dir}/winpid`, `${pid + 1000}\n`);
    if (env) {
      writeFileSync(`${dir}/environ`, env.map((v) => `${v}\0`).join(""));
      return;
    }
    execFileSync(sh!, ["-c", 'mkfifo "$1"', "hive", `${dir}/environ`], { stdio: "ignore" });
    fifos.push(`${dir}/environ`);
  };
  const ids = (out: string) => out.split(/\s+/).filter(Boolean).sort();

  it("prints the Windows id of each process whose environment holds the mark, and no other", async () => {
    proc(101, ["PATH=/usr/bin", MARK, "X=1"]);
    proc(102, ["HIVE_TREE=b"]);
    proc(103, [MARK]);
    proc(104, ["HIVE_TREE=a2", `X${MARK}`, `${MARK} `]);
    mkdirSync(`${root}/105`); // a process that ended while the scan ran: no environ and no winpid
    expect(ids(await scanMarked(sh!, [MARK], { root }))).toEqual(["1101", "1103"]);
  }, limit(15_000));

  it("finds the processes of several marks in one scan, as the hive's exit asks", async () => {
    proc(101, ["HIVE_TREE=b"]);
    proc(102, [MARK]);
    proc(103, ["HIVE_TREE=c"]);
    proc(104, ["X=1", "HIVE_TREE=b"]);
    expect(ids(await scanMarked(sh!, [MARK, "HIVE_TREE=b"], { root }))).toEqual(["1101", "1102", "1104"]);
  }, limit(15_000));

  it("ends after its idle time once only a hung reader is left, with what it found", async () => {
    proc(101, [MARK]);
    proc(102, null);
    const began = Date.now();
    expect(ids(await scanMarked(sh!, [MARK], { root }))).toEqual(["1101"]);
    expect(Date.now() - began).toBeGreaterThanOrEqual(SCAN_IDLE_S * 1000 - 500);
  }, limit(20_000));

  it("keeps going while its readers still end, longer than its idle time", async () => {
    const pids = Array.from({ length: 12 }, (_, i) => 101 + i);
    for (const pid of pids) proc(pid, null);
    // Each reader gets its environment half a second after the one before: the scan runs 6 s or more, past its idle
    // time of 4 s, and never goes quiet for that long.
    const writer = spawn(sh!, ["-c", 'for p in $3; do sleep 0.5; printf "$2\\0" > "$1/$p/environ"; done',
      "hive", root, MARK, pids.join(" ")], { stdio: "ignore", windowsHide: true });
    const written = new Promise((resolve) => writer.once("exit", resolve));
    const began = Date.now();
    expect(ids(await scanMarked(sh!, [MARK], { root, idleS: 4 }))).toEqual(pids.map((pid) => String(pid + 1000)).sort());
    expect(Date.now() - began).toBeGreaterThan(4000);
    await written;
    fifos = [];
  }, limit(30_000));
});

describe("the tree ender's script", () => {
  it("starts with the roots: positive whole numbers once each, never the hive's own id", () => {
    const script = treeEnderScript([12, 34, 12, -1, 0, 1.5, Number.NaN, process.pid, 56]);
    expect(script.split("\n")[0]).toBe("$roots = @(12,34,56)");
    expect(script).toContain("taskkill.exe");
    expect(script).not.toMatch(/Add-Type|pscustomobject|\[Console\]|Stop-Process/i);
  });
});

describe("the tree ender's call", () => {
  /** An exec that answers the PowerShell call with `ender` and every other call with nothing. */
  const fake = (ender: () => Promise<{ stdout: string }>) => {
    const calls: { file: string; args: string[]; options: ExecFileOptions }[] = [];
    const exec: Exec = async (file, args, options) => {
      calls.push({ file, args, options });
      return file === "powershell" ? ender() : { stdout: "" };
    };
    const logged: string[] = [];
    return { calls, logged, endTree: makeTreeEnder({ exec, log: (line) => logged.push(line) }) };
  };
  /** A failed call as `execFile` rejects it, with what the script printed before it ended. */
  const failed = (stdout: string, props: Record<string, unknown>) => () =>
    Promise.reject(Object.assign(new Error("Command failed: powershell"), { stdout, stderr: "" }, props));
  const files = (calls: { file: string }[]) => calls.map((call) => call.file);

  it("runs the script once on the roots, and nothing more when it ends with done", async () => {
    const { calls, logged, endTree } = fake(async () => ({ stdout: "ending\r\ndone\r\n" }));
    await endTree([12, 34]);
    expect(files(calls)).toEqual(["powershell"]);
    const args = calls[0]!.args;
    expect(args.slice(0, 3)).toEqual(["-NoProfile", "-NonInteractive", "-EncodedCommand"]);
    expect(args[3]).toBe(encodeCommand(treeEnderScript([12, 34])));
    expect(calls[0]!.options.timeout).toBe(20_000);
    expect(logged).toEqual([]);
  });

  it("runs nothing more when the script found nothing to end, or left some alive", async () => {
    for (const stdout of ["done\r\n", "ending\r\nleft 56 78\r\n"]) {
      const { calls, logged, endTree } = fake(async () => ({ stdout }));
      await endTree([12]);
      expect(files(calls)).toEqual(["powershell"]);
      expect(logged).toEqual([]);
    }
  });

  it("falls back on taskkill for the roots when the call fails before ending, and says why once", async () => {
    const { calls, logged, endTree } = fake(failed("", { code: 1 }));
    await endTree([12, 34]);
    expect(files(calls)).toEqual(["powershell", "taskkill"]);
    expect(calls[1]!.args).toEqual(["/PID", "12", "/PID", "34", "/T", "/F"]);
    expect(calls[1]!.options.timeout).toBe(10_000);
    expect(logged).toEqual([
      "The Windows tree ender didn't run: PowerShell exited with code 1. Stop ended the tree with taskkill only.",
    ]);

    await endTree([56]);
    expect(files(calls)).toEqual(["powershell", "taskkill", "powershell", "taskkill"]);
    expect(calls[3]!.args).toEqual(["/PID", "56", "/T", "/F"]);
    expect(logged).toHaveLength(1);
  });

  it("falls back when the call exits 0 without done or left", async () => {
    const { calls, logged, endTree } = fake(async () => ({ stdout: "" }));
    await endTree([12]);
    expect(files(calls)).toEqual(["powershell", "taskkill"]);
    expect(logged).toEqual([
      "The Windows tree ender didn't run: PowerShell's output didn't end with done or left. Stop ended the tree with taskkill only.",
    ]);
  });

  it("runs nothing more once the script said ending, also when the call then failed or ran out of time", async () => {
    for (const ender of [failed("ending\r\n", { code: 1 }), failed("ending\r\n", { killed: true, signal: "SIGTERM" })]) {
      const { calls, logged, endTree } = fake(ender);
      await endTree([12]);
      expect(files(calls)).toEqual(["powershell"]);
      expect(logged).toEqual([]);
    }
  });

  it("never rejects, also when the fallback's taskkill fails", async () => {
    const logged: string[] = [];
    const exec: Exec = () => Promise.reject(Object.assign(new Error("spawn powershell ENOENT"), { code: "ENOENT" }));
    const endTree = makeTreeEnder({ exec, log: (line) => logged.push(line) });
    await expect(endTree([12])).resolves.toBeUndefined();
    expect(logged).toEqual([
      "The Windows tree ender didn't run: the PowerShell call failed: spawn powershell ENOENT. Stop ended the tree with taskkill only.",
    ]);
  });

  it("calls nothing for no roots", async () => {
    const { calls, endTree } = fake(async () => ({ stdout: "done" }));
    await endTree([process.pid, 0]);
    expect(calls).toEqual([]);
  });
});

const NOT_WINDOWS = process.platform !== "win32";
const WINDOWS_ONLY = "ends real Windows processes";
const run = promisify(execFile);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Whether the process exits within `ms`. */
const exited = (child: ChildProcess, ms: number) => new Promise<boolean>((resolve) => {
  if (child.exitCode !== null || child.signalCode !== null) return resolve(true);
  const timer = setTimeout(() => resolve(false), ms);
  child.once("exit", () => {
    clearTimeout(timer);
    resolve(true);
  });
});

// The tree ender's rounds on a process list a fake Get-CimInstance gives, one list per round
// (docs/changelog/2026-12-20-restart-helper-ends-what-npm-starts.md). The fake taskkill.exe writes what it was told.
describe("the tree ender's rounds", () => {
  /** The real script for `roots`, with Get-CimInstance, taskkill.exe and Wait-Process faked, and these lists. */
  const withLists = (roots: number[], lists: string[]) => treeEnderScript(roots).replace("\n", `
function P($id, $parent, $s) {
  [pscustomobject]@{ ProcessId = $id; ParentProcessId = $parent; CreationDate = ([datetime]'2026-12-20T12:00:00').AddSeconds($s) }
}
$fakeLists = @(${lists.map((list) => `@(${list})`).join(", ")})
$fakeList = 0
function Get-CimInstance { $l = $fakeLists[[Math]::Min($script:fakeList, $fakeLists.Count - 1)]; $script:fakeList++; $l }
function taskkill.exe { Write-Host "taskkill $(@($args | ForEach-Object { $_ }) -join ' ')" }
function Wait-Process { }
`);

  it("ends a new process that has an ended member's id, and its child, but not a stranger's child", async ({ skip }) => {
    skip(NOT_WINDOWS, "runs PowerShell");
    const script = withLists([100], [
      // the root 100, its server 200 and a member 300
      "(P 100 1 1), (P 200 100 2), (P 300 200 3)",
      // the server started 400 before it ended; 400 started a bash that got 300's id; a stranger got 200's id, and
      // started 700
      "(P 400 200 4), (P 300 400 5), (P 200 1 6), (P 700 200 7)",
      // the bash forked 500 before it ended
      "(P 500 300 8), (P 200 1 6), (P 700 200 7)",
      "(P 200 1 6), (P 700 200 7)",
    ]);
    const { stdout } = await run("powershell", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodeCommand(script)], {
      windowsHide: true, encoding: "utf8",
    });
    expect(stdout.split(/\r?\n/).filter(Boolean)).toEqual([
      "ending",
      "taskkill /F /PID 100 /PID 200 /PID 300",
      "taskkill /F /PID 400 /PID 300",
      "taskkill /F /PID 500",
      "done",
    ]);
  }, limit(30_000));
});

// killTree on real Windows process trees (docs/specs/2026-12-16-stop-ends-a-windows-app-that-s-still-sta.md). Every
// node a test starts carries this run's mark in its command line, so the teardown finds each one left over.
describe("killTree on Windows", () => {
  const mark = `hive-tree-test-${randomUUID()}`;
  const NODE = basename(process.execPath).toLowerCase();
  const node = process.execPath.replace(/\\/g, "/");
  const folders: string[] = [];
  const folder = () => {
    const f = mkdtempSync(join(tmpdir(), "hive-tree-"));
    folders.push(f);
    return f;
  };

  /** Windows' whole process list. */
  const processes = async (): Promise<WinProcess[]> => {
    const { stdout } = await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", PLAIN_SCRIPT], {
      windowsHide: true, maxBuffer: 64 * 1024 * 1024, encoding: "utf8",
    });
    return JSON.parse(stdout) as WinProcess[];
  };
  /**
   * The node processes whose command line holds `tag`. They are picked by name here, not in PowerShell: the shells'
   * own command lines hold the tag too, and so would a listing PowerShell's that matched on it.
   */
  const markedNodes = (rows: WinProcess[], tag = mark) => rows.filter((row) =>
    basename(row.ExecutablePath ?? "").toLowerCase() === NODE && (row.CommandLine ?? "").includes(tag));
  const end = (pids: number[]) => {
    for (const pid of pids) {
      try {
        process.kill(pid);
      } catch {
        // gone already
      }
    }
  };

  afterEach(async () => {
    if (NOT_WINDOWS) return;
    end(markedNodes(await processes()).map((row) => row.ProcessId));
    for (const f of folders.splice(0)) removeTemp(f);
  });

  it("ends what a command starts while the tree ends, five Stops out of five", async ({ skip }) => {
    skip(NOT_WINDOWS, WINDOWS_ONLY);
    // A node every 50 ms: each Stop meets the loop's bash in the middle of starting one.
    const left: { pid: number; parent: number; parentRuns: string | null }[][] = [];
    for (let i = 0; i < 5; i++) {
      const tag = `${mark}-loop${i}`;
      const child = spawnShell(`while :; do "${node}" -e 'setTimeout(()=>{},60000)' ${tag} & sleep 0.05; done`, folder());
      await pause(1500);
      await killTree(child, "SIGKILL");
      expect(await exited(child, 15_000)).toBe(true);
      const rows = await processes();
      const nodes = markedNodes(rows, tag);
      left.push(nodes.map((row) => {
        // the parent's id belongs to the parent only when that process started no later than its child
        const parent = rows.find((p) => p.ProcessId === row.ParentProcessId
          && (startedAt(p) ?? 0) <= (startedAt(row) ?? Number.POSITIVE_INFINITY));
        return {
          pid: row.ProcessId,
          parent: row.ParentProcessId,
          parentRuns: parent ? basename(parent.ExecutablePath ?? "?") : null,
        };
      }));
      end(nodes.map((row) => row.ProcessId));
    }
    expect(left).toEqual([[], [], [], [], []]);
    // about 50 s on a quiet machine, 120 s while other worktrees ran their suites
  }, 240_000);

  it("stops a server inside its first second: nothing listens, its folder deletes, and a node outside it runs on", async ({ skip }) => {
    skip(NOT_WINDOWS, WINDOWS_ONLY);
    const outside = spawn(process.execPath, ["-e", "setInterval(()=>{},1e6)", `${mark}-outside`], {
      cwd: folder(), stdio: "ignore", windowsHide: true,
    });
    await new Promise((resolve, reject) => {
      outside.once("spawn", resolve);
      outside.once("error", reject);
    });
    for (const delay of [0, 250, 500, 750, 1000]) {
      const tag = `${mark}-server${delay}`;
      const [port] = await freePorts(1);
      const dir = folder();
      const child = spawnShell(
        `sleep 1; exec "${node}" -e 'require("net").createServer().listen(${port}, "127.0.0.1")' ${tag}`, dir,
      );
      await pause(delay);
      await killTree(child, "SIGKILL");
      expect(await exited(child, 15_000)).toBe(true);
      expect(markedNodes(await processes(), tag).map((row) => row.ProcessId)).toEqual([]);
      expect(await acceptsConnections(port)).toBe(false);
      expect(() => removeTemp(dir)).not.toThrow();
      expect(outside.exitCode).toBeNull();
      expect(() => process.kill(outside.pid!, 0)).not.toThrow();
    }
  }, 300_000);

  it("ends a node and its child in Constrained Language Mode: ending, then done", async ({ skip }) => {
    skip(NOT_WINDOWS, WINDOWS_ONLY);
    const tag = `${mark}-constrained`;
    const parent = spawn(process.execPath, ["-e", [
      "require('child_process').spawn(process.execPath, ['-e', 'setInterval(()=>{},1e6)', process.argv[1]], { stdio: 'ignore' });",
      "setInterval(()=>{},1e6);",
    ].join(" "), tag], { cwd: folder(), stdio: "ignore", windowsHide: true });
    let nodes: WinProcess[] = [];
    await waitForAsync(async () => (nodes = markedNodes(await processes(), tag)).length === 2, 30_000);
    expect(nodes.map((row) => row.ParentProcessId)).toContain(parent.pid);

    const constrained = "$ExecutionContext.SessionState.LanguageMode = 'ConstrainedLanguage'";
    const { stdout } = await run("powershell", ["-NoProfile", "-NonInteractive", "-EncodedCommand",
      encodeCommand(`${constrained}\n${treeEnderScript([parent.pid!])}`)], { windowsHide: true, encoding: "utf8" });
    expect(stdout.split(/\r?\n/).filter(Boolean)).toEqual(["ending", "done"]);
    expect(markedNodes(await processes(), tag)).toEqual([]);
  }, 120_000);
});
