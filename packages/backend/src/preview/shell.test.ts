// The scan for a command's marked processes (preview/shell.ts), run by the real shell against a folder laid out as Git
// Bash's /proc: a folder per process with its environ and its winpid. A FIFO in place of an environ makes a reader
// that waits for a writer, as a reader of a leftover program hangs
// (docs/changelog/2026-12-13-scan-ends-when-it-stops-moving.md).
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SCAN_IDLE_S, findWindowsSh, scanMarked } from "./shell";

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
    for (const fifo of fifos) execFileSync(sh!, ["-c", ': <> "$1"', "hive", fifo], { stdio: "ignore", timeout: 10_000 });
    rmSync(root, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
  });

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
