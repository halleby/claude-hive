# Bring in Martin's Check tester, test data and Park

Martin's hive has 26 commits since the fork last took his main (`2fa3303`). This card ports nine of them by hand. Check
gets a tester and a seeder, so cards reach Try it tested in a browser on test data. Small Check bugs ride along to the
next trip to Build. Ship shows what nobody tried when the route leaves Try it out. Park sends a card back to Ideas, and
the planner can say a card must wait for code that isn't in its worktree. Martin's specs are the design. This spec
states only where the fork differs: its Pause, its route, its restart gate, its Try it ticks, its skins and Windows.

## Outcome

**What you get:**

- **Check tests the card in a browser.** Each round of a card with a page to open runs a Sonnet tester after the
  reviewer, on test data a seeder made once per start. Check's panel shows each How-to-verify bullet as Pass, Fail or
  Can't verify. A failed bullet goes back to Build with the reviewer's bugs. A small bug doesn't fail the round: it
  rides along on the card's next trip to Build.
- **Try it opens on that test data.** A Test data section says what the seeder made, with Prepare test data again. The
  test guide lists the bullets the tester didn't pass first, with its reason, and every bullet keeps its Pass and Fail
  ticks. A card whose route leaves out Try it shows **Try it skipped** in Ship: the bullets the tester passed, the
  ones nobody tried, and Check's small bugs.
- **Park** sits in the card's ☰ above Delete card, from Refine through Try it. The card goes back to Ideas, its work
  committed to its branch. Start begins fresh from the latest main on a new branch. History keeps the earlier start.
  Delete and landing remove every branch the card has had.
- **The planner can say "wait".** When the spec needs code that isn't in the worktree, Plan ends with a wait line that
  offers Park first. Park from it sets the idea's Waits for to the card that brings the code.

**How to verify:**

- **Check on Windows:** take a small claude-hive card with How-to-verify bullets through Build. In Check the chat shows
  the reviewer, then "Seeder" lines, then the tester. No Chrome window opens. Check's panel lists each bullet with its
  result. Afterwards nothing listens on the card's ports, and the worktree's `.hive-data/` holds the seeder's data, not
  the tester's changes.
- **Try it:** the card enters Try it with no second seeder run. Test data reads Ready, "Prepared before Check's tester".
  The guide lists "Yours to try" first, then "The tester passed N", and each bullet still has Pass and Fail.
- **Pause and Resume in Check:** press Pause while the tester runs. The card's app stops and nothing listens on its
  ports. Press Resume. The chat says the app starts again, and the tester carries on and lands the round.
- **Park:** press Park in ☰ on a card in Build while its developer runs, and confirm. The card is in Ideas.
  `git branch` lists `hive/<slug>` with a last commit "Parked (unfinished): …", and the worktree folder is gone. Start
  makes `hive/<slug>-2` from the latest main, and Refine shows only the new opening. Delete then removes both branches.
- **Try it left out:** a card whose route leaves out Try it goes from Check to Ship. Ship's Try it skipped section gives
  the reason, the bullets the tester passed, the bullets nobody tried, and any small bugs from Check.

## Key decisions

- **Ported by hand, with Martin's specs as the design** (reuses). The builder reads each commit and its spec, then
  writes the change into the fork's code. Six of Martin's specs are copied into `docs/specs/` unchanged, so the fork's
  docs can cite them: `2026-12-02-tester-in-check-for-web-apps.md`, `2026-12-03-test-data-for-try-it.md`,
  `2026-12-04-seed-the-test-data-before-check-s-tester.md`, `2026-12-03-park-send-a-card-back-to-ideas.md`,
  `2026-12-03-park-moves-into-the-card-s-menu.md` and `2026-12-03-planner-says-when-a-card-has-to-wait.md`. The
  seventh, `2026-12-03-skip-try-it-when-there-s-nothing-to-try.md`, isn't copied: only its Ship section is taken.
  Where this spec is silent, his spec decides. Where his spec relies on a commit this card doesn't take, the fork's
  behaviour stands and nothing of that commit is ported (see The 26 commits). Nothing from his main is merged, and
  the second card ("Bring in Martin's independent upstream changes") takes the rest.
