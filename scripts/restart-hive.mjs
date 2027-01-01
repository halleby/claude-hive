// The restart helper (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, The restart helper): it waits
// for the old hive to stop, installs when package-lock.json changed, starts the new version, and goes back to the old
// commit, dependencies, page and database when the new one doesn't start.
//
// The hive copies this file from its own running commit to `restart/helper.mjs` beside hive.db and runs it as
//   node <dbDir>/restart/helper.mjs <dbDir>/restart.json
// so it finds everything through that record (`RestartRecord` in packages/shared/src/restart.ts), never through where
// it sits. It uses Node's built-ins only: it runs while the checkout's node_modules may be replaced. It touches nothing
// outside the record's checkout and the database's folder. It ends no process but the old hive's pid, what it started
// itself and, before an install on Windows, every TypeScript language server, whose folder watches keep Windows from
// moving node_modules.
//
// Its contract is `RestartRecord`, `RestartOutcome`, `HelperStep` and `HELPER_LIMITS` in packages/shared/src/restart.ts:
// a change to them is a change here in the same commit.

import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync, closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync,
  renameSync, rmSync, writeFileSync,
} from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** `HELPER_LIMITS` in packages/shared/src/restart.ts, copied literally; a test keeps the two equal. */
export const LIMITS = {
  /** For the old hive's pid to end by itself, before the helper ends it. */
  pidWaitMs: 30_000,
  /** For the port to be free. */
  portWaitMs: 30_000,
  /** For each install command. */
  installMs: 600_000,
  typecheckMs: 300_000,
  buildMs: 300_000,
  /** For GET /api/health to answer once the hive is started. */
  healthMs: 90_000,
};

/** How many of a failed step's last output lines the outcome keeps. */
export const OUTPUT_LINES = 40;

/** How often a wait looks again. */
const POLL_MS = 250;

/** The database and the two files SQLite keeps beside it. */
const DB_SUFFIXES = ["", "-wal", "-shm"];

/** The command that starts the hive, as the `hive` launcher runs it. */
const START_LINE = "npm start -w packages/backend";

/** Exit codes: the new version answers · the old one answers again · neither does, or the record couldn't be read. */
export const EXIT = { started: 0, rolledBack: 1, down: 2 };

// ---------- Small helpers ----------

/** A step of the helper that failed (`HelperStep`), with its last output lines. */
export class StepFailure extends Error {
  constructor(step, output) {
    const lines = output.slice(-OUTPUT_LINES);
    super(lines.at(-1) ?? `${step} failed`);
    this.isStepFailure = true;
    this.step = step;
    this.output = lines;
  }
}

const message = (error) => (error instanceof Error ? error.message : String(error));

/** A thrown error as a failure of `step`, unless it already names its own. */
const asFailure = (error, step) =>
  error && error.isStepFailure ? error : new StepFailure(step, [message(error)]);

/** `lines`' last lines and then `last`, at most OUTPUT_LINES in all. */
const withLine = (lines, last) => [...lines.slice(-(OUTPUT_LINES - 1)), last];

// eslint-disable-next-line no-control-regex
const stripAnsi = (text) => text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "");

const duration = (ms) => (ms >= 120_000 ? `${Math.round(ms / 60_000)} minutes` : `${Math.round(ms / 1000)} s`);

/** The `hive` launcher's log stamp, yyyyMMdd-HHmmss in local time. */
export function launcherStamp(date) {
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-` +
    `${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
}

/**
 * The SHA-256 of a file's bytes as uppercase hex: what `~/.claude-hive/start-hive.ps1` (`Install-IfNeeded`) writes to
 * `installed-package-lock.sha256`, so the launcher doesn't install again.
 */
export function lockHash(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex").toUpperCase();
}

const isInside = (child, parent) => {
  const rel = relative(parent, child);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
};

/** Sleeps without returning to the event loop, for the few retries that run inside synchronous file steps. */
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Errors Windows gives for a file or folder another process holds for a moment (a virus scan, a process ending). */
const PASSING = new Set(["EPERM", "EBUSY", "EACCES", "ENOTEMPTY"]);

/** Runs a file step again for a few seconds while Windows refuses it for a moment. */
function retrying(fn) {
  for (let attempt = 1; ; attempt++) {
    try {
      return fn();
    } catch (error) {
      if (attempt >= 10 || !PASSING.has(error && error.code)) throw error;
      sleepSync(100 * attempt);
    }
  }
}

const remove = (path) => rmSync(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });

/**
 * How a command line runs: through `cmd.exe /d /s /c "<line>"` on Windows, where npm and npx are .cmd files, as Node's
 * own `shell: true` runs it; as the program and its words elsewhere. Every line here is plain words, with no quoting.
 */
export function shellCommand(platform, line, name = line) {
  if (platform === "win32") {
    return { name, display: line, file: "cmd.exe", args: ["/d", "/s", "/c", `"${line}"`], verbatim: true };
  }
  const [file, ...args] = line.split(" ");
  return { name, display: line, file, args, verbatim: false };
}

/** A script run with the node the helper runs on, the hive's own. */
const nodeCommand = (script, name) => ({ name, display: `node ${script}`, file: process.execPath, args: [script], verbatim: false });

/** The install, as CLAUDE.md says for Windows (no native build), and plain `npm ci` elsewhere. */
export function installCommands(platform) {
  return platform === "win32"
    ? [shellCommand(platform, "npm ci --ignore-scripts", "npm ci"), nodeCommand("node_modules/esbuild/install.js", "esbuild")]
    : [shellCommand(platform, "npm ci", "npm ci")];
}

// ---------- Ending a tree on Windows ----------
//
// One `taskkill /T` reads the tree once, and a process the tree starts after that read runs on: a `node server.cjs`
// npm starts meanwhile, or a node a Git Bash loop forks. So the helper ends a tree with the hive's tree ender, one
// PowerShell call that lists the processes and ends the tree's members in rounds until none is alive
// (docs/changelog/2026-12-20-restart-helper-ends-what-npm-starts.md). The master copy is
// packages/backend/src/preview/shell.ts: `ENDER_ROUNDS`, `TREE_ENDER`, `ENDER_MS`, `rootIds` and `treeEnderScript` are
// copied from it literally, and a test keeps the two `treeEnderScript` outputs equal. The helper can't import it: it
// runs as a copy beside hive.db, with Node's built-ins only.

/** How many times the tree ender ends what it finds, before it gives up with `left`. */
const ENDER_ROUNDS = 5;

/**
 * Run by PowerShell after a first line that sets `$roots`: ends the tree under those processes in rounds, also what
 * the tree starts while it ends. A member is an id and a start time together, so a new process with an ended member's
 * id still joins when its own parent is a member. See `TREE_ENDER` in packages/backend/src/preview/shell.ts for how it
 * finds the members. It prints `ending` before its first taskkill, then `done` when no member is alive, or `left` with
 * the ids still alive after `ENDER_ROUNDS` taskkills. A process list that fails ends the script with an error, never
 * with `done`.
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

/** The tree ender's limit. A PowerShell start alone took 1.9 s on a quiet machine. */
const ENDER_MS = 20_000;

/** The ids a script or taskkill may take as roots: positive whole numbers, once each, never the helper's own. */
function rootIds(roots) {
  return [...new Set(roots.filter((pid) => Number.isSafeInteger(pid) && pid > 0 && pid !== process.pid))];
}

