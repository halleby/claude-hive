// The Windows side of card ports, as pure functions over text, so it is tested on every platform: reading
// `netstat -ano` output, and telling whether a process was started from inside a worktree.
import { describe, expect, it } from "vitest";
import { netstatListeners, windowsStartedInside } from "./ports";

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
