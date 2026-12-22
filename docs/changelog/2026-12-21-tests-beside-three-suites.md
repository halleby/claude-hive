# The Windows process list is read again after an error, and a failed list test keeps what PowerShell returned

Both PowerShell scripts in `preview/windowsProcesses.ts` read `Get-CimInstance Win32_Process` again, up to 3 times,
while a read reports an error, and keep the last read. When a Constrained Language Mode test in
`preview/windowsProcesses.test.ts` fails, its message names PowerShell's exit code, its first error line and stdout's
length, and a file in `%TEMP%\hive-powershell-failures\` keeps each call's exit code, stderr and stdout. The rulebook
test keeps main's Windows limit. It revisits `2026-12-19-backend-tests-beside-two-suites`.

## Detail
- **How it was measured,** as in `2026-12-19-backend-tests-beside-two-suites` and
  `2026-12-20-backend-tests-beside-three-suites`: three detached worktrees under the temp folder, each running root
  `npm test`, started 20 s before the card's own run. Git for Windows came first on PATH in all four. A fourth temp
  worktree held the measuring runs: every backend test and hook limit lifted to 600 s in an edit that wasn't
  committed, with vitest's JSON report, and `windowsProcesses.ts` and its test as before the retry. A run started only after 20:00 and 10 minutes with no other card's vitest. A
  sampler listed the machine's vitest processes every 30 s; no other card's vitest ran during any run, so no run was
  void. Measured at `4d221af`, the card's merge of main with `c98e347`. Proof at `f16e3db`.
- **The rulebook test,** "refuses a rulebook that changed on main since Edit, then Save over it replaces it", was the
  slowest test of "with an origin" in both measuring runs: 30.4 s (20:55 on 2026-12-21) and 31.2 s (21:47). The next
  were "rebuilds on a main that moved on other files, without asking" (23.7 s, 28.7 s) and "names the changed groups
  in the commit message" (20.5 s, 21.6 s). The 2× rule gives 2 × 31.2 s, rounded up to 70 s.
  `2026-12-20-backend-tests-beside-three-suites` (`c98e347`) had already given "Rulebooks" 70 s on Windows, from
  30.7 s, while this card was in Build. So no limit changed. The spec asked for the limit on "with an origin"; the
  same 70 s there would change nothing, since "Rulebooks" holds it. The 37.0 s that the spec cites came from the void
  run of `2026-12-19-backend-tests-beside-two-suites`, before `c98e347` cut Save's git processes.
- **The Constrained Language Mode test's cause wasn't reproduced.** 28 pairs of
  `npx vitest run src/preview/windowsProcesses.test.ts`, two runs at once, ran beside the three loads in their backend
  part (20:10–20:38). All 56 runs passed, at 16.5–45.7 s a run (median 37.1 s). They ran the code before the retry
  (`6fd758f`). The test passed in both measuring runs too: "keeps a command line's “ ” and ø …" took 13.7 s and
  10.0 s, "still lists the processes …" 7.2 s and 4.5 s. The fix therefore targets the likeliest cause by reading.
- **The likeliest cause by reading:** a list read that reports an error. Only two steps of the test depend on load:
  PowerShell's start and its `Get-CimInstance Win32_Process` read. A read that fails or comes back short writes a
  non-terminating error to stderr. The script's last statement still succeeds, so PowerShell exits 0, and the test
  read only stdout: it found no row for its process, and the error was lost. A failure at 2.1 s also fits a call that
  ended early: beside three suites, "still lists the processes …", one combined call, took 4.5–7.2 s.
- **The read retry.** `READ_LIST` passes `-ErrorVariable listError`. Each script runs
  `foreach ($read in 1..3) { …; if (-not $listError) { break } }` and keeps the last read. A retry starts no new
  PowerShell: it adds one WMI read, only after a read that reported an error. The error still goes to stderr.
  `PLAIN_SCRIPT` stays one `-Command` line with no double quote. Constrained Language Mode allows `foreach`, `break`,
  `-ErrorVariable` and an advanced function, which the new test uses.
- **Rejected:** `-ErrorAction Stop` on the read, since a PC whose read always reports an error would lose its whole
  list and the sweep would stop nothing; and a retry of the PowerShell call in the test, since it would hide a short
  read that the real sweep also meets.
- **The new test,** "reads the list again after a read that reports an error, in Constrained Language Mode, in both
  calls", defines an advanced `Get-CimInstance` function before each script. Its first call writes "The first read of
  the list failed" and lists nothing; later calls go to `CimCmdlets\Get-CimInstance`. Both calls must still list the
  test's own process, and show the error as their first error line. Without the retry it fails: the combined call's
  report has no row for the process.
- **The message.** Test-local helpers run PowerShell (`powershell`), parse stdout as JSON (`parsed`) and make one line
  of at most 600 characters (`message`): the exit code, stdout's length and `firstError(stderr)`, or "none". A call
  that exits other than 0 throws with that line, never the command line, which holds the whole script in base64.
  `firstError` is exported from `windowsProcesses.ts` for them. Every `expect` in the Constrained Language Mode tests
  takes the line as its message. In "keeps a command line's …" both calls now run before the first `expect`, so a
  failure's file holds both.
- **The failure files.** When a landing's second run passes, Ship's note keeps only the first run's lines that name a
  failure (`passedOnSecondRun` in `hive.ts`, `FAILURE` in `preview/apps.ts`: `FAIL`, `×` and "1 failed"). Vitest
  prints the message on the `AssertionError:` line, which isn't one. So each of the three tests registers
  `onTestFailed`, which writes one file to `%TEMP%\hive-powershell-failures\`, named by the time and the test: the
  test's name, its failure message, and each call's exit code, whole stderr and whole stdout. Look there for the next
  failure's cause. Nothing removes these files.
- **Proof** at `f16e3db`, each run with the three loads started 20 s before it and no other card's vitest on the
  machine. Both tests passed in all four suites in each run.
  - 23:11 on 2026-12-21, 3049 s (backend 2500 s). Every suite failed 4–7 process-ending tests on time (below). After
    it, a loop that a failed "five starts out of five" had left running held 908 processes, and was ended by hand.
  - 00:13 on 2026-12-22, 2577 s (backend 2137 s). Every suite failed 1–3 app runner tests on time.
  - 01:07, 2564 s (backend 2170 s). The card's suite and two loads passed in full: backend 2898 passed and 5 skipped,
    frontend 3497 and shared 236. The third load failed only "five starts out of five" (163 s).
  - During the third run a watcher ended any restart loop over 5 minutes old; it found none. A first try at 22:40 was
    stopped and doesn't count: the rig's path to the card's worktree was wrong.
  - No run wrote a file to `%TEMP%\hive-powershell-failures\`, apart from the three that the card's own checks wrote on
    purpose.
- **Other failures beside three suites,** none in the two tests, each now in `docs/CLAUDE_TODO.md`:
  - `restart/helper.test.ts` "ends what npm and the server start while it ends the tree, five starts out of five" in
    two loads at 20:09, one at 00:13 and one at 01:07 (131–180 s). After the first two proof runs its `while :` loop,
    marked `hive-restart-loop-4`, ran on after the suite ended. "fails as health when what it started never answers"
    failed once (23:11).
  - `preview/apps.test.ts`, in the first two proof runs: "runs a command to its end, and kills one past its time
    limit" (32.7–34.1 s of 30 s, 6 suites), "keeps the first 40 failure lines, …" (31.7–32.8 s of 30 s, 7), "names the
    files of every failure line, …" (32.6–34.0 s of 30 s, 6), "starts each process in its folder, …" (40.1–70.3 s of
    40 s, 4), "is dropped by the servers' Stop, …" (111–112 s of 80 s, 2) and "is stopped by Stop within the grace, …"
    (31–36 s against the 18 s its `expect` allows, 4; and 19.5 s once at 21:47). Alone, the file passed 35 of 35 in
    38 s at 00:58.
  - `preview/shell.test.ts` "killTree on Windows" › "ends what a command starts while the tree ends, five Stops out
    of five": 246–254 s of 240 s, in all four suites at 23:11.
  - `killTree` and the restart helper itself don't use `windowsProcesses.ts`. The helper's test lists what is left in
    its checkout through `makeProcessReader`, so through the read retry. Beside a fork loop like the test's, 44 list
    reads in 45 s wrote nothing to stderr (00:58 on 2026-12-22), so the retry never ran there. In the measuring runs
    the loads ran the read retry and passed every one of these tests but "five starts out of five" and one Stop.
- **No assertion changed,** and no expected value or count: each changed `expect` line in
  `git diff main...HEAD -- packages/backend/src` differs only by its message. No limit changed, and no test is skipped
  that wasn't before.
- **Not covered:** a Mac or Linux run, a failed list read on a real machine, loads heavier than three other suites,
  Ship beside hive sessions and setups, and other machines.