/** The tree ender for these roots. Only positive whole numbers reach the script's text; anything else is dropped. */
export function treeEnderScript(roots) {
  return `$roots = @(${rootIds(roots).join(",")})\n${TREE_ENDER}`;
}

/** `execFile` as a promise of its text, as `realExec` in preview/windowsProcesses.ts: a failure keeps what it printed. */
function execText(file, args, options) {
  return new Promise((done, fail) => {
    execFile(file, args, { ...options, encoding: "utf8" }, (error, stdout, stderr) => {
      if (error) fail(Object.assign(error, { stdout, stderr }));
      else done({ stdout, stderr });
    });
  });
}

/**
 * Why the tree ender's PowerShell call failed, in one line with no full stop, as `callFailure` and `asClause` in
 * preview/windowsProcesses.ts say it: the exit code or signal, and the first line PowerShell wrote as its error.
 */
function enderFailure(error) {
  const e = error ?? {};
  let stderr = typeof e.stderr === "string" ? e.stderr : "";
  if (stderr.startsWith("#< CLIXML")) {
    stderr = [...stderr.matchAll(/<S S="Error">([\s\S]*?)<\/S>/g)].map((m) => m[1] ?? "").join("")
      .replace(/_x000D_|_x000A_/g, "\n")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  }
  const said = (stderr.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? "").slice(0, 300);
  const text = typeof e.message === "string" ? e.message.split("\n")[0].trim() : "";
  const reason = typeof e.code === "number" ? `PowerShell exited with code ${e.code}${said ? `: ${said}` : ""}`
    : typeof e.signal === "string" && e.signal ? `PowerShell was ended by ${e.signal}`
    : text && !text.startsWith("Command failed") ? `the PowerShell call failed: ${text}`
    : "the PowerShell call failed";
  return reason.replace(/\s+/g, " ").trim().replace(/[\s.]+$/, "");
}

/** The fallback taskkill's limit, as `TASKKILL_MS` in preview/shell.ts: one that hangs mustn't hold the helper. */
const TASKKILL_MS = 10_000;

/**
 * Makes what ends the trees under these roots on Windows: one PowerShell call of the tree ender, as `makeTreeEnder` in
 * preview/shell.ts. It resolves with one line for the log, which says how the tree ended, and never rejects. When the
 * call fails before the script's `ending` line, it hasn't ended anything, and `taskkill /F /T` ends each root's tree as
 * before the ender, within `TASKKILL_MS`. After `ending` nothing more runs: the roots may have ended up to `ENDER_MS`
 * before, and Windows may have given their ids to other programs. Every kill says how it went, not only the first
 * fallback, since one restart calls the ender at most three times and its log is the only record of the run.
 */
export function makeTreeEnder({ exec = execText } = {}) {
  return async (roots) => {
    const ids = rootIds(roots);
    if (!ids.length) return "No process id to end.";
    let stdout = "";
    let failure = null;
    try {
      const script = Buffer.from(treeEnderScript(ids), "utf16le").toString("base64");
      const args = ["-NoProfile", "-NonInteractive", "-EncodedCommand", script];
      stdout = (await exec("powershell", args, { windowsHide: true, timeout: ENDER_MS })).stdout;
    } catch (error) {
      // what the script printed before it failed or ran out of time still says whether it began to end the tree
      const partial = error && error.stdout;
      stdout = typeof partial === "string" ? partial : "";
      failure = enderFailure(error);
    }
    const lines = String(stdout ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const last = lines.at(-1) ?? "";
    const began = lines.includes("ending");
    if (failure === null && last === "done") {
      return began ? "Ended it and everything under it, in rounds." : "Nothing of it still ran.";
    }
    if (failure === null && /^left\b/.test(last)) {
      return `Processes ${last.slice(4).trim()} still run after ${ENDER_ROUNDS} rounds.`;
    }
    const reason = failure ?? "PowerShell's output didn't end with done or left";
    if (began) return `The tree ender stopped after it began: ${reason}.`;
    const said = [];
    for (const id of ids) said.push(await taskkill(["/F", "/T", "/PID", String(id)], exec, TASKKILL_MS));
    // one line, so the log's `  | ` stays in front of all of it
    const output = said.join(" ").replace(/\s+/g, " ").trim() || "nothing";
    return `The Windows tree ender didn't run: ${reason}. taskkill said: ${output}`;
  };
}

// ---------- TypeScript language servers on Windows ----------
//
// Windows won't rename a folder while a process has a handle open inside it, and a TypeScript language server keeps
// folder watches open in the node_modules of each project it has read: an editor's, or Claude Code's own. So before an
// install moves node_modules aside, the helper ends every TypeScript language server on the computer
// (docs/changelog/2027-01-01-restart-ends-typescript-language-servers.md). An editor or Claude Code starts its server
// again when it needs it. A handle the helper doesn't know of, such as another program's file watcher, still fails the
// move, and the failure then names what it finds in node_modules.

/**
 * The command lines of a TypeScript language server and of what it starts, as PowerShell's `-match` reads them: the
 * typescript-language-server and vtsls wrappers, TypeScript's own tsserver.js and typingsInstaller.js, and the native
 * TypeScript 7 server (`tsgo --lsp`, `tsc --lsp`).
 */
export const LANGUAGE_SERVERS = [
  "typescript-language-server",
  "vtsls",
  "tsserver\\.js",
  "typingsInstaller\\.js",
  "\\btsgo(\\.exe)?\\b.*\\s--lsp\\b",
  "\\btsc(\\.exe)?\"?\\s.*--lsp\\b",
];

/**
 * Run by PowerShell after the lines that set `$patterns` and `$self`: prints `found <id> <parent id> <name>|<parent's
 * name>` for each process but `$self` whose command line matches a pattern, ends them all with one `taskkill /F`,
 * waits up to 5 s for them to end, prints `left` with the ids still alive, if any, and then `done`.
 */
const LANGUAGE_SERVER_ENDER = `$ProgressPreference = 'SilentlyContinue'
$all = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CommandLine -ErrorAction Stop)
$names = @{}
foreach ($p in $all) { $names[[int]$p.ProcessId] = [string]$p.Name }
$found = @(foreach ($p in $all) {
  $line = [string]$p.CommandLine
  if ([int]$p.ProcessId -eq $self -or $line -eq '') { continue }
  foreach ($pattern in $patterns) { if ($line -match $pattern) { $p; break } }
})
foreach ($p in $found) {
  $parent = [int]$p.ParentProcessId
  $by = if ($names.ContainsKey($parent)) { $names[$parent] } else { '' }
  "found $([int]$p.ProcessId) $parent $($p.Name)|$by"
}
if ($found.Count -gt 0) {
  $ids = @($found | ForEach-Object { [int]$_.ProcessId })
  $kill = @('/F')
  foreach ($id in $ids) { $kill += '/PID'; $kill += "$id" }
  $null = & taskkill.exe $kill 2>&1
  Wait-Process -Id $ids -Timeout 5 -ErrorAction SilentlyContinue
  $left = @(foreach ($id in $ids) { if (Get-Process -Id $id -ErrorAction SilentlyContinue) { $id } })
  if ($left.Count -gt 0) { "left $($left -join ' ')" }
}
'done'
`;

/**
 * Run by PowerShell after the lines that set `$folders`, `$patterns` and `$self`: prints `holds <id> <parent id> <how>
 * <name>|<parent's name>` for each process but `$self` that runs from one of the folders (`runs`), names one in its
 * command line (`names`), is a TypeScript language server (`server`) or, for node, has loaded a module from one
 * (`loaded`), and then `done`.
 */
const HOLDER_FINDER = `$ProgressPreference = 'SilentlyContinue'
$all = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,ExecutablePath,CommandLine -ErrorAction Stop)
$names = @{}
foreach ($p in $all) { $names[[int]$p.ProcessId] = [string]$p.Name }
foreach ($p in $all) {
  $id = [int]$p.ProcessId
  if ($id -eq $self) { continue }
  $exe = [string]$p.ExecutablePath
  $line = [string]$p.CommandLine
  $how = $null
  foreach ($folder in $folders) {
    if ($exe -ne '' -and $exe.StartsWith($folder + '\\', [StringComparison]::OrdinalIgnoreCase)) { $how = 'runs'; break }
    if ($line.IndexOf($folder, [StringComparison]::OrdinalIgnoreCase) -ge 0) { $how = 'names'; break }
  }
  if ($null -eq $how) { foreach ($pattern in $patterns) { if ($line -match $pattern) { $how = 'server'; break } } }
  if ($null -eq $how -and [string]$p.Name -eq 'node.exe') {
    try {
      $files = @((Get-Process -Id $id -ErrorAction Stop).Modules | ForEach-Object { [string]$_.FileName })
      foreach ($folder in $folders) {
        if (@($files | Where-Object { $_.StartsWith($folder + '\\', [StringComparison]::OrdinalIgnoreCase) }).Count -gt 0) { $how = 'loaded'; break }
      }
    } catch {}
  }
  if ($null -ne $how) {
    $parent = [int]$p.ParentProcessId
    $by = if ($names.ContainsKey($parent)) { $names[$parent] } else { '' }
    "holds $id $parent $how $($p.Name)|$by"
  }
}
'done'
`;

/** A PowerShell array of single-quoted strings. */
// PowerShell ends a single-quoted string at ' and at the curly quotes U+2018 to U+201B too, so each is doubled
const psStrings = (values) =>
  `@(${values.map((value) => `'${String(value).replace(/['\u2018\u2019\u201A\u201B]/g, "$&$&")}'`).join(",")})`;

