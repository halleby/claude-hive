# Worktree setups take turns

One worktree setup runs at a time across the hive. The others wait in one queue. On 2026-12-16 nine setups
started within three minutes, each ran its own `npm ci`, and all nine ran past the 10-minute limit. Alone, a setup
takes 2–6 minutes. The queue sits at the entrance of `startSetup` in `packages/backend/src/hive.ts`, so every path
that starts a setup joins it. A card whose Build, Check or Try it waits for its setup goes first. The queue keeps
its tickets in the database, so it survives a restart.

## Outcome

**What you get:**

- One setup runs at a time across all projects. Each setup gets the machine to itself and its full 10 minutes.
- A card in Build, Check or Try it gets its setup before cards still in Refine, Mockup, Spec or Plan.
- A setup that has to wait adds one note to the card's chat, and Try it's "Preparing…" line reads
  "Waits its turn · 3rd" while it waits.
- A restart, Stop, Park, Drop, Delete or the plan's usage limit never leaves the queue stuck. While the limit
  holds, Try it refuses Prepare it again and names when the limit resets.

**How to verify:**

These checks need setups that run for minutes, such as a claude-hive card's, whose `npm ci` takes 2–6 minutes. A
small app whose setup ends in 30 seconds empties the queue before the steps are done.

- Start three ideas within a minute. The second and third cards' chats each say the setup waits its turn, 1st and
  2nd. The Sessions page shows at most one setup session working at any time.
- While one setup runs and two cards in Refine wait, press Prepare it again on a card in Try it. Its line reads
  "Waits its turn · 1st", and its setup starts next, before the two cards in Refine.
- Restart the hive while two setups wait. After the restart, both run one after the other. Neither card says "The
  hive stopped before it finished."
- While one setup runs and a card in Refine waits, press Prepare it again on a card in Try it. Send that card back
  to Build with a bug. Where Send back is refused, as on a card with no spec writer, use Back to Build on its error
  line. Press Stop in Build. The setup ends as stopped, the developer starts, and the Refine card's setup starts
  next.

## The result

- **What:** Worktree setups that run one at a time across the hive.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **The queue sits at `startSetup`'s entrance** (extends). `startSetup` becomes the join. Its body today becomes
  `runSetup`, which only the queue's pump calls. So every caller joins unchanged: the Refine entry, the Build
  entry, `setupAgain` (Prepare it again) and `retryOnLift`.
- **A ticket on the card** (reuses). A new column `cards.setup_ticket` holds the card's ticket while its setup
  waits, as `cards.queue_ticket` does for Land on main. The place is worked out from the tickets and never stored.
- **A waiting setup reads as running** (reuses). `SetupReport.status` is `"running"` from the join to the end. So
  Build, Check's tester, Try it's seeder and app, and `setupAgain`'s refusal wait for a queued setup with no change.
  There is no new status value to check in the 31 places that read `setup.status`.
- **Order: Build, Check and Try it first, then by ticket** (new). The pump reads each card's lane when it picks,
  so a card that enters Build while its setup waits moves ahead. The order is a pure function, `setupOrder()`, in
  a new `packages/backend/src/board/setupQueue.ts`.
- **One slot, held in memory** (new). `Hive.setupsRunning`, a set of card ids, holds the setups that run. The pump
  starts the next setup only while the set is empty. Every way a setup ends frees its place.
- **The 10 minutes start when the pump starts the setup** (extends). The timer moves from `startTurn` to
  `runSetup`, so it also covers the steps before the session. A hang in `git` there can't hold the queue.
- **The queue waits for the restart gate and the plan's limit** (diverges). Today a setup is a background turn and
  starts under the limit hold, then hits the limit at once. Now the pump starts nothing while the gate is up or the
  hold stands, as Land on main's queue waits for the gate.
- **A new page event, `setup.place`** (new). It carries one card's place and goes only to cards whose place
  changed. Home doesn't listen to it, so a moving queue doesn't reload Home. Home reloads on every `setup.updated`.
- **Pacing comes back, for setups only** (diverges). `2026-11-28-no-lane-limits` removed all pacing. This card adds
  one queue for setups. No lane and no other turn gets a limit.

## Goals

- Every setup finishes inside its 10 minutes when several cards start together.
- Work that waits for a setup isn't stuck behind cards that don't need theirs yet.

## Non-goals

- The seeder, which shares the 10-minute limit but installs nothing.
- The developer's own installs in Build, and Ship's tests on the squash.
- A setting for how many setups run at once.
- Faster installs, such as a shared `node_modules` or npm cache.
- The queue on Home, Board tiles or Home entries. Home's Try it entry keeps "App starting…".

## Design

### Joining

`startSetup(cardId)` keeps its guards: no worktree, or a setup already running or waiting, does nothing. Then, in
one step:

