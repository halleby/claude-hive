# Restart and update the hive from its page

The hive updates itself from its own page. When origin/main has commits the running hive doesn't have, the header says
so. ☰ holds **Restart and update**, which also works as a plain restart when nothing is new. Pressing it brings the
hive's own checkout up to origin/main, fast-forward only, and checks the new code while the old hive keeps running. From
the press on, no new turn starts: turns that would start, and your messages, are held and kept. Once the running turns
finish, the hive stops cleanly, its Try it apps with it. A restart helper in the repo then installs dependencies when
needed, starts the new version, and goes back to the old commit if the new one doesn't start. After the restart, work
carries on as after any restart today, the held turns start, and open pages reload onto the new version. No card moves.

## Outcome

**What you get:**

- The header says "Update available · 3 commits" when origin/main has commits the running hive doesn't have. ☰ holds
  Restart and update, whose panel lists the new commits and what's running, or says why it can't update.
- Pressing it checks the new code (fetch, fast-forward, typecheck, page build) with the old hive still running. Then it
  waits for running turns, with no new turn starting, and restarts by itself. While it waits, the header says
  "Restarting once 2 sessions finish", and the panel offers Restart now and Cancel.
- After the restart, every card is in its lane. Cut-off hands-off turns resume, while a cut-off chat reply, setup or
  review waits for you with its cut-off line, as after any restart. Held turns and messages start, Try it apps run
  again, and open pages reload onto the new version, with any unsent text kept. Home says what happened until you close
  it.
- When the new version doesn't install or start, the hive goes back to the commit, the dependencies and the database it
  had, and starts that. Home then says what failed, with its output.

**How to verify:**

