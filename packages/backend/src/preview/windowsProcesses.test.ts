// The Windows folder reader on real processes (docs/specs/2026-12-02-stop-stray-listeners-on-windows-by-their.md).
// Each test runs on Windows only; ports.windows.test.ts covers the same code as pure functions on every platform.
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, type TestContext } from "vitest";
import { folderInside, lsofPorts, windowsStartedInside } from "./ports";
import {
  encodeCommand, firstError, makeProcessReader, parseProcessReport, PLAIN_SCRIPT, processScript, type WinProcess,
} from "./windowsProcesses";
import { acceptsConnections, freePorts, removeTemp, waitForAsync } from "../testing";

const NOT_WINDOWS = process.platform !== "win32";
const WINDOWS_ONLY = "reads real Windows processes";
/** The 32-bit PowerShell that ships with every 64-bit Windows. */
const POWERSHELL_32 = "C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe";

const run = promisify(execFile);

// What the Constrained Language Mode tests' PowerShell returned, for their messages and a file of their own
// (docs/changelog/2026-12-21-tests-beside-three-suites.md). One failed at 2.1 s in a landing, and Ship's output cut
// the error, so a failure says what PowerShell returned, and writes it to a file that Ship can't drop.

/** Where a failed Constrained Language Mode test writes what each PowerShell call returned. Nothing removes these. */
const POWERSHELL_FAILURES = join(tmpdir(), "hive-powershell-failures");
const POWERSHELL_OPTIONS = { windowsHide: true, maxBuffer: 64 * 1024 * 1024 };

/** What one PowerShell call returned. */
interface Returned {
  call: string;
  /** The exit code, or why there is none, such as `ENOENT`. */
  code: number | string | null;
  stderr: string;
  stdout: string;
}

/** One line for an `expect`'s message, at most 600 characters: the exit code, stdout's length and the first error. */
const message = ({ code, stderr, stdout }: Returned) =>
  `PowerShell exited with code ${code}, wrote ${stdout.length} characters to stdout, and its first error line was: ${
    firstError(stderr) || "none"}`.slice(0, 600);

/**
 * Runs PowerShell, keeps what it returned in `calls`, and gives it. An exit other than 0 throws with the code and the
 * first error line, never the command line: it holds the whole script in base64.
 */
async function powershell(call: string, args: string[], calls: Returned[]): Promise<Returned> {
  try {
    const { stdout, stderr } = await run("powershell", args, POWERSHELL_OPTIONS);
    calls.push({ call, code: 0, stderr, stdout });
  } catch (error) {
    const e = error as { code?: unknown; stderr?: unknown; stdout?: unknown };
    const code = typeof e.code === "number" || typeof e.code === "string" ? e.code : null;
    const text = (value: unknown) => (typeof value === "string" ? value : "");
    calls.push({ call, code, stderr: text(e.stderr), stdout: text(e.stdout) });
    throw new Error(`${call}: ${message(calls.at(-1)!)}`);
  }
  return calls.at(-1)!;
}

/** A call's stdout as JSON; when it isn't JSON, an Error that says what PowerShell returned. */
function parsed(returned: Returned): unknown {
  try {
    return JSON.parse(returned.stdout);
  } catch {
    throw new Error(`${returned.call}'s stdout isn't JSON: ${message(returned)}`);
  }
}

/** The calls of this test, which a failure writes to a file in POWERSHELL_FAILURES: Ship can drop the message. */
function keptOnFailure({ onTestFailed, task }: TestContext): Returned[] {
  const calls: Returned[] = [];
  onTestFailed(() => {
    const at = new Date().toISOString();
    mkdirSync(POWERSHELL_FAILURES, { recursive: true });
    const name = `${at.replace(/[:.]/g, "-")}-${task.name.replace(/[^\w]+/g, "-").slice(0, 80)}.txt`;
    const failure = task.result?.errors?.[0]?.message ?? "no message";
    const text = [`${task.name}\nFailed at ${at}: ${failure}\nPowerShell calls: ${calls.length}`, ...calls.map((c) =>
      `== ${c.call}: exit code ${c.code}\n-- stderr --\n${c.stderr}\n-- stdout --\n${c.stdout}`)].join("\n\n");
    writeFileSync(join(POWERSHELL_FAILURES, name), `${text}\n`);
  });
  return calls;
}

