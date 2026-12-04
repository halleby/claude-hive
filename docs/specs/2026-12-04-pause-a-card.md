# Pause a card

A card in progress can only be stopped mid-turn (Stop, which leaves Retry) or deleted. Nothing sets a card aside where
it is, so that it stops using the plan and stops asking for you, and picks up later at the same point. This spec adds
**Pause** and **Resume**, lane actions on every card from Refine to Ship. Pause stops what runs on the card at once and
holds it in place: its lane, worktree, branch, sessions and any open question stay. While paused, the card starts no
turn, takes no message, leaves Home and sends no notification. Resume runs the stopped turn again in the same session,
told it was paused, the way a turn carries on after the plan's usage limit. The paused card is stored in a new
`cards.paused` column and shows as a new card state, `paused`, in a quiet grey.

## Outcome

**What you get:**

- Pause on every card from Refine to Ship, at the end of the lane bar and at the end of each Home entry. A paused card
  offers only Resume, and Delete card in its ☰.
- Pause stops the running turn at once and keeps the card where it is, with any open question. In Try it it stops the
  card's app. In Ship it takes a queued card out of the Land on main queue, and it is greyed while the card lands.
- A paused card starts nothing and takes no message or answer. It leaves Home and Home's count, and sends no
  notification. The Board, Home's In progress column and the card page show it in grey, with "Paused since 14:02".
- Resume runs the stopped turn again in the same session, and starts the app again in Try it. A card stays paused
  across a hive restart. History's times and a size's figures leave paused hours out.

**How to verify:**

- Pause a card in Build while the developer works. The turn stops, and no error line or Retry appears. The card leaves
  Home, and its tile turns grey with "Paused since …". Press Resume: the chat says "You resumed the card. The developer
  carries on.", and the card's Sessions page shows the same developer session going on.
- Pause a card in Refine whose product owner asks you something. The question stays, greyed, and the reply box is
  greyed. Resume, then answer: the product owner gets your answer.
- Pause a card in Try it while its app runs: the app stops. Resume: the app starts again.
- Press Pause on a queued card in Ship: it asks first, then the card leaves the queue and the cards behind it move up.
  While a card lands, its Pause is greyed with "It can't pause while it lands on main."
- Restart the hive with a paused card: it is still paused, and nothing of it started.

## Key decisions

- **Paused is its own column, shown as a state** (new). `cards.paused` holds the pause; the `state` column keeps
  `working` / `needs-you`. `CardState` gains `paused`, but only `CardSummary` carries it, built from the column. So
  the many `setState` and `settle` calls in `hive.ts` can't unpause a card by accident, and Resume finds the state
  underneath intact.
- **Pause remembers a turn as the limit wait does, and Resume carries it on the same way** (extends). The paused turn is
  stored in the limit wait's shape, `{ what, sessionId, started }`. Resume runs it through the code that carries a limit
  wait on (`carryOn`), with a new `"pause"` lead in `carryOnMessage`. A blind review starts again as after the limit.
- **One gate in `startTurn`** (extends). After the restart gate and before the limit gate, a turn that would start on a
  paused card becomes the card's paused turn instead. This catches every path that starts a turn without your press:
  the limit lifting, an API retry timer, a setup's end, a restart's carry-on.
- **Pause interrupts with the role's handlers off** (new). A `pausing` set, beside `stopping`, makes the turn's end
  record the outcome `paused` and its tokens, and skip the wait branch, `dropOpenPending` and `dispatchTurnEnd`. So no
  "was stopped" line, no Retry, and Stop's side effects (Review & sign off's request cleared) don't happen.
- **An open question stays, and its turn isn't run again** (extends). Its pending row stays open. After Resume, your
  answer goes to the session as a new turn, through the path a late answer takes today (`answerAsMessage`), with the
  options `carryOn()` picks: the keeper's, the amendment's or the role's. A permission is the exception: it is
  withdrawn, and Resume runs its turn again.
