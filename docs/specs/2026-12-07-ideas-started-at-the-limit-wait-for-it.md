# Ideas started at the limit wait for it

Today a card that enters Refine, Mockup or Spec while the plan's usage limit holds runs its first turn anyway. The turn
fails at once. The card then shows on Home as stuck, with no brief and "Good · on to Mockup" as its main button. This
spec makes every turn the hive starts by itself in a talk lane wait for the limit, as a hands-off turn does. It also
greys Good in Refine until a brief exists. The worktree's setup keeps today's limit path, with a plainer note. The change
reuses the existing limit hold, its wait, its carry-on and its notification. A turn's stored `origin` decides which talk
turns wait: `hive` waits, `you` doesn't.

## Outcome

**What you get:**

- An idea you start while the limit holds goes into Refine and waits: ▶ working, off Home, with "Waiting for the limit ·
  resets 15:50", and only Stop and Pause. The brief arrives by itself when the limit lifts.
- The same holds for Mockup's and Spec's first turn, for Back to Spec's revision turn, and for a first turn that hits
  the limit while it runs.
- A setup that hits the limit says it runs again by itself when the limit lifts, and does so, as today.
- In Refine, both Good buttons stay greyed until a brief exists: "Good needs a brief: the product owner hasn't written
  one yet." The card page, Home and the server use the same words.

**How to verify:**

- While the header shows a hit limit, start an idea. The card is in Refine, ▶ working, not on Home. Its tile and chat
  say "Waiting for the limit · resets …". The lane bar offers only Stop and Pause.
- Press Retry all in the header. The product owner's first turn runs, and the brief arrives.
- In the same state, the card's chat says the worktree's setup hit the limit and runs again when it lifts. After Retry
  all, "The worktree is set up." follows.
- Stop the waiting product owner. The chat says "The product owner was stopped." with Retry. Both Good buttons are greyed
  with "Good needs a brief: the product owner hasn't written one yet." on the card page and on Home.
- Instead of Retry, type a reply and send it. The product owner's answer shows it got the idea as well as your reply.
- On a card whose brief exists, write a reply while the limit holds. The reply still ends with the plain limit line and
  Retry, as today.

## Key decisions

- **What waits: a talk-lane turn the hive starts** (extends). `waitsOnApi(card, session, origin)` gets a third argument:
  the turn's origin. A product owner's or designer's turn with origin `hive` waits. So does a spec writer's, outside an
  open amendment, whose own rule stays. Turns with origin `you` stay chat replies. This revisits the default in
  `docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md` ("the spec writer's first draft included … no"). Its
  reason was that a turn starting hours after your message would talk over you. An opening turn follows no message of
  yours.
- **Reuse the hands-off wait whole** (reuses). The gate in `startTurn`, `waitOrStop`, `holdBack`, `carryOnAll`,
  `stopWaiting` and the Usage limit notification already do everything. So a passing API failure in these turns is also
  tried again after 30 s, 2 min and 5 min.
- **The stored message keeps its origin** (extends). A new column `sessions.last_origin` is written with `lastMessage`
  in `startTurn`, and `lastOrigin()` reads it before the last turn row. A turn that never started has no turn row, so
  `lastOrigin()` would otherwise return the session's earlier turn. For Back to Spec, that earlier turn can be `you`. The
  origin outlives the wait, so Retry, the carry-on and Resume all start the held turn as `hive`.
- **Talk roles carry on with "Carry on where you stopped."** (extends). `carryOnMessage` gives the three talk roles the
  words it already gives every role after a pause, for `limit` and `api` too.
- **Stopping a waiting talk turn leaves Retry** (new). A stopped talk turn writes no line today: you reply to carry on.
  An opening turn that never ran has nothing to reply to, so `stopWaiting` writes "The <role> was stopped." with Retry.
- **A reply after Stop joins the stored message** (extends). While the session has no turn row, `deliver()` sends your
  message behind the stored message as one turn. It already joins a message this way to a pending retry. Without it,
  your reply would replace the idea or the brief, and start a session without them. Back to Spec's revision session
  already has turn rows, so a reply after Stop there goes out with your words alone, as today. Retry still sends its
  reason.
- **The setup keeps today's limit path** (reuses). A setup that hits the limit fails, and runs again when the limit
  lifts (`docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md`). Only its note changes: it says the setup
  runs again by itself. The brief's assumption that setup is held back is dropped (decided 2026-12-07).
- **Good needs a brief** (new). Shared `laneActions` gets a `hasBrief` input and greys `good` and `skip-mockup` without
  one. `Hive.good()` refuses with the same words, so Home, the card page and the server agree.

## Goals

- A card started or moved on while the limit holds waits for it, then carries on by itself.
- Home never shows a Refine card with no brief as ready to move on.

