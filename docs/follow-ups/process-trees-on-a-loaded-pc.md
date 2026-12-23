# Ending a process tree is too slow, or misses a process, on a loaded Windows PC

One cause behind every test that still fails beside other full suites; raising a limit doesn't fix it. When the tree
ender (`TREE_ENDER`, used by `killTree` in `preview/shell.ts` and by the restart helper) ends npm or any Node process,
Node's job object ends that process's own children at once. A child that started after the round's list is never listed,
so its own child runs on with an unknown parent, and the ender prints `done`: about 1 of 25 starts under load. A real
card's Stop, time limit and landing use the same script, so a real test command's workers can run on too. `taskkill /T`,
with its output read for the ids it ended and their parents, narrows the window to taskkill's own read.

- `src/restart/helper.test.ts` "ends what npm and the server start while it ends the tree, five starts out of five",
  and "fails as health when what it started never answers" (`EPERM` on its folder). When the first fails, its bash
  loop, marked `hive-restart-loop-<n>`, can outlive the suite: it once held 908 processes, and was ended by hand.
- `src/preview/apps.test.ts`: the tests that end a tree take 32–40 s of their 30 s, "stops the whole group" 40–70 s
  of 40 s, "keeps waiting through their Restart" 111 s of 80 s, and Stop up to 36 s of the 18 s its `expect` allows.
- `src/preview/shell.test.ts` "five Stops out of five" took 246–254 s of its 240 s.
- `src/queue.test.ts`: a landing's Stop twice left a `sleep 600` that bash forked inside an `if`.

Surfaced by `2026-12-20-restart-helper-ends-the-whole-tree`, `2026-12-20-backend-tests-beside-three-suites`,
`2026-12-21-tests-beside-three-suites` and `2026-12-21-stop-ends-a-landing`, which hold the measurements.
