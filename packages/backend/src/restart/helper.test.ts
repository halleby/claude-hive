// The restart helper, scripts/restart-hive.mjs (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md,
// The restart helper). It's plain JavaScript that runs from a copy beside hive.db, so it's imported here by path and
// typed by the interfaces below. Everything runs in temp folders: a throwaway checkout from makeRepo, and a throwaway
// folder standing in for the hive's data folder. The flow tests fake npm, the processes and the port; git, the files
// and, in the last tests, the start of a tiny server through npm are real.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { HELPER_LIMITS, type HelperStep, type RestartRecord } from "@hive/shared";
import { folderInside } from "../preview/ports";
import { findWindowsSh, treeEnderScript } from "../preview/shell";
import { makeProcessReader, startedAt } from "../preview/windowsProcesses";
import { acceptsConnections, makeRepo, removeTemp, waitForAsync, type TempRepo } from "../testing";

// ---------- The helper's shape, as these tests use it ----------

type Limits = { -readonly [K in keyof typeof HELPER_LIMITS]: number };

interface Command {
  name: string;
  display: string;
  file: string;
  args: string[];
  verbatim?: boolean;
}

interface RunOptions {
  cwd: string;
  timeoutMs: number;
  onOutput: (text: string) => void;
  env: NodeJS.ProcessEnv;
  log?: (line: string) => void;
}

interface RunResult {
  code: number | null;
  timedOut: boolean;
  error?: string;
}

interface StartOptions {
  checkout: string;
  outFile: string;
  errFile: string;
  env: NodeJS.ProcessEnv;
}

interface Started {
  pid: number;
  exited(): { code: number | null } | null;
}

interface Deps {
  platform: NodeJS.Platform;
  limits: Limits;
  env: NodeJS.ProcessEnv;
  sleep(ms: number): Promise<void>;
  alive(pid: number): boolean;
  killPid(pid: number): Promise<string>;
  killTree(pid: number, ended?: boolean): Promise<string>;
  portFree(port: number): Promise<boolean>;
  health(port: number): Promise<boolean>;
  run(command: Command, options: RunOptions): Promise<RunResult>;
  start(options: StartOptions): Promise<Started>;
  rename(from: string, to: string): void;
  endLanguageServers(): Promise<string[]>;
  findHolders(folders: string[]): Promise<string[]>;
}

interface Context {
  record: RestartRecord;
  deps: Deps;
  logPath: string;
  state: { started: Started | null };
}

/** The tree ender's `exec`: `execFile` as a promise of its text. */
type Exec = (
  file: string, args: string[], options: { windowsHide?: boolean; timeout?: number },
) => Promise<{ stdout: string; stderr?: string }>;

type EndTree = (roots: number[]) => Promise<string>;

interface Helper {
  LIMITS: Limits;
  OUTPUT_LINES: number;
  EXIT: { started: number; rolledBack: number; down: number };
  treeEnderScript(roots: number[]): string;
  makeTreeEnder(options?: { exec?: Exec }): EndTree;
  LANGUAGE_SERVERS: string[];
  languageServerScript(patterns: string[], self?: number): string;
  holderScript(folders: string[], patterns: string[], self?: number): string;
  makeLanguageServerEnder(options?: { exec?: Exec; patterns?: string[] }): () => Promise<string[]>;
  makeHolderFinder(options?: { exec?: Exec; patterns?: string[] }): (folders: string[]) => Promise<string[]>;
  runCommand(command: Command, options: RunOptions, windows: boolean, endTree: EndTree): Promise<RunResult>;
  defaultDeps(platform?: NodeJS.Platform): Deps;
  createContext(recordPath: string, deps?: Deps): Context;
  stopOld(ctx: Context): Promise<void>;
  startAndWait(ctx: Context, which: string): Promise<void>;
  endStarted(ctx: Context): Promise<void>;
  runHelper(recordPath: string, deps?: Deps): Promise<number>;
  launcherStamp(date: Date): string;
}

const HELPER = fileURLToPath(new URL("../../../../scripts/restart-hive.mjs", import.meta.url));
let helper: Helper;

beforeAll(async () => {
  const url = pathToFileURL(HELPER).href;
  helper = (await import(/* @vite-ignore */ url)) as Helper;
});

// ---------- Throwaway folders ----------

const temps: string[] = [];
const repos: TempRepo[] = [];

afterEach(() => {
  for (const repo of repos.splice(0)) repo.cleanup();
  for (const dir of temps.splice(0)) removeTemp(dir);
});

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

