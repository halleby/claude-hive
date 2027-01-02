import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { ProjectChats } from "./chats";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { Hive } from "./hive";
import { Notifier, Presence } from "./notifications";
import { freePort } from "./remote/harness";
import { policyFor } from "./pagePolicy";
import { Rulebooks } from "./rulebook";
import {
  addOrigin, CAN_SYMLINK, FakeCommandLists, FakeProbe, FakeRunner, FakeSender, FakeSounds, FakeUsageSource, makeRepo, okUsageRead,
  tempImageStore, TINY_PNG, type TempRepo,
} from "./testing";
import { UsageService } from "./usage";
import { subscriptionId } from "./usage/subscription";
import { SubscriptionStore } from "./usage/subscriptions";

interface Reply {
  status: number;
  body: any;
  headers: Record<string, unknown>;
}

describe("the API's local-only guard", () => {
  let server: Server;
  let port: number;
  let db: HiveDb;
  let runner: FakeRunner;
  let usageSource: FakeUsageSource;
  let usage: UsageService;
  let hub: EventHub;
  let subscriptions: SubscriptionStore;
  let sender: FakeSender;
  let sounds: FakeSounds;
  let presence: Presence;
  let notifier: Notifier;
  let hive: Hive;
  let commandLists: FakeCommandLists;

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    commandLists = new FakeCommandLists();
    hub = new EventHub();
    runner = new FakeRunner();
    usageSource = new FakeUsageSource();
    const role = (name: string) => ({ name, model: "opus", kind: "conversation", instructions: "" });
    const chats = new ProjectChats({ db, hub, runner, role });
    subscriptions = new SubscriptionStore(db);
    usage = new UsageService({ source: usageSource, hub, subscriptions });
    hive = new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, specFormatDir: "/nonexistent", chats,
      commands: commandLists,
    });
    sender = new FakeSender();
    sounds = new FakeSounds();
    presence = new Presence();
    notifier = new Notifier({ hive, chats, db, hub, sender, sounds, presence, ports: [5173], hivePort: 4317, log: () => {} });
    server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ports: [0], chats, usage, notifier, presence }).listen(0, "127.0.0.1", () => resolve(s));
    });
    port = (server.address() as AddressInfo).port;
    // The guard needs the real port, which is only known once listening.
    server.close();
    server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ports: [port, 5173], chats, usage, notifier, presence }).listen(port, "127.0.0.1", () => resolve(s));
    });
  });
  afterEach(() => {
    notifier.close();
    server.close();
    db.close();
  });

  const send = (method: string, path: string, headers: Record<string, string>, body?: string) =>
    new Promise<Reply>((resolve, reject) => {
      const req = httpRequest({ host: "127.0.0.1", port, method, path, headers }, (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode!, body: text ? JSON.parse(text) : null, headers: res.headers }));
      });
      req.on("error", reject);
      if (body) req.write(body);
      req.end();
    });

  it("answers its own page", async () => {
    const r = await send("GET", "/api/health", { host: `127.0.0.1:${port}` });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: "ok" });
    expect(r.headers["access-control-allow-origin"]).toBeUndefined();
    // No other page may draw the hive inside itself (docs/changelog/2026-12-23-security-review-fixes.md), and the page
    // loads nothing but the hive's own files (docs/changelog/2026-12-23-page-content-security-policy.md).
    expect(r.headers).toMatchObject({
      "content-security-policy": policyFor([]), "x-frame-options": "DENY", "x-content-type-options": "nosniff",
    });
  });

  it("answers the held plan usage at once, and starts no read (docs/specs/2026-11-29-usage-status.md)", async () => {
    const r = await send("GET", "/api/usage", { host: `127.0.0.1:${port}` });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      status: "reading", account: null, windows: [], tips: null, readAt: null, error: null, nextReadAt: null, limit: null, others: [],
    });
    expect(usageSource.calls).toBe(0);
    // After a read, it answers what that read left.
    await usage.read();
    expect(usageSource.calls).toBe(1);
    const after = await send("GET", "/api/usage", { host: `127.0.0.1:${port}` });
    expect(after.body).toEqual(usage.info());
    expect(after.body.status).toBe("ok");
    expect(after.body.windows.map((w: { label: string; percent: number }) => [w.label, w.percent])).toEqual([
      ["Current session", 16],
      ["Current week (all models)", 2],
    ]);
    expect(usageSource.calls).toBe(1);
  });

  // docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md: Retry all.
  it("answers Retry all with the usage as it now stands, and refuses it from another origin", async () => {
    const r = await send("POST", "/api/usage/retry-all", { host: `127.0.0.1:${port}` });
    expect(r.status).toBe(200);
    expect(r.body).toEqual(usage.info());
    expect(r.body.limit).toBeNull();
    const foreign = await send("POST", "/api/usage/retry-all", { host: `127.0.0.1:${port}`, origin: "https://example.com" });
    expect(foreign.status).toBe(403);
  });

  // docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per subscription: Refresh.
  it("answers Refresh with the usage once the read is applied, after usage.updated, and refuses it from another origin", async () => {
    const sent: unknown[] = [];
    hub.subscribe((e) => {
      if (e.type === "usage.updated") sent.push(e.usage);
    });
    const r = await send("POST", "/api/usage/refresh", { host: `127.0.0.1:${port}` });
    expect(r.status).toBe(200);
    expect(usageSource.calls).toBe(1);
    expect(sent).toHaveLength(1);
    expect(r.body.status).toBe("ok");
    expect(r.body).toEqual(usage.info());
    const foreign = await send("POST", "/api/usage/refresh", { host: `127.0.0.1:${port}`, origin: "https://example.com" });
    expect(foreign.status).toBe(403);
    expect(usageSource.calls).toBe(1);
  });

  it("answers Refresh with 200 and a failed read when the source throws", async () => {
    usageSource.read = async () => {
      throw new Error("getaddrinfo ENOTFOUND claude.ai");
    };
    const r = await send("POST", "/api/usage/refresh", { host: `127.0.0.1:${port}` });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("failed");
    expect(r.body.error).toContain("ENOTFOUND");
  });

  // Forget.
  it("forgets a stored subscription by id, tells every page, and answers the usage without it", async () => {
    const at = "2026-12-06T13:05:00.000Z";
    const acme = { id: subscriptionId("Acme"), name: "Acme", plan: "Max plan" };
    const corvus = { id: subscriptionId("FOSS (Corvus)"), name: "FOSS (Corvus)", plan: "Team plan" };
    subscriptions.put(acme, [], at);
    subscriptions.put(corvus, [], at);
    const sent: unknown[] = [];
    hub.subscribe((e) => {
      if (e.type === "usage.updated") sent.push(e.usage);
    });
    const r = await send("DELETE", `/api/usage/subscriptions/${acme.id}`, { host: `127.0.0.1:${port}` });
    expect(r.status).toBe(200);
    expect(r.body).toEqual(usage.info());
    expect(r.body.others.map((s: { name: string }) => s.name)).toEqual(["FOSS (Corvus)"]);
    expect(sent).toEqual([r.body]);
    const again = await send("DELETE", `/api/usage/subscriptions/${acme.id}`, { host: `127.0.0.1:${port}` });
    expect(again.status).toBe(404);
    expect(again.body).toEqual({ error: "No such subscription." });
    expect(sent).toHaveLength(1);
  });

  it("refuses Forget with 409 while the usage is fixed from a file, and keeps the stored subscription", async () => {
    const acme = { id: subscriptionId("Acme"), name: "Acme", plan: "Max plan" };
    subscriptions.put(acme, [], "2026-12-06T13:05:00.000Z");
    vi.spyOn(usage, "isFixed").mockReturnValue(true);
    const r = await send("DELETE", `/api/usage/subscriptions/${acme.id}`, { host: `127.0.0.1:${port}` });
    expect([r.status, r.body]).toEqual([409, { error: "The usage is fixed from a file, so there's nothing to forget." }]);
    expect(subscriptions.list().map((s) => s.id)).toEqual([acme.id]);
  });

  it("answers 404 No such subscription. for an id nobody stored, and refuses Forget from another origin", async () => {
    const id = subscriptionId("Acme");
    subscriptions.put({ id, name: "Acme", plan: null }, [], "2026-12-06T13:05:00.000Z");
    const unknown = await send("DELETE", "/api/usage/subscriptions/0123456789abcdef", { host: `127.0.0.1:${port}` });
    expect(unknown.status).toBe(404);
    expect(unknown.body).toEqual({ error: "No such subscription." });
    const foreign = await send("DELETE", `/api/usage/subscriptions/${id}`, { host: `127.0.0.1:${port}`, origin: "https://example.com" });
    expect(foreign.status).toBe(403);
    expect(subscriptions.get(id)).toBeDefined();
  });

  it("holds no @ in GET /api/usage or the stored setting for a personal account", async () => {
    usageSource.reads.push(okUsageRead(16, 2, "", {
      organization: "x@y.com's Organization", subscriptionType: "Claude Max", email: "x@y.com",
    }));
    const refreshed = await send("POST", "/api/usage/refresh", { host: `127.0.0.1:${port}` });
    expect(refreshed.body.account).toEqual({ id: subscriptionId("x@y.com's Organization"), name: "Personal", plan: "Max plan" });
    const r = await send("GET", "/api/usage", { host: `127.0.0.1:${port}` });
    expect(JSON.stringify(r.body)).not.toContain("@");
    expect(JSON.stringify(refreshed.body)).not.toContain("@");
    const stored = db.getSetting("usageSubscriptions");
    expect(stored).toBeTruthy();
    expect(JSON.stringify(stored)).not.toContain("@");
  });

  it("serves For you", async () => {
    const r = await send("GET", "/api/for-you", { host: `127.0.0.1:${port}` });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ items: [], chats: [] });
  });

  // docs/specs/2026-11-29-tokens-page-per-card-tokens-agents-and-d.md
  it("refuses the tokens of a card that doesn't exist with a 404", async () => {
    const r = await send("GET", "/api/cards/nope/tokens", { host: `127.0.0.1:${port}` });
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ error: expect.any(String) });
  });

  // docs/specs/2026-12-01-a-card-s-lane-history-with-times.md
  it("refuses the lane history of a card that doesn't exist with a 404", async () => {
    const r = await send("GET", "/api/cards/nope/visits", { host: `127.0.0.1:${port}` });
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ error: expect.any(String) });
  });

  // docs/changelog/2026-12-23-stats-page.md
  it("serves the Stats view: this week, no cells and no starts on an empty hive", async () => {
    const r = await send("GET", "/api/stats", { host: `127.0.0.1:${port}` });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      weeks: [expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)],
      cells: [],
      starts: { tokens: null, tester: null, smallBugs: null, seeder: null },
    });
  });

  it("serves the roles, with the ones still to be written even when roles/ gives none", async () => {
    const r = await send("GET", "/api/roles", { host: `127.0.0.1:${port}` });
    expect(r.status).toBe(200);
    // The tester has its own role file now (docs/specs/2026-12-02-tester-in-check-for-web-apps.md): only the manager is planned.
    expect(r.body.roles.map((role: { name: string }) => role.name)).toEqual(["manager"]);
  });

  it("refuses a foreign Host, as DNS rebinding would send", async () => {
    const r = await send("GET", "/api/board", { host: `evil.example:${port}` });
    expect(r.status).toBe(403);
  });

  it("refuses a foreign Origin but accepts the dev page's", async () => {
    const json = { host: `127.0.0.1:${port}`, "content-type": "application/json" };
    const foreign = await send("POST", "/api/projects", { ...json, origin: "https://evil.example" }, '{"path":"/"}');
    expect(foreign.status).toBe(403);
    const dev = await send("POST", "/api/projects", { ...json, origin: "http://localhost:5173" }, '{"path":"nope"}');
    expect(dev.status).toBe(400); // past the guard, refused by the hive itself
  });

  // docs/changelog/2026-12-11-network-paths-and-cross-site-requests-refused.md
  it("refuses another site's API request that carries no Origin, as an image or a redirect sends it", async () => {
    const host = `127.0.0.1:${port}`;
    for (const site of ["cross-site", "same-site"]) {
      for (const path of ["/api/folders?path=/", "/API/board", "//api/board", "/%61pi/board"]) {
        const r = await send("GET", path, { host, "sec-fetch-site": site });
        expect([site, path, r.status]).toEqual([site, path, 403]);
      }
    }
    // The page's own requests, a typed address and a request that isn't a browser's go on.
    for (const site of ["same-origin", "none"]) {
      expect((await send("GET", "/api/board", { host, "sec-fetch-site": site })).status).toBe(200);
    }
    expect((await send("GET", "/api/board", { host })).status).toBe(200);
  });

  // docs/specs/2026-11-29-notifications-when-a-card-needs-you.md
  describe("settings and presence", () => {
    const own = () => ({ host: `127.0.0.1:${port}`, "content-type": "application/json", origin: `http://127.0.0.1:${port}` });

    /** An open /api/events stream, once its first line has arrived. Destroy it to close it. */
    const openStream = (path: string) =>
      new Promise<ReturnType<typeof httpRequest>>((resolve, reject) => {
        const req = httpRequest({ host: "127.0.0.1", port, method: "GET", path, headers: { host: `127.0.0.1:${port}` } }, (res) => {
          res.once("data", () => resolve(req));
        });
        req.on("error", (error) => {
          if ((error as NodeJS.ErrnoException).code !== "ECONNRESET") reject(error);
        });
        req.end();
      });

    it("answers the switches, all on, with macOS default, today's texts, the helper's status and the sounds", async () => {
      const r = await send("GET", "/api/settings", { host: `127.0.0.1:${port}` });
      expect(r.status).toBe(200);
      expect(r.body).toEqual({
        notifications: {
          enabled: true,
          kinds: { questions: true, stuck: true, "usage-limit": true, "your-turn": true, ready: true, "chat-questions": true, landed: true },
          sound: "default",
          quietInFront: true,
          texts: { title: "{project}", subtitle: "{card}", message: "{what}" },
        },
        status: sender.state,
        sounds: ["Basso", "Glass", "Hero", "Tink"],
      });
    });

    it("reads the status as a page load, and afresh for ?check=1 (docs/specs/2026-12-02-notifications-on-windows.md)", async () => {
      await send("GET", "/api/settings", { host: `127.0.0.1:${port}` });
      expect(sender.statusCalls.at(-1)).toEqual({ fresh: "page" });
      const checked = await send("GET", "/api/settings?check=1", { host: `127.0.0.1:${port}` });
      expect(checked.status).toBe(200);
      expect(sender.statusCalls.at(-1)).toEqual({ fresh: true });
    });

    it("serves the sound that will actually play: a stored name missing from the folder as macOS default", async () => {
      db.setSetting("notifications", { sound: "Submarine" });
      const r = await send("GET", "/api/settings", { host: `127.0.0.1:${port}` });
      expect(r.body.notifications.sound).toBe("default");
    });

    it("saves a patch and sends settings.updated, and refuses a value that isn't a boolean", async () => {
      const seen: unknown[] = [];
      hub.subscribe((e) => seen.push(e));
      const r = await send("PATCH", "/api/settings", own(), JSON.stringify({ notifications: { kinds: { stuck: false } } }));
      expect(r.status).toBe(200);
      expect(r.body.notifications.kinds.stuck).toBe(false);
      expect(seen).toEqual([{ type: "settings.updated", settings: r.body }]);
      const bad = await send("PATCH", "/api/settings", own(), JSON.stringify({ notifications: { sound: "loud" } }));
      expect(bad).toMatchObject({ status: 400, body: { error: "sound must be none, default or the name of a system sound." } });
      expect((await send("GET", "/api/settings", { host: `127.0.0.1:${port}` })).body.notifications.sound).toBe("default");
      const glass = await send("PATCH", "/api/settings", own(), JSON.stringify({
        notifications: { sound: "Glass", texts: { title: "{project} · {lane}" } },
      }));
      expect(glass.body.notifications).toMatchObject({
        sound: "Glass", texts: { title: "{project} · {lane}", subtitle: "{card}", message: "{what}" },
      });
    });

    it("sends a test notification and answers with its outcome", async () => {
      const ok = await send("POST", "/api/settings/test", own());
      expect(ok).toMatchObject({ status: 200, body: { ok: true } });
      expect(sender.sent[0]).toMatchObject({ subtitle: "Adjustable printer font size", open: "http://127.0.0.1:4317/settings" });
      sender.next = { ok: false, message: "Notifications are turned off for this application." };
      const failed = await send("POST", "/api/settings/test", own());
      expect(failed.body).toEqual({ ok: false, message: "Notifications are turned off for this application." });
    });

    it("plays a listed sound, refuses macOS default with 400, and refuses a foreign Origin", async () => {
      const played = await send("POST", "/api/settings/sound", own(), JSON.stringify({ sound: "Glass" }));
      expect(played).toMatchObject({ status: 200, body: { ok: true } });
      expect(sounds.played).toEqual(["Glass"]);
      const byDefault = await send("POST", "/api/settings/sound", own(), JSON.stringify({ sound: "default" }));
      expect(byDefault.status).toBe(400);
      const foreign = await send("POST", "/api/settings/sound", { ...own(), origin: "https://evil.example" },
        JSON.stringify({ sound: "Glass" }));
      expect(foreign.status).toBe(403);
      expect(sounds.played).toEqual(["Glass"]);
    });

    it("refuses a presence report from a foreign Origin, and one that isn't a tab and a boolean", async () => {
      const body = JSON.stringify({ tab: "t1", inFront: true });
      const foreign = await send("POST", "/api/presence", { ...own(), origin: "https://evil.example" }, body);
      expect(foreign.status).toBe(403);
      for (const bad of [{ tab: "t1" }, { tab: "", inFront: true }, { tab: 3, inFront: true }, { tab: "t1", inFront: "yes" }]) {
        expect((await send("POST", "/api/presence", own(), JSON.stringify(bad))).status).toBe(400);
      }
      expect(db.getSetting("pageOrigin")).toBeUndefined();
    });

    it("saves the page's origin, and counts a tab in front only while its event stream is open", async () => {
      const body = JSON.stringify({ tab: "t1", inFront: true });
      // No stream yet: accepted, and changes nothing but the origin.
      expect((await send("POST", "/api/presence", own(), body)).status).toBe(200);
      expect(presence.anyInFront()).toBe(false);
      expect(db.getSetting("pageOrigin")).toBe(`http://127.0.0.1:${port}`);

      const stream = await openStream("/api/events?tab=t1");
      expect((await send("POST", "/api/presence", own(), body)).status).toBe(200);
      expect(presence.anyInFront()).toBe(true);

      stream.destroy();
      const start = Date.now();
      while (presence.anyInFront() && Date.now() - start < 2000) await new Promise((r) => setTimeout(r, 10));
      expect(presence.anyInFront()).toBe(false);
    });

    it("keeps a stream with no tab working as before", async () => {
      const stream = await openStream("/api/events");
      expect(presence.anyInFront()).toBe(false);
      stream.destroy();
    });
  });

  // docs/specs/2026-11-28-folder-autocomplete-and-git-init-when-ad.md
  describe("folders for a project", () => {
    let dir: string;
    beforeEach(() => {
      dir = realpathSync(mkdtempSync(join(tmpdir(), "hive-api-folders-")));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("completes a typed path with folder names only, behind the guard", async () => {
      mkdirSync(join(dir, "src"));
      writeFileSync(join(dir, "secret.txt"), "x");
      const path = `/api/folders?path=${encodeURIComponent(`${dir}/`)}`;
      const r = await send("GET", path, { host: `127.0.0.1:${port}` });
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ folders: [{ name: "src", value: `${dir}/src/` }], more: 0 });
      expect((await send("GET", path, { host: `evil.example:${port}` })).status).toBe(403);
    });

    it("answers 200 { missing } for a project path that doesn't exist", async () => {
      const missing = join(dir, "new");
      const json = { host: `127.0.0.1:${port}`, "content-type": "application/json" };
      const r = await send("POST", "/api/projects", json, JSON.stringify({ path: missing }));
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ missing });
    });
  });

  // docs/changelog/2026-12-23-command-list-with-slash.md
  describe("commands for a box", () => {
    const own = () => ({ host: `127.0.0.1:${port}` });
    const command = { name: "compact", description: "Compact", argumentHint: "", aliases: [], builtin: true };
    // A folder that is there: a worktree whose folder is gone lists nothing, and nothing is run in this one.
    const worktree = process.cwd();
    const card = (id: string, worktreePath: string | null) =>
      db.insertCard({
        id, projectId: "p1", title: id, ideaTitle: id, ideaText: "x", lane: "refine", state: "needs-you",
        branch: worktreePath ? `hive/${id}` : null, worktreePath, brief: null, moveError: null, specPath: null,
        reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null,
        feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false,
      });
    const removing = () => (hive as unknown as { removingProjects: Set<string> }).removingProjects.add("p1");
    beforeEach(() => {
      db.insertProject({ id: "p1", name: "repo", path: "/nowhere/repo", trustWarning: false, color: "blue", icon: "anchor", notify: true });
      commandLists.set(worktree, [command]);
      commandLists.set("/nowhere/repo", [command]);
    });

    it("lists a card's worktree, and answers [] without reading when it has none or its folder is gone", async () => {
      card("c1", worktree);
      card("c2", null);
      card("c3", join(worktree, "gone"));
      expect(await send("GET", "/api/cards/c1/commands", own())).toMatchObject({ status: 200, body: { commands: [command] } });
      expect(commandLists.reads).toEqual([worktree]);
      expect(await send("GET", "/api/cards/c2/commands", own())).toMatchObject({ status: 200, body: { commands: [] } });
      expect(await send("GET", "/api/cards/c3/commands", own())).toMatchObject({ status: 200, body: { commands: [] } });
      expect(commandLists.reads).toHaveLength(1);
    });

    it("answers 404 for an unknown card, one being deleted, and one whose project is being removed, reading nothing", async () => {
      card("c1", worktree);
      expect((await send("GET", "/api/cards/nope/commands", own())).status).toBe(404);
      const deleting = (hive as unknown as { deleting: Set<string> }).deleting;
      deleting.add("c1");
      expect((await send("GET", "/api/cards/c1/commands", own())).status).toBe(404);
      deleting.delete("c1");
      removing();
      expect(await send("GET", "/api/cards/c1/commands", own())).toMatchObject({ status: 404, body: { error: "No such project." } });
      expect(commandLists.reads).toEqual([]);
    });

    it("lists a project's checkout, and answers 404 for an unknown project or one being removed", async () => {
      expect(await send("GET", "/api/projects/p1/commands", own())).toMatchObject({ status: 200, body: { commands: [command] } });
      expect(commandLists.reads).toEqual(["/nowhere/repo"]);
      expect((await send("GET", "/api/projects/nope/commands", own())).status).toBe(404);
      removing();
      expect(await send("GET", "/api/projects/p1/commands", own())).toMatchObject({ status: 404, body: { error: "No such project." } });
      expect(commandLists.reads).toHaveLength(1);
    });

    it("answers the cards /hive:read offers for a card, without itself, and for a project (docs/changelog/2026-12-24-hive-list-and-hive-read.md)", async () => {
      card("c1", null);
      card("c2", null);
      const row = (id: string) => ({ id, title: id, lane: "refine", at: expect.any(String) });
      expect(await send("GET", "/api/cards/c1/readable-cards", own())).toMatchObject({ status: 200, body: { cards: [row("c2")] } });
      const all = await send("GET", "/api/projects/p1/readable-cards", own());
      expect(all).toMatchObject({ status: 200 });
      expect((all.body as { cards: unknown[] }).cards).toHaveLength(2);
      expect((await send("GET", "/api/cards/nope/readable-cards", own())).status).toBe(404);
      removing();
      expect(await send("GET", "/api/projects/p1/readable-cards", own())).toMatchObject({ status: 404, body: { error: "No such project." } });
      expect(await send("GET", "/api/cards/c1/readable-cards", own())).toMatchObject({ status: 404, body: { error: "No such project." } });
    });
  });

  // docs/changelog/2026-12-23-file-list-with-at.md
  describe("files for a box", () => {
    let repo: TempRepo;
    const own = () => ({ host: `127.0.0.1:${port}` });
    const card = (id: string, lane: "ideas" | "refine", worktreePath: string | null) =>
      db.insertCard({
        id, projectId: "p1", title: id, ideaTitle: id, ideaText: "x", lane, state: "needs-you",
        branch: worktreePath ? `hive/${id}` : null, worktreePath, brief: null, moveError: null, specPath: null,
        reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null,
        feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false,
      });
    beforeEach(() => {
      repo = makeRepo();
      db.insertProject({ id: "p1", name: "repo", path: repo.root, trustWarning: false, color: "blue", icon: "anchor", notify: true });
    });
    afterEach(() => repo.cleanup());

    it("answers a card in Refine from its worktree, new untracked files included", async () => {
      const wt = await git.createCardWorktree(repo.root, "font");
      mkdirSync(join(wt.worktreePath, "docs/specs"), { recursive: true });
      writeFileSync(join(wt.worktreePath, "docs/specs/new-spec.md"), "# spec\n");
      card("c1", "refine", wt.worktreePath);
      const r = await send("GET", "/api/cards/c1/files?q=new-spec", own());
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ from: "worktree", projectName: "repo", more: 0 });
      expect(r.body.entries[0]).toEqual({ path: "docs/specs/new-spec.md", folder: false, hit: [0, 8] });
    });

    it("answers a card in Ideas from the project's main, leaving out a file only in the checkout", async () => {
      writeFileSync(join(repo.root, "draft.txt"), "x");
      card("c2", "ideas", null);
      const r = await send("GET", "/api/cards/c2/files?q=", own());
      expect(r.body.from).toBe("base");
      expect(r.body.entries.map((e: any) => e.path)).toEqual(["app.txt"]);
      expect((await send("GET", "/api/cards/c2/files?q=draft", own())).body.entries).toEqual([]);
    });

    it("lists a project's checkout, folders first, and leaves out what git ignores", async () => {
      mkdirSync(join(repo.root, "node_modules"));
      writeFileSync(join(repo.root, "node_modules/x"), "x");
      writeFileSync(join(repo.root, ".env"), "SECRET=1");
      writeFileSync(join(repo.root, ".gitignore"), "node_modules/\n.env\n");
      mkdirSync(join(repo.root, "src"));
      writeFileSync(join(repo.root, "src/a.ts"), "x");
      const top = await send("GET", "/api/projects/p1/files?from=checkout&q=", own());
      expect(top.status).toBe(200);
      expect(top.body.from).toBe("checkout");
      expect(top.body.entries.map((e: any) => e.path)).toEqual(["src/", ".gitignore", "app.txt"]);
      expect(top.body.entries[0]).toEqual({ path: "src/", folder: true, hit: null });
      for (const q of ["node_mod", ".env"]) {
        expect((await send("GET", `/api/projects/p1/files?from=checkout&q=${q}`, own())).body.entries).toEqual([]);
      }
    });

    it("refuses a bad from and a q that isn't one string", async () => {
      card("c2", "ideas", null);
      expect((await send("GET", "/api/projects/p1/files?from=worktree&q=", own())).status).toBe(400);
      expect((await send("GET", "/api/projects/p1/files?q=", own())).status).toBe(400);
      expect((await send("GET", "/api/projects/p1/files?from=base&q=a&q=b", own())).status).toBe(400);
      expect((await send("GET", "/api/cards/c2/files?q=a&q=b", own())).status).toBe(400);
    });

    it("answers 404 for an unknown card or project, and for a card being deleted or a project being removed", async () => {
      card("c2", "ideas", null);
      expect((await send("GET", "/api/cards/nope/files?q=", own())).status).toBe(404);
      expect((await send("GET", "/api/projects/nope/files?from=base&q=", own())).status).toBe(404);
      (hive as unknown as { deleting: Set<string> }).deleting.add("c2");
      expect(await send("GET", "/api/cards/c2/files?q=", own())).toMatchObject({ status: 404, body: { error: "No such card." } });
      (hive as unknown as { removingProjects: Set<string> }).removingProjects.add("p1");
      expect(await send("GET", "/api/projects/p1/files?from=base&q=", own())).toMatchObject({
        status: 404, body: { error: "No such project." },
      });
    });
  });

  it("refuses a body that isn't JSON", async () => {
    const r = await send("POST", "/api/cards", { host: `127.0.0.1:${port}`, "content-type": "text/plain" }, "hi");
    expect(r.status).toBe(415);
  });

  it("accepts a POST without a body", async () => {
    const r = await send("POST", "/api/cards/nope/stop", { host: `localhost:${port}` });
    expect(r.status).toBe(404);
  });

  it("takes a card out of the Land on main queue, refusing one that isn't queued (docs/specs/2026-11-29-queue-land-on-main.md)", async () => {
    db.insertProject({ id: "p1", name: "repo", path: tmpdir(), trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertCard({
      id: "c1", projectId: "p1", title: "Font", ideaTitle: "Font", ideaText: "x", lane: "ship", state: "needs-you",
      branch: "hive/font-1", worktreePath: tmpdir(), brief: null, moveError: null, specPath: null, reviewedSpecHash: null,
      reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null, feedback: null,
      appStopped: false, landing: null, landed: null, shipAfterCheck: false,
    });
    const r = await send("POST", "/api/cards/c1/leave-queue", { host: `127.0.0.1:${port}` });
    expect(r).toMatchObject({ status: 409, body: { error: "The card isn't queued." } });
    db.updateCard("c1", { queueTicket: 1, state: "working" });
    const left = await send("POST", "/api/cards/c1/leave-queue", { host: `127.0.0.1:${port}` });
    expect(left).toMatchObject({ status: 200, body: { id: "c1", state: "needs-you", queuePlace: null } });
  });

  it("runs and stops the run-once, and sets a tick, refusing one outside Try it or too long (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md)", async () => {
    db.insertProject({ id: "p1", name: "repo", path: tmpdir(), trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertCard({
      id: "c1", projectId: "p1", title: "Font", ideaTitle: "Font", ideaText: "x", lane: "tryit", state: "needs-you",
      branch: "hive/font-1", worktreePath: tmpdir(), brief: null, moveError: null, specPath: null, reviewedSpecHash: null,
      reviewApplying: false, plan: null, build: null, check: null, port: 5200, feedback: null,
      setup: {
        status: "done", reason: null, copied: [], leftOut: [], installed: "", start: [], test: "", shared: [], notes: "",
        once: { what: "Install the debug build on the phone", command: "./gradlew installDebug", dir: "." },
      },
      appStopped: false, landing: null, landed: null, shipAfterCheck: false,
    });
    const host = { host: `127.0.0.1:${port}` };
    const json = { ...host, "content-type": "application/json" };
    expect(await send("POST", "/api/cards/c1/app/once/run", host)).toMatchObject({ status: 200, body: { ok: true } });
    expect((await send("GET", "/api/cards/c1", host)).body.once).toMatchObject({ state: "running" });
    expect(await send("POST", "/api/cards/c1/app/once/stop", host)).toMatchObject({ status: 200, body: { ok: true } });
    expect((await send("GET", "/api/cards/c1", host)).body.once).toMatchObject({ state: "stopped", reason: "You stopped it." });

    const tick = await send("PUT", "/api/cards/c1/ticks", json, JSON.stringify({ bullet: "It runs.", mark: "fail" }));
    expect(tick).toMatchObject({ status: 200, body: { ok: true } });
    expect((await send("GET", "/api/cards/c1", host)).body.ticks).toEqual({ "It runs.": "fail" });
    const long = await send("PUT", "/api/cards/c1/ticks", json, JSON.stringify({ bullet: "x".repeat(2001), mark: "pass" }));
    expect(long).toMatchObject({ status: 400, body: { error: "A bullet to tick can be at most 2,000 characters." } });

    db.updateCard("c1", { lane: "ship" });
    const outside = await send("PUT", "/api/cards/c1/ticks", json, JSON.stringify({ bullet: "It runs.", mark: "pass" }));
    expect(outside).toMatchObject({ status: 409, body: { error: "Ticks are kept only while the card is in Try it." } });
    expect((await send("POST", "/api/cards/c1/app/once/run", host)).status).toBe(409);
  });

  it("refuses a chat message while the idea is drafting, and an unknown chat (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md)", async () => {
    db.insertProject({ id: "p1", name: "repo", path: tmpdir(), trustWarning: false, color: "blue", icon: "anchor", notify: true });
    const json = { host: `127.0.0.1:${port}`, "content-type": "application/json" };
    const made = await send("POST", "/api/projects/p1/chats", json, '{"text":"How do cards move?"}');
    expect(made.status).toBe(200);
    const chatId = made.body.id as string;
    runner.last.handlers.onTextBlock("Through moves.ts.");
    await runner.last.end();

    expect((await send("POST", `/api/chats/${chatId}/draft`, { host: `127.0.0.1:${port}` })).status).toBe(200);
    const refused = await send("POST", `/api/chats/${chatId}/messages`, json, '{"text":"And then?"}');
    expect(refused).toMatchObject({ status: 409, body: { error: "Claude is drafting the idea" } });

    const unknown = await send("GET", "/api/chats/nope", { host: `127.0.0.1:${port}` });
    expect(unknown).toMatchObject({ status: 404, body: { error: "No such chat." } });
  });
});

describe("a card's mockup, served (docs/specs/2026-11-28-mockup-lane-and-designer-role.md, Serving the pages)", () => {
  let server: Server;
  let port: number;
  let db: HiveDb;
  let base: string;
  let dir: string;
  let notifier: Notifier;
  const cardId = "card-1";

  beforeEach(async () => {
    // Every worktree sits under <repo>/.claude/worktrees/: a dot-folder that sendFile refuses unless it's the root.
    base = mkdtempSync(join(tmpdir(), "hive-mockup-"));
    const worktree = join(base, "repo", ".claude", "worktrees", "font-1");
    dir = join(worktree, "docs", "mockups", "font-1");
    mkdirSync(join(dir, "js"), { recursive: true });
    writeFileSync(join(dir, "index.html"), "<!doctype html><script type=module src=js/app.js></script><h1>v1</h1>");
    writeFileSync(join(dir, "js", "app.js"), "document.body.append('ran');");
    writeFileSync(join(dir, ".secret"), "hidden");
    writeFileSync(join(worktree, "app.txt"), "outside the folder");
    // A link that leads out of the folder, where this machine can make one: only the 404 test reads it.
    if (CAN_SYMLINK) symlinkSync(join(worktree, "app.txt"), join(dir, "escape.html"));

    db = new HiveDb(":memory:");
    db.insertProject({ id: "p1", name: "repo", path: join(base, "repo"), trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertCard({
      id: cardId, projectId: "p1", title: "Font", ideaTitle: "Font", ideaText: "x", lane: "mockup", state: "needs-you",
      branch: "hive/font-1", worktreePath: worktree, brief: null, moveError: null, specPath: null, reviewedSpecHash: null,
      reviewApplying: false, plan: null, build: null, check: null, setup: null, port: null, feedback: null,
      appStopped: false, landing: null, landed: null, shipAfterCheck: false,
    });
    db.updateCard(cardId, {
      mockup: { folder: "docs/mockups/font-1", current: { kind: "pages", page: "docs/mockups/font-1/index.html" }, kept: null },
    });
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

  /** A GET with the raw text back, since a mockup file isn't JSON. */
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
  const url = (file: string) => `/api/cards/${cardId}/mockup/${file}`;

  it("sends a page sandboxed, with CORS for its own files, and never cached", async () => {
    const r = await get(url("index.html"));
    expect(r.status).toBe(200);
    expect(r.text).toContain("<h1>v1</h1>");
    expect(r.headers["content-type"]).toMatch(/^text\/html/);
    expect(r.headers["content-security-policy"]).toBe("sandbox allow-scripts allow-forms allow-popups allow-modals");
    expect(r.headers["x-frame-options"]).toBeUndefined();
    expect(r.headers["access-control-allow-origin"]).toBe("*");
    expect(r.headers["cache-control"]).toBe("no-store");
  });

  it("shows the designer's latest edit on the next request", async () => {
    await get(url("index.html"));
    writeFileSync(join(dir, "index.html"), "<h1>v2</h1>");
    expect((await get(url("index.html"))).text).toBe("<h1>v2</h1>");
  });

  it("lets the sandboxed page's own requests through with Origin: null, and refuses other sites", async () => {
    const script = await get(url("js/app.js"), { origin: "null" });
    expect(script.status).toBe(200);
    expect(script.headers["content-type"]).toMatch(/javascript/);
    expect((await get(url("js/app.js"), { origin: "https://example.com" })).status).toBe(403);
    // Its requests are another site's by the browser's count, and only its own files answer them.
    expect((await get(url("js/app.js"), { origin: "null", "sec-fetch-site": "cross-site" })).status).toBe(200);
    expect((await get(url("index.html"), { "sec-fetch-site": "cross-site" })).status).toBe(200);
    expect((await get("/api/board", { "sec-fetch-site": "cross-site" })).status).toBe(403);
    // Origin: null reaches nothing but the mockup's files.
    expect((await get("/api/board", { origin: "null" })).status).toBe(403);
    expect((await get(`/api/cards/${cardId}`, { origin: "null" })).status).toBe(403);
  });

  it("answers 404 for a dotfile, a way out of the folder, a missing file, a folder and an unknown card", async () => {
    // The symlink case only where the fixture could make the link; without it escape.html is just a missing file.
    const escape = CAN_SYMLINK ? [url("escape.html")] : [];
    for (const path of [
      url(".secret"), url("%2E%2E/%2E%2E/%2E%2E/app.txt"), url("js/%2E%2E/%2E%2E/%2E%2E/%2E%2E/app.txt"), ...escape,
      url("missing.html"), url("js"), "/api/cards/nope/mockup/index.html",
    ]) {
      const r = await get(path);
      expect([path, r.status]).toEqual([path, 404]);
      expect(r.text).not.toContain("outside the folder");
      expect(r.text).not.toContain("hidden");
    }
  });
});

describe("the projects endpoints (docs/specs/2026-11-28-project-colors-on-a-new-projects-page.md)", () => {
  let server: Server;
  let port: number;
  let db: HiveDb;
  let hive: Hive;
  let notifier: Notifier;

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p1", name: "flux", path: "/nowhere/flux", trustWarning: false, color: "blue", icon: "anchor", notify: true });
    db.insertProject({ id: "p2", name: "hive", path: "/nowhere/hive", trustWarning: false, color: "orange", icon: "anchor", notify: true });
    const hub = new EventHub();
    const runner = new FakeRunner();
    const role = (name: string) => ({ name, model: "opus", kind: "conversation", instructions: "" });
    const chats = new ProjectChats({ db, hub, runner, role });
    const usage = new UsageService({ source: new FakeUsageSource(), hub });
    hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, specFormatDir: "/nonexistent", chats });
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
  });

  const send = (method: string, path: string, body?: unknown) =>
    new Promise<Reply>((resolve, reject) => {
      const headers: Record<string, string> = { host: `127.0.0.1:${port}` };
      if (body !== undefined) headers["content-type"] = "application/json";
      const req = httpRequest({ host: "127.0.0.1", port, method, path, headers }, (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode!, body: text ? JSON.parse(text) : null, headers: res.headers }));
      });
      req.on("error", reject);
      if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });

  it("lists the projects in board order, with their colors", async () => {
    const r = await send("GET", "/api/projects");
    expect(r.status).toBe(200);
    expect(r.body.projects.map((p: { name: string; color: string }) => [p.name, p.color])).toEqual([["flux", "blue"], ["hive", "orange"]]);
  });

  describe("the project order route (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md)", () => {
    it("reorders the projects with PUT /api/projects/order (not read as a project id by the /projects/:id guard), and the list and the board follow", async () => {
      db.insertProject({ id: "p3", name: "third", path: "/nowhere/third", trustWarning: false, color: "green", icon: "anchor", notify: true });
      const names = (b: { projects: { id: string }[] }) => b.projects.map((p) => p.id);
      const put = await send("PUT", "/api/projects/order", { projectIds: ["p3", "p1", "p2"] });
      expect(put.status).toBe(200);
      expect(names(put.body)).toEqual(["p3", "p1", "p2"]);
      expect(names((await send("GET", "/api/projects")).body)).toEqual(["p3", "p1", "p2"]);
      expect(names((await send("GET", "/api/board")).body)).toEqual(["p3", "p1", "p2"]);
    });

    it("keeps a hidden project in its place, and skips unknown ids", async () => {
      db.insertProject({ id: "p3", name: "third", path: "/nowhere/third", trustWarning: false, color: "green", icon: "anchor", notify: true });
      const put = await send("PUT", "/api/projects/order", { projectIds: ["p3", "p1"] });
      expect(put.body.projects.map((p: { id: string }) => p.id)).toEqual(["p3", "p2", "p1"]);
      const unknown = await send("PUT", "/api/projects/order", { projectIds: ["nope", "p1", "p3"] });
      expect(unknown.status).toBe(200);
      expect(unknown.body.projects.map((p: { id: string }) => p.id)).toEqual(["p1", "p2", "p3"]);
    });

    it("answers 400 for a missing body, a non-array, non-strings and duplicates", async () => {
      expect((await send("PUT", "/api/projects/order")).status).toBe(400);
      expect((await send("PUT", "/api/projects/order", {})).status).toBe(400);
      expect((await send("PUT", "/api/projects/order", { projectIds: "p1" })).status).toBe(400);
      expect((await send("PUT", "/api/projects/order", { projectIds: [1, 2] })).status).toBe(400);
      const dup = await send("PUT", "/api/projects/order", { projectIds: ["p1", "p1"] });
      expect(dup).toMatchObject({ status: 400, body: { error: "projectIds must be a list of distinct project ids." } });
    });
  });

  it("switches a project's notifications, and answers 400 for a notify that isn't a boolean", async () => {
    const ok = await send("PATCH", "/api/projects/p1", { notify: false });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ id: "p1", name: "flux", path: "/nowhere/flux", trustWarning: false, color: "blue", icon: "anchor", notify: false, landByItself: false });
    expect((await send("GET", "/api/projects")).body.projects[0].notify).toBe(false);
    const bad = await send("PATCH", "/api/projects/p1", { notify: "no" });
    expect(bad).toMatchObject({ status: 400, body: { error: "notify must be true or false." } });
    expect((await send("PATCH", "/api/projects/p1", {})).status).toBe(400);
  });

  it("changes a color, and answers 400 and 404 with the spec's messages", async () => {
    const ok = await send("PATCH", "/api/projects/p1", { color: "orange" });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ id: "p1", color: "orange" });
    const bad = await send("PATCH", "/api/projects/p1", { color: "navy" });
    expect(bad).toMatchObject({ status: 400, body: { error: "Pick one of the palette's colors." } });
    const missing = await send("PATCH", "/api/projects/nope", { color: "green" });
    expect(missing).toMatchObject({ status: 404, body: { error: "No such project." } });
  });

  it("previews and removes a project, answering { left }", async () => {
    const preview = await send("GET", "/api/projects/p2/removal");
    expect(preview).toMatchObject({ status: 200, body: { cards: 0, unlanded: 0, chats: 0 } });
    const removed = await send("DELETE", "/api/projects/p2");
    expect(removed).toMatchObject({ status: 200, body: { left: [] } });
    expect(db.getProject("p2")).toBeUndefined();
    expect((await send("DELETE", "/api/projects/p2")).status).toBe(404);
  });

  it("lists a project's ideas, and answers 404 for an unknown project (docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md)", async () => {
    const card = hive.createCard("p1", "Bigger font", "Make it adjustable.");
    hive.createCard("p2", "Elsewhere", "Another project's idea.");
    const r = await send("GET", "/api/projects/p1/ideas");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      project: { id: "p1", name: "flux", path: "/nowhere/flux", trustWarning: false, color: "blue", icon: "anchor", notify: true, landByItself: false },
      ideas: [{ card, text: "Make it adjustable.", fromChat: null, deletedWith: { goes: [], stays: [] } }],
    });
    expect(await send("GET", "/api/projects/nope/ideas")).toMatchObject({ status: 404, body: { error: "No such project." } });
  });

  it("says what a project is for its page, null for a folder that doesn't say, and 404 for an unknown one (docs/changelog/2027-01-02-project-page.md)", async () => {
    expect(await send("GET", "/api/projects/p1/about")).toMatchObject({ status: 200, body: { about: null } });
    expect(await send("GET", "/api/projects/nope/about")).toMatchObject({ status: 404, body: { error: "No such project." } });
  });

  // Add & start (docs/specs/2026-11-30-add-start-in-new-idea.md, The server).
  it("answers 400 for a start that isn't a boolean, adding nothing", async () => {
    const bad = await send("POST", "/api/cards", { projectId: "p1", title: "Bigger font", text: "Make it bigger.", start: "yes" });
    expect(bad).toMatchObject({ status: 400, body: { error: "start must be true or false." } });
    expect(db.listCards()).toEqual([]);
  });

  it("adds a card under the page's id, and answers 409 for it again and 400 for an id that isn't a UUID", async () => {
    const id = "5e1d9c7b-3a2f-4e6d-8c0b-1a2b3c4d5e6f";
    const body = { projectId: "p1", title: "Bigger font", text: "Make it bigger.", start: true, id };
    const first = await send("POST", "/api/cards", body);
    expect(first).toMatchObject({ status: 200, body: { id, lane: "ideas" } });
    expect(await send("POST", "/api/cards", body)).toMatchObject(
      { status: 409, body: { error: "That idea was already added." } });
    expect(await send("POST", "/api/cards", { ...body, start: undefined })).toMatchObject({ status: 409 });
    expect(await send("POST", "/api/cards", { ...body, id: "nope" })).toMatchObject(
      { status: 400, body: { error: "id must be a UUID." } });
    expect(db.listCards().map((c) => c.id)).toEqual([id]);
  });

  it("answers a failed start with 200 and the card in Ideas with its reason", async () => {
    // /nowhere/flux isn't a repo, so the worktree can't be made.
    const r = await send("POST", "/api/cards", { projectId: "p1", title: "Bigger font", text: "Make it bigger.", start: true });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ projectId: "p1", title: "Bigger font", lane: "ideas" });
    expect(r.body.moveError).toEqual(expect.any(String));
    expect(r.body.moveError).not.toBe("");
    expect(db.listCards().map((c) => [c.id, c.lane, c.moveError])).toEqual([[r.body.id, "ideas", r.body.moveError]]);
  });

  it("answers 404 to everything about a project while it's being removed", async () => {
    (hive as unknown as { removingProjects: Set<string> }).removingProjects.add("p1");
    for (const [method, path, body] of [
      ["PATCH", "/api/projects/p1", { color: "green" }], ["GET", "/api/projects/p1/removal", undefined],
      ["GET", "/api/projects/p1/ideas", undefined],
      ["DELETE", "/api/projects/p1", undefined], ["POST", "/api/projects/p1/check", undefined],
    ] as const) {
      const r = await send(method, path, body);
      expect([method, path, r.status, r.body]).toEqual([method, path, 404, { error: "No such project." }]);
    }
    expect((await send("GET", "/api/projects")).status).toBe(200);
  });

  // docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Pause before the planner: Sign off takes no options, and a
  // page left open from before the switch, which still sends { pause }, is told to reload.
  it("refuses POST /api/cards/:id/signoff with { pause } and passes an empty body to Hive.signoff", async () => {
    const card = hive.createCard("p1", "Font", "Make the font adjustable.");
    const signoff = vi.spyOn(hive, "signoff").mockResolvedValue(hive.board().cards.find((c) => c.id === card.id)!);
    for (const pause of [true, false, "yes"]) {
      const r = await send("POST", `/api/cards/${card.id}/signoff`, { pause });
      expect([r.status, r.body]).toEqual([400, { error: "Reload the page: pausing is now the Pause before the planner switch." }]);
    }
    expect(signoff).not.toHaveBeenCalled();
    expect((await send("POST", `/api/cards/${card.id}/signoff`)).status).toBe(200);
    expect(signoff).toHaveBeenLastCalledWith(card.id);
  });

  it("sets Pause before the planner with PUT /api/cards/:id/pause-before-planner, in Spec only", async () => {
    const card = hive.createCard("p1", "Font", "Make the font adjustable.");
    const path = `/api/cards/${card.id}/pause-before-planner`;
    for (const on of ["yes", 1, null]) {
      const r = await send("PUT", path, { on });
      expect([r.status, r.body]).toEqual([400, { error: "on must be true or false." }]);
    }
    const outside = await send("PUT", path, { on: true });
    expect([outside.status, outside.body]).toEqual([409, { error: "Pause before the planner is set in Spec." }]);
    db.updateCard(card.id, { lane: "spec" });
    const on = await send("PUT", path, { on: true });
    expect(on.status).toBe(200);
    expect(on.body).toMatchObject({ id: card.id, lane: "spec", pauseBeforePlanner: true });
    expect(db.getCard(card.id)!.pauseBeforePlanner).toBe(true);
    const off = await send("PUT", path, { on: false });
    expect(off.body).toMatchObject({ pauseBeforePlanner: false });
  });
});

