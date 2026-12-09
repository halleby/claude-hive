// The result route (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Try it shows the result): it serves
// only the card's stored prepared paths and a Goes to file, and answers 404 for any other file in the worktree.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CardResult, StepRun } from "@hive/shared";
import { createApp } from "./app";
import { ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { Notifier, Presence } from "./notifications";
import { FakeProbe, FakeRunner, FakeSender, FakeSounds, FakeUsageSource } from "./testing";
import { UsageService } from "./usage";

describe("a card's result files, served", () => {
  let server: Server;
  let port: number;
  let db: HiveDb;
  let base: string;
  let notifier: Notifier;
  const cardId = "card-1";

  beforeEach(async () => {
    // Every worktree sits under <repo>/.claude/worktrees/: a dot-folder that sendFile refuses unless it's the root.
    base = mkdtempSync(join(tmpdir(), "hive-result-"));
    const worktree = join(base, "repo", ".claude", "worktrees", "page-1");
    mkdirSync(join(worktree, "drafts"), { recursive: true });
    mkdirSync(join(worktree, "out"), { recursive: true });
    writeFileSync(join(worktree, "drafts", "page.html"), "<h1>Round three</h1>");
    writeFileSync(join(worktree, "out", "report.md"), "# The report");
    writeFileSync(join(worktree, "drafts", "other.html"), "<h1>Not listed</h1>");
    writeFileSync(join(worktree, ".env"), "SECRET=1");
    writeFileSync(join(worktree, "notes.txt"), "a file in the worktree");

    db = new HiveDb(":memory:");
    db.insertProject({ id: "p1", name: "repo", path: join(base, "repo"), trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertCard({
      id: cardId, projectId: "p1", title: "Page", ideaTitle: "Page", ideaText: "x", lane: "tryit", state: "needs-you",
      branch: "hive/page-1", worktreePath: worktree, brief: null, moveError: null, specPath: null, reviewedSpecHash: null,
      reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null, feedback: null,
      appStopped: false, landing: null, landed: null, shipAfterCheck: false,
    });
    const result: CardResult = {
      what: "The review page.", goesTo: "out/report.md",
      steps: [{ key: "Publish the draft", name: "Publish the draft", when: "yes", readBack: "The page is new." }],
    };
    const run: StepRun = {
      state: null, prepared: "drafts/page.html", ran: null, link: null, found: [], readBy: null, reason: null,
      at: "2026-12-09T10:00:00Z", base: null,
    } as StepRun;
    db.updateCard(cardId, { result, stepRuns: { "Publish the draft": run } });

    const hub = new EventHub();
    const runner = new FakeRunner();
    const role = (name: string) => ({ name, model: "opus", kind: "conversation", instructions: "" });
    const chats = new ProjectChats({ db, hub, runner, role });
    const usage = new UsageService({ source: new FakeUsageSource(), hub });
    const hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, specFormatDir: "/nonexistent", chats });
    const presence = new Presence();
    notifier = new Notifier({ hive, chats, db, hub, sender: new FakeSender(), sounds: new FakeSounds(), presence, ports: [], hivePort: 4317, log: () => {} });
    server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ports: [0], chats, usage, notifier, presence }).listen(0, "127.0.0.1", () => resolve(s));
    });
    port = (server.address() as AddressInfo).port;
    server.close();
    server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ports: [port], chats, usage, notifier, presence }).listen(port, "127.0.0.1", () => resolve(s));
    });
  });
  afterEach(() => {
    notifier.close();
    server.close();
    db.close();
    rmSync(base, { recursive: true, force: true });
  });

  const get = (path: string, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; text: string; headers: Record<string, unknown> }>((resolve, reject) => {
      const req = httpRequest({ host: "127.0.0.1", port, method: "GET", path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode!, text, headers: res.headers }));
      });
      req.on("error", reject);
      req.end();
    });
  const url = (file: string) => `/api/cards/${cardId}/result/${file}`;

  it("sends a stored prepared path sandboxed and never cached", async () => {
    const r = await get(url("drafts/page.html"));
    expect(r.status).toBe(200);
    expect(r.text).toBe("<h1>Round three</h1>");
    expect(r.headers["content-security-policy"]).toBe("sandbox allow-scripts allow-forms allow-popups allow-modals");
    expect(r.headers["access-control-allow-origin"]).toBe("*");
    expect(r.headers["cache-control"]).toBe("no-store");
  });

  it("sends the Goes to file", async () => {
    const r = await get(url("out/report.md"));
    expect(r.status).toBe(200);
    expect(r.text).toBe("# The report");
  });

  it("answers 404 for another file in the worktree, a way out, a dotfile, a missing file and an unknown card", async () => {
    for (const path of [
      url("drafts/other.html"), url("notes.txt"), url(".env"), url("%2E%2E/%2E%2E/%2E%2E/page-1/notes.txt"),
      url("drafts/%2E%2E/notes.txt"), url("drafts"), url("missing.html"), "/api/cards/nope/result/drafts/page.html",
    ]) {
      const r = await get(path);
      expect([path, r.status]).toEqual([path, 404]);
      expect(r.text).not.toContain("SECRET");
      expect(r.text).not.toContain("a file in the worktree");
      expect(r.text).not.toContain("Not listed");
    }
  });

  it("lets Origin: null through on the result route alone, and refuses other sites", async () => {
    expect((await get(url("drafts/page.html"), { origin: "null" })).status).toBe(200);
    expect((await get(url("drafts/page.html"), { origin: "https://example.com" })).status).toBe(403);
    expect((await get("/api/board", { origin: "null" })).status).toBe(403);
    expect((await get(`/api/cards/${cardId}`, { origin: "null" })).status).toBe(403);
    // The keyed twin passes only for a paired phone's key: an unknown key reaches nothing.
    const twin = await get(`/api/m/not-a-key/cards/${cardId}/result/drafts/page.html`, { origin: "null" });
    expect(twin.status).not.toBe(200);
    expect(twin.text).not.toContain("Round three");
  });
});
