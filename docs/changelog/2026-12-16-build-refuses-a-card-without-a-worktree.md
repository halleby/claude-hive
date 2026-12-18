# No session starts without the card's worktree

No Claude session starts for a card without its worktree, in any lane: `startTurn` refuses with 409 "The card has no
worktree. Park it to start it fresh.". A worktree folder that is gone now counts as no worktree, for Build's start and
its Retry too. This builds on `2026-12-16-no-git-without-a-worktree`, which stopped git and Build's start for a card
with a null `worktreePath`.

## Detail
- One test, `hasWorktree` in `hive.ts`: `worktreePath` is set and `existsSync` finds the folder. Build's Retry,
  `startDeveloper`, `startTurn` and `sendMessage` all use it. Build keeps the earlier entry's line, "Build couldn't
  start: the card has no worktree.", and Retry.
- `startTurn`'s check sits before the turn row, `turnRunning` and `setState`, so nothing needs undoing. It catches a
  restart's cut-off turn, a limit's carry-on and a reply, in every lane. It is not in `SdkRunner.start`, since tests
  run on the fake runner. The earlier entry left it out to keep that card to git; this card's spec asked for it.
- `sendMessage` runs the check (`refuseWithoutWorktree`) before it writes your line or an amendment's takeover note,
  so a refused reply leaves no "you" line that no session received. `answer()` called directly doesn't check first.
- `NO_FOLDER` in `git/index.ts` holds the runners' refusal, "git has no folder to run in", which `needFolder` throws.
  `recordOnBranch` in `git/record.ts` gets the guard's one test the earlier entry couldn't write: without the guard its
  first call is a read-only `git status`, and `join(null, …)` then throws before anything is written.
- Rejected: a check at each of the 35 `worktreePath!` calls in `hive.ts`, and a non-null `worktreePath` on Build cards.
- This card's spec asked for "Park it to start it fresh." on Build's line, and a 409 for a Retry that re-sends the
  developer's message. The earlier entry's line and Retry check landed first and are kept, with their tests.
- The committer's session in Ship (`runLanding`'s commit message turn) calls `runner.start` directly, not `startTurn`.
  The landing's `worktreeStatus` runs first, and its runner refuses a null folder.
- A `cwd` folder that doesn't exist is still reported as "git is not installed or not on PATH".
- The seeder still makes Build cards with no worktree. Park is their way out.
