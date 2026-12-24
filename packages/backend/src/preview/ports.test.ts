// Stopping by port and working folder, on real throwaway listeners (docs/specs/2026-11-27-worktree-setup-and-try-it.md).
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cardPorts, fakePorts, lsofPorts, PORT_RANGE } from "./ports";
import { acceptsConnections, freePorts, removeTemp, waitForAsync } from "../testing";

/** A node process listening on a port, started in a folder. */
function listener(port: number, cwd: string): ChildProcess {
  return spawn(process.execPath, ["-e", `require("net").createServer().listen(${port}, "127.0.0.1")`], {
    cwd, stdio: "ignore",
  });
}

const listening = acceptsConnections;

describe("card ports", () => {
  const folders: string[] = [];
  const children: ChildProcess[] = [];
  const folder = () => {
    const f = mkdtempSync(join(tmpdir(), "hive-ports-"));
    folders.push(f);
    return f;
  };
  afterEach(() => {
    for (const c of children) c.kill("SIGKILL");
    for (const f of folders) removeTemp(f);
    children.length = 0;
    folders.length = 0;
  });

  it("hands out blocks of 10 from the range, skipping taken ones", async () => {
    expect(cardPorts(5210)).toEqual([5210, 5211, 5212, 5213, 5214, 5215, 5216, 5217, 5218, 5219]);
    const ports = fakePorts();
    expect(await ports.assign([])).toBe(PORT_RANGE.first);
    expect(await ports.assign([5200, 5210])).toBe(5220);
  });

  it("stops a listener started inside the worktree, and leaves one started elsewhere alone", async () => {
    const worktree = folder();
    const elsewhere = folder();
    const [inside, outside] = await freePorts(2);
    children.push(listener(inside, worktree), listener(outside, elsewhere));
    await waitForAsync(async () => (await listening(inside)) && (await listening(outside)));

    const stopped = await lsofPorts.stopListeners([inside, outside], worktree, 2000);
    expect(stopped.map((s) => s.port)).toEqual([inside]);
    await waitForAsync(async () => !(await listening(inside)));
    expect(await listening(outside)).toBe(true);
    // Two PowerShell starts on Windows, the sweep's read and the tree ender: 7 s beside three suites, over 20 s beside four.
  }, 60_000);
});

// docs/specs/2026-12-06-ship-s-test-run-stops-failing-on-flaky-t.md: a test never listens on a fixed port.
describe("free ports for the tests", () => {
  it("hands out distinct ports outside the cards' range, each one free to listen on", async () => {
    const ports = await freePorts(3);
    expect(ports).toHaveLength(3);
    expect(new Set(ports).size).toBe(3);
    for (const port of ports) expect(port < PORT_RANGE.first || port > PORT_RANGE.last).toBe(true);

    const servers: Server[] = [];
    try {
      for (const port of ports) {
        const server = createServer();
        servers.push(server);
        await new Promise<void>((resolve, reject) => {
          server.once("error", reject);
          server.listen(port, "127.0.0.1", () => resolve());
        });
      }
    } finally {
      await Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
    }
  });
});
