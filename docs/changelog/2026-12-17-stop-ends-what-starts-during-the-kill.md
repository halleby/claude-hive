# Stop ends what a command starts while the hive ends it, on Windows

On Windows, `killTree` now ends a command's tree in rounds, in one PowerShell call after the scan. Each round lists
the processes again and ends every process whose parent was in the tree. A node that a command's bash starts while the
tree ends no longer runs on in the worktree. Stop, Restart, a run-once's Stop and Ship's test-run limit all get it. A
Stop on Windows takes about 2.5–3 s longer on a quiet machine, and up to 6 s longer at 100% CPU.

## Detail
- **The tree ender** is `TREE_ENDER` in `preview/shell.ts`, run by `makeTreeEnder` with `ENDER_MS` (20 s) and at most
  `ENDER_ROUNDS` (5) taskkills. A root joins from the first list only. A later process joins when its parent is a
  member and it started no earlier than that member, the rule `windowsStartedInside` uses against a reused id. The
  script prints `ending` before its first taskkill, then `done`, or `left` with the ids still alive.
- **taskkill without `/T` in the rounds** (diverges from the spec's "taskkill still ends the processes"). With
  `/T`, 2 of 8 Stops of the looping command left a node whose parent no list had shown: the loop's bash forked a
  child after the round's list, `/T` ended that child, and the child had just started node. Without `/T`, 0 of 8. A
  child started after a round's list now lives until the next round, where its parent is a member. Both ways took two
  taskkills and three lists per Stop.
- **The fallback** runs only when the call fails before `ending`: today's `taskkill /T /F` on the roots, with
  `TASKKILL_MS`. After `ending` nothing more runs, since the roots may have ended up to 20 s before and Windows may
  have given their ids to other programs. The first fallback in a hive start logs "The Windows tree ender didn't run:
  <reason>. Stop ended the tree with taskkill only.", as `makeProcessReader` logs its own.
- **Measured before, with the spec (2026-12-16 and 17):** `sleep 1; exec node …` stopped 0–1100 ms after its start
  left no node in 6 Stops, since the scan (2.3–7.1 s) always outlasted node's start. `while :; do node … & sleep
  0.05; done` stopped after 1.5 s left a node in 5 of 5 Stops.
- **The repro on the old `killTree`, 2026-12-17 at 100% CPU:** the five Stops of `shell.test.ts`'s looping command
  left 3, 6, 8, 8 and 7 nodes. 31 of the 32 had a running `bash.exe` parent: the loop's fork, whose own parent, the
  loop's bash, had ended. One node's parent had ended. The spec read "each leftover's parent had ended"; it was the
  fork's parent. The same test now passes, 5 of 5 Stops with no node.
- **The cost, measured at 100% CPU:** the PowerShell start 1.9–2.2 s, the first list 0.75–1.2 s, taskkill 1.6 s, a
  later list 0.45 s. A whole call took 2.9–6.0 s.
- **The hive's exit keeps one scan and one taskkill** (`killTreesSync`). Its 25 s (`EXIT_MS`) cover every app's tree,
  and a PowerShell start would take its time from taskkill.
- **`apps.test.ts` lost its teardown sweep** in "after the servers", the `afterEach` that called
  `lsofPorts.stopListeners`, and its `track` helper. This revisits `2026-12-08-ship-lands-when-no-test-file-fails-twice`:
  the test now fails if the leak returns. Stop now also waits for the tree ender, after
  `2026-12-13-stop-waits-for-taskkill`'s scan and taskkill. The file passed 34 of 34 three times, in 64, 114 and
  207 s; another worktree's suite started during the third. "is stopped by Stop within the grace" then failed once
  in a batch of 18 files while other worktrees ran their suites: Stop took 12.17 s against its 12 s on Windows. The
  owner chose to raise that bound to 18 s on Windows only; it stays 6 s elsewhere.
- **The new tests' limits:** the looping repro took 51 s on a quiet machine and 117 s while three other worktrees ran
  their suites, so it has 240 s. The server test took 37 s and 103 s, and has 300 s.
- **Rejected:** a second scan after taskkill (it lists Git Bash processes only, and the leftover is a Windows
  program); reading every process's environment for the mark through a C# reader (Constrained Language Mode refuses
  `Add-Type`); a Windows job object per command (Node has no API for it); two process-list calls around the old
  taskkill (each PowerShell start costs about 1.9 s); reading the ended ids from taskkill's output (its words follow
  Windows' language); ending only the shell's id after a failed call (marked Git Bash processes with a broken chain
  would run on); the fallback after any failure (it can end another program's tree by force); a second scan after the
  rounds (2.3–7.1 s more per Stop).
- **Still missed:** a program that isn't a Git Bash one and whose parent ended before the Stop
  (`2026-11-30-runs-on-windows`); and a process whose parent started and ended between two of the script's lists,
  such as a Git Bash process that starts after the scan and whose parent ends before the first list. A command run
  through a script, such as `npm run dev`, stopped in its first moments, can hit the second.
- **Not checked:** a Stop of a real app in Try it; a PowerShell whose policy enforces Constrained Language Mode (the
  test sets the mode inside the script); the fallback on a real failing PowerShell (only a fake exec). The 2026-12-08
  leak under load wasn't seen again, so its leftover's parent stays unrecorded.
