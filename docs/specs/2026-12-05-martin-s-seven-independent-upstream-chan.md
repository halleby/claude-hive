# Martin's seven independent upstream changes

Port seven of the 26 commits on Martin's main since `2fa3303` by hand, each fitted to the fork's own Pause, skins,
line icons, shared role rules and Windows support: Sign off & pause (`23addbd`), one hive per database (`43dbc0d`),
project order (`5f34c53`), password managers off text fields (`d540053`), talk turns that run again when the usage
limit lifts (`a2f807b`), narration in the chat (`bead3fd`) and a silent empty Home (`7b6466b`). Martin's code and
commit messages are the reference; where the fork already has a part (Pause, the restart helper, `shell.ts`, the
icon set, `roles/shared/`), the port builds on the fork's part and drops Martin's.

## Outcome

**What you get:**

- **Sign off & pause** in Spec: it signs the spec off and holds the card, paused, in Plan with no planner started (in
  Build with no developer started when the route leaves out Plan). Resume starts it; Back to Spec reopens the spec.
- Only one hive runs on a database. A hive whose port is taken exits before it touches a card, and a landing's test
  run ends with the hive.
- Drag a project's heading on Home, or use Space and the arrow keys, and every list of projects follows that order.
- Every text field carries the password managers' ignore attributes. A Refine, Mockup or Spec reply, a setup and a
  project chat that hit the usage limit run again when it lifts. A session's narration reaches the chat. An empty
  Home says nothing.

**How to verify:**

- On a reviewed spec, press Sign off & pause: the card shows paused in Plan, leaves Home, and its Sessions page has no
  planner. Resume starts the planner. On another card, Back to Spec puts it in Spec with no turn, and Sign off stays
  greyed until a new review.
- Start a second hive with the same `HIVE_DB` on another port: it prints "Another hive is already using …" and exits.
  Start one with its own `HIVE_DB` on a taken port: it prints "couldn't listen" and exits. Restart and update still
  restarts the hive on Windows.
- Drag a project to a new place on Home and reload: the Board, the Projects filter, New idea and the Projects page
  list the projects in that order.
- Every one-line field carries `data-lpignore="true"`. A Refine reply that hits the limit runs again after Retry all,
  with "You pressed Retry all. The product owner carries on." With nothing waiting, Home's list is empty. The backend,
  shared and frontend test suites pass on Windows.

## Key decisions

- **Sign off & pause is the fork's Pause** (extends). `CardPause` gains `signoff: true`; there is no separate
  `paused` column and no "Plan · paused" Home entry. Resume starts the lane's role as sign-off would have. Back to
  Spec is offered only on a card that Sign off & pause paused.
