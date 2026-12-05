import type { CheckRound, VerifyBullet } from "@hive/shared";

export interface GuideBullet {
  bullet: VerifyBullet;
  /** 1-based place in the spec's How-to-verify list: the number a Fail line uses, matching the tester's n. */
  n: number;
  /** The tester's evidence for a bullet it failed or couldn't verify; null when it has no matching result, or passed. */
  reason: string | null;
  /** The tester's result, or null when there's none for this bullet. */
  result: "pass" | "fail" | "cant-verify" | null;
}

export interface Guide {
  /** Every bullet the tester didn't pass, in spec order: failed, can't verify, no result (e.g. reworded since). */
  yours: GuideBullet[];
  /** The bullets the tester passed, in spec order. */
  passed: GuideBullet[];
  /** The Check round the results come from; null when no tester round applies. */
  round: number | null;
  /** Why no tester round applies; null when one does. */
  why: string | null;
}

/** Pairs the spec's How-to-verify bullets with a Check round's tester results, by key. Pure. */
export function testGuide(bullets: VerifyBullet[], check: CheckRound | null): Guide {
  const tester = check?.tester ?? null;
  if (!check || !tester || tester.outcome !== "checked") {
    const why = !check ? "No Check round is kept." : !tester ? "Check ran no tester in this round." : tester.reason;
    const yours = bullets.map((bullet, i): GuideBullet => ({ bullet, n: i + 1, reason: null, result: null }));
    return { yours, passed: [], round: null, why };
  }
  const results = new Map(tester.bullets.map((b) => [b.key, b]));
  const yours: GuideBullet[] = [];
  const passed: GuideBullet[] = [];
  bullets.forEach((bullet, i) => {
    const found = results.get(bullet.key);
    const entry: GuideBullet = {
      bullet,
      n: i + 1,
      reason: found && found.result !== "pass" ? found.evidence : null,
      result: found?.result ?? null,
    };
    (found?.result === "pass" ? passed : yours).push(entry);
  });
  return { yours, passed, round: check.round, why: null };
}