- It does what the start does now before any await: clears the old setup sessions' `retryOnLift`, keeps
  `previousSetup`, writes `noSetup()` (status `running`) and clears `setupStopped`.
- In Try it, it stops the app and the run-once, as the start does now. It first reads a failed run-once's
  command, reason and output for the setup's message. The old app doesn't keep running on a setup that is being
  replaced. While the limit holds, `setupAgain` refuses before this step (see The limit and the restart gate).
- It gives the card `setup_ticket = HiveDb.nextSetupTicket()`, one more than the highest ticket any card holds.
- It runs the pump.

When the setup has to wait, the join adds one note in the card's current lane:

> The worktree's setup waits its turn, 3rd in the queue. One setup runs at a time across the hive.

A setup that starts at once adds no note, as now. The 1st place is the setup that starts next.

The join note is an aside, written with `addAside`, an eighth beside the seven that
`docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md` lists. So a setup that joins after Retry all or
Prepare it again never hides a stopped card's Retry.

The note keeps the place the card had at the join, such as "2nd in the queue". The hive doesn't change it when the
queue moves. Only Try it's line follows the queue as it moves.

### The pump

`pumpSetups()` is safe to call from anywhere. It does nothing while the restart gate is up, the limit hold stands,
or `setupsRunning` isn't empty. Otherwise it takes the first card in `setupOrder()`. It clears that card's ticket,
adds the card to `setupsRunning` and runs `runSetup`. A card with no worktree is passed by: the pump clears its
ticket and takes the next card, as `landNext` clears the ticket of a card that left Ship. A card loses its worktree
while its setup waits when it lands on main, after Prepare it again and Accept & land on main. `runSetup` is today's body after the "marked running" line:
ports, the data folder, the file list, the session and its turn.

**The 10-minute limit starts in `runSetup`,** when the pump starts the setup, not at the join. So it also covers
the steps before the session, where `listLocalFiles` runs `git` with no timeout of its own. At the end:

- a session that runs is interrupted as now, and ends "It ran longer than 10 minutes and was stopped.";
- a setup still in a step before its session ends at once with the same reason, through `endSetup`, which frees
  the slot. When the hung step returns, `runSetup` stands down and starts no session.

A setup turn that starts without this timer arms its own in `startTurn`, as now: a turn resumed after a restart,
or a held turn that starts after the gate goes down. The seeder keeps its timer in `startTurn`.

`setupOrder(cards)` takes the cards with a ticket. Cards in `build`, `check` or `tryit` come first, then the others.
Each group goes by ticket. A card in Ship or Plan is in the second group. Paused cards stay in the order (see Open
questions).

**The slot frees on every end.** One release, `releaseSetup(cardId)`, takes the card out of `setupsRunning`, clears
its ticket, sends the new places and runs the pump. These call it:

- `endSetup`, for every outcome: done, failed, stopped, the 10-minute limit, no free ports, an error;
- each early return in `runSetup` when it stands down for a Park or a worktree that changed;
- Park, Drop and Delete, for a card that waits or runs.

**A safety net:** the pump first drops any card in `setupsRunning` that no longer exists, or whose `setup.status`
isn't `running`. A missed release then can't hold the queue for good.

`startTurn` adds the card to `setupsRunning` for every setup turn. That covers a setup turn resumed after a
restart, and a held setup turn that starts after the gate goes down.

### Leaving the queue

Everything that ends a running setup today also takes a waiting one out:

- **Stop,** where it ends a setup today: in Build, and in Check while the tester waits for the setup. `stop()`
  calls `endSetup(cardId, { reason: "It was stopped." })` at once. So Build goes ahead and the waiting tester ends
  stopped, as for a running setup.
- **Park and Drop** write `setupTicket: null` in the reset they already make (beside `queueTicket: null`), then
  release.
- **Delete** removes the row, and with it the ticket. The hive then releases the card.

Stop in Refine, Mockup or Spec ends the talk reply and doesn't touch the setup, as now.

### The limit and the restart gate

A setup that hits the limit ends as it does now. `endSetup` marks it failed, notes that it runs again when the
limit lifts, and the turn's end stamps `retryOnLift`. Its release frees the slot, and the pump then waits for the
hold. When the limit lifts, `carryOnAll` runs `retryOnLift`, which calls `startSetup`. So the setup joins the queue
again with a new ticket. `carryOnAll` runs the pump at its end. `afterGateDown` runs it too, as it carries on Land
on main's queue.

A setup that waits while the hold stands stays in the queue with no note about the limit. It starts once the hold
lifts.

**Prepare it again is refused while the hold stands.** `setupAgain` throws a 409 before the join, so Try it's app
keeps running on the earlier setup: "The plan's 5-hour limit holds. Prepare it again after it resets at 15:50."
It names the limit with `limitWords` and the reset from the hold. With no reset known, the second sentence reads
"Prepare it again once it lifts." Outside the limit, a Try it card goes first, so it waits at most for the setup
that runs.

