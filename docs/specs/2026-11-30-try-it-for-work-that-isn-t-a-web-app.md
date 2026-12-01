# Try it for work that isn't a web app

Try it only knows servers on the card's ports. An Android app you walk through on a phone, a ROM you run in an
emulator, or work you test by hand gets no useful app panel, and a process that never listens on a port is stopped
after 2 minutes. This card lets the worktree's setup say how a card is put in front of you: servers on the card's
ports (as today), a **command that runs once** (install the debug build on the phone, open the ROM in the emulator),
both, or nothing to run. The hive runs the run-once command by itself when the card enters Try it, after any servers
are up. And on every card, the test guide turns the spec's How to verify bullets into a list you tick Pass or Fail,
where a Fail starts a line in your Send back box. The look is the approved mockup:
`docs/mockups/try-it-for-work-that-isn-t-a-web-app-e0aa94/index.html` (the card page; its bar switches between the
kinds) and `home.html` (Home's Try it entries).

## Outcome

**What you get:**

- A card whose setup found a command that runs once has it run by itself in Try it, after any servers are up. Its own
  box shows its state, output and how it ended, with Stop while it runs and Run again after. It needs no port and
  is never stopped for not listening. When another card of the project runs its command later, the box says to run
  it again before you test.
- A card with nothing to run says "Nothing to run: you try this card yourself.", with no Start button and no warning.
- On every card, the test guide shows What you get as text and the How to verify bullets as a list you tick ✓ Pass
  or ✗ Fail. A Fail adds a short line naming the bullet to your Send back box. Ticks survive a reload, start empty
  each time the card comes back to Try it, and never hold back Accept.
- Home's Try it entry says the command's state, e.g. "Install the debug build on the phone: running…", red when it
  failed.

**How to verify:**

- Put a card in Try it whose setup has a run-once command `sleep 3 && echo installed` and no servers. The panel shows
  Running, then Done with `installed` in its output, and Home's entry reads "<what>: done". Run again runs it again.
  A command that exits 1 shows Failed with its output open. A `sleep 600` can be ended with Stop, and Accept while it
  runs stops it too.
- Give the same card a server as well: the command shows Waiting until the server shows Running, then runs. Run
  another card of the same project's command: the first card's box and Home line say "Another card's command has
  run since. Run again before you test." Restart the hive while a `sleep 600` runs: it runs again by itself.
- A setup with no servers and no run-once command: Try it says "Nothing to run: you try this card yourself." and
  Home's entry has no app line.
- Mark the first bullet ✗ Fail: the box gets `✗ 1. <its lead> — ` with the cursor after it. Unmark it and the line
  goes. Reload: the tick and the line are back. Send it back to Build and through to Try it again: the ticks are
  empty. Accept works with bullets unticked or failed. A spec with no How to verify bullets shows its Outcome as text.

## Key decisions

- **The setup's report gains `once`** (extends the report of `2026-11-27-worktree-setup-and-try-it`). Beside `start`
  (the servers), `once: { what, command, dir } | null` holds the one command that runs once. The kind is never stored
  on its own: servers are `start` entries, a run-once is `once`, and nothing to run is neither. The setup session
  decides, from the project's `CLAUDE.md`, README and manifests, and the role tells it to follow `CLAUDE.md` where
  it says. Setups stored before this change read as `once: null`.
- **The run-once runs in the same runner, as the hive's own child** (extends `preview/apps.ts`). It's started with
  `spawnShell` and ended with `killTree` like a server, and kept in the card's entry of the runner, so leaving Try it
  (`clear`) and the hive's exit (`killAll`) end it with the servers. It has no port: no readiness poll, no 2-minute
  limit, no port sweep. Its folder is checked as a server's is. Exit 0 is Done, and anything else is Failed. A
  crash should be seen, so a failed run is never rerun by itself.
- **When it runs by itself** (new). It runs when the card enters Try it and when a setup finishes `done` in Try it,
  once every server is Running. A server that stops first drops the run ("Didn't run: Sync server didn't start.").
  At hive startup it runs again only if it was waiting or running when the hive stopped, which the card remembers
  (`Card.onceActive`, like `appStopped`). The hive's exit ended it, so an emulator comes back. A finished phone
  install is never rerun, since the build is still on the phone. The servers' Start and Restart never run it.
- **A run-once goes out of date** (new). The phone holds one build, and the card's ports don't separate it. When a
  card's run-once starts, the hive marks the run-once of every other card of the same project that has run as out of
  date. Its box and Home line say "Another card's command has run since. Run again before you test." until it runs
  again.
- **Prepare it again tells the setup what failed** (extends `startSetup`'s message). The setup never runs the
  run-once command, so its first real run is in Try it. When that run failed, the new setup session gets the
  command, how it ended and its last output lines.
- **The run-once has its own buttons** (diverges from "one set of buttons for the whole app" in
  `2026-11-27-try-it-runs-the-app`, as the mockup shows). It shows Stop while it runs and Run again otherwise. The
  servers keep Start, Stop and Restart, which never run or end it, though Stop drops a run-once still waiting for
  them. `Card.appStopped` stays about the servers.
- **Ticks are kept on the card** (new; like `appStopped`). `Card.ticks` maps a bullet's text to `pass` or `fail`.
  `HiveDb.updateCard` empties it whenever a patch moves the card into Try it, beside the lane visit it opens, so no
  path in can forget. A tick has its own endpoint and its own `ticks.updated` event, so ticking never reloads Home.
- **The page reads How to verify from the spec** (extends `components/outcome.ts`). The bullets under
  `**How to verify:**` in `## Outcome` become the list, and the rest of the Outcome is What you get. A spec with no
  such bullets shows its Outcome as text, as today. The server stores whatever bullet text the page sends and never
  parses the spec.
- **A Fail writes a short line into the feedback box, and only there** (new). It adds `✗ <n>. <lead> — `, the
  bullet's number and its bold lead or first sentence cut at about 80 characters, with the cursor after it. The
  tick stays keyed by the bullet's full text. Unmarking removes that line only if it's unchanged. The box itself
  isn't stored: on load it starts with one line for each failed bullet, as in the mockup. The feedback reader and
  the developer are told what a `✗` line means.
- **Home's Try it entry gains a run-once line** (extends `entryApp` from
  `2026-11-29-accept-and-the-app-s-link-on-for-you`). A new `ForYouItem.once` is worded on the server, beside the
  server link in `ForYouItem.app`.

## Goals

- Try it works for every kind of project, not just web apps, and is ready when you are.
- What you tick is kept, and a failure turns into feedback without retyping it.

## Non-goals

- A project setting for the kind. The setup session decides, guided by `CLAUDE.md`.
- Accept held back by unticked or failed bullets.
- Check's tester running How to verify on a phone or in an emulator.
- Setting up devices or emulators: the phone is assumed connected and the emulator installed.
- Mockups for apps that aren't web pages, and how Ship runs the tests.
- Keeping ticks as history: a look-back at a finished Try it shows the Outcome as text, as today.

## Design

### How a card is put in front of you

**`SETUP_SCHEMA`** (`spec/reports.ts`) gets a required `once` property, an object or null:

- `what`: what it does, in words you'd read on Home ("Install the debug build on the phone").
- `command`: run with `sh -c` in `dir`.
- `dir`: relative to the worktree, `.` for the root.

`start` keeps its shape and may be empty. `SetupReport.once` in the shared types is optional, and missing means
none. `parseSetupReport` accepts a report without it, and refuses a malformed one as it does a malformed start entry.

**`roles/setup.md`, Running** describes the three shapes:

- servers on the card's ports, as today;
- a command that runs once, which puts the card in front of the person, such as installing the debug build on the
  connected phone and opening it, or building the ROM and opening it in the emulator. The hive runs it in Try it
  after any servers are up, and it may run until the person closes what it opened;
- both, or nothing to run, for work the person tries by hand.

The role also says to follow the project's `CLAUDE.md` where it says how a card is put in front of the person. It
says not to run the run-once command during setup, since it acts on the person's phone or opens a window in front of
them. The setup checks what it can without that: that the tools are installed, and the build step if there is one.
For a card that also has a server, the command uses the card's port, as `adb reverse tcp:5230 tcp:5230` does.

### The run-once command

`AppRunner` gains `runOnce(cardId, entry, worktree, onChange, { afterServers })` and `stopOnce(cardId)`. `status`
stays the servers' `AppProcess[]`, and a new `onceStatus(cardId)` returns the run-once as a `OnceProcess` (shared):
`what`, `command`, `state`, `reason`, `startedAt`, `endedAt`, `outOfDate`, and the last 20 output lines of the 200
kept. `stop` now ends the servers only. `clear` and `killAll` end both. The run-once's states, as the page and Home
word them:

| State | Badge | Line | Button | Home |
| --- | --- | --- | --- | --- |
| `waiting` | Waiting | Runs once the servers are up. | none | waiting |
| `running` | Running | Running since 14:02. | Stop | running… |
| `done` | Done | Done at 14:02. It finished in 41 s. | Run again | done |
| `failed` | Failed | It exited with 1. · It was stopped by signal SIGKILL. · It couldn't start: … | Run again | failed, in red |
| `stopped` | Stopped | You stopped it. | Run again | stopped |
| `idle`, or no record | Not run | Didn't run: Sync server didn't start. · Didn't run: you stopped the servers. · Its folder is outside the worktree. Prepare it again. · none | Run | not run |

- **Its folder is checked** as `appEntries` checks a server's: a `dir` that leads outside the worktree never runs, and
  the run-once shows `idle` with "Its folder is outside the worktree. Prepare it again."
- **The wait is the runner's:** with `afterServers`, it holds the run-once in `waiting` while any server is
  starting. It runs it once every server is running, and turns it `idle` with the stopped server named if one stops
  first. A refused server counts as stopped. Without servers it runs at once. A waiting run-once keeps waiting
  through the servers' Restart. The servers' Stop drops it, `idle` with "Didn't run: you stopped the servers."
- **The hive calls it from `startApp`,** which gains `{ once: boolean }`. It's true when the card enters Try it, when a
  setup finishes `done` there, and at startup for a card with `Card.onceActive`. It's false for Start and Restart.
  `startApp` still returns early while you've stopped the servers, so nothing runs then.
- **Prepare it again** (a setup that starts in Try it) stops both, as it stopped the servers before, and leaves the
  run-once `idle`. If it finishes `done`, both start as on entering Try it. If it fails and keeps the earlier setup,
  `endSetup` starts the servers with `once: false`, and the run-once shows Not run with Run.
- **`Card.onceActive`** (`cards.once_active`) is set while the run-once waits or runs. It's cleared when the
  run-once ends or is dropped while the hive runs: by itself, by Stop, by Prepare it again, or as the card leaves
  Try it. The hive's exit handler leaves it set, so startup knows what the exit cut off.
- **Out of date:** when a card's run-once starts running, the hive marks the run-once of every other card of the
  same project that is `done`, `running` or `stopped` as `outOfDate`, which sends that card an `app.updated`. Its box
  keeps its badge, and its line becomes "Another card's command has run since. Run again before you test." in
  `--color-stopped-text`. The next run clears it.
- **What failed goes to the next setup:** when the run-once's last run is `failed`, Prepare it again reads it before
  stopping anything. `startSetup`'s message then adds the command, how it ended and its last 20 output lines, and
  asks the session to fix the command from them. `roles/setup.md` says the same.
- **Run again** (`POST /api/cards/:id/app/once/run`) runs it at once, ending a running one first. **Stop**
  (`/app/once/stop`) ends it as Stop ends a server: SIGTERM, then SIGKILL after 5 seconds, or `taskkill` on Windows.
  Both are refused outside Try it and before a `done` setup, like `/app/start`.
- **It reaches the page in `app.updated`,** which gains `once: OnceProcess | null` beside `apps`, with output sent at
  most once a second as now. `CardDetail.once` holds it, and is null outside Try it.
- **After a hive restart,** a run-once that was waiting or running runs again. Any other has no record in the
  runner, so the page and Home show Not run.

### The app section

`TryItPanel`'s "The app" follows the mockup:

- **Servers first,** with Start, Stop and Restart, which only show when the setup has servers. Today a setup with
  no `start` entries still offers a Start button that does nothing.
- **Then the run-once, in its own box:** its `what` and badge, the command, the line, a collapsed "Output" (opened
  when it failed), and its button.
- **With neither,** a done setup shows "Nothing to run: you try this card yourself." as plain text.
- **Below:** the worktree path, the test command, what's shared, and Prepare it again, as now. A missing or failed
  setup keeps today's "This worktree has no local files…" line.

### The test guide and its ticks

**Reading the spec.** `outcome.ts` gains `outcomeParts(text)`, which returns `{ get, verify }`:

- `verify` holds the list items after a `**How to verify:**` line in the Outcome section (`**How to verify**:` and
  `### How to verify` count too), up to the first line that is neither a bullet, indented, nor blank.
- Each bullet keeps its Markdown, nested lists included, for display. It also has a one-line text: its lines trimmed
  and joined with spaces, without its own marker. That one-line text is the tick's key.
- Each bullet also has a short lead for the feedback line: its bold lead (`**It starts by itself:**`) without the
  `**` and the trailing colon, or else its first sentence, cut at about 80 characters with "…". Other inline
  Markdown, such as backticks, is kept as written.
- `get` is the rest of the Outcome, with its `**What you get:**` label dropped, since the guide shows its own
  sub-heading.
- With no bullets, the guide shows the whole Outcome as Markdown, as today. The look-back at a finished Try it keeps
  today's `TestGuide`.

**The list,** in a new `components/TestGuide.tsx` used by the live Try it view:

- a "What you get" sub-heading, then `get`;
- a "How to verify" sub-heading with the count ("None ticked yet", or "2 passed · 1 failed · 1 to go"), then a
  numbered list;
- for each bullet, a ✓ Pass and ✗ Fail pair (`aria-pressed`) and its Markdown. Pressing the pressed one unmarks it,
  and pressing the other switches.
- Under a failed bullet: "In your feedback" while a line in the box starts with `✗ <n>. <lead>`. Otherwise "Not in
  your feedback." with **Add it again**.
- The ticks are greyed while the spec keeper reads your Send back, since the box isn't there then.

**Storing a tick.** `PUT /api/cards/:id/ticks { bullet, mark }`, where `mark` is `pass`, `fail` or null, sets or
clears one bullet, so two tabs never overwrite each other's other ticks. It's refused with a 409 outside Try it. A
bullet over 2,000 characters, or a 200th tick, is refused with a 400. It's stored as JSON in `cards.tryit_ticks`
(`Card.ticks`, `CardDetail.ticks`), and `ticks.updated { cardId, ticks }` updates other tabs through
`applyCardEvent`. The page marks the bullet at once and sends the tick. If the call fails, the error shows under the
guide and the card is loaded again.

**The feedback box.** `TryItView` in `pages/Card.tsx` already holds the box's words. It gives the guide three things:
add a line, remove a line if unchanged, and put the cursor at the end of the box (a ref on `TextBox`).

- **Fail** appends `✗ <n>. <lead> — ` as its own line, where `n` is the bullet's number in the list, unless a line
  already starts with `✗ <n>. <lead>`. It then focuses the box with the cursor at the end.
- **Unmark, or Fail to Pass,** removes a line equal to `✗ <n>. <lead> — `, with or without the trailing space, and
  leaves an edited line alone.
- **When the view mounts,** the box starts with one line for each failed bullet, in list order. It starts as it does
  today while your stored Send back words wait, so Edit still restores them.

**What a `✗` line means** reaches whoever reads your words. `roles/feedback-reader.md`, and every developer message
that carries your Try it feedback (in `startDeveloper`), gain a line. A line starting with `✗ <n>.` quotes How to
verify bullet n of the spec, which you marked failed. Your own words follow the dash. With none, the check failed as
written, which is a bug, not a spec change.

### Home's Try it entry

`ForYouItem` gains `once: { line: string; alert: boolean } | null`, worded by a new `entryOnce` next to `entryApp`
in `board/forYou.ts`. It's `<what>: <word>` from the table above, or "Another card's command has run since. Run again
before you test." when it's out of date. It's null for a card with no run-once, and while the setup isn't `done`,
where `entryApp`'s "App starting…" or "App didn't start" already speaks for the card. `ForYouEntry` shows it under
the server link, in `--color-stopped-text` when it failed or is out of date (`alert`). `ForYouProvider`'s per-card
key for `app.updated` adds the run-once's state and `outOfDate`, so a run that ends updates the entry without
reloading on output.

### Docs

- **`CONCEPT.md`, Try it:** the app is running, or its run-once command has run, or there's nothing to run. The test
  guide is the How to verify list you tick.
- **`ARCHITECTURE.md`:** the Preview Service gets the run-once; the data model gets `Card.ticks`, `Card.onceActive`
  and the setup's `once`; the API gets `/ticks`, `/app/once/run` and `/app/once/stop`; the SSE paragraph gets
  `ticks.updated`.

## Open questions

- **Q:** Is one run-once command per card enough? **Default:** yes. A setup chains steps with `&&`, as the mockup's
  `make && mgba-qt build/nightjar.gba` does.
- **Q:** Should a run-once that hasn't run since a hive restart say why ("Not run since the hive restarted")?
  **Default:** no. The runner keeps no record across a restart, so Not run with Run is all the page can honestly say.

## Alternatives considered

- **A run-once as a start entry with no port.** Rejected: exit 0 means Done for a run-once but a crash for a server,
  and the two are worded, timed and swept differently. A type of its own reads plainer.
- **Ticks on the Try it lane visit** (`lane_visits`), which would start empty on each visit by themselves and keep
  each round's ticks as history. Rejected for now: the page would read the open visit, and history isn't asked for.
  A card column matches `appStopped`.
- **Ticks in the browser's storage.** Rejected: the brief keeps them on the card, so another tab or browser sees them.
- **Rerunning every run-once at hive startup**, as servers are restarted. Rejected: a finished install is still on
  the phone, and reinstalling it on every hive reload would undo what you were testing. Only one the exit cut off
  runs again.
- **Two cards on one phone:** listing the device under Shared with your checkout, or not running the command by
  itself at all. Rejected for the out-of-date mark, which warns only when it's true and keeps Try it ready.
- **A wrong run-once command:** a line from you on Prepare it again, or `CLAUDE.md` as the only steer. Rejected for
  passing what failed to the next setup, which needs nothing typed.
- **A command that stays open, marked by the setup,** so the page says "It ends when you close mGBA." as the mockup
  does. Rejected: rerunning what the exit cut off was enough.
- **The whole bullet as the feedback line,** with or without the spec format asking for one check per bullet.
  Rejected: a paragraph-long bullet would bury your own words.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead settles the shared types (`SetupReport.once`, `OnceProcess`,
  `CardDetail.once` and `ticks`, `ForYouItem.once`, the two events) and builds the backend: `spec/reports.ts`,
  `roles/setup.md`, `roles/feedback-reader.md`, `preview/apps.ts` with its fake, `hive.ts` (out of date, `onceActive`,
  the setup and developer messages), `db/index.ts`, the routes and `board/forYou.ts`. Then,
  in parallel, one subagent builds the test guide and ticks on the page (`outcome.ts`, the new `TestGuide.tsx`,
  `TryItView` in `pages/Card.tsx`, `TryItFeedback.tsx`). Another builds the app section and Home's line
  (`TryItPanel.tsx`'s "The app", `ForYouEntry.tsx`, `forYou.tsx`). The lead integrates, updates the docs and writes
  the changelog entry.
- **Opus 5.5 lead, Sonnet 5.5 for both page chunks.** The runner's wait and the `startApp` rules carry the `(new)` and
  `(diverges)` decisions. The page chunks build from the mockup and settled types.
