# Tests pass under load on Windows

Root `npm test` now passes on the owner's Windows PC while a second worktree on the same branch runs its own full
suite. Each of the 15 files that failed under load has a cause found by measurement and a fix in the tests or their
setup: races wait for the event they meant, held folders wait for what holds them, and git starts no maintenance
child on Windows. The hive's own code doesn't change, and no limit went up.

## Detail
- **How it was measured.** One reference load: a second worktree of the card's branch running root `npm test`,
  started first, with Git for Windows first on PATH. Three kinds of run, each with vitest's JSON report: each file
  alone on a quiet machine, a quiet full run, and full runs beside the load. A run that another card's vitest touched
  didn't count. The machine was rarely quiet: 9 tries of single files and 2 full runs were void, and a quiet window
  came mostly at night. The base commit was `49abf6f`.
- **Times on the base commit,** per file: alone, in a quiet full run (781 s in all), beside the load (the worse of
  two runs, 1244 s and 1245 s), and the slowest test beside the load against its Windows limit.

  | File | Alone | Quiet full run | Beside the load | Slowest test, limit |
  | --- | --- | --- | --- | --- |
  | `ship.test.ts` | 135.5 s | 357.1 s | 530.4 s | 25.9 s of 60 s ("Ship lane"); 21.4 s of 30 s (committer group) |
  | `steps.test.ts` | 126.7 s | 339.9 s | 496.1 s | 35.1 s of 120 s |
  | `tester.test.ts` | 108.7 s | 302.0 s | 461.3 s | 15.1 s of 30 s |
  | `queue.test.ts` | 94.1 s | 244.6 s | 375.3 s | 33.2 s of 60 s |
  | `sendback.test.ts` | 64.1 s | 168.8 s | 234.9 s | 9.1 s of 20 s |
  | `rulebook/index.test.ts` | 46.9 s | 101.3 s | 175.1 s | 20.2 s of 30 s |
  | `size.test.ts` | 24.4 s | 55.0 s | 98.0 s | 7.0 s of 20 s |
  | `preview/apps.test.ts` | 20.9 s | 41.4 s | 72.2 s | 13.8 s of 80 s |
  | `forYou.test.ts` | 20.5 s | 45.4 s | 76.5 s | 5.9 s of 20 s |
  | `restart/helper.test.ts` | 15.7 s | 24.8 s | 41.1 s | 7.0 s of 20 s |
  | `testerPaths.test.ts` | 13.3 s | 28.9 s | 48.9 s | 9.3 s of 30 s |
  | `push.attack.test.ts` | 8.4 s | 16.4 s | 19.5 s | 3.1 s of 20 s |
  | `remote.attack.test.ts` | 6.2 s | 12.7 s | 18.2 s | 2.4 s of 20 s |
  | `phone.test.ts` | 1.9 s | 4.3 s | 6.4 s | 0.4 s of 20 s |
  | `frontend/src/pages/Tokens.test.tsx` | 0.4 s | 0.7 s | 1.3 s | under 0.1 s of 20 s |