### Restart

- The sweep in `recoverAfterRestart` that marks a running setup failed passes by a card with a `setup_ticket`. Its
  setup stays in the queue and starts in its turn.
- A setup turn cut off by the restart is resumed as now, and holds the slot through `startTurn`.
- A setup that had left the queue but not started its turn (ports, file list) still ends "The hive stopped before
  it finished.", as now. That window lasts seconds.
- The pump runs once at the end of the recovery.
- `previousSetup` stays in memory. A re-run that waits across a restart and then fails loses the earlier setup, as
  a re-run cut off by a restart does now.
- The first start after this lands may resume several cut-off setups at once. They all hold the slot, and the pump
  starts nothing until all of them end.

### What you see

- **The places.** `CardDetail.setupPlace: number | null` is the card's place in `setupOrder()`, or null when it
  has no ticket. The event `{ type: "setup.place"; cardId; place }` goes to each card whose place changed: after a
  join, a start, a release, and a lane change of a card with a ticket. `cardState.ts` stores it in the detail.
- **Try it.** In `TryItPanel.tsx`, the running setup's line reads `Waits its turn · ${ordinal(place)}` while
  `setupPlace` isn't null, and "Preparing…" after that. `ordinal` is the shared helper Land on main's queue uses.
- **Build** keeps its note "Build waits for the worktree's setup. Stop ends it, and Build goes ahead." A setup that
  Build started adds the join note after it.

### Docs

- `docs/CONCEPT.md`, Worktrees: "Setup starts at once" becomes "Setup joins one queue": one setup at a time
  across the hive, with Build, Check and Try it first. `PRODUCT.md` follows it if it names the start.
- `docs/CONCEPT.md`, The plan's usage limit: a new line, "A setup waits in the queue while the limit holds, and
  starts once it lifts. Prepare it again is refused meanwhile, with when the limit resets."
- `docs/CONCEPT.md`, Pause: a new line, "A setup that waits its turn still starts on a paused card, as a running
  setup finishes." So "A paused card starts nothing" keeps its one exception in words.
- `docs/architecture/sessions.md` (the limit, the restart), `data-model.md` (`setupTicket`), the event list in
  `parts.md`, and `docs/concept/the-page.md` for Try it's line.

## Open questions

- **Q:** Should Stop in Refine, Mockup or Spec also take a waiting setup out? **Default:** no. Stop there ends the
  talk reply, and it never touched the background setup.
- **Q:** Should the pump pass a paused card's setup by until Resume? **Default:** no. A setup isn't a card turn:
  Pause already lets a running setup finish, and `startTurn` lets a background setup pass a pause.
- **Q:** Should a setup that hit the limit keep its place when it joins again? **Default:** no, it goes to the back
  with a new ticket. A card in Build, Check or Try it still goes first.

## Alternatives considered

- **A queue per project.** Rejected: on 2026-12-16 the nine setups came from two projects, and `npm ci` competes
  for the whole machine's CPU, disk and network.
- **A lock around the install only.** Rejected: the session runs its own commands, so the hive can't see where the
  install starts or ends.
- **Let setups start under the limit hold.** Rejected: each would hit the limit at once and add a note to every
  waiting card.
- **A new status `"queued"`.** Rejected: 31 places read `setup.status`, and each "wait for the setup" check would
  need to learn it.
- **Stop Try it's app only when the setup's turn starts.** Rejected: the earlier setup would have to stay on the
  card while the new one waits.
- **Let a waiting setup leave the queue in Try it.** Rejected: it needs a new button in Try it.
- **Keep Prepare it again at the limit, and name the limit in Try it's line.** Rejected: the app stays down until
  the reset, which can take hours.
- **A short limit of its own for the steps before the session.** Rejected: two timers per setup, where one does.
- **No limit for the steps before the session.** Rejected: a hang there holds every setup until Park, Drop, Delete
  or a restart.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** The work is one code path in `hive.ts`: the join, the pump, the releases and the
  restart sweep, which all depend on each other. The new `board/setupQueue.ts`, the DB column, the event and Try
  it's line are a few lines each. A subagent would have to learn the whole setup path to take any of them.

## Amendments

- 2026-12-19: How to verify, bullet 4, names a waiting Refine card and Back to Build where Send back is refused. Check's tester couldn't follow it on a card with no spec writer, and the places it checks needed a third card.
- 2026-12-20: Design, Joining, says the join note is an aside. The asides spec landed after this one, and a plain note would hide a stopped card's Retry.
- 2026-12-20: How to verify says its checks need setups that run for minutes. A small app's setup ends in 30 seconds, before the steps are done.
- 2026-12-20: How to verify, bullet 4, ends with the Refine card's setup starting next, and Design, Joining, says the note keeps its place from the join. You chose to keep it as built: only Try it's line shows a live place.
