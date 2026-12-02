// The Windows side of card ports, as pure functions over text, so it is tested on every platform: reading
// `netstat -ano` output, and telling whether a process was started from inside a worktree.
import { describe, expect, it, vi } from "vitest";
import { folderInside, netstatListeners, windowsListenerInside, windowsStartedInside } from "./ports";
import { encodeCommand, makeProcessReader, parseProcessReport, processScript, type Exec } from "./windowsProcesses";

const NETSTAT = [
  "",
  "Active Connections",
  "",
  "  Proto  Local Address          Foreign Address        State           PID",
  "  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1500",
  "  TCP    127.0.0.1:5200         0.0.0.0:0              LISTENING       4242",
  "  TCP    127.0.0.1:52000        0.0.0.0:0              LISTENING       7",
  "  TCP    127.0.0.1:55632        127.0.0.1:5200         TIME_WAIT       0",
  "  TCP    127.0.0.1:61000        127.0.0.1:5200         ESTABLISHED     9001",
  "  TCP    [::1]:5200             [::]:0                 LISTENING       4242",
  "  TCP    [::]:5201              [::]:0                 LISTENING       5151",
  "  UDP    0.0.0.0:5200           *:*                                    8",
].join("\r\n");

describe("netstatListeners", () => {
  it("lists the processes listening on the port, once each, over IPv4 and IPv6", () => {
    expect(netstatListeners(NETSTAT, 5200)).toEqual([4242]);
    expect(netstatListeners(NETSTAT, 5201)).toEqual([5151]);
  });

  it("leaves out connections to the port, other ports that start the same, and UDP", () => {
    expect(netstatListeners(NETSTAT, 520)).toEqual([]);
    expect(netstatListeners(NETSTAT, 5202)).toEqual([]);
    expect(netstatListeners("", 5200)).toEqual([]);
  });

  it("knows a listener by its missing other end, whatever words Windows writes the state in", () => {
    const localised = [
      "  Proto  Lokale Adresse         Remoteadresse          Status           PID",
      "  TCP    127.0.0.1:5200         0.0.0.0:0              ABHÖREN         4242",
      "  TCP    [::1]:5201             [::]:0                 EN ÉCOUTE        5151",
      "  TCP    127.0.0.1:61000        127.0.0.1:5200         HERGESTELLT     9001",
    ].join("\r\n");
    expect(netstatListeners(localised, 5200)).toEqual([4242]);
    expect(netstatListeners(localised, 5201)).toEqual([5151]);
  });
});

