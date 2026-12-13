# Stop waits for taskkill on Windows

The app runner's Stop and clear now count their waits from when the kill has run, not from the press. On Windows
`killTree` scans for the marked processes before taskkill, and under load the scan alone outlasted the wait. Stop
then returned while the app still ran: it showed as running, it held its folder, and a second scan started for
SIGKILL. `killTree` now returns a promise that settles once taskkill has run, and settles at once elsewhere.

## Detail
- **Measured on the owner's PC under load:** the scan took 2.0–8.6 s and taskkill about 0.5 s. The runner waited the
  grace (1 s in the tests, 5 s in the hive), then 2 s more, both from the press (`endChild`, `stopProcs`, now
  `endChildren` in `preview/apps.ts`).
- **Revisits `2026-12-13-longer-test-waits-on-windows`,** which left `apps.test.ts` failing under load.
- **`apps.test.ts` before:** alone, it failed 5 of 34 tests while another worktree ran its full suite, on `main` too,
  and 10 in a batch of 17 files. **After:** 34 of 34 at 99% CPU, and the batch passed 570 of 570.
- **The test's own changes:** `limit()` doubles every explicit limit of the file's tests, hooks and waits on Windows.
  That includes Stop's bound in "is stopped by Stop within the grace…", 6 s elsewhere and 12 s on Windows,
  since Stop now includes the scan of up to 5 s. "The app runner"'s `afterEach` retries the folder's removal, as "the
  run-once"'s did already.
- **Stop can take longer on Windows:** up to the scan plus taskkill, about 5.5 s as measured, before the grace starts.
  taskkill has a time limit of `SCAN_MS` too, so a taskkill that hangs can't hang Stop: 10 s at most. A
  server that never comes up gets SIGKILL a grace after its SIGTERM's taskkill has run.
- **Rejected: a 15 s `SCAN_MS`.** A leftover program whose Git Bash parent has ended hangs its reader
  (`2026-11-30-runs-on-windows`), `wait` then runs to the limit, and every Stop would take 15 s.
- **Rejected: ending the shell's own tree before the scan.** Its ended children would then be such leftovers, and the
  scan would miss them.
- **Known gap:** under heavy load the scan ran 7.5–8.6 s, past `SCAN_MS` (5 s). A scan cut short misses the marked
  processes it hasn't read yet, and they run on in the worktree. See `docs/CLAUDE_TODO.md`.
- **Not checked by hand:** a Stop of a real app in Try it. Only the tests ran.
