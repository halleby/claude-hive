# Way out for stopped cards

A card that hits a severe verdict, a failed turn or Check's round limit shows only an error line, in the needs-you
colour. CONCEPT.md promises a ■ stopped state and four ways out of a severe issue: redesign → Spec, rethink → Refine,
narrow the scope, drop it. Only Back to Spec, Retry and Move on exist, and Drop is in no move, table or line of code.
This card makes ■ stopped a state the page shows, read from the lane's newest chat line and never stored. It adds
three moves out of a severe verdict: **Back to Refine**, **Narrow the scope** and **Drop**. The spec keeper's
recommended way out comes first. Drop is also a card control in the card's ⋯, from Refine through Ship. It moves the
card to Done, marked Dropped, and a sweep deletes its branches after 30 days.

## Outcome

**What you get:**

- A card whose lane's newest chat line is an error shows Stopped, the red lamp and the octagon, on its tile, its Home
  entry and its coupon track. It no longer shows Needs you.
- A severe verdict in Build or Check offers Back to Spec, Back to Refine, Narrow the scope and Drop. The keeper's
  recommended way out comes first, as the main button, with "(Recommended)" in its label.
- Back to Refine reopens the brief with the same product owner. The worktree, the branch and the spec stay. The same
  spec writer then revises the spec.
- Drop, in the card's ⋯ from Refine through Ship, moves the card to Done as Dropped, with its history. The worktree
  goes. The branches stay 30 days, then go.

**How to verify:**

- Press Stop while a developer works. Its tile, Home entry and track stub show Stopped in red. Press Retry: the card
  shows Working again.
- A plan that has to wait for code still shows Needs you, in amber.
- Get a severe verdict in Check. The line's first button is the keeper's way out with "(Recommended)". The other ways
  follow in this order: Move on, Back to Spec, Back to Refine, Narrow the scope, Drop.
- Press Back to Refine. The card is in Refine, and the product owner's next message names the finding. Say
  Good · skip to Spec. The spec writer edits the same spec file, and Sign off stays greyed until a new review.
- Press Narrow the scope, type "Leave out the CSV export", and send. The card is in Spec with your words as your
  message, and the spec needs a new review.
- Drop a card in Build that an idea waits for. The question names the idea. After the confirm the card is in Done as
  "Dropped from Build", its folder is gone, `git branch` still lists its branch, and the idea is gone.
- Set a Dropped card's drop time 31 days back and restart the hive. Its branch is gone, and its page says so.

## The result

- **What:** A ■ stopped card state, the ways out of a severe verdict (Back to Refine, Narrow the scope, Drop), and
  the docs for each move.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **Stopped is read, never stored** (extends). `CardState` gains `stopped`, as it gained `paused`: `cardSummary()`
  sets it, and `CardRow.state` stays `working | needs-you`. One shared function, `stoppedBy(lastChat)` in
  `packages/shared/src/laneActions.ts`, decides it for the server and the card page, as `laneActions` does. Paused
  wins over working, working over stopped, and stopped over needs you.
- **A plan's wait line isn't stopped** (diverges). The brief says every error line stops a card. A wait line is an
  error line with a `wait` field, and DESIGN-PRINCIPLES draws it as a needs-you tint, never a lamp. Nothing failed
  there: the card waits for code. `stoppedBy` leaves it out.
- **The keeper names a way out** (new). A `severe` judgment carries `wayOut`: `spec`, `refine`, `narrow` or `drop`.
  The severe line stores it as `recommended`, and `laneActions` puts that action first, primary, with
  `RECOMMENDED_SUFFIX`. This is the pattern of Refine's recommended Good.
- **Back to Refine and Narrow the scope extend Back to Spec** (extends). All three share one leave step in `Hive`:
  stop the card's servers, abort an unfinished merge, commit partial work, settle open issues, reset the review. They
  differ only in the lane and the message. Narrow the scope is Back to Spec with your words in it.
- **Spec resumes its writer** (extends). `enterSpec` on a card that already has a spec writer and a spec resumes that
  session with a revision message. It doesn't start a new writer. So Back to Refine keeps the spec and its reasoning.
