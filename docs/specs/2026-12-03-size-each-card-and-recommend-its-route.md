# Size each card and recommend its route

Every card takes the same lanes, whatever its size, and nothing says up front how big it is, what it will take, or
whether it needs a mockup. Refine's Good asks you to pick Mockup or Skip to Spec without a recommendation. Once a card is
done, nothing shows how much of its time Claude spent working and how much the card spent waiting for you. This spec
does four things. Before the brief is first ready in Refine, the product owner sizes the card (minor, small, medium,
large or complex) and recommends a route through a new hive tool, `size_card`. A route can leave out the lanes that
don't fit the card: Mockup, Plan, Check and Try it. Good lists the recommended Mockup choice first, marked
"(Recommended)", beside switches for the other three, preset to the recommendation. The planner can change the size in
its report. The hive starts recording when a card waits for you,
so History can split each lane's time into Claude working and waiting for you. It sets the card's totals next to what
landed cards of the same size took, and the card page shows those figures when you hover the size by the title.

## Outcome

**What you get:**

- A size by the card page's title from the moment the brief is first ready in Refine, whether or not the product owner
  asked you anything. Hovering it shows what past cards of that size took: time from Refine to Done, how much of that
  time Claude worked and how much the card waited for you, and tokens. Until a card of that size has landed, it says
  there's nothing to compare with yet.
- Refine's Good lists the recommended route first, as the main button, with "(Recommended)" in its label, on the card
  page and on Home. The brief shows the reason in one line. You still pick.
- The product owner can also recommend leaving out Plan, Check or Try it when a lane doesn't fit the card, with a reason
  for each. In Refine, the brief's route section has a switch for each of the three, preset to the recommendation, and
  Good takes the card on the route the switches show. A lane the route leaves out is struck through on the lane strip,
  and the card goes straight past it. A left-out Check still lets the spec keeper judge any open spec issues. Until
  sign-off, Spec can put a left-out lane back, never leave one out. Move on in Check always goes to Try it. Spec, its
  blind review, Build and Ship's Land on main stay on every card.
- The planner can change the size after reading the code. History lists every size the card had, and who gave it.
- History gets a "Where the time went" panel. For each lane it shows the time, Claude working, waiting for you and
  tokens, with the card's totals and the size's expected figures beside them. Each visit's chips show the same split.

**How to verify:**

- Start a new idea and wait for the product owner to say the brief is ready. A size chip appears by the title, and its
  hover says no card of that size has landed yet. Good's buttons show the recommended route first, with "(Recommended)"
  in its label, both on the card page and on the card's Home entry. The brief shows the recommendation's reason.
- In Refine, ask the product owner to recommend leaving out Plan and Try it, and check that both switches are off
  before you press Good. After Sign off the card goes straight to Build, and the developer's first message says there's
  no plan. Once Check passes it goes straight to Ship. The lane strip shows Plan and Try it struck through, and Ship's
  Back to Try it still takes the card to Try it.
- Leave out Check on a card. After the developer reports done, no reviewer session appears on Sessions, and the card
  goes on to Try it with Check struck through. When the developer reported a spec issue, the card stops in Check for
  the spec keeper only, and Check then reads as a past lane.
- In Refine, ask the product owner to record a card that touches several parts of the app as minor, then take it
  through Spec to Plan. When the planner reports a bigger size, the chip changes, and its hover names the product
  owner's size. History's panel lists both sizes, in order, with the planner's reason.
- Wait five minutes before you answer a question from the product owner, then open History. Refine's row counts those
  minutes under Waited for you, not under Claude worked. The visit's chips say the same.
- Land a sized card, then hover the size of another card of the same size. The hover says "1 landed", and its figures
  match the landed card's Total row in History.

## Key decisions

- **A hive tool of its own, `size_card`** (extends). It's offered to the product owner only, next to `write_brief` and
  `set_status`, and stores `Card.size` and `Card.route`. It's kept out of `write_brief` so the brief stays about what
  to build. That also gives the size one record that the planner can change later. In Refine, `set_status: ready`
  isn't recorded on an unsized card, so every brief that says it's ready has a size and a route.
