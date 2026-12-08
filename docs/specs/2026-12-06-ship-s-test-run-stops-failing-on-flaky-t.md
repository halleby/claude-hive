# Ship's test run stops failing on flaky tests

From 1 to 6 December, Ship's test run on the squash made 22 of the 47 error lines, and three trips back to Build
changed no code. Two causes are fixed here. First, three backend test files listen on fixed ports inside the cards'
range 5200–5999, so a second worktree or a server a test left running fails them; they now take free ports from the
system on each run. Second, Ship's full second run adds flakes of its own (in 4 of 8 stops it failed on a file the
first run passed). Ship keeps the full second run, and now judges the two runs per test file: the card lands when no
test file failed in both runs.

## Outcome

**What you get:**

- No backend test listens on a fixed port. A server a test left running, or the suite running in another worktree at
  the same time, no longer fails `apps.test.ts`, `ports.test.ts` or `windowsProcesses.test.ts`.
- When Ship's tests fail in both runs on the squash, the card still lands if no test file failed in both runs. Ship's
  note names what failed in each run.
- It works for every card, also the ones already set up: setup doesn't change.

**How to verify:**

- Start a node server on `127.0.0.1:5971` and leave it running. Run `npm test` in `packages/backend`:
  `src/preview/apps.test.ts` passes. Stop the server.
- Run the backend suite in two worktrees at the same time: neither run fails one of the three files on a port.
- Land a card whose tests fail in file A in the first run and in file B in the second (for example, two tests that
  each fail once, by a marker file). The card lands, and Ship's note names A for the first run and B for the second.
- Land a card with a test that always fails. Ship stops after the second run, and its error line names that test's
  file as failed in both runs.

## Key decisions

- **Free ports from the system** (new). A test helper `freePorts(n)` in `packages/backend/src/testing.ts` opens `n`
  listeners on port 0 at once, reads their ports and closes them. It never hands out a port in `PORT_RANGE`
  (5200–5999). Every port in the three files comes from it.
- **Failing files are read from the whole run** (extends). `runToEnd` collects `files` from every failure line, not
  from the 40 lines it keeps in `failures`, so the judgment sees every file a run named.