- **The eight git-heavy files** (`ship`, `steps`, `tester`, `queue`, `sendback`, `rulebook/index`, `size`,
  `testerPaths`): beside the reference load each runs about 4 times as long as alone, and every group stays under its
  Windows limit, so **no limit changed** (the rule: 2× the worst loaded time, only for a group over its limit). After
  the git cut the worst loaded times were 32.9 s (`steps`), 30.3 s (`queue`), 25.0 s and 24.9 s (`ship`'s two groups)
  and 18.5 s (`rulebook/index`). Their earlier timeouts came with heavier load than one other suite: with several
  cards' suites at once, `ship.test.ts`'s committer group took 36.8 s and 40.0 s against its 30 s, and
  `rulebook/index.test.ts` "refuses a rulebook that changed on main since Edit, then Save over it replaces it" 37.0 s.
  See `docs/CLAUDE_TODO.md`. This builds on `2026-12-13-longer-test-waits-on-windows`, which raised limits once by
  guess.
- **`queue.test.ts` was a held folder, not a time limit.** "stops a card when, without a remote, your checkout has main
  checked out with uncommitted changes" failed with `EPERM` on its `hive-queue-*` folder in 3 runs, quiet ones too.
  After B stops, the queue moves on to C, which runs the same check with git in C's worktree, inside that folder,
  while the test ends. The test now waits for C's error line. Its `beforeEach` also turns `maintenance.auto` off in
  the bare origin, as it already did in the working repo.
- **Fewer git processes:** `vitest.config.ts` sets `GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0=maintenance.auto`,
  `GIT_CONFIG_VALUE_0=false` on `win32`. `GIT_TRACE` over `ship.test.ts`: 261 `git maintenance run --auto` children
  without it, 54 with it. The 54 left all come from `git receive-pack`, one per push into a test's local bare remote:
  git clears `GIT_CONFIG_COUNT` for the receiving side, so no environment variable reaches it. One `git commit` with
  the variables starts no maintenance child (3 trace lines without them). With all of this card's changes, the quiet
  full run went from 781 s to 733 s and the loaded one from 1244 s to 1181 s, one run each.
- **No worker cap.** `maxWorkers: "50%"` on `win32`: quiet 733 s without it and 731 s with it; beside the load 1181 s
  without it and 1254 s with it (the load carried the same config). The loaded run got longer, so the cap is out.
  `2026-12-01-frontend-test-timeouts` rejected a cap for the frontend on a Mac, and the frontend config doesn't change.
- **No `retry` in either config:** Ship already runs a failed file twice
  (`2026-12-08-ship-lands-when-no-test-file-fails-twice`).
- **The races, by file:**
  - `push.attack.test.ts` "keeps another phone's endpoint, handed in as this phone's own, on this phone's row alone"
    (2 sealed pushes, not 1; 2 of 19 runs beside the load on the base commit): with the group's `settleMs: 25`, a
    test that ran longer sent phone a status push, sealed with the same keys, before the test push. The test now sits
    in a nested `describe` ("with no status push") whose `beforeEach` restarts the harness with `settleMs: 3_600_000`.
    The other tests of the group keep 25 ms. The count still covers every push sealed for those keys.
  - `remote.attack.test.ts` "takes a near miss…" and `phone.test.ts` ("Pair a phone: Meshnet isn't up"): reproduced
    beside the load in `phone.test.ts` 6 times and `remote.test.ts` 6 times in 55 rounds. `info().problem` read
    `listen EADDRINUSE` on the port the local listener held: `startHarness` called `freePort()` twice, and Windows
    handed the freed port back, so the Meshnet listener never came up. `remote/harness.ts` now takes both ports in one
    `freePorts(2)`, which keeps them apart. `remote.test.ts`'s 409s, `null` rebinds and `EPROTO` were the same cause.
    `remote/harness.ts` counts as a test file: only test files import it.
  - `frontend/src/pages/Tokens.test.tsx` "gives each round an id…" (`#build-1` missing, once in 2 loaded runs): the
    heading renders before the tokens load. The test waits for `#build-1`, then checks the same five ids. "shows the
    card total, one table with a shaded row per lane…" lost the same race in a proof run on 2026-12-18 (no region
    "This card"). It now finds the region with `findByRole`, as the file's "not recorded" test already did.
- **The held folders, by file:**
  - `forYou.test.ts` at import: `CAN_SYMLINK` in `testing.ts` removed its probe folder with a bare `rmSync`, so an
    `EPERM` failed every importer. It now uses `removeTemp` in a `try`, and a probe folder left behind is ignored. Not
    reproduced in 4 suites beside the load; the cause is the 2026-12-08 record. `makeRepo` makes its folder with
    `mkdirSync`, not a spawned `mkdir`.
  - `restart/helper.test.ts` "fails as health when what it started never answers": `taskkill /T` in the restart
    helper ends the tree as it reads it, so a `node server.cjs` that npm starts meanwhile runs on in the scratch
    checkout. `stopStarted` in "starting the hive" now reads which processes still run with their working folder
    inside the checkout (`makeProcessReader`, `folderInside`), ends them by pid and waits for them. The command lines
    there name no folder, so `windowsStartedInside` can't see them. Not reproduced in 4 suites beside the load; the
    cause is from reading the helper and the 2026-12-03 `EPERM`.
  - `preview/apps.test.ts`: the `killTree` race in `preview/shell.ts`. Main fixed it while this card was in Build
    (`2026-12-17-stop-ends-what-starts-during-the-kill`), and dropped the test's own listener stop, so this card
    leaves the file as main has it.