- **Good marks the recommendation through `laneActions`** (extends). `LaneActionInput` gets `route`. In Refine the
  recommended action comes first, is the primary button and has " (Recommended)" in its label. This follows the
  convention from `2026-11-30-recommended-in-the-button-label`. Home gets the same buttons, because `Hive.forYou()`
  runs the same function. The server's `good` route is unchanged.
- **A route can leave out Plan, Check and Try it** (diverges). Until now every card took every lane after Spec. The
  move rules in `board/moves.ts` read the card's `route.skip`: sign-off goes to Build when Plan is out, Build's done
  report passes Check's rounds when Check is out, and the lane after a Check that passes is Ship when Try it is out,
  through the branch a card Ship sent back already takes. Move on still means "Try it as built". Spec, the blind
  review, Build, Ship and Land on main stay on every card.
- **Switches in Refine, stored as you flip them** (new). Mockup stays the two Good buttons. Plan, Check and Try it are
  switches in the brief's route section, preset to the recommendation. Each flip is stored at once
  (`PATCH /api/cards/:id/route`), so Home's Good takes the same route as the card page's. After Refine a left-out lane
  can be put back, never removed, from Spec until sign-off. After sign-off, Move on and Ship's Back to Try it are the
  ways back into Try it.
- **The planner re-sizes through its report** (extends). `PLAN_SCHEMA` gets `size` and `sizeReason`. The planner's size
  counts only on a card that already has a size. Each change writes a `size` event, so History keeps every size.
- **Waiting for you is recorded as spans** (new). A new table, `needs_you_spans`, is written in `HiveDb.updateCard`
  under the same condition that already restarts `waiting_since`. Until now the hive kept only when the current wait
  began. A `needsYouSince` setting marks when recording started, so older visits say "Not recorded" and never show 0.
- **Claude worked is derived from turn rows, by time** (new). It's the union of the card's turns, clipped to the visit,
  minus the time the card needed you. Turns are matched by time, not by `visitId`, because setup and a turn cut by a
  move run across two visits. A question open mid-turn counts as waiting for you.
- **Expected time is one landed card's own split** (new). For each size, the times come from the landed card with the
  median stay, so time, Claude worked and waited for you always add up. Tokens are their own median. Both are worked
  out when read, by `GET /api/sizes`, from Done cards in every project, using the same functions that History uses for
  one card. No totals are stored. A median is used because a single card that sat in Try it over a weekend would pull
  a mean far off.
- **The size shows only on the card page and in History** (reuses). The chip's hover card works like the title's own
  hover card in `CardTitle.tsx`. Board tiles, Home entries and mini tiles stay as they are.

## Goals

- Know roughly what a card will take before you choose its route, from the hive's own history.
- Let a card leave out the lanes that don't fit it (Mockup, Plan, Check, Try it), on a recommendation you confirm at
  Good, not a guess.
- See where a card's time went: Claude working, or waiting for you.

## Non-goals

- Leaving out Spec, the blind spec review, Build or Ship.
- The hive choosing a route by itself. You always press Good.
- Leaving out a lane after Refine, or putting Plan or Check back after sign-off.
- The size on Board tiles, Home entries or Home's mini tiles.
- A page across all cards that compares sizes with what cards actually took.
- Sizes for cards that started before this lands. No backfill of sizes or spans.
- Budgets or pacing on tokens and the plan's limits, or Land on main's approval.

## Design

### The five sizes

`CARD_SIZES = ["minor", "small", "medium", "large", "complex"]` in `packages/shared/src/sizes.ts`, with display names.
The same file holds `SIZE_GUIDE`, the one text that defines each size by how wide the change is. It's worded to hold
in any repo, because one role file serves every project and the figures pool them all:

- **Minor:** wording, style or a one-line change in one place. No new stored data, nothing to design.
- **Small:** one part of the app, a few files on one path. No new stored data.
- **Medium:** two or three parts of the app change together, such as the server and the page, or new stored data, a
  new endpoint or a new command.
