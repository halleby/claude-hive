# Backend tests pass beside two other full suites on Windows

Root `npm test` now passes on the owner's Windows PC while two other worktrees run their own full suites. The tests
start fewer git processes: a push into a test's bare remote starts no maintenance child, and `makeRepo` starts 3
processes instead of 6. Two backend groups still ran over their Windows limit and got 2× their worst loaded time. The
hive's own code doesn't change, and Mac and Linux limits stay as they were.

## Detail
- **How it was measured,** as in `2026-12-16-tests-pass-under-load-on-windows`, with two loads instead of one: two
  detached worktrees under the temp folder at the card's commit, each running root `npm test`, started 20 s before the
  card's own run. Git for Windows came first on PATH in all three. The measuring runs lifted every backend limit to
  600 s in an edit that wasn't committed, so each test reported its full time, and wrote vitest's JSON report; the
  loads ran without the lift. A run during which another card's vitest ran was void: three were, at 20:15, 22:04 and
  23:27 on 2026-12-19, all beside `worktree-setups-take-turns`'s suites. The clean runs came at night. Base commit
  `e0f31f8`, cuts at `3911a17`, limits at `55cb139`.
- **Full times per named test,** with lifted limits beside two suites: before is the base run (21:16), after the worse
  of two runs at the cut commit (00:20 and 00:50 on 2026-12-20).

  | Test | Group, Windows limit | Before | After |
  | --- | --- | --- | --- |
  | `ship.test.ts` "waits in Ship when the committer hits the limit, …" (the group's slowest) | committer group, 30 s, now 70 s | 31.5 s | 31.4 s |
  | `rulebook/index.test.ts` "refuses a rulebook that changed on main since Edit, then Save over it replaces it" | "Rulebooks", 30 s | 28.7 s | 25.8 s |
  | `keeper.test.ts` "judges a card moved on from Check as built: a code fix becomes a question" | "the batch", 20 s | 13.8 s | 12.0 s |
  | `keeper.test.ts` "Keep it as built: …" | "your answers in Check", 20 s | 24.1 s | 14.0 s |
  | `keeper.test.ts` "Change the code: …" | "your answers in Check", 20 s | 18.4 s | 12.4 s |
  | `tester.test.ts` "stores both roles' spec issues with the round, …" | "a passing card", 30 s | 22.4 s | 18.1 s |
  | `tester.test.ts` "starts a new tester for the same round on Retry after a stopped one, …" | "a failing bullet", 30 s | 25.2 s | 20.4 s |
  | `tester.test.ts` "starts a Try it card's app only once its kept copy is back" | "a restart mid-test", 30 s | 17.7 s | 17.0 s |
  | `queue.test.ts` "takes a card out with Leave the queue, and the card ahead of it still lands next" | "the Land on main queue", 60 s | 55.7 s | 36.7 s |
  | `preview/windowsProcesses.test.ts` "keeps a command line's “ ” and ø in Constrained Language Mode, in both calls" | its own, 60 s | 7.1 s | 6.5 s |

  One run each before and two after, on a machine whose times vary by run: the two after runs took 1473 s and 1182 s
  for the backend. At the base commit, `keeper.test.ts` "your answers in Check" (24.1 s of 20 s) and `tester.test.ts`
  "a failing bullet" (32.5 s of 30 s, "goes back to Build in one trip with the reviewer's bugs, …") were over their
  limit. After the cuts both stayed under it (14.0 s and 22.6 s), so they keep it, although their own time goes to the
  hive's worktrees and commits: the cuts lightened the two loads.
- **Limits that changed,** each the worst full time of the two after runs, doubled and rounded up to the next 10 s, on
  `win32` only:
  - `ship.test.ts` "Ship's committer and Claude's API": 30 s to 70 s (31.4 s). Elsewhere 30 s.
  - `restart/helper.test.ts` "starting the hive": the config's 20 s to 50 s (22.4 s, "fails as start when what it
    started ends before it answers"). Elsewhere 5 s, the config's default, now written on the group. This group isn't
    git-heavy: a scratch hive's `npm start` is slow to start beside two suites, and both loads failed it at 20 s in
    every clean run before the limit.
  - No other group passed its limit. The closest: `queue.test.ts` "the Land on main queue" 47.8 s of 60 s,
    `rulebook/index.test.ts` "with an origin" 25.8 s of 30 s, and `preview/shell.test.ts` "killTree on Windows"
    102.3 s of 240 s. `testTimeout` stays 20 s, with no `retry` and no worker cap.
- **Git processes,** from `GIT_TRACE` to a file over one file's run:

  | File | `trace: built-in:` lines | `git maintenance run --auto` children | `makeRepo` calls |
  | --- | --- | --- | --- |
  | `ship.test.ts` | 2549 before, 2366 after | 56 before (168 trace lines), 0 after | 39 |
  | `rulebook/index.test.ts` | 923 before, 816 after | 35 before (105 trace lines), 0 after | 19 |

  `makeRepo` starts `init`, `add` and `commit`: 3 processes, not 6, since its `user.name`, `user.email` and
  `core.autocrlf` go into `.git/config` with one `appendFileSync`. `makeBareRemote` in `testing.ts` appends
  `maintenance.auto = false` to the bare's own config, which `receive-pack` reads; 13 files use it, at 14 call sites.
  `queue.test.ts` drops its own `git config` for that key. Both `pushFromElsewhere` helpers pull only into a clone
  that already existed, and `rulebook/index.test.ts`'s makes its folder with `mkdirSync`, not a spawned `mkdir -p`.
  The same helper in `git/ship.test.ts` keeps its pull. The bares in `git/index.test.ts` and `hive.test.ts` take no
  push but use the helper too; the plain `init -q --bare` in `git/index.test.ts`, `projects/folders.test.ts` and the
  `clone --bare` mirror in `git/record.test.ts` stay as they were.
- **Total time against Ship's 20 min** (`LANDING_TEST_LIMIT_MS` in `hive.ts`, 1200 s), the card's root `npm test`
  beside two suites: base 1960 s (backend 1634 s), after the cuts 1802 s and 1455 s (lifted limits), proof runs
  1733 s, 1767 s and 1748 s. Every loaded run outran Ship's limit, so a landing beside two other suites still fails on
  time. Out of scope here; it stays in `docs/CLAUDE_TODO.md`.
- **The proof,** at `55cb139`, each run with both loads started 20 s before it and no other vitest on the machine. All
  three suites passed every time: the card's and both loads', each with backend 2791 passed and 5 skipped, frontend
  3479 and shared 229.
  - 01:24 on 2026-12-20, 1733 s (backend 1422 s, frontend 293 s).
  - 01:54, 1767 s (backend 1448 s, frontend 299 s).
  - 02:24, 1748 s (backend 1432 s, frontend 296 s).
- **The Constrained Language Mode test** (`preview/windowsProcesses.test.ts`, "keeps a command line's “ ” and ø in
  Constrained Language Mode, in both calls"): not reproduced. It passed 10 runs of 10 beside the two loads in their
  backend part (01:16–01:23 on 2026-12-20, 34–47 s a run), so its cause from the landing of
  `2026-12-16-build-refuses-a-card-without-a-worktree` is still unknown. It stays in `docs/CLAUDE_TODO.md`.
- **Recorded failures,** all `TestTimeoutError`, none frontend or shared:
  - In both loads at the base commit (21:16): `restart/helper.test.ts` "starting the hive" (3 tests, 20 s),
    `rulebook/index.test.ts` "refuses a rulebook that changed on main since Edit, …" (30 s), `tester.test.ts` "a
    failing bullet" › "starts a new tester on Retry after a failed one" (30 s), and in one load
    `rulebook/index.test.ts` "rebuilds on a main that moved on other files, without asking" (30 s).
  - In both loads at the cut commit: "starting the hive" (1 or 2 tests, 20 s), which the new limit covers.
  - In the loads beside a third suite (void run, 23:27): the committer group (2 tests, 30 s) and "starting the hive"
    (3 tests). With lifted limits in that run, `rulebook/index.test.ts` "refuses …" took 37.0 s against its 30 s.
- **No assertion changed,** and no expected value or count: `git diff` from the branch's base adds or removes no line
  with `expect`. `git diff main` reads three commits that landed on main during the build as part of the diff.
- **Not covered:** a Mac or Linux run, loads heavier than two other suites, Ship beside hive sessions and setups, and
  other machines. The proof ran with the hive idle at night.
