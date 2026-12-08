# Take in Martin's 11 newest commits

Port by hand the 11 commits on Martin's main after `775f990`, up to `aa1618f` (4–6 Dec): the ARCHITECTURE split,
three role rules, the amendment with nothing to build, usage per subscription with Refresh, the Pause before the
planner switch, and three phone commits. Martin's code, commit messages and specs are the design; each part is fitted
to the fork's Pause, route, skins, Android phone and Meshnet. The look is the approved mockup,
`docs/mockups/take-in-the-newest-commits-from-martins-a33f90/` (start at `index.html`).

## Outcome

**What you get:**

- `docs/ARCHITECTURE.md` is a core of about 30k characters. Its long sections are files in `docs/architecture/`, and
  CLAUDE.md says to read a part before you touch its area.
- Setup prepares the project's own app and builds what it serves from the worktree, the developer's subagents work in
  the card's worktree, and an amendment with nothing left to build goes from Plan straight back to Try it.
- The Usage page has Refresh, says "Claude Code is signed in to Hallaxy 💫 · Max plan", and lists Other subscriptions
  with their last known usage, its age and Forget. No email shows or leaves the backend.
- Spec has a **Pause before the planner** switch in place of Sign off & pause, and every sign-off honours it once. On
  the phone the header shows the usage meter (or a red limit note), New idea is a +, ☰ has the limit line, Retry all
  and "Signed in to", and New idea's form ends on the keyboard with its buttons pinned.

**How to verify:**

- Open a new Claude Code session in the worktree: it gives no large-memory-files warning, and CLAUDE.md, CONCEPT,
  the ARCHITECTURE core and DESIGN-PRINCIPLES together are under 140,000 characters.
- In Try it, Send back feedback that the reader reads as a spec point but that leaves nothing to build: the card goes
  Spec → Plan → Try it with "Back from Amendment 1 with nothing to build", and its History has no Build or Check
  visit for it. A plain question that asks for no change still waits in Try it, as before this card.
- On the Usage page, press Refresh: it reads "Reading…", then the numbers update. `GET /api/usage` holds no `@`.
  Sign in to another account and press Refresh: the old one moves to Other subscriptions, and Forget removes it.
- Turn the switch on, then Review & sign off a spec the review asks nothing about: the card waits paused in Plan, with
  no planner session, and the switch is off. On the Android phone, the header meter opens Usage, New idea keeps
  Add, Add & start and Cancel above the keyboard, and the card page's and a project chat's reply boxes stay usable
  with the keyboard up. The backend, shared and frontend suites pass on Windows.

## Key decisions

- **Each commit is ported by hand** (reuses). As in `upstream-through-2fa3303` and
  `upstream-seven-independent-commits`: no merge of upstream, and one changelog entry names what came in.
- **The split takes Martin's eight parts, then four of the fork's own** (extends). The fork's file is 184k, not
  Martin's 162k, so Martin's eight sections leave a 57k core. Overview's parts table, Git, Preview Service and Time
  Worked and Waited move too, until CLAUDE.md and the three docs are under 140k together. The 10k left over is for
  the person's own CLAUDE.md and memory, which count in the same total.
- **A subscription is keyed by a hash of its organization** (diverges from Martin). A personal organization's name
  holds the email ("…@gmail.com's Organization"). So the store and the page get `id`, the first 16 hex of the name's
  SHA-256, and a display name: never the email, and the organization name only when it holds no address.
- **The personal subscription shows the Claude username** (diverges from the brief). You asked for it in Mockup.
  `accountInfo()` sends no username, so a slim `.claude.json` reader stays, for `displayName` and
  `organizationName` only. The match is in memory and nothing else leaves the file. Without a match, or with a
  `displayName` that holds an `@`, the name is "Personal".
- **The signed-in line stays at the Usage page's top right** (diverges from Martin). The mockup keeps the fork's
  "Claude Code is signed in to …" line. Martin's Signed in badge inside Plan limits isn't taken.
