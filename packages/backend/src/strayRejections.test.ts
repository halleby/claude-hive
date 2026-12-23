// A stray promise rejection is logged with its stack and ends the process through its exit handler
// (docs/changelog/2026-12-23-stop-never-ends-the-hive.md). Each case runs in a child Node under tsx, as the hive does.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const moduleUrl = pathToFileURL(fileURLToPath(new URL("./strayRejections.ts", import.meta.url))).href;
const backend = fileURLToPath(new URL("..", import.meta.url));

describe("exitOnStrayRejection", () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "hive-stray-")); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const run = (body: string) => {
    const entry = join(dir, "entry.mts");
    writeFileSync(entry, `import { exitOnStrayRejection } from ${JSON.stringify(moduleUrl)};\nexitOnStrayRejection();\n` +
      `process.on("exit", (code) => console.log("exit handler ran with " + code));\n${body}\n`);
    return spawnSync(process.execPath, ["--import", "tsx", entry], { cwd: backend, encoding: "utf8", timeout: 40_000 });
  };

  it("logs an Error's stack and exits 1 through the exit handler", () => {
    const r = run(`Promise.reject(new Error("stray one"));\nawait new Promise((r) => setTimeout(r, 5000));\nconsole.log("still running");`);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Unhandled promise rejection, the hive ends: Error: stray one");
    expect(r.stderr).toContain("    at ");
    expect(r.stdout).toContain("exit handler ran with 1");
    expect(r.stdout).not.toContain("still running");
  }, 45_000);

  it("logs a reason that isn't an Error", () => {
    const r = run(`Promise.reject("plain words");\nawait new Promise((r) => setTimeout(r, 5000));`);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Unhandled promise rejection, the hive ends: plain words");
  }, 45_000);
});

describe("server.ts", () => {
  it("installs the handler before the database claim and the first top-level await", () => {
    const text = readFileSync(fileURLToPath(new URL("./server.ts", import.meta.url)), "utf8");
    const net = text.search(/^exitOnStrayRejection\(\);/m);
    expect(net).toBeGreaterThan(-1);
    expect(net).toBeLessThan(text.indexOf("claimDatabase(dbPath"));
    expect(net).toBeLessThan(text.search(/^(?:const \w+ = )?await /m));
  });
});
