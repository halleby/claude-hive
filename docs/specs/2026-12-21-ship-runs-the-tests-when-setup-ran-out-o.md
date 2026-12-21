# Ship runs the tests when setup ran out of time

A setup that runs past its limit keeps no report, so the card has no test command, and Ship lands it untested
(`landingTests` in `hive.ts`: "the worktree has no finished setup"). On 2026-12-21 two villa-ultima cards and one
claude-hive card landed that way. This card closes the gap in three places. Build runs a setup that failed before Build
once more, and waits for it. Land on main and Accept & land on main ask first when the card still has no finished setup.
The setup's limit goes from 10 to 20 minutes, so a slow repo's setup finishes the first time.

## Outcome

**What you get:**

- A card whose setup failed before Build gets one more setup as it enters Build. Build waits for it. When it finishes,
  Check's tester, Try it's app and Ship use its install and its test command.
- Land on main and Accept & land on main ask "Land with no tests? The setup didn't finish." when the card has no
  finished setup, on Home and on the card page.
- A worktree setup runs up to 20 minutes before the hive stops it. The seeder keeps its 10 minutes.

**How to verify:**

- Take a card whose chat says "The worktree's setup didn't finish: …" before Build. Let it reach Build: Build's chat
  says it runs the setup once more, a setup runs, and the developer starts after it ends.
- Press Stop while that second setup runs: the developer starts at once. Send the card back to Build later: no setup
  runs again.
- Press Land on main on a card with no finished setup, in Ship and on Home: the confirm row asks "Land with no tests?
  The setup didn't finish." Cancel lands nothing. Land on main lands it. Accept & land on main in Try it asks the same.
- A card with a finished setup lands with no new question, and its tests run on the squash as before.

## The result