describe("a project's rulebook (docs/specs/2026-11-30-project-rulebook-with-rules-per-role.md)", { timeout: 30_000 }, () => {
  let server: Server;
  let port: number;
  let db: HiveDb;
  let hive: Hive;
  let notifier: Notifier;
  let repo: TempRepo;
  let originDir: string;
  let bare: string;
  /** Holds Save at its fetch while set, so a second Save meets the first one running. */
  let gate: Promise<void> | null;

  beforeEach(async () => {
    repo = makeRepo();
    originDir = mkdtempSync(join(tmpdir(), "hive-rulebook-route-"));
    bare = join(originDir, "origin.git");
    addOrigin(repo.root, bare);
    gate = null;
    db = new HiveDb(":memory:");
    db.insertProject({ id: "p1", name: "flux", path: repo.root, trustWarning: false, color: "blue", icon: "anchor", notify: true });
    const hub = new EventHub();
    const runner = new FakeRunner();
    const role = (name: string) => ({ name, model: "opus", kind: "conversation", instructions: "" });
    const rulebooks = new Rulebooks({
      db, hub, roleOrder: () => ["designer"], log: () => {},
      git: { ...git, mainBase: async (root: string, origin?: boolean) => { await gate; return git.mainBase(root, origin); } },
    });
    const chats = new ProjectChats({ db, hub, runner, role });
    const usage = new UsageService({ source: new FakeUsageSource(), hub });
    hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, specFormatDir: "/nonexistent", chats, rulebooks });
    const presence = new Presence();
    notifier = new Notifier({ hive, chats, db, hub, sender: new FakeSender(), sounds: new FakeSounds(), presence, ports: [], hivePort: 4317, log: () => {} });
    const options = { chats, usage, notifier, presence, rulebooks };
    server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ports: [0], ...options }).listen(0, "127.0.0.1", () => resolve(s));
    });
    port = (server.address() as AddressInfo).port;
    server.close();
    server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ports: [port], ...options }).listen(port, "127.0.0.1", () => resolve(s));
    });
  });
  afterEach(() => {
    notifier.close();
    server.close();
    db.close();
    repo.cleanup();
    rmSync(originDir, { recursive: true, force: true });
  });

  const send = (method: string, path: string, body?: unknown) =>
    new Promise<Reply>((resolve, reject) => {
      const headers: Record<string, string> = { host: `127.0.0.1:${port}` };
      if (body !== undefined) headers["content-type"] = "application/json";
      const req = httpRequest({ host: "127.0.0.1", port, method, path, headers }, (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode!, body: text ? JSON.parse(text) : null, headers: res.headers }));
      });
      req.on("error", reject);
      if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });

  const designer = (seen: string | null) => ({ groups: [{ role: "designer", rules: ["Put test data in every mockup."] }], seen });

  it("reads an empty rulebook, and answers 404 for an unknown project", async () => {
    expect(await send("GET", "/api/projects/p1/rulebook")).toMatchObject({
      status: 200, body: { path: "docs/hive/rulebook.md", blob: null, groups: [], unread: 0, changed: null },
    });
    expect(await send("GET", "/api/projects/nope/rulebook")).toMatchObject({ status: 404, body: { error: "No such project." } });
  });

  it("saves, reads back, answers same for the same rulebook, and moved for a stale one", async () => {
    const saved = await send("PUT", "/api/projects/p1/rulebook", designer(null));
    expect(saved).toMatchObject({ status: 200, body: { kind: "saved", pushed: true, checkout: "updated" } });
    const read = await send("GET", "/api/projects/p1/rulebook");
    expect(read.body).toMatchObject({
      blob: saved.body.rulebook.blob, groups: [{ role: "designer", rules: ["Put test data in every mockup."] }],
      changed: { commit: saved.body.commit },
    });
    expect((await send("PUT", "/api/projects/p1/rulebook", designer(read.body.blob))).body).toMatchObject({ kind: "same" });
    const stale = await send("PUT", "/api/projects/p1/rulebook", { groups: [], seen: null });
    expect(stale).toMatchObject({ status: 200, body: { kind: "moved", commit: saved.body.commit } });
    expect((await send("PUT", "/api/projects/p1/rulebook", { groups: "no" })).status).toBe(400);
  });

  it("answers 409 to a second Save while one runs", async () => {
    let release!: () => void;
    gate = new Promise((resolve) => (release = resolve));
    const first = send("PUT", "/api/projects/p1/rulebook", designer(null));
    await new Promise((resolve) => setTimeout(resolve, 100));
    const second = await send("PUT", "/api/projects/p1/rulebook", designer(null));
    expect(second).toMatchObject({ status: 409, body: { error: "A Save of this rulebook is already under way." } });
    release();
    expect((await first).body).toMatchObject({ kind: "saved" });
  });

  it("answers 404 while the project is being removed", async () => {
    (hive as unknown as { removingProjects: Set<string> }).removingProjects.add("p1");
    expect((await send("GET", "/api/projects/p1/rulebook")).status).toBe(404);
    expect((await send("PUT", "/api/projects/p1/rulebook", designer(null))).status).toBe(404);
  });
});

