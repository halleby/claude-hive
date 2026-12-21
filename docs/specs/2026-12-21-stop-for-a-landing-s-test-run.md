# Stop for a landing

Ship's lane bar offers Stop while a card lands, from the landing's start until its push starts. One `AbortController`
per landing carries the press to each step. It ends the test command's whole process tree, interrupts the committer's
session, and ends the landing after a git step that runs. The landing then ends the way a failed landing does: one error
line, the worktree back on its branch, the project's lock released and the next queued card started.

## Outcome

**What you get:**

- Stop in Ship's lane bar while the card lands, until the push starts.
- A Stop that ends the landing at once: a hung test command no longer holds the card, the queue and Restart for
  60 minutes.
- After the Stop, the card is back to normal: Retry, Back to Build, Back to Try it, Pause and Delete card all work.

**How to verify:**

- Give a test card the test command `sleep 600`, then press Land on main. While "Running the tests on it" shows, press
  Stop. Within about 15 s the chat ends with "Landing was stopped. Nothing reached main.", with Retry and Back to Build.
  No "Running them once more" note follows, and no `sleep` process of the card is left.
- After that Stop, `git -C <worktree> branch --show-current` prints the card's `hive/…` branch. With no reload of the
  page, Stop is gone from the bar, and Back to Try it, Pause and Delete card work.
- Queue a second card of the same project behind the first, then Stop the first. The second card's chat shows "Its
  turn came: landing now."
- Stop the landing while the committer writes the message. The same stopped line shows, and no "The commit message was
  written from the card" note.
- Once the push starts, Stop leaves the lane bar, and the card lands. When the push finds that main moved, Stop comes
  back for the next squash's test run.

## The result

- **What:** The app
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **One `AbortController` per landing** (new). `runLanding` makes it and keeps it in `Hive.landingRuns` (card id →
  `{ abort, done }`), and its `finally` removes it. Stop aborts it and awaits `done`. The existing `finally` already
  releases the lock, sets the card's state, starts the next queued card and tells the restart. So Stop adds no clean-up
  path of its own.
- **`runToEnd` takes an optional signal** (extends). On abort it ends the tree the way its time limit does:
  `killTree(child, "SIGKILL")`, which runs the Windows tree ender, then at most `LINGER_MS` for the pipes. It resolves
  `{ ok: false, reason: "It was stopped.", code: null }`. With `code: null`, `landFlow`'s second-run rule never fires.
- **Checks between steps, not inside git** (reuses). `landFlow` reads the signal after each await before the push, and
  ends through its own `stop()` helper. That helper already switches the worktree back and clears `landing`. A git
  command in flight runs to its end, which takes seconds.
- **Stop reaches the committer through the landing** (diverges). `runCommitter` says the committer is "not one of the
  card's running turns, so Stop and Retry in Ship are as they were". It stays out of `this.turns`. The signal calls
  `turn.interrupt()`, and `commitMessage` returns a new `{ kind: "stopped" }` before any fallback message.
- **`landing` and `pushing` on `CardSummary`, in memory** (extends). `landing` moves from `CardDetail` to
  `CardSummary`, read from `landingProjects`. `pushing` is new: `Hive.landingPushes` holds a card from a push's start
  until the push says main moved, or else to the landing's end. Each `card.updated` carries both. So Stop leaves the bar
  at the push, comes back for a new squash, and the bar is back to normal when the landing ends, with no reload. Nothing
  is stored.
- **Stop is the only way in** (reuses). Pause, Delete card, Back to Try it, Back to Build and Restart keep their landing
  guards. Each works once the Stop has ended the landing.
- **The stopped line** (reuses). "Landing was stopped. Nothing reached main.", with Retry and Back to Build, as the
  failed-tests line has. It matches "Landing was stopped while it waited for the …". Retry lands again.

## Goals

- Get a card out of a landing at once, without ending the hive's process.
- Leave the worktree, the queue and the restart as a failed landing leaves them.

## Non-goals

- Pause, Delete card or Restart now ending a landing themselves. You press Stop first.
- Stop once the push has started. A commit on main stays on main.
- A shorter `LANDING_TEST_LIMIT_MS`. It stays 60 minutes.
- Changes to the second-run rule, or to how a failed run is judged.
- Stop while the hive recovers a landing that a restart cut off.

## Design

### The rule (`packages/shared/src/laneActions.ts`)

`LaneActionInput` gets `pushing?: boolean`, where missing reads as false. `rule("stop")` gains a Ship case:

```ts
if (input.lane === "ship") {
  return { offered: input.turnRunning || !!input.waiting || (input.landing && !input.pushing), enabled: true, reason: null };
}
```

`CardDetail.landing` comes only with a full load today, and `applyCardEvent` in `components/cardState.ts` merges only
the `CardSummary`. A page that loaded the card while it landed would keep `landing` true after the Stop, with Stop still
on the bar and Back to Try it and Pause greyed. So `landing` moves to `CardSummary`, beside `pushing`, and
`summaryOf()` reads it from `landingProjects`. `isLanding()` in `frontend/src/components/laneActions.ts` reads that
field. It still also reads a working Ship card with no `queuePlace` and no `waiting` as landing. A Stop leaves the card
needs you, so that reading never keeps Stop on the bar after it. A queued card isn't landing, and Leave the queue stays
its way out. The card
page passes `detail.pushing`. `Hive.forYou()` passes
`this.landingPushes.has(card.id)`, so the rule reads the same in both places. A landing card is ▶ working and isn't on
Home, so in practice the card page shows it.