- **The switch is a card field that the sign-off reads at the move** (breaking). `Card.pauseBeforePlanner`, read in
  the synchronous step that writes the move. It writes the fork's own `CardPause { signoff: true }`. The
  `signoff-pause` lane action and `POST /signoff { pause }` go, and a stale page's `{ pause }` gets 400. Every caller
  is in this repo.
- **A card the switch pauses stays off Home** (diverges from Martin). It behaves as Sign off & pause does today: no
  "Plan · paused" entry and no notification, with Resume and Back to Spec. Back to Spec now takes an open amendment
  over (extends, from Martin).
- **The phone meter is a layout of the fork's `UsageMeter`** (extends). It gains `layout: "line" | "stacked"`, and
  ☰'s own `PhoneUsage` section stays. Home, + and ☰ keep 44px targets (diverges from Martin's 32px).
- **The keyboard is handled by the viewport meta tag** (diverges from Martin). `interactive-widget=resizes-content`
  makes Chrome on Android shrink the layout viewport above the keyboard. So no script measures the screen. Martin's
  `useVisibleScreen` is an iPhone fix, and the fork's phone is Android only.

## Goals

- Bring in the 11 commits' behaviour without breaking a fork rule: role tokens only, line icons, lane actions in
  `laneActions.ts`, Pause's gates, the route's left-out lanes, Windows, and Meshnet.
- Stop the large-memory-files warning, and leave a rule that keeps it away.
- Let the next intake start after `aa1618f` from one changelog entry.

## Non-goals

- Upstream's commits after `aa1618f`: `1fac36e` (the iPhone status bar) and `6e6a749` (which subscription to switch
  to). The next intake reads them.
- Anything iPhone only: `StatusBarStrip`, `env(safe-area-inset-top)`, Safari's status-bar tint and `ui/Sheet`.
- The email anywhere: on a page, in the API, in `hive.db` or in a log.
- The amendment shortcut on a route that leaves out Plan. There is no planner to say nothing is left, so the
  developer gets the amendment as now.
- Feedback that is only a question and asks for no change. The feedback reader knows only `bug` and `spec`, so it
  reports blocked, and the card waits in Try it with "couldn't read your feedback". Teaching the reader such
  questions changes how every card's feedback is read, so it is an idea of its own.
- Splitting DESIGN-PRINCIPLES.md or CONCEPT.md.

## Design

### What comes in

| Commit | What comes in | Fitted to the fork |
| --- | --- | --- |
| `68295e0` | ARCHITECTURE's long sections into `docs/architecture/` | Redone on the fork's text, with four more parts |
| `bf2717f` | The developer never starts an `isolation: "worktree"` subagent | As written |
| `db9cdf7` | Setup prepares the project's own app | As written, and CONCEPT's setup bullet |
| `bd3016b` | Setup builds what the app serves from the worktree; every port on the card's ports | As written |
| `d74d66b` | An amendment with nothing to build goes back to Try it | Through the fork's `moveToTryIt` and `openTryIt` |
| `691942b` | The signed-in subscription, and the others' last known usage | Hashed key, no email, the username, the top-right line |
| `a7a29f7` | Refresh on the Usage page | As written |
| `aa1618f` | Pause before the planner, honoured by every sign-off | On `CardPause.signoff`, off Home, Plan-less routes |
| `73f7954` | The phone header's meter and red note, + for New idea, ☰'s limit and Signed in, the fixed usage file | The fork's ☰ section, 44px targets |
| `48e273b` | Phone forms end on the keyboard, buttons pinned | The viewport meta tag; no status-bar parts |
| `7f87616` | In progress packed under the entries on the phone | Nothing to port: the fork's phone Home already does it |

### The ARCHITECTURE split (`68295e0`)