- **Drop reuses Park's wind-down and Delete's chain** (reuses). Drop stops the card as Park's steps 1–3 do, and takes
  `deletedWith(...).goes` as Delete does, with the same `also` check. Park and Drop share one extracted wind-down.
- **Done no longer always means landed** (diverges). Code reads `lane === "done"` as "on main" in the backend, the
  page and shared `waits.ts`. A Dropped card carries `cards.dropped`, and every such reader checks it (see "Readers
  that take Done as on main"). Drop also takes every wait on the card away, so no idea can read a Dropped card as on
  main.
- **A branch sweep** (new). `sweepDroppedBranches()` runs at startup and every 6 hours. It deletes the branches of each
  card dropped `DROP_KEEP_DAYS` (30) days ago or more, then marks them gone. The hive has no other timed git cleanup.

## Goals

- Show a card that stopped as Stopped, apart from a card that only waits for your reply.
- Give a severe verdict the four ways out CONCEPT.md names, with the keeper's pick first.
- Make Drop a real move, with stored data, a place in Done and a timed branch cleanup.
- Bring `card-moves.md`, `data-model.md`, `lane-actions.md`, `api.md`, `git.md` and CONCEPT.md in line, and drop
  their "until ■ stopped exists" rows.

## Non-goals

- A waiting item for a missing or blocked report. Home's "stuck" entry with See why lists it since 2026-11-27.
- Back to Refine and Narrow the scope on a failed turn or a blocked report. Those keep Retry and Back to Spec.
- Drop of an idea or a Done card. Delete covers those.
- What makes the spec keeper call an issue severe.
- Check's round limit and the loop guard. A repeat stays a question. The round-limit line turns Stopped only because
  it is an error line.
- The manager.

## Design

### The stopped state

`stoppedBy(last: ChatItem | null | undefined): boolean` is true when `last` is an error line without `wait`.
`cardSummary()` reads `stopped` when the card isn't paused, its stored state is `needs-you`, its lane is Refine
through Ship, it has no open question or permission, and `stoppedBy` holds for the line Home's `whatItWants` reads:
the last line of the current lane's chat in this visit.

- **An open question wins.** `whatItWants` puts an open question or permission before an error line, and
  DESIGN-PRINCIPLES makes the question the one lit thing. A session can ask while the newest line is still an error,
  for example after Retry. So `cardSummary()`, `HiveDb.stoppedCards()` and the card page's `stubState` all read the
  card as Needs you while a question or permission is open.
- **A limit line reads Stopped.** A Refine, Mockup or Spec reply, a setup or a turn that hits the plan's limit ends
  with an error line and Retry (`plainLimitLine`). That card shows Stopped, though its `retryOnLift` runs it again by
  itself when the limit lifts. You chose this: every error line but a plan's wait reads Stopped. A hands-off turn that
  waits for the limit writes no error line, so it stays ▶ working.

- **One read per card, not per tile.** `summaryOf` reads one card's line with `HiveDb.lastChatItem`. `board()` gets
  every stopped card in one query, a new `HiveDb.stoppedCards(): Set<string>`, and never calls `chatFor` per card.
- **The state follows the line.** `addError` and `addNote` emit `card.updated` when the new line is in the card's
  current lane and the card isn't working. So a tile turns red when an error lands, and back to amber when a note
  follows.
- **Home and the counts read it as waiting for you.** `waitsForYou` reads the stored state, so Home's list, its count
  and the Stuck notification don't change. On the page every check that means "waits for you" accepts `stopped` too:
  `cardBadge` (tone `stopped`, word "Stopped"), `stubStateOf`, `boardPlacement`, `LaneBar`'s state line, and the
  phone's Needs you section. `ForYouEntry` stops hard-coding `needs-you` and reads `card.state`.
- **The card page doesn't wait for the server.** `stubState` in `pages/Card.tsx` runs `stoppedBy` on the live
  `lastChat`, and only while `detail.pending` is null. `StubState` in `LaneSteps.tsx` gains `stopped`, with `badges.stopped` and "Stopped".
  `LaneSteps.module.css` already styles `[data-state="stopped"]`.

### The keeper's way out

- `IssueJudgment` gains `wayOut: "spec" | "refine" | "narrow" | "drop" | null`, null for every level but `severe`.
- The report schema in `spec/reports.ts` gains the field, and `roles/spec-keeper.md` says what each one means:
  - `spec`: redesign; the spec is wrong.
  - `refine`: rethink; the brief is wrong.
  - `narrow`: cut a part that can't work, and keep the rest.
  - `drop`: the idea itself doesn't hold.
- A severe judgment with no valid `wayOut` reads as `spec`, today's only way.
- The error line's type in `ChatItem` gains `recommended?: ErrorAction`, stored in the `error` event's data.
- `afterBatchJudged` (Check) writes `["back-to-spec", "back-to-refine", "narrow", "drop", "move-on"]`.
  `afterBlockingJudged`'s `stop` case (Build) writes the same list without Move on. Both set `recommended` from the
  severe issue's `wayOut`.
- The line's words keep the finding and the recommendation. They end with one sentence per way: "Back to Spec
  revises the spec. Back to Refine reopens the brief. Narrow the scope cuts what you name. Drop ends the card." Check's
  line adds Move on's sentence as today.

### Lane actions

- `LaneActionId` and `ErrorAction` gain `back-to-refine`, `narrow` and `drop`. Their labels are "Back to Refine",
  "Narrow the scope" and "Drop".
- `LANE_ACTIONS.build` becomes `retry, back-to-spec, back-to-refine, narrow, drop, stop, pause, resume`.
  `LANE_ACTIONS.check` becomes `retry, back-to-build, move-on, back-to-spec, back-to-refine, narrow, drop, stop,
  pause, resume`.
- All three are offered only on the lane's newest line that lists them, as `park` is.
- `laneActions` moves the line's `recommended` action to the front. It draws that action primary, with
  `RECOMMENDED_SUFFIX`, and no other action is primary.
- Drop asks first with `dropQuestion` (shared `park.ts`'s sibling, `drop.ts`), as Park asks with `parkQuestion`.
- Narrow the scope opens a box in the confirm row's place: a `TextBox` labelled "What to cut", a primary "Narrow the
  scope" and Cancel. Send is greyed while the box is empty.
- Icons: `laneActions.back-to-refine` and `laneActions.drop` map to `undo-2`, and `laneActions.narrow` to
  `list-minus`. `cardControls.drop` and `badges.dropped` map to a new `archive-x` SVG from the icon set, exported as
  `icons/README.md` says.
- Home's entries offer Back to Refine. They leave out Narrow the scope, which needs words, and Drop, whose question
  lists the ideas that go, as Send back is left out today. `ENTRY_ACTIONS` gains `back-to-refine` only.

### Back to Refine

`POST /api/cards/:id/back-to-refine`, in Build or Check, only while the lane's newest line offers it.

1. The shared leave step runs. Every unsettled issue is `settled`, and the keeper's open question is withdrawn.
2. One transaction moves the card to Refine as `needs-you`. It clears `reviewedSpecHash`, `reviewApplying`,
   `signoffAfterReview`, `shipAfterCheck` and `judging`, as Back to Spec does. The worktree, the branch, `specPath`,
   `mockup`, `setup`, `route` and `size` stay.
3. The product owner's session resumes, origin `hive`. Its message names the severe finding, the settled issues and
   the spec's path. It asks the product owner to revise the brief with the person. It says the spec stays and the
   spec writer revises it after Good.

In Refine, Good works as on any card. Its two buttons follow the stored `route`. The route stays fixed, since the card
has signed off. The page still draws the route switches as on a first Refine. A flip is refused with "The spec has
been signed off, so the route can't change now.", shown under the switches, and the route stays. The product owner
may size the card again with `size_card`.

- **Good · skip to Spec:** `enterSpec` resumes the spec writer. The message gives the new brief, the finding and the
  path, and asks for a revision. The spec needs a new review and sign-off.
- **Good · on to Mockup:** Good resumes the card's designer session when it has one, else it starts a new one. Then
  Mockup's Good resumes the spec writer as above.
- **After the new sign-off:** the planner plans again, and the same developer changes the code on the branch, as after
  Back to Spec.

History's new Refine visit says "From Check: a severe issue", after the Back to Spec icon.

### Narrow the scope

`POST /api/cards/:id/narrow { text }`. It answers 400 "Say what to cut." for empty text, and 409 unless the line
offers `narrow`. It runs Back to Spec's path:

- Your words go into the Spec chat as your message.
- The spec writer's message is the severe finding, then "The person chose to narrow the scope. What to cut, in their
  words:", then your words. It asks the writer to cut the spec to that and keep the rest.
- The spec needs a new review and sign-off. History's Spec visit says "From Check: narrow the scope".

### Drop

`POST /api/cards/:id/drop?also=`, from Refine through Ship (`DROP_LANES`), from the card's ⋯ or a severe line. `also`
works as on `DELETE /api/cards/:id`: it must name exactly `deletedWith(...).goes`, or the call answers 409.

- **Refusals, each with 409:**
  - In Ideas or Done: "Drop ends a card from Refine through Ship. Delete an idea or a Done card."
  - On a card whose commit is on main: "The card is on main. Delete it instead."
  - While it lands on main, while it moves, while Build brings in main, while a Pause or Resume runs, and while it
    holds turns for the restart: Park's words, with "Drop" for "Park".
- **What it stops.** A paused card and a card that waits for the limit can be dropped, as with Park. A queued card
  leaves the queue first.
- **The wind-down.** Drop runs the wind-down it shares with Park: stop the turns, the tester's run, the app and the
  ports; abort an unfinished merge; commit the work as "Dropped (unfinished): <title>"; remove the worktree. Park's
  retry for a held folder and its "couldn't remove the folder" note apply.
- **One transaction.** It withdraws open questions, with a "Not answered, the card was dropped:" line, and writes a
  `drop` event `{ lane, branch, specPath, ideaBranches }`. `ideaBranches` lists the branches the `goes` ideas' `park`
  events name: the unfinished work of ideas that were parked. They stay 30 days with the card's own. It sets unsettled issues to a new `IssueStatus` `dropped`. It moves the
  card to Done with `dropped: { at, from, branchesGone: null }`, `worktreePath: null`, `port: null`, `waiting: null`,
  `paused: null` and `queueTicket: null`. It deletes the `goes` ideas, and takes the card out of every other card's
  `waitsFor` with a new `HiveDb.dropWaitsOn(cardId)`. `restartReady` then marks an idea of another project ready when
  only cards on main are left, as after a Delete.
- **What stays.** `branch` stays on the row. So Delete of a Dropped card removes the branch, as Delete of any card
  does, and the sweep can find it. Delete of a Dropped card also removes its `drop` event's `ideaBranches`.
- **The question.** `dropQuestion` says: "Drop “<title>”? It moves to Done as Dropped. Its worktree is removed, and
  its branch <branch> is kept 30 days, then deleted." With ideas that go, it adds: "These ideas wait for it and are
  deleted with it: “A”, “B”. Their kept branches stay 30 days too, then go." With other projects' ideas: "These ideas
  of other projects stay, and stop waiting for it: “C”."
- **A cut-off Drop.** A restart that cuts Drop off before its transaction leaves the card in its lane, as for Park. A
  second Drop prunes a folder that is already gone.

**How a Dropped card shows.** `CardSummary.dropped` carries `{ at, from, branchesGone }`.

- **The track:** `skippedLanes` strikes through the lanes between `from` and Done. The Done stub carries
  `badges.dropped` and the word "Dropped".
- **Tiles:** a Board tile and the Done cell follow Settings' Card state marks, as every state does. With the default
  marks they show the Drop icon before a grey title. The word "Dropped" shows when Card state ticks Pill, and screen
  readers always hear it. All of it is grey, from the neutral tokens. It is never a lamp, since a Dropped card asks
  nothing of you.
- **The Done view:** the side column shows "Dropped from Check on 16 Dec" where a landed card shows its commit. Under
  it: "Its branch hive/<slug> is kept until 15 Jan, then deleted.", or "Its branches were deleted on 15 Jan." The main
  column shows the spec, or the brief when there is no spec.
- **The spec's text is copied at the Drop.** `Hive.card()` reads the spec from the worktree (`refreshSpec`) or from
  the landed commit (`landedSpec`), and a Dropped card has neither. So Drop reads the spec's text before it removes the
  worktree, and its transaction stores the text as a `spec` event, as sign-off does. The Done view and History read
  that copy, so the spec outlives the sweep. A card dropped before its spec has text stores none, and the Done view
  shows the brief.

**Readers that take Done as on main.** Each one checks `dropped`:

- Shared `isOnMain` in `waits.ts`. Waits for's picker already hides Done cards, and `waitsFor` validation refuses a
  Dropped card with "“<title>” was dropped."
- `sizeFigures` in `hive.ts`: a Dropped card adds no expected figures.
- Next's last 20 landed cards leave out Dropped cards.
- `hasUnlandedWork` in `hive.ts`: a Dropped card counts as unlanded work while `branchesGone` is null. So a project's
  removal counts it.
- `cardQuestion` in `frontend/src/components/deleteText.ts`: Delete's question for a Dropped card names its kept
  branches and says "Work that isn't on main is lost." It no longer says "Its commit on main stays."
- The Board's landed counts in `pages/Board.tsx`, `ProjectPanel.tsx` and `ProjectRow.tsx` leave out Dropped cards. A
  Dropped card still shows in the Done cell.

### The branch sweep

`Hive.sweepDroppedBranches()` runs after `recoverAfterRestart` and every 6 hours, on a timer the hive clears when it
closes. For each card with `dropped`, `branchesGone` null and `at` at least `DROP_KEEP_DAYS` back, it deletes
`branch`, every branch its `park` events name, and its `drop` event's `ideaBranches`, when git still has them. Once none is left, it writes
`branchesGone` with the time. A branch git refuses to delete stays, and the sweep logs the reason and tries again
next time. It reads the project's path from the card, and touches no branch of a card that isn't Dropped.

### Stored data

- New column `cards.dropped`, nullable JSON. It is added on open, and older rows read null. No data is lost.
- New `IssueStatus` `dropped`, new event type `drop`, and new error-event field `recommended`.
- `CardRow.state` keeps `working | needs-you`. `data-model.md` stops listing `stopped` as stored.

### Docs

Each doc changes in the same change, with a changelog entry `docs/changelog/2026-12-16-way-out-for-stopped-cards.md`:

- `card-moves.md`: rows for Back to Refine, Narrow the scope, Drop and the sweep. The severe rows in Build and Check
  name the five ways. The "until ■ stopped exists" text goes from the round-limit row. The `any` row is rewritten: a
  severe verdict, a failed turn and Check's round limit read ■ stopped; the loop guard asks a question, and the card
  stays ● needs you. The row for a talk reply, a setup or a project chat that hits the limit says the card reads
  ■ stopped, not "stays ● needs you".
- `data-model.md`: Card's `dropped`, `state`'s two stored values, Issue's `dropped`, and the error event's
  `recommended`.
- `lane-actions.md`: the three actions, `recommended`, and Home's left-out actions.
- `api.md`: the three routes. The `/move` line loses "also park and drop", since neither goes through it.
- `git.md`: the Drop row with the checkpoint, the kept branch and the 30-day sweep.
- `spec-keeper-and-review-gate.md`: `wayOut`.
- CONCEPT.md: the Lane Actions table, "Drop ends the card from Refine through Ship", and the severe row's ways out.
  The plan's usage limit section says a reply's limit line shows the card ■ stopped until the retry runs.
  `docs/concept/the-page.md` gets the ⋯ menu's Drop, the Dropped Done view and the stopped state. PRODUCT.md
  follows CONCEPT.md.
- DESIGN-PRINCIPLES.md: the ⋯ holds Park and Drop above Delete card. "A stopped card's way on is lit" names the
  recommended way out first. Done's layout row adds the Dropped line. The Dropped mark is grey, never a lamp.
- `docs/CLAUDE_TODO.md` loses "Stopped cards have no way out".

## Open questions

- **Q:** Should a plan's wait line show Stopped, as the brief's "every error line" says? **Default:** no. It stays
  Needs you, since nothing failed and DESIGN-PRINCIPLES draws it as a tint, never a lamp.
- **Q:** Should Home offer Narrow the scope and Drop on a stopped entry? **Default:** no. Narrow needs words and Drop
  lists the ideas that go, so both stay on the card page, as Send back does. Home offers Back to Spec, Back to Refine
  and Move on.
- **Q:** What happens to an open amendment on Back to Refine? **Default:** it stays open, as on Back to Spec, and is
  taken over. You are back in the conversation, so Sign off is yours.
- **Q:** Can the route's lane switches change after Back to Refine? **Default:** no. The route is fixed after the first
  sign-off, as CONCEPT.md says. The product owner may change the size.
- **Q:** How often does the sweep run? **Default:** at startup and every 6 hours. A branch can live up to 6 hours past
  its 30 days.
- **Q:** Which icon marks Drop? **Default:** a new `archive-x` from the same icon set. `trash` means Delete, and
  `octagon-x` means Stopped.

## Alternatives considered

- **Store `stopped` in `cards.state`.** Every `settle` and `setState` call would have to keep it right, and a missed
  one would leave a card red after Retry. Reading the line can't drift. The brief settled this.
- **Drop as Delete that keeps a record.** It would lose the card's history, chat and spec, which the brief keeps.
- **Narrow the scope through Refine.** It is slower, and the spec writer already holds the finding and the code
  research. Back to Refine covers the case where the brief itself is wrong.
- **Let git's own expiry remove the branches.** Git never expires a named branch, so the hive must delete it.
- **Delete the dropped ideas' branches at once, as Delete does.** Rejected: a parked idea's unfinished work would go
  with no 30 days to get it back.
- **Keep the ideas, which only lose the wait.** Rejected: CONCEPT.md says Drop takes them, as Delete does.
- **Leave a limit line out of Stopped, as the plan's wait line.** Rejected: you chose every error line but a plan's
  wait.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead first settles the shared contract in `packages/shared/src/`:
  `CardState` `stopped`, `stoppedBy`, the three actions and `recommended`, `CardSummary.dropped`, `dropQuestion` and
  `DROP_KEEP_DAYS`. Then it builds the backend: the read state, Back to Refine, Narrow the scope, Drop with Park's
  extracted wind-down, the sweep, the keeper's `wayOut`, and their tests.
- **In parallel, once the contract is settled:** one subagent builds the page in `packages/frontend/src/`: the stopped
  display, the severe line's order, Narrow's box, Drop in ⋯ with its question, the Dropped Done view, the icons.
  Another writes the docs listed under Docs, the changelog entry included.
- **Opus 5.5 lead, Sonnet 5.5 for both chunks.** The lead interprets the (new) and (diverges) decisions and owns the
  git paths that delete branches. The page and the docs follow a settled contract.

## Amendments

- 2026-12-18: How to verify's severe-verdict bullet now lists the other ways as Move on, Back to Spec, Back to Refine, Narrow the scope, Drop. Design's `LANE_ACTIONS.check` and CONCEPT.md's Lane Actions table already set that order.
- 2026-12-18: Back to Refine now says the page still draws the route switches, and the server refuses a flip with its error under them. The spec said the route stays fixed but not how the page shows it, and the route does stay fixed.
- 2026-12-18: Tiles under How a Dropped card shows now say a Dropped tile follows the Card state marks: the Drop icon before a grey title by default, and the word "Dropped" only when Pill is ticked. The person chose to keep it as built.
