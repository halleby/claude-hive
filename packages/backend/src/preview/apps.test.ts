// The app runner on real throwaway servers (docs/specs/2026-11-27-try-it-runs-the-app.md, The runner).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  fileInFailure, killRunsToEnd, openableUrl, processApps, RUN_STOPPED, runToEnd, type AppEntry, type AppRunner,
  type OnceChange, type OnceEntry,
} from "./apps";
import { acceptsConnections, freePorts, waitFor } from "../testing";

const listening = acceptsConnections;

/**
 * A time limit, doubled on Windows: a stop there scans for the marked processes, up to 5 s on a busy machine
 * (docs/changelog/2026-12-13-stop-waits-for-taskkill.md), and then ends the tree in one PowerShell call, about 3 s
 * (docs/changelog/2026-12-17-stop-ends-what-starts-during-the-kill.md).
 */
const limit = (ms: number) => (process.platform === "win32" ? ms * 2 : ms);

/** A node server on a port, behind `sh -c` like the setup's commands, so stopping must take the whole group. */
const server = (port: number, extra = ""): AppEntry => ({
  what: `server on ${port}`,
  command: `echo starting ${port}; ${extra} exec "${process.execPath}" -e 'require("net").createServer().listen(${port}, "127.0.0.1", () => console.log("up"))'`,
  dir: "app",
  port,
  url: `http://127.0.0.1:${port}`,
});

describe("openableUrl", () => {
  it("turns 127.0.0.1 and [::1] into localhost, keeping the port and path, and leaves anything else alone", () => {
    expect(openableUrl("http://127.0.0.1:5231/")).toBe("http://localhost:5231/");
    expect(openableUrl("http://[::1]:5230/api/health?x=1")).toBe("http://localhost:5230/api/health?x=1");
    expect(openableUrl("http://localhost:5200")).toBe("http://localhost:5200");
    expect(openableUrl("https://app.test:5201/")).toBe("https://app.test:5201/");
    expect(openableUrl("not a url")).toBe("not a url");
    expect(openableUrl(null)).toBeNull();
  });
});

// docs/specs/2026-12-06-ship-s-test-run-stops-failing-on-flaky-t.md, Which files failed: the files Ship compares.
describe("fileInFailure", () => {
  it.each([
    ["❯ src/seeder.test.ts (42 tests | 2 failed) 200086ms", "src/seeder.test.ts"],
    [" FAIL  src/remote.test.ts > remote access over Meshnet > x", "src/remote.test.ts"],
    ["FAILED tests/test_x.py::test_y - AssertionError", "tests/test_x.py"],
    ["src/a.test.ts:12:5", "src/a.test.ts"],
    ["FAIL src\\preview\\apps.test.ts:7", "src\\preview\\apps.test.ts"],
    ["FAILED ok.spec.js", "ok.spec.js"],
  ])("names the file in %j", (line, file) => {
    expect(fileInFailure(line)).toBe(file);
  });

  it.each([
    ["× on the plan's limit: writes restart.json"],
    ["   ✕ reads config.yaml (5 ms)"],
    [" Test Files  1 failed | 100 passed (101)"],
    ["--- FAIL: TestX (0.00s)"],
    ["FAIL https://ci.example.com/run/12/log.html"],
  ])("names no file in %j", (line) => {
    expect(fileInFailure(line)).toBeNull();
  });
});

