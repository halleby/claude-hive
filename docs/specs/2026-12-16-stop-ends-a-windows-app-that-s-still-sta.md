# Stop ends a Windows app that's still starting

On Windows, `killTree` (`preview/shell.ts`) ends a command's tree with one `taskkill /T /F`. taskkill reads the tree
once, then ends it. A process in the tree that starts another process after that read, but before taskkill ends it,
leaves the new process running in the worktree. This card adds a second look: after the scan, one PowerShell call ends
the tree in rounds. Each round lists the processes again and ends any process whose parent was in the tree. It stops
at the first list where nothing of the tree is alive. Every command the hive runs gets it, since all end through
`killTree`.

## Outcome

**What you get:**

- On Windows, Stop and Restart on a card's servers end what the command started, also what it starts while the hive
  ends it. Two cases still run on in the worktree (see Non-goals). A command run through a script, such as
  `npm run dev`, stopped in its first moments, can hit the second.
- The same holds for a run-once's Stop and for Ship's test run past its time limit.
- A Stop on Windows takes about 2–3 s longer than today on a quiet machine. macOS and Linux stop as before.

**How to verify:**

- On Windows, start a command that starts a node every 50 ms, and end it with `killTree`, five times. No node from it
  runs afterwards. Today's code leaves a node after each of the five.
- On Windows, start a server with `sleep 1; exec node …` and stop it inside its first second. Afterwards nothing
  listens on its port, and its folder deletes.
- A node started outside the command still runs after that Stop.
- On Windows, `apps.test.ts` passes with no sweep of leftover listeners before its teardown.

## The result

- **What:** `killTree` on Windows ends what a command starts after the scan, for every command the hive runs.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **One PowerShell call ends the tree in rounds** (new). After the scan, `killTree` gives the roots to one call of a
  script, `TREE_ENDER`. Each round lists the processes, ends the live members with `taskkill /F`, and waits until
  they are gone. It stops at the first list with no live member. An ended process can't start anything, so that list
  proves nothing more comes.
- **Members follow parent ids, guarded by start time** (reuses). A child counts only when it started no earlier than
  its parent. That is the rule `windowsStartedInside` (`preview/ports.ts`) uses against a reused process id.
- **taskkill still ends the processes** (reuses). The script calls `taskkill /F` with each live member's id, without
  `/T`. With `/T`, taskkill also ends a child that started after the list, which no list then shows. A process that
  child had just started then runs on: 2 of 8 Stops in Build. Without `/T`, such a child lives to the next round,
  where its parent is a member: 0 of 8 Stops.
- **Today's taskkill is the fallback, only before the first kill** (extends). The script prints `ending` before its
  first `taskkill`. When the call fails without that line, `killTree` runs today's `taskkill /T /F` on the roots. With
  the line, it runs no fallback: the roots may have ended, and Windows may have given their ids to other programs. The
  first fallback in a hive start logs one line.
- **The scan stays as it is** (reuses). Its ids and the shell's id are the roots, the same ids `taskkillArgs` gives
  taskkill today. The scan still finds Git Bash processes whose parent chain broke before the Stop.
- **The script runs in Constrained Language Mode** (reuses). It uses no `Add-Type` and no `[pscustomobject]`. It goes
  to PowerShell through `encodeCommand` (`preview/windowsProcesses.ts`).
- **The hive's exit keeps one scan and one taskkill** (diverges). `killTreesSync` doesn't call the script. The exit
  has 25 s for every app's tree (`EXIT_MS`), and the race needs a stop inside a command's first steps.
- **`apps.test.ts` loses its teardown sweep** (diverges). It revisits
  `2026-12-08-ship-lands-when-no-test-file-fails-twice`. The person chose this, so the test fails if the leak returns.

## Goals

- On Windows, no process from a stopped command runs on in the worktree, also when the Stop comes during its start.
  The two cases in Non-goals stay, such as `npm run dev` stopped in its first moments.
- A test that fails on today's `killTree` and passes after the change.

## Non-goals

