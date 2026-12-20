# Restart helper kill race

On Windows, the restart helper ends what it started with one `taskkill /F /T`, which reads the tree once. A
`node server.cjs` that npm starts after that read runs on. It holds the port, the checkout or `node_modules`, so the
rollback can fail and leave the hive down. This card gives `scripts/restart-hive.mjs` the tree ender that
`preview/shell.ts` uses since `2026-12-17-stop-ends-what-starts-during-the-kill`: one PowerShell call that lists the
processes and ends the tree's members in rounds, until no member is alive. The helper must stay one file, so it holds a
literal copy, and a test keeps the copy equal to `shell.ts`'s.

## Outcome

**What you get:**

- On Windows, the helper's rollback ends a `node` that npm starts while the helper ends the tree. Nothing of the
  start runs on in the checkout or on the port.
- An install, typecheck or build past its limit ends the same way. Its step fails only after the tree has ended.
- When PowerShell can't run the tree ender, the helper ends the tree with `taskkill /F /T`, and the restart log says
  why.
- macOS and Linux keep the process-group `SIGKILL`.

**How to verify:**

- On Windows, start a scratch hive through the helper five times, with a server that starts a `node` every 50 ms. End
  each start once it fails health. `killTree` returns empty text each time, so the ender ended with `done`. After each
  end, no process runs inside the scratch checkout (`src/restart/helper.test.ts`, the new test).
- A command past its limit finishes only after the tree ender settles, in a test with a fake ender.
- The three real start tests in the same file pass with no sweep in `stopStarted`, and their folders delete.
- The helper's `treeEnderScript([12, 34])` equals `preview/shell.ts`'s `treeEnderScript([12, 34])`, character for
  character.

## The result

- **What:** The restart helper ends what it started in rounds on Windows.
- **Goes to:** `scripts/restart-hive.mjs`
- **Steps outside the repo:** none.

## Key decisions

- **A literal copy in the helper** (extends). `TREE_ENDER`, `ENDER_ROUNDS` (5) and `ENDER_MS` (20 s) are copied into
  `restart-hive.mjs`, with `rootIds` and an exported `treeEnderScript(roots)`. The contract test compares the two
  `treeEnderScript` outputs, as "copies HELPER_LIMITS literally" compares `LIMITS`. Reason: the controller copies the
  `.mjs` alone, and it uses Node's built-ins only. The comparison covers the script's text and `ENDER_ROUNDS`.
- **A maker as in `shell.ts`** (reuses). The helper exports `makeTreeEnder({ exec })`, the shape of `shell.ts`'s
  maker, with `execFile` as its default `exec`. `defaultDeps` makes one ender. It gives it to `killTree`, and to
  `runCommand` as a parameter.
- **The fallback only before `ending`** (reuses). A call that fails before the script prints `ending` falls back to
  `taskkill /F /T /PID <root>`, as today. After `ending`, nothing more runs: the roots may have ended up to 20 s before,
  and Windows may have given their ids to other programs.
- **The ended-root check lives in `defaultDeps`** (extends). `endStarted` calls `killTree(pid, ended)`, with `ended`
  from `started.exited() !== null`. On Windows an ended root starts no ender. macOS and Linux ignore `ended` and signal
  the group, which can outlive its leader. The platform split already lives in `defaultDeps`, and the flow tests'
  expected calls (`"killTree 1001"` for a start that ended) stay as they are.
- **The timeout waits for the ender** (extends). `runCommand` finishes a timed-out command only after the ender
  settles. The 10 s grace for pipes a stray grandchild holds starts after that. A timed-out step fails up to 20 s later
  than today. The helper exports `runCommand`, so a test drives it with a fake ender and starts no PowerShell.
- **The ender's words go to the restart log** (extends). `runStep` passes `log: ctx.log` in the run options. The
  ender's lines never enter the step's output lines, which become the outcome the page shows.
- **The real start tests guard the leak** (reuses). `stopStarted` loses its sweep, as `apps.test.ts` lost its own in
  `2026-12-17-stop-ends-what-starts-during-the-kill`. A leak then fails the test with `EPERM` on its folders.

## Non-goals

- `killPid` for the old hive: it ends one pid, without `/T`, on purpose.
- The hive's exit (`killTreesSync`) and every kill in `preview/shell.ts`.
- A shared module for the tree ender.
- The Git Bash scan of `shell.ts`. The helper's tree runs through `cmd.exe` and npm, whose parent ids stay whole.

## Design

### The ender in the helper

A new section, "Ending a tree on Windows", sits before `defaultDeps`. It holds the copied constants and script, with a
comment that names `preview/shell.ts` as the master copy. `makeTreeEnder({ exec })` returns
`(roots) => Promise<string>`: the text the caller logs, as `killTree` returns today.

| The call | What happens | The text it returns |
| --- | --- | --- |
| Exits 0, last line `done` | Nothing more | empty |
| Exits 0, last line `left <ids>` | Nothing more | "Processes <ids> still ran after 5 taskkills." |
| Fails, or ends without `done` or `left`, after `ending` | Nothing more | "The tree ender stopped after it began: <reason>. The helper ends nothing more." |
| Fails, or ends without `done` or `left`, with no `ending` | `taskkill /F /T /PID <root>` for each root | "The Windows tree ender didn't run: <reason>. The helper ended the tree with taskkill only.", then taskkill's output |

The call is `powershell -NoProfile -NonInteractive -EncodedCommand <script>` with `windowsHide` and `ENDER_MS`, as in
`shell.ts`. The reason follows `callFailure` and `asClause` from `preview/windowsProcesses.ts`, in a small local
function: the exit code or signal, and the first line of stderr up to 300 characters. The helper logs every fallback,
not once per start, since one restart calls the ender at most three times.

