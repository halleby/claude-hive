# A landing's second setup no longer misses a Stop, a restart or the limit

When Ship prepares the worktree again, a Stop or a restart that came just before that setup started now ends it. Before,
the Stop did nothing for up to 20 minutes, and the restart waited for a landing that waited for the restart.
The plan's usage limit also ends a landing's setup that still waits its turn in the setup queue. The landing then waits
for the lift as it does for the committer, and no longer holds the project's landing meanwhile.

## Detail
- Found in a second review of `2026-12-25-ship-prepares-the-worktree-again`. `setUpForLanding` only listened for a Stop
  and for the restart's gate, and `prepareForTests` reads the worktree's commit between its own check and that. It now
  reads both once more after the setup has joined the queue.
- The limit ends only a setup with a `setupTicket`. One whose turn has started ends by its own limit error, and ending it
  here too would mark the earlier, working setup as failed.
- `LimitHold.onChange()` returns its removal, as `RestartGate.onChange()` does.