- The port sweep when a card leaves Try it. It stays as it is.
- The other flaky Windows tests in `docs/CLAUDE_TODO.md`.
- A gentle stop on Windows. SIGTERM and SIGKILL still end the tree at once.
- A native module shipped with the hive.
- The hive's exit (`killTreesSync`), as above.
- Two cases still missed: a program that isn't a Git Bash one and whose parent ended before the Stop
  (`2026-11-30-runs-on-windows`), and a Git Bash process that starts after the scan and whose parent ends before the
  script's first list.

## Design

### What goes wrong today

`killTree` scans for the marked Git Bash processes, then runs `taskkill /T /F` on the shell and on what the scan
found. A command started by `bin/sh.exe` runs as `sh.exe` → `bash.exe`. After `exec node`, `bash.exe` stays as a stub
with `node.exe` as its child (seen on this PC). taskkill's `/T` reads the tree once. A member that starts a process
after that read, before taskkill ends the member, leaves that process running with its parent gone. What that
process starts runs on too.

Measured on this PC on 2026-12-16 and 2026-12-17, with today's `killTree`:

- `sleep 1; exec node …`, stopped 0–1100 ms after its start: no node left in 6 Stops. The scan took 2.3–7.1 s, so node
  had always started before taskkill read the tree.
- `while :; do node … & sleep 0.05; done`, stopped 1.5 s after its start: a node left in 5 of 5 Stops. In Build's
  repro on the old code, 31 of 32 leftover nodes had a running `bash.exe` parent: the loop's fork, whose own parent,
  the loop's bash, had ended. One leftover node's own parent had ended.

The 2026-12-08 leak happened in full test runs under load. This spec reads it as the same window: `bash.exe` started
node while taskkill ended the tree. That is inferred. Nobody recorded a leftover's parent then.

### The tree ender

`TREE_ENDER` is a PowerShell script in `preview/shell.ts`, next to the scan, since the file holds the platform
difference. `killTree` runs it once on Windows, after the scan, with the roots in its first line. Only positive whole
numbers reach the script's text, as in `processScript`.

Each round:

1. Read the process list: `Get-CimInstance Win32_Process`, with `ProcessId`, `ParentProcessId` and `CreationDate`.
2. Find the members. A root joins only from the first list, with its start time from that list. A root's id that
   first shows in a later list belongs to a new process, and that process is not a member. Each process whose parent
   is a member, from this round or an earlier one, and that started no earlier than that member, is a member too. The
   script keeps each member's start time across rounds.
3. A member's id listed with another start time belongs to a new process. That process is not a member, and neither
   are its children that started after it.
4. When no member is alive, print `done` and stop. Every member is gone, so nothing of the tree can start more.
5. Otherwise end every live member with one `taskkill /F` that lists each id, without `/T`. Wait up to 2 s until
   they are gone (`Wait-Process`). Then start the next round.

After 5 rounds the script prints `left` with the ids still alive, and stops. `killTree` then settles as it does today.
`endChildren` in `preview/apps.ts` still sends SIGKILL when the shell itself still runs after the grace.

A normal Stop takes 2 rounds: one ends the tree, and the next finds nothing. In the race, round 2 finds the child
that started after round 1's list, since its parent was a member, and round 3 finds nothing.

Before its first `taskkill`, the script prints `ending`. `killTree` treats anything but a last line of `done` or
`left` as a failure. That includes a PowerShell that won't start, an exit other than 0, and the call's limit,
`ENDER_MS` (20 s). `execFile` gives the output also after the limit, as `scanMarked` uses it. When a failed call's
output has no `ending` line, `killTree` runs today's taskkill on the roots, with `TASKKILL_MS`. When it has one,
`killTree` runs no fallback. The script has then ended the roots, maybe up to 20 s before, and Windows may have given
their ids to other programs. The first fallback in a hive start logs, once: "The Windows tree ender didn't run: <reason>. Stop
ended the tree with taskkill only." This follows `makeProcessReader`'s log in `preview/windowsProcesses.ts`.

### The cost

On this PC a PowerShell start took 1.9 s. A process list inside it took 0.17–0.38 s, and taskkill takes about 0.5 s.
So the call takes about 2.5–3 s on a quiet machine, against today's 0.5 s for taskkill alone. The scan before it is
unchanged. Under load both take longer.