function put(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

const read = (path: string): string | null => (existsSync(path) ? readFileSync(path, "utf8") : null);

const readRecord = (path: string): RestartRecord => JSON.parse(readFileSync(path, "utf8")) as RestartRecord;

/** restart.json in `data`, as the hive writes it; the fields a test doesn't give are a plain restart's. */
function writeRecord(data: string, fields: Partial<RestartRecord> & Pick<RestartRecord, "checkout">) {
  const record: RestartRecord = {
    v: 1, oldCommit: "a".repeat(40), newCommit: "a".repeat(40), oldVersion: "v0.1.0-1-gaaaaaaa",
    db: join(data, "hive.db"), port: 1, pid: 1, lockChanged: false, oldLockHash: null, newCommits: [], count: 0,
    cutOff: 0, resumes: 0, held: 0, log: join(data, "logs", "restart-20261202-120000.log"), at: new Date().toISOString(),
    ...fields,
  };
  const recordPath = join(data, "restart.json");
  writeFileSync(recordPath, JSON.stringify(record, null, 2));
  return { recordPath, record };
}

interface World {
  repo: TempRepo;
  checkout: string;
  frontend: string;
  data: string;
  db: string;
  stamp: string;
  recordPath: string;
  record: RestartRecord;
  oldCommit: string;
  newCommit: string;
}

/**
 * A hive just before its helper runs: a checkout on its new commit (or on the old one for a plain restart), with
 * node_modules in the root and in packages/x, the old page in dist and, unless the lock changed, the new page the hive
 * built in dist-next; and a data folder with hive.db, its -wal, the launcher's stamp and restart.json.
 */
function makeWorld(options: { lockChanged: boolean; update?: boolean; oldLockHash?: string | null }): World {
  const repo = makeRepo();
  repos.push(repo);
  const checkout = repo.root;
  const frontend = join(checkout, "packages", "frontend");
  writeFileSync(join(checkout, ".gitignore"), "node_modules/\nnode_modules-prev/\ndist/\ndist-prev/\ndist-next/\n");
  writeFileSync(join(checkout, "package-lock.json"), '{ "lock": "old" }\n');
  repo.git("add", "-A");
  repo.git("commit", "-q", "-m", "old");
  const oldCommit = repo.git("rev-parse", "HEAD");
  let newCommit = oldCommit;
  if (options.update) {
    writeFileSync(join(checkout, "package-lock.json"), '{ "lock": "new" }\n');
    writeFileSync(join(checkout, "app.txt"), "new\n");
    repo.git("commit", "-q", "-am", "new");
    newCommit = repo.git("rev-parse", "HEAD");
  }
  put(join(checkout, "node_modules", "marker.txt"), "old root");
  put(join(checkout, "packages", "x", "node_modules", "marker.txt"), "old x");
  put(join(frontend, "dist", "index.html"), "old page");
  if (!options.lockChanged) put(join(frontend, "dist-next", "index.html"), "new page");

  const data = tempDir("hive-restart-data-");
  const db = join(data, "hive.db");
  writeFileSync(db, "old db");
  writeFileSync(`${db}-wal`, "old wal");
  const stamp = join(data, "installed-package-lock.sha256");
  writeFileSync(stamp, "PREVIOUS");
  const { recordPath, record } = writeRecord(data, {
    checkout, oldCommit, newCommit, lockChanged: options.lockChanged, oldLockHash: options.oldLockHash ?? null,
    count: options.update ? 1 : 0,
  });
  return { repo, checkout, frontend, data, db, stamp, recordPath, record, oldCommit, newCommit };
}

type StartBehaviour = "answers" | "ends" | "silent";

/**
 * The helper's dependencies with npm, the processes, the port and the health check faked: the old hive has ended, the
 * port is free, every command but git succeeds unless `run` says otherwise, and each start behaves as `starts` says
 * (by default it answers). `calls` lists the commands (by name, git left out), starts and kills, in order.
 */
function fakeDeps(options: {
  run?: (command: Command, run: RunOptions) => RunResult | undefined;
  starts?: Array<(start: StartOptions) => StartBehaviour>;
  overrides?: Partial<Deps>;
} = {}) {
  const real = helper.defaultDeps();
  const calls: string[] = [];
  let answering = false;
  let count = 0;
  const deps: Deps = {
    ...real,
    limits: { ...helper.LIMITS, pidWaitMs: 50, portWaitMs: 50, healthMs: 300 },
    sleep: (ms) => new Promise((done) => setTimeout(done, Math.min(ms, 5))),
    alive: () => false,
    killPid: async (pid) => {
      calls.push(`killPid ${pid}`);
      return "";
    },
    killTree: async (pid) => {
      calls.push(`killTree ${pid}`);
      answering = false;
      return "";
    },
    portFree: async () => true,
    health: async () => answering,
    run: async (command, run) => {
      if (command.name === "git") return real.run(command, run);
      calls.push(command.name);
      return options.run?.(command, run) ?? { code: 0, timedOut: false };
    },
    start: async (start) => {
      const behaviour = options.starts?.[count]?.(start) ?? "answers";
      count += 1;
      const pid = 1000 + count;
      calls.push(`start ${pid}`);
      answering = behaviour === "answers";
      return { pid, exited: () => (behaviour === "ends" ? { code: 1 } : null) };
    },
    // the real ones end every TypeScript language server on this computer, and list its processes
    endLanguageServers: async () => [],
    findHolders: async () => [],
    ...options.overrides,
  };
  return { deps, calls };
}

const installNames = () => (process.platform === "win32" ? ["npm ci", "esbuild"] : ["npm ci"]);

// ---------- The contract ----------

describe("the restart helper's contract", () => {
  it("copies HELPER_LIMITS literally", () => {
    expect(helper.LIMITS).toEqual(HELPER_LIMITS);
  });

  it("names its logs as the hive launcher does", () => {
    expect(helper.launcherStamp(new Date(2026, 11, 2, 9, 5, 7))).toBe("20261202-090507");
  });

  it("copies the tree ender literally", () => {
    // the script, ENDER_ROUNDS in it, and the root filter: once each, no negative id, never the process's own
    const roots = [12, 34, 12, -1, process.pid, 56];
    expect(helper.treeEnderScript(roots)).toBe(treeEnderScript(roots));
    expect(helper.treeEnderScript(roots).split("\n")[0]).toBe("$roots = @(12,34,56)");
  });
});

// ---------- Ending a tree on Windows, with the calls faked ----------

describe("the helper's tree ender", () => {
  /** An ender whose PowerShell call answers as `powershell` does, and whose taskkill says which root it ended. */
  const fake = (powershell: () => Promise<{ stdout: string }>) => {
    const calls: { file: string; args: string[]; options: { timeout?: number } }[] = [];
    const exec: Exec = async (file, args, options) => {
      calls.push({ file, args, options });
      return file === "powershell" ? powershell() : { stdout: `SUCCESS: ${args.at(-1)}\r\n`, stderr: "" };
    };
    return { calls, endTree: helper.makeTreeEnder({ exec }) };
  };
  /** A failed call as `execFile` rejects it, with what the script printed before it ended. */
  const failed = (stdout: string, props: Record<string, unknown>) => () =>
    Promise.reject(Object.assign(new Error("Command failed: powershell"), { stdout, stderr: "" }, props));

  it("runs the script once on the roots, within 20 s", async () => {
    const { calls, endTree } = fake(async () => ({ stdout: "ending\r\ndone\r\n" }));
    await endTree([12, 34]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.file).toBe("powershell");
    expect(calls[0]!.args).toEqual([
      "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(treeEnderScript([12, 34]), "utf16le").toString("base64"),
    ]);
    expect(calls[0]!.options.timeout).toBe(20_000);
  });

  it("says nothing of it still ran when the script ends with done and no ending", async () => {
    const { calls, endTree } = fake(async () => ({ stdout: "done\r\n" }));
    expect(await endTree([12])).toBe("Nothing of it still ran.");
    expect(calls.map((call) => call.file)).toEqual(["powershell"]);
  });

  it("says it ended the tree in rounds when the script ends with ending, then done", async () => {
    const { calls, endTree } = fake(async () => ({ stdout: "ending\r\ndone\r\n" }));
    expect(await endTree([12])).toBe("Ended it and everything under it, in rounds.");
    expect(calls.map((call) => call.file)).toEqual(["powershell"]);
  });

  it("names the ids still alive when the script ends with left, and runs nothing more", async () => {
    const { calls, endTree } = fake(async () => ({ stdout: "ending\r\nleft 56 78\r\n" }));
    expect(await endTree([12])).toBe("Processes 56 78 still run after 5 rounds.");
    expect(calls.map((call) => call.file)).toEqual(["powershell"]);
  });

  it("runs nothing more when the call fails after ending, or ends without done or left", async () => {
    const cases: [() => Promise<{ stdout: string }>, string][] = [
      [
        failed("ending\r\n", { killed: true, signal: "SIGTERM" }),
        "The tree ender stopped after it began: PowerShell was ended by SIGTERM.",
      ],
      [
        async () => ({ stdout: "ending\r\n" }),
        "The tree ender stopped after it began: PowerShell's output didn't end with done or left.",
      ],
    ];
    for (const [powershell, said] of cases) {
      const { calls, endTree } = fake(powershell);
      expect(await endTree([12])).toBe(said);
      expect(calls.map((call) => call.file)).toEqual(["powershell"]);
    }
  });

  it("falls back on taskkill /F /T within 10 s when the call fails before ending, and says why", async () => {
    const cases: [() => Promise<{ stdout: string }>, string][] = [
      [failed("", { code: 1 }), "PowerShell exited with code 1"],
      [async () => ({ stdout: "" }), "PowerShell's output didn't end with done or left"],
    ];
    for (const [powershell, reason] of cases) {
      const { calls, endTree } = fake(powershell);
      expect(await endTree([12])).toBe(`The Windows tree ender didn't run: ${reason}. taskkill said: SUCCESS: 12`);
      expect(calls.slice(1).map((call) => [call.file, ...call.args])).toEqual([["taskkill", "/F", "/T", "/PID", "12"]]);
      expect(calls[1]!.options.timeout).toBe(10_000);
    }
  });
});

// ---------- TypeScript language servers and what holds node_modules (docs/changelog/2027-01-01-restart-ends-typescript-language-servers.md) ----------

/** A call as `execFile` makes it, answered as `powershell` says; `calls` lists each one. */
function fakePowerShell(powershell: () => Promise<{ stdout: string }>) {
  const calls: { file: string; args: string[]; options: { timeout?: number } }[] = [];
  const exec: Exec = async (file, args, options) => {
    calls.push({ file, args, options });
    return powershell();
  };
  return { calls, exec };
}

/** A PowerShell call that failed as `execFile` rejects it, with what the script printed before it ended. */
const failedCall = (stdout: string, props: Record<string, unknown>) => () =>
  Promise.reject(Object.assign(new Error("Command failed: powershell"), { stdout, stderr: "" }, props));

/** The script a PowerShell call ran, from its -EncodedCommand. */
const scriptOf = (args: string[]) => Buffer.from(args.at(-1)!, "base64").toString("utf16le");

/** Starts a node that prints ready once `code` has run, with `words` at the end of its command line. */
async function startNode(code: string, words: string[]) {
  const child = spawn(process.execPath, ["-e", `${code}; console.log("ready"); setInterval(() => {}, 1000)`, ...words], {
    stdio: ["ignore", "pipe", "ignore"], windowsHide: true,
  });
  await new Promise<void>((ready, fail) => {
    child.stdout!.on("data", (data: Buffer) => {
      if (String(data).includes("ready")) ready();
    });
    child.on("exit", () => fail(new Error("the node ended before it was ready")));
  });
  return child;
}

describe("the helper's TypeScript language server ender", () => {
  it("runs one PowerShell call with the patterns and its own id, within 20 s", async () => {
    const { calls, exec } = fakePowerShell(async () => ({ stdout: "done\r\n" }));
    await helper.makeLanguageServerEnder({ exec, patterns: ["a'b", "c"] })();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.file).toBe("powershell");
    expect(calls[0]!.args.slice(0, 3)).toEqual(["-NoProfile", "-NonInteractive", "-EncodedCommand"]);
    expect(scriptOf(calls[0]!.args)).toBe(helper.languageServerScript(["a'b", "c"]));
    expect(scriptOf(calls[0]!.args).split("\n").slice(0, 2)).toEqual(["$patterns = @('a''b','c')", `$self = ${process.pid}`]);
    expect(calls[0]!.options.timeout).toBe(20_000);
  });

  it("names each server it ends and what started it, then says they have ended", async () => {
    const stdout = "found 2320 18836 node.exe|cmd.exe\r\nfound 29188 27552 node.exe|\r\ndone\r\n";
    const { exec } = fakePowerShell(async () => ({ stdout }));
    expect(await helper.makeLanguageServerEnder({ exec })()).toEqual([
      "Ending node.exe, process 2320, a TypeScript language server started by cmd.exe, process 18836.",
      "Ending node.exe, process 29188, a TypeScript language server started by process 27552, which has ended.",
      "All 2 have ended.",
    ]);
  });

  it("says so when no server runs, and says it has ended when it ends one", async () => {
    const none = fakePowerShell(async () => ({ stdout: "done\r\n" }));
    expect(await helper.makeLanguageServerEnder({ exec: none.exec })()).toEqual(["No TypeScript language server runs."]);
    const one = fakePowerShell(async () => ({ stdout: "found 5 6 node.exe|code.exe\r\ndone\r\n" }));
    expect((await helper.makeLanguageServerEnder({ exec: one.exec })()).at(-1)).toBe("It has ended.");
  });

  it("names the ids still alive", async () => {
    const { exec } = fakePowerShell(async () => ({ stdout: "found 5 6 node.exe|code.exe\r\nleft 5\r\ndone\r\n" }));
    expect((await helper.makeLanguageServerEnder({ exec })()).at(-1)).toBe("Processes 5 still run.");
  });

  it("never rejects: a call that fails says why, after what it found", async () => {
    const failed = fakePowerShell(failedCall("found 5 6 node.exe|code.exe\r\n", { code: 1 }));
    expect(await helper.makeLanguageServerEnder({ exec: failed.exec })()).toEqual([
      "Ending node.exe, process 5, a TypeScript language server started by code.exe, process 6.",
      "Couldn't end the TypeScript language servers: PowerShell exited with code 1.",
    ]);
    const cut = fakePowerShell(async () => ({ stdout: "" }));
    expect(await helper.makeLanguageServerEnder({ exec: cut.exec })()).toEqual([
      "Couldn't end the TypeScript language servers: PowerShell's output didn't end with done.",
    ]);
  });

  it("matches the TypeScript servers' command lines, and not the hive's own processes", () => {
    const matches = (line: string) => helper.LANGUAGE_SERVERS.some((pattern) => new RegExp(pattern, "i").test(line));
    const servers = [
      String.raw`"node" "C:\Users\me\AppData\Roaming\npm\\node_modules\typescript-language-server\lib\cli.mjs" "--stdio"`,
      String.raw`C:\WINDOWS\system32\cmd.exe /q /d /s /c "C:\Users\me\AppData\Roaming\npm\typescript-language-server.cmd ^"--stdio^""`,
      String.raw`"C:\Program Files\nodejs\node.exe" C:\Users\me\AppData\Roaming\npm\node_modules\typescript\lib\tsserver.js --serverMode partialSemantic`,
      String.raw`"C:\Program Files\nodejs\node.exe" C:/Users/me/AppData/Roaming/npm/node_modules/typescript/lib/typingsInstaller.js --globalTypingsCacheLocation x`,
      String.raw`node C:\Users\me\AppData\Local\Zed\languages\vtsls\node_modules\@vtsls\language-server\bin\vtsls.js --stdio`,
      String.raw`C:\repo\node_modules\@typescript\native-preview-win32-x64\lib\tsgo.exe --lsp --stdio`,
      String.raw`"C:\repo\node_modules\@typescript\typescript-win32-x64\lib\tsc.exe" --lsp --stdio`,
    ];
    const others = [
      String.raw`"node" "C:\repo\node_modules\.bin\\..\tsx\dist\cli.mjs" src/server.ts`,
      String.raw`C:\repo\node_modules\@anthropic-ai\claude-agent-sdk-win32-x64\claude.exe --output-format stream-json`,
      String.raw`"C:\repo\node_modules\@typescript\typescript-win32-x64\lib\tsc.exe" --noEmit -p tsconfig.json`,
      String.raw`node C:\repo\node_modules\vite\bin\vite.js build --outDir dist-next`,
    ];
    expect(servers.filter((line) => !matches(line))).toEqual([]);
    expect(others.filter(matches)).toEqual([]);
  });

  it.skipIf(process.platform !== "win32")(
    "ends a process whose command line matches, so a folder it watches in node_modules moves",
    { timeout: 40_000 },
    async () => {
      const dir = tempDir("hive-language-server-");
      const live = join(dir, "node_modules");
      const prev = join(dir, "node_modules-prev");
      mkdirSync(join(live, "@types"), { recursive: true });
      const token = `hive-language-server-test-${process.pid}-${Date.now()}`;
      const child = await startNode(`require("fs").watch(process.argv[1], () => {})`, [join(live, "@types"), token]);
      try {
        // the watch holds a folder inside node_modules, so Windows refuses the move, as in the restart of 2027-01-01
        expect(() => renameSync(live, prev)).toThrow(/EPERM/);
        const said = await helper.makeLanguageServerEnder({ patterns: [token] })();
        expect(said).toEqual([
          `Ending node.exe, process ${child.pid}, a TypeScript language server started by node.exe, process ${process.pid}.`,
          "It has ended.",
        ]);
        renameSync(live, prev);
        expect(existsSync(prev)).toBe(true);
      } finally {
        child.kill();
      }
    },
  );
});

