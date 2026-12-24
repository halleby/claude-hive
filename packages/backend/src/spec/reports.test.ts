// The spec keeper's report and its plain words (docs/specs/2026-11-29-readable-spec-keeper-questions.md, The keeper's
// report): the schema asks for them, and a bad set never fails the turn.
import { describe, expect, it } from "vitest";
import { plainWords } from "../testing";
import { howToVerify, type VerifyBullet } from "@hive/shared";
import {
  CHECK_SCHEMA, DIFFERENCES_LINE, findingsMessage, isEmptyCommand, joinBullets, KEEPER_SCHEMA, NOT_REPORTED, parseCheckReport, parseKeeperReport,
  parsePhasesDraftReport, parsePlanReport, parseReviewReport, parseSeederReport, parseSetupReport, parseTesterReport, PHASES_DRAFT_SCHEMA,
  PLAN_SCHEMA, REVIEW_SCHEMA, SEEDER_SCHEMA, SETUP_SCHEMA, SMALL_CARD_LINE, TESTER_SCHEMA, unverified,
} from "./reports";

const judgment = (extra: Record<string, unknown> = {}) => ({
  issueId: "i1", verdict: "spec-wrong", level: "changes-signoff", reason: "The table doesn't exist.",
  recommendation: "Keep the file.", repeats: null, ...extra,
});
const report = (...judgments: unknown[]) => ({ status: "done", blockedReason: null, summary: "Judged.", judgments });

describe("KEEPER_SCHEMA", () => {
  it("asks every judgment for plain words: six required strings and nothing else", () => {
    const item = KEEPER_SCHEMA.properties.judgments.items;
    expect(item.required).toContain("plain");
    const plain = item.properties.plain;
    expect(plain.type).toBe("object");
    expect(plain.additionalProperties).toBe(false);
    const fields = ["headline", "spec", "built", "advice", "specChanges", "codeChanges"];
    expect([...plain.required].sort()).toEqual([...fields].sort());
    for (const f of fields) expect(plain.properties[f as keyof typeof plain.properties].type).toBe("string");
  });

  it("tells the keeper what a no-change verdict's specChanges says, and which buttons the two choices are", () => {
    const { specChanges, codeChanges, headline } = KEEPER_SCHEMA.properties.judgments.items.properties.plain.properties;
    expect(specChanges.description).toContain("Keep it as built");
    expect(specChanges.description).toContain("Change the spec");
    expect(specChanges.description).toContain("Nothing changes: the spec and the code stay as they are.");
    expect(codeChanges.description).toContain("Change the code");
    expect(codeChanges.description).toContain("Keep the spec");
    expect(headline.description).toContain("80");
  });
});

// docs/specs/2026-12-16-way-out-for-stopped-cards.md, The keeper's way out
describe("the keeper's way out", () => {
  it("asks every judgment for wayOut: one of the four ways, or null", () => {
    const item = KEEPER_SCHEMA.properties.judgments.items;
    expect(item.required).toContain("wayOut");
    expect(item.properties.wayOut.enum).toEqual(["spec", "refine", "narrow", "drop", null]);
  });

  it("keeps a severe judgment's valid way out, and reads a missing or unknown one as spec", () => {
    const parse = (extra: Record<string, unknown>) => {
      const parsed = parseKeeperReport(report(judgment({ level: "severe", ...extra })), ["i1"]);
      if (parsed?.status !== "done") throw new Error("not done");
      return parsed.judgments[0]!.wayOut;
    };
    expect(parse({ wayOut: "narrow" })).toBe("narrow");
    expect(parse({ wayOut: null })).toBe("spec");
    expect(parse({})).toBe("spec");
    expect(parse({ wayOut: "elsewhere" })).toBe("spec");
  });

  it("gives no way out to any other level", () => {
    const parsed = parseKeeperReport(report(judgment({ wayOut: "drop" })), ["i1"]);
    if (parsed?.status !== "done") throw new Error("not done");
    expect(parsed.judgments[0]).not.toHaveProperty("wayOut");
  });
});

