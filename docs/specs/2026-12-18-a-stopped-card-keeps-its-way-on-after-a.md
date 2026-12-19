# A stopped card keeps its way on after a hive note

The hive reads a card as stopped, and offers its error actions, only while the error line is the lane's newest chat
line. A note the hive writes on its own clock can land after that line. Setup's "The worktree is set up." is one
example. It then hides Retry, Back to Spec, Back to Build and Move on, and the server refuses Retry. This spec marks
each such note as an **aside**. Every reader of the lane's newest line skips asides, so the error line stays the
card's way on. Notes that follow a press of yours stay as they are and still end the stop.

## Outcome

**What you get:**

- A stopped card keeps its error actions when setup, the usage limit or a restart adds a note after its error line.
- The card page, Home, the Board's tiles and the server agree that the card is stopped.
- Pause and Resume leave a severe line's four ways out in place.

**How to verify:**

- Stop a card in Build with a severe verdict, then let "The worktree is set up." land after it. The stub still reads
  Stopped. The lane bar still offers Back to Spec (Recommended), Back to Refine, Narrow the scope and Drop.
- On a card whose error line offers Retry, with a setup note after it, press Retry. The turn runs again. No "There is
  no failed turn to retry." shows.
- Open Home and the Board for the first bullet's severe card, before any press. Home's entry shows the error line's
  words, with Back to Spec (Recommended) and Back to Refine. The tile shows the stopped lamp.
- Pause, then Resume the severe card. The four ways out stay, and the chat gets no "Build was cut off…" line.
- In Try it, press Mark it done on a "The read-back failed" line. The card no longer reads Stopped, as today.

## The result

- **What:** A stopped card keeps its error actions when a hive note on the hive's own clock lands after its error line.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **An `aside` flag on the note** (new). A new `Hive.addAside()` writes `{ from: "hive", text, lane, aside: true }`.
  `ChatItem`'s `message` variant gets `aside?: true`, and `HiveDb.chatsByLane` reads it back. `addChat` builds two
  objects, the stored row and the `chat.message` item it emits. `addAside` sets `aside: true` on both, since the card
  page appends the emitted item to `detail.chat` (`components/cardState.ts`). A reader can't tell an own-clock note
  from a press note by its author or its words, so the writer marks it.
- **The writer picks asides one by one** (new). Only the seven notes in The asides are asides. `addNote` stays the
  default, so a new note ends the stop unless its writer calls `addAside`. A missed aside hides a button. A wrong
  aside brings a settled error line back, which is worse.
- **One shared reader, `wayOnLine(chat)`** (extends). It sits beside `stoppedBy` in `shared/src/laneActions.ts` and
  returns the newest line that isn't an aside. It replaces `chat.at(-1)` on the card page and inside
  `HiveDb.lastChatItem`.
- **`HiveDb.lastChatItem` skips asides and keeps its name** (extends). All 13 calls in `hive.ts` read it for the
  card's way on: `retry`, `requireOffered`, Back to Spec, Back to Build, Move on, Park's wait, `offerBuildWayOn`,
  `offerCheckWayOn`, `readsStopped` and `forYou`. The name stays, so the 9 test calls to it don't change.
- **`stoppedCards()` skips asides in SQL** (extends). Its inner select of the newest line adds
  `COALESCE(json_extract(e2.data, '$.aside'), 0) = 0`, so the board's one query keeps `readsStopped`'s rule.
- **A note about a turn of the card is never an aside** (new). Notes that start, hold or carry on a turn stay plain.
  The turn replaces the error line's way on, so the old line must not read as the way on again.
- **No backfill** (new). Rows stored before the change carry no flag and read as today.
- **Stopped stays read, never stored** (reuses). `docs/specs/2026-12-16-way-out-for-stopped-cards.md` set it so.

## Goals

- A hive note on the hive's own clock never takes a stopped card's way on away.
- Every place that reads the lane's newest line reads the same line.

## Non-goals

- Notes that follow a press of yours. They keep today's behaviour and end the stop.
- Moving or reordering hive notes. A note stays where it landed in the chat.
- A new look for error lines, hive notes or asides.
- A stored stopped state.

## Design

### The asides

Each of these notes is written with `addAside` instead of `addNote`, in `packages/backend/src/hive.ts`:

| Writer | Note | Clock |
| --- | --- | --- |
| `endSetup` | "The worktree is set up. Copied: …" | Setup ends in the background. |
| `endSetup` | "The worktree's setup didn't finish: … The developer installs what it needs itself." | Setup ends. The restart's recovery writes it too, with "The hive stopped before it finished." |
| `endSetup` | "The worktree's setup hit the 5-hour limit. It runs again by itself when the limit lifts." | The usage limit. |
| `endSetup` | "Preparing the worktree again didn't finish: … The earlier setup stays." | Setup ends. |
| `retryOnLift`, its setup branch | "… The worktree's setup runs again." | The usage limit lifts. |
| `putBackAfterRestart` | "The hive stopped while the tester's app ran. The worktree's local data is back as the build left it." | A restart. |
| `putBackAfterRestart` | "Putting the local data back failed: … The copy is kept at …" | A restart. |

Setup is the one background session that writes into a stopped card's lane. A setup's end is an aside whatever
started it, a press of yours included, since it lands later on the hive's clock.

### Not asides