describe("the helper's holder finder", () => {
  it("doubles every quote PowerShell ends a string at, the curly ones too", () => {
    const folder = "C:\\a'b\u2018c\u2019d\u201Ae\u201Bf\\node_modules";
    expect(helper.holderScript([folder], ["p"], 1).split("\n")[0]).toBe(
      "$folders = @('C:\\a''b\u2018\u2018c\u2019\u2019d\u201A\u201Ae\u201B\u201Bf\\node_modules')",
    );
  });

  it.skipIf(process.platform !== "win32")("hands PowerShell a folder with curly quotes unchanged", { timeout: 30_000 }, () => {
    const folder = "C:\\it\u2019s; Write-Output 'no' #\\node_modules";
    const script = `${helper.holderScript([folder], ["p"], 1).split("\n")[0]}\n[Console]::OutputEncoding = [Text.Encoding]::UTF8\n$folders.Count\n$folders[0]`;
    const out = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { encoding: "utf8", windowsHide: true });
    expect(out.trim().split(/\r?\n/)).toEqual(["1", folder]);
  });

  it("runs one PowerShell call with the folders, the patterns and its own id, within 20 s", async () => {
    const { calls, exec } = fakePowerShell(async () => ({ stdout: "done\r\n" }));
    await helper.makeHolderFinder({ exec, patterns: ["p"] })(["C:\\it's\\node_modules"]);
    expect(calls).toHaveLength(1);
    expect(scriptOf(calls[0]!.args)).toBe(helper.holderScript(["C:\\it's\\node_modules"], ["p"]));
    expect(scriptOf(calls[0]!.args).split("\n").slice(0, 3)).toEqual([
      "$folders = @('C:\\it''s\\node_modules')", "$patterns = @('p')", `$self = ${process.pid}`,
    ]);
    expect(calls[0]!.options.timeout).toBe(20_000);
  });

  it("names each process that may hold the folder and how, then says to end it", async () => {
    const stdout = [
      "holds 11 12 runs claude.exe|node.exe", "holds 21 22 names node.exe|cmd.exe", "holds 31 32 server node.exe|",
      "holds 41 42 loaded node.exe|explorer.exe", "holds 51 52 guessed node.exe|x", "done",
    ].join("\r\n");
    const { exec } = fakePowerShell(async () => ({ stdout }));
    expect(await helper.makeHolderFinder({ exec })(["C:\\repo\\node_modules"])).toEqual([
      "Process 11 (claude.exe, started by node.exe, process 12) runs from node_modules.",
      "Process 21 (node.exe, started by cmd.exe, process 22) names node_modules in its command line.",
      "Process 31 (node.exe, started by process 32, which has ended) is a TypeScript language server.",
      "Process 41 (node.exe, started by explorer.exe, process 42) has loaded a module from node_modules.",
      "End them, then press Restart and update again.",
    ]);
  });

  it("says a program can still hold a folder open when it finds none, and never rejects", async () => {
    const none = fakePowerShell(async () => ({ stdout: "done\r\n" }));
    expect(await helper.makeHolderFinder({ exec: none.exec })(["C:\\repo\\node_modules"])).toEqual([
      "No process runs from node_modules or names it. A program can still have a folder there open, such as an " +
        "editor's file watcher: close it, then press Restart and update again.",
    ]);
    const failed = fakePowerShell(failedCall("", { code: 1 }));
    expect(await helper.makeHolderFinder({ exec: failed.exec })(["C:\\repo\\node_modules"])).toEqual([
      "Couldn't look for what holds node_modules: PowerShell exited with code 1.",
    ]);
  });

  it.skipIf(process.platform !== "win32")(
    "names a process that names the folder in its command line",
    { timeout: 40_000 },
    async () => {
      const live = join(tempDir("hive-holders-"), "node_modules");
      mkdirSync(live);
      const child = await startNode("0", [live]);
      try {
        // a pattern that never matches, so no TypeScript server of this computer is listed
        const said = await helper.makeHolderFinder({ patterns: ["(?!)"] })([live]);
        expect(said).toEqual([
          `Process ${child.pid} (node.exe, started by node.exe, process ${process.pid}) names node_modules in its command line.`,
          "End it, then press Restart and update again.",
        ]);
      } finally {
        child.kill();
      }
    },
  );
});