**What moves.** Martin's eight sections become files with his names, so later intakes map one to one: `sessions.md`,
`card-moves.md`, `questions-and-permissions.md`, `restarts-and-long-waits.md`, `spec-keeper-and-review-gate.md`,
`data-model.md`, `api.md` and `frontend.md`. Then the fork's own, in this order, until the budget holds:
`parts.md` (the Overview table's rows in full, and the rest of the REST and SSE paragraph after its first lines),
`git.md`, `preview-service.md` and `time-worked-and-waited.md`. If the four don't reach the budget, Project
Structure (5.8k) moves next, to `project-structure.md`. Roles and Tech Stack stay, since code comments and
upstream's core cite them.

**The budget** is 140k for CLAUDE.md, CONCEPT, the core and DESIGN-PRINCIPLES together, measured after this card's
own doc edits. Today the first three without the core are 106.4k, and the core after the twelve parts is about
31k to 32.5k, so this card's own additions have 1k to 2.5k.

**What stays.** The core keeps every heading, each moved one with one line that names its file and what it holds, as
upstream's core does. Overview keeps its diagram, the REST and SSE paragraph's first lines and one sentence per part.
The core keeps Roles, Lane Actions, Versioning, Tech Stack and Risks, and Project Structure unless the budget moves
it. So a citation such as
"ARCHITECTURE.md, Card Moves" in 105 specs and changelog entries still leads to the file. The move is word for word,
and is checked by a round trip: put each part back under its heading, and the result is the file it came from.

**The rules.** In CLAUDE.md, the ARCHITECTURE line gains "Its longer sections are files in `docs/architecture/`,
which aren't loaded: read the one for an area before you touch it." A new line says: "CLAUDE.md and the docs it
loads stay under 140k characters together: when they'd pass it, move another ARCHITECTURE section into
`docs/architecture/`." `packages/backend/CLAUDE.md` points its Card Moves test rule at `card-moves.md`. The code
comments that cite a moved section name its file: `board/moves.ts`, `routes/api.ts`, `sessions/sdkRunner.ts`,
`spec/reports.ts` and `units.test.ts`.

**Order in the build.** The split lands first, so this card's own doc edits go into the parts.

### Setup and the developer (`bf2717f`, `db9cdf7`, `bd3016b`)

`roles/developer.md` gets Martin's "Subagents work in this worktree" bullet after Chunks. `roles/setup.md` gets "The
app" before Picking files and "Built files come from this worktree" after it. Its "Use only the card's ports" line
becomes Martin's, which counts the ports the app opens later and reports any that can't move in `shared`.
`roles.test.ts` checks the three texts, as Martin's tests do, and also checks the developer's line. CONCEPT's
Worktrees bullet on setup gains Martin's sentence on the project's own app.

### An amendment with nothing to build (`d74d66b`)

As Martin's:

- `parsePlanReport` accepts a `done` plan with no steps. `laneAfterEmptyPlan` in `board/moves.ts` decides. Outside an
  amendment, the card stays in Plan with "The planner returned a plan with no steps." and Retry and Back to Spec.
- An amendment at step `plan` goes to Try it only when three things hold. Every feedback point is `spec`, and there
  is at least one. No keeper fixes are held. No tracked file but the spec changed since the amendment's `base`,
  committed or not (`git.changedSince`). A git error counts as changed.
- When any one fails, the empty plan goes to Build as any plan does. `planText` says "(None: nothing in the amended
  spec is left to build.)", so the developer works from your feedback and the held fixes, and Check runs.
- The amendment planner's message adds "When the branch already builds the amended spec, report `done` with no
  steps."

Fitted to the fork:

- **`onPlannerEnded` becomes async** and awaits the diff. After the await it checks that the card still exists and
  is in Plan on the same amendment, as Martin's does, so a Park or a Delete meanwhile moves nothing.
