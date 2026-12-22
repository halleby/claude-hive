// Reading Windows' process list, and the working folder of the processes that listen on a card's ports, in one
// PowerShell call (docs/specs/2026-12-02-stop-stray-listeners-on-windows-by-their.md). Windows has no lsof, so the
// folder is read from the process's own memory by a small C# reader that PowerShell compiles at runtime: the same
// fact lsof gives on macOS, and how psutil reads cwd() on Windows. Nothing native ships with the hive.
import { execFile, type ExecFileOptions } from "node:child_process";
import { promisify } from "node:util";

/** One row of Windows' process list, as far as the worktree check needs it. */
export interface WinProcess {
  ProcessId: number;
  ParentProcessId: number;
  CommandLine: string | null;
  ExecutablePath: string | null;
  /** When it started, as Windows PowerShell writes a date in JSON: `/Date(1796049908661)/`. */
  CreationDate?: string | null;
}

/** When a process started, in milliseconds, or null when Windows didn't say. */
export function startedAt(row: WinProcess): number | null {
  const ms = /^\/Date\((\d+)\)\/$/.exec(row.CreationDate ?? "")?.[1];
  return ms ? Number(ms) : null;
}

/** What one read gives: every process, the listeners' working folders, and why the folder reader didn't run. */
export interface ProcessReport {
  processes: Map<number, WinProcess>;
  /** Each listener's working folder as Windows keeps it (`C:\…\card\`, with a trailing `\`), or null if unread. */
  folders: Map<number, string | null>;
  /** Why no folder was read, or null when the reader ran. */
  reader: string | null;
}

/**
 * The C# reader. For each process it opens, it reads the PEB's `ProcessParameters` and in them
 * `CurrentDirectory.DosPath`, a `UNICODE_STRING`: at PEB `+0x20` and parameters `+0x38` (buffer at `+8`) for a
 * 64-bit process, and through the WOW64 PEB at `+0x10` and `+0x24` (buffer at `+4`) for a 32-bit one. These offsets
 * have been stable since Windows XP. A process that can't be opened (elevated, another user's, protected, ended) gives
 * null. A 32-bit reader can't read a 64-bit process, so it gives null for every one. It must compile without a
 * warning: `Add-Type` refuses code that has one (CS0162, unreachable code, was), and the reader would never run.
 */
const READER = `using System;
using System.Runtime.InteropServices;
using System.Text;

public static class HiveFolderReader {
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern IntPtr OpenProcess(int access, bool inherit, int pid);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool ReadProcessMemory(IntPtr handle, IntPtr at, byte[] buffer, IntPtr size, out IntPtr read);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool IsWow64Process(IntPtr handle, out bool wow64);
  [DllImport("ntdll.dll")]
  static extern int NtQueryInformationProcess(IntPtr handle, int infoClass, byte[] info, int size, out int written);

  const int QueryLimitedInformation = 0x1000;
  const int VmRead = 0x0010;
  const int ProcessBasicInformation = 0;
  const int ProcessWow64Information = 26;

  static byte[] Read(IntPtr handle, long at, int size) {
    if (at == 0) return null;
    byte[] buffer = new byte[size];
    IntPtr read;
    if (!ReadProcessMemory(handle, new IntPtr(at), buffer, new IntPtr(size), out read) || read.ToInt64() != size) return null;
    return buffer;
  }

  static string Text(IntPtr handle, long at, int bytes) {
    if (bytes <= 0 || bytes > 65534 || bytes % 2 != 0) return null;
    byte[] text = Read(handle, at, bytes);
    return text == null ? null : Encoding.Unicode.GetString(text);
  }

  public static string Folder(int pid) {
    if (IntPtr.Size != 8) return null;
    IntPtr handle = OpenProcess(QueryLimitedInformation | VmRead, false, pid);
    if (handle == IntPtr.Zero) return null;
    try {
      bool wow64;
      if (!IsWow64Process(handle, out wow64)) return null;
      int written;
      if (wow64) {
        byte[] peb = new byte[8];
        if (NtQueryInformationProcess(handle, ProcessWow64Information, peb, peb.Length, out written) != 0) return null;
        byte[] parameters = Read(handle, BitConverter.ToInt64(peb, 0) + 0x10, 4);
        if (parameters == null) return null;
        byte[] folder = Read(handle, (long)BitConverter.ToUInt32(parameters, 0) + 0x24, 8);
        if (folder == null) return null;
        return Text(handle, (long)BitConverter.ToUInt32(folder, 4), BitConverter.ToUInt16(folder, 0));
      }
      byte[] basic = new byte[48];
      if (NtQueryInformationProcess(handle, ProcessBasicInformation, basic, basic.Length, out written) != 0) return null;
      byte[] parameters64 = Read(handle, BitConverter.ToInt64(basic, 8) + 0x20, 8);
      if (parameters64 == null) return null;
      byte[] folder64 = Read(handle, BitConverter.ToInt64(parameters64, 0) + 0x38, 16);
      if (folder64 == null) return null;
      return Text(handle, BitConverter.ToInt64(folder64, 8), BitConverter.ToUInt16(folder64, 0));
    } catch {
      return null;
    } finally {
      CloseHandle(handle);
    }
  }
}`;

