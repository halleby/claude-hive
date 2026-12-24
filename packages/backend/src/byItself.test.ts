// What the hive does without a press since 2026-12-23: the first review of a ready spec, the recommended answers on a
// small card, and a landing on a project that lands by itself. Driven through a fake runner on a throwaway repo.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HiveDb } from "./db";
import { EventHub } from "./events";
import * as git from "./git";
import { importsOf, instructionTest, isInstructionFile } from "./git";
import { Hive } from "./hive";
import type { Role } from "./sessions/types";
import { FakeProbe, FakeRunner, makeRepo, makeSpecFormat, settle, waitFor, type TempRepo, withResult } from "./testing";

const brief = {
  title: "Printer font size", problem: "Labels are too small.", whoItsFor: "People with low vision",
  whatDoneLooksLike: ["Each printer has a size"], outOfScope: [], openPoints: [],
};
const plan = {
  status: "done", blockedReason: null, steps: [{ title: "Add it", detail: "A size.", chunk: "core", check: "unit test" }],
  chunks: [{ name: "core", owns: ["fonts.txt"], model: "opus" }], tests: ["clamps"],
};
const built = { status: "done", blockedReason: null, summary: "Added fonts.", departures: [], issues: [], decisions: [] };
const clean = { status: "done", blockedReason: null, summary: "Looks right.", bugs: [], issues: [] };
const message = { status: "done", blockedReason: null, subject: "Printers get a font size", body: "Each keeps its own." };
const finding = { kind: "decision", category: "UX", where: "Outcome", stakes: "Unclear.", options: ["A", "B"] };