describe("windowsStartedInside", () => {
  const worktree = "C:\\Users\\me\\repo\\.claude\\worktrees\\card-1";
  const row = (ProcessId: number, ParentProcessId: number, CommandLine: string | null, ExecutablePath: string | null = null) =>
    [ProcessId, { ProcessId, ParentProcessId, CommandLine, ExecutablePath }] as const;

  it("knows a process that names the worktree in its command line, with either kind of slash and any case", () => {
    const processes = new Map([
      row(10, 1, `node "${worktree}\\node_modules\\vite\\bin\\vite.js" --port 5200`),
      row(11, 1, "node c:/users/me/repo/.claude/worktrees/card-1/src/server.js"),
    ]);
    expect(windowsStartedInside(10, worktree, processes)).toBe(true);
    expect(windowsStartedInside(11, worktree, processes)).toBe(true);
  });

  it("knows a process whose program, or a process above it, is inside the worktree", () => {
    const processes = new Map([
      row(20, 1, "tool.exe --serve", `${worktree}\\bin\\tool.exe`),
      row(30, 1, `sh.exe -c "cd ${worktree} && npm run dev"`),
      row(31, 30, "node server.js"),
    ]);
    expect(windowsStartedInside(20, worktree, processes)).toBe(true);
    expect(windowsStartedInside(31, worktree, processes)).toBe(true);
  });

  it("leaves alone a process that names no path, the person's own copy, and one that is gone", () => {
    const processes = new Map([
      row(40, 1, "python -m http.server 5200"),
      row(41, 1, "node C:\\Users\\me\\repo\\src\\server.js"),
      row(42, 42, null),
    ]);
    expect(windowsStartedInside(40, worktree, processes)).toBe(false);
    expect(windowsStartedInside(41, worktree, processes)).toBe(false);
    expect(windowsStartedInside(42, worktree, processes)).toBe(false);
    expect(windowsStartedInside(99, worktree, processes)).toBe(false);
  });

  it("knows the worktree as Git Bash writes it, and leaves alone a worktree whose name only starts the same", () => {
    const processes = new Map([
      row(50, 1, 'bash.exe -c "cd /c/Users/me/repo/.claude/worktrees/card-1 && npm run dev"'),
      row(51, 1, `node "${worktree}0\\node_modules\\vite\\bin\\vite.js" --port 5200`),
      row(52, 1, `node ${worktree}-2\\src\\server.js`),
    ]);
    expect(windowsStartedInside(50, worktree, processes)).toBe(true);
    expect(windowsStartedInside(51, worktree, processes)).toBe(false);
    expect(windowsStartedInside(52, worktree, processes)).toBe(false);
  });

  it("stops climbing at a parent that started after its child: an id Windows gave out again", () => {
    const born = (ms: number) => ({ CreationDate: `/Date(${ms})/` });
    const naming = `code.exe ${worktree}\\src\\server.js`;
    const processes = new Map([
      [60, { ProcessId: 60, ParentProcessId: 61, CommandLine: "node server.js", ExecutablePath: null, ...born(1000) }],
      [61, { ProcessId: 61, ParentProcessId: 1, CommandLine: naming, ExecutablePath: null, ...born(2000) }],
      [70, { ProcessId: 70, ParentProcessId: 71, CommandLine: "node server.js", ExecutablePath: null, ...born(2000) }],
      [71, { ProcessId: 71, ParentProcessId: 1, CommandLine: naming, ExecutablePath: null, ...born(1000) }],
    ]);
    expect(windowsStartedInside(60, worktree, processes)).toBe(false);
    expect(windowsStartedInside(70, worktree, processes)).toBe(true);
  });
});

describe("folderInside", () => {
  const worktree = "C:\\Users\\me\\repo\\.claude\\worktrees\\card-1";

  it("knows the worktree itself and a folder inside it, with Windows' trailing slash, in any case and either slash", () => {
    expect(folderInside(worktree, worktree)).toBe(true);
    expect(folderInside(`${worktree}\\src\\server`, worktree)).toBe(true);
    expect(folderInside(`${worktree}\\`, worktree)).toBe(true);
    expect(folderInside(worktree.toUpperCase(), worktree)).toBe(true);
    expect(folderInside("c:/users/me/repo/.claude/worktrees/card-1/src", worktree)).toBe(true);
    expect(folderInside(`${worktree}\\src`, `${worktree}\\`)).toBe(true);
  });

  it("leaves out a worktree whose name only starts the same, and a folder that wasn't read", () => {
    expect(folderInside(`${worktree}0`, worktree)).toBe(false);
    expect(folderInside(`${worktree}-2\\src`, worktree)).toBe(false);
    expect(folderInside("C:\\Users\\me\\repo", worktree)).toBe(false);
    expect(folderInside(null, worktree)).toBe(false);
    expect(folderInside("", worktree)).toBe(false);
  });
});

describe("windowsListenerInside", () => {
  const worktree = "C:\\Users\\me\\repo\\.claude\\worktrees\\card-1";
  const elsewhere = "C:\\Users\\me\\repo\\";
  const processes = new Map([
    [10, { ProcessId: 10, ParentProcessId: 1, CommandLine: "python -m http.server 5200", ExecutablePath: null }],
    [11, { ProcessId: 11, ParentProcessId: 1, CommandLine: `node ${worktree}\\listen.js`, ExecutablePath: null }],
  ]);

  it("stops a listener whose folder is inside the worktree, though its command line names no path", () => {
    expect(windowsListenerInside(10, `${worktree}\\`, worktree, processes)).toBe(true);
  });

  it("stops a listener whose folder is elsewhere when its command line names the worktree, as before", () => {
    expect(windowsListenerInside(11, elsewhere, worktree, processes)).toBe(true);
  });

  it("leaves alone a listener whose folder is elsewhere and which names no path: the person's own copy", () => {
    expect(windowsListenerInside(10, elsewhere, worktree, processes)).toBe(false);
  });

  it("lets the command line decide when the folder couldn't be read", () => {
    expect(windowsListenerInside(11, null, worktree, processes)).toBe(true);
    expect(windowsListenerInside(10, null, worktree, processes)).toBe(false);
  });
});

