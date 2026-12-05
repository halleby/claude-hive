import { describe, expect, it } from "vitest";
import { howToVerify } from "@hive/shared";
import type { CheckRound, TesterRound } from "@hive/shared";
import { testGuide } from "./verifyGuide";

const SPEC = `# T

## Outcome

**What you get:**

- A **font size** field per printer.

**How to verify:**

- Open the settings
  and set the size to 24.
- Print a label.
- Reload the page.

## Design

secret
`;
const bullets = howToVerify(SPEC);

const tester = (over: Partial<TesterRound> = {}): TesterRound => ({
  outcome: "checked",
  reason: "",
  summary: "",
  bullets: [],
  mockup: null,
  app: [],
  shared: [],
  issues: [],
  ...over,
});
const round = (t: TesterRound | null): CheckRound => ({ round: 2, summary: "S", bugs: [], smallBugs: [], tester: t });

describe("testGuide", () => {
  it("puts the unpassed first with their spec numbers, and matches by key", () => {
    const guide = testGuide(
      bullets,
      round(
        tester({
          bullets: [
            { n: 1, key: bullets[0]!.key, text: "Open the settings and   set the size to 24.", result: "pass", evidence: "ok" },
            { n: 2, key: bullets[1]!.key, text: "Print a label.", result: "cant-verify", evidence: "No printer" },
            { n: 3, key: bullets[2]!.key, text: "Reload the page.", result: "fail", evidence: "Size lost" },
          ],
        }),
      ),
    );
    expect(guide.passed.map((b) => b.n)).toEqual([1]);
    expect(guide.passed[0]?.reason).toBeNull();
    expect(guide.yours.map((b) => [b.n, b.result, b.reason])).toEqual([
      [2, "cant-verify", "No printer"],
      [3, "fail", "Size lost"],
    ]);
    expect(guide.round).toBe(2);
    expect(guide.why).toBeNull();
  });

  it("matches a multi-line bullet by its normalized key", () => {
    expect(bullets[0]?.key).toBe("Open the settings and set the size to 24.");
    const guide = testGuide(
      bullets,
      round(tester({ bullets: [{ n: 1, key: "Open the settings and set the size to 24.", text: "x", result: "pass", evidence: "" }] })),
    );
    expect(guide.passed).toHaveLength(1);
  });

  it("gives a reworded bullet (no key match) to you, with no reason or result", () => {
    const guide = testGuide(
      bullets,
      round(tester({ bullets: [{ n: 1, key: "Print a label.", text: "Print a label.", result: "pass", evidence: "ok" }] })),
    );
    expect(guide.passed.map((b) => b.n)).toEqual([2]);
    expect(guide.yours.map((b) => [b.n, b.reason, b.result])).toEqual([
      [1, null, null],
      [3, null, null],
    ]);
  });

  it("gives every bullet to you with why when the round has no tester or no round", () => {
    const guide = testGuide(bullets, round(null));
    expect(guide.yours.map((b) => b.n)).toEqual([1, 2, 3]);
    expect(guide.passed).toEqual([]);
    expect(guide.round).toBeNull();
    expect(guide.why).toBe("Check ran no tester in this round.");
    expect(testGuide(bullets, null).why).toBe("No Check round is kept.");
    expect(testGuide(bullets, { ...round(null), tester: undefined }).why).toBe("Check ran no tester in this round.");
  });

  it("uses the tester's reason when it didn't check", () => {
    const guide = testGuide(bullets, round(tester({ outcome: "app-failed", reason: "The app didn't start." })));
    expect(guide.why).toBe("The app didn't start.");
    expect(guide.round).toBeNull();
    expect(guide.yours).toHaveLength(3);
  });
});
