# Restart helper kills the whole tree

On Windows, the restart helper in `scripts/restart-hive.mjs` ends what it started with one `taskkill /F /T`. That
command reads the tree once. A `node server.cjs` that npm starts after the read runs on, holds the checkout and the
port, and the rollback or the next start can then fail. This change gives the helper its own copy of `TREE_ENDER`
from `packages/backend/src/preview/shell.ts`, which ends the tree in rounds. A test keeps the copy equal to the
original. `endStarted` and the timeout kill in `runCommand` both use the copy. When the PowerShell call fails before
`ending`, the helper falls back on today's `taskkill /F /T`. macOS and Linux keep the signal to the process group.

Most of this design landed on main first, with another card: `docs/specs/2026-12-20-restart-helper-kill-race.md`
and its changelog entry `2026-12-20-restart-helper-ends-what-npm-starts`. That card built the copy, the rounds, the
fallback rule, the held `close` of a timed-out command and the removal of the test's sweep. This card builds only what
that one left out: a log line for every kill, a 10 s limit on the fallback taskkill, `  | ` in front of a timed-out
step's line, `endStarted` exported and used by the tests, the root filter in the contract test, and the comment in
`shell.ts`. Where main's design does the same or more, it stays.

## Outcome

**What you get:**

- On Windows, a rollback ends the whole tree the helper started: cmd, npm and `node server.cjs`. This includes a
  node that the server starts during the kill. The checkout and the port are then free for the old version.
- One case still escapes, the gap in Non-goals. The kill can end npm while npm starts its script shell. Then the
  server that shell started runs on. A real rollback waits up to 90 s for health, so npm has usually started the
  server long before the kill.
- The same applies to an install, typecheck or build that runs past its limit.
- The restart log says how the tree ended: in rounds, with the ids still alive, or through the taskkill fallback
  and why.
- macOS and Linux work as today.

**How to verify:**

- Run the Windows test "ends what npm and the server start while it ends the tree, five starts out of five" against
  a helper that ends the tree with one `taskkill /F /T`. It finds processes left in the scratch checkout. With the
  tree ender, it passes.
- Run `npx vitest run src/restart/helper.test.ts` in `packages/backend` on a quiet Windows machine. All tests pass,
  and `stopStarted` has no sweep. At 100% CPU, the gap in Non-goals can fail the looping test or the health test:
  2 of 60 starts left processes in the checkout after the ender printed `done`.
- Change one character of `TREE_ENDER` in `shell.ts`. The test "copies the tree ender literally" fails.
- Give the helper's tree ender a PowerShell that fails before `ending`. It runs `taskkill /F /T /PID <pid>`. If the
  failure comes after `ending`, it runs nothing more.

## The result

- **What:** The restart helper ends what it started, also what the server starts during the kill
- **Goes to:** scripts/restart-hive.mjs
- **Steps outside the repo:** none.

## Key decisions

- **A copy, not an import** (reuses). The hive runs the helper from beside `hive.db`, with Node's built-ins only. It
  can't import `shell.ts`. The helper carries `TREE_ENDER` byte for byte, as it carries `HELPER_LIMITS` as `LIMITS`.
  The contract test compares the helper's `treeEnderScript(roots)` with `shell.ts`'s exported one for the same
  roots. That covers the script, `ENDER_ROUNDS` and the root filter, and `shell.ts` needs no new export.
- **The fallback rule** (reuses). This is `makeTreeEnder`'s rule. `taskkill /F /T /PID` runs only when the call fails
  before the script prints `ending`. After `ending`, nothing more runs, because Windows may have given the ids to
  other programs.
- **One ender for both kills** (extends). `defaultDeps()` makes one Windows ender. `killTree` calls that ender.
  `runCommand` gets the same ender as its `endTree` parameter, so the timeout no longer calls `taskkill` by itself.
- **A timed-out command settles after the ender** (extends). Main already does this, since
  `2026-12-20-restart-helper-ends-what-npm-starts`. The 10 s grace for stray pipes starts when the ender has settled,
  and a `close` before then waits for the ender. After a timeout, rollBack renames `node_modules` at once. A node
  that the ender hasn't ended yet would hold files there.
- **Every outcome goes into the log** (diverges). `shell.ts` logs the fallback once per hive start. The helper
  returns one line for each kill. `endStarted` logs it, and `runStep` logs it for a timed-out command. A run ends at
  most three trees, and its log is the only record of the run.
- **The test ends through `endStarted`** (extends). The helper exports `endStarted`, as it exports `stopOld` and
  `startAndWait`. `stopStarted` in `helper.test.ts` calls it, so the start tests run the rollback's own kill and read
  its line from the restart log. The `startedInside` sweep is gone already: main's
  `2026-12-20-restart-helper-ends-what-npm-starts` removed it. So a leak fails the start tests at their folder removal
  (`EPERM`). The sweep came from `2026-12-16-tests-pass-under-load-on-windows`, which said that it hides the leak.

## Non-goals