describe("the built page", () => {
  let server: Server;
  let base: string;
  let db: HiveDb;
  let notifier: Notifier;

  afterEach(() => {
    notifier.close();
    server.close();
    db.close();
    rmSync(base, { recursive: true, force: true });
  });

  it("answers a link into the page from a folder under .claude, as a worktree's is", async () => {
    base = mkdtempSync(join(tmpdir(), "hive-page-"));
    const pageDir = join(base, ".claude", "worktrees", "card", "dist");
    mkdirSync(pageDir, { recursive: true });
    writeFileSync(join(pageDir, "index.html"), "<!doctype html><title>Claude Hive</title>");
    db = new HiveDb(":memory:");
    const hub = new EventHub();
    const runner = new FakeRunner();
    const role = (name: string) => ({ name, model: "opus", kind: "conversation", instructions: "" });
    const chats = new ProjectChats({ db, hub, runner, role });
    const usage = new UsageService({ source: new FakeUsageSource(), hub });
    const hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, specFormatDir: "/nonexistent", chats });
    const presence = new Presence();
    notifier = new Notifier({ hive, chats, db, hub, sender: new FakeSender(), sounds: new FakeSounds(), presence, ports: [], hivePort: 4317, log: () => {} });
    server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ports: [0], chats, usage, notifier, presence, pageDir }).listen(0, "127.0.0.1", () => resolve(s));
    });
    const port = (server.address() as AddressInfo).port;
    server.close();
    server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ports: [port], chats, usage, notifier, presence, pageDir }).listen(port, "127.0.0.1", () => resolve(s));
    });
    for (const path of ["/", "/cards/c1", "/settings"]) {
      const text = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = httpRequest({ host: "127.0.0.1", port, path, headers: { host: `127.0.0.1:${port}` } }, (res) => {
          let body = "";
          res.on("data", (c) => (body += c));
          res.on("end", () => resolve({ status: res.statusCode!, body }));
        });
        req.on("error", reject);
        req.end();
      });
      expect(text.status).toBe(200);
      expect(text.body).toContain("<title>Claude Hive</title>");
    }
  });
});

