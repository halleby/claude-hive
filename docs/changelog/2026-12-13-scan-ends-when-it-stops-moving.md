# The scan for an app's processes runs until it stops finding them

On Windows, Stop's scan for a command's marked processes no longer ends at a fixed 5 s. It ends once every reader
has ended, or once 5 s pass with no reader ending, which leaves only the readers a leftover program hangs. Under
heavy load the scan ran 7.5–8.6 s, was cut off, and missed processes, which then ran on in the worktree. The hive's
exit now ends every app with one scan and one taskkill, so it stays inside the restart helper's 30 s.

## Detail
- How it knows: each job writes `+` as it starts and `=` as it ends into one pipe, beside the ids it finds. The
  reading end's `read -t` ends the scan when the pipe closes or when no line has come for `SCAN_IDLE_S` (5 s).
  `SCAN_MS` is now 30 s, a last limit that shouldn't come into it.
- Measured on this PC at 100% CPU: the old scan took 1.3–6.8 s, and starting a do-nothing job for each process took
  1.4–14.8 s. In five rounds over 5 marked processes, the old and new scans both found all 5, in 2.0–5.0 s. That run
  didn't reproduce a cut-off, so the gain under the worst load rests on `shell.test.ts` and on the 6.8 s measured
  once.
- The cost: while a leftover hangs a reader, a Stop waits for the scan's progress plus 5 s before its grace. It used
  to wait 5 s at most. In `apps.test.ts`, "is stopped by Stop within the grace" allows 12 s on Windows. Under load,
  with a hung reader on the machine, that test can now fail. A Stop with no hung reader takes no longer than before.
- The exit: the restart helper ends the old hive by force once it has run 30 s past the hand-over (`pidWaitMs` in
  `scripts/restart-hive.mjs`). `apps.killAll` used to scan once per app, up to 5 s each, so seven Try it apps could
  already pass that. `killTreesSync` (it replaces `killTreeSync`) scans once for all the marks it is given and runs
  one taskkill, both inside `EXIT_MS` (25 s): the scan has 15 s at most (`EXIT_SCAN_MS`), and taskkill whatever the
  scan left, 10 s or more. Taskkill had no limit before, but it ran once per app. One taskkill cut off part way would
  leave the trees it hadn't reached, so it gets all the time that is left. `killRunsToEnd` does a scan of its own.
  A restart waits for Land on main's checks (`restart/gate.ts`), so that list is normally empty then. `hive -Stop`
  ends the hive with `Stop-Process -Force`, which runs no exit handler at all.
- A timed-out `runToEnd` waits `LINGER_MS` (10 s) for its output pipes, then gives its answer. That wait now starts
  once `killTree` has run, and not at all once the run has closed. It used to start with the kill: with the scan's
  new length, a run that passed its limit could answer while its tree still ran, and Ship's second run would start
  beside it in the same worktree.
- Rejected: a faster reader for each environment (`grep -z`, or `$(< environ)` with `case`). They took 1.9–4.7 s
  against the old scan's 1.3–6.8 s, with no steady gain: most of the time goes into starting one job per process.
  `grep` also needs PATH.
- Rejected: a longer fixed limit (`2026-12-13-stop-waits-for-taskkill`): every Stop would wait the whole limit while a
  leftover hangs a reader.
- `shell.test.ts` runs the scan in the real shell, against a folder laid out like Git Bash's `/proc`. A FIFO stands in
  for a hung reader's environment. On macOS and Linux the tests run under `bash`. They ran only on Windows.
- Not checked: a Stop of a real app in Try it, or a restart with apps running. Checked by hand on real processes:
  three shell trees, each with an orphaned `sleep` whose parent had ended, were ended by one `killTreesSync`, and
  `killTree` ended a fourth. No `sleep` was left.
