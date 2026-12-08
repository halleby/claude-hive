# Calmer card page: one focus per lane

Each lane's card page gets one focus. Refine, Mockup and Spec keep the even split, with less around the brief and the
spec. Plan, Build, Check, Try it, Ship and Done give the chat a 24rem side column, and the lane's result takes the
rest. Earlier work folds to one row with a one-line summary. Every lane action shows once, in the lane bar. Below 60rem
the page stacks in one order: what waits for you, the bar, the chat as one closed row, then the lane's work. The look
is the approved mockup, `docs/mockups/too-much-text-in-cards-cbe883/index.html`.

## Outcome

**What you get:**

- In Plan, Build, Check, Try it, Ship and Done, the chat (Try it's lines and feedback box, Done's landed commit) is a
  24rem column. The plan, checklist, Check round, test guide, landing or spec takes the rest of the width.
- Each lane action shows once, in the lane bar, at every width. The reply row keeps only Send, Try it's box only Send
  back, and an error line only its words. Refine's route moves to the brief's end, and the lines above the spec lose
  their boxes.
- Check, Build and Plan fold to one row each in Try it, Ship and Done, Build folds in Check, and the brief folds in
  Mockup. Each row has a one-line summary. A click opens it, and this browser keeps it open.
- Below 60rem the chat is one closed row under the bar. While it's closed, a question or error line comes first, above
  the bar; while it's open, it stays at the chat's end. In every chat a speaker's name shows once for a run of
  messages, and a long Hive note shows two lines and Show all.

**How to verify:**

- Open a Build card at 1440 wide: the developer's chat is a 24rem column, and the checklist takes the rest. Stop shows
  in the lane bar and nowhere in the chat.
- Open a Try it card: Check, Build and Plan are closed rows with a summary. Open Check and reload: it is still open.
  Accept is the bar's lit main button, and Send back shows only under the feedback box, plain.
- Open a Spec card with a review question at 390 wide: the question is first, then the bar, then a closed "Spec writer"
  row. A tap opens the chat. Each lane action shows once on the page.
- Step through every lane in the four skins, Light and Dark, at 1440, 900 and 390 wide. Every part that today's page
  shows is on the page or one click away.

## Key decisions

- **Two layouts, picked per lane** (extends `.columns` in `pages/Card.module.css`). `data-layout="even"` for Ideas,
  Refine, Mockup and Spec; `data-layout="side"` for Plan, Build, Check, Try it, Ship and Done. The width is a new size
  token, `--card-side-column: 24rem`, in `tokens.css` beside `--chat-min-height`. Revisits
  `2026-11-27-card-page-even-columns` for the hands-off lanes only.
