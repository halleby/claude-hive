# The restart helper ends what its start starts meanwhile, on Windows

On Windows, the restart helper now ends what it started with the hive's tree ender, in rounds, instead of one
`taskkill /F /T`. A process the start makes while the helper ends it no longer runs on in the checkout or on the port.
A step past its limit ends the same way, and fails only once the ender has settled. The tree ender, in
`preview/shell.ts` and in the helper's copy, now keys a member by its id and start time: a new process that gets an
ended member's id still joins when its own parent is a member, so Stop in Try it gets the fix too. It revisits
`2026-12-17-stop-ends-what-starts-during-the-kill`, which fixed the same race in `preview/shell.ts` only.

## Detail
- **A literal copy.** `ENDER_ROUNDS`, `TREE_ENDER`, `ENDER_MS`, `rootIds` and `treeEnderScript` are copied from
  `preview/shell.ts`, the master copy, into `scripts/restart-hive.mjs`. The helper runs as a copy beside hive.db with
  Node's built-ins only, so it can't import them. "copies preview/shell.ts's tree ender literally" compares the two
  `treeEnderScript([12, 34])` outputs.
- **What the helper logs.** `makeTreeEnder` returns the text to log: empty after `done`, "Processes … still ran after
  5 taskkills." after `left`, "The tree ender stopped after it began: …" after `ending`, and "The Windows tree ender
  didn't run: … The helper ended the tree with taskkill only." with taskkill's output when the call fails before
  `ending`. The helper logs every fallback, not once per start. A timed-out step's ender text goes to the restart log
  only, never into the step's output lines, which become the outcome the page shows.
- **An ended start starts no ender.** `endStarted` passes `started.exited() !== null` as `ended`, and Windows'
  `killTree` then logs "Process … has ended already" and ends nothing. `exited()` reads `pidAlive`, which can't tell a
  reused id from the start; today's `taskkill /T` had the same gap, and `endStarted` runs within 500 ms of the last
  health poll.
- **A timed-out step fails up to 20 s later** (`ENDER_MS`). `runCommand` holds the child's `close` while the ender
  runs, and its 10 s grace for pipes starts after the ender settles.
- **The repro needs a Git Bash loop.** A server that calls Node's `spawn` every 50 ms left no node in 20 of 20 starts
  on the old `taskkill /F /T` (four runs, 2026-12-20, at 100% CPU beside another worktree's suite, one with a node
  every 1 ms). For a plain node parent, taskkill /T ended the children first, then the parent, and missed nothing. The
  test's server now runs `shell.test.ts`'s Git Bash loop through `findWindowsSh`'s `sh.exe`: the loop's bash forks a
  child before each node, and a fork made after taskkill's read runs on with its node.
- **The repro on the old `killTree`, 2026-12-20 on a quiet machine (24% CPU):** the five starts left 2, 0, 2, 1 and 2
  processes in the checkout. The repro took 33 s on a quiet machine and up to 150 s under load; its limit is 240 s.
- **The ender keyed by id alone missed a reused id.** On the ender as `2026-12-17-stop-ends-what-starts-during-the-kill`
  left it, 3 of 55 starts left processes, all while the machine was loaded: two in runs of the file, with 24 processes
  and with the loop's bash, its forks and nodes; and the fifth start in the project's full suite, with 24. Windows had
  given a killed member's id to the loop's new `bash.exe`, whose parent was a member. The script skipped it as "a new
  process", and its children joined neither, so it printed `done` while that subtree ran on. A fake process list fed
  to the real script showed it: root 100, a server 200 and a member 300; then 300's id on a new bash under 400, a
  child of the server; the script killed 100, 200, 300 and 400, and printed `done` with the new 300 and its fork 500
  alive. The person chose to fix it in both copies, which the spec's Non-goals first left out.
- **Members by id and start time.** `$seen` keeps every start time listed for each id, and `$members` holds
  `<id>@<ticks>` keys. A process joins when the latest process with its parent's id that started no later than it is
  a member. That keeps both of the old rules: a child of a non-member that took a member's id stays out, and so does a
  process that started before the member whose id its parent has. "the tree ender's rounds" in `shell.test.ts` feeds
  the real script fake lists for a reused id and a stranger's child, and failed on the old script, which ended only
  400 in the second round.
- **Measured on the new ender, 2026-12-20:** this card's repro left nothing in 30 of 30 starts, four runs on a quiet
  machine at 33 s each and two beside eight CPU-bound processes at 58–60 s. `shell.test.ts` passed 16 of 16 in 55 s,
  with its looping repro, its server test and the Constrained Language Mode test. The project's full `npm test`
  passed, the backend in 482 s.
- **`stopStarted` lost its sweep** in `src/restart/helper.test.ts`, as `apps.test.ts` lost its own on 2026-12-17: a
  leak now fails the test with `EPERM` on its folders. This revisits the sweep from `3fadeff` (2026-12-18).
- **Leftover folders from before:** `%TEMP%` held 15 `hive-restart-checkout-*` folders from 2026-12-03 to
  2026-12-19, each holding only an empty `packages/backend`, the working folder of `node server.cjs`. A process still
  held it when the test removed the checkout.
- **Not checked:** a real restart; a Stop of a real app in Try it on the new ender; the timeout path on real
  PowerShell (only a fake ender); the fallback on a real failing PowerShell (only a fake exec); macOS and Linux, whose
  code path didn't change.
