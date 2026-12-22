# Owed follow-ups

Work this project owes and hasn't done, written and drained by Claude — the rules are
under *Owed follow-ups* in `CLAUDE.md`. Items are deleted when the work lands, so this
is not a record of anything; `docs/changelog/` is. A line you add here is read as a request.

- **Roles are enforced only by their instructions** — every session runs with full access in auto mode, so a
  reviewer told not to edit, or a blind spec reviewer told what to read, can still do otherwise. A per-role
  permissions policy is parked. Surfaced by `2026-11-26-full-access-auto-mode`.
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
- **A failed "five starts out of five" can leave its loop running after the suite** — `src/restart/helper.test.ts`
  starts a bash `while :` loop marked `hive-restart-loop-<n>`, which forks a node every 50 ms. When the tree ender
  misses it, the test's own cleanup lists and ends what is left up to 5 times; beside three other full suites the loop
  twice outlived it and the suite. At 00:05 on 2026-12-22 it held 908 processes, and was ended by hand. A later suite
  on the same machine then runs beside it. Surfaced by `2026-12-21-tests-beside-three-suites`.
- **The app runner's time-limit tests run out beside three other full suites** — in `src/preview/apps.test.ts`, on
  2026-12-21/22: "runs a command to its end, and kills one past its time limit" (32.7–34.1 s of 30 s), "keeps the
  first 40 failure lines, and a run past its time limit has no exit code" (31.7–32.8 s of 30 s), "names the files of
  every failure line, each once, past the 40 lines it keeps" (32.6–34.0 s of 30 s), "starts each process in its
  folder, shows it running once its port listens, and stops the whole group" (40.1–70.3 s of 40 s), "is dropped by
  the servers' Stop, and keeps waiting through their Restart" (111–112 s of 80 s), and "is stopped by Stop within the
  grace, …" (Stop took up to 36.4 s against 18 s). Each ends a process tree through `killTree`. They failed in 2–7
  suites of 8 in two runs, one of them beside a leaked restart loop, and in no suite of the third. Alone the file
  passed 35 of 35 in 38 s. Surfaced by `2026-12-21-tests-beside-three-suites`.
- **killTree's "five Stops out of five" runs out beside three other full suites** — `src/preview/shell.test.ts`
  "killTree on Windows" › "ends what a command starts while the tree ends, five Stops out of five" took 246–254 s of
  its 240 s in all four suites of one run (23:11 on 2026-12-21), the run a restart loop leaked from. Surfaced by
  `2026-12-21-tests-beside-three-suites`.
- **Stop under load can leave a forked grandchild running on Windows** — beside another full suite, a landing's Stop
  twice left a `sleep 600` running that bash forked inside an `if` (`if …; then sleep 600; fi`), in `queue.test.ts`.
  Alone, `killTree` ended every form, plain or forked, in about 10 s. The time limit and the app's Stop use the same
  `killTree`, so a real test command's workers can run on too. Surfaced by `2026-12-21-stop-ends-a-landing`.
- **The tree ender misses what a Node process's child starts just before the kill** — when `TREE_ENDER` ends npm, or
  any Node process, Node's job object ends that process's own children at once. A child that started after the
  round's list is never listed, so its own child runs on with an unknown parent, and the ender prints `done`. Under
  load this fails `src/restart/helper.test.ts` "ends what npm and the server start while it ends the tree, five
  starts out of five" in about 1 of 25 starts: npm's `cmd /d /s /c node server.cjs` dies unlisted, and the server and
  its loop run on. "fails as health when what it started never answers" fails the same way, with `EPERM` on its
  folder. The same script runs Stop in `preview/shell.ts`. `taskkill /T`, with its output read for the ids it
  ended and their parents, narrows the window to taskkill's own read. Surfaced by
  `2026-12-20-restart-helper-ends-the-whole-tree`.