- The old hive's own stop. `killPid` stays `taskkill /F /PID`, without `/T`, because `/T` would also end the helper.
- The mark scan of `shell.ts`. The helper's tree is Windows processes (cmd, npm, node), and their parent ids hold.
- The gaps that `2026-12-17-stop-ends-what-starts-during-the-kill` still lists. An example is a process whose parent
  starts and ends between two lists. npm's script shell is that case. npm starts `cmd /d /s /c node server.cjs` after
  a round's list. The round's taskkill ends npm, and Node's job object ends the shell with npm, before any list shows
  it. The server's parent is then unknown to the ender, and the server runs on. A fix needs a new `TREE_ENDER` in
  both copies, which also changes Stop in Try it. `docs/CLAUDE_TODO.md` holds it as a follow-up.
- The first restart after this lands. It still runs the old helper, because the hive copies the helper from its
  running commit.

## Design

### The copy

The helper's "What the helper does to the machine" section gets these, with the same values as `shell.ts`:

- `ENDER_ROUNDS = 5` and `ENDER_MS = 20_000`.
- `TREE_ENDER`, the script text, with `ENDER_ROUNDS` put into it as `shell.ts` does.
- `export function treeEnderScript(roots)`. It returns `$roots = @(<ids>)`, a new line, then `TREE_ENDER`. The ids
  are filtered as `rootIds` filters them: positive safe integers, once each, never `process.pid`. In the helper,
  `process.pid` is the helper itself.

The contract test goes in "the restart helper's contract", beside "copies HELPER_LIMITS literally". It is "copies the
tree ender literally", and it checks
`helper.treeEnderScript([12, 34, 12, -1, process.pid, 56])` against the same call of `shell.ts`'s `treeEnderScript`.
A comment line above `TREE_ENDER` in `shell.ts` names the copy, as the comment on `HELPER_LIMITS` does. That line is
the only change in `shell.ts`.

### The ender

`export function makeTreeEnder({ exec } = {})` returns `(roots) => Promise<string>`, and the promise never rejects.
`exec` defaults to the helper's `execText`: `execFile` with `utf8` as a promise, whose failure keeps what the call
printed. A test can pass a fake `exec`. The ender filters the roots with `rootIds`. With no valid root, it runs
nothing and returns `No process id to end.` Otherwise it makes one call: `powershell -NoProfile -NonInteractive -EncodedCommand <script>`, with
`windowsHide` and a timeout of `ENDER_MS`. The script is encoded as UTF-16LE base64, as `startWindows` encodes its
script. When the call fails, the ender reads the error's `stdout` too, because it still shows whether `ending` came.

| The call | Then | The line it returns |
| --- | --- | --- |
| Exits 0, its last line is `done`, and no `ending` came | Nothing more | `Nothing of it still ran.` |
| Exits 0, with `ending` and then `done` | Nothing more | `Ended it and everything under it, in rounds.` |
| Exits 0, and its last line is `left 56 78` | Nothing more | `Processes 56 78 still run after 5 rounds.` |
| Fails, or ends without `done` or `left`, after `ending` | Nothing more | `The tree ender stopped after it began: <reason>.` |
| Fails, or ends without `done` or `left`, before `ending` | `taskkill /F /T /PID <pid>` for each root | `The Windows tree ender didn't run: <reason>. taskkill said: <its output>` |

`<reason>` comes from `enderFailure`, which says it as `callFailure` and `asClause` in `windowsProcesses.ts` do. It
is "PowerShell exited with code N", with ": <first error line>" after it when PowerShell wrote one, also from CLIXML.
Otherwise it is "PowerShell was ended by <signal>", or "the PowerShell call failed: <the message's first line>". The
first error line tells more of the cause than the exit code alone.

The fallback runs `taskkill /F /T /PID <pid>` through the same injected `exec`, as `makeTreeEnder` in `shell.ts`
does, so a test reads the call from its fake. The fallback has a limit of `TASKKILL_MS = 10_000`, as in `shell.ts`.
A fallback taskkill that hangs then can't hold the helper, and the ender always settles within `ENDER_MS` plus 10 s.
`killPid` keeps the helper's existing `taskkill` function.

### Where it runs

- **`defaultDeps(platform)`.** It makes one ender, `makeTreeEnder()`. On Windows, `killTree(pid, ended)` calls it with
  `[pid]`. When the start has ended already, it runs nothing and returns "Process N has ended already, so the helper
  ends nothing: …", since Windows may have given the id to another program. Elsewhere, `killTree` stays
  `signal(-pid, "SIGKILL")`. `run` passes the same ender to `runCommand`. `killPid` doesn't change.
- **`runCommand(command, options, windows, endTree)`.** `options` has a `log` function. When the timer fires,
  `timedOut` is set. On Windows, while the child still runs, `endTree([child.pid])` runs, and its line goes to `log`
  when it settles. The result settles after the ender has settled: at `close`, or 10 s after the ender if `close`
  doesn't come. Elsewhere the timeout signals the process group directly, as today, with no ender and no log line.
  `detached: !windows` stays, so the process group still exists there. The result stays `{ code, timedOut, error }`.