describe("the Windows process script", () => {
  it("puts only positive whole process ids into the script's text", () => {
    const script = processScript([12, 3.5, -1, 0, Number.NaN, 1e21, "1); Stop-Computer; (" as unknown as number, 12, 40]);
    expect(script.split("\n")[0]).toBe("$ids = @(12,40)");
    expect(processScript([]).split("\n")[0]).toBe("$ids = @()");
    expect(script).toContain("Add-Type");
    expect(script).not.toContain("Stop-Computer");
  });

  it("encodes a script as base64 of its UTF-16LE text, quotes and all", () => {
    const script = processScript([7]);
    expect(Buffer.from(encodeCommand(script), "base64").toString("utf16le")).toBe(script);
    const odd = 'Write-Output "ø" \'x\'\n$a = @{}';
    expect(Buffer.from(encodeCommand(odd), "base64").toString("utf16le")).toBe(odd);
  });
});

describe("parseProcessReport", () => {
  const row = { ProcessId: 10, ParentProcessId: 1, CommandLine: "node server.js", ExecutablePath: null, CreationDate: "/Date(1000)/" };

  it("reads the processes, each listener's folder and the reader's reason", () => {
    const report = parseProcessReport(JSON.stringify({
      processes: [row, { ...row, ProcessId: 11 }],
      folders: { "10": "C:\\Users\\me\\card-1\\", "11": null },
      reader: null,
    }));
    expect([...report!.processes.keys()]).toEqual([10, 11]);
    expect(report!.processes.get(10)).toEqual(row);
    expect(report!.folders.get(10)).toBe("C:\\Users\\me\\card-1\\");
    expect(report!.folders.get(11)).toBeNull();
    expect(report!.reader).toBeNull();
  });

  it("reads a single process in place of a list, and keeps the reason the reader didn't run", () => {
    const why = "Cannot add type. Definition of new types is not supported in this language mode.";
    const report = parseProcessReport(JSON.stringify({ processes: row, folders: { "10": null }, reader: why }));
    expect([...report!.processes.keys()]).toEqual([10]);
    expect(report!.folders.get(10)).toBeNull();
    expect(report!.reader).toBe(why);
  });

  it("gives null for output that isn't the report", () => {
    expect(parseProcessReport("")).toBeNull();
    expect(parseProcessReport("not json")).toBeNull();
    expect(parseProcessReport("[]")).toBeNull();
    expect(parseProcessReport(JSON.stringify([row]))).toBeNull();
    expect(parseProcessReport(JSON.stringify({ folders: {}, reader: null }))).toBeNull();
    expect(parseProcessReport(JSON.stringify({ processes: "junk", folders: {}, reader: null }))).toBeNull();
  });
});