- **Large:** several parts change, with new stored data and behaviour other parts build on. Likely several agents.
- **Complex:** changes behaviour much of the app builds on, or the approach itself is uncertain and needs trying out.

`SIZE_GUIDE` goes into the product owner's first message and into every planner message, followed by what past cards
of each size took (`GET /api/sizes`, below), one line per size that has landed cards. Both sessions size by the same
words and can calibrate against the hive's own history. The role files point to the guide and don't repeat it.

### Sizing in Refine: `size_card`

A hive tool in `sessions/hiveTools.ts`, wired like `write_brief` and listed in `ROLE_TURNS["product-owner"].tools`:

```ts
size_card: {
  size: CardSize, sizeReason: string, route: "mockup" | "spec", routeReason: string,
  skip: { lane: "plan" | "check" | "tryit", reason: string }[],   // lanes it recommends leaving out; [] for none
}
```

- `Hive.sizeCard()` refuses outside Refine and refuses empty reasons, a `skip` entry's included, answering in text like
  `write_brief`. Each reason is cut to one line of 160 characters with `oneLine`.
- It stores `Card.size = { size, by: "product-owner", reason, at }` and
  `Card.route = { route, reason, recommended: skip, skip: <its lanes>, flipped: [] }`. `skip` is the route Good will
  take, and starts as the recommendation. `flipped` lists the lanes you set yourself with a switch. A later call
  changes only the lanes whose recommendation changed, and of those only the ones not in `flipped`: a switch you
  flipped keeps your setting. A size that differs from the stored one also writes a `size` event
  `{ size, by, reason }`.
- Its answer includes the size's expected figures: "Recorded: small, skip to Spec. Past small cards: about 2 h 40 min
  and 9.1M tokens, from 4 cards." Or: "No small card has landed yet."
- `roles/product-owner.md` says when to call it: before the first `set_status: ready`, whether or not it asked
  anything, and after the first answers when it did ask. Call it again whenever the size or route changes, before
  `set_status`. A minor or small card with nothing new to see normally skips Mockup. A card with new screens, a
  changed layout or a visual choice goes to Mockup. It recommends leaving out Plan for a minor or small card whose
  change is plain from the spec; Check only for a minor card, and normally not together with Try it, so something
  checks the build before Ship; and Try it when there's nothing for you to see or run soon after the build, such as a
  docs-only change, or one whose effect shows only over later cards.
- `Hive.setStatus()` doesn't record `ready` for a card in Refine that has no size. It answers "Not recorded: size the
  card with size_card first, then say ready." A `waiting` is recorded as today, so the product owner can still ask
  before it sizes.

The route reason shows as one line at the top of the brief panel in Refine: "Recommended: Skip to Spec. The only new
visuals sit in pages that exist." `BriefPanel` takes an optional `route`. History's look-back at Refine doesn't show
it.

### Good offers the recommendation first

`laneActions()` in `shared/laneActions.ts` reads a new `route?: "mockup" | "spec" | null`. In Refine, with a route:

- the recommended action (`good` for `mockup`, `skip-mockup` for `spec`) comes first and is primary;
- its label gets " (Recommended)": "Good · skip to Spec (Recommended)";
- the other action keeps its plain label and isn't primary.

With no route, the order and the primary button are the same as today. The card page reads `route` from `CardDetail`,
and `Hive.forYou()` passes it for Home. Pressing either button posts what it posts today. The confirm line shown while
the session waits for you is unchanged.

### Lanes a route leaves out

**In Refine.** Under the route line, the brief panel shows one `ui/Switch` each for Plan, Check and Try it, on when the
card takes the lane, from `Card.route.skip`. A lane the product owner recommends leaving out says "Leave out
(Recommended)" with its reason under the switch. Each flip calls `PATCH /api/cards/:id/route { skip }`, which stores
it at once and adds the flipped lane to `flipped`. A card with no route shows no switches and takes every lane. Home's
Refine entry adds one line, "Leaves out Plan and Try it.", when `skip` isn't empty, so Good pressed there isn't blind.

