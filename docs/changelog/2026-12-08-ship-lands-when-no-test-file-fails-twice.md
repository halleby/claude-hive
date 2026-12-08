# Ship lands when no test file fails twice, and the port tests take free ports

When Ship's tests fail on the squash and fail again on the second run, the card now lands if no test file failed in
both runs: every test file then passed in one of two runs on the same squash. A Hive note names each run's failures.
A file that failed in both runs still stops the card, and the error line names it under "Failed in both runs:".
The backend's `apps.test.ts`, `ports.test.ts` and `windowsProcesses.test.ts` now listen on free ports from the system
(`freePorts` in `testing.ts`), so a leftover server or a run in another worktree no longer fails them.

## Detail
- **Why:** from 1 to 6 December, Ship's test run made 22 of 47 error lines, and three trips back to Build changed no
  code. The full second run of `2026-12-03-ship-runs-failing-tests-once-more` added flakes of its own: in 4 of 8
  stops it failed on a file the first run passed.
- **The rule:** a failed second run lands only when it exited by itself (`code !== null`), both runs named at least
  one file (`RunResult.files`), and no file is in both lists, compared as printed (`filesInBoth`, `noFileFailedTwice`
  in `hive.ts`). Otherwise Ship stops as before. A run that named no file, or ran too long, still stops the card.
- **Which file a line names:** `fileInFailure` in `preview/apps.ts`, run on every line `FAILURE` matches, before the
  40-line cap on `failures`. It takes the line's first token that looks like a path with an extension of letters,
  and cuts pytest's `::test id` and a `:line:column`. A URL names no file. A line that starts with `×`, `✕`, `✗` or
  `✖` names none: it holds a test's name, whose words can look like a file ("writes restart.json").
- **Rejected: a narrowed second run of only the failed files,** from a `testFiles` command the setup would report.
  With `--passWithNoTests`, a narrowed run that runs no tests exits 0, and Ship would push a squash whose failed tests
  never ran again. The rejection in `2026-12-03-ship-runs-failing-tests-once-more` still holds as well: Ship runs any
  project's command and can't know how a runner takes a file. The per-file judgment needs only the generic failure
  lines `runToEnd` already reads.
- **Rejected: a port block per worktree** (needs a register of running worktrees, and two runs in one worktree still
  clash), a server on port 0 that reports its port (the app runner polls the port before the start), and reading
  vitest's summary (ties Ship to one runner).
- **`freePorts(n)`** keeps every server it opened listening until it has `n` ports outside `PORT_RANGE`, so the ports
  differ and a port in the cards' range is never handed back, then closes them all. The window between its close and
  the test's own listen is milliseconds. Card-range numbers in other test files stay: nothing listens on them.
- **Free ports unmasked a leak:** a Stop during a server's `sleep 1` start can leave its node running on Windows.
  Old leftover servers on 5980 and 5981 had kept a new node from binding there, so `apps.test.ts`'s "after the
  servers" tests passed. On free ports the node binds, holds the worktree, and the teardown failed with `EPERM` in
  both full runs and in one of three runs of the three port files. Those tests now stop what listens on their ports from inside the worktree before their teardown,
  as the hive's sweep does when a card leaves Try it. The race in `killTree` stays open in `docs/CLAUDE_TODO.md`.
- **Known gap, kept as built:** a run that stops before every test ran, such as a command chain
  (`npm test -w a && npm test -w b`), a bail option (`vitest --bail`, `jest --bail`, `pytest -x`) or a runner that
  crashes partway. Run 1 stops at file A, run 2 passes A and stops at file B, and the card lands, though the tests
  after each stop ran in neither run. No runner-agnostic sign shows that a run stopped early. This repo's root
  `npm test` (`npm run test --workspaces`) goes on to every workspace after a failure, so its own landings aren't
  affected.
- **Known gap:** a failure that no failure line ties to a file, in a run that also names a failing file. A vitest
  "Unhandled Errors" block names its file on a line `FAILURE` doesn't match. Such a run lands only when the other run
  also failed, on other files.
- **Not verified:** two worktrees running the suite at once. The check ran the three port test files twice at the
  same time in one worktree; one pair failed `windowsProcesses.test.ts`'s Constrained Language Mode test, which uses
  no port, and two more pairs passed (`docs/CLAUDE_TODO.md`). With a listener held on 5971, the three port test files
  passed in both full runs after the teardown sweep; each run failed one other file that passed alone
  (`push.attack.test.ts`, then `forYou.test.ts`), both recorded there.
