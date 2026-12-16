// The Windows folder reader on real processes (docs/specs/2026-12-02-stop-stray-listeners-on-windows-by-their.md).
// Each test runs on Windows only; ports.windows.test.ts covers the same code as pure functions on every platform.
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { folderInside, lsofPorts, windowsStartedInside } from "./ports";
import {
  encodeCommand, makeProcessReader, parseProcessReport, PLAIN_SCRIPT, processScript, type WinProcess,
} from "./windowsProcesses";
import { acceptsConnections, freePorts, removeTemp, waitForAsync } from "../testing";

const NOT_WINDOWS = process.platform !== "win32";
const WINDOWS_ONLY = "reads real Windows processes";
/** The 32-bit PowerShell that ships with every 64-bit Windows. */
const POWERSHELL_32 = "C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe";

const run = promisify(execFile);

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

  it("still lists the processes in Constrained Language Mode, with no folders and the reason", async ({ skip }) => {
    skip(NOT_WINDOWS, WINDOWS_ONLY);
    const script = `$ExecutionContext.SessionState.LanguageMode = 'ConstrainedLanguage'\n${processScript([process.pid])}`;
    const { stdout } = await run("powershell", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodeCommand(script)], {
      windowsHide: true, maxBuffer: 64 * 1024 * 1024,
    });
    const report = parseProcessReport(stdout);
    expect(report).not.toBeNull();
    expect(report!.processes.get(process.pid)?.ProcessId).toBe(process.pid);
    expect(report!.folders.get(process.pid)).toBeNull();
    expect(report!.reader).toEqual(expect.any(String));
  }, 60_000);

  it("keeps a command line's “ ” and ø in Constrained Language Mode, in both calls", async ({ skip }) => {
    skip(NOT_WINDOWS, WINDOWS_ONLY);
    const said = "say “hello” sø";
    const pid = await started(spawn(process.execPath, ["-e", "setInterval(() => {}, 1e6)", said], { stdio: "ignore" }));
    const constrained = "$ExecutionContext.SessionState.LanguageMode = 'ConstrainedLanguage'";
    const options = { windowsHide: true, maxBuffer: 64 * 1024 * 1024 };

    const combined = await run("powershell", ["-NoProfile", "-NonInteractive", "-EncodedCommand",
      encodeCommand(`${constrained}\n${processScript([pid])}`)], options);
    const report = parseProcessReport(combined.stdout);
    expect(report).not.toBeNull();
    const line = report!.processes.get(pid)?.CommandLine;
    expect(line).toContain(said);
    expect(report!.folders.get(pid)).toBeNull();
    expect(report!.reader).toEqual(expect.any(String));

    // The fallback call, as makeProcessReader makes it.
    const plain = await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", `${constrained}; ${PLAIN_SCRIPT}`], options);
    const rows = JSON.parse(plain.stdout) as WinProcess[];
    expect(rows.find((row) => row.ProcessId === pid)?.CommandLine).toBe(line);
  }, 60_000);
});