### `defaultDeps` and `endStarted`

- **Windows `killTree(pid, ended)`:** an ended root returns "Process <pid> has ended already, so the helper ends
  nothing: Windows may have given its id to another program." Otherwise it runs the ender with `[pid]`.
- **macOS and Linux `killTree`:** `signal(-pid, "SIGKILL")`, as today.
- **`endStarted`:** passes `started.exited() !== null` as `ended`. It logs the returned text under the line it logs
  today, then waits for the port as today.

### `runCommand`'s timeout

`runCommand(command, options, windows, endTree)` gets the ender from `defaultDeps`. On Windows the timer runs it with
`[child.pid]`, while `child.exitCode` and `child.signalCode` are null. It logs the result through `options.log`. `close` and `error` events that come while the ender runs are held. The command
finishes once the ender settles: with the held event, or else after the 10 s grace. Elsewhere the timer signals the
group and starts the grace at once, as today.

### Tests in `restart/helper.test.ts`

- **The contract:** a new case under "the restart helper's contract" compares the two `treeEnderScript([12, 34])`
  outputs.
- **`stopStarted`:** it keeps the `killTree` call and the wait for the port and the pid, and passes the same `ended`
  as `endStarted`. It returns the text `killTree` returns. The sweep goes, with its doc comment.
- **The repro (Windows only):** five scratch hives whose server never answers and starts a `node` every 50 ms, as the
  looping repro in `shell.test.ts` does. The server runs that repro's Git Bash loop through `sh.exe` from
  `findWindowsSh` in `preview/shell.ts`: `while :; do "<node>" -e 'setTimeout(()=>{},60000)' <tag> & sleep 0.05; done`.
  A server that calls Node's `spawn` every 50 ms doesn't reproduce the race: it left no `node` in 20 starts. The loop's
  bash forks a child before each `node`, and a fork made after taskkill's read runs on with its `node`. Each child
  waits 60 s and runs inside the checkout. Each `startAndWait` has
  `healthMs` 2500 ms, so it fails as health while the server starts children, or while npm still starts the server.
  Then `stopStarted` ends the start, and the test expects empty text from it: a fallback to `taskkill` fails the test.
  Then `startedInside` lists what runs inside the checkout. The test ends any process it finds by its pid, and then
  expects five empty lists. `startedInside`, `madeAt` and `readProcesses` stay for this test. Its limit is 240 s.
- **The repro on the old `killTree`:** the builder writes the repro first and runs it on today's `taskkill /F /T`. At
  least one of the five starts must leave a `node` in the checkout there. Otherwise the repro doesn't reproduce the
  race, and the builder reports that before going on. The changelog records the leftovers per start.
- **The timeout:** a test calls `runCommand` with `windows` true, a `node` that never ends, `timeoutMs` 200 and a fake
  ender. The fake ends the child itself and settles only when the test says. The command doesn't finish before the
  fake settles. Then it finishes with `timedOut`, and the fake's text is in the log. It runs on every platform.

### Docs

- A changelog entry, `docs/changelog/2026-12-20-restart-helper-ends-what-npm-starts.md`, cites
  `2026-12-17-stop-ends-what-starts-during-the-kill`. Its Detail records how many of the five starts left a `node` on
  the old `killTree`, and the open gap below.
- The item "The restart helper's kill can miss what npm starts meanwhile, on Windows" leaves `docs/CLAUDE_TODO.md`.

## Open questions

- **Q:** Does a fake-exec test cover the helper's fallback, as `shell.test.ts` covers `makeTreeEnder`'s? **Default:**
  yes, one test. A call that fails before `ending` runs `taskkill /F /T` and returns the "didn't run" line.
- **Q:** On Windows, `started.exited()` reads `pidAlive`, which can't tell a reused id from the start. Does the helper
  read the start's creation time too? **Default:** no. Today's `taskkill /T` has the same gap. `endStarted` runs within
  500 ms of the last health poll. The changelog's Detail names the gap.

## Alternatives considered

- **Import the ender from `shell.ts`.** The helper runs as a copy beside `hive.db`, with Node's built-ins only, while
  `node_modules` may be replaced. Rejected.
- **Skip `killTree` for an ended start in `endStarted`.** The two flow tests that expect `"killTree 1001"` would then
  need new expectations on Windows. Rejected: the check fits in `defaultDeps`, and the tests stay as they are.
- **Keep the timeout kill fire-and-forget.** A step could then fail and the rollback start while the ender still
  ends the tree. Rejected.
- **A repro that only expects empty text from `killTree`, with a server that never starts children.** It catches a
  fallback, but the race stays as rare as today. Rejected in the review.
- **The staggered repro as first written, with 0 of 5 leftovers on the old `killTree` accepted.** It can pass with the
  race still open. Rejected in the review.
- **A real timeout test through `defaultDeps().run`.** It starts PowerShell and a process tree, and adds load to the
  Windows suite. Rejected for the fake ender.
- **No timeout test, with the gap named in the changelog.** A mistake shows only in a real restart. Rejected.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** One file and its test, on one code path, with a settled design to transcribe. The
  repro runs first on the old `killTree`, then on the new one. Each run needs a quiet Windows machine and about
  1–2 min. Nothing splits off without the rest of the context.

## Amendments

- 2026-12-20: The repro's server runs `shell.test.ts`'s Git Bash loop through `sh.exe`, not Node's `spawn`. A Node
  `spawn` server left no `node` in 20 starts on the old `killTree`; the keeper's run of the Git Bash loop left one in
  5 of 5 starts on it, and none in 5 of 5 on the tree ender (`ending`, then `done`).
