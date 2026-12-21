# Backend tests pass beside three other full suites on Windows

Root `npm test`'s backend tests now pass on the owner's Windows PC while three other worktrees run their own full
suites. A Rulebook Save that commits to an origin starts 4 fewer git processes, and a landing 5 fewer. A test's origin
setup starts 3 git processes instead of 8–11. Ten groups, two tests and one wait ran over their Windows limit beside
three suites and got 2× their worst loaded time. The hive behaves the same, and Mac and Linux limits stay as they were.
It revisits `2026-12-19-backend-tests-beside-two-suites`, which did the same beside two suites.

## Detail
- **How it was measured,** as in `2026-12-19-backend-tests-beside-two-suites`, with three loads: three detached
  worktrees under the temp folder at the measured commit, each running root `npm test`, started 20 s before the
  card's own run. Git for Windows came first on PATH in all four. A measuring run lifted every backend limit to 600 s
  in an edit that wasn't committed, with vitest's JSON report; the loads ran without the lift. The card's own
  measuring runs ran in a fourth temp worktree at the same commit, so the lift never touched the card's branch. A
  sampler listed the machine's vitest processes every 30 s; a run with a fifth vitest was void. Base commit `6331cae`,
  cuts at `d623508`, limits at `6751f0f`, the seeder test's fix at `f119cff` and the settle test's limit at
  `3b8e02d`.
