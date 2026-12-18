# Tests pass under load on Windows

On the owner's Windows PC, a full `npm test` fails about one run in two while another worktree runs its tests. Each
failing file passes alone. This card finds the cause of each failure in 15 test files and fixes it in the tests, in
`testing.ts` and in the vitest configs. The hive's own code doesn't change. The approach: measure each file under one
fixed reference load, then fix by the kind of cause. A race waits for the event it meant. A held folder is deleted with
retries and never fails an import. Git-heavy work runs fewer git processes, at lower concurrency, against limits sized
from measured times.

## Outcome

**What you get:**

- Root `npm test` passes on the owner's PC while a second worktree on this card's branch runs its own full suite.
- Each of the 15 files has its cause written down in one changelog entry, with the numbers that show it.
- `docs/CLAUDE_TODO.md` keeps only the causes that sit in the hive's own code, such as the restart helper's
  `taskkill /T` race in `scripts/restart-hive.mjs`.

**How to verify:**

- Make a second worktree on this card's branch with the commands in Design, "The proof". Start a full `npm test` in
  it. Then run root `npm test` in the card's worktree. It passes. Do this 3 times in a row.
- Run each of the 15 files alone on a quiet machine: each passes.
- Open `docs/changelog/2026-12-16-tests-pass-under-load-on-windows.md`: each of the 15 files has a cause and a fix, and
  every test edit is listed by file and test name.
- Run `git diff main...HEAD --stat`, which compares with the merge base, so main's later work stays out: only test files, test helpers that only tests import (`testing.ts`,
  `remote/harness.ts`), the vitest configs, the changelog entry, `docs/CLAUDE_TODO.md` and this spec changed.

## The result

- **What:** Fixes in the backend and frontend tests, and in their test setup.
- **Goes to:** The repo: `packages/backend/src`, `packages/backend/vitest.config.ts`, `packages/frontend/src`, `docs/changelog/`, `docs/CLAUDE_TODO.md`
- **Steps outside the repo:** none.

## Key decisions

- **Measure before each fix** (new). Each file's cause comes from per-test times under one reference load, read from
  vitest's JSON report. No limit goes up by a guess. Reason: `2026-12-13-longer-test-waits-on-windows` raised limits
  once, and the same files failed again.
- **One reference load** (new). The load is a second worktree's full `npm test`, started first, on the card's branch.
  Both runs use Git for Windows from the machine's PATH, as Ship does, not devkitPro's MSYS2 git that a Claude
  session's PATH lists first.
- **A race waits for its event, never for a time** (extends `waitFor`, `findBy*`). `Tokens.test.tsx` and
  `push.attack.test.ts` lose their race. No count, value or expected text changes.
- **`CAN_SYMLINK` can't fail an import** (extends `removeTemp`). The probe deletes its folder with `removeTemp` and
  ignores a failed cleanup. A probe folder left in the OS temp folder costs nothing. A test's own teardown keeps
  failing on a held folder, since that can show a real leak. The one exception is a test that first stops what it
  started, as the hive's sweep does (see `restart/helper.test.ts` below).
- **Fewer git processes for the whole run** (new). On `win32`, `vitest.config.ts` sets `maintenance.auto=false` for
  every git the tests start, the hive's own git included, through `GIT_CONFIG_COUNT`. Git then skips the
  `git maintenance run --auto` child it starts after each commit, fetch and merge. `makeRepo` makes its folder with
  `mkdirSync`, not a spawned `mkdir`.
- **A limit sized from a measurement** (extends `2026-12-13-longer-test-waits-on-windows`). A git-heavy group that is
  still over its Windows limit after the cuts gets 2× its worst time under the reference load. A limit is not an
  assertion. The changelog gives the number it came from.
- **Causes in the hive's code are recorded, not fixed** (reuses the brief). A cause found in `preview/shell.ts`, the
  git service or Ship goes into `docs/CLAUDE_TODO.md`, with the evidence. Main fixed the `killTree` race in
  `preview/shell.ts` during Build (`21ad8cb`, `2026-12-17-stop-ends-what-starts-during-the-kill`), so `apps.test.ts`
  is main's own, with no sweep, and fails if the leak returns. The restart helper's `taskkill /T` in
  `scripts/restart-hive.mjs` has the same race. `restart/helper.test.ts` reaches the proof as
  `2026-12-08-ship-lands-when-no-test-file-fails-twice` did: before its teardown, it ends what still runs inside its
  checkout. This hides that leak in the test, and the race stays open.
- **A worker cap on Windows, kept by measurement** (diverges from `2026-12-01-frontend-test-timeouts`).
  `maxWorkers: "50%"` on `win32` in the backend's config. It stays when the loaded full run gets shorter and the
  quiet full run grows by at most 25%. That rejection was for the frontend on a Mac, which this doesn't touch.
- **No retry in the configs** (diverges from the cheap fix). Vitest's `retry` would hide a real failure, and Ship
  already runs failed files a second time.

## Goals