describe("parseKeeperReport's plain words", () => {
  it("keeps a valid set as it is", () => {
    const plain = plainWords();
    const parsed = parseKeeperReport(report(judgment({ plain })), ["i1"]);
    expect(parsed).toMatchObject({ status: "done" });
    if (parsed?.status !== "done") throw new Error("not done");
    expect(parsed.judgments[0]!.plain).toEqual(plain);
  });

  it("drops extra fields the model adds", () => {
    const parsed = parseKeeperReport(report(judgment({ plain: { ...plainWords(), extra: "x" } })), ["i1"]);
    if (parsed?.status !== "done") throw new Error("not done");
    expect(parsed.judgments[0]!.plain).toEqual(plainWords());
  });

  const { headline: _h, ...noHeadline } = plainWords();
  const bad: [string, unknown][] = [
    ["missing", undefined],
    ["null", null],
    ["a string", "Font sizes are in a file"],
    ["an array", [plainWords()]],
    ["missing a field", noHeadline],
    ["a non-string field", { ...plainWords(), built: 3 }],
    ["an empty headline", plainWords({ headline: "" })],
    ["a blank headline", plainWords({ headline: "   " })],
  ];
  it.each(bad)("turns plain words that are %s into null, and the judgment still counts", (_, plain) => {
    const j = judgment();
    const parsed = parseKeeperReport(report(plain === undefined ? j : { ...j, plain }), ["i1"]);
    expect(parsed).toMatchObject({ status: "done" });
    if (parsed?.status !== "done") throw new Error("not done");
    expect(parsed.judgments).toEqual([{
      issueId: "i1", verdict: "spec-wrong", level: "changes-signoff", reason: "The table doesn't exist.",
      recommendation: "Keep the file.", repeats: null, plain: null,
    }]);
  });

  it("still refuses a report that misses an issue, plain words or not", () => {
    expect(parseKeeperReport(report(judgment({ plain: plainWords() })), ["i1", "i2"])).toBeNull();
  });
});

// The setup's command that runs once (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md, How a card is put
// in front of you).
describe("the setup report's once", () => {
  const setup = (extra: Record<string, unknown> = {}) => ({
    status: "done", blockedReason: null, installed: "npm install", start: [], test: "", shared: [], notes: "", ...extra,
  });
  const install = { what: "Install the debug build on the phone", command: "./gradlew installDebug", dir: "." };

  it("is required by the schema: an object of what, command and dir, or null", () => {
    expect(SETUP_SCHEMA.required).toContain("once");
    const once = SETUP_SCHEMA.properties.once;
    expect(once.type).toEqual(["object", "null"]);
    expect(once.additionalProperties).toBe(false);
    expect([...once.required].sort()).toEqual(["command", "dir", "what"]);
  });

  it("reads as null for a report without it, or with null", () => {
    expect(parseSetupReport(setup())).toMatchObject({ status: "done", once: null, start: [] });
    expect(parseSetupReport(setup({ once: null }))).toMatchObject({ status: "done", once: null });
  });

  it("is kept as reported", () => {
    expect(parseSetupReport(setup({ once: install }))).toMatchObject({ status: "done", once: install });
  });

  it("refuses a malformed one, as it refuses a bad start entry", () => {
    expect(parseSetupReport(setup({ once: { ...install, dir: 1 } }))).toBeNull();
    expect(parseSetupReport(setup({ once: { what: "Install", command: "x" } }))).toBeNull();
    expect(parseSetupReport(setup({ once: "make" }))).toBeNull();
    expect(parseSetupReport(setup({ once: { ...install, command: null } }))).toBeNull();
  });
});

// A test command of quotes means no tests (docs/specs/2026-12-18-a-test-command-of-quotes-means-no-tests.md).
describe("isEmptyCommand", () => {
  it("is true for nothing, white space, and straight quotes with white space", () => {
    for (const text of ["", "  ", "\t\n", '""', "''", '" "', "' '", ' "" ', `"'"`, '""""']) {
      expect(isEmptyCommand(text), JSON.stringify(text)).toBe(true);
    }
  });

  it("is false for a real command, and for words such as none, n/a or -", () => {
    for (const text of ["npm test", "echo tests ok", '"npm test"', "none", "n/a", "-", "“”", "``"]) {
      expect(isEmptyCommand(text), JSON.stringify(text)).toBe(false);
    }
  });
});