These keep `addNote`, and each ends the stop as today:

- **Notes that follow your press.** Edit's "Your feedback is back in the box." exists to end a failed Send back's
  buttons (`editSendBack`). Mark it done's "You marked “…” done. No read-back ran." settles a failed read-back.
- **Notes about a turn of the card:** `waitOrStop`, `holdBack`, `retryOnLift`'s "The <role> carries on.",
  `runStoredTurn`, `holdForRestart`, `holdReviewForRestart`, `carryOnHeld`, `startHeld` and `deliver`. While the
  turn waits or runs, the card isn't stopped.
- **The seeder's and the tester run's notes.** `endSeeder` writes its line last on purpose, and every tester failure
  awaits `endTesterRun` before its error line.
- **The keeper's commit notes** (`commitSpecChange`). They come before the keeper's verdict lines.
- **Notes in a lane the card left:** `stopCardServers` and `questionsClosed`. They never land in the current lane.

### The way-on line

`wayOnLine(chat: readonly ChatItem[]): ChatItem | null` returns the newest item whose `aside` isn't set. Every reader
cares only whether that line is an error, so skipping asides changes nothing until an error line precedes one.

The readers, and what each now reads:

| Reader | Where | Today | Now |
| --- | --- | --- | --- |
| Server guards and Home | `HiveDb.lastChatItem` | `chatFor(...).at(-1)` | `wayOnLine(chatFor(...))` |
| The board's stopped cards | `HiveDb.stoppedCards` | newest row | newest row that isn't an aside |
| Lane actions on the card page | `components/laneActions.ts` `laneActionsFor` | `detail.chat.at(-1)` | `wayOnLine(detail.chat)` |
| The lit way on | `pages/Card.tsx` `wayOnFirst` | `detail.chat.at(-1)` | `wayOnLine(detail.chat)` |
| The stacked page's lead | `pages/Card.tsx` `Lead` | `detail.chat.at(-1)` | `wayOnLine(detail.chat)` |
| The log without the lead line | `components/ChatLog.tsx`, with `leadOutside` | leaves out `items.at(-1)` when it is an error | leaves out `wayOnLine(items)` when it is an error; an aside after it stays in the log |
| The stub's state | `pages/Card.tsx` `stubState` | `detail.chat.at(-1)` | `wayOnLine(detail.chat)` |
| Park's question | `components/ParkCard.tsx` | `detail.chat.at(-1)` | `wayOnLine(detail.chat)` |
| What sent a visit back, in History | `history/visits.ts` `causeOf`, both reads | `chatIn(prev).at(-1)` | `wayOnLine(chatIn(prev))` |

`LaneActionInput.lastChat` keeps its name. Its comment says it is the lane's way-on line. Each reader in the table
gets a test with an aside after an error line, as the brief asks. `causeOf` gets its own: Back to Refine on a severe
line with an aside after it shows the severe line as the cause. One more backend test reads the `chat.message` item
that `addAside` emits and finds `aside: true` on it.

### Pause and Resume

Pause writes no note. Resume with no paused turn calls `offerBuildWayOn` or `offerCheckWayOn`. Both read
`lastChatItem`, so they now find the severe line behind the aside and add no plain Retry line. The GBA card's case
came from this path: the aside was the newest line, so `offerBuildWayOn` added "Build was cut off…".

### Docs

Each passage that says "the lane's newest line" adds that the hive's asides don't count:

- `docs/CONCEPT.md`, Lane Actions, the Retry … Move on bullet.
- `docs/concept/the-page.md`, the Stopped icon.
- `docs/DESIGN-PRINCIPLES.md`, "A stopped card's way on is lit" and the stacked order's lead.
- `docs/architecture/lane-actions.md`, `card-moves.md` (the stopped row) and `data-model.md` (the Event row's `chat`
  gets `aside`).
- A changelog entry, `docs/changelog/2026-12-18-hive-asides-after-an-error-line.md`.

## Open questions

- **Q:** Should rows stored before the change get the flag, by matching the seven notes' words? **Default:** no. A
  card hidden this way today gets a plain Retry from Pause and Resume. New notes carry the flag.
- **Q:** A failed Park writes "Park didn't finish: …" and put-back notes into the card's lane. They follow your press
  but change nothing. Should they be asides? **Default:** no. The brief keeps press notes out of scope. A follow-up
  card can take it.

## Alternatives considered

- **Mark press notes instead, and make every other note an aside.** Rejected: 150 `addNote` calls to sort, and a
  missed press note would bring settled error buttons back.
- **Read the newest error line and skip every note.** Rejected: Edit's note must end a failed Send back's buttons.
- **Write the error line again after the note.** Rejected: the brief keeps notes where they landed, and History would
  show the line twice.
- **Match notes by their words at read time.** Rejected: the words change with each edit, and the SQL would repeat
  them.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** The rule changes in one shared helper and one SQL clause. The rest is seven call-site
  swaps to `addAside` and eight swaps to `wayOnLine`. The frontend part is too small to brief a subagent for. The
  backend tests need a severe block and a setup end set up with care in `stopped.test.ts` and `wayOut.test.ts`.

## Amendments

- 2026-12-19: The readers table adds `ChatLog`, which leaves the lead line out of the stacked page's log by `wayOnLine`. With `at(-1)` there, an error line followed by an aside showed twice on the stacked page.