- **Nothing starts at a Sign off & pause** (diverges from the fork's Pause gate). The planner or developer isn't
  started and then held: it starts only on Resume, so Build brings in main at Resume, not at sign-off.
- **The one-hive claim is a SQLite lock on `hive.db.lock`** (new). Martin's `db/lock.ts` as written. The operating
  system releases it however the process ends, on Windows too. The claim and the port probe come before anything in
  `server.ts` reads the database, the restart record included.
- **A landing's test run ends with the hive through `killTreeSync`** (extends). `runToEnd` keeps its children, and
  the exit handler ends each tree with `shell.ts`'s Windows-aware kill, never Martin's `process.kill(-pid)`.
- **The setup rule stays as Martin wrote it** (reuses). On Windows the hive runs every command with Git Bash's
  `sh.exe` (`spawnShell`), the shell of the setup session's own Bash tool. So `VAR=x cmd` runs on Windows as on
  macOS, and cmd.exe never runs a setup command.
- **Project order is a `position` column and `fillSlots`** (reuses). Martin's design as is. The grip is a new line
  icon, `grip-vertical`, drawn with `Icon`; the lifted heading takes the popover's depth; positions are custom
  properties set with `style.setProperty` (diverges from "No inline styles", recorded in DESIGN-PRINCIPLES).
- **`TextField` is the one-line twin of `TextBox`** (new). A source check fails on any bare text `<input>`, the
  Pair page's passphrase included.
- **A pending retry is a field on the session** (new): `sessions.retry_on_lift` and `chats.retry_on_lift`, not a
  `Card.waiting`. A paused card keeps its sessions' retries, setup's included, until Resume.
- **The set_status order is one rule in `roles/shared/talk.md`** (extends). The reply comes last, after
  `set_status`; the three role files keep only their own tool order.

## Goals

- Bring in the seven commits' behaviour, fitted so no fork rule breaks: lane actions in `laneActions.ts`, role tokens
  only, line icons only, `TextBox` and Keys rules, Pause's gates, the restart gate, Windows.
- Let the next upstream update tell from one changelog entry which commits are in.

## Non-goals

- The other 19 upstream commits. "Bring in Martin's Check tester, test data and Park" takes its share; the comb,
  Tailscale, the iPhone app and the lane strip colours stay out.
- A merge commit that marks upstream as merged.
- Martin's `paused` boolean column, his "Plan · paused" Home entry, and its notification exception.
- Back to Spec on a card paused any other way.
- Reordering projects on the phone or in a window narrower than 60rem, where the In progress column is hidden.
- Narration in past turns' chat lines and in the Sessions feed.

## Design

### Sign off & pause (`23addbd`)

**The action.** `signoff-pause`, labelled "Sign off & pause", joins `LANE_ACTIONS.spec` after `signoff`. It has Sign
off's rule (`signOffReason`) and Sign off's `confirm` while the spec writer says `waiting`. It isn't primary, so a
collapsed Home row keeps Sign off as its main action. `icons.json` maps it under `laneActions`. The card page's lane
bar, the Send row and Home's Spec entry show it, as every Spec action.

**The sign-off.** `POST /api/cards/:id/signoff` takes `{ pause?: boolean }`, and `Hive.signoff(cardId, { pause })`
runs every check and step as now. With `pause`, the `updateCard` that moves the lane also writes
`paused: { since, turn: null, stopped: null, leftQueue: false, signoff: true }`. The paused span opens on the new
lane's visit, not on Spec's. `startPlanner` and `startDeveloper` aren't called. A note in the new lane's chat says
"You signed off and paused the card. Resume starts the planner." (or "the developer" with Plan left out, after the
existing route note). Review & sign off, Send & sign off and an amendment's own sign-off never pass `pause`.

**The marker.** `CardPause.signoff?: boolean`, missing read as false, so stored pauses stay valid.
`CardPauseInfo.signoff` carries it to the page, and `LaneActionInput.pausedAtSignoff` to `laneActions()`.

**Resume.** `Hive.resume()` runs `paused.turn` when there is one, as now. Otherwise, for a `signoff` pause, it starts
the lane's role as sign-off would have: in Plan, `startPlanner` with an open amendment's diff read again; in Build,
`startDeveloper`. The limit hold and the restart gate still apply, through `startTurn`. A `paused.turn` can exist on
such a card only when a setup's end started the developer meanwhile (`continueBuild`); it wins.

**Back to Spec.** `laneActions()` offers `back-to-spec`, enabled, beside Resume when `pausedAtSignoff`. Any other
paused card still offers only Resume. `Hive.backToSpec()` takes a branch for such a card before `refuseWhileWaiting`:

- In one transaction: `paused: null`, `lane: "spec"`, and the resets the existing path writes (`reviewedSpecHash`,
  `reviewApplying`, `signoffAfterReview`, `shipAfterCheck`, `judging`), with unsettled issues settled.
- A held `paused.turn` is dropped, and its session's `lastMessage` cleared. In Build, an unfinished merge is aborted
  and partial work committed, as the existing Build branch does.
- No turn starts. `watchSpec` runs, and a note says "Back to Spec. Tell the spec writer what to change. The spec
  needs a new review and sign-off." The card needs you, so it returns to Home in Spec.
- An open amendment stays open: step `spec`, its sign-off fields cleared as the existing path clears them,
  `takenOver` as it was, and no amendment turn.

### One hive per database (`43dbc0d`)

**The claim.** `db/lock.ts` as Martin wrote it: `claimDatabase(dbPath, 5000)` opens `<db>.lock` and holds
`BEGIN EXCLUSIVE` on a module-held connection. In `server.ts`, before `new HiveDb`, the folder is made and the claim
taken; a held claim prints "Another hive is already using <db> (it holds <db>.lock)…" and exits 1. Then a throwaway
`net` server probes `127.0.0.1:<port>`, as the hive binds it; an error prints "Claude Hive couldn't listen on
127.0.0.1:<port>: …" and exits 1, before the database opens. The `listen` callback exits on an error too, since
Express 5 hands it there.

**Windows.** SQLite takes the lock with `LockFileEx`, which Windows releases when the process ends,
`TerminateProcess` and `taskkill /F` included. The 5 s wait covers `tsx watch` and the restart helper's hand-over.

**Restart and update.** The old hive's exit handler releases the claim; the helper already waits for its pid to end
and the port to free. A new version that exits on a held claim or a taken port counts as "didn't start", and the
helper rolls back as for any failed start. The helper copies and restores `hive.db`, `-wal` and `-shm` only, never
`hive.db.lock`.

**Test runs end with the hive.** `runToEnd` adds each child to a module set and removes it on `close` and `error`.
`killRunsToEnd()` ends each tree with `killTreeSync(child)`, as `processApps().killAll()` does. The exit handler calls
`apps.killAll()`, `killRunsToEnd()` and `claim.release()`.

**The setup role.** `roles/setup.md` gets Martin's two lines: run the very command you report, with `sh -c` in its
folder, and a variable in front of a command reaches only that command. The first line adds "(on Windows, Git Bash's
`sh`, which the hive runs it with)".

