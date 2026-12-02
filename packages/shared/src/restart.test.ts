import { describe, expect, it } from "vitest";
import { HELPER_LIMITS, RESTART_STEPS, helperStepWords, restartTimeLimit, shortSha } from "./restart";

describe("restart contract", () => {
  it("adds the helper's limits up: about 4 minutes, or about 35 with an install", () => {
    const plain = restartTimeLimit(false);
    const install = restartTimeLimit(true);
    expect(plain).toBe(30_000 + 30_000 + 90_000 + 30_000 + 90_000);
    expect(install - plain).toBe(2 * HELPER_LIMITS.installMs + HELPER_LIMITS.typecheckMs + HELPER_LIMITS.buildMs);
    expect(Math.round(plain / 60_000)).toBeGreaterThanOrEqual(4);
    expect(Math.round(install / 60_000)).toBe(35);
  });

  it("lists the six steps in order, and words each helper step", () => {
    expect(RESTART_STEPS).toEqual(["fetch", "forward", "typecheck", "build", "wait", "restart"]);
    expect(helperStepWords("install")).toBe("Installing dependencies failed.");
    expect(helperStepWords(null)).toBe("It didn't start.");
    expect(shortSha("e5b07d4aa1b2")).toBe("e5b07d4");
  });
});
