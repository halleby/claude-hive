# Old questions close when the card leaves their lane

A question or permission belongs to the lane it was asked in. When the card leaves that lane, the hive closes it as
withdrawn and says so in that lane's chat, so no stale question can hide a newer one or start a turn in the wrong lane.
A session that asks again closes its own cut-off copies. The spec keeper's question is asked whenever issues wait, and
shows first. Check holds the card while any issue waits for you, whichever batch judged it and whichever way out the
card would take. Each startup sweeps the rows stranded before this fix.

This fixes card `0a0bce69` (6 Dec): three cut-off copies of a 4 Dec developer question hid the keeper's question;
answering them ran the developer while the card sat in Check; a later batch then moved the card to Try it with an
issue still waiting, and Accept and Send back were refused. `docs/CLAUDE_TODO.md` has it as "A question cut off by a
restart is never closed".

## Outcome

**What you get:**

- A card never shows a question or permission from a lane it has left: the question closes, and that lane's chat
  says "Not answered, the card left Build:" with what was asked.
- One question per ask: a session resumed after a restart that asks again leaves no cut-off copy under the new one.
- The spec keeper's question is the one the card page and Home show whenever issues wait for you.
- Check never lets a card past an issue that waits for your answer.

**How to verify:**

- Restart the hive while the developer's question waits in Build. Let the resumed developer finish without asking
  again. When the card enters Check, the question leaves the card page and Home, and Build's chat says "Not answered,
  the card left Build:" with the question.
- Restart the hive while a question waits, and let the resumed session ask again: the card shows one question, and
  answering it reaches the session once.
- Answer a closed question from a page opened before the card moved: the hive refuses with "That question was closed
  when the card left Build.", and no turn starts.
- In Check, with a keeper question waiting, let a later batch judge only spec fixes: the card stays in Check, and the
  keeper's question lists every waiting issue.
- In Check, with an issue waiting, let a round pass with no open issue, or press Move on: the card stays in Check,
  and the keeper's question shows.
- Start the hive on a database where a question is open on a card that has left its lane: after startup the question
  is gone, with the same line in its lane's chat.

## Key decisions

- **One choke point: `HiveDb.updateCard`** (extends). A lane change closes the open items asked in the lane left, in
  the same transaction as the move, as it already clears `once_active`, `check_run` and `turn_status`. About 40 paths
  in `hive.ts` change a card's lane, so no single path can forget.
- **`pending_items.lane`** (new). The card's lane when the item opened, which `insertPending` reads from the card's row
  itself. The session's lane is wrong for exactly the item that matters: a keeper question hangs on the spec writer's
  session (lane Spec) but is asked in Check or Build.
- **A hook from `HiveDb` to `Hive`** (new). `HiveDb.onQuestionsClosed`, set once in the `Hive` constructor, runs inside
  the move's transaction with what was closed. The hive writes the chat note, ends any live waiter and emits
  `pending.updated`, since the words, the waiters and the hub live in `Hive`, not in `HiveDb`.
- **A session's own copies close only when nothing waits on them** (new). `canUseTool` closes the session's older open
  items that have no live waiter before it adds the new one. Two live questions from parallel subagents stay open, so
  no running turn is interrupted.
- **The keeper's question comes first** (diverges). `openPendingFor` returns an open keeper item before any other,
  where it returned the newest. `askWaitingIssues` no longer waits for other items: it replaces an open keeper item
  with one that holds every waiting issue. `moveAfterAnswers` waits only for keeper items.
- **Every way out of Check counts waiting issues** (extends). A judged batch (`laneAfterJudging`), a passing round
  (`laneAfterCheck`), the left-out Check (`passCheck`, `keeperOnlyCheck`) and Move on all keep the card in Check and
  ask while any issue is `waiting`. A batch's code fixes are held as `judged` until your answers.
- **Startup closes, then asks** (extends). `recoverAfterRestart` first closes every open item whose lane isn't its
  card's lane. Next, before its per-card loop, it asks the waiting issues of a Check card that has no keeper question,
  which is what the `0a0bce69` bug left behind.
- **One existing test pins the old behaviour** (breaking). `keeper.test.ts` "a card caught in Try it with a question
  still goes to Build on Change the code" answers a Check question from Try it. Under this spec that question closed
  when the card entered Try it. The test becomes "a Check question closes when the card enters Try it, and answering
  it is refused". The guards above keep a real card in Check while an issue waits, so the test moves the card through
  the database. The Try it branch of `moveAfterAnswers` goes with it, since nothing reaches it. You approved this
  change in the Spec chat on 2026-12-06. Any other existing test this breaks still needs your yes first.