describe("the setup report's test", () => {
  const setup = (test: string) => ({
    status: "done", blockedReason: null, installed: "npm install", start: [], test, shared: [], notes: "", once: null,
  });

  it("is saved as empty when it is only quotes and white space, and the setup still ends done", () => {
    for (const test of ['""', "''", '" "', "   "]) {
      expect(parseSetupReport(setup(test)), JSON.stringify(test)).toMatchObject({ status: "done", test: "" });
    }
  });

  it("is kept as the setup wrote it otherwise", () => {
    expect(parseSetupReport(setup("npm test"))).toMatchObject({ test: "npm test" });
    expect(parseSetupReport(setup(" npm test "))).toMatchObject({ test: " npm test " });
    expect(parseSetupReport(setup("none"))).toMatchObject({ test: "none" });
    expect(parseSetupReport(setup(""))).toMatchObject({ test: "" });
  });
});

describe("parsePhasesDraftReport", () => {
  const done = (phases: unknown) => ({ status: "done", reason: null, phases });

  it("asks for a status, a reason and phases with a title and a text each", () => {
    expect(PHASES_DRAFT_SCHEMA.required).toEqual(["status", "reason", "phases"]);
    expect(PHASES_DRAFT_SCHEMA.properties.phases.items.required).toEqual(["title", "text"]);
  });

  it("accepts a done report with filled phases, trimmed and in order", () => {
    expect(parsePhasesDraftReport(done([{ title: " One ", text: " First. " }, { title: "Two", text: "Second." }]))).toEqual({
      phases: [{ title: "One", text: "First." }, { title: "Two", text: "Second." }],
    });
  });

  it("refuses zero phases and an empty field", () => {
    expect(parsePhasesDraftReport(done([]))).toEqual({ reason: "The draft came back empty." });
    expect(parsePhasesDraftReport(done([{ title: "One", text: "  " }]))).toEqual({ reason: "The draft came back empty." });
    expect(parsePhasesDraftReport(done([{ title: "", text: "Text." }]))).toEqual({ reason: "The draft came back empty." });
  });

  it("keeps a blocked report's reason, with a fallback, and reads no report as none", () => {
    expect(parsePhasesDraftReport({ status: "blocked", reason: " No phases. ", phases: [] })).toEqual({ reason: "No phases." });
    expect(parsePhasesDraftReport({ status: "blocked", reason: null, phases: [] })).toMatchObject({ reason: expect.any(String) });
    expect(parsePhasesDraftReport(undefined)).toEqual({ reason: "No draft came back." });
  });
});