## Non-goals

- Replies to your messages, your answers, Chat about this and a Retry of a turn you started. They keep the plain line,
  Retry and the retry on lift.
- Project chats.
- Pacing the hive before a limit is hit (CONCEPT.md, Open question 5).
- Refusing Start while the limit holds. The card still enters Refine and gets its worktree.
- A talk turn cut off by a restart. It still says "The last reply was cut off … Send a message to carry on."
- Holding the worktree's setup back while the limit holds.

## Design

### Which talk-lane turns wait

| Turn | Origin | Waits for the limit |
| --- | --- | --- |
| Refine's first turn (`enterRefine`), Mockup's (`good` → designer), Spec's (`enterSpec`) | hive | yes |
| Back to Spec's revision turn (a blocked plan or build, a severe verdict, a plan that waits) | hive | yes |
| Retry, carry-on or Resume of one of these | hive (kept) | yes |
| Your message, your answer as a new turn, Chat about this, Retry of one of these | you | no: plain line, Retry, retry on lift |
| Amendment, review apply, spec keeper | hive | yes, as today |

`waitsOnApi` keeps its current rules and adds this one clause before them:

```ts
if (origin === "hive" && this.saysStatus(session.role) && !(session.role === LANE_ROLE.spec && this.amending(card))) {
  return true;
}
```

The clause only ever returns true. During an amendment, the spec writer's turn falls through to the current rules
(`judging`, an amendment not taken over, `reviewApplying`), so a keeper batch, a review apply and an amendment turn wait
as today.

`saysStatus` is true for the three talk roles only. Two callers pass the origin. The `startTurn` gate passes
`options.origin ?? "hive"`. The turn's end handler passes the same value from its closure. The Stop and Park sweeps keep
calling without it. A limit wait has no running turn to sweep, and their else branch already ends an API wait on that
session.

### What the card shows

Nothing new on the page. `holdBack` and `waitOrStop` already set `Card.waiting`, `state: "working"` and the Hive line
"The 5-hour limit holds, so the product owner doesn't start yet. It starts by itself at 15:50." A working card has no
Home entry. `laneActions` already filters a waiting card to Stop and Pause, and Refine, Mockup and Spec all list Stop.
A message to the card is refused with "The card waits for the 5-hour limit. Stop it first."

The notification also needs no change. An opening turn that hits the limit calls `hold.hit()` with the default notice
`offer`, since no Stuck notification told you. A held-back one calls `hold.cardWaits()`.

### Carrying on

`startTurn` stores the turn's origin in `sessions.last_origin` on the line that stores `lastMessage` ("Stored first"),
before any gate. `lastOrigin(sessionId)` returns `session.lastOrigin`, then the last turn row's origin, then `hive`. So
every path that runs a stored message again picks up the origin it was stored with: `carryOn` through `runStoredTurn`,
Resume, `retryOnLift()` and `retry()`. `holdForPause`, which puts back the earlier `lastMessage` when it drops a second
turn, puts back its origin too. The column is a nullable TEXT added through the database's column list; an older row
reads as null and falls back to the turn row, as today.

A turn that ran and hit the limit resumes its session with "Your last turn stopped at the plan's usage limit. Carry on
where you stopped." A turn that never ran gets its stored message.

### Stop and Pause

`stopWaiting` ends the wait and calls `dispatchTurnEnd` as now. For a talk role outside an amendment, a review apply or
the keeper, it then writes `addError(cardId, lane, "The <role> was stopped.", ["retry"])`. `retry()` sends
`lastMessage` with the origin stored beside it, `hive` for these turns, even after Back to Spec. While the hold stands,
Retry waits again. The same holds for the Retry line `runStoredTurn` writes when a turn "couldn't carry on". Pause and
Resume need no change beyond the stored origin.

**A reply instead of Retry.** On a waiting card, a message is still refused with "The card waits for the 5-hour limit.
Stop it first." After Stop, while the session has no turn row, `deliver()` doesn't start a turn with your words alone.
It sends the stored message, then `heldMessageLine` and your words, as one turn with origin `you`, the way it joins a
message to a pending retry today. That turn is a reply: at the limit it ends with the plain line and Retry, and its
retry on lift sends the joined message. Once the session has a turn row, `deliver()` works as today. This covers a
lane's first turn only: after Stop on a held-back Back to Spec turn, a reply goes out without Back to Spec's reason.

### The worktree's setup

No new path. A setup that hits the limit still fails, sets the hold with `notice: "none"`, and stamps `retryOnLift`. In
`SETUP_RETRY_LANES` the setup's limit note becomes "The worktree's setup hit the 5-hour limit. It runs again by itself
when the limit lifts." It replaces "The worktree's setup didn't finish: … The developer installs what it needs
itself." The run on lift then writes "The worktree is set up." as any setup does. In Build, where the retry isn't kept,
the note stays as today.

