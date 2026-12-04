// GET /api/usage/history (docs/specs/2026-12-03-usage-history-on-the-usage-page.md, What the page gets): the route
// answers the history read from a temp transcripts folder, and 404 when the hive runs without it.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp, type AppOptions } from "./app";
import { ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { Notifier, Presence } from "./notifications";
import { FakeProbe, FakeRunner, FakeSender, FakeSounds, FakeUsageSource, removeTemp } from "./testing";
import { UsageService } from "./usage";
import { UsageHistory } from "./usage/history";

describe("GET /api/usage/history", () => {
  let root: string;
  let db: HiveDb;
  let hub: EventHub;
  let notifier: Notifier;
  let servers: Server[];
  let base: Omit<AppOptions, "ports">;
  let hive: Hive;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "hive-usage-route-"));
    db = new HiveDb(":memory:");
    hub = new EventHub();
    const runner = new FakeRunner();
    const role = (name: string) => ({ name, model: "opus", kind: "conversation", instructions: "" });
    const chats = new ProjectChats({ db, hub, runner, role });
    hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, specFormatDir: "/nonexistent", chats });
    const presence = new Presence();
    notifier = new Notifier({
      hive, chats, db, hub, sender: new FakeSender(), sounds: new FakeSounds(), presence, ports: [5173], hivePort: 4317, log: () => {},
    });
    base = { chats, usage: new UsageService({ source: new FakeUsageSource(), hub }), notifier, presence };
    servers = [];
  });
  afterEach(() => {
    notifier.close();
    for (const s of servers) s.close();
    db.close();
    removeTemp(root);
  });

  /** Listens on a free port that the guard accepts, and answers GET path. */
  async function get(options: Omit<AppOptions, "ports">, path: string): Promise<{ status: number; body: any }> {
    const probe = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ...options, ports: [0] }).listen(0, "127.0.0.1", () => resolve(s));
    });
    const port = (probe.address() as AddressInfo).port;
    probe.close();
    const server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ...options, ports: [port] }).listen(port, "127.0.0.1", () => resolve(s));
    });
    servers.push(server);
    return new Promise((resolve, reject) => {
      const req = httpRequest({ host: "127.0.0.1", port, method: "GET", path, headers: { host: `127.0.0.1:${port}` } }, (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode!, body: text ? JSON.parse(text) : null }));
      });
      req.on("error", reject);
      req.end();
    });
  }

  it("answers the history read from the transcripts folder", async () => {
    const folder = join(root, "projects");
    mkdirSync(join(folder, "C--repo"), { recursive: true });
    const at = new Date().toISOString();
    const line = (id: string, output: number) => `${JSON.stringify({
      type: "assistant", timestamp: at, sessionId: "s", cwd: join(root, "gone"),
      message: { id, model: "claude-opus-5-5", usage: { input_tokens: 0, output_tokens: output } },
    })}\n`;
    writeFileSync(join(folder, "C--repo", "a.jsonl"), line("msg_1", 1_000_000) + line("msg_1", 1_000_000) + line("msg_2", 500_000));
    const history = new UsageHistory({ db, hub, folder, projects: () => [] });
    await history.scan();

    const r = await get({ ...base, history }, "/api/usage/history");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: "ready", progress: null, folder });
    expect(r.body.days).toHaveLength(30);
    expect(r.body.hours).toHaveLength(24);
    expect(r.body.heat).toHaveLength(7);
    // Opus output at $20 per million: 1.5M tokens is $30, counted once.
    expect(r.body.projects.today).toEqual({
      top: [{ name: "Other folders", path: null, dollars: 30, tokens: 1_500_000 }],
      rest: { count: 0, dollars: 0, tokens: 0 },
      dollars: 30,
      tokens: 1_500_000,
      unpriced: 0,
    });
    expect(r.body.days[29].dollars).toBe(30);
  });

  it("answers 404 when the hive runs without the history", async () => {
    const r = await get(base, "/api/usage/history");
    expect(r.status).toBe(404);
  });
});