// Check's tester's report (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, The tester's report).
describe("the tester's report", () => {
  const done = (extra: Record<string, unknown> = {}) => ({
    status: "done", blockedReason: null, summary: "Checked.", mockup: "", issues: [], shared: [],
    bullets: [{ n: 1, result: "pass", evidence: "Saw it." }], ...extra,
  });
  const bullets = howToVerify("# T\n\n## Outcome\n\n**How to verify:**\n\n- One\n- Two\n  more\n- Three\n");

  it("asks for every bullet by number, with its result and evidence, and is blockable like every report", () => {
    expect([...TESTER_SCHEMA.required].sort()).toEqual(
      ["blockedReason", "bullets", "issues", "mockup", "shared", "status", "summary"]);
    const bullet = TESTER_SCHEMA.properties.bullets.items;
    expect([...bullet.required].sort()).toEqual(["evidence", "n", "result"]);
    expect(bullet.properties.result.enum).toEqual(["pass", "fail", "cant-verify"]);
    expect(TESTER_SCHEMA.properties.status.enum).toEqual(["done", "blocked"]);
  });

  it("reads a done report and a blocked one", () => {
    expect(parseTesterReport(done({ shared: [{ what: "a row in Postgres", undone: true }] }))).toEqual({
      status: "done", summary: "Checked.", mockup: "", issues: [],
      bullets: [{ n: 1, result: "pass", evidence: "Saw it." }], shared: [{ what: "a row in Postgres", undone: true }],
    });
    expect(parseTesterReport({ status: "blocked", blockedReason: "No user to log in with." }))
      .toEqual({ status: "blocked", reason: "No user to log in with." });
  });

  it("refuses a report of the wrong shape", () => {
    expect(parseTesterReport(undefined)).toBeNull();
    expect(parseTesterReport(done({ bullets: [{ n: "1", result: "pass", evidence: "" }] }))).toBeNull();
    expect(parseTesterReport(done({ bullets: [{ n: 1, result: "ok", evidence: "" }] }))).toBeNull();
    expect(parseTesterReport(done({ shared: [{ what: "x" }] }))).toBeNull();
    expect(parseTesterReport(done({ issues: [{ where: "x" }] }))).toBeNull();
  });

  it("joins the results to the bullets by number, carrying each bullet's key: an unknown one is dropped, a repeat keeps its first, a missing one can't be verified", () => {
    const joined = joinBullets(bullets, [
      { n: 2, result: "fail", evidence: "Broken." },
      { n: 7, result: "pass", evidence: "Not a bullet." },
      { n: 2, result: "pass", evidence: "Second word on it." },
      { n: 1, result: "pass", evidence: "Fine." },
    ]);
    expect(joined.map(({ n, key, result, evidence }) => ({ n, key, result, evidence }))).toEqual([
      { n: 1, key: "One", result: "pass", evidence: "Fine." },
      { n: 2, key: "Two more", result: "fail", evidence: "Broken." },
      { n: 3, key: "Three", result: "cant-verify", evidence: NOT_REPORTED },
    ]);
    expect(joined[1]!.text).toBe(bullets[1]!.markdown);
    expect(NOT_REPORTED).toBe("The tester didn't report on this bullet.");
  });

  // docs/changelog/2026-12-23-each-bullet-says-who-checks-it.md
  it("keeps only the tester's bullets, each under its number in the spec", () => {
    const mixed: VerifyBullet[] = [{ ...bullets[0]!, by: "test" }, bullets[1]!, { ...bullets[2]!, by: "you" }];
    expect(joinBullets(mixed, [{ n: 1, result: "pass", evidence: "Not mine." }, { n: 2, result: "pass", evidence: "Fine." }])
      .map(({ n, result }) => ({ n, result }))).toEqual([{ n: 2, result: "pass" }]);
    expect(unverified(mixed, "Off.").map((b) => b.n)).toEqual([2]);
  });

  it("marks every bullet can't verify with one reason, for a tester that didn't run", () => {
    expect(unverified(bullets.slice(0, 2), "The setup failed.").map(({ n, key, result, evidence }) => ({ n, key, result, evidence }))).toEqual([
      { n: 1, key: "One", result: "cant-verify", evidence: "The setup failed." },
      { n: 2, key: "Two more", result: "cant-verify", evidence: "The setup failed." },
    ]);
  });
});

// docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The planner's report and instructions
describe("the planner's report", () => {
  const empty = { blockedReason: null, steps: [], chunks: [], tests: [], size: null, sizeReason: null };

  it("asks for its own status, with waiting, and missing and waitsFor beside size, all required", () => {
    expect(PLAN_SCHEMA.properties.status.enum).toEqual(["done", "blocked", "waiting"]);
    expect([...PLAN_SCHEMA.required].sort()).toEqual(
      ["blockedReason", "chunks", "missing", "size", "sizeReason", "status", "steps", "tests", "waitsFor"].sort(),
    );
    expect(PLAN_SCHEMA.properties.missing.type).toEqual(["string", "null"]);
    expect(PLAN_SCHEMA.properties.waitsFor.type).toEqual(["string", "null"]);
  });

  it("reads a wait with what's missing and the card that brings it, and its size", () => {
    expect(parsePlanReport({ ...empty, status: "waiting", missing: " The lanes editor. ", waitsFor: "c2" })).toEqual({
      status: "waiting", missing: "The lanes editor.", waitsFor: "c2", size: null, sizeReason: null,
    });
    expect(parsePlanReport({
      ...empty, status: "waiting", missing: "The lanes editor.", waitsFor: null, size: "large", sizeReason: "More than it looked.",
    })).toEqual({
      status: "waiting", missing: "The lanes editor.", waitsFor: null, size: "large", sizeReason: "More than it looked.",
    });
  });

  it("reads a waitsFor that isn't a string, or is empty, as null", () => {
    for (const waitsFor of [42, { id: "c2" }, "", "  ", undefined]) {
      expect(parsePlanReport({ ...empty, status: "waiting", missing: "The editor.", waitsFor })).toMatchObject({
        status: "waiting", missing: "The editor.", waitsFor: null,
      });
    }
  });

  it("reads a wait that doesn't say what's missing as no report", () => {
    for (const missing of [null, "", "   ", 3]) {
      expect(parsePlanReport({ ...empty, status: "waiting", missing, waitsFor: "c2" })).toBeNull();
    }
  });

  // docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md: the hive decides what an empty plan means.
  it("reads a done plan with no steps as it is", () => {
    expect(parsePlanReport({ ...empty, status: "done", missing: null, waitsFor: null })).toMatchObject({
      status: "done", plan: { steps: [], chunks: [], tests: [] },
    });
  });

  it("still reads a blocked plan as before", () => {
    expect(parsePlanReport({ ...empty, status: "blocked", blockedReason: "It contradicts itself.", missing: null, waitsFor: null }))
      .toEqual({ status: "blocked", reason: "It contradicts itself." });
  });
});

// docs/specs/2026-12-03-test-data-for-try-it.md, The data folder and setup; The report, data and API.
describe("the setup's data", () => {
  const setupReport = (extra: Record<string, unknown> = {}) => ({
    status: "done", blockedReason: null, installed: "npm ci", test: "npm test", shared: [], notes: "", once: null,
    start: [{ what: "web", command: "PORT=5220 npm start", dir: ".", port: 5220, url: "http://localhost:5220", open: true }],
    ...extra,
  });

  it("is required by the schema", () => {
    expect(SETUP_SCHEMA.required).toContain("data");
    expect(SETUP_SCHEMA.properties.data.properties.kind.enum).toEqual(["worktree", "outside", "none"]);
  });

  it("parses when present, with where trimmed", () => {
    const r = parseSetupReport(setupReport({ data: { kind: "worktree", where: " .hive-data/ " } }));
    expect(r?.status === "done" && r.data).toEqual({ kind: "worktree", where: ".hive-data/" });
    const outside = parseSetupReport(setupReport({ data: { kind: "outside", where: "Postgres on localhost:5432" } }));
    expect(outside?.status === "done" && outside.data).toEqual({ kind: "outside", where: "Postgres on localhost:5432" });
  });

  it("reads as null when missing or malformed, and the setup still counts", () => {
    for (const data of [undefined, null, "worktree", { kind: "elsewhere", where: "x" }, { kind: "none" }]) {
      const r = parseSetupReport(setupReport(data === undefined ? {} : { data }));
      expect(r?.status).toBe("done");
      expect(r?.status === "done" && r.data).toBeNull();
    }
  });
});