/** A process id for a script's `$self`: a whole number, else 0, which no process has. */
const selfId = (self) => (Number.isSafeInteger(self) ? self : 0);

/** The language server ender for these patterns, never ending `self`. */
export function languageServerScript(patterns, self = process.pid) {
  return `$patterns = ${psStrings(patterns)}\n$self = ${selfId(self)}\n${LANGUAGE_SERVER_ENDER}`;
}

/** The holder finder for these folders and patterns, never naming `self`. */
export function holderScript(folders, patterns, self = process.pid) {
  return `$folders = ${psStrings(folders)}\n$patterns = ${psStrings(patterns)}\n$self = ${selfId(self)}\n${HOLDER_FINDER}`;
}

/** Runs a PowerShell script within `ENDER_MS`: its output's lines, and why the call failed or null. Never rejects. */
async function runPowerShell(script, exec) {
  try {
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    const args = ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded];
    const { stdout } = await exec("powershell", args, { windowsHide: true, timeout: ENDER_MS });
    return { lines: outputLines(stdout), failure: null };
  } catch (error) {
    // what the script printed before it failed still says what it found
    return { lines: outputLines(error && error.stdout), failure: enderFailure(error) };
  }
}

const outputLines = (text) => (typeof text === "string" ? text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : []);

/** "claude.exe, process 35412", or what is left of it when the parent has ended. */
const startedBy = (name, id) => (name ? `${name}, process ${id}` : `process ${id}, which has ended`);

/**
 * Makes what ends every TypeScript language server on Windows before an install moves node_modules aside: one
 * PowerShell call. It resolves with the lines for the log, one for each server it ends and one that says how it went,
 * and never rejects: a call that fails says why, and the move goes on.
 */
export function makeLanguageServerEnder({ exec = execText, patterns = LANGUAGE_SERVERS } = {}) {
  return async () => {
    const { lines, failure } = await runPowerShell(languageServerScript(patterns), exec);
    const said = [];
    for (const line of lines) {
      const found = /^found (\d+) (\d+) (.*?)\|(.*)$/.exec(line);
      if (found) said.push(`Ending ${found[3].trim()}, process ${found[1]}, a TypeScript language server started by ${startedBy(found[4].trim(), found[2])}.`);
    }
    const left = lines.find((line) => /^left\b/.test(line));
    if (failure !== null) said.push(`Couldn't end the TypeScript language servers: ${failure}.`);
    else if (left) said.push(`Processes ${left.slice(4).trim()} still run.`);
    else if (lines.at(-1) !== "done") said.push("Couldn't end the TypeScript language servers: PowerShell's output didn't end with done.");
    else if (said.length === 0) said.push("No TypeScript language server runs.");
    else said.push(said.length === 1 ? "It has ended." : `All ${said.length} have ended.`);
    return said;
  };
}

/** What each `how` of the holder finder says. */
const HOLDS = {
  runs: "runs from node_modules",
  names: "names node_modules in its command line",
  server: "is a TypeScript language server",
  loaded: "has loaded a module from node_modules",
};

/**
 * Makes what names the processes that may hold these folders open, for a move of node_modules that failed: one
 * PowerShell call. It resolves with lines for the log and the failure's output, and never rejects.
 */
export function makeHolderFinder({ exec = execText, patterns = LANGUAGE_SERVERS } = {}) {
  return async (folders) => {
    const { lines, failure } = await runPowerShell(holderScript(folders, patterns), exec);
    const said = [];
    for (const line of lines) {
      const holds = /^holds (\d+) (\d+) (\w+) (.*?)\|(.*)$/.exec(line);
      if (holds && HOLDS[holds[3]]) {
        said.push(`Process ${holds[1]} (${holds[4].trim()}, started by ${startedBy(holds[5].trim(), holds[2])}) ${HOLDS[holds[3]]}.`);
      }
    }
    if (failure !== null) return [...said, `Couldn't look for what holds node_modules: ${failure}.`];
    if (said.length > 0) return [...said, `End ${said.length === 1 ? "it" : "them"}, then press Restart and update again.`];
    return [
      "No process runs from node_modules or names it. A program can still have a folder there open, such as an " +
        "editor's file watcher: close it, then press Restart and update again.",
    ];
  };
}

// ---------- What the helper does to the machine, injectable for tests ----------

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it runs, under someone else
    return Boolean(error && error.code === "EPERM");
  }
}

/** Runs taskkill and resolves with what it said, or why it couldn't run, within `timeout` when given. Never rejects. */
async function taskkill(args, exec = execText, timeout) {
  try {
    const { stdout, stderr } = await exec("taskkill", args, timeout ? { windowsHide: true, timeout } : { windowsHide: true });
    return `${stdout ?? ""}${stderr ?? ""}`.trim();
  } catch (error) {
    return `${(error && error.stdout) ?? ""}${(error && error.stderr) ?? ""}`.trim() || message(error);
  }
}

function signal(pid, name) {
  try {
    process.kill(pid, name);
    return "";
  } catch (error) {
    return message(error);
  }
}

/** Whether a server could listen on 127.0.0.1:`port` now, as the hive's own does. */
function portFree(port) {
  return new Promise((done) => {
    const server = createServer();
    server.once("error", () => done(false));
    server.listen({ port, host: "127.0.0.1", exclusive: true }, () => server.close(() => done(true)));
  });
}