### The server's Stop (`Hive.stop`, `hive.ts`)

After the Park and pause checks, a card that holds its project's landing lock goes to a new `stopLanding(cardId)`:

- In `landingPushes`: 409, "The push has started, so the landing finishes."
- Not in `landingRuns` (a recovery after a restart): 409, "The hive is finishing a landing a restart cut off. Wait for
  it."
- Otherwise: abort, then await `done`. The press returns once the landing has ended, as Stop waits for taskkill
  (`2026-12-13-stop-waits-for-taskkill`). A second press awaits the same `done`.

### The landing (`runLanding`, `landFlow`)

`runLanding` passes the signal to `landFlow`. It reads the signal after `landingCheck`, before the landing has
started, and writes the stopped line there itself. `landFlow` reads it after each await before the push:

- after each `writeRecord`, `mainBase`, `squashTree`, `commitMessage`, `commitTree` and `switchWorktree`;
- after the first test run, so no second run starts, and after the second run, before its judgment.

An aborted signal wins over the step's result: a conflict found as Stop is pressed doesn't go to Build, and a test run
that passed doesn't push. Each of these ends with `stop("Landing was stopped. Nothing reached main.", ["retry",
"back-to-build"])`. A record line that is already written stays on the branch, and Retry doesn't write it again.

Right after its last read of the signal before a push, `landFlow` adds the card to `landingPushes` and calls
`emitCard`. Then it calls `pushMain`, or `moveLocalMain` without a remote. That is one synchronous step, so no Stop can
come between the read and the mark.

- **Main moved:** when `pushMain` returns `moved`, `landFlow` removes the card from `landingPushes` and calls
  `emitCard`. Stop comes back for the next squash and its test runs, up to 3 squashes, each run with the 60-minute
  limit. `landFlow` reads the signal before that squash, and adds the card again right before the next push.
- **Already on main:** the `same` branch adds the card to `landingPushes` before its `moveLocalMain` and
  `finishLanding`, so a Stop there gets the 409 and not a 200 for a card that goes to Done.

`runLanding`'s `finally` removes the card from `landingPushes` and `landingRuns`.

The limit wait (`waitForLimit`) is unchanged. It ends the landing, and its Stop is `stopWaiting`'s, as today.

### The test run (`runToEnd`, `preview/apps.ts`)

`runToEnd(command, cwd, timeoutMs, signal?)`. An aborted signal before the spawn resolves at once, with nothing run.
On abort during the run, a `stopped` flag is set, as `timedOut` is, and the time limit is cleared. The kill and the
linger are the time limit's own. `close` then resolves the stopped result, whatever the exit code. On Windows a
command that taskkill ended can exit with a code, so the flag decides, not the code. The command stays in `runs` until `close`, so `killRunsToEnd` at
the hive's exit still reaches it.

### The committer (`commitMessage`, `runCommitter`)

`runCommitter` takes the signal and calls `turn.interrupt()` on abort, or at once if it is aborted already. The turn
row ends as interrupted, as it does today. `commitMessage` reads the signal after each committer turn and returns
`{ kind: "stopped" }` before any `fallback`. The wait between passing-failure retries also ends on abort.

### Docs, tests and the follow-up

- `docs/CONCEPT.md`, Lane Actions: Stop also shows in Ship while the card lands, until the push starts.
- `docs/architecture/lane-actions.md`: Ship's Stop rule, and `landing` and `pushing` on `CardSummary`.
- `docs/architecture/card-moves.md`: a Ship row for Stop while the card lands, and its 409s.
- `docs/CLAUDE_TODO.md` loses "A landing's test run has no Stop". A changelog entry cites
  `2026-12-20-landing-test-limit-60-minutes`.
- `laneActions.test.ts` covers the rule. `ship.test.ts` and `queue.test.ts` cover Stop in the check, a git step, the
  committer, each test run, the push, and the second squash's test run after main moved. `apps.test.ts` covers `runToEnd`'s signal, with no process left.

## Open questions

- **Q:** Should Stop during a recovery after a restart be offered and refused, or not offered? **Default:** offered and
  refused with 409. The page can't tell a recovery from a landing, and a recovery takes seconds.

## Alternatives considered

- **Stop through `this.turns`.** Make the committer and the test run look like turns, so the existing `Hive.stop` loop
  reaches them. Rejected: a test run isn't a session, and every reader of `this.turns` would start to see the landing.
- **Kill the test command from outside, through the `runs` set.** Rejected: `landFlow` would read a killed run as a
  failed one with exit code 1 on Windows, and run it once more.
- **Offer Stop through the push, and refuse it there.** Rejected: the push and `finishLanding` can take a while on
  Windows, and a Stop that always says no there is noise.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** One code path: `runToEnd`, `landFlow`'s steps, the committer and the Stop rule share one
  signal, and each edit builds on the last. The tests depend on that same signal, so no chunk stands alone.

## Amendments

- 2026-12-21: `isLanding()` keeps its reading of a working Ship card as landing, beside the `landing` field. Dropping it needs an edit to an existing test, and a stopped card is needs you, so the reading changes nothing you see.