describe("pasted images (docs/changelog/2026-12-23-pasted-images.md)", () => {
  let server: Server;
  let port: number;
  let db: HiveDb;
  let hive: Hive;
  let notifier: Notifier;
  let images: ReturnType<typeof tempImageStore>;

  beforeEach(async () => {
    db = new HiveDb(":memory:");
    const hub = new EventHub();
    const runner = new FakeRunner();
    const role = (name: string) => ({ name, model: "opus", kind: "conversation", instructions: "" });
    images = tempImageStore(db);
    const chats = new ProjectChats({ db, hub, runner, role, images });
    const usage = new UsageService({ source: new FakeUsageSource(), hub, subscriptions: new SubscriptionStore(db) });
    hive = new Hive({ db, hub, git, runner, probe: new FakeProbe(), role, specFormatDir: "/nonexistent", chats, images });
    const presence = new Presence();
    notifier = new Notifier({
      hive, chats, db, hub, sender: new FakeSender(), sounds: new FakeSounds(), presence, ports: [5173], hivePort: 4317, log: () => {},
    });
    port = await freePort();
    server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ports: [port], chats, usage, notifier, presence, images }).listen(port, "127.0.0.1", () => resolve(s));
    });
  });
  afterEach(() => {
    notifier.close();
    server.close();
    hive.close();
    db.close();
  });

  const send = (method: string, path: string, body?: string, type = "application/json") =>
    new Promise<{ status: number; raw: Buffer; headers: Record<string, unknown> }>((resolve, reject) => {
      const headers: Record<string, string> = { host: `127.0.0.1:${port}` };
      if (body !== undefined) headers["content-type"] = type;
      const req = httpRequest({ host: "127.0.0.1", port, method, path, headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode!, raw: Buffer.concat(chunks), headers: res.headers }));
      });
      req.on("error", reject);
      if (body !== undefined) req.write(body);
      req.end();
    });
  const json = (raw: Buffer) => JSON.parse(raw.toString("utf8"));

  it("takes a 4 MiB base64 PNG under the 6 MB limit, while another route still refuses a body over 1 MB", async () => {
    const png = Buffer.concat([TINY_PNG, Buffer.alloc(3_900_000)]);
    const up = await send("POST", "/api/images", JSON.stringify({ data: png.toString("base64") }));
    expect(up.status).toBe(200);
    const { id } = json(up.raw);
    expect(images.read(id)?.bytes.length).toBe(png.length);

    const big = await send("POST", "/api/cards", JSON.stringify({ projectId: "p", title: "t", text: "x".repeat(1_100_000) }));
    expect(big.status).toBe(413);
  });

  it("answers 415 for a PDF's bytes and 400 for data that isn't base64", async () => {
    const pdf = await send("POST", "/api/images", JSON.stringify({ data: Buffer.from("%PDF-1.7\n").toString("base64") }));
    expect(pdf.status).toBe(415);
    expect(json(pdf.raw).error).toBe("Only PNG, JPEG, GIF and WebP images go in.");
    expect((await send("POST", "/api/images", JSON.stringify({ data: "not base64!" }))).status).toBe(400);
    expect((await send("POST", "/api/images", JSON.stringify({}))).status).toBe(400);
  });

  it("still answers the guard's 415 to a body that isn't JSON", async () => {
    const r = await send("POST", "/api/images", TINY_PNG.toString("latin1"), "image/png");
    expect(r.status).toBe(415);
    expect(json(r.raw).error).toBe("Request bodies must be JSON.");
  });

  it("serves an image with its type, nosniff and a cache for good, and 404 for an unknown id", async () => {
    const { id } = json((await send("POST", "/api/images", JSON.stringify({ data: TINY_PNG.toString("base64") }))).raw);
    const r = await send("GET", `/api/images/${id}`);
    expect(r.status).toBe(200);
    expect(r.raw).toEqual(TINY_PNG);
    expect(r.headers["content-type"]).toBe("image/png");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["cache-control"]).toBe("private, max-age=31536000, immutable");
    expect(r.headers["content-security-policy"]).toBe("default-src 'none'; sandbox; frame-ancestors 'none'");
    expect((await send("GET", "/api/images/0b6d7c4e-1f2a-4b3c-8d9e-0a1b2c3d4e5f")).status).toBe(404);
    expect((await send("GET", "/api/images/..%2F..%2Fhive.db")).status).toBe(404);
  });

  it("answers 415 for an SVG and an HTML page: neither is ever stored or served", async () => {
    for (const page of ["<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>", "<!doctype html><script>1</script>"]) {
      const r = await send("POST", "/api/images", JSON.stringify({ data: Buffer.from(page).toString("base64") }));
      expect(r.status).toBe(415);
    }
  });

  it("answers 404 for a card's images once the card is in the bin, and its file goes with it for good", async () => {
    const repo = makeRepo();
    try {
      await hive.addProject(repo.root);
      const projectId = hive.board().projects[0]!.id;
      const { id } = json((await send("POST", "/api/images", JSON.stringify({ data: TINY_PNG.toString("base64") }))).raw);
      const made = await send("POST", "/api/cards", JSON.stringify({ projectId, title: "Sketch", text: `[[image:${id}]]` }));
      expect(made.status).toBe(200);
      expect((await send("GET", `/api/images/${id}`)).status).toBe(200);
      const card = json(made.raw).id;
      expect((await send("DELETE", `/api/cards/${card}`)).status).toBe(200);
      const hidden = await send("GET", `/api/images/${id}`);
      expect([hidden.status, hidden.headers["cache-control"]]).toEqual([404, "no-store"]);
      for (const list of ["files?q=", "commands"]) expect((await send("GET", `/api/cards/${card}/${list}`)).status).toBe(404);
      expect((await send("POST", `/api/bin/${card}/restore`, "{}")).status).toBe(200);
      expect((await send("GET", `/api/images/${id}`)).status).toBe(200);
      expect((await send("DELETE", `/api/cards/${card}`)).status).toBe(200);
      expect((await send("DELETE", `/api/bin/${card}`)).status).toBe(200);
      expect((await send("GET", `/api/images/${id}`)).status).toBe(404);
      expect(images.read(id)).toBeNull();
    } finally {
      repo.cleanup();
    }
  });
});