- **Taken as built** (reuses). The tester (`8afeec3`, `185e44c`), the seeder and `.hive-data/` (`251fea8`, `892ee29`),
  small bugs and the keeper's weighing (`795550a`), Park in ☰ (`adda7e3`, `cd3e4dd`) and the planner's wait
  (`c2e6f4b`): their roles, reports, plans, data, routes and words, as Martin's specs give them.
- **`@playwright/mcp` 0.0.86, pinned** (new dependency). The tester's headless browser, run with the hive's own Node
  and the package's `cli.js`, `--headless --isolated`, with `strictMcpConfig` so none of your MCP servers reach it. It
  opens the installed Google Chrome. Nothing is downloaded at install or at run time.
- **One way to start a tester turn** (extends). The fork has paths Martin's hive lacks: Pause's Resume
  (`runStoredTurn`) and the restart gate's held turns (`startHeld`). Every path that starts a tester turn goes through
  one async starter that begins the tester's run first. `startTurn` refuses a tester turn whose run isn't up. Every
  tester turn end ends the run, a paused one included.
- **Pause holds the tester and the seeder** (extends the fork's Pause). Pause ends the tester's run: the app stops and
  the data is put back. Resume begins the run again before the tester carries on. A seeder Pause stopped is the paused
  turn, and Try it's app waits until it ends.
- **The skip comes from the route, not the spec** (diverges from `88f1ca6`). Only Ship's Try it skipped section is
  taken. Martin's `**Nothing to try:**` line, `pastCheck`, `Card.skippedTryIt` and `Card.movedOn` are left out. The
  section shows while `routeSkip(card.route)` holds `tryit`. Back to Try it already puts Try it back on the route.
- **Seed before the tester when Try it is left out** (diverges from `88f1ca6`). Martin skips Check's seeder for a card
  headed to Ship. Here the tester is then the only check of the bullets, so it needs the data most.
- **One bullet parser for the tester, the ticks and Ship** (extends). The fork parses How-to-verify bullets in
  `frontend/src/components/outcome.ts` for its ticks. That parser moves to shared `howToVerify()` in
  `specChapters.ts`, so the tester's numbers, the tick keys and Ship's lists read the same bullets.
- **Park fits the fork's card** (extends). Park works on a paused card and on a card that waits for the limit. Its
  reset also clears the fork's own per-start fields. Its stop-and-wait shares Pause's code, with Martin's session marks
  on top so a stopped turn's late writes never reach the new start. A worktree removal that fails still finishes the
  Park, as Delete and landing do (diverges from Martin's "as after Stop").
- **Windows put back retries** (new). After the app stops, the put back retries a file that Windows still holds, up to
  10 times over 5 s. A failure keeps the copy and leaves Martin's "Putting the local data back failed" note.

## Goals

- Cards reach you in Try it already tested in a browser, on test data.
- A card that can't go on yet goes back to Ideas without being deleted.
- Fewer trips to Build for small findings.
- Every ported part works with the fork's Pause, route and restart gate, on Windows, in the four skins.

## Non-goals

- The second card's commits, a real merge of Martin's main, and Martin's `Nothing to try:` spec line.
- Resuming a parked card from its kept branch: a card that starts again begins fresh.
- The role description lines and the rulebook's `RolePicker` from `251fea8` (see Open questions).
- Drop, native apps for the tester, and a tester for cards whose setup has no page to open.

## Design

### The 26 commits

The changelog entry lists every commit with its place. The builder doesn't take what is marked otherwise.

| Commit | Where it goes |
| --- | --- |
| `8afeec3` tester in Check · `185e44c` data put back exactly · `892ee29` seed before the tester | This card |
| `251fea8` seeder and `.hive-data/` | This card, without the role lines and `RolePicker` |
| `795550a` small bugs, keeper weighs a code fix | This card |
| `88f1ca6` skip Try it | This card takes Ship's Try it skipped section only |
| `adda7e3` Park · `cd3e4dd` Park in ☰ · `c2e6f4b` planner wait | This card |
| `23addbd` Sign off & pause · `43dbc0d` one hive per database · `5f34c53` project drag · `d540053` password managers · `a2f807b` chats rerun after the limit · `bead3fd` narration · `7b6466b` silent empty Home | The second card |
| `b17d509`, `6f6f2e2`, `775f990` Tailscale and the iPhone app | Left out: the fork reaches the phone over Meshnet, as an Android app |
| `3840eb9`, `11c1a57` Home's comb | Left out: the fork removed the comb |
| `7d9bc85`, `8d84c0d` lane strip colours | Left out: the skins own every colour |
| `c8ae15d` band on History · `d845566`, `605b7be` Projects selector | Left out: not picked |

**What not to copy from Martin's `hive.ts`.** His main carries `23addbd`'s `paused` field and `resume` action, which
mean something else than the fork's Pause. It also carries `skippedTryIt`, `movedOn`, `pastCheck` and `nothingToTry`.
Port each feature from its own commit's diff, never from his current file.

**What his specs assume but this card doesn't take.** The fork's behaviour stands in each case, and nothing of the
assumed commit is ported. The two known cases:

- **Try it's seeder on the limit.** Martin's seeder sets the hold quietly and relies on `a2f807b`'s retry on lift
  (`hit({ quiet: true })`, `retryOnLift`, `SETUP_RETRY_LANES`). Here it ends as the fork's setup does on a limit: the
  plain line with Retry, and the hold isn't set. Check's seeder waits like any hands-off turn, as Martin's spec says.
- **Where Park shows.** Martin's ☰ Park also sits on History, Sessions and Tokens (`c8ae15d`) and in the phone's Card
  sheet and dock (`b17d509`). Here Park is in ☰ on the card page only, at every width.

### Check

A round runs as Martin's tester spec says: the reviewer, then `testerPlan()`, then the tester's run and turn, then the
round lands once. The seeder runs once per start, in the first round whose reviewer found no bugs, before the tester's
data is set aside. The fork changes this in four places:

- **Check left out.** A card whose route leaves out Check has no round, so no tester and no seeder in Check. Its
  keeper-only Check visit (`keeperOnlyCheck`) stays reviewer-free and tester-free. It seeds as it enters Try it.
- **Try it left out.** The seeder still runs before the tester. The round's way on stays
  `laneAfterCheck(…, shipAfterCheck, openIssues, skip)`; `roundBugs()` feeds its bug count.
- **The run-once.** The tester's run starts the setup's servers only (`appEntries`). It never runs the setup's
  run-once command, which installs a build or opens an emulator.
- **The restart.** `liveWork()` counts a tester's run that has no turn yet, so Restart and update waits for it.

Small bugs come as `795550a` has them: `CHECK_SCHEMA.smallBugs`, `Card.smallBugsSent`, the "Small bugs" list in
`CheckView`, and the new lines in `roles/reviewer.md` and `roles/spec-keeper.md`. The fork's role files were trimmed
since; add the meaning in the fork's words, not Martin's paragraphs.

### Try it

Every place that starts Try it's app on entry calls `openTryIt` instead: the round's landing in Check,
`moveToTryIt` (Move on, a judged batch, your answers, a left-out Check), Back to Try it, and a setup's end in Try it
while no seed is made yet. `openTryIt` runs the seeder when `seederPlan()` says `run` and `Card.seed` is null, then
starts the app. `startApp` does nothing while `seed.state` is `running`, so Resume, a
setup's end and a restart can't start the app mid-seed. The run-once still runs after the servers, as today.

**The test guide** (`components/TestGuide.tsx`) keeps the fork's ticks and adds Martin's grouping:

- **Yours to try,** first: each bullet the tester didn't pass, with its reason.
- **The tester passed N, in Check round R:** the rest.
- **One list when the tester passed nothing.** The two headings show only when the tester passed at least one bullet.
  Otherwise (every bullet can't verify, no tester ran, or Check is left out) the guide shows one list of every bullet,
  each with the tester's reason when it has one. A line says why no tester ran when the card has a Check round. With
  Check left out there is no round, and no such line.
- **Every bullet keeps Pass and Fail.** A Fail still writes its line into the feedback box. The line's number is the
  bullet's place in the spec, not its place in the guide, so it matches the tester's numbers.
- **Matching by key.** A tester result is matched to a bullet by `howToVerify()`'s `key`, the bullet's lines joined
  with single spaces. A bullet the spec keeper reworded has no result, and is yours to try.

**Test data** (`components/TestData.tsx`) sits between The app and the test guide, as Martin built it.

### Ship: Try it skipped

Ship's panel shows a **Try it skipped** section above what Land on main will do, while the card is in Ship and its
route leaves out Try it:

- **The reason:** the product owner's reason for leaving out Try it, from `route.recommended`. When you switched it off
  yourself: "You left Try it out in Refine."
- **The bullets,** from the shared guide logic: "The tester passed N, in Check round R", then **Not tried**, each with
  the tester's reason. With no tester round, every bullet is Not tried, with why: "Check is left out too, so no tester
  ran.", or the round's `tester.reason`.
- **Check's small bugs,** when the last round left any, since no later trip carries them: each bug, then Martin's line
  "Back to Try it, then Send back, can ask for any of them."
- **The way back:** "Back to Try it opens it with the app, the test data and Send back."

Ship's Check panel then leaves out the bullets, so none is listed twice. Home's Ship entry, notifications and the lane
strip don't change: the strip already strikes Try it through.

### Pause, the restart gate and the limit

- **Pause in Check during the tester's turn:** the turn ends as a paused turn, then the run ends (app stopped, ports
  swept, data put back). Pause answers after the put back.
- **Pause while the run begins or ends,** with no turn yet or no more: refused with "The card is moving. Pause it in a
  moment.", as during a move.
- **Resume** runs the stored tester turn through the tester's starter: the run begins, then the turn carries on,
  told the app was started again and the data put back.
- **Pause during a seeder turn,** in Check or Try it: the seeder's turn is the paused turn. Its 10-minute timer stops,
  and Resume gives it a new 10 minutes. In Try it, Resume doesn't start the app while the seed runs.
- **The restart gate:** the tester's starter checks the gate before it begins the run. A tester turn the gate holds
  begins no run: it is stored as a held row, and the gate's lift or Cancel starts it through the starter. When the
  gate closes while the run begins, the run ends before the turn is stored as held, as a turn that starts waiting for
  the limit does. So no run stays up without a turn, and Restart and update never waits on one.
- **The limit:** a tester turn that hits the limit ends the run, and the carry-on begins it again, as in Martin's
  spec. Check's seeder waits like any hands-off turn; Try it's seeder never waits.
- **At startup,** every folder under `set-aside/` is put back before any turn resumes, paused cards included.

### Windows

- **The browser.** `@playwright/mcp`'s `cli.js` is found with `require.resolve` and run with `process.execPath`, never
  through `npx` or a shell. Its `--output-dir` is a folder in `os.tmpdir()` per run, removed at the end. Playwright
  finds Chrome in its usual Windows places. Without Chrome, the tester reports `blocked` with the reason.
- **The browser's tools.** The page tools are allowed without a check. `browser_run_code_unsafe` and
  `browser_file_upload` reach past the page, so they are left out of that list, and `canUseTool` refuses them when
  auto mode passes such a call on. Auto mode may decide a call itself, so this is a guard, not a guarantee: as for
  every role, the tester's limits are in its instructions, and it has a shell anyway.
- **The set-aside.** `COPYFILE_FICLONE` falls back to a full copy on NTFS, so a large `.hive-data/` costs time and
  disk. The folder is `~/.claude-hive/set-aside/<card>/`.
- **The put back.** The app stops through the fork's `killTree` (`taskkill /T /F`), then `stopListeners` sweeps the
  card's ports by working folder (`preview/windowsProcesses.ts`). A Windows process can still hold a file for a moment
  after that, so each replace or remove that fails with `EBUSY`, `EPERM` or `EACCES` is tried again, up to 10 times
  over 5 s. Then the failure path applies: the round lands, the copy is kept, and the next startup tries again.
- **The seeder's tools.** `roles/seeder.md` says to use the app's own tools or a Node script, since `sqlite3` may not
  be installed on Windows.

### Park

Park works as Martin's two Park specs say: the `parked_at` cut, `Hive.park`, the `park` event, the issue status
`parked`, the new slug `hive/<slug>-<n>`, and Delete and landing removing every kept branch. It is a card control in
☰ (`CardMenu`, a new `ParkCard` that asks in the band), never a lane action except on the planner's wait line. The
fork adds:

- **Refusals.** Park is refused while a Pause or Resume of the card runs, while the card holds turns for the restart
  ("The card waits for the restart. Park it after the restart."), and in Ship, Done and Ideas.
- **A paused card** can be parked. Pause leaves a running setup to finish, so Park still stops a running setup and
  waits for it, as on any card, then goes to git. Only the paused turn is dropped without a stop. Park's patch clears
  `paused`, which closes the paused span.
- **The stop.** Park marks the sessions it stops (`parkedSessions`) and waits up to 30 s, through the same helper
  Pause uses. A tester's run ends without a put back, and its copy is dropped, since the worktree goes.
- **A removal that fails finishes the Park anyway.** On Windows `git worktree remove --force` fails while a process
  still holds the folder. Git then unregisters the worktree and leaves a folder with no `.git` file, from which git
  reaches your own checkout. So Park kills the turns still alive after the 30 s wait (`turn.kill()`), and tries the
  removal again as the put back retries a held file. If it still fails, Park moves the card to Ideas as usual, drops
  its worktree path as Delete and landing do, and adds the note "Park couldn't remove the folder <path>. Remove it by
  hand once nothing uses it." The checkpoint is already on the branch, and Start uses a new slug. Martin's "as after
  Stop" rule stays only for a failure before the removal (aborting a merge, the checkpoint), when the worktree is still
  whole.
- **The reset** adds the fork's per-start fields to Martin's list: `paused`, `size`, `route`, `ticks`, `onceActive`,
  `turnStatus`, `seed`, `checkRun` and `smallBugsSent`. The new product owner sizes the card again. The old size stays
  in History through its `size` events.
- **More reads cut by `parked_at`:** `visitedLanes` (`CardDetail.visited` and the skipped lanes), `signedOffBefore`
  (Put back works again before the new start's first sign-off) and `sizesOf`. History, Tokens, Sessions and the
  card's time read every row, so Where the time went counts both starts.
- **The Ideas view** of a parked card shows Martin's "Parked from Build on 3 Dec. The work is kept on hive/<slug>."
  line above the Idea panel.

### The planner's wait

As `c2e6f4b`: `PLAN_SCHEMA.status` gains `waiting` with `missing` and `waitsFor`, beside the fork's `size` and
`sizeReason`. Every planner message ends with the project's cards that aren't on main. The wait is an error line with
a `wait` field, offering Park, Retry and Back to Spec, with Park as the main button. Home shows it as "Plan · waits",
under the Stuck notification switch, on the desktop and on paired phones. The wait line is drawn in the needs-you
tint, never as a lamp, since the card's coupon track already lights the lane. Martin's Plan panel lines for a wait
("No plan yet: it waits for …") aren't taken: the Plan panel keeps its usual empty line, and the chat's wait line
carries the wait and its buttons.

### Data and API

- **Cards:** `check_run`, `seed`, `small_bugs_sent` and `parked_at`, as Martin's specs give them.
- **Shared types:** `CheckRun`, `TesterRound`, `BulletResult`, `SeedRun`, `SetupData`; `CheckRound.tester` and
  `smallBugs`; `SetupReport.data`; `ChatAuthor` gains `tester` and `seeder`; `ErrorAction` gains `park`;
  `ForYouKind` gains `plan-waits`; `CardSummary.parkCount`; `CardDetail.checkRun`, `seed`, `smallBugsSent`, `parks`.
- **Roles:** `roles/tester.md` and `roles/seeder.md`, without a `description:` line. `ROLE_TURNS.tester` gets
  `browser: true` and `TESTER_SCHEMA`; `ROLE_TURNS.seeder` gets `SEEDER_SCHEMA`. `PLANNED_ROLES` loses `tester`.
- **API:** `POST /api/cards/:id/park` and `POST /api/cards/:id/seed`. `check.updated` carries `checkRun`, and
  `seed.updated` is new.

### The page

Every new piece (the tester's part of `CheckView`, Small bugs, `TestData`, the guide's groups, Ship's section, the
wait line, `ParkCard`, the parked line) uses role tokens only, carries no state glyph, and is checked in the four
skins, light and dark, and at phone width. Martin's CSS comes in his token names only where the fork has them, as
DESIGN-PRINCIPLES' After an upstream merge says.

### Docs

- **CONCEPT.md:** the Check row (the seeder, then the tester, for a page to open); Try it's bullets (Test data, the
  guide's groups); Lane Actions (Park leaves every row but Plan's wait line; "Park, Delete and Drop are card
  controls"; a paused card offers Resume, and Park and Delete card in ☰); Ideas that wait (Waits for can change again
  after a Park); Worktrees (a fresh start in place of "rebuilds the worktree"); Mockups (the tester opens a kept
  mockup's pages, no screenshots); Hands Off (the tester's turns are hands-off).
- **ARCHITECTURE.md:** the tester's and seeder's Roles rows; `ROLE_TURNS.browser`; Role reports; the Card Moves rows;
  Preview Service (the app runs for the tester's turn; the screenshots line goes); Restarts; `set-aside/` under
  runtime data; the Data Model; the API; `@playwright/mcp` in the Tech Stack; Risks 3 and 6.
- **PRODUCT.md** follows CONCEPT. **DESIGN-PRINCIPLES.md:** the card page table's Check, Try it and Ship rows, and
  Park in ☰.
- **The changelog entry** `check-tester-test-data-and-park` holds the 26-commit table, and cites
  `2026-12-04-pause-a-card` and `2026-12-03-route-leaves-out-lanes`.

## Open questions

- **Q:** Should Check seed before the tester when the route leaves out Try it? **Default:** yes. The tester is then
  the only check of the bullets.
- **Q:** Take `251fea8`'s one line per role and the rulebook's `RolePicker` too? **Default:** no. The brief doesn't
  pick them, and the seeder and tester show in the fork's role list as they are.
- **Q:** Does a parked card lose its size and route? **Default:** yes. A fresh start is sized again, and History keeps
  the old size.
- **Q:** Copy Martin's six specs into `docs/specs/`? **Default:** yes, unchanged, so the fork's docs can cite them. His
  changelog entries aren't copied: this card's entry names his commits.
- **Q:** How long does the put back retry a held file on Windows? **Default:** 10 tries over 5 s.

## Alternatives considered

- **A real merge of Martin's main:** the fork's skins, Pause, route and Windows code conflict throughout, and his
  `paused` clashes by name with the fork's Pause. Rejected in Refine.
- **Martin's `Nothing to try:` line:** two ways to skip Try it would disagree. The route stays the one way.
- **Park rebuilding the worktree from the kept branch,** as CONCEPT says today: the old code a Park exists to escape.
  Rejected in Refine.
- **Hooking the tester's run into each fork path separately:** a missed path would test against a stopped app or put
  data back under a running turn. One starter is easier to guard.
- **Bundling Playwright's own Chromium:** an extra download at install. The installed Chrome is enough.
- **Park refusing before it deletes,** after a test that nothing holds the folder: you chose to finish the Park
  anyway, as Delete and landing do.
- **Martin's Park failure rule plus a guard** against git commands in a folder that isn't its own top: you chose to
  finish the Park anyway, so no card is left pointing at a broken folder.
- **Small bugs failing the round on a card whose route leaves out Try it:** you chose to list them in Ship's Try it
  skipped section, with no extra trip to Build.
- **Small bugs only under Check in Ship's right column:** you chose to list them in the Try it skipped section, where
  you look before Land on main.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: an Opus 5.5 lead plus 4 Sonnet 5.5 chunks.** The lead first settles the shared types, the report
  schemas and `howToVerify()`'s signature. It then builds `hive.ts` in two passes: the tester, seeder and small bugs
  with Pause, the restart gate, the limit and the route; then Park and the planner's wait. Role files are the lead's.
- **In parallel from the start:** one chunk builds `preview/localData.ts` with the Windows retries, tested on a
  throwaway repo; another moves the bullet parser into shared `howToVerify()` and builds the guide's grouping, with
  tests.
- **Once the types are in:** a page chunk builds `CheckView`, `TestData`, `TestGuide`, Ship's section, `ParkCard` in
  ☰, the wait line and the parked line, in four skins and at phone width. **After the core:** a docs chunk on Sonnet
  (the docs are the source of truth) writes CONCEPT, ARCHITECTURE, PRODUCT, DESIGN-PRINCIPLES, the changelog, and copies
  Martin's specs.
- **Before reporting:** one Opus 5.5 subagent reviews every path that starts or ends a tester turn or a Park, since a
  missed one loses the worktree's data.

## Amendments

- 2026-12-05: The Plan panel keeps its usual empty line while the plan waits, without Martin's two wait lines. The chat's wait line already says what is missing and offers Park, so a second line isn't worth a trip to Build.
- 2026-12-05: Try it's test guide shows its two headings only when the tester passed at least one bullet, and otherwise one list with each bullet's reason. The list's content is the same, and the headings only add value when there are two groups.
- 2026-12-05: The tester's two refused browser tools are a guard in the permission check, not a guarantee, since auto mode may decide a call itself. Every role's limits live in its instructions, and the tester has a shell anyway.