Every check runs on a scratch copy of the hive, never on the live one. The copy's origin is a bare clone of the hive's
repo whose main is this card's branch. The copy itself is a clone of that origin, installed, and started under `npm
start` with its own `HIVE_DB` and `HIVE_PORT`.

- Push a commit to the scratch origin and open the panel, which fetches: the header shows "Update available · 1
  commit". With nothing running, press Restart and update. The panel ticks through its checks, the page dims behind
  "Restarting the hive", then it reloads by itself. The header's version ends in the new commit, and Home shows
  "Updated." with What's new. Its log and `restart.json` sit beside its `HIVE_DB`, and nothing under `~/.claude-hive`
  changed.
- Start a reply in one of the copy's project chats, then press it: the header says "Restarting once 1 session
  finishes". Send a message in another chat: a Hive note says it goes after the restart. Type a reply on a card without
  sending it. When the first reply ends, the hive restarts, the second chat then answers, and the unsent reply is back
  in its box.
- Press it again with a turn running, then press Restart now. The hive restarts at once, and Home counts the cut-off
  turn as resumed or waiting for you. In another run press Cancel instead: held turns start at once, and the copy's
  checkout is back on the commit it was on before.
- Leave a file changed in the copy's checkout: the panel says "Can't update" with the reason and greys the button.
  Undo it, push a commit whose backend throws at startup to the scratch origin only, then press it. The copy comes back
  on the old commit, and Home's red line says the update didn't start, with Show the output.

## Key decisions

- **Held turns are rows of their own** (new). A new `held_turns` table holds every turn the gate stops: its card or
  chat, its session (null for a blind review), its message, who started it, and since when. It isn't `Card.waiting`,
  because that has one slot per card, and a card entering Refine during the wait holds two turns: setup and the product
  owner. A message to a session that already holds a turn is added to that turn's message, so nothing you type is lost.
- **One gate in the two places turns start** (extends). `Hive.startTurn` and `ProjectChats.startTurn` store a held row
  where the limit hold's `holdBack` stops a hands-off turn today, for every role, talk and setup included. `review()`
  holds a blind review before its session exists, as the limit hold does. A held row carries on through the same
  re-derivation `carryOn` uses for a limit wait.
- **Restart now is today's restart** (reuses). It exits with the turns still marked running. Startup's
  `recoverAfterRestart` then resumes them or gives them their cut-off line, as after any restart. Before it exits, the
  hive ends each turn's Claude Code process itself, with that turn's end handlers turned off. Nothing new learns how to
  resume.
- **Checked in the hive's own checkout, with the page built beside the live one** (new). `git merge --ff-only
  origin/main`, then `npm run typecheck`, then the page built into `packages/frontend/dist-next`. The old hive keeps
  serving `dist` the whole time, and a rollback gets the old page back without building. Cancel, or a failed check, puts
  main back with `git reset --keep`.
- **A changed lockfile moves the checks after the install** (new). With `package-lock.json` changed, the new code can't
  be typechecked against the old `node_modules`, and the install can't run while the hive holds its native files open.
  So the typecheck and page build run in the helper, after the install, and a failure there rolls back like a failed
  start.
- **A Node restart helper, copied from the running commit** (new). `scripts/restart-hive.mjs` uses only Node's built-ins,
  so it runs on Windows and macOS while `node_modules` is replaced. The hive runs its own commit's copy (`git show
  <running>:scripts/restart-hive.mjs`), never the new one, so a broken update can't break its own way back.
- **The handover is a file, then a setting** (new). The hive writes `restart.json` beside `hive.db`, and the helper adds
  its outcome to it. The next start moves it into the `lastRestart` setting, which feeds Home's line until you close it.
  The helper never opens SQLite: `better-sqlite3` lives in the `node_modules` it may be replacing.
- **Every file the feature writes sits beside `hive.db`** (new). That covers `restart.json`, the helper's copy, the
  logs, the lock stamp and the rollback's copies. For the live hive that's `~/.claude-hive`, where `hive` keeps the same
  logs and stamp. A scratch copy with its own `HIVE_DB` touches nothing of the live hive's, so the feature can be tried
  on a copy before it lands.
- **A rollback puts everything back as it was** (new). Before anything changes, the helper moves `node_modules` aside
  and copies `hive.db`. A rollback moves them back, as it does `dist`, so going back needs no install, and nothing the
  failed version wrote reaches the old one.
- **Desktop only, and only under `npm start`** (extends). `/api/restart*` joins `/api/remote*` in `localOnly`'s 403 for
  the Meshnet listener. Under `npm run dev`, which reloads by itself, the ☰ item is greyed with that reason, and the
  header shows no notice. The hive tells the two apart by `npm_lifecycle_event`.

## Goals

- New features reach the live hive soon after they land, with one press and nothing done by hand.
- No running turn is lost, no card moves, and a broken update never leaves the hive down on the new code.

## Non-goals

- Parking, pausing or moving cards.
- Restarting from a phone over Meshnet.
- `npm run dev`, which already reloads by itself.
- Updating any project but the hive itself, or to anything but origin/main.
- Updating by itself, without the press.
- Changing `~/.claude-hive/start-hive.ps1` (`hive`). It keeps working beside this, and pointing `hive -Restart` at the
  helper is up to you later.

## Design

### What's running, and what's new

At startup the hive finds its own checkout (`git rev-parse --show-toplevel` in the backend's folder) and records the
commit it runs on (`HEAD`). "Commits the running hive doesn't have" is `git rev-list <running>..origin/main`. It's
compared with the running commit, not with `HEAD`, because a landed hive card already moves your checkout's main today.

- **Fetching:** `git fetch -q origin main`, as `mainBase` in `git/ship.ts` runs it. It runs at startup, every 10
  minutes, and when the panel opens. It never runs while a landing in the same repo runs, since two fetches fight over
  `origin/main`'s lock. The count is read again after every landing, since a landing fetches anyway. A failed fetch keeps
  the last count. It never fetches while the checkout isn't on `main`, since nothing could be updated then. So a card's
  own hive, run from its worktree in Check and Try it, never fetches the shared repo.
- **Refusals,** checked when the panel opens and again at the press. Tracked files changed or staged (`git status
  --porcelain --untracked-files=no`) are refused, naming the first file and how many more. So is a checkout that isn't
  on `main`, and a main with commits origin/main lacks. Untracked files don't refuse. If one would be overwritten, the
  fast-forward fails and says so. The refusals hold for a plain restart too. A checkout with no `origin` remote has
  nothing to update to, so Restart and update is a plain restart there.
- **`GET /api/restart`** gives the page everything: whether it's on (and why not), the running commit and version,
  origin/main's commit and the new commits (sha, subject, age; the newest 20 and a count), the refusal, whether the
  lockfile changed, the phase (`idle`, `checking`, `waiting`, `restarting`), each step's state, a failed check's output,
  what's running, what's held, and `lastRestart`. `?check=1` fetches first. Every change sends `restart.updated`, with
  no body, as `remote.updated` does. The one exception is the `restarting` event, which carries what the restarting
  screen needs once the hive is gone (see The page).

### Pressing it

`POST /api/restart`. The gate goes up at once, and the phase is `checking`. The steps run one after another, each shown
in the panel with a mark and a clock:

1. Fetch origin/main.
2. Move main forward: `git merge --ff-only origin/main`. With nothing new this step says "Nothing new: main is on
   origin/main" and moves nothing.
3. Typecheck: `npm run typecheck`, in the checkout.
4. Build the page: the frontend's build into `dist-next` (`vite build --outDir dist-next --emptyOutDir`).
5. Wait for what's running.
6. Stop the hive and its Try it apps, install dependencies when the lockfile changed, and start on the new commit.

With the lockfile changed, steps 3 and 4 move into step 6, after the install. Whether it changed is the same rule `hive`
uses: the lock's SHA-256 against `installed-package-lock.sha256` beside `hive.db`, compared without regard to case
(`hive` writes uppercase hex, Node lowercase), or a diff of the lock between the running commit and the new one when
that stamp is missing.

A failed check (fetch, fast-forward, typecheck or build) ends it all. Main goes back to the commit it was on before step
2, if main is still where step 2 put it. `dist-next` is removed, the gate comes down, and held turns start. The panel
shows the failed step and the last 40 lines of its output: "Typecheck failed on e5b07d4. The hive keeps running
2c6a542, main is back on 2c6a542, and the held turns have started." It stays until Close. The header goes back to its
notice.

### Waiting for what's running

The phase is `waiting` once the checks pass. What it waits for is every live turn: card turns (setup included) and
project chat turns. A landing under way counts too. A turn waiting on your answer to a question counts. It finishes when
you answer. The panel marks it "Asks you", so you can see why it waits.

It also waits for work in flight that has no turn. An ended turn's end handler runs on after the turn has left `turns`,
and so does whatever it starts: a checkpoint commit, a lane move, an auto sign-off. The others are a card move
(`moving`), Build bringing in main (`starting`), Land on main's checks (`pressing`), a delete, a project removal and a
rulebook Save. The hive counts each of these from its start to its end. It restarts only once no turn runs and all of
them have settled, so nothing is cut off mid-git.

- **A landing always finishes first.** When it ends, `landNext` starts no queued card while the gate is up. The queue
  carries on after the restart, through `recoverLandings`.
- **Restart now** (`POST /api/restart/now`) skips only the wait for running turns, and cuts them off. Work in flight
  without a turn still settles first, and a landing under way still finishes. Pressed while checking, it lets the
  checks finish, and a failed one still ends it all; then it restarts without waiting for running turns. It's greyed
  while a landing is all that runs: "The landing always finishes first, so there's nothing to restart now."
- **What resumes.** A cut-off hands-off turn resumes by itself: the planner's, developer's or reviewer's, the spec
  keeper's, and an amendment you haven't taken over. A cut-off talk reply, project chat reply, setup, blind review or
  review being applied doesn't. It gets its cut-off line and waits for you, as after any restart. The panel's Running
  now list marks those "Won't resume by itself", and Restart now's line counts the two apart: "Restart now cuts 2
  turns off. 1 resumes after the restart; 1 waits for you."
- **Cancel** (`DELETE /api/restart`), offered while checking and while waiting, does what a failed check does, without
  the failure. A check step that's running is stopped.
- **Main moved again while it waited.** A hive card that lands moves your checkout's main past the checked commit. So
  just before stopping, the hive compares `HEAD` with the checked commit. If they differ, steps 3 and 4 run again on
  `HEAD`, and a failure there is a failed check.

### No new turn starts

From the press until the hive exits, or until Cancel or a failed check, every turn that would start becomes a held row:

- **Card turns.** `startTurn` stores the message as `lastMessage`, as it does today, then writes the held row instead of
  starting the runner. The card is ▶ working. `CardSummary.waiting` gains `{ kind: "restart" }`, which tiles and the
  chat show as "Waits for the restart", with the hourglass. `laneActions` then offers only Stop, as for any wait. Stop
  drops the card's held rows and runs each role's stopped handling, as `stopWaiting` does. The reply box stays open, and
  a message joins the held one.
- **Chat notes.** Your held message gets one Hive note: "The hive restarts once 2 sessions finish, so your message waits.
  The product owner gets it after the restart." A held hands-off turn gets one too: "The hive is about to restart, so
  the planner starts after it."
- **The blind review** is held in `review()`, with its sign-off request, and starts after as `reviewAgain` starts it.
- **Project chats.** A message is held the same way, with the same note in the chat. Make it an idea and Make it phases
  are refused with 409, "The hive is about to restart. Try again after it.", since a draft is one click to redo.
- **Land on main** queues the card as if another card were landing. It lands after the restart.
- **Timers.** An API wait's timer that fires while the gate is up does nothing. The wait stays stored, and its timer is
  set again at startup or on Cancel. A limit hold that lifts carries its cards on into held rows.
- **Not held:** Try it apps, the usage read and the trust probe. They start no session the hive resumes, and a restart
  already ends or redoes them.

A held row carries on oldest first: after the restart, at once on Cancel, or after a failed check. It goes through
`startTurn` with the options `carryOn` would derive: the keeper's, an amendment's, the role's, or setup's background. A
note says why: "The hive restarted, so the product owner gets your message now."

### Stopping and handing over

When nothing is left to wait for, or on Restart now once work in flight without a turn has settled, the phase is
`restarting`, and the hive:

1. writes `restart.json` beside `hive.db`: the old and new commits, the port, its own pid, whether the lockfile changed,
   the new commits for What's new, how many turns it cut off and how many of those resume by themselves, and how many
   it holds;
2. copies its own commit's helper to `restart/helper.mjs` beside `hive.db` and spawns it with `process.execPath`,
   detached, hidden and unref'd, with the record's path and the hive's own environment;
3. sends `restart.updated`, so every desktop page shows the restarting screen;
4. moves each session's waiting follow-ups (`followUps`) into held rows, so a message that missed an ending turn isn't
   lost;
5. ends every running turn's Claude Code process with its end handlers turned off, as a deleting card's turns stand
   down. The database still marks those turns running, which startup reads as cut off. `SdkRunner` gets a way to kill
   its process (the SDK's `abortController`), since `interrupt()` would end the turn and run its handlers;
6. exits with `process.exit(0)`. The existing exit handler ends the Try it apps (`apps.killAll()`).

### The restart helper

`scripts/restart-hive.mjs` uses only Node's built-ins, logs every step to `logs/restart-<stamp>.log` beside `hive.db`,
and writes its outcome into `restart.json` before it starts anything. In order:

1. Waits up to 30 s for the old pid to end, then ends that pid alone by force: `taskkill /F /PID`, without `/T`, on
   Windows, and `SIGKILL` to the pid on macOS. `/T` would end the helper too, since it's the old hive's child, and
   `detached` doesn't change that on Windows. Whatever is left listening on a card's ports is swept at startup, as
   today. Then it waits for the port to be free.
2. Copies `hive.db`, `hive.db-wal` and `hive.db-shm` into `restart/` beside `hive.db`. No process has the database
   open now, so the three files agree.
3. Installs, when the lockfile changed. First it moves every `node_modules` in the checkout (the root's, and each
   `packages/*/node_modules` that exists) aside to `node_modules-prev`. A rename that fails stops here and rolls back,
   with the old folders where they were. Then it runs `npm ci --ignore-scripts` and `node
   node_modules/esbuild/install.js` on Windows, as `CLAUDE.md` says, or plain `npm ci` on macOS. It removes `hive`'s
   stamp file before any install, and writes the lock's hash to it only after a good one. So `hive` doesn't install
   again after a good install, and does after a failed one. Then it typechecks and builds into `dist-next`. The limits
   are 10 minutes for the install and 5 each for the typecheck and the build.
4. Moves `dist` to `dist-prev` and `dist-next` to `dist`.
5. Starts the backend the way `hive` does: `npm start -w packages/backend` in the checkout (through `cmd.exe /d /c` on
   Windows), detached and hidden, with the environment the hive had. A scratch copy therefore comes back with its own
   `HIVE_DB` and `HIVE_PORT`. Its output goes to `logs/hive-<stamp>.log` and `.err.log` beside `hive.db`, so for the
   live hive `hive -Status` and `hive -Stop` still know it.
6. Waits up to 90 s for `GET /api/health` to answer, and fails early if the process exits first. Once it answers, the
   helper removes `node_modules-prev` and the database copy.

**Rolling back.** If step 3, 5 or 6 fails, it ends whatever it started. It puts the database copy back, so nothing the
failed version wrote reaches the old one. It puts main back on the old commit (`git reset --keep`) and restores
`dist-prev`. It moves `node_modules-prev` back and writes the old lock's hash to the stamp, so going back needs no
install. Then it starts and waits as in steps 5 and 6. It records which step failed and the last 40 lines of its
output. If the old commit doesn't start either, the hive stays down. The helper's log and `restart.json` stay for the
next start, and the restarting screen says how to start it by hand once the helper's limits have passed (see The page).

### After the restart

At startup the hive reads `restart.json`, if there is one, into `lastRestart`, and deletes the file:

- **Updated:** it started on the new commit. **Restarted:** nothing was new.
- **Rolled back:** the helper's outcome names a failed step.

`recoverAfterRestart` runs as today. Cut-off turns resume, chat-lane turns get their cut-off line, apps start again,
and landings recover and their queues carry on. The sweeps that give a ▶ working card a cut-off line pass a card that
holds a turn, as they pass a waiting card. Then the held rows carry on: a card's after `recoverAfterRestart`, a project
chat's after `chats.recoverAfterRestart`.

### The page

All of it is hidden on a phone, and the phone's page gets 403 from `/api/restart` and shows nothing.

- **Header.** One control at a time, before the usage meter:
  - "Update available · 3 commits" (compact button, arrow-down) when idle with new commits;
  - "Checking the update" (loader) while checking;
  - "Restarting once 2 sessions finish" (rotate-cw) while waiting, with "and a landing" when one runs.

  Each opens the panel. Restart now and Cancel live in the panel, so the header never holds a row of buttons.
- **☰.** Below Settings, after a separator: Restart and update, with a note. The note says "3 new commits on main", "On
  the latest main: restarts the hive", "Checking the update…" or "Restarting once …". Under `npm run dev` it's greyed,
  with "The hive runs under npm run dev, which reloads by itself."
- **The panel,** a popover under the header, titled Restart and update:
  - When idle, it shows a line of what it does, What's new (the commits), any refusal in the stopped tint, and Running
    now. Running now says what restarting will wait for, and lists each running turn: lane, role, card, and minutes
    running.
  - The buttons are Restart and update (Restart when nothing is new), greyed with the refusal under it, and Close.
  - A footer line reads "Running v0.1.0-131-g2c6a542 · origin/main is at e5b07d4", adding "package-lock.json changed,
    so it installs first" when it did.
  - While checking or waiting, it shows the steps, Running now, and "Waiting for the restart · 2", the held turns. Then
    come Restart now, Cancel, and one line saying what each does. Restart now's line counts the turns that resume
    apart from those that wait for you (see Waiting for what's running).
  - After a failed check, it shows the failure and its output, and Close.
- **Restarting screen.** On `restarting`, the page dims behind a box with the hive's mark and "Restarting the hive". It
  says "Updating to e5b07d4, with 3 new commits." (plus the install when it runs), "This page reloads by itself when the
  hive is back.", and a clock counting up. The `restarting` event carries a time limit: the helper's own limits added
  up for this restart, rollback included (about 4 minutes, or about 35 with an install). It also carries the helper's
  log path and the commands that start the hive by hand: the install, when one runs, then `npm start` in the hive's
  checkout. Once the limit passes with no hive, the screen says "The hive hasn't come back." and names the log and the
  commands.
- **Reload.** On every event-stream reconnect (`onStreamOpen` in `api/events.ts`), the page reads `/api/health`. It
  reloads when it showed the restarting screen, or when the version differs from its own `APP_VERSION`. It reloads at
  most once per server version, remembered in `sessionStorage`, so a page that can't load the new version doesn't loop.
- **Unsent text survives the reload.** Just before it reloads, the page saves the unsent words of every text box that
  holds any in `sessionStorage`: each `TextBox`, and the one-line fields of New idea and the rulebook editor. Each is
  keyed by its page, its card or chat, and the box. After the reload each box takes its words back once, and the copy
  is removed. A box in something the reload closed, such as New idea, takes them back when it next opens. This covers a
  reply typed during the wait, Try it feedback, an idea and a rulebook edit alike.
- **Home's line,** above the list, full width, until Close (`DELETE /api/restart/last`). It's no Home entry, isn't
  counted and sends no notification.
  - "**Updated.** The hive restarted on v0.1.0-134-ge5b07d4, with 3 new commits." with What's new, which shows the
    commit list.
  - "**Restarted** on …" when nothing was new.
  - Either one adds the cut-off turns, counted apart ("1 turn cut off has resumed. 1 waits for you."), and "The held
    turns have started." when they apply.
  - A rollback is the stopped tint, with the octagon: "**The update didn't start,** so the hive went back to 2c6a542
    and started that again. Installing dependencies failed." It has Show the output.

The icons are already in `icons/svg` (`arrow-down`, `rotate-cw`, `hourglass`, `loader`, `circle-check`, `octagon-x`).
Any new hive ids go in `icons.json`, and every colour and size comes from role tokens, as the design principles require.

## Open questions

- **Q:** Should a plain restart (nothing new) be allowed on a dirty checkout or another branch, since nothing moves?
  **Default:** no. The same refusals hold, so the page has one rule, and the launcher still restarts any checkout.
- **Q:** Should a turn waiting on your answer hold the restart? **Default:** yes, marked "Asks you" in the panel. Restart
  now cuts it off, and its question survives the restart as it does today.
- **Q:** Is a fetch every 10 minutes often enough for commits pushed from elsewhere? **Default:** yes. A landed hive card
  shows at once, and opening the panel fetches.

## Alternatives considered

- **Check the new code in a separate worktree,** leaving the checkout alone until the stop. Rejected: that worktree has
  no `node_modules`, so every check would need a full install, the slowest and most fragile step on Windows.
- **Build the page into `dist` in place.** Rejected: the old hive serves `dist` while it waits, so a reload meanwhile
  would load the new page against the old API, and a rollback would need a second build.
- **Hold turns in `Card.waiting` with a `restart` kind.** Rejected: one slot per card, and a card can hold two turns at
  once. Project chats have no card at all.
- **A PowerShell helper beside a shell one.** Rejected: two scripts to keep in step, where Node runs on both systems and
  is already what the hive runs on.
- **Park every card before restarting,** as the idea first said. Rejected in Refine: restarts already resume cut-off
  work, so moving cards would only cost you lanes.
- **Reinstall on rollback, or refuse a page update when the lockfile changed.** Rejected at the review: the first fails
  the way the install did and leaves the hive down, the second sends every dependency change back to `hive -Restart`.
  `node_modules` is moved aside instead.
- **Try it only on the live hive after landing,** with automated tests for the helper and the feature off in a linked
  worktree. Rejected at the review: the gate, the helper and the rollback would first run for real on the live hive.
- **Keep `hive.db` as the failed version left it,** with a rule that stored shapes stay readable by the previous commit,
  alone or with the new version answering `/api/health` before it recovers anything. Rejected at the review for a copy
  that the rollback puts back, which needs no rule for later cards to keep.
- **Don't reload a page that holds unsent text, or accept the loss.** Rejected at the review: the first leaves an old
  page talking to the new hive until you press Reload, the second loses what you typed. The page keeps the text instead.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead builds the backend core. That's the gate and `held_turns` in
  `hive.ts` and `chats/index.ts`, the restart controller and git checks in a new `packages/backend/src/restart/`, the
  hand-over at exit and startup, and the routes. It settles `GET /api/restart`'s shape and `restart.json`'s format in
  `shared` first. Then, in parallel:
  - one subagent writes `scripts/restart-hive.mjs` against the record format;
  - another builds the page: the header control, the ☰ item, the panel, the restarting screen, Home's line, the tile
    line, the reload rule and keeping unsent text, in `frontend/src/components/`.
- **Opus 5.5 for the lead and the helper, Sonnet 5.5 for the page.** The gate and the helper's rollback are where a
  mistake loses turns or leaves the live hive down. The page transcribes a settled shape.