describe("a command past its limit", () => {
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  it("finishes only after the tree ender settles, with what the ender said in the log", async () => {
    const logged: string[] = [];
    const roots: number[][] = [];
    let release = () => {};
    const released = new Promise<void>((done) => (release = done));
    let childGone = () => {};
    const gone = new Promise<void>((done) => (childGone = done));
    // The fake ends the child itself, then settles only once the test releases it.
    const endTree: EndTree = async (ids) => {
      roots.push(ids);
      process.kill(ids[0]!);
      await waitForAsync(async () => !alive(ids[0]!));
      childGone();
      await released;
      return "The fake ender ended the tree.";
    };
    let finished = false;
    const command: Command = {
      name: "node", display: "node", file: process.execPath, args: ["-e", "setInterval(() => {}, 1000)"],
    };
    const options: RunOptions = {
      cwd: tmpdir(), timeoutMs: 200, onOutput: () => {}, env: process.env, log: (line) => logged.push(line),
    };
    const running = helper.runCommand(command, options, true, endTree).then((result) => {
      finished = true;
      return result;
    });

    await gone;
    // The child's close comes meanwhile, and is held while the ender runs.
    await new Promise((done) => setTimeout(done, 500));
    expect(finished).toBe(false);
    release();
    expect(await running).toMatchObject({ timedOut: true });
    expect(roots).toHaveLength(1);
    expect(roots[0]).toEqual([expect.any(Number)]);
    expect(logged).toEqual(["The fake ender ended the tree."]);
  });
});