- A full run passes under the reference load, 3 times in a row.
- Each of the 15 files has a cause, found and written down.

## Non-goals

- Any change to the hive's own code, including `killTree` in `preview/shell.ts`.
- Ship's landing rule, and holding hands-off turns while Ship tests.
- The late-evening clock in `chats.test.ts`.
- Any change in what the tests check on macOS or Linux.
- Loads other than one second suite, such as hive sessions or a setup's `npm ci`.

## Design

### Finding each cause

The developer runs three kinds of run, each with `--reporter=json --outputFile=<scratch>/<run>.json`:

1. Each of the 15 files alone, on a quiet machine.
2. The full suite, on a quiet machine.
3. The full suite under the reference load.

From the reports the developer reads each test's time in all three runs, against its limit. A test whose time grows
with load toward its limit is git-heavy. A test that fails fast, or with a wrong value, is a race. A test that fails in
a hook with `EPERM` or `EBUSY` is a held folder.

The developer's turn can't start background work: `HANDS_OFF_ENV` in `sessions/sdkRunner.ts` turns it off, and a
process started with a shell `&` ends with its Bash call on Windows. So each loaded run is one foreground command with
`timeout: 1800000`. It starts the load suite detached, for example with `Start-Process`, runs the measured suite, and
waits for both. A run counts only when the recorded start and end times show that the load suite ran for most of it.

Other cards' sessions, setups and test runs share the PC. Before and after each run, the developer lists the `vitest`
processes outside its own two suites, for example with `Get-CimInstance Win32_Process`. A "quiet machine" has none. A
run that other load touched doesn't count, measured or proof. The developer repeats it, up to 3 times, and then
reports `blocked`.

The reference load is a temporary worktree of the card's branch in the scratch folder. It is installed as `CLAUDE.md`
says for Windows, and removed at the end.

### Causes and fixes by kind

The table gives the likely cause from the code and from earlier failures. The measurements confirm or correct it, and
the changelog records what they show.

| File | What failed | Likely cause | Fix |
| --- | --- | --- | --- |
| `frontend/src/pages/Tokens.test.tsx` "gives each round an id" | `#build-1` missing | The heading renders before the tokens load, and the test queries the rounds after the heading | Wait for the rounds to render, then check every id |
| `push.attack.test.ts` "keeps another phone's endpoint…" | 2 sealed pushes, not 1 | The harness's `settleMs: 25` sends a status push to phone a, sealed with `mine`'s keys, once the test runs longer than 25 ms | The test runs with a settle delay it can't reach, so the count of 1 still means the test push alone |
| `remote.attack.test.ts` "takes a near miss…" | "Meshnet isn't up" | A timer in `remote/harness.ts` (likely the Meshnet poll, `intervalMs`) re-reads the address mid-test | Find the timer. Hold it still for the test, or wait for its read |
| `phone.test.ts` | Not recorded | Shares `startHarness` with the two above | Reproduce first, then fix by kind |
| `forYou.test.ts`, at import | `EPERM` in `CAN_SYMLINK` | `rmSync` with no retries, inside a `finally`, fails every file that imports `testing.ts` | `removeTemp`, and a failed probe cleanup is ignored |
| `restart/helper.test.ts` "fails as health…" | `EPERM` on a temp folder | `taskkill /T` in `scripts/restart-hive.mjs` misses a `node server.cjs` that npm starts meanwhile, which holds the folder | Wait for what the test started to exit. On Windows, also end what still runs inside its checkout, then delete. The changelog says this hides the leak. The race goes into `docs/CLAUDE_TODO.md` |
| `preview/apps.test.ts` | `EPERM`, 30 s hook limit | The `killTree` race in `preview/shell.ts`, fixed on main during Build (`21ad8cb`) | Take main's `apps.test.ts` unchanged. It has no sweep, so it fails if the leak returns |
| `ship.test.ts`, `queue.test.ts`, `steps.test.ts`, `sendback.test.ts`, `size.test.ts`, `tester.test.ts`, `testerPaths.test.ts`, `rulebook/index.test.ts` | Test limit | Each test runs tens of git processes through the hive's git service. One takes 110–350 ms to start at rest on this PC, and more under load | The git cuts and the worker cap. Then each group's limit from its measurement |

A file the measurements put in another kind takes that kind's fix. A file outside the table that fails a measured or
proof run, such as `windowsProcesses.test.ts`, takes its kind's fix and its own lines in the changelog.

### Changes to `testing.ts` and the configs

- `CAN_SYMLINK`: `removeTemp(dir)` in a `try`, inside the `finally`, with the error ignored.
- `makeRepo`: `mkdirSync(root, { recursive: true })` in place of `execFileSync("mkdir", ["-p", root])`.
- `packages/backend/vitest.config.ts`, on `win32` only: `test.env` with `GIT_CONFIG_COUNT=1`,
  `GIT_CONFIG_KEY_0=maintenance.auto`, `GIT_CONFIG_VALUE_0=false`. `git/index.ts` passes no `env` of its own, so its
  git gets these too. The developer checks with `GIT_TRACE=1` that one commit starts no `maintenance` child.