- **A failed second run lands when no file failed in both runs** (diverges). Today the second run must pass. Now
  both runs must exit by themselves and name files, and no file may be in both lists. Every test file that failed
  then passed in the other run on the same squash. A run that stops early can leave tests that ran in neither run
  (see Design, What it can't catch).
- **The second run stays the full command** (reuses). No setup field, no role change, and cards already set up get
  the rule too. This replaces the brief's narrowed second run, decided in the spec's review (see Alternatives
  considered).
- **No change on the page** (reuses). Only Ship's notes and its error line change.

## Goals

- Stop flaky tests from stopping landings that have nothing wrong with them.
- Keep Ship project-agnostic: it reads only the generic failure lines `runToEnd` already matches.

## Non-goals

- The git-heavy timeouts in `ship.test.ts` and `queue.test.ts`. They stay in `docs/CLAUDE_TODO.md`.
- The race in `killTree` (`preview/shell.ts`) that lets a Stop during a server's start leave its node running on
  Windows. It goes to `docs/CLAUDE_TODO.md`. Only `apps.test.ts`'s own teardown changes (see Design).
- The frontend flakes (`ForYouEntry.test.tsx`, `ProjectChat.test.tsx`, `Tokens.test.tsx`).
- What Back to Build does after a test failure, Ship's 20-minute time limit, and pacing test runs across worktrees.
- A second run that runs only the failed files.

## Design

### Free ports for the tests

- **`freePorts(n)`** opens `n` `net` servers on `127.0.0.1`, port 0, at the same time, so the ports differ. It reads
  each port, closes every server and returns the ports. A port inside `PORT_RANGE` is dropped and another taken. The
  systems hand out port 0 from their dynamic range (49152–65535 on Windows and macOS, 32768–60999 on Linux), so this
  is rare.
- **A port the system handed out is never one a live listener holds.** So a leftover server keeps its old port, and
  a run in another worktree gets other ports. The window between the close and the test's own listen is milliseconds.
- **`apps.test.ts`:** each test takes its ports with `await freePorts(n)`, for `server(port)`, `slowServer(port)` and
  the entries that never listen (the "silent", "broken" and run-once entries on 5972, 5973, 5976, 5978 and 5979). The
  runner polls an entry's port to mark it running, so a stranger's listener on a fixed port would count as the
  entry's. The comment "A port of its own each time" still holds.
- **`ports.test.ts`:** `[inside, outside]` comes from `freePorts(2)`.
- **`windowsProcesses.test.ts`:** the `PORT` constant (5993) and its comment go; each test takes `freePorts(1)`.
- **The "after the servers" tests in `apps.test.ts` sweep their ports.** Free ports unmask a leak: a Stop during a
  server's `sleep 1` can leave its node running on Windows, holding the worktree, so the teardown fails with `EPERM`.
  Old leftovers on 5980 and 5981 had kept that node from binding. An `afterEach` now calls
  `lsofPorts.stopListeners` on the test's ports and worktree, before the run-once's own teardown, as the hive's sweep
  does when a card leaves Try it. No assertion changes. The person approved this during Build.
- **Other card-range numbers stay.** In `tryit.test.ts`, `tester.test.ts` (5900), `forYou.test.ts` and the rest, the
  numbers are card settings that nothing listens on.

### Which files failed

`FailedRun` in `preview/apps.ts` gets `files: string[]`: the test files the run's failure lines name, each once, in
the order seen. `runToEnd` fills it in `keep`, from every line `FAILURE` matches, before the 40-line cap.

- **The file a failure line names** is its first token that looks like a file path: a name with an extension of
  letters, with or without folders before it (`src/preview/apps.test.ts`, `tests/test_x.py`). A `::…` after it
  (pytest's test id) and a `:12` or `:12:5` (line and column) are cut. A URL names no file.
- **A line for one test names no file.** A line that starts with `×`, `✕`, `✗` or `✖` holds the test's name, whose
  words can look like a file (`… writes restart.json`).
- **Examples from this hive's Ship stops:** `❯ src/seeder.test.ts (42 tests | 2 failed) 200086ms` and
  `FAIL  src/remote.test.ts > remote access over Meshnet > …` both name their file. `× on the plan's limit: …` and
  `Test Files  1 failed | 100 passed (101)` name none.
- **The rule is one pure exported function,** `fileInFailure(line): string | null`, tested on its own.

### Ship's second run

The first run and the second run are as today: the full command, and a second run only after a first run that exited
failing (`code !== null`). After a second run that fails, Ship lands when all of these hold:

- the second run exited by itself (`code !== null`), so it ran to its end;
- both runs named at least one file (`files` not empty);
- no file is in both runs' `files`, compared as printed.

Otherwise it stops as today. The landing then goes on to the push as after a passing run.

| Case | What Ship writes |
| --- | --- |
| Second run passes | As today: "The tests passed on the second run, so a test may be flaky.", then the first run's failures. |
| Second run fails, no file in both | A note: "The tests failed in both runs, but every test file that failed passed in the other run, so a test may be flaky.", then "Failed in the first run:" and "Failed in the second run:" with each run's failure lines. |
| Second run fails, a file in both | The error line as today, with one more line after the failures: "Failed in both runs: src/ship.test.ts". |
| Second run fails, a run named no file, or ran too long | The error line as today. |

- **The trust:** every test file that failed passed in the other run, on the same squash, and Ship lands only this
  squash. A test that fails in both runs, or a failure that names no file in either run, still stops the card. Ship
  can't tell whether a run reached its end, so this holds only for the tests a run reached.
- **What it can't catch:** the changelog records both gaps.
  - A failure that no failure line ties to a file, in a run that also names a failing file. An example is a vitest
    "Unhandled Errors" block, which names its file in a line `FAILURE` doesn't match. It lands only when the other
    run also fails, on other files.
  - A run that stops before every test ran: a command chain such as `npm test -w a && npm test -w b`, a bail option
    (`vitest --bail`, `jest --bail`, `pytest -x`), or a runner that crashes partway. Run 1 stops at file A, run 2
    passes A and stops at file B, and the card lands, though the tests after each stop ran in neither run. No
    runner-agnostic sign shows that a run stopped early, and reading one runner's summary was rejected. This repo's
    root `npm test` runs every workspace after a failure, so its own landings aren't affected.
- **The cost:** a real failure costs two full runs, as since `2026-12-03-ship-runs-failing-tests-once-more`.

### Docs

- **`docs/CONCEPT.md`,** Ship step 3: "A run that fails runs once more on the same squash. The card lands if that run
  passes, or if every test file that failed passed in the other run."
- **`docs/ARCHITECTURE.md`:** the Ship rows of Card Moves (the second run passes, the second run fails too) and the
  Git table's Ship cell.
- **`docs/CLAUDE_TODO.md`:** the flaky-tests entry says this card moved the three files to free ports and judges the
  two runs per file. It keeps the timeouts in `ship.test.ts` and `queue.test.ts` and the other listed files open, and
  adds the teardown that left servers running.
- **Changelog:** one entry, such as `2026-12-06-ship-lands-when-no-test-file-fails-twice.md`. It cites
  `2026-12-03-ship-runs-failing-tests-once-more`, whose rejection of "run only the failed test files" still holds, and
  says why.

## Open questions

- **Q:** Should a landing stop when many files failed in each run (more than 20), even with no file in both?
  **Default:** no. Each of them passed in the other run on the same squash.

## Alternatives considered

- **A narrowed second run of only the failed files,** from a `testFiles` command setup reports (the brief's plan).
  Rejected in the spec's review: with `--passWithNoTests` a narrowed run that runs no tests exits 0, and Ship would
  push a squash whose failed tests never ran again.
- **A port block per worktree.** Needs a register of which worktree runs, and two runs in one worktree still clash.
  The system's free ports need neither.
- **The server listens on port 0 and reports its port.** The app runner needs the port before the start, to poll it.
- **Read vitest's summary to count the failed files.** Ties Ship to one runner; `runToEnd`'s failure lines are
  generic.
- **Fix every flaky test and drop the second run.** Still owed, in `docs/CLAUDE_TODO.md`, but it doesn't stop
  today's stops.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk, in parallel.** A Sonnet 5.5 subagent adds `freePorts` to
  `packages/backend/src/testing.ts` and moves `apps.test.ts`, `ports.test.ts` and `windowsProcesses.test.ts` to it.
  It is done when the backend suite passes with a server left on 5971.
- **The Opus 5.5 lead** builds the rest: `fileInFailure` and `files` in `runToEnd`; Ship's per-file rule, its note
  and its error line in `hive.ts`; the docs and the changelog. It adds its `runToEnd` tests to `apps.test.ts` only
  after the chunk is in, since the chunk owns that file.

## Amendments

- 2026-12-08: `apps.test.ts`'s "after the servers" tests stop what listens on their ports before their teardown, and Non-goals names the `killTree` race instead of the teardown. Free ports unmasked a node a Stop leaves running, and the person approved the sweep in Build.
- 2026-12-08: The Key decision on a failed second run, "The trust" and "What it can't catch" now say a run that stops early can land a card with tests that ran in neither run. The person chose to keep the rule as built, since no runner-agnostic sign shows a run stopped early.