- **The planner's size counts:** `resizeByPlanner` runs for an empty plan, as for any `done` report.
- **`backToTryItUnbuilt`** sets the amendment's step to `after` and notes in Plan "Nothing is left to build for
  Amendment <n>, and the code is as Check passed it, so the card goes back to Try it without Build or Check." Then
  it calls `moveToTryIt(cardId, "plan", { feedback: null }, note)`. `moveToTryIt` gains the optional note, added
  in Try it after the move. `openTryIt` then starts the app on the seed made this start, with no new seeder run.
  `Card.plan` and `Card.check` stay, so Try it's guide shows the tester's last round.
- **The route:** an amendment always has Try it on its route, since Send back happens in Try it, and Move on and
  Back to Try it put Try it back. The shortcut skips Check, so a route without Check changes nothing.

### Usage per subscription, Refresh and the fixed file (`691942b`, `a7a29f7`, part of `73f7954`)

**The read.** `SdkUsageSource.read()` calls `accountInfo()` on the `/usage` query it already runs, as Martin's does:
the rejection handler is attached at the call, and the answer is awaited after the messages, raced against the
read's 30 s deadline. `UsageRead.account` is the raw `{ organization, email, subscriptionType }` (in memory only),
`"none"` when it answered with no organization, or `null` when it failed or didn't answer.

**The subscription.** `usage/subscription.ts` turns it into the shared `UsageAccount`:

```ts
interface UsageAccount { id: string; name: string; plan: string | null }
interface SubscriptionUsage extends UsageAccount { windows: UsageWindow[]; readAt: string }
```

- `id` is the first 16 hex characters of the SHA-256 of the trimmed organization name.
- A subscription is personal when its organization name holds the account's email, compared case-insensitively,
  or any `@`. `AccountInfo.email` is optional, and an email can differ from the address in the name, so the `@`
  check catches what the email check misses.
- `name` is the organization for a subscription that isn't personal. For the personal one it is `.claude.json`'s
  `oauthAccount.displayName` when that file's `organizationName` is the same organization and the `displayName`
  holds no `@`. Otherwise it is "Personal". A test covers a read with no `email` whose organization holds an address.
- `plan` comes from `subscriptionType`: `max`, `pro`, `team` and `enterprise`, with or without "Claude ", become
  "Max plan", "Pro plan", "Team plan" and "Enterprise plan". Any other type is shown as sent, and none is null.
- `usage/account.ts` keeps `claudePaths` and becomes `readClaudeUser(file)`, which returns
  `{ displayName, organizationName } | null`. `readAccount` and its `organizationType` map go.

**What the hive keeps.** Martin's `SubscriptionStore`, in the `usageSubscriptions` setting, keyed by `id`. Each entry
is `{ name, plan, windows, readAt }`, from the last `ok` read under that subscription. A damaged entry is dropped when
the store is built. `UsageService.apply()` follows Martin's table: a failed read that names another subscription
swaps the held windows for its stored ones, or for none. A read that answered with no organization clears the
signed-in subscription. A failed read whose call didn't answer leaves things as they were. An `ok` read whose call
didn't answer names no subscription and stores nothing, as Martin's does. For that one read, Plan limits names
nobody, and the same subscription can also show under Other subscriptions until the next read names it.

**What the page gets.** `UsageInfo.account` (`UsageAccount | null`) and `others` (every stored subscription but the
signed-in one, sorted by name), through `GET /api/usage` and `usage.updated`. After a restart, the held read starts
empty, the header meter waits for a fresh read, and every stored subscription is under Other subscriptions.
`DELETE /api/usage/subscriptions/:id` forgets one, sends `usage.updated`, and answers 404 "No such subscription."
when the id isn't stored.

**The Usage page** follows `usage.html`:

- The top right says "Claude Code is signed in to <name> · <plan>".
- **Other subscriptions** is a panel after Plan limits, with the subtitle "Last known usage, read while you were
  signed in to each." Each subscription has its name, plan, "Read <when> · <age>", Forget, and its windows.
