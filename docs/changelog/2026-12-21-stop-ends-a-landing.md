# Stop ends a landing up to its push

Ship's lane bar now offers Stop while a card lands, until the push starts. A hung test command no longer holds the
card, the project's Land on main queue and Restart for `LANDING_TEST_LIMIT_MS`, 60 minutes
(`2026-12-20-landing-test-limit-60-minutes`). The landing ends as a failed one does: "Landing was stopped. Nothing
reached main.", with Retry and Back to Build, the worktree back on its branch and the next queued card started.

## Detail
- **One `AbortController` per landing.** `runLanding` keeps it in `Hive.landingRuns` with the landing's end, and
  `Hive.stopLanding` aborts it and awaits that end. `runToEnd` in `preview/apps.ts` takes the signal: an abort ends the
  tree as its time limit does and answers `RUN_STOPPED` with no exit code, so the second-run rule never fires. The
  committer's turn is interrupted, and `commitMessage` answers `stopped` before any message from the card.
- **Checks between steps, not inside git.** `landFlow` reads the signal after each await before the push, and an
  abort wins over the step's result. A git command in flight runs to its end. A step's record line already written
  stays on the branch.
- **No Stop once the push has started:** `Hive.landingPushes` marks the card in the same synchronous step as the last
  read before the push. Stop then answers 409 "The push has started, so the landing finishes." A push that says main
  moved clears the mark, so Stop comes back for the next squash's test run. The `same` branch marks the card too.
- **A landing a restart cut off** has no controller, and Stop answers 409 "The hive is finishing a landing a restart
  cut off. Wait for it." The page can't tell it from a landing, so Stop is offered there and refused.
- **`landing` and `pushing` are on `CardSummary`,** read from memory, so each `card.updated` carries them and the bar
  is back to normal after a Stop with no reload. `runLanding`'s `finally` emits the card once its lock is released,
  also when it sets no state: a landing that waits for the limit emitted while it still held the lock, and Pause and
  Back to Try it stayed greyed. Both are optional ("missing reads as false"): required fields would
  have meant editing about 20 frontend test fixtures.
- **`isLanding()` still reads a working Ship card as landing,** beside `detail.landing`. The spec dropped that guess,
  but `components/laneActions.test.ts` asserts it, and a test edit is the person's call. A Stop leaves the card needs
  you, so the guess never keeps Stop on the bar.
- **Rejected:** Stop through `this.turns` (every reader of it would see the landing), killing the run from outside
  through the `runs` set (a killed run exits 1 on Windows and would run again), and a Stop that is offered during the
  push and always refused.
- **Not changed:** Pause, Delete card, Back to Try it, Back to Build and Restart keep their landing guards, and work
  once the Stop has ended the landing. The limit wait's Stop stays `stopWaiting`'s.
- **What verification didn't cover:** beside another full suite on Windows, the tree ender twice left a `sleep 600`
  running that bash forked inside an `if`; alone, it ended every form. That is `killTree`'s scan under load
  (`2026-12-13-scan-ends-when-it-stops-moving`), shared with the time limit. The queue tests sleep 120 s, so a missed
  one ends by itself. The follow-up is in `docs/CLAUDE_TODO.md`.