- **Lane actions once, in the lane bar** (diverges from `2026-11-30-card-page-two-columns` and DESIGN-PRINCIPLES' "Where
  lane actions show"). The Send row's actions (`useSendRow`), Stop beside Send, Stop beside the activity line
  (`lineEnd`) and the error line's buttons go. The bar keeps Stop at phone width too. Try it's Send back is the one
  exception: it leaves the bar and stays under the feedback box, as Send stays with the reply. Esc still stops.
- **Accept is Try it's main button, on the card page only** (diverges from shared `PRIMARY`). The bar lights Accept and
  Send back is plain, as the mockup shows. The Try it view sets this on its own list, so `PRIMARY` in
  `packages/shared/src/laneActions.ts`, its test and Home's Try it entry stay as they are.
- **The DOM follows the stacked order** (extends `2026-11-28-card-columns-scroll`). Each lane view renders the lead, the
  bar, the chat, then the work. On a wide window CSS grid places the bar as its own row over the right column, so it
  needs no sticky band. Tab then goes the way you read at every width. The mockup's CSS `order` trick is not used.
- **`FoldPanel`** (new) in `components/ui/`: a panel whose head is one button with a chevron, the title and a one-line
  summary, `aria-expanded` as Home's project fold has. Its open state is kept in `localStorage` key `hive.openFolds`,
  read and written through a helper shaped like `components/openProjects.ts` (reuses).
- **Summaries come from data the card already carries** (reuses). A pure `components/foldSummaries.ts` builds them from
  `CheckRound`, `BuildReport`, the card's issues and decisions, `Plan` and `Brief`. Nothing new is stored or sent.
- **What waits for you leads, below 60rem** (new). `useStackedWidth()`, the twin of `usePhoneWidth()` for
  `(max-width: 60rem)`, closes the chat to one row that starts closed on every visit and isn't stored. While that row
  is closed, the question card or the last error line is drawn above the bar instead of in the chat. While it's open,
  they stay at the chat's end, as today.
- **Chat looks through container tokens** (extends the Markdown `--md-*` pattern). `ChatBubble` reads
  `--bubble-session-*` custom properties, and the side column sets them for boxless session messages at `--text-base`.
  That diverges from DESIGN-PRINCIPLES' rule that chat messages are set at `--text-read`, for the side column only.
- **The impeccable critique runs on the built page** (new for this card). The build ends with impeccable's finish review
  of every lane and state against the surface file and the mockup. Its material fixes in the card page's own code go
  in before Check. A bug it finds that is already on main, in code this spec otherwise leaves alone, goes to
  `docs/CLAUDE_TODO.md` as a follow-up.

## Goals

- The person sees in one glance what each lane wants them to look at.
- The talk lanes lead with the brief, mockup or spec, and with an open question.
- Nothing is removed: every part stays on the page, or one click away, and does what it does today.

## Non-goals

- Board tiles, Home entries and the phone's Home list.
- The History, Sessions and Tokens pages, and the look-back views' layout.
- The Ideas lane's layout above 60rem.
- What the sessions write, and any stored data on the hive.
- New words for existing lines, such as Spec's review state.

## Design

### The focus per lane

| Lane | Layout | The focus | What goes quieter or folds |
| --- | --- | --- | --- |
| Refine | even | The brief; a question while one waits | The route moves to the brief's end, under a hairline, unboxed |
| Mockup | even | The mockup | The brief folds to one row under the mockup |
| Spec | even | The spec; a question while one waits | One state line; Keep it after all, Put back and the amendment lose their boxes |
| Plan | side | The plan | |
| Build | side | The checklist, under what sent the card back | |
| Check | side | The Check round | Build folds |
| Try it | side | The app and the test guide | Check, Build and Plan fold |
| Ship | side | What Land on main will do | Check, Build and Plan fold |
| Done | side | The spec | Check, Build and Plan fold |

Ideas keeps its look above 60rem. It moves to the new grid with no visible change there. Below 60rem it follows the
one stacked order: the bar with Start, then the copy of the project chat it came from, then the idea.

The panels' own contents keep their look: the Check round's tester list, the Plan's sections, Ship's "Land on main
will" list, Done's landed lines, the Mockup panel's "Open the mockup" link, and the lane bar's left-aligned reason line.
The mockup draws these restyled, but this card changes only the layout, the folds, the chat and where the actions sit.

### The side layout

- `.columns[data-layout="side"]` is `minmax(0, var(--card-side-column)) minmax(0, 1fr)`.
- The left column holds the framed chat with the lane's title, as today: Planner, Developer, Reviewer and tester, Your
  call, Landing. Done holds `DonePanel`.
- In the side column a session's message has no box: its name, then its words, at `--text-base` and
  `--leading-body`. Your own messages keep the bubble. Error and wait lines keep their tint.
- A question card waits at the chat's end, in the side column, as today. Its options wrap to the column.

### Lane actions once

- `Chat` stops drawing lane actions. Its reply row is the box and Send. It no longer passes `lastActions`, `onAction`
  or `lineEnd` to `ChatLog`, so the activity line goes back inside the log. `sendRowEnd`, `sendRowNote` and
  `useSendRow` go, with any prop left without a caller.
- The reason line shows once, under the bar. The reply row keeps its own send error.
- `LaneBarSlot` shows Stop at every width.
- An error line keeps its words, and a plan's wait line keeps its words and its link. Park is the bar's first and main
  button there, and its confirm row is the bar's.
- Try it: the bar's list leaves out `send-back`. `TryItFeedback` draws only Send back, its own reason while it's
  greyed, its error, Edit and Your earlier feedback. Accept, Pause, Resume, Stop and the error actions are the bar's.
- Try it's main button is Accept. `TryItView` marks Accept primary and Send back not primary in its own list, before it
  hands the list to the bar and the feedback box. Shared `PRIMARY` keeps `send-back`, so Home is unchanged.
- A stopped card's way on is lit, as the mockup shows. While the lane's newest chat line is an error, its first action
  on offer and enabled (Retry, else Move on or Back to Build) is the bar's only main button. The card page sets this
  on its own list, as for Accept, so shared `PRIMARY` and Home are unchanged.
- Esc stops a reply as today: `useEscToStop` reads Stop from the view's list, not from a button.

### Folds

- `FoldPanel` takes `id`, `title`, `summary` and its body. Closed, it is one row. Open, the body shows under the head in
  place. The chevron points right while closed and down while open.
- The summary is one line cut with an ellipsis. Below 40rem it wraps to two lines.
- `hive.openFolds` is a JSON list of `<lane>:<panel>` keys, such as `tryit:check`. It holds per lane and panel, for
  every card. A missing or unreadable key reads as all closed. A storage that refuses keeps the folds for the visit.
- A fold shows only where its panel shows today: Build only with a build, issues or decisions; Plan not when the route
  leaves it out; Done's Plan only with a plan.
- The summaries, with every count in mono and tabular numerals, and a part with nothing to count left out:
  - **Check:** "Passed in round 2" when the round found nothing (`checkFound`, moved out of `Card.tsx`), else "Round 3 ·
    2 bugs". Then "the tester passed 5 of 6", or "the tester didn't run" for any other outcome, and nothing for a round
    from before the tester. Then "2 small bugs".
  - **Build:** "9 files changed · 1 departure from the plan · 2 decisions made without you · 1 spec issue".
  - **Plan:** "5 steps in 2 chunks · 4 tests".
  - **Brief:** "What done looks like: 6 points · Out of scope: 4".

### Stacked, below 60rem

- One order for every lane: the lead, the lane bar, the chat row, the lane's work, then Try it's feedback box, then the
  folds. Done stacks the landed commit, the spec, then the folds.
- **The lead,** while the chat row is closed, is the open question card, or the last chat line while it's an error or
  wait line. It is drawn there and not in the log. A paused question stays greyed there, as in the log today. While a
  question waits, the lead is the question card alone, and an error line behind it stays at the closed chat's end.
- **While the chat row is open,** there is no lead: the question card or the error line stays at the log's end, as
  today, so one that arrives shows where you read and type.
- **The chat row** is a button: the chevron, the chat's title, then "12 messages ·" and up to two lines. The lines are
  the activity line's text while a turn runs, "Paused" while paused, else the first line of the session's last
  message. With no session message, such as in Try it, it is the first line of the chat's newest message, a Hive note
  or yours. "No messages yet" shows only with no message at all. A tap opens the chat in place, at its newest message.
- The chat row starts closed on every visit and on every lane change. Closed, the chat stays mounted and hidden, so a
  half-written reply is kept. Arrival focus doesn't apply while it's closed.
- Try it's feedback box is drawn after the Try it panel. Its words live in `TryItView`, so moving it loses nothing.
- The question card and the feedback box are drawn in one place at a time. Crossing 60rem, or opening or closing the
  chat row, remounts the question card, so picks not yet sent are cleared.
- `STACKED_QUERY` is written out beside `PHONE_QUERY`, and a test checks it matches the 60rem in `Card.module.css`, as
  `styles/phoneWidth.test.ts` does for 40rem.

### Every chat

- `ChatItems` passes `continued` to `ChatBubble` when a message follows one from the same speaker. A Hive note or an
  error line ends a run. A continued message hides its name and keeps it for screen readers.
- A Hive note is clamped to two lines. Show all shows only when the clamp cuts the note, and reads Show less once open.
- Both apply wherever `ChatItems` draws: card lanes, look-backs and project chats.

### The talk lanes

- `BriefPanel` draws `RouteLine` and `RouteSwitches` after the brief's last section, under a hairline, with no band.
- `KeepMockupLine`, `PutBackLine` and `AmendmentBand` become plain lines in secondary ink. Their errors keep the stopped
  tint.
- Spec's `TurnStatusLine` and `ReviewStateLine` become one line with one status region, joined by " · ". Their words
  stay.

### Existing tests

- The build may rewrite any existing test that pins a place, a look or an order this spec changes. The files known
  now: `CardPageLook.test.tsx`, `Card.test.tsx`, `Chat.test.tsx`, `ChatLog.test.tsx`, `TryItFeedback.test.tsx`,
  `LaneBar.test.tsx` and `BriefPanel.test.tsx`. Each is rewritten to pin the new rule, and none is skipped.
- The developer's report lists every test it changed.

### Docs

- `docs/DESIGN-PRINCIPLES.md`, Card page: the table gets the layout and the focus per lane. "Where lane actions show"
  says once, in the bar, with Try it's Send back. The stacked order, the folds and the side column's reading size are
  added. "A look-back at a finished lane follows the same table" changes: a look-back keeps the even split and has no
  folds.
- `docs/DESIGN-PRINCIPLES.md`, Look: "One lit thing at a time" no longer names the Send row's actions, since the reply
  row holds only Send. "A field and the buttons beside it share one height" drops Stop beside Send and the lane's
  actions on the next line.
- `docs/CONCEPT.md`, The Page, Card: no longer "each half the width", and the actions sit once, in the bar.
- `docs/ARCHITECTURE.md`, Frontend: `hive.openFolds`.
- The surface file `packages/frontend/.impeccable/surfaces/src-pages-card-tsx.md`: the focus per lane, and the finish
  review's verdict. `DESIGN.md`: the fold row, through impeccable's documenter.
- A changelog entry, `docs/changelog/<date>-one-focus-per-lane-on-the-card-page.md`.

## Open questions

- **Q:** Should a fold you open stay open for every card, or only for the card you opened it on? **Default:** every
  card, per lane and panel. Per card would grow the key with every card, and each new card would start closed again.
- **Q:** Should the run-grouped names and the clamped Hive notes stay off the look-backs and project chats, which the
  brief leaves out? **Default:** no, they apply wherever `ChatItems` draws: one chat looks the same everywhere, and no
  layout outside the card page changes.
- **Q:** Should Spec's review state use the mockup's shorter words, "Spec ready · Reviewed"? **Default:** no, the words
  stay ("Spec ready · Reviewed: you can sign off"). Only the two lines become one.
- **Q:** Should the impeccable critique run on today's page before the build instead? **Default:** no. The mockup
  settled the direction, so the critique is worth most on the built page, where it can still change the result.

## Alternatives considered

- **The mockup's CSS `order` trick** for the stacked page. It keeps the DOM as it is, but Tab would reach the chat
  before the question and the bar. Rejected for the grid with the DOM in reading order.
- **Actions twice, as today.** The person chose once, in the bar, in Mockup.
- **Folds as `<details>`,** as `Rounds` has. Rejected: a button head matches Home's folds, and the open state has to be
  controlled to be stored.
- **Accept primary in shared `PRIMARY`.** Rejected by the person: Home's Try it entry and the shared test would change.
- **Send back stays Try it's main button.** Rejected by the person for the mockup's lit Accept in the bar.
- **Approve test edits by file only,** asking for any other file. Rejected by the person for the rule in Existing tests.
- **Stacked: the question always leads, and the page scrolls to it.** Rejected by the person: it stays at the open
  chat's end.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 4 chunks.** The lead builds the core: the grid and both layouts, the stacked order with
  the lead and the chat row, and the actions-once change, in `pages/Card.tsx`, `pages/Card.module.css`, `Chat.tsx`,
  `LaneBar.tsx` and `TryItFeedback.tsx`. In parallel: `FoldPanel`, `hive.openFolds` and `foldSummaries.ts` with their
  tests, which the lead then wires in; the chat's look (`ChatItems` in `ChatLog.tsx`, `ui/ChatBubble.*`); and the talk
  lanes' quieting (`BriefPanel`, `RouteSwitches`, `KeepMockupLine`, `PutBackLine`, `AmendmentView` CSS, Spec's state
  line). After the build, the docs and the changelog.
- **Opus 5.5 lead, Sonnet 5.5 for the three parallel chunks and the docs, then an Opus 5.5 impeccable finish review.**
  The core carries the `(diverges)` and `(new)` decisions. The chunks have settled interfaces. The finish review looks
  for unknown problems in every lane, skin and width, so it stays on the strong model.

## Amendments

- 2026-12-08: The closed chat row falls back to the chat's newest message when no session spoke. Try it's row read "2 messages · No messages yet".
- 2026-12-08: A stopped card's first enabled way on is the bar's only main button, on the card page only. The spec left the lit button open, and the mockup lights Retry.
- 2026-12-08: Ideas follows the one stacked order below 60rem, and keeps its look only above it. The two rules contradicted each other for an idea made from a chat.
- 2026-12-08: The finish review's fixes go in only for the card page's own code; a bug already on main goes to `docs/CLAUDE_TODO.md`. Its third fix sits in shared lane-action code.
- 2026-12-08: The panels' own contents and the reason line's alignment keep their look. The mockup restyled them, but the card changes only layout, folds, chat and actions.
- 2026-12-08: While a question waits, the stacked lead is the question alone. The spec didn't say what leads when an error line waits too.