### Project order (`5f34c53`)

**Backend and shared**, as Martin's:

- `projects.position`, backfilled at startup in `created_at` order. `listProjects()` sorts by
  `position, created_at, rowid`. A new project takes one more than the highest, in its own INSERT.
- `PUT /api/projects/order { projectIds }`, routed before the `/projects/:id` guard; 400 unless the ids are distinct
  strings. `fillSlots` (`shared/projectOrder.ts`) fits the shown projects into their stored places, so hidden ones
  keep theirs. One transaction rewrites every row as 0…n−1.
- One event, `projects.reordered { projectIds }`, in the Notifier's `QUIET_EVENTS`.

**Every list follows.** `applyProjectEvent` (`components/projectList.ts`) handles `projects.reordered`,
`project.updated` and `project.deleted`. Its readers: Home's In progress column, the phone's By project list, the
Board in both layouts, `ProjectFilter` and the Projects page. New idea reads the order as it opens. The phone ☰'s
Projects filter and Settings' project switches are gone from main (`4960ca4`), so they follow nothing.

**The drag.** `useProjectReorder` as Martin's: pointer events with a lifted copy, and a grip button for the keys
(Space picks up and drops, the arrows move, Esc puts back and saves nothing). Every project folds to its heading
during the move. One save runs at a time, and a failed save shows "Couldn't save the order: …" in the column. The
grip shows on hover and focus, and only with two projects or more shown.

**Fitted to the fork:**

- **The grip** is `grip-vertical` from the Kubai line catalogue, exported into `icons/svg/` as the icons README says,
  and mapped in `icons.json` under `controls`. `HomeProjectHeading` draws it with `Icon`, in secondary ink, with
  `aria-label` "Move <project>". DESIGN-PRINCIPLES' list of places where an icon stands alone goes from six to seven.
- **The lifted heading** takes the popover's depth, `--color-popover-bg` and `--shadow-popover`. DESIGN-PRINCIPLES'
  depth rule names it beside menus and popovers.
- **Positions** are custom properties set with `style.setProperty`, never a `style` prop. DESIGN-PRINCIPLES records
  the exception under "No inline styles".
- **Motion:** the slide follows `useReducedMotion()` through `data-still`; its still form is the jump. "Two things
  move" becomes three.