- **Pause and Resume are lane actions in `laneActions.ts`** (extends). A paused card offers only Resume, as a waiting
  card offers only Stop. Pause sits on the lane bar and Home entries, never next to Send. Its server guard rides in
  `refuseWhileWaiting`, so its 11 callers refuse a paused card without new code at each.
- **Pause writes no chat line** (diverges). The page draws the paused line in the chat from `CardSummary.paused`.
  Convention notes every hive step in the chat, but a stored note would become the lane's newest line and hide an error
  line's Retry, Back to Spec or Move on after Resume.
- **Paused time is left out of every figure** (extends). Pause closes the card's open needs-you span and opens a paused
  span, in a new `paused_spans` table shaped like `needs_you_spans`; Resume closes it. `history/time.ts` subtracts
  paused spans from each visit's stay. So a lane's Time, the Total and a size's expected figures leave paused hours
  out, as Claude worked and Waited for you do.

## Goals

- Set any card from Refine to Ship aside in one press, and pick it up at the same point.
- A paused card costs nothing: no turn, no app, no place in the queue.
- A paused card asks nothing of you until you resume it.

## Non-goals

- Park and Drop as CONCEPT.md describes them (back to Ideas, worktree removed).
- Pausing every card at once, or pausing by itself near the usage limit (CONCEPT.md Open question 5).
- Pausing an idea, a Done card or a project chat.
- Keeping a card's sessions past Claude Code's own clean-up of old session files.

## Design

### What is stored

`cards.paused`, JSON, null while the card isn't paused (a new nullable column; no data changes):

```ts
interface CardPause {
  since: string;                 // ISO time of the press
  turn: { what: "turn" | "review"; sessionId: string | null; started: boolean } | null;
  stopped: string | null;        // the role whose turn Pause stopped, in words: "developer", "spec keeper"
  leftQueue: boolean;            // Pause took the card out of the Land on main queue
}
```

`CardSummary` gains `paused: { since; stopped; leftQueue } | null`, and `state: "paused"` while it is set.
`CardRow.state` stays `"working" | "needs-you"`.

### Pause

`POST /api/cards/:id/pause` calls `Hive.pause()`, which answers once nothing of the card runs. It refuses with 409:

- a card in Ideas or Done, or one already paused;
- a card that moves (`moving`, `handingOff`), while Build brings in main (`starting`), and while Land on main still
  checks it (`pressing`): "The card is moving. Pause it in a moment.";
- a card that lands (`landingProjects`): "It can't pause while it lands on main.";
- a card that holds turns for the restart: "The card waits for the restart. Pause it after the restart."

Then, in this order:

1. **Write `paused` first,** with `since` now. From here, the `startTurn` gate holds any turn that would start.
2. **A wait for Claude's API becomes the paused turn.** A limit wait's `what`, `sessionId` and `started` move into
   `paused.turn`; an API wait moves in with `started: true`, and its timer is cancelled. `waiting` is cleared, and the
   hold's count follows. A landing that waits for the limit is dropped: after Resume, you press Land on main again.
3. **A queued card leaves the queue,** as Leave the queue does, without its note. `leftQueue` is set, and the project's
   other queued cards are renumbered.
4. **Running turns stop.** Each running turn of the card (its lane sessions and a blind review) goes into `pausing` and
   is interrupted. Its end writes the turn row's outcome `paused` with its tokens and marks the session not running.
   It keeps the open question's pending row open, dropping only its waiter. The wait branch and the role's handler are
   skipped, and so are the session's queued follow-ups, which run after the resumed turn ends. `paused.turn` becomes
   `{ what, sessionId, started: true }`, and `stopped` the role's words. A turn that waited on a question leaves
   `paused.turn` null: your answer after Resume restarts it, with the options `carryOn()` picks (the keeper's, the
   amendment's or the role's), never plain `turnOptions(role)`. A turn that waited on a permission becomes
   `paused.turn` with `started: true`, and its permission row is withdrawn, so Resume runs it again: an answered
   permission with no waiter starts no turn.