- **What:** Build's second setup run, Land on main's question and the 20-minute setup limit, in
  `packages/backend/src/hive.ts`, the page's Land on main, and the docs.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **Where the second run is decided** (extends). `startDeveloper`'s setup wait (`hive.ts`, "Build waits for the
  worktree's setup") gets a third case beside "running" and "never had one": a setup that failed before Build. It uses
  the same wait, the same Stop and the same start of the developer in `endSetupNow`. No new code path waits.
- **`SetupReport.endedIn`** (new). An optional field in `packages/shared/src/index.ts`: the lane the card was in when the
  setup ended. `endSetupNow` writes it for done and failed. Build runs the setup again only when it is `failed` and
  `endedIn` is Refine, Mockup, Spec, Plan or missing. The setup is a JSON column, so this needs no migration. Rejected a
  card column (a migration for one flag) and reading the `setup` events (a scan on every Build entry).
- **Land on main's question reuses the owed step's** (extends). `LandBody` and `AcceptBody` get `untested?: boolean`.
  `Hive.land` and `Hive.accept` refuse with 409 and the question's words without it, as `refuseLandingOwed` does for
  `owed`. The page asks in its confirm row and sends the flag. The three internal calls to `land(cardId, { owed: true })`
  send `untested: true` too: `retry()`'s record-line branch, `retry()`'s Ship branch and `carryOn()`. You said yes at
  the press, and Retry has no confirm row.
- **One rule for "no finished setup"** (new). A shared `setupUnfinished(setup)`, true when `setup?.status !== "done"`.
  `landingTests`, the refusal, `ShipPlan.untested` and the page all read it, so the warning, the question and the
  server's refusal can't disagree.
- **Home reads `ShipPlan.untested`** (extends). `LandConfirm` already reads the ship plan before its button turns on, so
  a new boolean there needs no new request. The card page reads `CardDetail.setup`, which it has in Try it too.
- **Two limits, one test hook** (diverges). `SETUP_LIMIT_MS` (20 minutes) for `runSetup` and a setup turn in
  `startTurn`, and `SEEDER_LIMIT_MS` (10 minutes) for the seeder. Today they share one limit
  (`docs/specs/2026-12-03-test-data-for-try-it.md`, The seeder's turn). `HiveDeps.setupLimitMs` still overrides both, so
  the seeder's tests keep their short limit unchanged.
- **The line says the default's minutes** (reuses). "It ran longer than 20 minutes and was stopped." is built from
  `SETUP_LIMIT_MS`, not from the test hook, as today's fixed "10 minutes" is. The seeder's line stays "The seeder ran
  longer than 10 minutes and was stopped."

## Goals

- No card reaches main untested only because its setup was slow, unless you say yes to it.
- Slow setups, such as villa-ultima's, finish on their first run.
- Backend tests cover a setup that ran out of time, Build's second run, and Land on main's question.

## Non-goals

- A setup that finished and found no test command. It lands as now, with "No tests ran: the setup found no test command."
- Faster setups for villa-ultima itself, such as not copying `documents/`.
- Checks beside the setup's one test command, such as a separate `npm run lint` step in Ship.
- A setup limit per project, and the 60-minute limit on a landing's test run.
- Test commands from an earlier card's setup or from a project setting.

## Design

### Build runs a failed setup once more

`startDeveloper` waits today when `entering.setup` is null or `running`. It also waits now when the setup is `failed`
and its `endedIn` is a lane before Build, or missing. It calls `startSetup`, as it does for a null setup, and notes
"The worktree's setup didn't finish before Build. Build runs it once more and waits for it. Stop ends it, and Build goes
ahead." The setup joins the queue, where a card in Build goes first (`setupOrder`).

- **How it ends.** `endSetupNow` already starts the developer when the card is in Build and the developer hasn't
  started this visit. Done or failed, the developer starts. The new setup's `endedIn` is `build`.
- **Never twice.** A setup that failed in Build, by Stop, its limit or a failure, has `endedIn: "build"`. A later Build
  visit, a Retry or an amendment's Build reads that and goes ahead. A setup that failed in Check, Try it or Ship, after
  a Prepare it again, has its own lane there, and Build doesn't run it either. Prepare it again still works as now.
- **A setup stored before `endedIn`** reads as missing, so a failed one runs once more on the card's next Build entry.
  That takes in today's cards in Plan whose setup ran out of time.
- **The limit and the restart.** While the plan's limit holds, the setup waits in the queue and Build waits with it, as
  for a null setup today. A restart treats it as any queued or running setup.
- **The developer's start** doesn't change: it still gets "The developer installs what it needs itself." when the
  second run fails too.

### The setup's limit

`runSetup` arms `SETUP_LIMIT_MS` (`20 * 60_000`) where it now arms `10 * 60_000`. `startTurn` arms `SETUP_LIMIT_MS` for
a setup turn with no run timer, and `SEEDER_LIMIT_MS` (`10 * 60_000`) for a seeder turn. Both read
`this.deps.setupLimitMs` first. `setupRanOut` and `onSetupEnded` end the setup with "It ran longer than 20 minutes and
was stopped." Pause's seeder row in `card-moves.md` keeps its 10 minutes.

Three existing tests expect "It ran longer than 10 minutes and was stopped.": `setupQueue.test.ts` (two) and
`tryit.test.ts` "stops a setup that runs past its time limit". Their expected text changes to 20 minutes, with the
person's yes given in Spec on 2026-12-21. Nothing else in them changes. Any other existing test that breaks under the
new Build rule comes to the person before it changes.

### Land on main asks first

- **The words.** `LAND_UNTESTED_QUESTION = "Land with no tests? The setup didn't finish."` in
  `packages/shared/src/laneActions.ts`, beside `landOwedQuestion`. A shared `landQuestion(owedName, untested)` joins the
  owed question and this one, owed first, or returns null. Every place that asks uses it.
- **The server.** `Hive.land` and `Hive.accept` with `land: true` call a `refuseLandingUntested(card, body.untested)`
  after `refuseLandingOwed`: 409 with `LAND_UNTESTED_QUESTION` while `setupUnfinished(card.setup)` and `untested` isn't
  `true`. `shipPlan()` adds `untested: setupUnfinished(card.setup)` to `ShipPlan`. All three `land(cardId, { owed: true })`
  calls in `hive.ts` also pass `untested: true`, as each passes `owed: true` today:
  - `retry()`'s record-line branch (`RECORD_LINE`), in Ship before the landing;
  - `retry()`'s Ship branch, where every Retry starts the landing over;
  - `carryOn()`, for a landing that waited for the plan's limit.

  A call left without the flag would answer 409 with the question on a card with no finished setup, where you can't
  say yes.
- **Home.** `LandConfirm` shows `landQuestion` as its note line when the plan says `untested` or a step is owed, and sends
  `untested: true` with Land on main, Discard them and land, and Accept & land on main. The note replaces
  `ShipPlanWarnings`' "No tests will run: the worktree has no finished setup" line in this row, so it isn't said twice.
- **The card page.** `LaneActionInput` gets `untested?: boolean`, set by `laneActionsFor` from
  `setupUnfinished(detail.setup)`. `confirmLine` asks `landQuestion` for Accept & land on main, as it asks the owed
  question today. `ShipView` sets `confirm: landQuestion(…)` on Land on main and Discard them and land, as it does for
  the owed step. Both views send `untested: true` with the press when it applies. Ship's panel keeps its "No tests will
  run: …" step.
- **A setup still running** in Try it or Ship, after Prepare it again, counts as unfinished: the landing would run no
  tests.

### Docs

Each says what is now true, in the change itself:

- `docs/CONCEPT.md`: Worktrees ("its full 20 minutes"), the Build lane's row, and Ship's step 3 and its question.
- `docs/architecture/sessions.md`: the setup queue's 20 minutes, the seeder's 10, and Build's second run.
- `docs/architecture/card-moves.md`: Build's wait row (31), and the Accept & land on main and Land on main rows (88, 94).
- `docs/architecture/lane-actions.md`: `LaneActionInput.untested`, `landQuestion` in `confirmLine()` for Accept & land
  on main, and `untested` sent with the press beside `owed`.
- `docs/architecture/api.md` (`untested` on `/land` and `/accept`) and `docs/architecture/data-model.md`
  (`setup.endedIn`).
- `PRODUCT.md`: one bullet, written from CONCEPT.md.
- `docs/changelog/2026-12-21-setup-again-in-build-and-untested-landings.md`.

## Open questions

- **Q:** Should the second run also apply to a setup that failed in Check, Try it or Ship and then goes back to Build?
  **Default:** no. A failure there came after Build already waited for a setup, or from your own Prepare it again.
- **Q:** Should Land on main ask while a setup is still running, or wait for it? **Default:** ask. Waiting in Ship is
  new behaviour the brief doesn't ask for.

## Alternatives considered

- **Refuse to land with no finished setup.** Rejected in Refine: you can still land, after a yes.
- **Run a setup again in Ship, before the squash.** Rejected in Refine: Ship would wait up to 20 minutes at your press,
  and Check's tester and Try it's app would still have had no setup.
- **Reuse an earlier card's test command, or a project setting.** Out of scope: a command from another worktree can be
  wrong for this card's.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk.** The lead builds the shared part first (`setupUnfinished`, `landQuestion`,
  `LAND_UNTESTED_QUESTION`, `untested` on `LandBody`, `AcceptBody`, `ShipPlan` and `LaneActionInput`, `endedIn`), then
  the backend in `hive.ts` with its tests, then the docs and the changelog entry. Once the shared part is in, one
  subagent builds the page: `LandConfirm.tsx`, `Card.tsx` (Try it and Ship), `components/laneActions.ts`,
  `api/client.ts`, and their tests.
- **Opus 5.5 lead, Sonnet 5.5 for the page.** The `(new)` `endedIn` rule and the split limit carry the risk. The page
  follows the owed step's pattern with a settled shared API.