- The same file, on `win32` only: `maxWorkers: "50%"`, kept when the loaded full run gets shorter and the quiet full
  run grows by at most 25%. The changelog gives both runs' times, with and without the cap.
- `packages/frontend/vite.config.ts` changes only if a frontend measurement asks for it.

A race fix runs on every platform, since it waits for what the test meant. The env, the worker cap and the limits are
`win32` only, so a macOS run behaves as before.

### A file that doesn't fail

`phone.test.ts` failed twice in two weeks. A file may pass every run under load. The developer then reads the test and
its last recorded failure for a dependence on timing, and fixes what the reading shows. When the reading shows nothing,
the changelog says "not reproduced in N runs under load". The file then stays in `docs/CLAUDE_TODO.md`.

### What gets written down

`docs/changelog/2026-12-16-tests-pass-under-load-on-windows.md`. The lead says what is now true. `## Detail` holds:

- Per file: the cause, and its times alone, in a quiet full run and under load, against the limit.
- Every test edit, by file and test name, with what changed. No assertion is removed or loosened.
- The 3 runs: when each ran, how long, and the pass counts of both suites.
- What verification didn't cover: a Mac run, Ship beside hive sessions and setups, and other machines.

`docs/CLAUDE_TODO.md` drops each cause that is fixed. It keeps each cause found in the hive's code, such as the restart
helper's `taskkill /T` race. Main's `21ad8cb` already removed the `killTree` item.

### The proof

Root `npm test` runs 3 times in a row. Each run starts while the second worktree's full suite runs, and the two overlap
for most of the run. A failed run sets the count back to 0 after its fix.

The second worktree is on this card's branch. The developer removes its own at the end of Build. Anyone who checks the
card later makes one in PowerShell from the repo's top folder:

```powershell
git worktree add --detach $env:TEMP\hive-load hive/backend-tests-pass-under-load-on-windows-2c9a34
cd $env:TEMP\hive-load; npm ci --ignore-scripts; node node_modules/esbuild/install.js
# afterwards, from the repo's top folder:
git worktree remove --force $env:TEMP\hive-load
```

## Open questions

- **Q:** Should `push.attack.test.ts` count only the test push's payload type? **Default:** no. Keep the count over
  every push sealed for those keys, and remove the timer from the test instead.
- **Q:** Which branch does the second worktree run? **Default:** the card's branch, since every card started after the
  landing carries the same config. A suite on an older branch, with more workers, is a heavier load that this card
  doesn't promise to pass.

## Alternatives considered

- **Raise every Windows limit by a factor.** It hides the cause, doesn't fix the races, and the next heavier load fails
  again.
- **`retry` in the vitest configs on Windows.** It hides real failures, and Ship already runs a failed file twice.
- **Run the git-heavy files one at a time** (`fileParallelism: false` in their own vitest project). It slows a quiet
  run the most. The worker cap is the milder form.
- **A Defender exclusion for the test temp folders.** It is a machine setting outside the repo, and it doesn't travel
  to another machine.
- **Fewer git commands in the git service or Ship.** Out of scope: it changes the hive's own code.
- **Fix `killTree` in this card.** Rejected by the owner: it changes the hive's own code, and the brief keeps it out.
  Main fixed it separately in `21ad8cb`, during this card's Build.
- **Count a proof run as passing when only `apps.test.ts` fails.** Rejected by the owner: the proof stays a full pass.
- **Report `blocked` when a cause in the hive's code stops the proof.** Rejected by the owner: the test stops what
  it started instead.
- **The owner keeps the hive quiet during Build.** Rejected by the owner: the developer finds other load itself.
- **Go on under other load and mark the run.** Rejected by the owner: spoiled times would size the limits and the cap.
- **Keep the cap by percent, and only under 15 minutes loaded.** Rejected by the owner for the full-run rule.
- **No worker cap.** Rejected by the owner: the cap stays when the measurements keep it.
- **Keep the cap by one test's seconds saved against a run's seconds added.** Rejected by the owner: it almost always
  drops the cap.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** The work is one investigation on one machine. Each measurement needs that machine with
  only the reference load on it, so a second agent's runs would spoil the first agent's numbers. Each cause is a
  judgment from the runs, not a transcription.

## Amendments

- 2026-12-18: `apps.test.ts` is now main's own, and the `killTree` item is gone; the restart helper's `taskkill /T` race is the recorded example, and `restart/helper.test.ts` ends what runs in its checkout. Main's `21ad8cb` fixed `killTree` during Build.
- 2026-12-18: The `git diff` check now allows test helpers that only tests import, such as `remote/harness.ts`, and this spec; Goes to names `packages/frontend/src`. The card also fixed races in 3 more frontend test files and one test helper.
- 2026-12-18: The `git diff` check compares with `main...HEAD`, not `main`. Local main moved during the card, and `git diff main` listed 62 files where the card changed 15.