5. **The app and the card's ports.** In Try it the run-once and the servers stop as at the hive's exit: `onceActive`
   and `appStopped` stay as they were. In Build, Check and Try it, the card's ports are swept with
   `this.ports.stopListeners()` called directly, as `deleteCardNow()` does, without `stopCardServers()`'s chat note.
   A developer or tester may have started a server.
6. **`emitCard`.** The card's summary now says `paused`. `forYou()` leaves it out, so the Notifier withdraws its
   notification and sends no new one.

A **setup** that runs in the background is left to finish (see Open questions). Whatever turn its end would start, such
as Build's developer, meets the `startTurn` gate and becomes the paused turn. Its end may also start the app
(`endSetup()` in Try it, as `moveToTryIt()` does), so `startApp()` starts nothing while `paused` is set: no server and
no run-once. Resume's step 2 starts the app.

### While paused

- **The gate.** `startTurn` holds a non-background turn on a paused card: it becomes `paused.turn` with `started:
  false`, and its message is already the session's `lastMessage`. `review()` holds a blind review the same way, before
  its session exists (`what: "review"`, `sessionId: null`). For the hive's own starts, such as an amendment's end that
  was in flight as Pause landed, `review()` checks `paused` before `refuseWhileWaiting()` and holds the review there. A
  paused card holds one turn at most. The refusals below close every path to a second one, and a second is logged and
  dropped.
- **Refusals.** A new `refuseWhilePaused(card)` throws 409 "The card is paused. Resume it first.". `refuseWhileWaiting`
  calls it first, so sending a message, Retry, Sign off, Back to Spec, Back to Build, Move on, Accept, Back to Try it
  and Land on main are refused. The Review and Review & sign off presses are refused in their route handlers, before
  `review()` is reached, so `review()`'s hold serves only the hive's own starts. It is also called by `answer()` (Chat about this included), Good and Keep,
  Keep it after all, picking a version, a drag, Prepare it again, the app's Start, Restart and Run again, Send back
  and its Edit, the route's switches and comments. Delete, the app's Stop, How to verify ticks and every read still
  work.
- **Nothing carries it on.** `carryOnAll` finds no limit wait on it, its API timer is gone, and it holds no ticket.
- **Home and notifications.** `waitsForYou()` returns false for a paused card, so it isn't an entry and doesn't count.
  The phone's status line counts it in neither "working" nor "needs you".
- **Time.** `HiveDb.updateCard` closes the open needs-you span when a patch sets `paused`, and opens none while it is
  set. In the same update it opens a row in `paused_spans` (id, card_id, visit_id, from_at, to_at), as it opens a
  needs-you span; a patch that clears `paused` closes it. `deleteCards` removes a card's paused spans, and
  `HiveDb.pausedSpansFor(card)` reads them. `visitTimes()` subtracts the union of the card's paused spans, clipped to
  the visit's window, from the visit's stay, with an open span ending at `now`. Worked and waited need no change: a
  paused card has no turn and no needs-you span. `cardTime()` and `expectedFigures()` read the stay, so the Total and a
  size's median card leave paused hours out too. A visit from before this card has no paused spans and keeps its stay.

### Resume

`POST /api/cards/:id/resume` calls `Hive.resume()`, which answers with the card's summary. It refuses with 409 a card
that isn't paused. Then:

1. **Clear `paused`.** The same update closes the paused span. When the card's state underneath is `needs-you`, it
   also opens a needs-you span and restarts `waitingSince`, so the card comes back to Home as a new wait.
2. **The app.** In Try it, unless you stopped the app, `startApp(card, { once: card.onceActive })` runs, the same call
   `recoverAfterRestart` makes: the servers start, and the run-once runs again only if it waited or ran when paused.
3. **The paused turn carries on.** The part of `carryOn` that runs a stored wait's turn is split out, and both limit
   waits and Resume call it. A turn that ran gets `carryOnMessage(card, session, "pause")`: "Your last turn stopped when
   the person paused the card." and the role's carry-on words, or "Carry on where you stopped." for a role with none,
   such as the product owner. A turn that never started gets its stored message. A review starts again, keeping a
   Review & sign off request. The chat gets "You resumed the card. The <role> carries on.", and the turn's label in
   the Sessions feed reads "Resumed after a pause".