describe("the seeder's report", () => {
  it("asks for a summary, what it made and where, and can say it's blocked", () => {
    expect(SEEDER_SCHEMA.required).toEqual(["status", "blockedReason", "summary", "made", "where"]);
    expect(SEEDER_SCHEMA.properties.status.enum).toEqual(["done", "blocked"]);
  });

  it("parses a done report", () => {
    expect(parseSeederReport({
      status: "done", blockedReason: null, summary: " A board with cards. ", made: ["12 cards", " ", "A project"],
      where: ".hive-data/",
    })).toEqual({ status: "done", summary: "A board with cards.", made: ["12 cards", "A project"], where: ".hive-data/" });
  });

  it("parses a blocked report with what it made before it stopped", () => {
    expect(parseSeederReport({
      status: "blocked", blockedReason: "The app has no seed command.", summary: "", made: ["A project"], where: ".hive-data/",
    })).toEqual({ status: "blocked", reason: "The app has no seed command.", made: ["A project"], where: ".hive-data/" });
    expect(parseSeederReport({ status: "blocked", blockedReason: null }))
      .toEqual({ status: "blocked", reason: "No reason given.", made: [], where: "" });
  });

  it("is null for a malformed or missing report", () => {
    expect(parseSeederReport(undefined)).toBeNull();
    expect(parseSeederReport({ status: "done", summary: "x", made: "12 cards", where: ".hive-data/" })).toBeNull();
    expect(parseSeederReport({ status: "done", summary: "x", made: [], where: 3 })).toBeNull();
    expect(parseSeederReport({ status: "maybe", summary: "x", made: [], where: "" })).toBeNull();
  });
});

// Small bugs ride along to Build (docs/changelog/2026-12-05-check-tester-test-data-and-park.md).
describe("the reviewer's small bugs", () => {
  const check = (extra: Record<string, unknown> = {}) => ({
    status: "done", blockedReason: null, summary: "Read it.", bugs: [], issues: [], ...extra,
  });

  it("are required by the schema, beside the bugs", () => {
    expect(CHECK_SCHEMA.required).toContain("smallBugs");
    expect([...CHECK_SCHEMA.properties.smallBugs.items.required].sort()).toEqual(["problem", "where"]);
  });

  it("are read, and a report from before them has none", () => {
    expect(parseCheckReport(check({ smallBugs: [{ where: "a.md:1", problem: "Typo" }] }))).toMatchObject({
      status: "done", smallBugs: [{ where: "a.md:1", problem: "Typo" }],
    });
    expect(parseCheckReport(check())).toMatchObject({ status: "done", smallBugs: [] });
    expect(parseCheckReport(check({ smallBugs: [{ where: 1 }] }))).toBeNull();
  });
});

// What the spec really says, before sign-off (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md).
describe("the reviewer's retelling", () => {
  const review = (extra: Record<string, unknown> = {}) => ({
    status: "done", blockedReason: null, summary: "Nothing cleared the bar.", findings: [], ...extra,
  });

  it("is a required string in the schema, written from the spec alone", () => {
    expect(REVIEW_SCHEMA.required).toContain("retelling");
    expect(REVIEW_SCHEMA.properties.retelling.type).toBe("string");
    expect(REVIEW_SCHEMA.properties.retelling.description).toContain("as you take it from the spec alone");
  });

  it("is read, and a report without one, or with one that isn't a string, reads as empty", () => {
    expect(parseReviewReport(review({ retelling: "It adds a size per printer." }))).toMatchObject({
      status: "done", retelling: "It adds a size per printer.",
    });
    expect(parseReviewReport(review())).toMatchObject({ status: "done", retelling: "" });
    expect(parseReviewReport(review({ retelling: 3 }))).toMatchObject({ status: "done", retelling: "" });
  });
});

describe("findingsMessage's differences line", () => {
  const fix = { kind: "fix" as const, category: "Clarity", where: "Design", stakes: "Unclear.", options: ["Say it."] };

  it("is there outside an amendment, and left out inside one", () => {
    expect(findingsMessage([fix])).toContain(DIFFERENCES_LINE);
    expect(findingsMessage([fix], { amendment: false })).toContain(DIFFERENCES_LINE);
    expect(findingsMessage([fix], { amendment: true })).not.toContain(DIFFERENCES_LINE);
    expect(DIFFERENCES_LINE).toContain("A finding never settles a difference: only the person's answer does.");
  });

  it("tells a small card's spec writer that an answer the hive takes never settles a difference", () => {
    expect(SMALL_CARD_LINE).toContain("An answer the hive takes never settles a difference from the brief");
    expect(findingsMessage([fix], { decides: true })).toContain(SMALL_CARD_LINE);
  });
});