## Goals

- No open question or permission outlives the lane it was asked in.
- No answer starts a turn in a lane the card has left.
- The keeper's question is never missing or hidden while issues wait.
- Check holds a card while any issue waits, on every way out.
- Questions already stranded in the live database get closed with no hand edits.

## Non-goals

- Questions in project chats.
- Showing more than one open question per card on the page.
- The manager ladder.
- Any change to the page: it already follows `pending.updated` and `card.updated`.
- Settling `waiting` issues on a card already outside Check (the `0a0bce69` row was fixed by hand). If such a card
  had an open keeper question, the startup sweep closes it, and the card still needs Park or a hand edit.

## Design

### Where an item was asked

`pending_items` gets a `lane TEXT` column through `ADDED_COLUMNS`. `insertPending` fills it from the card's row
(`INSERT … SELECT lane FROM cards WHERE id = ?`), so no caller passes it and none can pass it wrong. `PendingRow` gets
`lane`. Rows from before the column get a backfill when it arrives. A keeper item (payload has `issueIds`) takes its
card's lane when that is `build` or `check`, otherwise `check`. Any other item takes its session's lane. Only an open
row's lane is ever read.

### Closing on a lane change

In `updateCard`'s lane-change transaction, after the lane visit closes, `HiveDb` closes the card's open items whose
lane is the lane left. It sets `answer = { withdrawn: true, left: <lane> }`. If it closed any, it calls
`onQuestionsClosed(cardId, lane, closed)`. In `Hive` the hook does three things:

- It writes one hive line in the left lane's chat at the move's time, in Park's shape: "Not answered, the card left
  Build:", then each question's text, and "Permission: <tool>" for a permission. It uses `db.addEvent`, as Park does,
  since the card is no longer in that lane and `addChat` wouldn't emit anyway.
- It ends a live waiter for each closed item. The `Waiter` gets a `withdraw()` that rejects its promise, so the
  `canUseTool` call returns "The question was withdrawn." with `interrupt`, as on abort. In practice no lane change
  happens while a turn of the left lane waits on you. The case is covered so a waiter can't hang.
- It emits `pending.updated` with whatever `openPendingFor` now returns, not a bare null, since the card page sets its
  question from that event.

Park already withdraws every open item before its `updateCard` to Ideas, so the hook finds nothing and Park's own
"Not answered, the card was parked:" line stands. Delete removes the rows. Lane names come from `LANES[].name` in shared.

### A session asks again

In `canUseTool`, before `insertPending`, the hive closes the session's open items that are not keeper items and
have no entry in `waiters`, with `{ withdrawn: true }`. That is a resumed session's cut-off copy, and it gets no chat
line: the new question asks the same thing, and the old one was never answered. A keeper item is never closed this
way. It isn't a question its session asked.

### Answering a closed or left question

`answer()` already refuses an answered item with "That has already been answered." An item closed by a lane change
now gets "That question was closed when the card left Build." instead. As a second guard, an open item whose `lane`
isn't the card's lane is closed (hook and all) and refused with the same words. It runs before Chat about this, so
talking about it is refused too. Either way, no turn starts.

### The spec keeper's question

- **`openPendingFor`** orders open keeper items first, then newest first. Home, the card page, `sendMessage` and the
  lane guards all read this function, so they all show and route to the keeper's question.
- **`askWaitingIssues`** drops its `if (openPendingFor) return`. It closes any open keeper item with
  `{ withdrawn: true }`, then raises one item for every `waiting` issue, as `raiseKeeperQuestion` does today. Your
  answer to the new item covers the old one's issues, so nothing is asked twice.
- **`moveAfterAnswers`** waits while an open keeper item or a `waiting` issue remains. Another session's open item no
  longer blocks it. That item closes with the card's move, with its note.

`HiveDb` gets `openKeeperPendingFor(cardId)` for the two readers above. `refuseWhileKeeperAsks` keeps its checks.

### Check holds the card while an issue waits

One rule for every way out of Check: while any issue on the card is `waiting`, the card stays in Check and
`askWaitingIssues` asks. Your answers then move it, through `moveAfterAnswers`, as today.