describe("the app runner", () => {
  let worktree: string;
  let runner: AppRunner;
  afterEach(async () => {
    await runner.clear("card");
    // On Windows the tree ends through taskkill, which lets go of the folder a moment after the shell is gone.
    rmSync(worktree, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
  }, limit(30000));
  const make = (options: { readyMs?: number } = {}) => {
    worktree = mkdtempSync(join(tmpdir(), "hive-apps-"));
    mkdirSync(join(worktree, "app"));
    writeFileSync(join(worktree, "app", "marker"), "");
    runner = processApps({ graceMs: 1000, ...options });
  };

  // The tester's run waits for the app to settle before it starts (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
  it("settles once a process that comes up is running, and at once for a card with none", async () => {
    make();
    const [port] = await freePorts(1);
    await runner.settled("nothing");
    runner.start("card", [server(port)], worktree, () => {});
    expect(runner.status("card")[0]!.state).toBe("starting");
    await runner.settled("card");
    expect(runner.status("card")[0]!.state).toBe("running");
  }, limit(20000));

  // Windows: the test took up to 27.4 s beside three other full suites, and ran out of its 30 s there, so 2× that,
  // rounded up (docs/changelog/2026-12-20-backend-tests-beside-three-suites.md).
  it("settles once a process that doesn't come up has stopped", async () => {
    make({ readyMs: 600 });
    const [silent, broken] = await freePorts(2);
    runner.start("card", [
      { what: "silent", command: `exec "${process.execPath}" -e "setTimeout(() => {}, 30000)"`, dir: ".", port: silent, url: null },
      { what: "broken", command: "echo boom; exit 3", dir: ".", port: broken, url: null },
    ], worktree, () => {});
    await runner.settled("card");
    expect(runner.status("card").map((p) => p.state)).toEqual(["stopped", "stopped"]);
    expect(runner.status("card")[0]!.reason).toMatch(/^Didn't come up in/);
  }, process.platform === "win32" ? 60_000 : 15000);

  it("starts each process in its folder, shows it running once its port listens, and stops the whole group", async () => {
    make();
    const changes: string[] = [];
    const [port] = await freePorts(1);
    runner.start("card", [server(port)], worktree, (kind) => changes.push(kind));
    expect(runner.status("card")[0]!.state).toBe("starting");
    await waitFor(() => runner.status("card")[0]!.state === "running");
    expect(await listening(port)).toBe(true);
    await waitFor(() => runner.status("card")[0]!.output.includes("up"));
    expect(runner.status("card")[0]!.output[0]).toBe(`starting ${port}`);
    expect(runner.livePorts("card")).toEqual([port]);

    await runner.stop("card");
    expect(runner.status("card")[0]).toMatchObject({ state: "stopped", reason: "Stopped." });
    expect(await listening(port)).toBe(false);
    expect(changes).toContain("state");
  }, limit(20000));

  it("strips terminal colour codes from the output", async () => {
    make();
    const [port] = await freePorts(1);
    runner.start("card", [{ what: "colour", command: "printf '\\033[36mblue\\033[39m done\\n'; exit 0", dir: ".", port, url: null }], worktree, () => {});
    await waitFor(() => runner.status("card")[0]!.state === "stopped");
    expect(runner.status("card")[0]!.output).toEqual(["blue done"]);
  });

  it("shows a process that exits by itself as stopped, with its exit and output", async () => {
    make();
    const [port] = await freePorts(1);
    runner.start("card", [{ what: "broken", command: "echo boom; exit 3", dir: ".", port, url: null }], worktree, () => {});
    await waitFor(() => runner.status("card")[0]!.state === "stopped");
    expect(runner.status("card")[0]).toMatchObject({ reason: "Stopped (exit 3).", output: ["boom"] });
  });

  it("stops a process that never listens, once its time is up", async () => {
    make({ readyMs: 600 });
    const [port] = await freePorts(1);
    runner.start("card", [{ what: "silent", command: "sleep 30", dir: ".", port, url: null }], worktree, () => {});
    // Windows: the test took up to 35.6 s beside three other full suites, its wait for the stop over 16 s, so both get
    // 2× the test's time, rounded up (docs/changelog/2026-12-20-backend-tests-beside-three-suites.md).
    await waitFor(() => runner.status("card")[0]!.state === "stopped", process.platform === "win32" ? 80_000 : 8000);
    expect(runner.status("card")[0]!.reason).toMatch(/^Didn't come up in/);
  }, process.platform === "win32" ? 80_000 : 15000);

  it("doesn't start a refused entry, and starts only what isn't running", async () => {
    make();
    const [port, refusedPort] = await freePorts(2);
    const refused: AppEntry = { ...server(refusedPort), what: "outside", refused: "Its port 80 is outside the card's ports." };
    runner.start("card", [server(port), refused], worktree, () => {});
    await waitFor(() => runner.status("card")[0]!.state === "running");
    expect(runner.status("card")[1]).toMatchObject({ state: "stopped", reason: "Its port 80 is outside the card's ports." });
    const output = runner.status("card")[0]!.output;
    runner.start("card", [server(port)], worktree, () => {});
    expect(runner.status("card")[0]).toMatchObject({ state: "running", output });
  }, limit(20000));

  it("runs a command to its end, and kills one past its time limit", async () => {
    make();
    expect(await runToEnd("echo ok; echo done", worktree, 5000)).toEqual({ ok: true, reason: null, output: ["ok", "done"] });
    expect(await runToEnd("echo bad; exit 2", worktree, 5000)).toMatchObject({ ok: false, reason: "It exited with 2.", output: ["bad"] });
    const slow = await runToEnd("echo start; sleep 30", worktree, 300);
    expect(slow).toMatchObject({ ok: false, reason: expect.stringMatching(/^It ran longer than/) });
  }, limit(15000));

  // docs/changelog/2026-12-03-ship-runs-failing-tests-once-more.md: Ship names the failures, which the last lines miss.
  it("keeps the lines that name a failure from the whole run, each once, and the exit code", async () => {
    make();
    const lines = [
      " ✓ src/ok.test.ts (3 tests) 12ms",
      "   × suite > breaks 1234ms",
      "    ✕ jest breaks (5 ms)",
      "  ✗ other breaks",
      " FAIL  src/a.test.ts > suite > breaks",
      "FAILED tests/test_x.py::test_y - AssertionError",
      "--- FAIL: TestX (0.00s)",
      " Test Files  1 failed | 2 passed (3)",
      "  2 failing",
      "test result: ok. 5 passed; 0 failed; 0 ignored",
      "npm error Lifecycle script `test` failed with error:",
      "5 × 3 = 15",
      " ✓ src/badge.test.ts > shows the FAIL badge 3ms",
      "test parses::odd ... FAILED",
      " FAIL  src/a.test.ts > suite > breaks",
      ...Array.from({ length: 2100 }, (_, i) => `line ${i}`),
    ];
    writeFileSync(join(worktree, "print.js"),
      `process.stdout.write(${JSON.stringify(lines.join("\n") + "\n")}); process.exitCode = 2;`);
    const result = await runToEnd(`"${process.execPath}" print.js`, worktree, 10000);
    expect(result).toMatchObject({
      ok: false, reason: "It exited with 2.", code: 2,
      failures: [
        "× suite > breaks 1234ms",
        "✕ jest breaks (5 ms)",
        "✗ other breaks",
        "FAIL  src/a.test.ts > suite > breaks",
        "FAILED tests/test_x.py::test_y - AssertionError",
        "--- FAIL: TestX (0.00s)",
        "Test Files  1 failed | 2 passed (3)",
        "2 failing",
        "test parses::odd ... FAILED",
      ],
    });
    // The last lines no longer hold any of them.
    expect(result.output).toHaveLength(2000);
    expect(result.output[0]).toBe("line 100");
  }, limit(15000));

  it("keeps the first 40 failure lines, and a run past its time limit has no exit code", async () => {
    make();
    const many = await runToEnd("i=0; while [ $i -lt 50 ]; do echo \"FAIL case $i\"; i=$((i+1)); done; exit 1", worktree, 10000);
    expect(many).toMatchObject({ ok: false, code: 1 });
    expect(many.ok ? [] : many.failures).toEqual(Array.from({ length: 40 }, (_, i) => `FAIL case ${i}`));
    const slow = await runToEnd("echo start; sleep 30", worktree, 300);
    expect(slow).toMatchObject({ ok: false, code: null });
  }, limit(15000));

  // docs/specs/2026-12-06-ship-s-test-run-stops-failing-on-flaky-t.md: the files come from the whole run, past the
  // 40 lines it keeps.
  it("names the files of every failure line, each once, past the 40 lines it keeps", async () => {
    make();
    const lines = [
      ...Array.from({ length: 45 }, (_, i) => `FAIL case ${i}`),
      " FAIL  src/late.test.ts > x",
      " FAIL  src/late.test.ts > y",
    ];
    writeFileSync(join(worktree, "print.js"),
      `process.stdout.write(${JSON.stringify(lines.join("\n") + "\n")}); process.exitCode = 1;`);
    const result = await runToEnd(`"${process.execPath}" print.js`, worktree, 10000);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures).toHaveLength(40);
    expect(result.files).toEqual(["src/late.test.ts"]);
    expect(await runToEnd("echo start; sleep 30", worktree, 300)).toMatchObject({ ok: false, files: [] });
  }, limit(15000));

  it("ends the tree of every command still running as the hive exits, and touches none that has ended", async () => {
    make();
    const cwd = join(worktree, "app");
    expect(await runToEnd("echo ended", cwd, 5000)).toMatchObject({ ok: true });
    // A grandchild, as `dotnet test` runs its test host. Its pid is written for the test to look for: on Windows
    // Git Bash's own pid is no use to Node, so the Windows pid is read from /proc/<pid>/winpid.
    const running = runToEnd('sleep 29 & p=$!; (cat /proc/$p/winpid 2>/dev/null || echo $p) > pid; wait', cwd, 60_000);
    await waitFor(() => existsSync(join(cwd, "pid")) && readFileSync(join(cwd, "pid"), "utf8").trim() !== "");
    const pid = Number(readFileSync(join(cwd, "pid"), "utf8").trim());
    expect(() => process.kill(pid, 0)).not.toThrow();
    killRunsToEnd();
    // It ends far inside the sleep and the time limit. The run's own reason isn't checked: `sh` may report its
    // killed job and exit 0. What counts is that nothing of the tree runs on.
    await running;
    await waitFor(() => {
      try {
        process.kill(pid, 0);
        return false;
      } catch {
        return true;
      }
    });
    killRunsToEnd();
  }, limit(30000));

  // docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md, The test run: Stop ends the tree, and the run says so with
  // no exit code, so Ship's second-run rule never fires.
  it("ends the tree of a run whose signal aborts, with no exit code, and runs nothing for a signal aborted already", async () => {
    make();
    const cwd = join(worktree, "app");
    const before = new AbortController();
    before.abort();
    expect(await runToEnd("echo ran > ran", cwd, 5000, before.signal)).toMatchObject({ ok: false, reason: RUN_STOPPED, code: null });
    expect(existsSync(join(cwd, "ran"))).toBe(false);
    const stop = new AbortController();
    const running = runToEnd('echo start; sleep 29 & p=$!; (cat /proc/$p/winpid 2>/dev/null || echo $p) > pid; wait', cwd, 60_000, stop.signal);
    await waitFor(() => existsSync(join(cwd, "pid")) && readFileSync(join(cwd, "pid"), "utf8").trim() !== "");
    const pid = Number(readFileSync(join(cwd, "pid"), "utf8").trim());
    expect(() => process.kill(pid, 0)).not.toThrow();
    stop.abort();
    expect(await running).toMatchObject({ ok: false, reason: RUN_STOPPED, code: null, output: ["start"] });
    await waitFor(() => {
      try {
        process.kill(pid, 0);
        return false;
      } catch {
        return true;
      }
    });
    // A signal that aborts after the run ended changes nothing.
    const after = new AbortController();
    expect(await runToEnd("echo ok", cwd, 5000, after.signal)).toEqual({ ok: true, reason: null, output: ["ok"] });
    after.abort();
  }, limit(30000));
});

// The setup's command that runs once (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md, The run-once
// command). Without servers these use no port, so they also run where lsof doesn't.
describe("the run-once", () => {
  let worktree: string;
  let runner: AppRunner;
  let changes: OnceChange[];
  const onChange = (kind: OnceChange) => changes.push(kind);
  afterEach(async () => {
    await runner.clear("card");
    // On Windows the tree ends through taskkill, which lets go of the folder a moment after the shell is gone.
    rmSync(worktree, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
  }, limit(30000));
  const make = () => {
    worktree = mkdtempSync(join(tmpdir(), "hive-once-"));
    mkdirSync(join(worktree, "app"));
    runner = processApps({ graceMs: 1000 });
    changes = [];
  };
  const once = (command: string, extra: Partial<OnceEntry> = {}): OnceEntry =>
    ({ what: "Install", command, dir: ".", ...extra });
  const state = () => runner.onceStatus("card")?.state;

  it("runs with no servers at once, and is done on exit 0 with its output and times", async () => {
    make();
    expect(runner.onceStatus("card")).toBeNull();
    await runner.runOnce("card", once("sleep 1 && echo installed"), worktree, onChange, { afterServers: true });
    expect(state()).toBe("running");
    expect(changes).toContain("started");
    await waitFor(() => state() === "done", limit(10000));
    const status = runner.onceStatus("card")!;
    expect(status).toMatchObject({ what: "Install", command: "sleep 1 && echo installed", reason: null, outOfDate: false });
    expect(status.output).toContain("installed");
    expect(Date.parse(status.endedAt!)).toBeGreaterThanOrEqual(Date.parse(status.startedAt!));
  }, limit(15000));

  it("runs in its folder, and is failed with its exit and output on anything but 0", async () => {
    make();
    await runner.runOnce("card", once("pwd; echo boom; exit 1", { dir: "app" }), worktree, onChange, { afterServers: false });
    await waitFor(() => state() === "failed", limit(10000));
    const status = runner.onceStatus("card")!;
    expect(status.reason).toBe("It exited with 1.");
    expect(status.output.at(-1)).toBe("boom");
    expect(status.output[0]).toMatch(/app$/);
  }, limit(15000));

  it("is stopped by Stop within the grace, ended and run again by Run again, and ended by clear", async () => {
    make();
    await runner.runOnce("card", once("sleep 30"), worktree, onChange, { afterServers: false });
    const began = Date.now();
    await runner.stopOnce("card");
    // 18 s on Windows: the scan, then the tree ender, 3–6 s under load
    // (docs/changelog/2026-12-17-stop-ends-what-starts-during-the-kill.md).
    expect(Date.now() - began).toBeLessThan(process.platform === "win32" ? 18000 : 6000);
    expect(runner.onceStatus("card")).toMatchObject({ state: "stopped", reason: "You stopped it." });

    await runner.runOnce("card", once("echo first; sleep 30"), worktree, onChange, { afterServers: false });
    await waitFor(() => runner.onceStatus("card")!.output.includes("first"), limit(10000));
    await runner.runOnce("card", once("echo second; sleep 30"), worktree, onChange, { afterServers: false });
    expect(state()).toBe("running");
    await waitFor(() => runner.onceStatus("card")!.output.includes("second"), limit(10000));
    expect(runner.onceStatus("card")!.output).not.toContain("first");
    // The replaced run's exit never reaches the run there is now.
    await new Promise((r) => setTimeout(r, 300));
    expect(state()).toBe("running");

    await runner.clear("card");
    expect(runner.onceStatus("card")).toBeNull();
  }, limit(30000));

  it("stays not run with the refusal as its reason when its entry is refused, and never spawns", async () => {
    make();
    const refused = once("touch ran", { refused: "Its folder is outside the worktree. Prepare it again." });
    await runner.runOnce("card", refused, worktree, onChange, { afterServers: true });
    expect(runner.onceStatus("card")).toMatchObject({
      state: "idle", reason: "Its folder is outside the worktree. Prepare it again.", startedAt: null,
    });
    await new Promise((r) => setTimeout(r, 500));
    expect(existsSync(join(worktree, "ran"))).toBe(false);
  });

  it("Prepare it again leaves it not run, whatever it was, ending a running one", async () => {
    make();
    await runner.runOnce("card", once("sleep 30"), worktree, onChange, { afterServers: false });
    await runner.stopOnce("card", { idle: true });
    expect(runner.onceStatus("card")).toMatchObject({ state: "idle", reason: null });
    await runner.runOnce("card", once("exit 2"), worktree, onChange, { afterServers: false });
    await waitFor(() => state() === "failed", limit(10000));
    await runner.stopOnce("card", { idle: true });
    expect(runner.onceStatus("card")).toMatchObject({ state: "idle", reason: null });
  }, limit(20000));

  it("is marked out of date only when done, running or stopped, and the next run clears it", async () => {
    make();
    expect(runner.markOutOfDate("card")).toBe(false);
    await runner.runOnce("card", once("x", { refused: "No." }), worktree, onChange, { afterServers: false });
    expect(runner.markOutOfDate("card")).toBe(false);
    await runner.runOnce("card", once("exit 1"), worktree, onChange, { afterServers: false });
    await waitFor(() => state() === "failed", limit(10000));
    expect(runner.markOutOfDate("card")).toBe(false);
    await runner.runOnce("card", once("echo ok"), worktree, onChange, { afterServers: false });
    await waitFor(() => state() === "done", limit(10000));
    expect(runner.markOutOfDate("card")).toBe(true);
    expect(runner.markOutOfDate("card")).toBe(false);
    expect(runner.onceStatus("card")!.outOfDate).toBe(true);
    await runner.runOnce("card", once("sleep 30"), worktree, onChange, { afterServers: false });
    expect(runner.onceStatus("card")!.outOfDate).toBe(false);
    expect(runner.markOutOfDate("card")).toBe(true);
    await runner.stopOnce("card");
    expect(runner.onceStatus("card")).toMatchObject({ state: "stopped", outOfDate: true });
  }, limit(20000));

  describe("after the servers", () => {
    /** A node server that takes a moment before it listens, so the run-once has to wait for it. */
    const slowServer = (port: number): AppEntry => ({
      what: `server on ${port}`,
      command: `sleep 1; exec "${process.execPath}" -e 'require("net").createServer().listen(${port}, "127.0.0.1")'`,
      dir: ".",
      port,
      url: null,
    });

    it("waits while a server starts, and runs once it's running", async () => {
      make();
      const [port] = await freePorts(1);
      runner.start("card", [slowServer(port)], worktree, () => {});
      await runner.runOnce("card", once("echo installed"), worktree, onChange, { afterServers: true });
      expect(state()).toBe("waiting");
      await waitFor(() => runner.status("card")[0]!.state === "running", limit(15000));
      await waitFor(() => state() === "done", limit(10000));
      expect(runner.onceStatus("card")!.output).toContain("installed");
    }, limit(30000));

    it("is dropped, naming the server, when a server stops before it's up; a refused one counts", async () => {
      make();
      const [sync, api] = await freePorts(2);
      runner.start("card", [{ what: "Sync server", command: "sleep 1; exit 3", dir: ".", port: sync, url: null }], worktree, () => {});
      await runner.runOnce("card", once("touch ran"), worktree, onChange, { afterServers: true });
      expect(state()).toBe("waiting");
      await waitFor(() => state() === "idle", limit(10000));
      expect(runner.onceStatus("card")!.reason).toBe("Didn't run: Sync server didn't start.");
      expect(existsSync(join(worktree, "ran"))).toBe(false);

      runner.start("card", [{ ...slowServer(api), what: "API", refused: "Its port 80 is outside the card's ports." }], worktree, () => {});
      await runner.runOnce("card", once("touch ran"), worktree, onChange, { afterServers: true });
      expect(runner.onceStatus("card")).toMatchObject({ state: "idle", reason: "Didn't run: API didn't start." });
    }, limit(20000));

    it("is dropped by the servers' Stop, and keeps waiting through their Restart", async () => {
      make();
      // A port of its own each time: on Windows a stopped server lets go of its port a moment after taskkill.
      const [first, second, third] = await freePorts(3);
      runner.start("card", [slowServer(first)], worktree, () => {});
      await runner.runOnce("card", once("echo installed"), worktree, onChange, { afterServers: true });
      await runner.stop("card");
      expect(runner.onceStatus("card")).toMatchObject({ state: "idle", reason: "Didn't run: you stopped the servers." });

      runner.start("card", [slowServer(second)], worktree, () => {});
      await runner.runOnce("card", once("echo installed"), worktree, onChange, { afterServers: true });
      await runner.stop("card", { restarting: true });
      expect(state()).toBe("waiting");
      runner.start("card", [slowServer(third)], worktree, () => {});
      expect(state()).toBe("waiting");
      await waitFor(() => state() === "done", limit(15000));
    }, limit(40000));

    it("is left alone by the servers' Stop once it runs", async () => {
      make();
      runner.start("card", [], worktree, () => {});
      await runner.runOnce("card", once("sleep 30"), worktree, onChange, { afterServers: true });
      expect(state()).toBe("running");
      await runner.stop("card");
      expect(state()).toBe("running");
    }, limit(15000));
  });
});