- **`runStep`.** It passes `runCommand` a `log` that writes each line to the restart log as `  | <line>`. The line
  stays out of the step's output lines, so the outcome's output doesn't change, and the step's last line stays
  "… didn't finish within N minutes."
- **`endStarted`.** It is exported, and its behavior stays the same. It logs "Ending process N …", then `  | <line>`
  from `killTree`, and then it waits up to `portWaitMs` for the port.

### Tests in `helper.test.ts`

- **`stopStarted`** keeps the started pid, calls `helper.endStarted(ctx)`, and waits until that pid is gone. It has
  no sweep. A process that runs on in the checkout fails the test at its folder removal (`EPERM`). "fails as health
  when what it started never answers" (`healthMs: 2_500`) can end npm while npm starts its script shell. Under load,
  it then fails on the gap in Non-goals, and so can the looping test.
- **"ends what npm and the server start while it ends the tree, five starts out of five"** is the Windows-only test
  in "starting the hive", from main's `2026-12-20-restart-helper-ends-what-npm-starts`. Its `server.cjs` runs a Git
  Bash loop that starts a node every 50 ms in the scratch checkout. Each of five starts has `healthMs: 2_500`, so
  `startAndWait` fails as health while the server starts its nodes, or while npm still starts the server. Then
  `stopStarted` ends the tree through `helper.endStarted(ctx)`. Each line it logged must be "Ended it and everything
  under it, in rounds.", and `startedInside(checkout, madeAt)` must return `[]`. On failure, the test ends what it
  found by pid before it fails, so its folders are still removed. Its limit is 240 s. A server that starts its node
  every 50 ms through Node's `spawn` doesn't catch the leak: it left no node in 20 of 20 starts on one
  `taskkill /F /T`. The Git Bash loop does: with one `taskkill /F /T`, 4 of 5 starts left 1 to 4 processes.
- **The ender's rules:** one test with a fake `exec` for each row of the table.

### Docs

- The item "The restart helper's kill can miss what npm starts meanwhile, on Windows" is gone from
  `docs/CLAUDE_TODO.md` already: main's `2026-12-20-restart-helper-ends-what-npm-starts` removed it. This card adds
  the item "The tree ender misses what a Node process's child starts just before the kill".
- `docs/changelog/2026-12-20-restart-helper-ends-the-whole-tree.md` records the change. It cites
  `2026-12-20-restart-helper-ends-what-npm-starts`, which it revisits.
- `docs/CONCEPT.md` and `docs/ARCHITECTURE.md` don't describe how the helper kills a tree, so they don't change.

## Open questions

- **Q:** Should the new test run five ends, as the `shell.ts` looping test runs five Stops? **Answered in Build:** five
  starts. Main's test from `2026-12-20-restart-helper-ends-what-npm-starts` already ran five, and it stays.

## Alternatives considered

- **Export `TREE_ENDER` from `shell.ts` and compare the raw strings.** This also works, but it adds an export only
  for a test. Comparing `treeEnderScript` covers the root filter too.
- **Keep the sweep and add the new test.** The sweep would still hide a leak in the three existing start tests.
  Rejected in Refine.
- **A second `taskkill /T` after a pause.** It narrows the race but doesn't close it. The rounds already have a
  measured record in `2026-12-17-stop-ends-what-starts-during-the-kill`.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** One script and its test file, plus one comment line and two docs. The ender is a
  transcription of `makeTreeEnder`, and the edits depend on each other. The Windows test runs need a quiet machine
  more than a stronger model.

## Amendments

- 2026-12-20: The summary, two Key decisions and Docs say that main's `2026-12-20-restart-helper-ends-what-npm-starts`
  built most of the design first, and that this card builds only the rest. Another card landed it before Build began.
- 2026-12-20: How to verify 1, the test bullet and the open question describe main's five-start Git Bash loop test.
  A Node `spawn` loop left no node in 20 of 20 starts on one `taskkill /F /T`, so it couldn't catch the leak.
- 2026-12-20: `<reason>` includes PowerShell's first error line, also from CLIXML. Main's `enderFailure` does that,
  and it tells more of the cause.
- 2026-12-20: The ender takes `(roots)` and returns "No process id to end." for no valid root. `runCommand` logs the
  ender's line through a `log` option, its result stays `{ code, timedOut, error }`, and macOS and Linux signal the
  group directly. The code kept main's shapes, which do the same.
- 2026-12-20: Outcome bullet 1 and the Result's What no longer promise to end what npm starts during the kill. A new
  Outcome bullet names npm's script shell as the case that escapes. The person chose to keep it as built.
- 2026-12-20: Non-goals say how npm's script shell escapes, and that the fix is the `docs/CLAUDE_TODO.md` follow-up.
  Build found the cause, and the person chose to leave it out of this card.
- 2026-12-20: How to verify 2 asks for one run on a quiet machine, and says that 2 of 60 starts failed at 100% CPU.
  Three clean runs didn't hold under load, and the person chose to keep it as built.
- 2026-12-20: The Tests text for `stopStarted` says that the health test and the looping test can fail on the gap
  under load. The health test fails on the gap, not only on a leak the ender should catch.
