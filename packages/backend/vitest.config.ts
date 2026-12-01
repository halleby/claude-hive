import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Many backend tests run real git in throwaway repos, and git is several times slower on Windows: a busy Windows
    // machine passed the 5 s default on tests that pass alone (docs/changelog/2026-12-02-backend-suite-passes-on-windows.md).
    testTimeout: process.platform === "win32" ? 20_000 : 5_000,
    // Hooks build the same throwaway repos (makeRepo, a card's worktree), so they get the same headroom there.
    hookTimeout: process.platform === "win32" ? 60_000 : 10_000,
  },
});