// ---------- The whole run, with npm and the processes faked ----------

describe("a restart", () => {
  it("writes the outcome into restart.json before it starts the new version, and swaps the page", async () => {
    const world = makeWorld({ lockChanged: false });
    const seen: { record?: RestartRecord } = {};
    const { deps, calls } = fakeDeps({
      starts: [() => {
        seen.record = readRecord(world.recordPath);
        return "answers";
      }],
    });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.started);

    expect(seen.record?.outcome).toEqual({
      result: "started", failedStep: null, output: [], log: world.record.log, at: expect.any(String),
    });
    expect(seen.record).toMatchObject({ oldCommit: world.oldCommit, checkout: world.checkout, port: 1, pid: 1 });
    expect(calls).toEqual(["start 1001"]);
    expect(read(join(world.frontend, "dist", "index.html"))).toBe("new page");
    expect(read(join(world.frontend, "dist-prev", "index.html"))).toBe("old page");
    expect(existsSync(join(world.frontend, "dist-next"))).toBe(false);
    // The database stays as it is, and its copies go once the new version answers.
    expect(read(world.db)).toBe("old db");
    expect(readdirSync(join(world.data, "restart"))).toEqual([]);
    // No install, so node_modules and the stamp are untouched.
    expect(read(join(world.checkout, "node_modules", "marker.txt"))).toBe("old root");
    expect(read(world.stamp)).toBe("PREVIOUS");
    // The log starts by naming the record it read.
    expect(readFileSync(world.record.log, "utf8").split("\n")[0]).toContain(`read ${world.recordPath}`);
  });

  it("with a changed lock, moves node_modules aside and removes the stamp before installing, and writes it only after", async () => {
    const world = makeWorld({ lockChanged: true });
    const newHash = createHash("sha256").update(readFileSync(join(world.checkout, "package-lock.json"))).digest("hex").toUpperCase();
    const at: { install?: unknown; typecheck?: string | null } = {};
    const { deps, calls } = fakeDeps({
      run: (command) => {
        if (command.name === "npm ci") {
          at.install = {
            root: existsSync(join(world.checkout, "node_modules")),
            rootPrev: read(join(world.checkout, "node_modules-prev", "marker.txt")),
            x: existsSync(join(world.checkout, "packages", "x", "node_modules")),
            xPrev: read(join(world.checkout, "packages", "x", "node_modules-prev", "marker.txt")),
            stamp: existsSync(world.stamp),
          };
          put(join(world.checkout, "node_modules", "marker.txt"), "new root");
        }
        if (command.name === "typecheck") at.typecheck = read(world.stamp);
        if (command.name === "vite build") put(join(world.frontend, "dist-next", "index.html"), "new page");
        return undefined;
      },
    });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.started);

    expect(at.install).toEqual({ root: false, rootPrev: "old root", x: false, xPrev: "old x", stamp: false });
    expect(at.typecheck).toBe(newHash);
    expect(read(world.stamp)).toBe(newHash);
    expect(calls).toEqual([...installNames(), "typecheck", "gen-version", "vite build", "start 1001"]);
    expect(read(join(world.checkout, "node_modules", "marker.txt"))).toBe("new root");
    expect(existsSync(join(world.checkout, "node_modules-prev"))).toBe(false);
    expect(existsSync(join(world.checkout, "packages", "x", "node_modules-prev"))).toBe(false);
    expect(read(join(world.frontend, "dist", "index.html"))).toBe("new page");
  });

  it("doesn't write the new lock's hash after a failed install, and goes back", async () => {
    const world = makeWorld({ lockChanged: true, oldLockHash: null });
    const { deps, calls } = fakeDeps({
      run: (command, run) => {
        if (command.name !== "npm ci") return undefined;
        put(join(world.checkout, "node_modules", "half.txt"), "half");
        run.onOutput("npm error code E404\nnpm error 404 Not Found\n");
        return { code: 1, timedOut: false };
      },
    });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.rolledBack);

    expect(existsSync(world.stamp)).toBe(false);
    const outcome = readRecord(world.recordPath).outcome;
    expect(outcome).toMatchObject({ result: "rolled-back", failedStep: "install" });
    expect(outcome?.output.slice(0, 2)).toEqual(["npm error code E404", "npm error 404 Not Found"]);
    expect(outcome?.output.at(-1)).toMatch(/^npm ci.* failed with exit code 1\.$/);
    expect(calls).toEqual(["npm ci", "start 1001"]);
    expect(read(join(world.checkout, "node_modules", "marker.txt"))).toBe("old root");
    expect(existsSync(join(world.checkout, "node_modules", "half.txt"))).toBe(false);
    expect(read(join(world.checkout, "packages", "x", "node_modules", "marker.txt"))).toBe("old x");
    expect(existsSync(join(world.checkout, "node_modules-prev"))).toBe(false);
  });

  it("logs how a step past its limit was ended, and keeps it out of the step's output", async () => {
    const world = makeWorld({ lockChanged: true, oldLockHash: null });
    const { deps } = fakeDeps({
      run: (command, run) => {
        if (command.name !== "typecheck") return undefined;
        run.onOutput("checking\n");
        run.log?.("Ended it and everything under it, in rounds.");
        return { code: null, timedOut: true };
      },
    });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.rolledBack);

    const outcome = readRecord(world.recordPath).outcome;
    expect(outcome).toMatchObject({ result: "rolled-back", failedStep: "typecheck" });
    expect(outcome?.output).toEqual(["checking", expect.stringMatching(/ didn't finish within 5 minutes\.$/)]);
    // each log line starts with its time
    expect(readFileSync(world.record.log, "utf8")).toMatch(/^\S+ {3}\| Ended it and everything under it, in rounds\.$/m);
  });

  it("rolls back a new version that doesn't start: the database, the page, node_modules, main and the stamp", async () => {
    const world = makeWorld({ lockChanged: true, update: true, oldLockHash: "ab12cd" });
    const atOld: { head?: string; db?: string | null; outcome?: RestartRecord["outcome"] } = {};
    const { deps, calls } = fakeDeps({
      run: (command) => {
        if (command.name === "npm ci") {
          put(join(world.checkout, "node_modules", "marker.txt"), "new root");
          put(join(world.frontend, "node_modules", "marker.txt"), "new frontend");
        }
        if (command.name === "vite build") put(join(world.frontend, "dist-next", "index.html"), "new page");
        return undefined;
      },
      starts: [
        (start) => {
          // The new version: it writes to the database, takes restart.json as it starts, says why it fails, and ends.
          writeFileSync(world.db, "new db");
          writeFileSync(`${world.db}-wal`, "new wal");
          writeFileSync(`${world.db}-shm`, "new shm");
          rmSync(world.recordPath);
          writeFileSync(start.errFile, `${Array.from({ length: 100 }, (_, i) => `error line ${i + 1}`).join("\n")}\n`);
          return "ends";
        },
        () => {
          atOld.head = world.repo.git("rev-parse", "HEAD");
          atOld.db = read(world.db);
          atOld.outcome = readRecord(world.recordPath).outcome;
          return "answers";
        },
      ],
    });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.rolledBack);

    // The old version started on the old commit and database, with the record saying what failed.
    expect(atOld).toMatchObject({ head: world.oldCommit, db: "old db", outcome: { result: "rolled-back", failedStep: "start" } });
    expect(calls).toEqual([...installNames(), "typecheck", "gen-version", "vite build", "start 1001", "killTree 1001", "start 1002"]);
    const record = readRecord(world.recordPath);
    expect(record).toMatchObject({ oldCommit: world.oldCommit, newCommit: world.newCommit, checkout: world.checkout });
    const outcome = record.outcome!;
    expect(outcome).toMatchObject({ result: "rolled-back", failedStep: "start", log: world.record.log });
    expect(outcome.output).toHaveLength(helper.OUTPUT_LINES);
    expect(outcome.output[0]).toBe("error line 62");
    expect(outcome.output.at(-2)).toBe("error line 100");
    expect(outcome.output.at(-1)).toBe("It ended with exit code 1 before GET /api/health answered.");
    // The database as it was: what the failed version wrote is gone, a -shm it made included.
    expect(read(world.db)).toBe("old db");
    expect(read(`${world.db}-wal`)).toBe("old wal");
    expect(existsSync(`${world.db}-shm`)).toBe(false);
    expect(readdirSync(join(world.data, "restart"))).toEqual([]);
    // The old page.
    expect(read(join(world.frontend, "dist", "index.html"))).toBe("old page");
    expect(existsSync(join(world.frontend, "dist-prev"))).toBe(false);
    expect(existsSync(join(world.frontend, "dist-next"))).toBe(false);
    // The old node_modules, and none where the install made one.
    expect(read(join(world.checkout, "node_modules", "marker.txt"))).toBe("old root");
    expect(read(join(world.checkout, "packages", "x", "node_modules", "marker.txt"))).toBe("old x");
    expect(existsSync(join(world.checkout, "node_modules-prev"))).toBe(false);
    expect(existsSync(join(world.checkout, "packages", "x", "node_modules-prev"))).toBe(false);
    expect(existsSync(join(world.frontend, "node_modules"))).toBe(false);
    // main is back on the old commit, and the stamp says the old lock is installed.
    expect(world.repo.git("rev-parse", "HEAD")).toBe(world.oldCommit);
    expect(read(join(world.checkout, "package-lock.json"))).toBe('{ "lock": "old" }\n');
    expect(read(world.stamp)).toBe("AB12CD");
  });

  it("backs up hive.db, its -wal and -shm, and never hive.db.lock (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md)", async () => {
    const world = makeWorld({ lockChanged: false });
    writeFileSync(`${world.db}-shm`, "old shm");
    writeFileSync(`${world.db}.lock`, "the claim");
    const backedUp: string[] = [];
    const { deps } = fakeDeps({
      starts: [() => {
        backedUp.push(...readdirSync(join(world.data, "restart")).sort());
        return "answers";
      }],
    });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.started);

    expect(backedUp).toEqual(["hive.db", "hive.db-shm", "hive.db-wal"]);
    expect(read(`${world.db}.lock`)).toBe("the claim");
  });

  it("puts node_modules back at once when one can't be moved aside", async () => {
    const world = makeWorld({ lockChanged: true, oldLockHash: null });
    const xModules = join(world.checkout, "packages", "x", "node_modules");
    const { deps, calls } = fakeDeps({
      overrides: {
        rename: (from, to) => {
          if (from === xModules) throw new Error("refused");
          renameSync(from, to);
        },
      },
    });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.rolledBack);

    const outcome = readRecord(world.recordPath).outcome;
    expect(outcome).toMatchObject({ result: "rolled-back", failedStep: "install" });
    expect(outcome?.output.at(-1)).toMatch(/^Couldn't move packages.x.node_modules aside to node_modules-prev: refused$/);
    expect(calls).toEqual(["start 1001"]);
    expect(read(join(world.checkout, "node_modules", "marker.txt"))).toBe("old root");
    expect(read(join(xModules, "marker.txt"))).toBe("old x");
    expect(existsSync(join(world.checkout, "node_modules-prev"))).toBe(false);
    expect(existsSync(join(world.checkout, "packages", "x", "node_modules-prev"))).toBe(false);
    expect(read(world.stamp)).toBe("PREVIOUS");
  });

  it("starts nothing when the old hive won't end, and puts main back", async () => {
    const world = makeWorld({ lockChanged: false, update: true });
    const { deps, calls } = fakeDeps({ overrides: { alive: () => true } });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.down);

    const outcome = readRecord(world.recordPath).outcome;
    expect(outcome).toMatchObject({ result: "down", failedStep: "stop" });
    expect(outcome?.output).toEqual(["The old hive (process 1) didn't end, even by force."]);
    expect(calls).toEqual(["killPid 1"]);
    expect(world.repo.git("rev-parse", "HEAD")).toBe(world.oldCommit);
    expect(read(join(world.frontend, "dist", "index.html"))).toBe("old page");
    expect(existsSync(join(world.frontend, "dist-next"))).toBe(false);
    expect(read(world.db)).toBe("old db");
  });

  it("leaves restart.json saying down when the old version doesn't answer either", async () => {
    const world = makeWorld({ lockChanged: false, update: true });
    const { deps, calls } = fakeDeps({ starts: [() => "ends", () => "silent"] });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.down);

    expect(readRecord(world.recordPath).outcome).toMatchObject({ result: "down", failedStep: "start" });
    expect(calls).toEqual(["start 1001", "killTree 1001", "start 1002", "killTree 1002"]);
    expect(world.repo.git("rev-parse", "HEAD")).toBe(world.oldCommit);
    expect(readFileSync(world.record.log, "utf8")).toContain("Start it by hand");
  });
});