/** Whether GET http://127.0.0.1:`port`/api/health answers 200. */
function health(port) {
  return new Promise((done) => {
    const req = request(
      { host: "127.0.0.1", port, path: "/api/health", method: "GET", timeout: 3_000, agent: false },
      (res) => {
        res.resume();
        done(res.statusCode === 200);
      },
    );
    req.on("timeout", () => req.destroy());
    req.on("error", () => done(false));
    req.end();
  });
}

/**
 * Runs a command to its end, its output passed on as it comes: `{ code, timedOut, error }`. A command that runs past
 * `timeoutMs` is ended with everything it started. On Windows `endTree` (from `makeTreeEnder`) ends its tree, the
 * command finishes only once that has settled, and what it says goes to `log`. Elsewhere its process group is signalled.
 */
export function runCommand(command, { cwd, timeoutMs, onOutput, env, log = () => {} }, windows, endTree) {
  return new Promise((done) => {
    let child;
    try {
      child = spawn(command.file, command.args, {
        cwd, env, windowsHide: true, windowsVerbatimArguments: Boolean(command.verbatim),
        stdio: ["ignore", "pipe", "pipe"],
        // Its own process group elsewhere, so a timeout ends npm's children too.
        detached: !windows,
      });
    } catch (error) {
      done({ code: null, timedOut: false, error: message(error) });
      return;
    }
    let finished = false;
    let timedOut = false;
    /** The tree ender runs: an end that comes meanwhile is held until it settles. */
    let ending = false;
    let held = null;
    let grace;
    const finish = (result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearTimeout(grace);
      done(result);
    };
    const end = (result) => {
      if (ending) held ??= result;
      else finish(result);
    };
    // Output pipes a stray grandchild still holds must not keep the helper waiting.
    const startGrace = () => {
      grace = setTimeout(() => finish({ code: null, timedOut: true }), 10_000);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid && windows && child.exitCode === null && child.signalCode === null) {
        ending = true;
        void endTree([child.pid]).then((said) => {
          if (said) log(said);
          ending = false;
          if (held) finish(held);
          else startGrace();
        });
        return;
      }
      if (child.pid && !windows) signal(-child.pid, "SIGKILL");
      startGrace();
    }, timeoutMs);
    child.stdout.on("data", (chunk) => onOutput(chunk.toString()));
    child.stderr.on("data", (chunk) => onOutput(chunk.toString()));
    child.once("error", (error) => end({ code: null, timedOut, error: message(error) }));
    child.once("close", (code) => end({ code, timedOut }));
  });
}

/**
 * Starts the hive on Windows the way `hive` (start-hive.ps1) does: PowerShell's `Start-Process` runs `cmd.exe /d /c
 * npm start -w packages/backend` hidden, its output in the two log files. Not Node's `detached`: that starts cmd.exe
 * with no console at all, and every console program under it (npm, node, the hive's own git) would then open a
 * visible console window of its own. A process Start-Process starts isn't in the helper's kill-on-close job either, so
 * it outlives the helper. The paths reach the script through the environment, so no quoting can break them.
 *
 * Start-Process hands every inheritable handle PowerShell holds to cmd.exe, so PowerShell runs with no pipes at all:
 * a pipe of ours would stay open in the hive for as long as it runs. It says the pid through its exit code instead
 * (Windows pids are multiples of 4, so 1 is free to mean failure), and puts why it failed in the hive's error log,
 * where the start's failure reads its lines from.
 */
const WINDOWS_START = [
  "$ErrorActionPreference = 'Stop'",
  "$dir = $env:HIVE_RESTART_DIR; $out = $env:HIVE_RESTART_OUT; $err = $env:HIVE_RESTART_ERR",
  "Remove-Item Env:HIVE_RESTART_DIR, Env:HIVE_RESTART_OUT, Env:HIVE_RESTART_ERR",
  "try {",
  `  $p = Start-Process -FilePath 'cmd.exe' -ArgumentList '/d', '/c', '${START_LINE}' -WorkingDirectory $dir ` +
    "-WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err -PassThru",
  "  exit $p.Id",
  "} catch {",
  "  try { Add-Content -LiteralPath $err -Value ('Start-Process failed: ' + $_.Exception.Message) } catch { }",
  "  exit 1",
  "}",
].join("\n");

function startWindows({ checkout, outFile, errFile, env }) {
  const encoded = Buffer.from(WINDOWS_START, "utf16le").toString("base64");
  return new Promise((done, fail) => {
    let child;
    try {
      child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], {
        windowsHide: true, stdio: "ignore",
        env: { ...env, HIVE_RESTART_DIR: checkout, HIVE_RESTART_OUT: outFile, HIVE_RESTART_ERR: errFile },
      });
    } catch (error) {
      fail(error);
      return;
    }
    const timer = setTimeout(() => {
      child.kill();
      fail(new Error("Start-Process didn't return within 60 s."));
    }, 60_000);
    child.once("error", (error) => {
      clearTimeout(timer);
      fail(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      if (!Number.isInteger(code) || code <= 1) {
        fail(new Error(`Start-Process failed (exit code ${code}).`));
        return;
      }
      // The exit code of a process this helper didn't start can't be read; that it ended is enough.
      done({ pid: code, exited: () => (pidAlive(code) ? null : { code: null }) });
    });
  });
}

/** Starts the hive elsewhere: npm in its own session and process group, its output in the two log files. */
async function startPosix({ checkout, outFile, errFile, env }) {
  const out = openSync(outFile, "a");
  const err = openSync(errFile, "a");
  let child;
  try {
    const [file, ...args] = START_LINE.split(" ");
    child = spawn(file, args, { cwd: checkout, env, detached: true, windowsHide: true, stdio: ["ignore", out, err] });
  } finally {
    closeSync(out);
    closeSync(err);
  }
  let exit = null;
  child.once("error", (error) => (exit = { code: null, error: message(error) }));
  child.once("exit", (code) => (exit = { code }));
  child.unref();
  if (!child.pid) {
    await new Promise((settled) => setImmediate(settled));
    throw new Error(exit?.error ?? "npm didn't start");
  }
  return { pid: child.pid, exited: () => exit };
}

/**
 * Everything the helper does to processes, ports and the network, and its limits. Tests replace parts of it, so they
 * run without npm and without ending real processes.
 */
export function defaultDeps(platform = process.platform) {
  const windows = platform === "win32";
  const endTree = makeTreeEnder();
  return {
    platform,
    limits: LIMITS,
    env: process.env,
    sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
    /** Whether a pid still runs. */
    alive: pidAlive,
    /** Ends the old hive's pid alone: never with /T, which would end this helper too, the old hive's child. */
    killPid: (pid) => (windows ? taskkill(["/F", "/PID", String(pid)]) : Promise.resolve(signal(pid, "SIGKILL"))),
    /**
     * Ends a process this helper started and everything under it, and says what to log. On Windows the tree ender ends
     * it, unless it has `ended`: its id may then belong to another program. Elsewhere its process group is signalled,
     * which can outlive its leader, so `ended` doesn't count there.
     */
    killTree: (pid, ended = false) => {
      if (!windows) return Promise.resolve(signal(-pid, "SIGKILL"));
      if (ended) {
        return Promise.resolve(`Process ${pid} has ended already, so the helper ends nothing: Windows may have given its id to another program.`);
      }
      return endTree([pid]);
    },
    portFree,
    health,
    /** Runs a command to its end: `{ code, timedOut, error }`. */
    run: (command, options) => runCommand(command, options, windows, endTree),
    /** Starts the hive, detached and hidden: `{ pid, exited() }`, `exited()` null while it runs. */
    start: (options) => (windows ? startWindows(options) : startPosix(options)),
    rename: renameSync,
    /**
     * Ends every TypeScript language server before an install, and resolves with lines for the log. Only on Windows:
     * elsewhere a folder moves while a process has a handle open inside it.
     */
    endLanguageServers: windows ? makeLanguageServerEnder() : async () => [],
    /** The processes that may hold these folders open, for a move that failed, as lines; only on Windows. */
    findHolders: windows ? makeHolderFinder() : async () => [],
  };
}

