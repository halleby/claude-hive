# Two load-sensitive backend tests

On the owner's Windows PC, two backend tests still fail while other full suites run. The rulebook test runs past its
30 s limit beside three suites. Main already gives its group a Windows-only 70 s from the 2× rule, and this card
measures that 70 s still fits. The Constrained Language Mode test
failed once at 2.1 s, and nobody saw why. Its failure message now shows what PowerShell returned, and a failure also
writes it to a file in the temp folder, since Ship can drop the message. The developer
tries to reproduce it, and fixes the cause found. If it doesn't fail again, the fix targets the likeliest cause by
reading: a process-list read that reports an error but still exits 0.

## Outcome

**What you get:**

- `rulebook/index.test.ts` "refuses a rulebook that changed on main since Edit, then Save over it replaces it" passes
  beside three other full suites. Its Windows limit comes from the 2× rule; Mac and Linux keep 30 s.
- When either Constrained Language Mode test in `preview/windowsProcesses.test.ts` fails, its message names
  PowerShell's exit code, the first error line it wrote and the length of its output.
- Such a failure also writes the exit code, the whole stderr and the whole stdout of each PowerShell call to a file in
  `%TEMP%\hive-powershell-failures\`. The file stays when Ship drops the test's message.
- That test's cause is fixed: the one the developer reproduced, or else the likeliest one by reading.
- A changelog entry with the measured times and the cause, and `docs/CLAUDE_TODO.md` brought up to date.

**How to verify:**

- Start root `npm test` in three detached worktrees at the card's commit. Then run root `npm test` in the card's
  worktree. Both tests pass in all four suites, 3 runs in a row.
- In an edit that isn't committed, change only the expected value in the "keeps a command line's “ ” and ø" test, such
  as `expect(line).toContain(said + "x")`. Run the file. The failure line names the exit code, PowerShell's first
  error line (or "none") and stdout's length. A new file in `%TEMP%\hive-powershell-failures\` holds both calls' exit
  codes, stderr and stdout.
- `git diff main...HEAD -- packages/backend/src` changes no matcher and no expected value: a changed `expect` line
  differs only by its message. No limit changes outside `win32`, and no test is skipped.

## The result

- **What:** Fixes to two backend tests that fail under load on Windows, with a changelog entry.
- **Goes to:** `packages/backend/src/preview/windowsProcesses.test.ts`, `packages/backend/src/preview/windowsProcesses.ts`
  (if the fix is there), `docs/changelog/` and `docs/CLAUDE_TODO.md`.
- **Steps outside the repo:** none.

## Key decisions

- **Measure beside three loads** (extends). The method of `2026-12-19-backend-tests-beside-two-suites`, with three
  detached worktrees as the load instead of two. The measuring runs lift every backend limit to 600 s in an edit that
  isn't committed. A run is void when another card's vitest ran during it.
- **The rulebook test keeps main's limit** (reuses). The 2× rule of `2026-12-16-tests-pass-under-load-on-windows`: the
  worst full time of the group's slowest test, doubled and rounded up to the next 10 s, only if it is over 30 s.
  `c98e347` (`2026-12-20-backend-tests-beside-three-suites`) landed during Build. It gives "Rulebooks" 70 s on
  `win32` by that rule, and cuts Save's git processes. The 2× rule on this card's measuring runs also gives 70 s, so
  no limit changes.
- **The Constrained Language Mode tests show what PowerShell returned** (extends). Each `expect` in the two tests takes
  a message, as `errorActions.test.ts` does. A call that exits other than 0 throws an error with the exit code and the
  first error line, never the command line. `firstError` is exported from `windowsProcesses.ts` for this test.
- **A failure also goes to a file** (new). Ship keeps no `expect` message when a landing's second run passes. So a
  failed Constrained Language Mode test also writes what PowerShell returned to a file in the temp folder. Ship's own
  output stays as it is.
- **Reproduce first** (reuses). The developer runs two copies of the file at once beside the three loads. A failure
  then names its cause, and the fix goes where that cause is.
- **The likeliest cause by reading: a list read that reports an error** (new). If no failure comes, the fix targets
  this cause. Both scripts in `windowsProcesses.ts` read the list again, up to 3 times in the same PowerShell, while
  `Get-CimInstance` reports an error. The last read stands, as today, so a PC whose read always reports an error loses
  nothing.
- **No worker cap, no vitest `retry`, no skip** (reuses). `2026-12-16-tests-pass-under-load-on-windows` rejected the
  first two. No assertion, expected value or count changes, and Mac and Linux limits stay as they are.

## Non-goals

- Fewer git processes in the rulebook test, or a split of it: the 2× rule covers it.
- A fix for other tests that fail beside three suites. Each one goes into `docs/CLAUDE_TODO.md` with its time and limit.
- Ship's 60-minute landing limit, Ship's cut of a failed run's output, and the missing Stop while a landing's tests run.
- Mac and Linux runs.

## Design

### Measuring

Each run, measuring or proof, has three loads. Each load is a detached worktree under the temp folder at the card's
commit, which runs root `npm test`. The loads start 20 s before the card's own root `npm test`. Git for Windows
comes first on PATH in all four. Each run takes about 30–40 min, so the runs go at night.

- **Two measuring runs.** The card's run lifts every backend limit to 600 s in an edit that isn't committed, and
  writes vitest's JSON report. The loads run without the lift. The report gives each test's full time.
- **Three proof runs,** at the card's last commit, with the limits as committed. Both tests pass in the card's suite
  and in all three loads. A proof run that fails the rulebook test on time gives no full time. The developer then
  makes one more measuring run with lifted limits, and takes N from the worst full time of all measuring runs. The
  count starts again with the new limit.
- **Other failures** in a proof run don't break the count. Each one goes into `docs/CLAUDE_TODO.md`: the file, the test,
  its time and its limit.

### The rulebook test

"refuses a rulebook that changed on main since Edit, then Save over it replaces it" took 37.0 s against its 30 s
beside a third suite, in the void run of 2026-12-19. The test saves three times, reads once and pushes from a second
clone, each with real git.

`c98e347` landed on main during Build. It cuts Save's git processes, and gives
`describe("Rulebooks", { timeout: process.platform === "win32" ? 70_000 : 30_000 })` by the 2× rule. After those
cuts, the test took 30.4 s and 31.2 s in the two measuring runs beside three suites. The 2× rule gives 70 s, which
"Rulebooks" already holds, so no limit changes. A 70 s on "with an origin" would only repeat it. The changelog
records the times. "rebuilds on a main that moved on other files" (23.7 s and 28.7 s) is in the same group, so the
same limit covers it.

### The Constrained Language Mode test

**What is known.** The test failed at 2.1 s in the first test run of the landing of
`2026-12-16-build-refuses-a-card-without-a-worktree` (`a21fe6d`, 2026-12-18). That landing came after the code-page fix
(`d3d9314`, 2026-12-16), so the code page isn't the cause this time. The test passed 10 runs of 10 beside two loads on
2026-12-20, at 34–47 s a run of the file. Ship's output cut the error.

**The message.** A test-local helper runs PowerShell and gives `{ stdout, stderr }`. On an exit other than 0, it
throws an `Error` with the exit code and `firstError(stderr)`, without the command line, which holds the whole script
in base64. A second helper makes one line of at most 600 characters: the exit code, the first error
line of stderr (or "none"), and stdout's length. Every `expect` in the two Constrained Language Mode tests takes that
line as its message. The helper also parses the plain fallback call's output, in place of the bare `JSON.parse` on
line 121. When that parse fails, it throws an `Error` with the same line. So both calls, the combined one and the plain
fallback, carry the message.

**The file.** Ship can still drop the message. When a landing's first run fails and its second passes,
`passedOnSecondRun` in `hive.ts` keeps only the first run's `×` and `FAIL` lines. Vitest prints the message on the
`AssertionError:` and `→` lines, which don't match. So each of the two tests registers vitest's `onTestFailed`. On a
failure it writes one file to `join(tmpdir(), "hive-powershell-failures")`, named by the time and the test. The file
holds each call's exit code, its whole stderr and its whole stdout. Nothing removes these files.

**Reproducing.** With the message in, the developer runs two copies of
`npx vitest run src/preview/windowsProcesses.test.ts` at once in `packages/backend`. At least 20 pairs run beside the
three loads, while they run their backend part. Each measuring and proof run counts as one more try.

**The fix.**

- **A failure shows a `Get-CimInstance` error on stderr, and the list lacks the process:** the read retry below.
- **A failure shows another cause:** the developer fixes it where it is, in the test or in `windowsProcesses.ts`. A
  fix that changes what the sweep does, beyond the read retry, is a spec issue.
- **No failure in the tries:** the read retry below, as the likeliest cause by reading. The changelog says so.

**Why the list read is the likeliest cause.** Only two things in the test depend on load: the start of PowerShell and
its `Get-CimInstance Win32_Process` read. The suites start and end hundreds of processes. In each suite, the tests of
`preview/shell.ts`, `preview/ports.ts` and `restart/helper.ts` read the same list through WMI. A read that fails or comes back short writes a non-terminating error to stderr. The
script's last statement, `$json`, still succeeds, so PowerShell exits 0. The test reads only stdout. It then finds no
row for its process, and the error is lost. A failure at 2.1 s also fits a call that ended early: under load, one
full call takes about 3 s.

**The read retry.** In `PROCESS_SCRIPT` and `PLAIN_SCRIPT`, `Get-CimInstance Win32_Process` takes `-ErrorVariable`.
The script reads the list up to 3 times while a read reports an error, and keeps the last read. The error still goes
to stderr. A retry starts no new PowerShell: it adds one WMI read, only after a read that reported an error.
`PLAIN_SCRIPT` stays one `-Command` line with no double quote. Constrained Language Mode allows `foreach`, `break` and
`-ErrorVariable`, and the two existing tests run both scripts in that mode.

A new Windows-only test in `windowsProcesses.test.ts` checks the retry, in Constrained Language Mode. A
`Get-CimInstance` function, defined before the script, writes an error on its first call. Later calls go to
`CimCmdlets\Get-CimInstance`. The report still lists the test's own process.

### Records

The changelog entry is `docs/changelog/<build date>-tests-beside-three-suites.md`. It gives the method and the run
times, the rulebook group's full times and why its limit stays, and the reproducing tries with their results. It says
whether the cause was reproduced or is the likeliest one by reading. It names the failure files' folder,
`%TEMP%\hive-powershell-failures\`, so the next failure's cause can be found there. It cites `2026-12-19-backend-tests-beside-two-suites`.

The item "Two backend tests can still fail under load on Windows" leaves `docs/CLAUDE_TODO.md`. Each other test that
failed beside three suites gets an item of its own.

## Open questions

- **Q:** Does the new limit go on "with an origin" or on "Rulebooks", as the brief says? **Settled by main:**
  `c98e347` put 70 s on "Rulebooks", and the 2× rule gives no higher limit, so no limit changes.
- **Q:** If the failure doesn't come back, does the item stay in `docs/CLAUDE_TODO.md`? **Default:** no. The fix by
  reading is in, and the next failure writes its cause to a file that the changelog names. The changelog's Detail says the cause wasn't
  reproduced.
- **Q:** Does the read retry get a test of its own? **Default:** yes, the one above. Without it, nothing checks the
  retry, since the proof runs may never meet a failed read.

## Alternatives considered

- **A retry of the PowerShell call in the test.** Rejected: it hides a short read that the real sweep also meets. A
  short read there leaves a listener on a card's port.
- **`-ErrorAction Stop` on the read.** Rejected: a PC whose read always reports an error would lose its whole list. The
  sweep would then stop nothing. Keeping the last read keeps today's behaviour there.
- **Fewer git processes in the rulebook test.** Out of scope by the brief. The 2× rule covers it.
- **The message only, with the item kept in `docs/CLAUDE_TODO.md`.** Rejected by the person: Ship drops the message
  when the second run passes, so no cause would be on record.
- **Ship shows `failureExcerpt` of each failed run.** Rejected by the person: it changes `hive.ts`, its tests and docs,
  past a small card.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** Three files on one path, and most of the time goes to measuring runs at night. The one
  judgment is to read a failure's cause and fix it in PowerShell that Constrained Language Mode allows. Plan and
  Try it are out, so the measuring steps above are the plan.

## Amendments

- 2026-12-22: The rulebook test keeps main's 70 s on "Rulebooks", and no limit goes on "with an origin". `c98e347`
  landed during Build with that limit and Save's git cuts, and the 2× rule on 31.2 s gives the same 70 s.