// ---------- Step 1 and the start, for real ----------

/** The pid of a process that has ended. */
async function deadPid(): Promise<number> {
  const child = spawn(process.execPath, ["-e", ""], { stdio: "ignore" });
  await new Promise((done) => child.once("exit", done));
  return child.pid!;
}

/** A port nothing listens on. */
function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer();
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => done(typeof address === "object" && address ? address.port : 0));
    });
  });
}

describe("a restart that installs, and the TypeScript language servers", () => {
  /** The page the fake vite build makes, so the flow gets past the swap. */
  const builds = (world: World) => (command: Command) => {
    if (command.name === "vite build") put(join(world.frontend, "dist-next", "index.html"), "new page");
    return undefined;
  };

  it("ends them before it moves node_modules aside, and logs what the ender said", async () => {
    const world = makeWorld({ lockChanged: true });
    const order: string[] = [];
    const said = ["Ending node.exe, process 2320, a TypeScript language server started by cmd.exe, process 18836.", "It has ended."];
    const { deps } = fakeDeps({
      run: builds(world),
      overrides: {
        endLanguageServers: async () => {
          order.push(`end, node_modules there: ${existsSync(join(world.checkout, "node_modules"))}`);
          return said;
        },
        rename: (from, to) => {
          order.push(`rename ${relative(world.checkout, from)}`);
          renameSync(from, to);
        },
      },
    });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.started);

    expect(order.slice(0, 2)).toEqual(["end, node_modules there: true", "rename node_modules"]);
    const log = readFileSync(world.record.log, "utf8");
    for (const line of said) expect(log).toContain(line);
  });

  it("ends none on a restart that doesn't install", async () => {
    const world = makeWorld({ lockChanged: false });
    let ended = false;
    const { deps } = fakeDeps({
      overrides: {
        endLanguageServers: async () => {
          ended = true;
          return [];
        },
      },
    });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.started);

    expect(ended).toBe(false);
  });

  it("ends them once more and moves again when a server started again holds node_modules", async () => {
    const world = makeWorld({ lockChanged: true });
    const root = join(world.checkout, "node_modules");
    let ends = 0;
    let refused = false;
    let asked = 0;
    const { deps } = fakeDeps({
      run: builds(world),
      overrides: {
        endLanguageServers: async () => {
          ends++;
          return [];
        },
        rename: (from, to) => {
          if (from === root && !refused) {
            refused = true;
            throw new Error("refused");
          }
          renameSync(from, to);
        },
        findHolders: async () => {
          asked++;
          return [];
        },
      },
    });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.started);

    expect(ends).toBe(2);
    expect(asked).toBe(0);
    expect(readFileSync(world.record.log, "utf8")).toContain("Ending the TypeScript language servers again, then trying once more.");
  });

  it("names what may still hold node_modules when it can't be moved, before the move's own line", async () => {
    const world = makeWorld({ lockChanged: true, oldLockHash: null });
    const root = join(world.checkout, "node_modules");
    const asked: string[][] = [];
    const held = ["Process 7 (code.exe, started by explorer.exe, process 8) is a TypeScript language server.", "End it, then press Restart and update again."];
    const { deps, calls } = fakeDeps({
      overrides: {
        rename: (from, to) => {
          if (from === root) throw new Error("refused");
          renameSync(from, to);
        },
        findHolders: async (folders) => {
          asked.push(folders);
          return held;
        },
      },
    });

    expect(await helper.runHelper(world.recordPath, deps)).toBe(helper.EXIT.rolledBack);

    expect(asked).toEqual([[root]]);
    const outcome = readRecord(world.recordPath).outcome;
    expect(outcome).toMatchObject({ result: "rolled-back", failedStep: "install" });
    expect(outcome?.output).toEqual([...held, "Couldn't move node_modules aside to node_modules-prev: refused"]);
    expect(calls).toEqual(["start 1001"]);
    expect(read(join(root, "marker.txt"))).toBe("old root");
    const log = readFileSync(world.record.log, "utf8");
    for (const line of held) expect(log).toContain(line);
  });
});