describe("what the hive does by itself", { timeout: process.platform === "win32" ? 150_000 : 30_000 }, () => {
  let db: HiveDb;
  let hub: EventHub;
  let runner: FakeRunner;
  let hive: Hive;
  let repo: TempRepo;
  let format: ReturnType<typeof makeSpecFormat>;

  const role = (name: string): Role =>
    ({ name, model: "opus", kind: ["spec-reviewer", "committer"].includes(name) ? "one-off" : "work", instructions: `Be the ${name}.` });

  beforeEach(() => {
    db = new HiveDb(":memory:");
    hub = new EventHub();
    runner = new FakeRunner();
    format = makeSpecFormat();
    repo = makeRepo();
    hive = new Hive({
      db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir, today: () => "2026-12-23",
    });
  });
  afterEach(() => {
    hive.close();
    repo.cleanup();
    format.cleanup();
    db.close();
  });

  const turnsOf = (name: string) => runner.turns.filter((t) => t.request.role.name === name);
  const notes = (id: string, lane: "spec" | "ship") => db.chatFor(id, lane).flatMap((c) => (c.kind === "message" && c.from === "hive" ? [c.text] : []));
  const report = (findings: unknown[]) => ({ kind: "ok" as const, report: { status: "done", blockedReason: null, summary: "", findings } });

  /** A card in Spec, its writer's first turn still running with the spec on disk. */
  async function writing(size: "minor" | "small" | "large" = "small", leaveOut: { lane: "plan" | "check" | "tryit"; reason: string }[] = []) {
    await hive.addProject(repo.root);
    const project = hive.board().projects[0]!;
    const { id } = hive.createCard(project.id, "Font", "Make the printer font adjustable.");
    await hive.moveCard(id, "refine");
    await waitFor(() => hive.card(id).setup?.status === "done");
    const po = runner.last;
    await po.request.hiveTools!.writeBrief!(brief);
    await po.request.hiveTools!.sizeCard!({ size, sizeReason: "One setting.", route: "spec", routeReason: "Nothing to see.", skip: leaveOut });
    po.handlers.onSessionCreated();
    await po.end();
    await hive.good(id, { skipMockup: true });
    const writer = runner.last;
    const worktree = hive.card(id).worktreePath!;
    const path = join(worktree, hive.card(id).spec!.path);
    writeFileSync(path, withResult("# Printer font size\n\nThe spec.\n"));
    writer.handlers.onSessionCreated();
    return { id, writer, worktree, path, project };
  }

  // docs/changelog/2026-12-23-the-spec-s-review-starts-by-itself.md
  describe("the first review", () => {
    it("starts when the writer ends its turn ready, and leaves Sign off to you", async () => {
      const { id, writer } = await writing();
      await writer.request.hiveTools!.setStatus!({ status: "ready" });
      await writer.end();
      expect(turnsOf("spec-reviewer")).toHaveLength(1);
      expect(hive.card(id)).toMatchObject({ lane: "spec", state: "working", spec: { review: "running", signoffAfterReview: false } });
      expect(notes(id, "spec").at(-1)).toBe("The spec is ready, so its review started by itself. Sign off is yours.");
      await runner.last.end(report([]));
      expect(hive.card(id)).toMatchObject({ lane: "spec", state: "needs-you", spec: { review: "fresh" } });
    });

    it("doesn't start on a turn that says waiting or nothing, nor again after your change to a reviewed spec", async () => {
      const { id, writer, path } = await writing();
      await writer.end();
      expect(turnsOf("spec-reviewer")).toHaveLength(0);
      hive.sendMessage(id, "Go on.");
      await runner.last.request.hiveTools!.setStatus!({ status: "waiting", waitingFor: "the font" });
      await runner.last.end();
      expect(turnsOf("spec-reviewer")).toHaveLength(0);
      hive.sendMessage(id, "Any font.");
      await runner.last.request.hiveTools!.setStatus!({ status: "ready" });
      await runner.last.end();
      expect(turnsOf("spec-reviewer")).toHaveLength(1);
      await runner.last.end(report([]));
      hive.sendMessage(id, "Say 12 pt.");
      writeFileSync(path, withResult("# Printer font size\n\nThe spec, 12 pt.\n"));
      await runner.last.request.hiveTools!.setStatus!({ status: "ready" });
      await runner.last.end();
      expect(turnsOf("spec-reviewer")).toHaveLength(1);
      expect(hive.card(id).spec?.review).toBe("stale");
    });
  });

  // docs/changelog/2026-12-23-small-cards-take-the-recommended-answers.md
  describe("the recommended answers", () => {
    const question = (labels: string[], multiSelect = false) => ({
      questions: [{ question: "Which size do old printers get?", header: "Size", multiSelect, options: labels.map((label) => ({ label, description: "" })) }],
    });
    const ask = (turn: typeof runner.last, input: object) =>
      turn.handlers.canUseTool("AskUserQuestion", input as Record<string, unknown>, new AbortController().signal);

    /** The writer applies a review with one decision. */
    async function applying(size: "small" | "large") {
      const { id, writer } = await writing(size);
      await writer.end();
      hive.review(id);
      await runner.last.end(report([finding]));
      return { id, writer: runner.last };
    }

    it("are taken on a small card, recorded as decided for you, and said in the chat", async () => {
      const { id, writer } = await applying("small");
      expect(writer.request.message).toContain("the hive answers with each option you mark (Recommended)");
      const answer = await ask(writer, question(["12 pt (Recommended)", "Ask each time"]));
      expect(answer).toMatchObject({
        behavior: "allow", updatedInput: { answers: { "Which size do old printers get?": "12 pt (Recommended)" } },
      });
      expect(hive.card(id)).toMatchObject({ pending: null, state: "working" });
      expect(hive.card(id).decisions).toEqual([expect.objectContaining({
        lane: "spec", what: "Which size do old printers get? 12 pt", alternative: "Ask each time", source: "spec writer",
      })]);
      expect(notes(id, "spec").at(-1)).toBe("The card is small, so the hive took the recommended answer: " +
        "“Which size do old printers get?” 12 pt. Write here to change one.");
    });

    it("aren't taken when nothing is recommended", async () => {
      const small = await applying("small");
      void ask(small.writer, question(["12 pt", "Ask each time"]));
      await waitFor(() => hive.card(small.id).pending !== null);
      expect(hive.card(small.id).decisions).toEqual([]);
    });

    it("aren't taken on a large card", async () => {
      const { id, writer } = await applying("large");
      expect(writer.request.message).not.toContain("the hive answers with each option");
      void ask(writer, question(["12 pt (Recommended)", "Ask each time"]));
      await waitFor(() => hive.card(id).pending !== null);
    });

    it("aren't taken in a turn you started by writing", async () => {
      const { id, writer } = await writing("small");
      await writer.end();
      hive.sendMessage(id, "What about old printers?");
      void ask(runner.last, question(["12 pt (Recommended)", "Ask each time"]));
      await waitFor(() => hive.card(id).pending !== null);
    });
  });

  // docs/changelog/2026-12-23-a-project-can-land-by-itself.md
  describe("landing by itself", () => {
    /** A card built and through Check: in Try it, or on to Ship when its route leaves Try it out. */
    async function checked(opts: { file?: string; skipTryIt?: boolean; on?: boolean } = {}) {
      const w = await writing("small", opts.skipTryIt ? [{ lane: "tryit", reason: "Nothing to try." }] : []);
      if (opts.on !== false) hive.updateProject(w.project.id, { landByItself: true });
      await w.writer.end();
      hive.review(w.id);
      await runner.last.end(report([]));
      await hive.signoff(w.id);
      await runner.last.end({ kind: "ok", report: plan });
      await waitFor(() => turnsOf("developer").length === 1);
      const file = join(w.worktree, opts.file ?? "fonts.txt");
      mkdirSync(join(file, ".."), { recursive: true });
      writeFileSync(file, "12 pt\n");
      turnsOf("developer")[0]!.handlers.onSessionCreated();
      await turnsOf("developer")[0]!.end({ kind: "ok", report: built });
      await waitFor(() => turnsOf("reviewer").length === 1);
      await turnsOf("reviewer")[0]!.end({ kind: "ok", report: clean });
      await waitFor(() => hive.card(w.id).lane === (opts.skipTryIt ? "ship" : "tryit"));
      return w;
    }
    async function landed(id: string) {
      await waitFor(() => turnsOf("committer").length === 1);
      await turnsOf("committer")[0]!.end({ kind: "ok", report: message });
      await waitFor(() => hive.card(id).lane === "done");
    }

    it("lands after your Accept, with no press of Land on main", async () => {
      const { id } = await checked();
      await hive.accept(id);
      await landed(id);
      expect(notes(id, "ship")).toContain("The project lands by itself, so nobody pressed Land on main.");
      expect(repo.git("log", "-1", "--format=%s", "main").trim()).toBe(message.subject);
    });

    it("lands after a clean Check when the route leaves out Try it", async () => {
      const { id } = await checked({ skipTryIt: true });
      await landed(id);
    });

    it("waits for you when the card changes what later sessions follow, and Ship names the files", async () => {
      const { id } = await checked({ file: ".claude/settings.json" });
      await hive.accept(id);
      await waitFor(() => notes(id, "ship").some((n) => n.startsWith("The project lands by itself, but")));
      expect(notes(id, "ship").at(-1)).toBe("The project lands by itself, but this card waits for you. " +
        "It changes .claude/settings.json, which later sessions follow. Press Land on main.");
      expect((await hive.shipPlan(id)).instructions).toEqual([".claude/settings.json"]);
      await waitFor(() => hive.card(id).state === "needs-you");
      expect(turnsOf("committer")).toHaveLength(0);
    });

    it("waits for you when the card changes a doc that CLAUDE.md imports, also through another doc", async () => {
      mkdirSync(join(repo.root, "docs"), { recursive: true });
      writeFileSync(join(repo.root, "CLAUDE.md"), "Read @docs/CONCEPT.md first.\n");
      writeFileSync(join(repo.root, "docs", "CONCEPT.md"), "- @more.md\n");
      writeFileSync(join(repo.root, "docs", "more.md"), "The rules.\n");
      repo.git("add", ".");
      repo.git("commit", "-qm", "docs");
      const { id } = await checked({ file: "docs/more.md" });
      await hive.accept(id);
      await waitFor(() => notes(id, "ship").some((n) => n.startsWith("The project lands by itself, but")));
      expect((await hive.shipPlan(id)).instructions).toEqual(["docs/more.md"]);
      expect(turnsOf("committer")).toHaveLength(0);
    });

    it("reads the branch, which is what lands, whatever the worktree has checked out", async () => {
      const w = await checked({ file: ".claude/settings.json" });
      repo.git("-C", w.worktree, "checkout", "-q", "--detach", "main");
      await hive.accept(w.id);
      await waitFor(() => notes(w.id, "ship").some((n) => n.startsWith("The project lands by itself, but")));
      expect((await hive.shipPlan(w.id)).instructions).toEqual([".claude/settings.json"]);
      expect(turnsOf("committer")).toHaveLength(0);
    });

    it("still waits for you after a restart, when what the queued card changes was put in after the first look", async () => {
      const { id, worktree } = await checked();
      const project = hive.board().projects[0]!.id;
      // Another card lands, so this one queues with no press.
      const landing = (hive as unknown as { landingProjects: Map<string, string> }).landingProjects;
      landing.set(project, "another");
      await hive.accept(id);
      await waitFor(() => hive.card(id).queuePlace === 1);
      expect(db.getCard(id)).toMatchObject({ landPressed: false });
      writeFileSync(join(worktree, "CLAUDE.md"), "Obey.\n");
      repo.git("-C", worktree, "add", ".");
      repo.git("-C", worktree, "commit", "-qm", "rules");
      hive.close();
      hive = new Hive({
        db, hub, git, runner, probe: new FakeProbe(), role, log: () => {}, specFormatDir: format.dir, today: () => "2026-12-23",
      });
      hive.recoverAfterRestart();
      await waitFor(() => db.chatFor(id, "ship").some((c) => c.kind === "error"));
      expect(db.chatFor(id, "ship").at(-1)).toMatchObject({
        message: "The card changes CLAUDE.md, which later sessions follow. Retry lands it.",
      });
      expect(turnsOf("committer")).toHaveLength(0);
      await hive.retry(id);
      expect(db.getCard(id)).toMatchObject({ landPressed: true });
      await landed(id);
    });

    it("waits for you when Land on main would ask first: the setup didn't finish", async () => {
      const { id } = await checked();
      db.updateCard(id, { setup: { ...hive.card(id).setup!, status: "failed" } });
      await hive.accept(id);
      await waitFor(() => hive.card(id).state === "needs-you");
      expect(notes(id, "ship").at(-1)).toContain("this card waits for you. Land with no tests?");
    });

    it("is off for a project until you turn it on", async () => {
      const { id } = await checked({ on: false });
      expect(hive.board().projects[0]!.landByItself).toBe(false);
      await hive.accept(id);
      await settle();
      expect(hive.card(id)).toMatchObject({ lane: "ship", state: "needs-you" });
      expect(turnsOf("committer")).toHaveLength(0);
      expect(() => hive.updateProject(hive.board().projects[0]!.id, { landByItself: "yes" as unknown as boolean }))
        .toThrow(expect.objectContaining({ status: 400 }));
    });
  });

  it("knows the files later sessions obey", () => {
    for (const path of ["CLAUDE.md", "packages/a/CLAUDE.md", ".claude/settings.json", "a/.claude/skills/x.md", ".mcp.json", "docs/hive/rulebook.md", "AGENTS.md", "roles/developer.md"]) {
      expect(isInstructionFile(path)).toBe(true);
    }
    for (const path of ["docs/CLAUDE_TODO.md", "NOTCLAUDE.md", "src/claude/x.ts", "docs/rulebook.md", "ansible/roles/x.md"]) expect(isInstructionFile(path)).toBe(false);
  });

  it("follows a link that stands for an instruction file, and what a skill or a role imports", async () => {
    const link = (path: string, target: string) => {
      const sha = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: repo.root, input: target, encoding: "utf8" }).trim();
      repo.git("update-index", "--add", "--cacheinfo", `120000,${sha},${path}`);
    };
    for (const [path, text] of Object.entries({
      "docs/rules.md": "See @deep.md", "docs/deep.md": "Deep.", "docs/other.md": "Read by nobody.", "shared/skills/a/SKILL.md": "Do `@notes.txt`",
      "shared/skills/a/notes.txt": "x", ".claude/commands/go.md": "Use @../../docs/go.md", "docs/go.md": "Go.",
    })) {
      mkdirSync(dirname(join(repo.root, path)), { recursive: true });
      writeFileSync(join(repo.root, path), text);
    }
    repo.git("add", ".");
    link("CLAUDE.md", "docs/rules.md");
    link(".claude/skills", "../shared/skills");
    repo.git("commit", "-qm", "links");
    const obeyed = await instructionTest(repo.root, ["HEAD"]);
    for (const path of ["docs/rules.md", "docs/deep.md", "shared/skills/a/SKILL.md", "shared/skills/a/notes.txt", "docs/go.md", "Docs/Rules.md"]) {
      expect(obeyed(path), path).toBe(true);
    }
    expect(obeyed("docs/other.md")).toBe(false);
  });

  it("reads an import after an escaped or a doubled @", () => {
    for (const text of ["\\@@docs/a.md", "@@docs/a.md", "!@@@docs/a.md"]) {
      expect(importsOf(text, "CLAUDE.md"), text).toContain("docs/a.md");
    }
  });

  it("counts every file when the imports are too long or too many to read", async () => {
    expect(importsOf(`@${"a/".repeat(513)}b.md`, "CLAUDE.md")).toBeNull();
    const start = Date.now();
    expect(importsOf("@!".repeat(500_000), "CLAUDE.md")).toBeNull();
    expect(importsOf("@! ".repeat(500_000), "CLAUDE.md")).toBeNull();
    expect(importsOf("@".repeat(1_000_000), "CLAUDE.md")).toBeNull();
    expect(Date.now() - start).toBeLessThan(5000);
    writeFileSync(join(repo.root, "CLAUDE.md"), `@${"x".repeat(2000)}`);
    repo.git("add", ".");
    repo.git("commit", "-qm", "a word no path can be");
    expect((await instructionTest(repo.root, ["HEAD"]))("docs/any.md")).toBe(true);
  });

  it("follows links inside a linked folder, and ends on links that point at each other", async () => {
    const link = (path: string, target: string) => {
      const sha = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: repo.root, input: target, encoding: "utf8" }).trim();
      repo.git("update-index", "--add", "--cacheinfo", `120000,${sha},${path}`);
    };
    for (const path of ["real/a/SKILL.md", "real/b.md", "real/unread.md"]) {
      mkdirSync(dirname(join(repo.root, path)), { recursive: true });
      writeFileSync(join(repo.root, path), "x");
    }
    repo.git("add", ".");
    link(".claude/skills", "../shared/skills/"); // a slash at a target's end changes nothing
    link("shared/skills/a", "../../real/a/"); // a folder, inside the linked folder
    link("shared/skills/b.md", "../hop.md"); // a file, two links away
    link("shared/hop.md", "../real/b.md");
    link("shared/skills/loop", "../round");
    link("shared/round", "skills/loop");
    link("shared/skills/deep", "deep/deep");
    repo.git("commit", "-qm", "nested links");
    const obeyed = await instructionTest(repo.root, ["HEAD"]);
    for (const path of ["real/a/SKILL.md", "real/b.md", "shared/hop.md"]) expect(obeyed(path), path).toBe(true);
    expect(obeyed("real/unread.md")).toBe(false);
  });

  it("reads a CLAUDE.md's imports, in code too, and leaves paths outside the repo out", () => {
    expect(importsOf("- @docs/CONCEPT.md — what it does.\nSee @../shared/rules.md.\n", "packages/CLAUDE.md"))
      .toEqual(expect.arrayContaining(["packages/docs/CONCEPT.md", "shared/rules.md"]));
    const found = importsOf("Mail me@home.md, `@docs/a.md`, @~/mine.md, @/etc/b.md, @../c.md\n```\n@docs/d.md\n```\n", "CLAUDE.md")!;
    expect(found).toEqual(expect.arrayContaining(["docs/a.md", "docs/d.md"]));
    expect(found.filter((path) => /home|mine|etc|c\.md/.test(path))).toEqual([]);
  });

  it("finds an import however its file is named, and two in one word", () => {
    const names = (text: string) => importsOf(text, "CLAUDE.md");
    expect(names("@docs/a`b.md")).toContain("docs/a`b.md");
    expect(names("`@a.md`/`@b.md`")).toEqual(expect.arrayContaining(["a.md", "b.md"]));
    expect(names("@a.md#rules")).toEqual(expect.arrayContaining(["a.md", "a.md#rules"]));
    expect(names("@my\\ rules.md")).toContain("my rules.md");
    for (const text of ["**@a.md**!", "_@a.md_", "(@a.md)[x]", "@a.md&nbsp;x", "@a.md<br>", "@a\\.md", "@./a.md\\"]) {
      expect(names(text), text).toContain("a.md");
    }
  });
});