// ---------- The record, the log and the context ----------

/** Reads restart.json and checks the fields the helper needs. */
export function readRecord(path) {
  const record = JSON.parse(readFileSync(path, "utf8").replace(/^﻿/, ""));
  const problems = [];
  if (!record || typeof record !== "object") throw new Error(`${path} isn't a restart record.`);
  if (record.v !== 1) problems.push("its v isn't 1");
  for (const key of ["oldCommit", "newCommit", "checkout", "db", "log"]) {
    if (typeof record[key] !== "string" || !record[key]) problems.push(`${key} is missing`);
  }
  for (const key of ["port", "pid"]) {
    if (!Number.isInteger(record[key]) || record[key] <= 0) problems.push(`${key} isn't a number`);
  }
  if (typeof record.lockChanged !== "boolean") problems.push("lockChanged is missing");
  if (problems.length > 0) throw new Error(`${path} isn't a restart record: ${problems.join(", ")}.`);
  return record;
}

/** A log that never throws: a line that can't be written is lost, and the helper carries on. */
function makeLogger(file) {
  try {
    mkdirSync(dirname(file), { recursive: true });
  } catch {
    // appendFileSync below fails too, quietly
  }
  return (text) => {
    const at = new Date().toISOString();
    const lines = String(text).split(/\r?\n/).map((line) => `${at} ${line}`);
    try {
      appendFileSync(file, `${lines.join("\n")}\n`);
    } catch {
      // nowhere left to say it
    }
  };
}

/** Where the last log went, for a crash that escapes `runHelper`. */
let lastLog = null;

/**
 * Everything a step needs: the record, the paths beside hive.db, the dependencies, the log, and what the helper has
 * changed so far, which the rollback reads.
 */
export function createContext(recordPath, deps = defaultDeps()) {
  const path = resolve(recordPath);
  const dbDir = dirname(path);
  const record = readRecord(path);
  // The log the hive chose, unless it lies outside the database's folder, which the helper never writes outside.
  const logPath = isInside(resolve(record.log), dbDir)
    ? resolve(record.log)
    : join(dbDir, "logs", `restart-${launcherStamp(new Date())}.log`);
  const log = makeLogger(logPath);
  lastLog = log;
  const checkout = resolve(record.checkout);
  return {
    recordPath: path,
    dbDir,
    record,
    checkout,
    frontend: join(checkout, "packages", "frontend"),
    restartDir: join(dbDir, "restart"),
    logsDir: join(dbDir, "logs"),
    stampPath: join(dbDir, "installed-package-lock.sha256"),
    logPath,
    log,
    deps,
    limits: deps.limits ?? LIMITS,
    /** The step under way, for an error that names none. */
    step: "stop",
    /** Each step's last output lines. */
    output: {},
    state: {
      /** Which of hive.db, -wal and -shm were copied, once all of them are; null before. */
      db: null,
      /** The folders whose node_modules was moved to node_modules-prev. */
      moved: [],
      /** The install has started, so a node_modules that wasn't there before is the failed install's. */
      installRan: false,
      /** dist went to dist-prev, and dist-next became dist. */
      distMoved: false,
      distSwapped: false,
      /** What the helper started and hasn't ended: `{ pid, exited() }`. */
      started: null,
    },
  };
}

const rel = (ctx, path) => relative(ctx.checkout, path) || path;

async function waitUntil(ctx, condition, ms) {
  const deadline = Date.now() + Math.max(0, ms);
  for (;;) {
    if (await condition()) return true;
    const left = deadline - Date.now();
    if (left <= 0) return false;
    await ctx.deps.sleep(Math.min(POLL_MS, left));
  }
}

/**
 * Runs one command of a step, its output in the log and in the step's last lines. Throws a StepFailure for `step` when
 * it fails, can't run or runs past `timeoutMs`; returns this command's own output lines.
 */
async function runStep(ctx, step, command, cwd, timeoutMs) {
  ctx.step = step;
  const lines = (ctx.output[step] ??= []);
  const own = [];
  ctx.log(`$ ${command.display}   (in ${cwd}, up to ${duration(timeoutMs)})`);
  let pending = "";
  const take = (raw) => {
    const line = stripAnsi(raw).trimEnd();
    if (!line.trim()) return;
    lines.push(line);
    if (lines.length > OUTPUT_LINES) lines.shift();
    own.push(line);
    ctx.log(`  | ${line}`);
  };
  const onOutput = (text) => {
    pending += text;
    const parts = pending.split(/\r\n|\n|\r/);
    pending = parts.pop() ?? "";
    for (const part of parts) take(part);
  };
  // The tree ender's words go to the log only, never into the step's lines, which become the outcome the page shows.
  const log = (line) => ctx.log(`  | ${line}`);
  const result = await ctx.deps.run(command, { cwd, timeoutMs, onOutput, env: ctx.deps.env, log });
  if (pending) take(pending);
  if (result.timedOut) throw new StepFailure(step, withLine(lines, `${command.display} didn't finish within ${duration(timeoutMs)}.`));
  if (result.error) throw new StepFailure(step, withLine(lines, `${command.display} couldn't run: ${result.error}`));
  if (result.code !== 0) {
    const how = result.code === null || result.code === undefined ? "was ended before it finished" : `failed with exit code ${result.code}`;
    throw new StepFailure(step, withLine(lines, `${command.display} ${how}.`));
  }
  ctx.log(`${command.display} finished.`);
  return own;
}

// ---------- 1. Stop ----------

/**
 * Waits for the old hive's pid to end, ends that pid alone by force when it doesn't, then waits for its port to be
 * free. The force and the port share the port's limit.
 */
export async function stopOld(ctx) {
  ctx.step = "stop";
  const { pid, port } = ctx.record;
  const { deps, limits } = ctx;
  ctx.log(`Waiting up to ${duration(limits.pidWaitMs)} for the old hive (process ${pid}) to end.`);
  const ended = await waitUntil(ctx, () => !deps.alive(pid), limits.pidWaitMs);
  const deadline = Date.now() + limits.portWaitMs;
  if (ended) {
    ctx.log(`The old hive (process ${pid}) has ended.`);
  } else {
    ctx.log(`Process ${pid} still runs after ${duration(limits.pidWaitMs)}, so the helper ends it, and only it, by force.`);
    const said = await deps.killPid(pid);
    if (said) ctx.log(`  | ${said}`);
    if (!(await waitUntil(ctx, () => !deps.alive(pid), deadline - Date.now()))) {
      throw new StepFailure("stop", [`The old hive (process ${pid}) didn't end, even by force.`]);
    }
    ctx.log(`Process ${pid} has ended.`);
  }
  ctx.log(`Waiting for port ${port} on 127.0.0.1 to be free.`);
  if (!(await waitUntil(ctx, () => deps.portFree(port), deadline - Date.now()))) {
    throw new StepFailure("stop", [`Port ${port} on 127.0.0.1 is still taken ${duration(limits.portWaitMs)} after the old hive ended.`]);
  }
  ctx.log(`Port ${port} is free.`);
}