- **Five more files failed a measured run or the load beside one,** and take their kind's fix:
  - `adb/watcher.test.ts` "connects again after nothing once stopped, also while a server start runs" (3 connections,
    not 2; in a quiet run, a loaded run and the load's own suite): a connect the watcher began before `stop()` reached
    the in-process fake after the test read its count. The test now opens a probe connection of its own after
    `stop()` and reads the count once the fake has it, since the fake takes connections in order.
  - `frontend/src/components/remote.test.tsx` "subscribes to the stream only while paired, and re-reads on open and
    when the page returns" (0 subscriptions, not 1): the text renders before the effect that subscribes. It waits for
    the subscription. Check's reviewer found the same race in "starts the phone app once paired, and never on
    loopback, unpaired or on a remote: false answer" (0 calls of `startPhoneApp`, 3 times in about 53 runs of the
    file, once with no load). It waits for the call.
  - `frontend/src/pages/ProjectChat.test.tsx` "doesn't write the chat back over another tab's pick on later live
    updates and refetches" (`null`, not `{ p1: "c1" }`): the chat is remembered by an effect. It waits for it.
  - `frontend/src/components/PhoneHome.test.tsx` "shows Needs you and Working with their counts, leaving out a card
    that has a Home entry" (no heading "Needs you 1", in the load beside a proof run): the section renders before its
    count. It waits for the heading, as the same test already did for Working's.
  - `frontend/src/pages/ProjectChat.test.tsx` "leaves focus where you put it while the chat updates live" (`toHaveFocus`,
    in the load beside Check round 1's proof run): the box gets the cursor from an effect, after the text shows. It
    waits for the cursor before it moves it elsewhere. "puts the cursor in an open chat's box once it has loaded"
    then failed the same way in the load beside a proof run, so every check of the cursor on arrival in "the reply box
    takes the cursor when you arrive" now waits for it: five tests. Its checks that the box has no cursor stay as
    they were.
  - `backend/src/preview/shell.test.ts` "the scan for marked processes" (its `afterEach` threw in Check round 1's
    proof run, beside the load; the file passed alone): `sh` exited 1 on `: <> "$1"`, the open that gives a reader
    still waiting on a FIFO its end of file. A timeout reads `ETIMEDOUT` instead, so the open itself failed: Git
    Bash hands a FIFO over from its waiting reader, and that can fail under load. The `afterEach` now tries the open
    up to five times. Not reproduced in 8 runs of the file beside the load, so the cause is from the error and
    reading.
- **No assertion was removed or loosened,** and no expected value, count or text changed.
- **The proof,** on 2026-12-18 at `8eaec89`, each run with the load started 20 s before it and no other vitest on the
  machine. Both suites passed every time: the card's root `npm test` and the load's, each with backend 2746 passed
  and 5 skipped, frontend 3428 and shared 212.
  - 13:39, 1228 s, the load overlapping 97% of the run.
  - 14:00, 1242 s, overlapping 98%.
  - 14:22, 1245 s, overlapping 98%.

  Earlier counts broke, each on a race fixed above. At `017598e` three runs passed (06:37, 07:37, 07:59), and Check
  round 1's tester then failed `shell.test.ts` at `b8b9123`, beside a load that failed ProjectChat's focus test. At
  `e43f4a4` the third run failed Tokens' card total. At `68264ec` three runs passed, but the load beside the third
  failed ProjectChat's cursor on arrival. A run at 06:15 passed beside a load that failed `PhoneHome.test.tsx`.
- **Not covered:** a Mac or Linux run, Ship beside hive sessions and setups, other machines, and loads heavier than
  one other suite.
