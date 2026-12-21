# The restart log says how the helper ended each tree

The restart helper now logs one line for every tree it ends, also when the tree ender ends with `done`: "Ended it and
everything under it, in rounds.", "Nothing of it still ran.", the ids still alive after 5 rounds, or the taskkill
fallback with its reason and taskkill's own words. A timed-out step's line goes to the log as `  | <line>`. The
fallback `taskkill /F /T` has a 10 s limit, so a hung taskkill can't hold a rollback. This revisits
`2026-12-20-restart-helper-ends-what-npm-starts`, whose ender returned no text after `done`.

## Detail
- **Most of this card's spec landed first, with another card.** `2026-12-20-restart-helper-ends-what-npm-starts`
  (spec `docs/specs/2026-12-20-restart-helper-kill-race.md`) already gave the helper its copy of the tree ender, the
  fallback rule, the held `close` of a timed-out command, and `stopStarted` without the sweep from
  `2026-12-16-tests-pass-under-load-on-windows`. This change adds only what that one left out.
- **Also new:** `endStarted` is exported, and `stopStarted` in `src/restart/helper.test.ts` ends through it, so the
  start tests run the rollback's own kill and read its line from the restart log. "copies the tree ender literally"
  compares `treeEnderScript([12, 34, 12, -1, process.pid, 56])` in both copies, so it covers the root filter too.
  `preview/shell.ts` names the helper's copy above `TREE_ENDER`.
- **Kept as the other card built it, not as this card's spec said:** the reason still reads PowerShell's CLIXML error
  line, which tells more of the cause. The looping test stays the five-start Git Bash loop: a server that calls Node's
  `spawn` every 50 ms, the spec's own repro, left no node in 20 of 20 starts on the old `taskkill /F /T`.
  `runCommand` keeps its `log` option, not a `kill` field in its result.
- **Measured on 2026-12-20:** with `killTree` put back to one `taskkill /F /T`, the looping test failed: 4 of 5 starts
  left 1 to 4 processes in the checkout. One changed character in `shell.ts`'s `TREE_ENDER` fails "copies the tree
  ender literally".
- **Known gap: npm's script shell ends with npm, unlisted.** Under load, the looping test's tree ender printed `done`
  while the server and its loop ran on, with 23 to 36 processes in the checkout: in 3 of 85 starts here and in 2 of
  the tester's 4 runs of `helper.test.ts` (Check round 1). A probe that logged each round's list found the cause on
  2026-12-20. Round 0 listed only `cmd`, `conhost` and npm's `node`. npm then started its script shell,
  `cmd /d /s /c node server.cjs`, and that shell started the server, both after the list. The round's taskkill ended
  npm, and Node's job object ended the script shell with it at once, so no list ever showed the shell. The server's
  parent was unknown to the ender, and the server ran on. A check outside the tests shows the same: `taskkill /F` of a
  Node process that started `cmd /d /s /c node child.cjs` ends the cmd at once, and the inner node runs on.
- **The health test shows it too.** In one full `npm test` beside other work, "fails as health when what it started
  never answers" failed with `EPERM` on its checkout: its 2.5 s health limit ended npm while npm started its script,
  and the escaped `node server.cjs` held the folder. `%TEMP%` then held 11 such servers in `hive-restart-checkout-*`
  folders, started from 16 Dec to 20 Dec, each running on with `setInterval`. They were ended by hand.
- **Why it stayed:** it is the gap `2026-12-17-stop-ends-what-starts-during-the-kill` lists, a process whose parent
  starts and ends between two lists, and this card's spec left that gap out of scope. Node's job object makes it the
  normal case whenever the ender ends npm, or any Node process, while it starts a child. A fix needs a new
  `TREE_ENDER` in both copies. `taskkill /T`, with its output read for the ids it ended and their parents, narrows the
  window to taskkill's own read but doesn't close it. Ending children before parents doesn't help, since the shell
  starts after the list. A real rollback waits 90 s for health, long after npm has started the server, so the window
  there is small. The tests' 2.5 s health limit hits it under load.
- **Not checked:** a real restart; the fallback on a real failing PowerShell (only a fake `exec`); macOS and Linux,
  whose code path didn't change.