- **Void and lost runs,** all on 2026-12-20: 17:43 (a `villa-ultima` card's vitest from 17:53 to 18:01), 18:14 (no
  JSON report: the lift script missed `vitest.config.ts`'s CRLF line ends), 19:39
  (`restart-helper-kills-the-whole-tree` and two `villa-ultima` cards), 21:52 (a `villa-ultima` vitest from 22:10 to
  22:13). A run started at 19:38 was
  stopped at once: the card's measuring worktree was still at the base commit.
- **Full times per named test,** with lifted limits beside three suites: before is the base run (18:58), after the
  two runs at the cut commit (20:20 and 21:03) and one at `f119cff` (22:41), after the seeder's fix. Times vary a lot
  by run: the backend took 1901 s at the base, then 2046 s, 2306 s and 2008 s.

  | Test | Group, Windows limit | Before | After |
  | --- | --- | --- | --- |
  | `rulebook/index.test.ts` "refuses a rulebook that changed on main since Edit, then Save over it replaces it" | "Rulebooks", 30 s, now 70 s | 39.4 s | 30.0, 21.2, 30.7 s |
  | `git/ship.test.ts` "pushes main forward only, and says when main moved on" | "Ship's git", config 20 s, now 50 s | 15.3 s | 21.5, 23.5, 20.7 s |
  | `tryit.test.ts` "sends a bug to the same developer once the keeper reads it, …" | "worktree setup and Try it", config 20 s, now 60 s | 11.8 s | 12.5, 26.3, 12.1 s |
  | `check.test.ts` "gives the developer one more round on Back to Build, …" | "Check lane", config 20 s, now 60 s | 14.5 s | 12.9, 27.2, 14.0 s |
  | `sendback.test.ts` "signs off on its own when the spec writer skips review; …" | "Send back and amendments", config 20 s, now 70 s | 14.0 s | 17.0, 30.5, 14.6 s |
  | `keeper.test.ts` "names the earlier issue of a repeat by its section …" | "the spec keeper", config 20 s, now 70 s | 13.5 s | 14.8, 33.6, 14.8 s |
  | `usageLimit.test.ts` "carries a waiting hands-off card and a pending talk retry on in one list, …" | its own, 30 s, now 80 s | 21.8 s | 20.0, 39.1, 21.2 s |
  | `tester.test.ts` "starts a Try it card's app only once its kept copy is back" | "Check's tester", 30 s, now 100 s | 23.3 s | 26.0, 48.0, 23.8 s |
  | `ship.test.ts` "after a conflict, brings the card back to Ship to wait for Land on main" | "Ship lane", 60 s, now 150 s | 44.3 s | 41.6, 70.7, 38.0 s |
  | `queue.test.ts` "takes the 2nd place behind a card already queued" | "the Land on main queue", 60 s, now 150 s | 44.8 s | 41.6, 70.8, 39.9 s |
  | `preview/apps.test.ts` "stops a process that never listens, once its time is up" | its own 30 s and a 16 s wait, now 80 s both | 11.0 s | 35.6 s (failed at its wait), 16.5, 21.0 s |
  | `preview/apps.test.ts` "settles once a process that doesn't come up has stopped" | its own, 30 s, now 60 s | 14.9 s | 27.4, 16.3, 24.2 s |
  | `seeder.test.ts` "stops the paused seeder's 10 minutes, and Resume's turn gets a fresh limit of its own" | "the seeder", 30 s | 12.7 s | 11.8, 37.4 s (failed, a race), 11.6 s |
  | `route.test.ts` "stops in Check for the spec keeper only, sends its fix to Build, …" | "a route that leaves out lanes", config 20 s | 20.6 s | 18.1, 11.8, 15.5 s |

  The 21:03 run was the heaviest: tests that don't touch git, such as `keeper.test.ts` and `check.test.ts`, took
  twice their time in the other runs. The cuts brought the rulebook test from 39.4 s to 21.2–30.7 s, but not under its
  30 s in every run.
- **Limits that changed,** each the worst full time of the after runs, doubled and rounded up to the next 10 s, on
  `win32` only. A group that had no limit of its own now writes the config's 5 s for elsewhere, as
  `2026-12-19-backend-tests-beside-two-suites` did for "starting the hive":
  - `git/ship.test.ts` "Ship's git" 50 s (23.5 s), `tryit.test.ts` "worktree setup and Try it" 60 s (26.3 s),
    `check.test.ts` "Check lane" 60 s (27.2 s), `sendback.test.ts` "Send back and amendments" 70 s (30.5 s) and
    `keeper.test.ts` "the spec keeper" 70 s (33.6 s), all from the config's 20 s.
  - `rulebook/index.test.ts` "Rulebooks" 30 s to 70 s (30.7 s), `usageLimit.test.ts` 30 s to 80 s (39.1 s),
    `tester.test.ts` "Check's tester" 30 s to 100 s (48.0 s), `ship.test.ts` "Ship lane" 60 s to 150 s (70.7 s) and
    `queue.test.ts` "the Land on main queue" 60 s to 150 s (70.8 s).
  - `preview/apps.test.ts` "stops a process that never listens, once its time is up": its own limit and its
    `waitFor` for the stop, 30 s and 16 s, both to 80 s. The test ran out at its wait (35.6 s), so the wait counts as
    a limit, and both get 2× the test's time.
  - `preview/apps.test.ts` "settles once a process that doesn't come up has stopped": 30 s to 60 s (27.4 s). It
    passed its limit in no measuring run, but two loads ran out of its 30 s in the void run at 21:52, so it was
    measured again at 22:41 and got 2× its worst time.
  - No other group passed its limit. `testTimeout` stays 20 s, `hookTimeout` 60 s, with no `retry` and no worker cap.
- **The seeder test's race,** fixed in the test at `f119cff`: "stops the paused seeder's 10 minutes, …" set its
  600 ms `setupLimitMs` before the card's worktree setup. The hive reads it for the setup's run too, which also covers
  the setup's git steps (`docs/specs/2026-12-18-worktree-setups-take-turns.md`). Beside three suites the setup ran out
  before the test ended it, and no seeder started: once at the setup wait (21:03), and in two loads at 80 s and at a
  `waitFor` (21:52). The test now sets the limit once the setup is done, as "stops a seeder that runs longer than the
  setup's limit" does. The raise that `6751f0f` first gave the seeder group and its setup wait was taken back.
- **Git processes,** from `GIT_TRACE` to a file over one file's run alone:

  | File | `trace: built-in:` lines before | after |
  | --- | --- | --- |
  | `ship.test.ts` | 2597 | 2223 |
  | `rulebook/index.test.ts` | 816 | 608 |

  One test of each, before and after: `rulebook/index.test.ts` "moves your checkout's main when main is checked out
  clean" 41 to 29, which is 8 fewer for the origin setup with its fetch and 4 fewer for the Save. `ship.test.ts`
  "squashes, tests and pushes one commit, …" 77 to 67, which is 5 fewer for the setup without a fetch and 5 fewer for
  the landing. Per helper:
  - `mainBase` and `unpushedCount` take the caller's `hasOrigin` answer: one `git remote get-url` fewer each, once in a
    Save and three times in a landing (`landingCheck` twice, `landFlow` once). `shipPlan` and `recoverLanding` pass it
    too. `enterRefine`, the other `mainBase` callers in `hive.ts` and `git/record.ts` still ask git.
  - `blobAt`: one `git cat-file --batch-check` with two lines on stdin, not two `rev-parse` calls. `git/rulebook.ts`'s
    runner got an `input` option, written to the child's stdin.
  - `squashTree` and `commitFileOnBase`: one `git log -1 --no-show-signature --format=%H%x00%T <ref> --` for the base's
    commit and tree, not two `rev-parse` calls. Both share `commitAndTree` in `git/ship.ts`. `resolveCommit` had no
    caller left and went.
  - `moveLocalMain`: where main is checked out, main's commit is the `HEAD` line of `git worktree list --porcelain`, so
    its `rev-parse refs/heads/main` doesn't run. `mainCheckout` reads the same list through one private reader.
  - `addOrigin` in `testing.ts`: `git clone -q --bare --no-hardlinks`, its `upload-pack` (run through `sh`), and
    `git update-ref refs/remotes/origin/main main`; the remote's config lines are appended. It replaced
    `makeBareRemote`, `remote add`, `push` and `fetch` at 12 sites in 11 files. `makeBareRemote` stays for
    `git/index.test.ts` and `hive.test.ts`. `ship.test.ts`'s committer group writes `maintenance.auto` and `gc.auto`
    in one append, and `rulebook/index.test.ts` "refresh reads local main" makes its folder with `mkdirSync`.
- **Total time against Ship's limit** (`LANDING_TEST_LIMIT_MS` in `hive.ts`), the card's root `npm test` beside
  three suites: base 2282 s (backend 1901 s), after the cuts 2482 s, 2708 s and 2445 s (lifted limits), proof runs
  2416 s, 2381 s and 2404 s, and the loads 2383–2420 s. Every loaded run took twice the 1200 s the limit was when
  they ran. `2026-12-20-landing-test-limit-60-minutes` made it 3600 s, which all of them fit.
- **The proof,** at `3b8e02d`, each run with the three loads started 20 s before it and no other vitest on the
  machine. A run counts when the backend tests pass in all four suites, apart from the hive's own code below.
  - 23:23 on 2026-12-20, 2416 s (backend 2116 s, frontend 269 s). The three loads passed all three suites. The
    card's backend failed only the restart helper's "five starts out of five".
  - 00:05 on 2026-12-21, 2381 s (backend 1952 s, frontend 396 s). The card's backend passed, and its frontend failed
    `projectFilterContext.test.tsx` once. One load failed "is stopped by Stop within the grace, …" (21.4 s), and one
    the five starts.
  - 00:45, 2404 s (backend 1973 s, frontend 399 s). All four suites passed in full: backend 2848 passed and 5
    skipped, frontend 3488 and shared 232.
- **Recorded failures,** out of scope, in `docs/CLAUDE_TODO.md`. The first three are the hive's own code, which
  ends processes too slowly or misses some beside three suites:
  - `restart/helper.test.ts` "ends what npm and the server start while it ends the tree, five starts out of five":
    the tree ender said `done`, and processes still ran in the checkout. It failed in the card's own run in every
    measuring run but the 21:03 one, in two loads at 22:41, in the card's first proof run and in one load of the
    second. It landed on main the same day (`2026-12-20-restart-helper-ends-what-npm-starts`).
  - `restart/helper.test.ts` "fails as health when what it started never answers": `EPERM` on its checkout folder in
    one load (21:52), which a process the ender missed holds.
  - `preview/apps.test.ts` "is stopped by Stop within the grace, …": Stop took 18.1 s, 19.5 s and 21.4 s against the
    18 s its `expect` allows, in one load each at 20:20, 22:41 and in the second proof run. The limit is on an
    `expect` line, which this card doesn't change.
  - Seen once, not explained: `push.attack.test.ts` "posts an oddly spelled endpoint only to the push service's own
    host, …" failed with `connect EACCES 127.0.0.1:60438` in one load at 21:03. It didn't come back, so the test
    stays as it is.
- **Frontend and shared:** the frontend's `components/projectFilterContext.test.tsx` "clears a filter whose only
  shown project went while the page was closed" failed twice, in one load at 21:03 and in the card's second proof run,
  with `['B', 'C']` stored where `[]` was expected. No shared test failed. The Constrained Language Mode tests in
  `preview/windowsProcesses.test.ts` passed in every run.
- **No assertion changed,** and no expected value: `git diff main...HEAD -- packages/backend/src` adds or removes no
  line with `expect`.
- **Not covered:** a Mac or Linux run, loads heavier than three other suites, Ship beside hive sessions and setups,
  and other machines. The runs had the hive's cards running beside them at times, but no other vitest.