- **A judged batch.** `laneAfterJudging(fates, shipAfterCheck, skip, waitingBefore)` returns `ask` when
  `waitingBefore` is true and no fate is `severe`. `afterBatchJudged` passes `true` when any issue outside this batch
  has status `waiting`. The rest of the `ask` path stands. The batch's fixes become `judged`, and the note says the card
  waits for your answer. Your answers then send the held fixes and the batch's `judged` fixes to Build in one trip.
- **A passing round.** `laneAfterCheck` takes a count of waiting issues beside `openIssues`, and returns `check` when
  the round has no bugs and either count is above 0. `landRound` then starts the keeper's batch when issues are open,
  and its end asks as above. With none open, it calls `askWaitingIssues`.
- **The left-out Check.** `laneAfterBuild` takes the same count. `passCheck` enters Check, as it does for open issues,
  and then starts the keeper's batch or asks. `keeperOnlyCheck` asks, rather than going on, when no issue is open and
  one waits.
- **Move on.** The severe branch already asks, and the as-built branch ends in a judged batch. The branch past a failed
  keeper turn and the plain branch to Try it now stay in Check and ask while an issue waits, with the note "The spec
  keeper's question waits here. Your answers move the card on."

### The startup sweep

`recoverAfterRestart` starts with `closeLeftQuestions()`. It closes every open row whose `lane` differs from its card's
lane, paused cards included, through the same hook. The cards' resumed turns then never see a stale row. Right after
it, before the per-card loop, the sweep asks `askWaitingIssues` for each Check card that isn't paused, has no `judging`,
has a `waiting` issue, and has no open keeper item. `offerCheckWayOn` then finds the keeper question open and returns,
so the card gets no false "Check hasn't started yet." line, and no Retry or Move on beside the question.

### Docs

- **CONCEPT.md, Where You Come In:** a question belongs to the lane it was asked in and closes, with a line in that
  lane's chat, when the card leaves it. Check holds a card while any issue waits.
- **ARCHITECTURE.md:** Card Moves gets rows for the close on a lane change and the refused answer, and the Check
  `ask` row says "or an earlier batch's issue still waits". Questions and Permissions and Restarts and Long Waits say
  that answers outlive their turn only within their lane, and that the startup sweep exists. The Check rows for a
  passing round, the left-out Check and Move on say the card stays and asks while an issue waits. The Data Model's
  PendingItem row gets `lane`.
- **A changelog entry** `docs/changelog/2026-12-06-old-questions-close-when-the-card-leaves.md`, and the entry in
  `docs/CLAUDE_TODO.md` goes.

## Open questions

- **Q:** Should a cut-off copy closed by a new question get a chat line too? **Default:** no. The new question asks the
  same, so a line would only repeat it.
- **Q:** Should permissions close on a lane change, as questions do? **Default:** yes. A permission is asked in a lane
  as a question is, and the brief names both.

## Alternatives considered

- **Close at each move's call site.** About 40 places, and the next new move forgets. Rejected for the choke point.
- **Infer the lane from the session.** It is wrong for keeper items, which hang on the spec writer's session but are
  asked in Check or Build.
- **Close every open item on any lane change, with no column.** In practice this behaves the same today. But the startup
  sweep and the answer guard still need each row's lane, and storing it is one migration.
- **Close a session's live questions too when it asks again.** That would interrupt a turn whose subagents ask in
  parallel.
- **Keep keeper questions open in any lane** (the review's option). It would keep the old test and the Try it branch
  of `moveAfterAnswers`. You chose to guard every way out of Check instead.
- **Guard every exit and keep keeper questions open outside Check** (the review's option). Rejected with the one
  above. A card already stranded outside Check stays a non-goal.
- **Narrow the promise to a judged batch** (the review's option). It would leave the `0a0bce69` dead end open on the
  other ways out of Check. Rejected.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk.** The lead builds the code and its tests in `db/index.ts`, `hive.ts` and
  `board/moves.ts`. These edits are one thread: the column feeds the hook, and the hook feeds the keeper's routing.
  In parallel, one subagent writes the docs from this spec: CONCEPT.md, the ARCHITECTURE.md rows and the changelog
  entry.
- **Opus 5.5 lead, Sonnet 5.5 for the docs.** The lead interprets the `(new)` hook and the `(diverges)` ordering. The
  docs transcribe settled behaviour.
