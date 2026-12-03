# Ship runs failing tests once more, and its error line names the failing tests

When the tests exit failing on the squash, Ship now runs them once more on the same squash, and lands if that run
passes. A note then names the first run's failures, so the card's history shows the flaky test. When Ship stops on
the tests, its error line names the failing tests from the whole output, not only from its last 30 lines. Cards no
longer stall at Ship on a test that fails only under load.

## Detail
- **The measured cause:** on this Windows machine, some backend tests fail about one full run in two under load and
  pass when run alone: `src/preview/apps.test.ts`, `src/preview/windowsProcesses.test.ts`, and at times
  `src/restart/helper.test.ts`, `src/rulebook/index.test.ts` and `src/remote.attack.test.ts`. The card "Install the
  phone app as a real Android app" failed Ship twice this way. `runToEnd` kept only the last 200 lines, and the error
  line showed the last 30: the frontend's and shared's passing summaries. The failing backend test was cut off, so
  nobody could name it.
- **How a failure is named:** `runToEnd` keeps, from the whole run, each line in a generic test-runner shape: one
  that starts with `FAIL`, `FAILED` or go's `--- FAIL:`, one that ends with `FAILED` (cargo, gradle), one that starts
  with `×`, `✕`, `✗` or `✖`, and `n failed` or `n failing` with n above 0. FAIL counts only where runners put it, so a
  passing test named "shows the FAIL badge" isn't listed (found by the commit-time review). It keeps the first 40,
  trimmed, each once, in `RunResult.failures`. A runner that prints none of these gets the error line as before.
- **Which runs go again:** only a run that exited with a non-zero code (`RunResult.code`). A run past
  `LANDING_TEST_LIMIT_MS` (20 minutes), a run that couldn't start, and a run a signal stopped don't. Each run has the
  whole limit, so a real failure now costs two runs, and a landing's tests can take up to 40 minutes.
- **The first run's failures in the error line:** only when they differ from the second run's. The compare ignores
  order and times such as `1234ms` or `0.50s`, which change every run.
- **Rejected: run only the failed test files again.** That needs to know the runner and how it takes a file, and
  Ship runs any project's test command.
- **Rejected for now: fix every flaky test first.** That is still owed, with the files above in
  `docs/CLAUDE_TODO.md`. The second run hides a flake from the landing, not from the card's history.
- **Not covered by a test:** Ship's no-second-run path for a run past the time limit. The limit is 20 minutes and
  can't be set from a test; `runToEnd`'s own test checks that such a run has no exit code.
- **Known gaps, as before this change:** stdout and stderr share one partial-line buffer, and each chunk is decoded
  alone, so a line split across chunks can lose a `×` or mix with a line of the other stream.