/**
 * The statements that end both scripts: they write `$json` with every character above U+007F as a `\uXXXX` escape,
 * which `JSON.parse` turns back. PowerShell writes to a pipe in the console's code page (850 here), which turns “ ”
 * into a bare `"` and `ø` into a byte that isn't UTF-8; ASCII reads the same in every code page. Setting
 * `[Console]::OutputEncoding` would fix that only in full mode: Constrained Language Mode refuses it. Each character
 * is replaced once, keyed by its `[int]` code, since a hashtable's string keys ignore case (`Ø` and `ø`). A character
 * outside the Basic Multilingual Plane goes out as two escapes, one per UTF-16 unit. `String.raw`, because `\u{0:x4}`
 * is a syntax error in a plain template literal and `\x00` a NUL.
 */
const ASCII_JSON = String.raw`$done = @{}; foreach ($m in [regex]::Matches($json, '[^\x00-\x7F]')) { $code = [int][char]$m.Value; if (-not $done.ContainsKey($code)) { $done[$code] = $true; $json = $json.Replace($m.Value, ('\u{0:x4}' -f $code)) } }; $json`;

/**
 * The process-list read, in both scripts. A read that fails or comes back short under load writes an error to
 * stderr and still lets PowerShell exit 0, so each script reads the list again, up to 3 times, while a read reports an
 * error, and keeps the last read (docs/changelog/2026-12-21-tests-beside-three-suites.md). The error still goes to
 * stderr, and a PC whose read always reports one keeps today's list. Constrained Language Mode allows `foreach`,
 * `break` and `-ErrorVariable`. It holds no double quote, for `PLAIN_SCRIPT`.
 */
const READ_LIST = "Get-CimInstance Win32_Process -ErrorVariable listError"
  + " | Select-Object ProcessId,ParentProcessId,CommandLine,ExecutablePath,CreationDate";

/**
 * The script, after a first line that sets `$ids`. It reads the process list first, as today's call does, then
 * compiles and runs the reader inside a `try`, so a PowerShell that can't (Constrained Language Mode, a policy that
 * refuses `Add-Type`, a 32-bit one) still returns the list, with a reason and no folders. The result is a plain
 * hashtable, since Constrained Language Mode refuses `[pscustomobject]`. The output is ASCII-only JSON (`ASCII_JSON`),
 * so a folder's `ø` or a command line's “ ” parses in every language mode and code page.
 */
export const PROCESS_SCRIPT = `$ProgressPreference = 'SilentlyContinue'
foreach ($read in 1..3) { $processes = @(${READ_LIST}); if (-not $listError) { break } }
$folders = @{}
foreach ($id in $ids) { $folders["$id"] = $null }
$reader = $null
try {
  if ([IntPtr]::Size -ne 8) { throw 'PowerShell is a 32-bit one, which can''t read a 64-bit process' }
  Add-Type -ErrorAction Stop -TypeDefinition @'
${READER}
'@
  foreach ($id in $ids) {
    try { $folders["$id"] = [HiveFolderReader]::Folder($id) } catch {}
  }
} catch {
  $reader = "$($_.Exception.Message)"
}
$json = @{ processes = $processes; folders = $folders; reader = $reader } | ConvertTo-Json -Compress -Depth 4
${ASCII_JSON}
`;

/** The script for these process ids. Only positive whole numbers reach the script's text; anything else is dropped. */
export function processScript(pids: readonly number[]): string {
  const ids = [...new Set(pids.filter((pid) => Number.isSafeInteger(pid) && pid > 0))];
  return `$ids = @(${ids.join(",")})\n${PROCESS_SCRIPT}`;
}

/**
 * A script as `-EncodedCommand` takes it: base64 of its UTF-16LE text. The C# needs double quotes, which Node's
 * argument quoting and powershell.exe's own command-line parsing don't pass through reliably; base64 passes unchanged.
 */