**In Spec, until sign-off.** Above the spec, the panel says "Leaves out Plan and Try it." with **Put back** beside each
left-out lane. In Spec, `PATCH /api/cards/:id/route` accepts only a `skip` that takes lanes out of it, never one that
adds a lane. In any other lane, and in Spec after sign-off, it's refused with 409.

**The moves.** The functions in `board/moves.ts` take the card's `skip` (empty for a card with no route):

- **Sign-off** (yours, Review & sign off's, Send & sign off's, an amendment's own): Plan, or Build when Plan is left
  out. Sign-off to Build does everything the planner's done report does except store a plan: it starts Check's rounds
  over (`check: null`), and moves an amendment's `step` from `spec` to `build`. Every developer message on a card with
  no plan says there's no plan, to build from the spec and its Implementation strategy, and to write the tests the
  change needs. The first message says that and no more. An amendment's adds the spec's diff since the amendment
  started, to build only what's left. A full revision's resumed developer (Back to Spec from a blocked build, then a
  new sign-off) is told the spec was revised and signed off again, and to read it. `roles/developer.md` gets a line
  for a card with no plan. A card that leaves out Plan keeps the product owner's size.
- **Build's done report:** Check as today. With Check left out, no reviewer or tester round runs. The `sent` issues the
  keeper's fixes went out as are closed as `fixed`, with the note "Check is left out, so nobody verified the spec
  keeper's fixes." When spec issues are open, the card enters Check for the spec keeper's batch only, as after a
  passing round. Otherwise it goes on at once to the lane after Check. In such a keeper-only Check visit, Retry and
  restart recovery (`retry()`, `offerCheckWayOn`) start the keeper's batch again, never a reviewer. A Ship conflict's
  trip back goes Build, then Ship.
- **After a Check that passes** (a passing round, a judged batch, your answers): Try it, or Ship when Try it is left
  out, through the branch `shipAfterCheck` already takes.
- **Move on** always goes to Try it, as today, and takes Try it out of `skip`, because the card goes on without Check
  having vouched for it.
- **Ship's Back to Try it** moves the card to Try it as today and takes Try it out of `skip`, so a Send back's
  amendment comes back to Try it.

**On the page.** `skippedLanes()` adds the route's left-out lanes once the card has left Refine, so the lane strip
strikes them through like a skipped Mockup. A left-out Check the card entered for the keeper's batch has a visit, so
it reads as a past lane, and History lists it. Any other left-out lane has no visit, and no row in History.

### The planner changes the size

`PLAN_SCHEMA` gets two required fields: `size` (a `CardSize` or null) and `sizeReason` (a string or null).
`startPlanner`'s message gives the current size, who gave it and the reason, then `SIZE_GUIDE` and the past-sizes
table. It asks for the size the planner would give now that it has read the code: the same one, or another with a
reason. Every planner message says the size is for the whole card as the spec now stands, an amendment's included,
even when the planner plans only what's left. On a card with no size, the message asks for null.

In `onPlannerEnded`, the current size stays when the report's size is null or the same, or when it's different but
its reason is null or empty, just as `Hive.sizeCard()` refuses an empty reason. Otherwise the card gets
`Card.size = { size, by: "planner", reason }` and a `size` event. The plan itself is stored as today. An amendment's
plan may change the size again, and every change is kept. A card that reaches Plan unsized stays unsized.

### Recording when a card waits for you

New table `needs_you_spans (id, card_id, visit_id, from_at, to_at)`, removed with its card in `deleteCards`. Inside
`updateCard`, in the same transaction as the patch, at the same point that restarts `waiting_since`:

- A patch that leaves the card `needs-you`, after it was `working` or in another lane, closes any open span and opens
  one on the card's open visit.
- A patch that leaves the card `working`, or moves it to another lane, closes the open span.
- `insertCard` opens a span for a new idea, which starts out `needs-you`.

A span still open across a hive restart keeps counting, because the card was waiting for you the whole time. On first
open, the database writes the setting `needsYouSince` = now.

### Claude worked and waited for you

A pure module, `backend/src/history/time.ts`, takes a card's visits, turns and spans and a `now`, and gives each visit:

- **waited** = the union of the needs-you spans, clipped to the visit's window;
- **worked** = the union of every turn of the card, clipped to the window, minus that union of spans.

A running turn or an open span ends at `now`. A visit that came in before `needsYouSince` gets null for both. The rest
of a visit's stay counts as neither: limit waits, the Land on main queue, or the hive down while the card was working.
One known gap: a turn cut off by a restart ends when the hive starts again, so its downtime counts as worked.

`cardTime()` adds up the visits outside Ideas and Done: stay, worked and waited, overall and per lane. Parked time sits
in Ideas, so it isn't counted. Worked and waited are null when any of those visits is unrecorded.

### Expected figures

`GET /api/sizes` returns `{ sizes: { size, cards, stayed, worked, waited, tokens }[] }`: one entry per size with at
least one counted card. A Done card counts when it has a size and `cardTime()` returns all of its figures. It counts
under its final size.

- **The times** (`stayed`, `worked`, `waited`) are one card's own: the counted card with the median stay. So they
  always add up, and with one landed card they're exactly that card's Total row in History.
- **The tokens** are their own median across the counted cards.
- **With an even count,** both take the lower of the two middle cards, never their mean. Tokens are the card's total as the Tokens page adds it up
(`cardTotals(tokensView(…)).tokens`, cache reads included). `Hive.sizeStats()` keeps each Done card's figures in
memory, since they never change once it's Done, and drops a card's figures when the card is deleted.

### On the card page

`components/CardSize.tsx` draws a chip right after `CardTitle`, holding the size's name. It shows nothing when the
card has no size. It can take keyboard focus, and its hover card opens on hover and on focus, the same pattern as
`CardTitle`:

- "Small, by the planner", with the planner's reason, and "The product owner said minor." when the size changed;
- "Past small cards (4 landed): about 2 h 40 min from Refine to Done, Claude working about 1 h 30 min of it and
  waiting for you about 50 min. About 9.1M tokens." Times use `minutesText` and tokens use `tokenCount`, in mono
  figures;
- or "No small card has landed yet, so there's nothing to compare with."

The page fetches `/api/sizes` on load, and again when its own card's size changes.

### On History

- `CardVisits` gets `time` (from `cardTime()`) and `sizes`, the card's `size` events in order. Each `VisitEntry` gets
  `time: { worked, waited } | null`.
- A **Where the time went** panel sits above the visit list. It has one row per lane from Refine to Ship that the
  card has been in, in board order, with a lane's visits added together. The columns are Time, Claude worked, Waited
  for you and Tokens, where Tokens is the page's `laneTotals` from the tokens it already reads. Under them is a
  **Total** row. For a sized card, an **Expected for a small card (4 landed)** row follows with the size's expected
  figures from `/api/sizes`, or a line saying none has landed yet. Above the table, the size line reads: "Size: minor, by the product owner · small,
  by the planner: touches the database and the page." Below it, one muted line says what the rest of the time was.
  Cells that weren't recorded say "Not recorded", and an unsized card has no size line and no Expected row.
- The open visit's chips add "Claude worked 12 min" and "Waited for you 30 min", or "not recorded", outside Ideas and
  Done.

### Docs

CONCEPT.md: the Board table (Plan, Check and Try it move on past a lane the route leaves out), the Refine row and
Where You Come In (the size and the recommended route at Good, with its switches, and Spec's Put back), what a card
carries (its size and every change to it), Amendment ("carries through Spec, Plan, Build, Check and Try it"), Spec
Issues During the Build (the batch "once Check passes"), Hands Off ("Between your sign-off and Try it"), Lane Actions
and Ship (Move on and Back to Try it put Try it back on the route), The Page's Card, Home and History, and Open
Question 1, which this answers for Mockup, Plan, Check and Try it. ARCHITECTURE.md: the Roles table and `ROLE_TURNS`
(`size_card`), Role reports (the planner's `size`), Card Moves (the rows for a left-out lane, Move on, Put back), Lane
Actions (`route`), the Spec keeper section (a keeper-only Check visit), Restarts (its recovery starts the batch, never
a reviewer), Data Model (`Card.size`, `Card.route` with `recommended`, `skip` and `flipped`, `NeedsYouSpan`, the
`size` event, the `needsYouSince` setting) and the API (`GET /api/sizes`, `PATCH /api/cards/:id/route`).
DESIGN-PRINCIPLES.md: the card page table (no Plan or Check panel for a lane the route left out). PRODUCT.md: its two
"Between sign-off and Try it" lines, in Positioning and in the Hands Off sentence, which now hold only for the lanes a
card takes. A changelog entry, `size-and-route`, and one for this amendment, `route-leaves-out-lanes`.

## Open questions

- **Q:** Which size should a landed card count under, its final size or the product owner's? **Default:** the final
  one. The planner's size is better informed, so the groups stay cleaner, and the product owner calibrates from the
  table it's shown.
- **Q:** Should the expected figures come from every project, or only from the card's own? **Default:** every project.
  The samples are small, and one person's hive sizes cards the same way everywhere.

## Alternatives considered

- **Size and route as fields in `write_brief`.** Every brief call would carry nullable fields until the first
  answers, the brief would mix what to build with how big it is, and the planner's change would need a second source
  of truth. Rejected.
- **Waiting for you as the stay minus turn time.** This would count limit waits, the queue, and questions open
  mid-turn under the wrong heading. Spans are one table, written where state already changes.
- **Store each card's totals when it lands.** History and the stats would compute the same numbers in two places, and
  those could drift apart. A Done card's rows never change, so an in-memory cache does the same job.
- **The planner also sizes a card that reaches Plan unsized.** Rejected in review: since the product owner now has to
  size before its first `ready`, the planner only changes sizes.
- **A separate median for each time.** Rejected in review: with few landed cards, the three times could come from
  three different cards and contradict each other.
- **Leaving out Try it alone, or deciding it when Check passes, or the hive following the recommendation by itself.**
  Rejected in Amendment 1: any lane that doesn't fit may be left out, and you pick the whole route once, at Good, as
  for Mockup.
- **Move on to Ship on a card that left out Try it, with or without asking first.** Rejected in review: Move on means
  Check didn't vouch for the build, so it always goes to Try it.
- **A changed recommendation resets all three switches, with or without a line saying so.** Rejected in review: it
  would undo a switch you flipped yourself.
- **The route fixed at Good, or switches live both ways until sign-off.** Rejected in review: a lane can be put back
  until sign-off, never left out after Refine.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead builds the shared types (`CardSize`, `SIZE_GUIDE`, `CardTime`, `SizeStats`,
  the `route` input in `laneActions.ts`) and the backend: `size_card`, the `ready` check in `setStatus`, `PLAN_SCHEMA`, `needs_you_spans` in
  `db/index.ts`, `history/time.ts`, the visits additions, `GET /api/sizes`, and the two role files. Then, in
  parallel: one subagent builds the page against those types (`components/CardSize.*`, `pages/History.*`,
  `BriefPanel.tsx`, and the wiring in `Card.tsx`), and another updates CONCEPT.md and ARCHITECTURE.md and writes the
  changelog entry.
- **Opus 5.5 lead, Sonnet 5.5 for both chunks.** The spans and the time arithmetic are the `(new)` decisions and need
  judgment. The page and the docs follow settled types and this spec.
- **Amendment 1:** the lead takes the `(diverges)` move rules (`board/moves.ts`, the sign-off, Build and Check paths in
  `hive.ts` with Move on and the keeper-only Check visit's Retry and recovery, `size_card`'s `skip` and `flipped`,
  `PATCH /api/cards/:id/route`, the developer's no-plan messages and `roles/developer.md`). One Sonnet 5.5 subagent
  builds the switches, Spec's Put back, Home's line and `skippedLanes()`; another updates the docs and the changelog.

## Amendments

- 2026-12-03: The route can now leave out Plan, Check and Try it as well as Mockup, recommended by the product owner and
  picked with switches in Refine before Good, and put back from Spec until sign-off. You found Try it made no sense for
  this card, and chose any lane that doesn't fit, decided at the same point as Mockup.