### Good needs a brief

- **Shared.** `LaneActionInput.hasBrief?: boolean`. A missing value reads as true, so a caller that doesn't know never
  greys Good. `rule()` for `good` and `skip-mockup` returns `busyReason(input, "product owner") ?? (input.hasBrief ===
  false ? NO_BRIEF : null)`. `NO_BRIEF` is the exported string "Good needs a brief: the product owner hasn't written one
  yet."
- **The callers.** The card page's `laneActionsFor` passes `hasBrief: detail.brief !== null`. `Hive.forYou()` passes
  `!!card.brief`. A greyed main action drops off Home's collapsed row, so a stuck Refine card shows no main button there.
- **The server.** `Hive.good()` refuses a Refine card with no brief with 409 and `NO_BRIEF`. The check comes after the
  pending and running checks, in the page's order. Mockup's Keep and Don't keep are unchanged.

### Docs

CONCEPT.md gets three changes. "The plan's usage limit" lists a talk lane's first turn and Back to Spec's turn among the
turns that wait. "Chats aren't hands-off" narrows to replies. Refine's lane actions get Good's
new reason. ARCHITECTURE.md updates `waitsOnApi`'s list, the "talk or setup turn that hits the limit" bullet and the
Card Moves rows. A changelog entry `docs/changelog/2026-12-07-talk-lanes-first-turn-waits-for-the-limit.md` cites both
earlier specs.

### Existing tests

Some existing tests break by design, and the person agreed to change them (2026-12-07). `usageLimit.test.ts`'s
`poHit()` makes the opening turn hit the limit, which now waits. Its tests of the plain line and the retry on lift move
the hit to a reply turn. Tests that press Good in Refine without a brief write one first. No assertion is removed or
weakened, and the planner lists each changed test.

## Open questions

- **Q:** Should a passing API failure in these turns also be tried again 3 times? **Default:** yes. It comes free with
  the hands-off path, and a fourth failure still ends with the role's line and Retry.

## Alternatives considered

- **An `opening: true` turn option.** The carry-on and the end handler would need it stored. Every turn row already has
  an `origin`, so the origin is used.
- **"Waits while the lane's work is missing"** (no brief, no mockup, no spec text). This would also hold back your own
  replies before the brief exists, which the brief keeps as they are.
- **Holding the setup back while the limit holds** (the brief's assumption, as first drafted). Set up again and Prepare
  it again would stop Try it's app until the limit lifts, and it took five new paths. Dropped by the person on
  2026-12-07.
- **Holding back only a card's first setup.** Rejected with the hold-back above: the setup's retry on lift already
  covers it.
- **A `waiting` setup status.** It would spread through the shared `SetupReport` type, Build's wait, Stop and Try it's
  panel. The setup's pending retry already carries the run on lift.
- **A message joins the waiting card's stored message without Stop,** as the restart gate's held turn does. Rejected by
  the person for the join after Stop.
- **Closing the reply box until Retry has run the first turn.** Rejected by the person for the join after Stop.
- **The origin on the limit wait and `paused.turn`** (this spec's first draft). The origin ended with the wait, so a
  Retry after Stop started Back to Spec's turn as `you`. The session column outlives the wait.
- **Refusing Start while the limit holds.** The brief keeps Start as it is. The card gets its worktree and waits in
  Refine.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead builds the wait rules in `packages/backend/src/hive.ts` and
  `db/index.ts`: `waitsOnApi`, the `last_origin` column, the Stop line, the reply's join after Stop, the setup's note,
  and `good()`'s guard with `forYou`'s input. It also writes the backend tests.
- **In parallel,** one subagent adds `hasBrief` and `NO_BRIEF` to `packages/shared/src/laneActions.ts` and passes it in
  `packages/frontend/src/components/laneActions.ts`, with their tests. The settled input is the field name and the
  string above.
- **Last,** one subagent updates `docs/CONCEPT.md`, `docs/ARCHITECTURE.md` and the changelog entry from the finished
  diff.
- **Opus 5.5 lead, Sonnet 5.5 for the lane-action chunk, Haiku 5.5 for the docs.** The wait rules touch the pause, the
  Stop and the limit paths together. The lane-action chunk transcribes a settled rule.

## Amendments

- 2026-12-07: The reply join after Stop covers a lane's first turn only, not Back to Spec's revision turn. That session already has turn rows, and Retry still sends its reason.
- 2026-12-07: The `waitsOnApi` snippet now returns only true and lets an amending spec writer fall through to the current rules. The old snippet contradicted the table's "Amendment, review apply, spec keeper: yes, as today".