- A window whose reset passed after the read shows an empty bar and "Reset at <time>, after this read". The page and
  the meter pass the others' resets to `useCountdownNow`, so both clocks flip on the same second.
- The header meter's tooltip starts with "Signed in to <name> (<plan>)".

**Refresh** is Martin's `UsageService.refresh()`: a read started after the press. It waits for a read in flight
first, and presses during the wait share one follow-up read. `POST /api/usage/refresh` answers once the read is
applied, a failed read's state included. The button sits after "…updated N ago", is compact and secondary, says
"Reading…" while its own request runs, and is greyed while `status` is `reading`. During a refresh after a failed
read, the error line says "Trying again…".

**The fixed file** is Martin's `usage/fixed.ts`. A `fixed-usage.json` next to the database at startup replaces every
`/usage` read with the file's `UsageInfo`, with `fixedFrom` set. The Usage page says the usage is fixed and hides
Refresh. A `limit` in it is only shown: the limit hold never hears of it, so no card waits and no notification goes.
It is for checking the phone header's widest numbers and the limit note on a test hive; the real hive never has one.

### Pause before the planner (`aa1618f`)

**The field.** `cards.pause_before_planner INTEGER NOT NULL DEFAULT 0`, read into `CardRow.pauseBeforePlanner` and
sent on `CardSummary`. `HiveDb.updateCard` clears it on every lane change. `PUT /api/cards/:id/pause-before-planner
{ on }` calls `Hive.setPauseBeforePlanner`. It answers 400 "on must be true or false." for anything but a boolean,
and 409 "Pause before the planner is set in Spec." outside Spec. Nothing else refuses it, a paused card included.

**The sign-off.** `Hive.signoff(cardId, { auto? })` drops `pause`. After its last await, in the step that writes
the move, it reads `pauseBeforePlanner`. When on, the move writes `paused: { since, turn: null, stopped: null,
leftQueue: false, signoff: true }` as today, and nothing starts. The lane change turns the switch off. So Sign off,
Review & sign off, Send & sign off and an amendment's own sign-off all honour it. An amendment's diff is read
whatever the switch says, which is Martin's known gap: a failed read now refuses a sign-off that would have paused.
The note in the new lane is Martin's, since a sign-off you didn't press can now pause: "Signed off and paused: Pause
before the planner was on. The planner starts when you press Resume." With Plan left out it ends "The developer
starts when you press Resume." A body that carries `pause` gets 400 "Reload the page: pausing is now the Pause
before the planner switch."

**What stays.** `CardPause.signoff`, `pausedAtSignoff`, Resume, and `backToSpecFromPause`. The card stays off Home
and sends no notification. `backToSpecFromPause` gains Martin's change: an open amendment gets `takenOver: true`, so
Sign off is yours. `AmendmentInfo` gains `takenOver`, and `useCardLive` refetches after a hive note in Spec while an
open amendment is not taken over and unsigned.

**What goes.** `signoff-pause` leaves `LaneActionId`, `LANE_ACTIONS.spec`, the labels, the confirm list,
`ENTRY_ACTIONS`, the calls, the frontend's `laneActions.ts` and `icons.json`. `SignoffBody` goes.

**Where it shows.** `components/PauseSwitch.tsx`, on `ui/Switch`, which gains `compact` and `title`. Its title is
Martin's: "When it's on, the next sign-off leaves the card in Plan, paused, until you press Resume. It turns off once
it has paused the card." It flips at once, greys only while its own call runs, and on a refusal puts itself back,
with the server's words under it. It shows wherever the place's action list holds `signoff`:

- The lane bar: a line of its own under the buttons, lined up with their end, before the reason line. `LaneBar`
  gains a `control` prop.
- Not next to Send. Main's one-focus card page (`5a2979e`) shows each lane action once, in the lane bar, and the
  reply row holds the box and Send only. So the card page shows the switch in the lane bar alone.