// ---------- 2. The database ----------

const dbCopy = (ctx, suffix) => join(ctx.restartDir, `${basename(ctx.record.db)}${suffix}`);

/** Copies hive.db, and its -wal and -shm when they exist, into restart/ beside it, remembering which existed. */
export function copyDatabase(ctx) {
  ctx.step = "start";
  mkdirSync(ctx.restartDir, { recursive: true });
  const had = {};
  for (const suffix of DB_SUFFIXES) {
    const live = `${ctx.record.db}${suffix}`;
    const copy = dbCopy(ctx, suffix);
    try {
      // A copy an earlier restart left behind would otherwise pass for this one's.
      retrying(() => rmSync(copy, { force: true }));
      had[suffix] = existsSync(live);
      if (had[suffix]) retrying(() => copyFileSync(live, copy));
    } catch (error) {
      throw new StepFailure("start", [`Couldn't copy ${live} before starting: ${message(error)}`]);
    }
  }
  ctx.state.db = had;
  const copied = DB_SUFFIXES.filter((suffix) => had[suffix]).map((suffix) => `${basename(ctx.record.db)}${suffix}`);
  ctx.log(`Copied ${copied.join(", ") || "nothing (there's no database yet)"} to ${ctx.restartDir}.`);
}

/** Puts the copies back, and removes a -wal or -shm the copy didn't have, so the failed version's writes are gone. */
export function restoreDatabase(ctx) {
  const had = ctx.state.db;
  if (!had) return;
  for (const suffix of DB_SUFFIXES) {
    const live = `${ctx.record.db}${suffix}`;
    if (had[suffix]) retrying(() => copyFileSync(dbCopy(ctx, suffix), live));
    else retrying(() => rmSync(live, { force: true }));
  }
  ctx.log(`Put the database back as it was before the restart.`);
}

function removeDatabaseCopies(ctx) {
  for (const suffix of DB_SUFFIXES) {
    try {
      retrying(() => rmSync(dbCopy(ctx, suffix), { force: true }));
    } catch (error) {
      ctx.log(`Couldn't remove ${dbCopy(ctx, suffix)}: ${message(error)}`);
    }
  }
  ctx.state.db = null;
}

// ---------- 3. Install, typecheck and build, when package-lock.json changed ----------