describe("stopping the old hive", () => {
  it("passes at once when its pid has ended and its port is free", async () => {
    const data = tempDir("hive-restart-data-");
    const { recordPath } = writeRecord(data, { checkout: data, pid: await deadPid(), port: await freePort() });
    const ctx = helper.createContext(recordPath, helper.defaultDeps());
    const begun = Date.now();
    await helper.stopOld(ctx);
    expect(Date.now() - begun).toBeLessThan(2_000);
  });

  it("ends its pid, and only it, when it doesn't end by itself", async () => {
    const sleeper = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    const ended = new Promise((done) => sleeper.once("exit", done));
    const data = tempDir("hive-restart-data-");
    const { recordPath } = writeRecord(data, { checkout: data, pid: sleeper.pid!, port: await freePort() });
    const deps = { ...helper.defaultDeps(), limits: { ...helper.LIMITS, pidWaitMs: 300, portWaitMs: 10_000 } };
    try {
      await helper.stopOld(helper.createContext(recordPath, deps));
      await ended;
    } finally {
      sleeper.kill();
    }
  });

  it("fails as stop while its port stays taken", async () => {
    const server = createServer();
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const data = tempDir("hive-restart-data-");
    const { recordPath } = writeRecord(data, { checkout: data, pid: await deadPid(), port });
    const deps = { ...helper.defaultDeps(), limits: { ...helper.LIMITS, portWaitMs: 300 } };
    try {
      await expect(helper.stopOld(helper.createContext(recordPath, deps))).rejects.toMatchObject({ step: "stop" });
    } finally {
      server.close();
    }
  });
});

