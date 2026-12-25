// DESIGN.md and its sidecar change together (docs/changelog/2026-12-25-design-record-changes-as-a-pair.md).
// Impeccable compares DESIGN.md with the fingerprint in .impeccable/design.json at the start of every design session,
// and warns when they differ. A change that touched only DESIGN.md left that warning behind, again and again.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), "utf8");
const design = read("DESIGN.md").replace(/\r\n/g, "\n");
const sidecar = JSON.parse(read(".impeccable/design.json")) as {
  designMdFingerprint: { algorithm: string; normalization: string; digest: string };
  narrative: { rules: { name: string; body: string }[] };
};

const HOW =
  "Bring .impeccable/design.json up to DESIGN.md (its rules, dos, don'ts, tokens and components), then run " +
  "`impeccable design-sidecar stamp` from the repo root. Never stamp without bringing it up to date.";

describe("the design record", () => {
  it("has a sidecar that was brought up to this DESIGN.md", () => {
    expect(sidecar.designMdFingerprint).toMatchObject({ algorithm: "sha256", normalization: "lf-v1" });
    const digest = createHash("sha256").update(design).digest("hex");
    expect(sidecar.designMdFingerprint.digest, `DESIGN.md changed after the sidecar. ${HOW}`).toBe(digest);
  });

  it("holds every named rule of DESIGN.md in the sidecar too", () => {
    const named = [...design.matchAll(/^- (The [^.\n]+ Rule)\. /gm)].map((match) => match[1]!);
    expect(named.length).toBeGreaterThan(10);
    const kept = new Set(sidecar.narrative.rules.map((rule) => rule.name));
    expect(named.filter((name) => !kept.has(name)), HOW).toEqual([]);
  });
});