describe("the Windows folder reader", () => {
  const folders: string[] = [];
  const children: ChildProcess[] = [];
  const folder = () => {
    const f = mkdtempSync(join(tmpdir(), "hive-cwd-"));
    folders.push(f);
    return f;
  };
  const started = (child: ChildProcess) => {
    children.push(child);
    return new Promise<number>((resolve, reject) => {
      child.once("spawn", () => resolve(child.pid!));
      child.once("error", reject);
    });
  };
  afterEach(async () => {
    // A process holds its working folder open, so each one is gone before its folder is deleted.
    await Promise.all(children.map((c) => new Promise<void>((resolve) => {
      if (c.exitCode !== null || c.signalCode !== null) return resolve();
      const timer = setTimeout(resolve, 5_000);
      c.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      c.kill("SIGKILL");
    })));
    for (const f of folders) removeTemp(f);
    children.length = 0;
    folders.length = 0;
  });

  it("reads a 64-bit node process's working folder, and none for System", async ({ skip }) => {
    skip(NOT_WINDOWS, WINDOWS_ONLY);
    const dir = folder();
    const pid = await started(spawn(process.execPath, ["-e", "setInterval(() => {}, 1e6)"], { cwd: dir, stdio: "ignore" }));

    const report = await makeProcessReader({ log: () => {} })([pid, 4]);
    expect(report.reader).toBeNull();
    const read = report.folders.get(pid);
    expect(read).toMatch(/\\$/);
    expect(await realpath(read!)).toBe(realpathSync(dir));
    expect(report.folders.get(4)).toBeNull();
    expect(report.processes.get(pid)?.ParentProcessId).toBe(process.pid);
  }, 60_000);

  it("stops a 32-bit PowerShell listener by its folder alone, through the WOW64 branch", async ({ skip }) => {
    skip(NOT_WINDOWS, WINDOWS_ONLY);
    skip(!existsSync(POWERSHELL_32), "this Windows has no 32-bit PowerShell");
    const dir = folder();
    const [port] = await freePorts(1);
    const listen = `$l = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, ${port}); $l.Start(); Start-Sleep 600`;
    const pid = await started(spawn(POWERSHELL_32, ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodeCommand(listen)], {
      cwd: dir, stdio: "ignore", windowsHide: true,
    }));
    await waitForAsync(() => acceptsConnections(port), 20_000);

    // Its command line names no path and its parent is this test, so the folder is the only thing that matches.
    const real = realpathSync(dir);
    const report = await makeProcessReader({ log: () => {} })([pid]);
    expect(windowsStartedInside(pid, real, report.processes)).toBe(false);
    expect(folderInside(report.folders.get(pid) ?? null, real)).toBe(true);

    const stopped = await lsofPorts.stopListeners([port], dir);
    expect(stopped).toEqual([{ port, pid }]);
    await waitForAsync(async () => !(await acceptsConnections(port)));
  }, 60_000);

  it("still lists the processes in Constrained Language Mode, with no folders and the reason", async (context) => {
    context.skip(NOT_WINDOWS, WINDOWS_ONLY);
    const calls = keptOnFailure(context);
    const script = `$ExecutionContext.SessionState.LanguageMode = 'ConstrainedLanguage'\n${processScript([process.pid])}`;
    const combined = await powershell("The combined call",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodeCommand(script)], calls);
    const report = parseProcessReport(combined.stdout);
    expect(report, message(combined)).not.toBeNull();
    expect(report!.processes.get(process.pid)?.ProcessId, message(combined)).toBe(process.pid);
    expect(report!.folders.get(process.pid), message(combined)).toBeNull();
    expect(report!.reader, message(combined)).toEqual(expect.any(String));
  }, 60_000);

  it("keeps a command line's “ ” and ø in Constrained Language Mode, in both calls", async (context) => {
    context.skip(NOT_WINDOWS, WINDOWS_ONLY);
    const calls = keptOnFailure(context);
    const said = "say “hello” sø";
    const pid = await started(spawn(process.execPath, ["-e", "setInterval(() => {}, 1e6)", said], { stdio: "ignore" }));
    const constrained = "$ExecutionContext.SessionState.LanguageMode = 'ConstrainedLanguage'";

    // Both calls run before the first expect, so a failure's file holds what each returned.
    const combined = await powershell("The combined call", ["-NoProfile", "-NonInteractive", "-EncodedCommand",
      encodeCommand(`${constrained}\n${processScript([pid])}`)], calls);
    // The fallback call, as makeProcessReader makes it.
    const plain = await powershell("The plain call",
      ["-NoProfile", "-NonInteractive", "-Command", `${constrained}; ${PLAIN_SCRIPT}`], calls);

    const report = parseProcessReport(combined.stdout);
    expect(report, message(combined)).not.toBeNull();
    const line = report!.processes.get(pid)?.CommandLine;
    expect(line, message(combined)).toContain(said);
    expect(report!.folders.get(pid), message(combined)).toBeNull();
    expect(report!.reader, message(combined)).toEqual(expect.any(String));

    const rows = parsed(plain) as WinProcess[];
    expect(rows.find((row) => row.ProcessId === pid)?.CommandLine, message(plain)).toBe(line);
  }, 60_000);

  it("reads the list again after a read that reports an error, in Constrained Language Mode, in both calls", async (context) => {
    context.skip(NOT_WINDOWS, WINDOWS_ONLY);
    const calls = keptOnFailure(context);
    const constrained = "$ExecutionContext.SessionState.LanguageMode = 'ConstrainedLanguage'";
    // A Get-CimInstance whose first read writes an error and lists nothing, as a short read under load does; later reads
    // are the real one. It takes -ErrorVariable, as a cmdlet does, and holds no double quote, for -Command.
    const failsOnce = "$global:listReads = 0; function Get-CimInstance { [CmdletBinding()] param([Parameter(Position = 0)] $ClassName)"
      + " $global:listReads++; if ($global:listReads -eq 1) { Write-Error 'The first read of the list failed' }"
      + " else { CimCmdlets\\Get-CimInstance $ClassName } }";

    const combined = await powershell("The combined call", ["-NoProfile", "-NonInteractive", "-EncodedCommand",
      encodeCommand(`${constrained}\n${failsOnce}\n${processScript([process.pid])}`)], calls);
    const plain = await powershell("The plain call",
      ["-NoProfile", "-NonInteractive", "-Command", `${constrained}; ${failsOnce}; ${PLAIN_SCRIPT}`], calls);

    expect(parseProcessReport(combined.stdout)?.processes.get(process.pid)?.ProcessId, message(combined)).toBe(process.pid);
    expect(firstError(combined.stderr), message(combined)).toContain("The first read of the list failed");
    const rows = parsed(plain) as WinProcess[];
    expect(rows.find((row) => row.ProcessId === process.pid)?.ProcessId, message(plain)).toBe(process.pid);
    expect(firstError(plain.stderr), message(plain)).toContain("The first read of the list failed");
  }, 60_000);
});