// Windows: a scratch hive's npm start took up to 22.4 s beside two other full suites, so 2× that, rounded up; elsewhere
// the config's default (docs/changelog/2026-12-19-backend-tests-beside-two-suites.md).
describe("starting the hive", { timeout: process.platform === "win32" ? 50_000 : 5_000 }, () => {
  const scratch: Context[] = [];
  /** When each scratch hive was made: what it started is younger. */
  const madeAt = new Map<Context, number>();
  const readProcesses = makeProcessReader({ log: () => {} });

  // A test that times out never reaches its own finally: what it started still ends before its folders go.
  afterEach(async () => {
    for (const ctx of scratch.splice(0)) await stopStarted(ctx);
  });

  /** A scratch project whose `npm start -w packages/backend` runs `server`, and its record. */
  function scratchHive(server: string, port: number, limits: Partial<Limits> = {}) {
    const checkout = tempDir("hive-restart-checkout-");
    put(join(checkout, "package.json"), JSON.stringify({ name: "scratch-hive", private: true, workspaces: ["packages/*"] }));
    put(
      join(checkout, "packages", "backend", "package.json"),
      JSON.stringify({ name: "@scratch/backend", private: true, scripts: { start: "node server.cjs" } }),
    );
    put(join(checkout, "packages", "backend", "server.cjs"), server);
    const data = tempDir("hive-restart-data-");
    const { recordPath } = writeRecord(data, { checkout, port });
    const deps = { ...helper.defaultDeps(), limits: { ...helper.LIMITS, ...limits } };
    const ctx = helper.createContext(recordPath, deps);
    scratch.push(ctx);
    madeAt.set(ctx, Date.now());
    return { ctx, data };
  }

  /**
   * Ends what the helper started through the helper's own `endStarted`, as its rollback does, and waits for its port
   * and process to be gone. No sweep follows: a process that runs on in the checkout fails the test when its folders
   * go. Returns the line `endStarted` logged after "Ending process …", which says how the tree ended.
   */
  async function stopStarted(ctx: Context): Promise<string> {
    const started = ctx.state.started;
    if (!started) return "";
    await helper.endStarted(ctx);
    await waitForAsync(async () => !ctx.deps.alive(started.pid) && !(await acceptsConnections(ctx.record.port)));
    // each log line starts with its time
    const lines = readFileSync(ctx.logPath, "utf8").split(/\r?\n/).map((line) => line.replace(/^\S+ /, ""));
    const at = lines.findLastIndex((line) => line.startsWith(`Ending process ${started.pid},`));
    return at < 0 ? "" : (lines[at + 1] ?? "").replace(/^ {2}\| /, "");
  }

  /** The processes that started since `since` and still run with their working folder inside `folder`. Windows only. */
  async function startedInside(folder: string, since: number): Promise<number[]> {
    const { processes } = await readProcesses([]);
    const young = [...processes.values()].filter((p) => (startedAt(p) ?? 0) >= since - 1_000).map((p) => p.ProcessId);
    if (young.length === 0) return [];
    const { folders } = await readProcesses(young);
    return young.filter((pid) => folderInside(folders.get(pid) ?? null, folder));
  }

  const answering = (port: number) =>
    `require("http").createServer((req, res) => {
       if (req.url === "/api/health") { res.writeHead(200, { "content-type": "application/json" }); res.end('{"status":"ok"}'); }
       else { res.writeHead(404); res.end(); }
     }).listen(${port}, "127.0.0.1");`;

  it("passes once what it started answers GET /api/health, with its output in the launcher's log files", async () => {
    const port = await freePort();
    const { ctx, data } = scratchHive(answering(port), port);
    try {
      await helper.startAndWait(ctx, "new");
      expect(await acceptsConnections(port)).toBe(true);
      const logs = readdirSync(join(data, "logs")).filter((name) => name.startsWith("hive-")).sort();
      expect(logs).toHaveLength(2);
      expect(logs[0]).toMatch(/^hive-\d{8}-\d{6}\.err\.log$/);
      expect(logs[1]).toMatch(/^hive-\d{8}-\d{6}\.log$/);
    } finally {
      await stopStarted(ctx);
    }
  });

  it("fails as start when what it started ends before it answers", async () => {
    const port = await freePort();
    const { ctx } = scratchHive(`console.error("Error: the new version is broken"); process.exit(3);`, port);
    try {
      const failure = await helper.startAndWait(ctx, "new").then(() => null, (error: unknown) => error);
      expect(failure).toMatchObject({ step: "start" satisfies HelperStep });
      const output = (failure as { output: string[] }).output;
      expect(output).toContain("Error: the new version is broken");
      expect(output.at(-1)).toMatch(/^It ended.* before GET \/api\/health answered\.$/);
    } finally {
      await stopStarted(ctx);
    }
  });

  it("fails as health when what it started never answers", async () => {
    const port = await freePort();
    const { ctx } = scratchHive("setInterval(() => {}, 1000);", port, { healthMs: 2_500 });
    try {
      await expect(helper.startAndWait(ctx, "new")).rejects.toMatchObject({ step: "health" satisfies HelperStep });
    } finally {
      await stopStarted(ctx);
    }
  });

  /**
   * A server that never answers and runs `shell.test.ts`'s Git Bash loop through `sh`: a node every 50 ms, each in the
   * server's own folder for 60 s. The loop's bash forks a child before each node, and a fork made after taskkill's read
   * runs on with its node. A server that calls Node's `spawn` every 50 ms left no node in 20 starts on `taskkill /T`.
   */
  const looping = (sh: string, tag: string) => {
    const node = process.execPath.replace(/\\/g, "/");
    const loop = `while :; do "${node}" -e 'setTimeout(()=>{},60000)' ${tag} & sleep 0.05; done`;
    return `require("child_process").spawn(${JSON.stringify(sh)}, ["-c", ${JSON.stringify(loop)}], { stdio: "ignore", windowsHide: true });
      setInterval(() => {}, 1000);`;
  };

  it("ends what npm and the server start while it ends the tree, five starts out of five", async ({ skip }) => {
    skip(process.platform !== "win32", "ends real Windows processes");
    const sh = findWindowsSh();
    expect(sh).not.toBeNull();
    const said: string[] = [];
    const left: number[][] = [];
    for (let i = 0; i < 5; i++) {
      const port = await freePort();
      // It fails as health while the server starts its nodes, or while npm still starts the server.
      const { ctx } = scratchHive(looping(sh!, `hive-restart-loop-${i}`), port, { healthMs: 2_500 });
      await expect(helper.startAndWait(ctx, "new")).rejects.toMatchObject({ step: "health" satisfies HelperStep });
      said.push(await stopStarted(ctx));
      let inside = await startedInside(ctx.record.checkout, madeAt.get(ctx) ?? 0);
      left.push(inside);
      // A loop that ran on can fork between the list and the kill, so the test lists again until nothing is left.
      for (let pass = 0; inside.length > 0 && pass < 5; pass++) {
        for (const pid of inside) {
          try {
            process.kill(pid);
          } catch {
            // gone already
          }
        }
        const ended = inside;
        await waitForAsync(async () => ended.every((pid) => !ctx.deps.alive(pid)));
        inside = await startedInside(ctx.record.checkout, madeAt.get(ctx) ?? 0);
      }
    }
    // The tree ender ended each tree in rounds, with done, and no fallback to taskkill ran.
    const rounds = "Ended it and everything under it, in rounds.";
    expect({ said, left }).toEqual({ said: [rounds, rounds, rounds, rounds, rounds], left: [[], [], [], [], []] });
  }, 240_000);
});