- Home's Spec entry: right after Sign off, compact. On the phone it is a row of its own under the buttons.

Home's greyed reasons lose "Sign off & pause: …". **The review line** (`ReviewStateLine`) gains Martin's three
endings while the switch is on, such as "· signs off by itself if it asks you nothing, then pauses before the
planner".

### The phone (`73f7954`, `48e273b`, `7f87616`)

**The header,** below 40rem, follows `phone-home.html`: the hive's mark, the meter, Home with its count, a + for New
idea, and ☰. "Claude Hive" goes from view, and the mark's link keeps the name. The Home link's side padding goes from
`--space-3` to `--space-2`. The row never wraps: the meter is the one item that shrinks, its bars first, then it
clips its end.

- **The meter** is `UsageMeter layout="stacked"`: session over week, each with its label, a bar, its percentage and
  its countdown, in one four-column grid (`display: contents` per window). The bar column stretches between two new
  role tokens, `--usage-phone-bar-min` and `--usage-phone-bar-max`. It links to Usage. Reading, unavailable and no
  limits show as one short note, each a link to Usage.
- **While the limit holds,** a red note takes its place ("5-hour limit hit" over "resets 10:50"), from Martin's
  `limitResetShort()`. It is a button that opens ☰, since only ☰ has the cards waiting and Retry all. Its spoken
  name is the desktop's full limit line. `Header` holds ☰'s open state so the note can open it.
- **New idea** shows the `new-idea` icon alone under `usePhoneWidth()`, 44px square, with `aria-label="New idea"`.
  DESIGN-PRINCIPLES' places where an icon stands alone go from eleven to twelve.
- **☰** keeps `PhoneUsage`. While the limit holds, the limit line and Retry all come above the windows. Under them
  is "Signed in to <name> · <plan>", since a phone has no tooltip.

**The keyboard.** `index.html`'s viewport meta gains `interactive-widget=resizes-content`. Chrome on Android then
shrinks the layout viewport, and with it every `dvh` height and fixed panel, to the space above the keyboard. New
idea's and ☰'s phone panels change `100vh` to `100dvh` in their `max-height`. New idea, `IdeaDraftForm` and
`PhaseListForm` wrap everything above their actions row in a box that scrolls on the phone. The actions row stays a
sibling that doesn't shrink, inside the `<form>`, so Enter and submit work as before. Above 40rem the box is
`display: contents`. The form scrolls the focused field into view once the keyboard settles. Add project's folder
list (`ProjectPathInput`) keeps its field in view the same way.

The tag applies to every page on the phone. The card page and the project chat don't shrink with it:
`pages/Card.module.css` and `pages/ProjectChat.module.css` set `height: 100dvh` only above 60rem, and below it
`height: auto`, so the page keeps its content height and the window scrolls. Chrome scrolls the focused reply box
into view above the keyboard. The phone check still covers both reply boxes, since the tag changes the viewport
they sit in.

**`7f87616`** needs nothing. The fork's `PhoneHome` puts Working right under the entries already, as the designer
checked in the running hive. The changelog says so.

### Docs and changelog

CONCEPT (the Spec and Plan rows, Where You Come In, Lane Actions, Pause, Amendment's Plan bullet, Worktrees' setup
bullet, The Page's Usage and phone bullets), the ARCHITECTURE core and its parts, DESIGN-PRINCIPLES (Phone width: the
header, the + and the keyboard; Card page: the lane bar holds the switch; Look: the icon list), and PRODUCT.md where it
states the same facts. One entry, `docs/changelog/2026-12-07-upstream-through-aa1618f.md`, lists the 11 hashes and
how each was fitted. It says that `1fac36e` and `6e6a749` are left for the next intake. It cites
`upstream-seven-independent-commits` (Sign off & pause is reversed), `usage-history-on-the-usage-page` (the account
reader shrinks), `pause-a-card` and `phone-over-meshnet`.