- **Esc:** the column carries `data-takes-escape` while a project is picked up.
- **Tokens:** `--reorder-grip-width` and `--reorder-slide` are role names in `tokens.css` that point at primitives,
  so no skin needs a value of its own.

### Password managers (`d540053`)

`components/ui/noPasswordManagers.ts` holds `NO_PASSWORD_MANAGERS` (`data-lpignore`, `data-1p-ignore`,
`data-bwignore`, `data-form-type="other"`). `TextBox` spreads it after the caller's props. `ui/TextField` is
`<input type="text">` with the caller's props, then the attributes. Ten fields swap to it and keep every other prop:
`AddIdea`, `IdeaDraftForm`, `IdeaItem`, `IdeaPanel`, `NewIdea`, `PendingCard`, `PhaseListForm`, `ProjectPathInput`,
`settings/TextsPanel` and `pages/Pair`'s passphrase. The checkboxes (`ProjectFilter`, `ui/Switch`) and
radios (`SoundPicker`, Projects' colours) stay native. The source check in `ui/TextField.test.tsx` fails on any
`<input>` that isn't a literal non-text type, as the bare-`<textarea>` check does. DESIGN-PRINCIPLES' Keys section and
ARCHITECTURE's `ui/` line name `TextField`.

### Retry when the limit lifts (`a2f807b`)

**As Martin's:**

- A talk or setup turn that hits the limit, in `startTurn`'s non-hands-off branch beside `plainLimitLine()`, calls
  `hold.hit()` and sets `sessions.retry_on_lift` to the time. `ProjectChats.onTurnEnded` does the same with
  `chats.retry_on_lift` for a chat turn, not a draft.
- The field clears when a turn starts on the session, on a lane change (a setup's survives `SETUP_RETRY_LANES`:
  Refine, Mockup, Spec, Plan, Try it), in `review()`, when a new setup starts, and with the card's or chat's rows.
- `carryOnAll` runs the waiting cards and the pending retries in one list, oldest first. `retryOnLift()` clears the
  field, then runs the turn with its `lastMessage` and the options `optionsFor` picks, or `startSetup`, or the chat's
  `begin`, after a note: "<why> The <role> carries on."
- A message while a retry waits joins `lastMessage` in `deliver()` and `ProjectChats.send()`, with `heldMessageLine`.
- `server.ts` recovers the chats before the hive. A pending retry with no hold standing after startup runs at once.

**Fitted to the fork:**

- **The Usage limit notification** (diverges from Martin's `quiet`). `LimitHold.hit()` takes
  `notice: "offer" | "told" | "none"`, default `offer`, for a hands-off turn's or the committer's hit. A card's
  Refine, Mockup or Spec reply passes `told`: its Stuck notification told the person, so the limit counts as notified
  and no Usage limit notification is offered for it. A setup and a project chat pass `none`: the hold is set and
  nothing is marked. `LimitHold.cardWaits(cardId)` offers the notification, named after that card, when nobody was
  told of the standing limit yet; `holdBack`, the landing's wait and a hands-off hit on a standing hold call it. So a
  limit a setup or a project chat found first still reaches the person when the first card waits on it.
- **Pause:** `retryOnLift()` keeps the field and writes nothing on a paused card. `Hive.resume()` runs the card's
  pending retries after it unpauses, when no hold stands; while one stands, the lift runs them. A message to a paused
  card is still refused.
- **The restart gate:** the field clears first, and `startTurn`'s gate holds the turn as a `held_turns` row, a
  setup's too; a chat's own gate holds a chat's. Each runs once after the restart.
- **`server.ts`:** `chats.recoverAfterRestart()` moves before `hive.recoverAfterRestart()`, and both stay before
  `carryOnHeld`.

### Narration (`bead3fd`)

`sdkRunner.ts` reads `narration_block_indexes` beside each assistant message's `message`, defensively, and hands a
listed `thinking` block to `onTextBlock`. Check first whether the installed SDK's types declare the field. The
`set_status` description and `sayWaiting()` take Martin's words. In `roles/shared/talk.md`, "End every turn with
`set_status` … after your last write" becomes: your reply comes last, after every tool call; call `set_status` just
before it. The three role files keep their own lines on which tool comes before `set_status`.

### Silent empty Home (`7b6466b`)

`EMPTY_LINE`, its `<p>` and the `.empty` rule go from `pages/ForYou.tsx` and `ForYou.module.css`, with `empty` if
nothing else reads it. `NOTHING_WAITING` and its `<p>` go from `PhoneHome.tsx`; the Needs you heading stays, with no
count. CONCEPT's "With nothing waiting, Home says so in one line." becomes "With nothing waiting, Home's list is
empty." DESIGN-PRINCIPLES' step 7 says `7b6466b` is taken.

### Docs and changelog

CONCEPT, ARCHITECTURE and DESIGN-PRINCIPLES describe all seven: the Spec and Plan rows, Lane Actions, Pause, the
usage limit, the Card Moves table (Sign off & pause, its Resume and its Back to Spec), Data Model (`position`,
`retry_on_lift`, `CardPause.signoff`), API, Startup, Keys, Look. PRODUCT.md follows CONCEPT where it states the same
facts. One entry, `docs/changelog/2026-12-05-upstream-seven-independent-commits.md`, lists the seven hashes and how
each was fitted, cites `pause-a-card`, `usage-limit-hold`, `talk-lane-ready-or-waiting`, `text-box-keys`,
`home-comb-removed` and `upstream-through-2fa3303`, and points to the card "Bring in Martin's Check tester, test
data and Park" for the other 19.

## Open questions

- **Q:** Which icon does Sign off & pause take? **Default:** `pause`: the pause is what sets it apart from Sign off,
  which keeps `signature`.
- **Q:** Do the phone's "Nothing is working right now." and "Nothing in progress." go too? **Default:** no. They
  describe other sections, and the desktop column keeps "Nothing in progress." too.
- **Q:** Should the talk lanes' limit line drop "Retry then", now that the turn runs again by itself? **Default:** no.
  Martin kept it, Retry still works, and the line stays as upstream has it.
- **Q:** Do Martin's own changelog entries and specs for the seven come in as files? **Default:** no. One entry lists
  the hashes, and upstream's files stay in upstream's history.

## Alternatives considered

- **Martin's separate `paused` column and "Plan · paused" entry.** Two pause states would disagree on Home, on the
  notifications and on what Resume runs.
- **Start the planner at sign-off and let Pause's turn gate hold it.** With Plan left out it would bring in main at
  sign-off, not at Resume, and leave a session with a stored message you never chose to start.
- **Pause's turn gate for a retry on a paused card.** A setup runs in the background and passes the gate, so it
  would start on a paused card.
- **A pid file for the claim.** A crash leaves a stale pid to judge; the SQLite lock goes with the process.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 3 chunks, in parallel.** The lead builds Sign off & pause, the retry on lift and
  narration, which share `hive.ts`, `db/index.ts` and the Pause code, then integrates, writes the docs and the
  changelog, and runs every suite on Windows. Chunk A: one hive per database (`db/lock.ts`, `server.ts` with the
  chats-first order, `preview/apps.ts`, `roles/setup.md`). Chunk B: project order end to end, touching only project
  code in `db/index.ts` and `hive.ts`, with a look in four skins, light and dark. Chunk C: `TextField`, the ten
  swaps, the source check and the empty Home lines.
- **Opus 5.5 lead, Sonnet 5.5 for A and B, Haiku 5.5 for C.** The lead interprets the `(diverges)` Pause and retry
  calls; A and B transcribe Martin's code into fork files; C is mechanical.

## Amendments

- 2026-12-05: Dropped Settings and the phone ☰'s Projects filter from the lists that follow the project order, and
  `HeaderMenu` from the native checkboxes. Main's `4960ca4`, after sign-off, removed both lists and that checkbox.
- 2026-12-05: Replaced the quiet hit with `notice: "offer" | "told" | "none"` and `cardWaits()`, under Retry when the
  limit lifts. The person chose Change the code in Check, so a limit a setup or a project chat finds first still
  sends the Usage limit notification when a card waits on it.
