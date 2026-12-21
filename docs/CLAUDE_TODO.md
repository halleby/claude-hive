# Owed follow-ups

Work this project owes and hasn't done, written and drained by Claude — the rules are
under *Owed follow-ups* in `CLAUDE.md`. Items are deleted when the work lands, so this
is not a record of anything; `docs/changelog/` is. A line you add here is read as a request.

- **Roles are enforced only by their instructions** — every session runs with full access in auto mode, so a
  reviewer told not to edit, or a blind spec reviewer told what to read, can still do otherwise. A per-role
  permissions policy is parked. Surfaced by `2026-11-26-full-access-auto-mode`.
- **A backend test can still fail under load on Windows** — `src/preview/windowsProcesses.test.ts` "keeps a command
  line's “ ” and ø in Constrained Language Mode, in both calls" failed at 2.1 s in the first test run of the landing
  of `2026-12-16-build-refuses-a-card-without-a-worktree`. It passed 10 runs of 10 beside two suites
  (`2026-12-19-backend-tests-beside-two-suites`), and in every run beside three
  (`2026-12-20-backend-tests-beside-three-suites`); its cause is unknown.
- **Beside three other full suites, some tests fail for a cause no test limit fixes** — mostly the hive's Windows
  process ending, which is too slow or misses processes there (`2026-12-20-backend-tests-beside-three-suites`).
  `src/restart/helper.test.ts` "ends what npm and the server start while it ends the tree, five starts out of five":
  the tree ender says `done` while processes still run in the checkout, in most of the card's own runs and in some
  loads. "fails as health when what it started never answers" once failed with `EPERM` on its folder, which such a
  process holds. `src/preview/apps.test.ts` "is stopped by Stop within the grace, …": Stop took 18.1–21.4 s against
  the 18 s its `expect` allows. Seen once: `src/push.attack.test.ts` "posts an oddly spelled endpoint only to the
  push service's own host, …" with `connect EACCES 127.0.0.1:60438`. Seen twice, in the frontend:
  `src/components/projectFilterContext.test.tsx` "clears a filter whose only shown project went while the page was
  closed", with `['B', 'C']` stored where `[]` was expected.
- **A landing's test run has no Stop** — while Ship runs a landing's tests, `rule("stop")` in
  `packages/shared/src/laneActions.ts` needs a running turn, and `Hive.stop` never ends a `runToEnd` run. Pause is
  greyed, and Delete card, Back to Build and Back to Try it answer 409. Restart and update waits with Restart greyed
  (`LANDING_ONLY` in `restart/controller.ts`), and its gate starts no new turn in any project. The project's Land on
  main queue waits too. A hung test command holds the card for `LANDING_TEST_LIMIT_MS`, 60 minutes, and only ending
  the hive's process gets out sooner (`2026-12-20-landing-test-limit-60-minutes`).
- **The tree ender misses what a Node process's child starts just before the kill** — when `TREE_ENDER` ends npm, or
  any Node process, Node's job object ends that process's own children at once. A child that started after the
  round's list is never listed, so its own child runs on with an unknown parent, and the ender prints `done`. Under
  load this fails `src/restart/helper.test.ts` "ends what npm and the server start while it ends the tree, five
  starts out of five" in about 1 of 25 starts: npm's `cmd /d /s /c node server.cjs` dies unlisted, and the server and
  its loop run on. "fails as health when what it started never answers" fails the same way, with `EPERM` on its
  folder. The same script runs Stop in `preview/shell.ts`. `taskkill /T`, with its output read for the ids it
  ended and their parents, narrows the window to taskkill's own read. Surfaced by
  `2026-12-20-restart-helper-ends-the-whole-tree`.