export function encodeCommand(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

/** Process rows from parsed JSON: an array of rows, or one row on its own. Null when it isn't that. */
function processRows(value: unknown): Map<number, WinProcess> | null {
  if (!value || typeof value !== "object") return null;
  const rows = Array.isArray(value) ? value : [value];
  const processes = new Map<number, WinProcess>();
  for (const row of rows) {
    if (row && typeof row === "object" && Number.isInteger((row as WinProcess).ProcessId)) {
      processes.set((row as WinProcess).ProcessId, row as WinProcess);
    }
  }
  return processes;
}

/** The combined call's output, or null when it isn't `{ processes, folders, reader }`. */
export function parseProcessReport(stdout: string): ProcessReport | null {
  let raw: unknown;
  try {
    raw = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { processes: rows, folders: read, reader } = raw as Record<string, unknown>;
  const processes = processRows(rows);
  if (!processes) return null;
  const folders = new Map<number, string | null>();
  if (read && typeof read === "object" && !Array.isArray(read)) {
    for (const [id, folder] of Object.entries(read)) {
      const pid = Number(id);
      if (Number.isSafeInteger(pid) && pid > 0) folders.set(pid, typeof folder === "string" && folder ? folder : null);
    }
  }
  const why = typeof reader === "string" ? reader.trim() : "";
  return { processes, folders, reader: why || null };
}

/**
 * Today's plain process-list call, with no folders: what the sweep falls back on when the combined call fails. Its
 * output is ASCII-only JSON too. It holds no double quote, so `-Command` passes it unchanged. Exported for its test.
 */
export const PLAIN_SCRIPT = `foreach ($read in 1..3) { $rows = ${READ_LIST}; if (-not $listError) { break } }`
  + `; $json = $rows | ConvertTo-Json -Compress; ${ASCII_JSON}`;

/** Runs a program and gives its output; rejects when it can't start or exits other than 0, as `execFile` does. */
export type Exec = (file: string, args: string[], options: ExecFileOptions) => Promise<{ stdout: string }>;

const execText = promisify(execFile);
export const realExec: Exec = (file, args, options) => execText(file, args, { ...options, encoding: "utf8" });

const OPTIONS: ExecFileOptions = { windowsHide: true, maxBuffer: 64 * 1024 * 1024 };

/**
 * What PowerShell wrote as its error: the text of a CLIXML error stream, or the first line it wrote. Exported for the
 * Constrained Language Mode tests' messages.
 */
export function firstError(stderr: string): string {
  if (stderr.startsWith("#< CLIXML")) {
    const said = [...stderr.matchAll(/<S S="Error">([\s\S]*?)<\/S>/g)].map((m) => m[1] ?? "").join("")
      .replace(/_x000D_|_x000A_/g, "\n")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
    return said.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  }
  return stderr.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
}

/** Why a PowerShell call failed, in a few words. The command line holds the whole script, so it's never quoted. */
export function callFailure(error: unknown): string {
  const e = (error ?? {}) as { code?: unknown; signal?: unknown; stderr?: unknown; message?: unknown };
  const said = typeof e.stderr === "string" ? firstError(e.stderr).slice(0, 300) : "";
  if (typeof e.code === "number") return `PowerShell exited with code ${e.code}${said ? `: ${said}` : ""}`;
  if (typeof e.signal === "string" && e.signal) return `PowerShell was ended by ${e.signal}`;
  const message = typeof e.message === "string" ? e.message.split("\n")[0]!.trim() : "";
  return message && !message.startsWith("Command failed") ? `the PowerShell call failed: ${message}` : "the PowerShell call failed";
}

/** A reason as the log line takes it: one line, with no full stop of its own. */
export const asClause = (reason: string) => reason.replace(/\s+/g, " ").trim().replace(/[\s.]+$/, "");

/**
 * Reads the process list and these listeners' working folders, in one PowerShell call. If that call fails as a whole
 * (it won't start, exits other than 0, antivirus refuses the script, its output isn't the report), today's plain
 * process-list call runs instead, with no folders, so the command-line match still applies; if that fails too, the
 * report is empty and nothing is stopped. The first time in a start that no folder was read, the log says why, once.
 */
export function makeProcessReader({ exec = realExec, log = (line: string) => console.error(line) }: {
  exec?: Exec;
  log?: (line: string) => void;
} = {}): (pids: readonly number[]) => Promise<ProcessReport> {
  let told = false;
  const tell = (reason: string) => {
    if (told) return;
    told = true;
    log(`The Windows folder reader didn't run: ${asClause(reason)}. Listeners are matched by their command line only.`);
  };
  return async (pids) => {
    let failure: string;
    try {
      const args = ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodeCommand(processScript(pids))];
      const report = parseProcessReport((await exec("powershell", args, OPTIONS)).stdout);
      if (report) {
        if (report.reader !== null) tell(report.reader);
        return report;
      }
      failure = "PowerShell's output wasn't the process report";
    } catch (error) {
      failure = callFailure(error);
    }
    tell(failure);
    let processes = new Map<number, WinProcess>();
    try {
      const { stdout } = await exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", PLAIN_SCRIPT], OPTIONS);
      processes = processRows(JSON.parse(stdout)) ?? processes;
    } catch {
      // nothing to go on: nothing is stopped, as before the reader
    }
    return { processes, folders: new Map(), reader: failure };
  };
}
