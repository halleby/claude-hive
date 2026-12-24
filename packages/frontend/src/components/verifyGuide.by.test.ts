// docs/changelog/2026-12-23-each-bullet-says-who-checks-it.md
import { describe, expect, it } from "vitest";
import { howToVerify, type CheckRound, type TesterRound } from "@hive/shared";
import { testGuide } from "./verifyGuide";

const bullets = howToVerify(`# T

## Outcome

**How to verify:**

- Open the settings. Checked by: the tester.
- The 33rd is refused. Checked by: a test.
- Print a label. Checked by: you.
`);
const round = (tester: TesterRound | null): CheckRound => ({ round: 2, summary: "S", bugs: [], smallBugs: [], tester });
const numbers = (list: { n: number }[]) => list.map((b) => b.n);

describe("testGuide with bullets that say who checks them", () => {
  it("lists a test's bullet apart, and leaves yours to you", () => {
    const guide = testGuide(bullets, round({
      outcome: "checked", reason: "", summary: "", mockup: null, app: [], shared: [], issues: [],
      bullets: [{ n: 1, key: bullets[0]!.key, text: "", result: "pass", evidence: "ok" }],
    }));
    expect([guide.passed, guide.covered, guide.yours].map(numbers)).toEqual([[1], [2], [3]]);
  });

  it("counts a test's bullet as checked in a round with no tester, and as yours with no round at all", () => {
    const alone = testGuide(bullets, round(null));
    expect([numbers(alone.covered), numbers(alone.yours), alone.check, alone.round]).toEqual([[2], [1, 3], 2, null]);
    expect(numbers(testGuide(bullets, null).yours)).toEqual([1, 2, 3]);
  });
});
