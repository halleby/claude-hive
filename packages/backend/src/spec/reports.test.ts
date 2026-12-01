// The spec keeper's report and its plain words (docs/specs/2026-11-29-readable-spec-keeper-questions.md, The keeper's
// report): the schema asks for them, and a bad set never fails the turn.
import { describe, expect, it } from "vitest";
import { plainWords } from "../testing";
import { KEEPER_SCHEMA, parseKeeperReport, parseSetupReport, SETUP_SCHEMA } from "./reports";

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