### Who gets it

No caller changes. Every Windows stop goes through `killTree`: `endChildren` (Stop, Restart, clear and the run-once's
Stop), the kill of a server that didn't come up in `launch`, and `runToEnd`'s time limit, which Ship's test runs use.
On macOS and Linux, `killTree` keeps its branch as it is.

### Tests that change

- **`shell.test.ts`, on Windows only:** the looping command, ended by `killTree` five times, leaves no node with the
  test's mark in its command line. This is the repro, and it fails on today's code. The brief's
  `sleep 1; exec node …` is stopped at several points in its first second, with no node left. A node the test starts
  outside the command still runs after the Stop. Each test's teardown ends the nodes with its mark. It matches by
  process name, so the teardown's own PowerShell, whose command line holds the mark, isn't ended.
- **`apps.test.ts`:** "after the servers" loses its `afterEach` that calls `lsofPorts.stopListeners`, and its
  `track` helper. A node left running then holds the worktree, and the run-once's `rmSync` fails with `EPERM` after
  its retries.

### Docs

- The header of `preview/shell.ts` and `killTree`'s comment describe the rounds.
- A changelog entry, `docs/changelog/<date>-stop-ends-what-starts-during-the-kill.md`, records the fix and the
  measurements above.
- The item "A Stop during a server's start can leave it running on Windows" leaves `docs/CLAUDE_TODO.md`.
- `docs/CONCEPT.md` and `docs/architecture/` don't describe the Windows kill's steps, so they don't change.

## Open questions

- **Q:** "is stopped by Stop within the grace" in `apps.test.ts` allows 12 s on Windows. The script adds about 2.5 s.
  What if it fails under load? **Default:** keep 12 s. If Build sees it fail, the developer asks the person before
  changing the test.
- **Q:** Must Build confirm the 2026-12-08 leak's cause under load before the fix? **Default:** no. The looping command
  hits the same window on every Stop. If Build sees the original leak, it records the leftover's parent. A parent
  outside the tree is a spec issue.
- **Q:** Are 5 rounds and a 20 s limit right for the call? **Default:** yes. A normal Stop takes 2 rounds, and the
  limit covers a slow PowerShell start under load.

## Alternatives considered

- **A second scan after taskkill.** The scan lists only Git Bash processes. It would find the loop's fork, but not a
  node whose own parent had ended, and each scan takes 2.3–7.1 s.
- **Read every process's environment for the mark,** through a C# reader as `windowsProcesses.ts` reads folders. It
  is exact, and it would also find programs whose parent ended before the Stop. Rejected: Constrained Language Mode
  refuses `Add-Type`, and reading every process's memory is more than this needs.
- **A Windows job object around each command.** It ends everything, also what starts later. Node has no API for it,
  so it needs a native helper or a PowerShell process per command that holds the job open.
- **Two process-list calls around today's taskkill.** Each PowerShell start costs about 1.9 s here. One call with
  the rounds inside costs one start.
- **Read the ended ids from taskkill's output.** Its words follow Windows' language, and its lines also name the
  root's parent, which is the hive.
- **After a failed call, end only the shell's id.** Rejected: marked Git Bash processes with a broken parent chain
  would then run on.
- **Keep the fallback on the roots after any failure, and name the risk.** Rejected: it can end another program's
  tree by force, with no log.
- **A second scan after the rounds,** for marked Git Bash processes that started after the first scan. Rejected: each
  Stop would take one more scan, 2.3–7.1 s as measured.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** The script, its fallback in `killTree` and the repro test in `shell.test.ts` depend on
  each other, and the `apps.test.ts` change is a deletion. No chunk stands alone.

## Amendments

- 2026-12-17: The rounds call `taskkill /F` without `/T`; the fallback keeps `/T /F`. With `/T`, 2 of 8 Stops in Build left a node; without it, 0 of 8.
- 2026-12-17: "What goes wrong today" names the leftover's parent as the loop's running fork, and the second-scan alternative says why. Build's repro found a running `bash.exe` parent for 31 of 32 leftover nodes.