describe("the Windows process reader", () => {
  const row = { ProcessId: 10, ParentProcessId: 1, CommandLine: "node server.js", ExecutablePath: null };
  const ok = (value: unknown) => async () => ({ stdout: JSON.stringify(value) });
  const fail = (error: object) => async (): Promise<{ stdout: string }> => {
    throw Object.assign(new Error("Command failed: powershell -NoProfile -NonInteractive -EncodedCommand JABpAGQAcwA="), error);
  };
  const BLOCKED = '#< CLIXML\r\n<Objs Version="1.1.0.1" xmlns="http://schemas.microsoft.com/powershell/2004/04"><S S="Error">'
    + "This script contains malicious content and has been blocked by your antivirus software._x000D__x000A_</S>"
    + '<S S="Error">At line:1 char:1_x000D__x000A_</S></Objs>';

  /** A fake PowerShell: the combined call answers one way, today's plain call another. */
  function fakeExec(combined: () => Promise<{ stdout: string }>, plain: () => Promise<{ stdout: string }>) {
    const calls: string[][] = [];
    const exec: Exec = async (file, args) => {
      calls.push([file, ...args]);
      return args.includes("-EncodedCommand") ? combined() : plain();
    };
    return { exec, calls };
  }

  it("reads the processes and folders in one call, with the ids in the encoded script", async () => {
    const { exec, calls } = fakeExec(ok({ processes: [row], folders: { "10": "C:\\card\\" }, reader: null }), ok([]));
    const log = vi.fn();
    const report = await makeProcessReader({ exec, log })([10, 11]);
    expect(report.folders.get(10)).toBe("C:\\card\\");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.slice(0, 4)).toEqual(["powershell", "-NoProfile", "-NonInteractive", "-EncodedCommand"]);
    expect(Buffer.from(calls[0]![4]!, "base64").toString("utf16le").split("\n")[0]).toBe("$ids = @(10,11)");
    expect(log).not.toHaveBeenCalled();
  });

  it("falls back on the plain process list, with no folders, when the combined call fails", async () => {
    const { exec, calls } = fakeExec(fail({ code: 1, stderr: BLOCKED }), ok([row]));
    const report = await makeProcessReader({ exec, log: () => {} })([10]);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.slice(0, 4)).toEqual(["powershell", "-NoProfile", "-NonInteractive", "-Command"]);
    expect([...report.processes.keys()]).toEqual([10]);
    expect(report.folders.size).toBe(0);
    expect(report.reader).toContain("blocked by your antivirus software");
  });

  it("falls back too when the combined call's output isn't the report", async () => {
    const { exec, calls } = fakeExec(async () => ({ stdout: "Warning: something\n" }), ok(row));
    const report = await makeProcessReader({ exec, log: () => {} })([10]);
    expect(calls).toHaveLength(2);
    expect([...report.processes.keys()]).toEqual([10]);
    expect(report.reader).toBe("PowerShell's output wasn't the process report");
  });

  it("keeps the processes when the script says why the reader didn't run, without the plain call", async () => {
    const why = "Cannot add type. Definition of new types is not supported in this language mode.";
    const { exec, calls } = fakeExec(ok({ processes: [row], folders: { "10": null }, reader: why }), ok([]));
    const report = await makeProcessReader({ exec, log: () => {} })([10]);
    expect(calls).toHaveLength(1);
    expect([...report.processes.keys()]).toEqual([10]);
    expect(report.folders.get(10)).toBeNull();
    expect(report.reader).toBe(why);
  });

  it("gives an empty list when the plain call fails too, so nothing is stopped", async () => {
    const { exec } = fakeExec(fail({ code: "ENOENT" }), fail({ code: "ENOENT" }));
    const report = await makeProcessReader({ exec, log: () => {} })([10]);
    expect(report.processes.size).toBe(0);
    expect(report.folders.size).toBe(0);
    expect(report.reader).not.toBeNull();
  });

  it("says why in the log once a start, word for word and with one full stop", async () => {
    const log = vi.fn();
    const read = makeProcessReader({ exec: fakeExec(fail({ code: 1, stderr: BLOCKED }), ok([row])).exec, log });
    await read([10]);
    await read([10]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("The Windows folder reader didn't run: PowerShell exited with code 1: This script "
      + "contains malicious content and has been blocked by your antivirus software. Listeners are matched by their "
      + "command line only.");

    const quiet = vi.fn();
    const why = "Cannot add type. Definition of new types is not supported in this language mode.";
    const readOnce = makeProcessReader({ exec: fakeExec(ok({ processes: [row], folders: {}, reader: why }), ok([])).exec, log: quiet });
    await readOnce([10]);
    await readOnce([10]);
    expect(quiet).toHaveBeenCalledTimes(1);
    expect(quiet).toHaveBeenCalledWith("The Windows folder reader didn't run: Cannot add type. Definition of new types "
      + "is not supported in this language mode. Listeners are matched by their command line only.");
  });

  it("never puts the encoded script in the log, when PowerShell exits without a word", async () => {
    const log = vi.fn();
    await makeProcessReader({ exec: fakeExec(fail({ code: 1, stderr: "" }), ok([row])).exec, log })([10]);
    expect(log).toHaveBeenCalledWith(
      "The Windows folder reader didn't run: PowerShell exited with code 1. Listeners are matched by their command line only.");
  });
});
