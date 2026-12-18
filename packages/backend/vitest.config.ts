import { defineConfig } from "vitest/config";

const windows = process.platform === "win32";

export default defineConfig({
  test: {
    // Many backend tests run real git in throwaway repos, and git is several times slower on Windows: a busy Windows
    // machine passed the 5 s default on tests that pass alone (docs/changelog/2026-12-02-backend-suite-passes-on-windows.md).
    testTimeout: windows ? 20_000 : 5_000,
    // Hooks build the same throwaway repos (makeRepo, a card's worktree), so they get the same headroom there.
    hookTimeout: windows ? 60_000 : 10_000,
    // Every git the tests start, the hive's own included, skips the `git maintenance run --auto` child git starts
    // after a commit, fetch or merge: one process fewer each time, where one takes 110-350 ms to start
    // (docs/changelog/2026-12-16-tests-pass-under-load-on-windows.md).
    env: windows ? { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "maintenance.auto", GIT_CONFIG_VALUE_0: "false" } : {},
  },
});