4. **No paused turn:** `settle()` puts the card back to `needs-you`.

The usual gates still apply. While the limit holds, a hands-off turn waits for it. While the restart gate is up, the
turn is held for the restart.

**How long a pause holds.** Resume, Retry and Back to Spec resume the card's sessions, so a pause holds only as long as
Claude Code keeps the card's session files: by default 30 days, set by Claude Code's `cleanupPeriodDays`. A card paused
longer may find its sessions gone, and its resumed turn fails. The hive doesn't warn about this or copy the files;
CONCEPT.md says it where it describes Pause.

### Restarts

`paused` is stored, so a paused card stays paused, and its open paused span keeps counting. `recoverAfterRestart` passes it by in every sweep, as it passes a
waiting or held card: no cut-off line, no Spec auto sign-off, no Build or Check way-on line, no app start. A session
left marked running on a paused card (the hive stopped between Pause and the turn's end) isn't resumed. It becomes
`paused.turn` with `started: true` when the card has none.

### The page

The approved mockup's look, in tokens:

- **Tokens.** `--color-paused`, `--color-paused-bg` and `--color-paused-text` are role names that point at the neutral
  ones (`--color-neutral*`), never a lamp and never the violet `--st-paused`, which means versions.
  `[data-state="paused"]` in `global.css` maps them as the other states are mapped. `BadgeTone` gains `paused`.
- **Icons.** `icons.json` gains `badges.paused` and `laneActions.pause` (the set's `pause`), and `laneActions.resume`
  (`play`). No new SVG.
- **Lane actions.** `LaneActionId` gains `pause` and `resume`, added to every lane from Refine to Ship.
  `LaneActionInput.paused` makes `laneActions()` offer Resume alone, as the primary action. Otherwise Pause is offered,
  quiet, greyed with "It can't pause while it lands on main." while the card lands. On a queued card it asks first
  through `confirm`: "Pause takes the card out of the Land on main queue. After Resume, press Land on main again." A
  card that waits for Claude's API offers Stop and Pause.
- **Card page.** The lane bar ends with Pause. So a bar that had nothing to show before now shows Pause: in Spec
  before the spec is written, the bar holds Stop, Retry, Pause and Resume, and DESIGN-PRINCIPLES.md says so; in Build
  while a question waits, it holds Pause alone. Paused, it shows "Paused since 14:02 ·", then the first that holds:
  "Its question asks you again when you resume.", "Its app is stopped. Resume starts it again." (Try it, not stopped by
  you), "It left the Land on main queue.", or "Nothing runs until you resume.". Resume goes beside it. Next to Send, and
  next to Send back, Resume shows and Pause never does. The chat draws a Hive line from `paused`: "You paused the card
  at 14:02." and, where it applies, "The developer's turn stopped. Resume runs it again in the same session.", "Its app
  stopped." or "It left the Land on main queue, and the cards behind it moved up." An open question stays, quiet, with
  its options greyed and "The question waits until you resume the card." The reply box is greyed with "Resume the card
  to reply", Send back's with "Resume the card to send feedback", and the app's Start with "Resume the card to start
  its app". The coupon track's stub shows the paused state (below).
- **The time.** Every place that shows `since` words it as `resetWords()` in `packages/shared/src/usageLimit.ts`
  words a reset: "14:02" today, "Sat 6 Dec 14:02" on another day. The examples here use today's form.
- **Tiles, mini tiles and Home.** A paused card draws its state in every Card state style: the pause icon, the word
  "Paused", in the paused tone. On the coupon track, its own stub is the plain current outline on the page's ground,
  with the pause icon in secondary ink, and says "Build, paused". Its title steps back to secondary ink, and a line
  "Paused since 14:02" (time in mono) sits under the track. Board tiles have no Pause button. The Board's summary ends
  with "· 2 paused" while any shown card is paused. Home's In progress column keeps paused cards as mini tiles.
- **Phone.** Home's By status gets a Paused section after Working, only while a card is paused, and Working no longer
  lists paused cards.

### Docs

CONCEPT.md: Pause and Resume in the Lane Actions table and bullets, a short Pause concept under Key Concepts (with how
long a pause holds), the pause icon in the Board's list, a line in Hands Off, and paused hours left out of History's
times. ARCHITECTURE.md: the `paused` column and the `paused_spans` table, the Card Moves rows, the two routes, the
`startTurn` gate, Restarts, and paused time under Time Worked and Waited. PRODUCT.md: one line under
Capabilities. DESIGN-PRINCIPLES.md and DESIGN.md: the paused state, its icon and its grey. A changelog entry,
`pause-a-card`. CONCEPT.md's Park, which the code doesn't have, stays as it is.

## Open questions

- **Q:** Should Pause also stop a setup that runs in the background? **Default:** no. It runs at most 10 minutes on
  Sonnet and asks nothing. Stopped half way, an install leaves a broken worktree, and Resume would have to run the
  whole setup again.
- **Q:** Should History list each pause, with its times? **Default:** no. History's times leave paused hours out
  through `paused_spans`, and no reader needs each pause listed yet.
- **Q:** Should a card that holds turns for the restart take Pause? **Default:** no, it's refused until the restart.
  The window is short, and held rows would need a second owner.
- **Q:** Should a resumed card go to the end of Home's order, as a new wait? **Default:** yes. The paused hours
  weren't a wait for you.

## Alternatives considered

- **Held turns (`held_turns`) with a `why` column.** Every reader of those rows (the restart panel, the summary's
  "Waits for the restart", Stop, the startup carry-on) would need to tell the two apart. Rejected.
- **A `pause` kind of `Card.waiting`.** A waiting card is ▶ working and offers only Stop, and `carryOnAll` and the
  limit's count read it. Rejected.
- **`paused` in the `state` column.** Every `setState` and `settle` would need a guard, or a turn's end would unpause
  the card. Rejected.
- **Stop plus a flag.** Stop's handlers write error lines and clear Review & sign off. Rejected.
- **Paused hours counted in Time and a size's stay.** Only the spec's words would change, but one long pause would
  skew a size's median. Rejected by you for recording and subtracting.
- **Record pauses now, subtract later.** Leaves the size figures skewed until a later card. Rejected by you.
- **Warn before a paused card's sessions expire.** Rejected by you: say the limit in the docs instead.
- **Copy a paused card's session files beside `hive.db`.** Rejected by you: say the limit in the docs instead.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead first settles the shared types (`CardSummary.paused`, `CardState`,
  `LaneActionId`, `LaneActionInput.paused` and `laneActions()`), then builds the backend: `hive.ts` (pause, resume,
  the gate, the `pausing` end, recovery), `db/index.ts` (column, `paused_spans`), `history/time.ts`, the two routes,
  `forYou.ts` and the Notifier's count, with their tests.
- **In parallel once the types exist:** one subagent builds the page (`cardBadge.ts`, `CardTile`, `MiniTile`,
  `LaneSteps`, `LaneBar`, `ChatLog`, `PendingCard`, `TryItFeedback`, `TryItPanel`, `ForYouEntry`, `PhoneHome`,
  `pages/Card.tsx`, `pages/Board.tsx`, `ui/Badge`, `tokens.css`, `global.css`, `icons.json`); another writes the docs
  and the changelog entry from this spec.
- **Opus 5.5 lead, Sonnet 5.5 for the page, Haiku 5.5 for the docs.** The backend carries the `(new)` and
  `(diverges)` decisions; the page follows the settled types and the mockup's look; the docs only transcribe, and the
  lead reads their diff.

## Amendments

- 2026-12-04: The Card page bullet now says the lane bar shows Pause where it showed nothing before: in Spec before the spec is written (with Stop, Retry and Resume), and in Build while a question waits. DESIGN-PRINCIPLES.md said Spec's early bar held only Stop and Retry, which contradicted "the lane bar ends with Pause".