/** The checkout's root, then each folder in packages/, in name order: the places a node_modules can be. */
function moduleHomes(checkout) {
  let names = [];
  try {
    names = readdirSync(join(checkout, "packages"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    // no packages folder
  }
  return [checkout, ...names.map((name) => join(checkout, "packages", name))];
}

/**
 * Moves every node_modules in the checkout aside to a sibling node_modules-prev. A rename that fails throws at once,
 * as `install`, with the folder it couldn't move as the failure's `moving`; the rollback puts back the ones already
 * moved.
 */
export function moveModulesAside(ctx) {
  ctx.step = "install";
  for (const home of moduleHomes(ctx.checkout)) {
    const live = join(home, "node_modules");
    const prev = join(home, "node_modules-prev");
    if (!existsSync(live)) continue;
    try {
      if (existsSync(prev)) {
        ctx.log(`Removing ${rel(ctx, prev)}, left by an earlier restart.`);
        remove(prev);
      }
      retrying(() => ctx.deps.rename(live, prev));
    } catch (error) {
      const failure = new StepFailure("install", [`Couldn't move ${rel(ctx, live)} aside to node_modules-prev: ${message(error)}`]);
      failure.moving = live;
      throw failure;
    }
    ctx.state.moved.push(home);
    ctx.log(`Moved ${rel(ctx, live)} to node_modules-prev.`);
  }
}

/**
 * Moves each node_modules-prev back, removing what the failed install left in its place and any node_modules it made
 * where there was none. Then the stamp says the old lock is installed, so going back needs no install; when a folder
 * can't be put back, the stamp is removed instead, so `hive` installs. Returns what it couldn't do.
 */
export function restoreModules(ctx) {
  const problems = [];
  // Only what the helper changed is put back: a stop that failed has moved nothing and left the stamp alone.
  const touched = ctx.state.installRan || ctx.state.moved.length > 0;
  if (ctx.state.installRan) {
    for (const home of moduleHomes(ctx.checkout)) {
      const live = join(home, "node_modules");
      if (ctx.state.moved.includes(home) || !existsSync(live)) continue;
      try {
        remove(live);
        ctx.log(`Removed ${rel(ctx, live)}, which the failed install made.`);
      } catch (error) {
        problems.push(`Couldn't remove ${rel(ctx, live)}: ${message(error)}`);
      }
    }
  }
  const left = [];
  for (const home of [...ctx.state.moved].reverse()) {
    const live = join(home, "node_modules");
    const prev = join(home, "node_modules-prev");
    try {
      if (existsSync(live)) remove(live);
      retrying(() => ctx.deps.rename(prev, live));
      ctx.log(`Moved ${rel(ctx, prev)} back to node_modules.`);
    } catch (error) {
      left.push(home);
      problems.push(`Couldn't move ${rel(ctx, prev)} back: ${message(error)}`);
    }
  }
  ctx.state.moved = left;
  if (ctx.record.lockChanged && touched) {
    try {
      if (problems.length === 0 && ctx.record.oldLockHash) {
        writeFileSync(ctx.stampPath, String(ctx.record.oldLockHash).toUpperCase(), "ascii");
        ctx.log(`Wrote the old lock's hash to ${ctx.stampPath}.`);
      } else if (problems.length > 0) {
        rmSync(ctx.stampPath, { force: true });
      }
    } catch (error) {
      problems.push(`Couldn't write ${ctx.stampPath}: ${message(error)}`);
    }
  }
  for (const problem of problems) ctx.log(problem);
  return problems;
}

/**
 * Ends the TypeScript language servers, moves node_modules aside, removes the launcher's stamp, installs, and only
 * after a good install writes the new lock's hash to the stamp, as `hive` does. A move that fails ends the servers
 * once more and tries the move again, since an editor starts its server again as soon as it ends; a second failure
 * names what may still hold the folder, in the log and before the failure's own line.
 */
export async function install(ctx) {
  ctx.step = "install";
  for (const line of await ctx.deps.endLanguageServers()) ctx.log(line);
  try {
    try {
      moveModulesAside(ctx);
    } catch (first) {
      if (!first || !first.moving) throw first;
      // the folders already moved stay in ctx.state.moved, and the second pass skips them: their node_modules is gone
      ctx.log(`${first.output.at(-1) ?? ""} Ending the TypeScript language servers again, then trying once more.`);
      for (const line of await ctx.deps.endLanguageServers()) ctx.log(line);
      moveModulesAside(ctx);
    }
  } catch (error) {
    if (!error || !error.moving) throw error;
    const held = await ctx.deps.findHolders([error.moving]);
    for (const line of held) ctx.log(line);
    throw new StepFailure("install", [...held, ...error.output]);
  }
  try {
    rmSync(ctx.stampPath, { force: true });
  } catch (error) {
    throw new StepFailure("install", [`Couldn't remove ${ctx.stampPath}: ${message(error)}`]);
  }
  ctx.log(`Removed ${ctx.stampPath} before the install.`);
  ctx.state.installRan = true;
  for (const command of installCommands(ctx.deps.platform)) {
    await runStep(ctx, "install", command, ctx.checkout, ctx.limits.installMs);
  }
  try {
    writeFileSync(ctx.stampPath, lockHash(join(ctx.checkout, "package-lock.json")), "ascii");
  } catch (error) {
    throw new StepFailure("install", [`Couldn't write ${ctx.stampPath}: ${message(error)}`]);
  }
  ctx.log(`Wrote the new lock's hash to ${ctx.stampPath}.`);
}

/** `npm run typecheck` in the checkout, against the new node_modules. */
export async function typecheck(ctx) {
  await runStep(ctx, "typecheck", shellCommand(ctx.deps.platform, "npm run typecheck", "typecheck"), ctx.checkout, ctx.limits.typecheckMs);
}

/** The page built into packages/frontend/dist-next, beside the live dist, within the build's limit. */
export async function buildPage(ctx) {
  const deadline = Date.now() + ctx.limits.buildMs;
  await runStep(ctx, "build", nodeCommand("scripts/gen-version.mjs", "gen-version"), ctx.checkout, ctx.limits.buildMs);
  const vite = shellCommand(ctx.deps.platform, "npx vite build --outDir dist-next --emptyOutDir", "vite build");
  await runStep(ctx, "build", vite, ctx.frontend, Math.max(1, deadline - Date.now()));
}

// ---------- 4. The page ----------

/** Moves dist to dist-prev and dist-next to dist. Without a dist-next, dist stays as it is. */
export function swapDist(ctx) {
  ctx.step = "build";
  const dist = join(ctx.frontend, "dist");
  const prev = join(ctx.frontend, "dist-prev");
  const next = join(ctx.frontend, "dist-next");
  if (!existsSync(next)) {
    ctx.log("There's no dist-next, so the page stays as it is.");
    return;
  }
  try {
    if (existsSync(prev)) remove(prev);
    if (existsSync(dist)) {
      retrying(() => ctx.deps.rename(dist, prev));
      ctx.state.distMoved = true;
    }
    retrying(() => ctx.deps.rename(next, dist));
    ctx.state.distSwapped = true;
  } catch (error) {
    throw new StepFailure("build", [`Couldn't put the new page in place: ${message(error)}`]);
  }
  ctx.log("Moved dist to dist-prev and dist-next to dist.");
}

/** Puts the old page back: dist-prev becomes dist again. A dist-next built for the failed version is removed. */
export function restoreDist(ctx) {
  const dist = join(ctx.frontend, "dist");
  const prev = join(ctx.frontend, "dist-prev");
  const next = join(ctx.frontend, "dist-next");
  if (ctx.state.distMoved) {
    if (existsSync(dist)) remove(dist);
    retrying(() => ctx.deps.rename(prev, dist));
    ctx.log("Moved dist-prev back to dist.");
  } else if (ctx.state.distSwapped) {
    remove(dist);
    ctx.log("Removed the new page; there was no page before it.");
  }
  ctx.state.distMoved = false;
  ctx.state.distSwapped = false;
  if (existsSync(next)) {
    remove(next);
    ctx.log("Removed dist-next.");
  }
}

// ---------- 5 and 6. Start, and wait for it to answer ----------

/** Writes the record again with `outcome`, whole, since the version it starts may have deleted it already. */
export function writeOutcome(ctx, result, failedStep = null, output = []) {
  const outcome = {
    result, failedStep, output: output.slice(-OUTPUT_LINES), log: ctx.logPath, at: new Date().toISOString(),
  };
  const tmp = `${ctx.recordPath}.tmp`;
  try {
    writeFileSync(tmp, `${JSON.stringify({ ...ctx.record, outcome }, null, 2)}\n`);
    retrying(() => renameSync(tmp, ctx.recordPath));
    ctx.log(`Wrote the outcome to ${ctx.recordPath}: ${result}${failedStep ? `, ${failedStep} failed` : ""}.`);
  } catch (error) {
    ctx.log(`Couldn't write the outcome to ${ctx.recordPath}: ${message(error)}`);
  }
}

/** Log files named as the launcher names them, waiting out a second whose names an earlier start took. */
async function hiveLogFiles(ctx) {
  mkdirSync(ctx.logsDir, { recursive: true });
  for (let attempt = 0; ; attempt++) {
    const stamp = launcherStamp(new Date());
    const outFile = join(ctx.logsDir, `hive-${stamp}.log`);
    const errFile = join(ctx.logsDir, `hive-${stamp}.err.log`);
    if ((!existsSync(outFile) && !existsSync(errFile)) || attempt >= 8) return { outFile, errFile };
    await ctx.deps.sleep(250);
  }
}

/** The started hive's last lines: its error log, or its output when the error log is empty. */
function logTail(outFile, errFile) {
  const read = (file) => {
    try {
      return readFileSync(file, "utf8").split(/\r?\n/).map((line) => stripAnsi(line).trimEnd()).filter((line) => line.trim());
    } catch {
      return [];
    }
  };
  const err = read(errFile);
  return (err.length > 0 ? err : read(outFile)).slice(-(OUTPUT_LINES - 1));
}

/**
 * Starts the hive as `hive` does and waits for GET /api/health to answer. Throws `start` when it can't be started or
 * ends first, and `health` when it never answers.
 */
export async function startAndWait(ctx, which) {
  ctx.step = "start";
  const { port } = ctx.record;
  const { outFile, errFile } = await hiveLogFiles(ctx);
  ctx.log(`Starting the ${which} version: ${START_LINE}, in ${ctx.checkout}. Its output goes to ${outFile} and ${errFile}.`);
  let started;
  try {
    started = await ctx.deps.start({ checkout: ctx.checkout, outFile, errFile, env: ctx.deps.env });
  } catch (error) {
    throw new StepFailure("start", withLine(logTail(outFile, errFile), `${START_LINE} couldn't be started: ${message(error)}`));
  }
  ctx.state.started = started;
  ctx.log(`Started process ${started.pid}. Waiting up to ${duration(ctx.limits.healthMs)} for GET http://127.0.0.1:${port}/api/health.`);
  const deadline = Date.now() + ctx.limits.healthMs;
  for (;;) {
    if (await ctx.deps.health(port)) {
      ctx.log(`The ${which} version answers on port ${port}.`);
      return;
    }
    const exit = started.exited();
    if (exit) {
      const code = exit.code === null || exit.code === undefined ? "" : ` with exit code ${exit.code}`;
      throw new StepFailure("start", withLine(logTail(outFile, errFile), `It ended${code} before GET /api/health answered.`));
    }
    const left = deadline - Date.now();
    if (left <= 0) {
      throw new StepFailure("health", withLine(logTail(outFile, errFile), `GET /api/health didn't answer within ${duration(ctx.limits.healthMs)}.`));
    }
    await ctx.deps.sleep(Math.min(2 * POLL_MS, left));
  }
}

/** Ends what the helper started, with everything under it, and waits for the port to be free again. */
export async function endStarted(ctx) {
  const started = ctx.state.started;
  if (!started) return;
  ctx.state.started = null;
  ctx.log(`Ending process ${started.pid}, which the helper started, and everything under it.`);
  const said = await ctx.deps.killTree(started.pid, started.exited() !== null);
  if (said) ctx.log(`  | ${said}`);
  if (!(await waitUntil(ctx, () => ctx.deps.portFree(ctx.record.port), ctx.limits.portWaitMs))) {
    ctx.log(`Port ${ctx.record.port} is still taken.`);
  }
}

// ---------- Going back ----------

/** Puts main back on the old commit with `git reset --keep`, when it isn't there already. True when it is. */
async function gitBack(ctx) {
  const old = ctx.record.oldCommit;
  try {
    const head = (await runStep(ctx, "git", { name: "git", display: "git rev-parse HEAD", file: "git", args: ["rev-parse", "HEAD"] }, ctx.checkout, 60_000)).at(-1);
    if (head === old) {
      ctx.log(`main is on ${old} already.`);
      return true;
    }
    await runStep(ctx, "git", { name: "git", display: `git reset --keep ${old}`, file: "git", args: ["reset", "--keep", old] }, ctx.checkout, 60_000);
    ctx.log(`main is back on ${old}.`);
    return true;
  } catch (error) {
    ctx.log(`Couldn't put main back on ${old}: ${message(error)}`);
    return false;
  }
}

/** The commands that start the hive by hand, in the checkout, for the log. */
function logByHand(ctx, onOld) {
  const lines = [`The hive is down. Start it by hand, in ${ctx.checkout}:`];
  if (!onOld) lines.push(`  git reset --keep ${ctx.record.oldCommit}`);
  if (ctx.state.moved.length > 0) {
    for (const home of ctx.state.moved) lines.push(`  move ${rel(ctx, join(home, "node_modules-prev"))} back to node_modules`);
  }
  if (ctx.record.lockChanged && (ctx.state.moved.length > 0 || !existsSync(ctx.stampPath))) {
    for (const command of installCommands(ctx.deps.platform)) lines.push(`  ${command.display}`);
  }
  lines.push(`  ${START_LINE}`);
  lines.push(`${ctx.recordPath} and this log stay for the next start.`);
  ctx.log(lines.join("\n"));
}

/**
 * After a failed step: ends what the helper started, puts back the database, node_modules and the stamp, the page and
 * main, writes the outcome, then starts the old version and waits for it. A failed stop starts nothing, since the old
 * hive may still hold its port. Returns the exit code.
 */
export async function rollBack(ctx, failure) {
  const { step, output } = failure;
  ctx.log(`Step ${step} failed: ${output.at(-1) ?? ""}`);
  ctx.log(`Going back to ${ctx.record.oldCommit}.`);
  const attempt = (what, fn) => {
    try {
      fn();
    } catch (error) {
      ctx.log(`Couldn't put back ${what}: ${message(error)}`);
    }
  };
  await endStarted(ctx);
  attempt("the database", () => restoreDatabase(ctx));
  attempt("node_modules", () => restoreModules(ctx));
  attempt("the page", () => restoreDist(ctx));
  const onOld = await gitBack(ctx);
  if (step === "stop" || !onOld) {
    writeOutcome(ctx, "down", step, output);
    logByHand(ctx, onOld);
    return EXIT.down;
  }
  writeOutcome(ctx, "rolled-back", step, output);
  try {
    await startAndWait(ctx, "old");
  } catch (error) {
    const again = asFailure(error, "start");
    ctx.log(`The old version didn't start either: ${again.output.at(-1) ?? ""}`);
    await endStarted(ctx);
    writeOutcome(ctx, "down", step, output);
    logByHand(ctx, true);
    return EXIT.down;
  }
  removeDatabaseCopies(ctx);
  ctx.log(`The old version, ${ctx.record.oldCommit}, runs again.`);
  return EXIT.rolledBack;
}

/** After the new version answers: node_modules-prev and the database copies go. dist-prev stays. */
export function cleanUp(ctx) {
  for (const home of ctx.state.moved) {
    const prev = join(home, "node_modules-prev");
    try {
      remove(prev);
      ctx.log(`Removed ${rel(ctx, prev)}.`);
    } catch (error) {
      ctx.log(`Couldn't remove ${rel(ctx, prev)}: ${message(error)}`);
    }
  }
  ctx.state.moved = [];
  removeDatabaseCopies(ctx);
}

// ---------- The whole run ----------

/** The helper's whole run, from the record at `recordPath`. Returns the exit code (`EXIT`). */
export async function runHelper(recordPath, deps = defaultDeps()) {
  let ctx;
  try {
    ctx = createContext(recordPath, deps);
  } catch (error) {
    const path = resolve(recordPath);
    const log = makeLogger(join(dirname(path), "logs", `restart-${launcherStamp(new Date())}.log`));
    lastLog = log;
    log(`Restart helper (process ${process.pid}) couldn't read ${path}: ${message(error)}`);
    log("Nothing was stopped, changed or started. Start the hive by hand: npm start -w packages/backend, in its checkout.");
    return EXIT.down;
  }
  const { record } = ctx;
  ctx.log(`Restart helper (process ${process.pid}) read ${ctx.recordPath}.`);
  ctx.log(
    `From ${record.oldCommit} to ${record.newCommit}${record.oldCommit === record.newCommit ? " (a plain restart)" : ""}. ` +
      `The old hive is process ${record.pid} on port ${record.port}. ` +
      (record.lockChanged ? "package-lock.json changed, so it installs first." : "No install."),
  );

  try {
    await stopOld(ctx);
  } catch (error) {
    return rollBack(ctx, asFailure(error, "stop"));
  }

  try {
    copyDatabase(ctx);
    if (record.lockChanged) {
      await install(ctx);
      await typecheck(ctx);
      await buildPage(ctx);
    }
    swapDist(ctx);
  } catch (error) {
    return rollBack(ctx, asFailure(error, ctx.step));
  }

  // Before anything starts: the new version reads and deletes restart.json as it starts, maybe before it answers.
  writeOutcome(ctx, "started");
  try {
    await startAndWait(ctx, "new");
  } catch (error) {
    return rollBack(ctx, asFailure(error, "start"));
  }
  cleanUp(ctx);
  ctx.log(`Done: ${record.newCommit} runs.`);
  return EXIT.started;
}

/** Run as a script: `node restart-hive.mjs <restart.json>`. */
export async function main(argv = process.argv) {
  const recordPath = argv[2];
  if (!recordPath) {
    process.stderr.write("Usage: node restart-hive.mjs <path to restart.json>\n");
    return EXIT.down;
  }
  return runHelper(recordPath);
}

/** Whether this file is the script node runs, not a module a test imports. Compared as real paths, as Node loads it. */
function isScript() {
  const argv1 = process.argv[1];
  if (!argv1) return false;
  const real = (path) => {
    try {
      return realpathSync(path);
    } catch {
      return resolve(path);
    }
  };
  const self = real(fileURLToPath(import.meta.url));
  const run = real(resolve(argv1));
  return process.platform === "win32" ? self.toLowerCase() === run.toLowerCase() : self === run;
}

if (isScript()) {
  // `git`, `node` and `npm` come from PATH, never from the checkout they run in (packages/backend/src/plainNames.ts).
  process.env.NoDefaultCurrentDirectoryInExePath = "1";
  const crash = (what, error) => {
    const text = `Restart helper: ${what}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`;
    if (lastLog) lastLog(text);
    else process.stderr.write(`${text}\n`);
    process.exit(3);
  };
  process.on("unhandledRejection", (reason) => crash("unhandled rejection", reason));
  main().then(
    (code) => process.exit(code),
    (error) => crash("it failed", error),
  );
}