## Open questions

- **Q:** What does the switch say on a route that leaves out Plan, where the pause holds the card in Build?
  **Default:** "Pause before the developer", with the title naming the developer. "Planner" would be wrong there.
- **Q:** Does the fixed usage file come in, though only a test hive uses it? **Default:** yes. It is the one way to
  check the phone's limit note and widest numbers without hitting a real limit.
- **Q:** If `interactive-widget=resizes-content` doesn't keep the buttons above the keyboard in the installed app on
  the phone, or the card page or a project chat is hard to use with the keyboard up, what then? **Default:** drop
  the tag, port Martin's `useVisibleScreen` (`--viewport-height` and `--viewport-top` on `<html>`) for the panels
  and forms, and say so in the changelog.
- **Q:** Do Martin's own specs and changelog entries for the 11 come in as files? **Default:** no, as in the two
  earlier intakes. They stay in upstream's history.

## Alternatives considered

- **Merge upstream's main.** It would bring the comb, Tailscale and the iPhone app, which the earlier intakes left
  out, and conflict with the fork's skins, Pause and phone.
- **Martin's eight parts only.** That leaves a 57k core and about 165k in total, over the 150k warning.
- **Key subscriptions by organization name, as Martin does.** A personal organization's name holds the email, so the
  email would be stored and sent to the page and the phone.
- **Martin's "Plan · paused" Home entry.** The fork's paused cards are off Home. Two kinds of pause would disagree on
  Home and on notifications.
- **Martin's `useVisibleScreen` from the start.** It needs a script on every page, and is built for WebKit. The meta
  tag does the same on Chrome for Android with no script.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 4 chunks.** Chunk A runs first and alone: the ARCHITECTURE split, CLAUDE.md, the
  backend CLAUDE.md and the code comments, with the round-trip check. The lead then settles the shared types
  (`UsageAccount`, `SubscriptionUsage`, `UsageInfo.others` and `fixedFrom`, `CardSummary.pauseBeforePlanner`,
  `AmendmentInfo.takenOver`).
- **In parallel after that:** the lead builds `aa1618f` end to end and `d74d66b`, which share `hive.ts` and
  `db/index.ts`. Chunk B: usage, Refresh and the fixed file (`usage/`, `server.ts`, the usage routes, `Usage.tsx`,
  the meter's tooltip). Chunk C: the phone header, ☰ and the keyboard (`Header`, `HeaderMenu`, `NewIdea`,
  `UsageMeter`'s stacked layout, `IdeaDraftForm`, `PhaseListForm`, `index.html`). Chunk D: the three role files
  and `roles.test.ts`.
- **The lead ends with the integration:** the docs and the changelog, every suite on Windows, and a look in four skins,
  light and dark. The person checks the phone, since the keyboard and the header need the device.
- **Opus 5.5 lead, Sonnet 5.5 for A, B and C, Haiku 5.5 for D.** The lead interprets the `(breaking)` sign-off and
  the `(diverges)` pause. A, B and C transcribe Martin's code into fork files with settled types. D is three text
  edits.

## Amendments

- 2026-12-08: The keyboard paragraph now says the card page and the project chat keep `height: auto` on the phone and
  don't shrink above the keyboard. Below 60rem both pages already set `height: auto`, so the earlier claim was wrong.
- 2026-12-08: What the hive keeps now says an `ok` read whose `accountInfo()` didn't answer names nobody and stores
  nothing, and only a failed read leaves things as they were. The code does as Martin's does, and the spec was silent.
- 2026-12-08: How to verify bullet 2 now uses feedback the reader reads as a spec point, and a Non-goal names plain
  questions as an idea of their own. The person chose to add the feedback reader's handling of questions as an idea.
- 2026-12-08: Where it shows no longer puts the switch next to Send. Main's `5a2979e`, merged in Build, leaves the
  reply row with the box and Send only and shows every lane action once, in the lane bar.
