# A card is done when its result reaches you

Today a card counts as Done when its commit lands on main. A card whose result goes outside the repo (an artifact, a
message, a report, a deploy) can land with that last step never run, and the board still says Done. Card `252cf947`
landed "Draft … nothing is published yet", and the review page never changed. This card makes every card name its
result and its **steps outside the repo** in the brief and the spec. A step that waits for your yes stops the card,
not a session: Build prepares the output on the branch and ends. Your yes, **Run the step**, resumes the developer's
session to do the step, and a read-only **verifier** reads the result back. A card that lands with a step **still
owed** stays in Ship, on Home, until the step is done or you mark it done.

## Outcome

**What you get:**

- Every brief and spec says what the card delivers, where it goes, and each step outside the repo, with when each
  runs: at your yes, in Build, or after the landing.
- Build prepares a waiting step's output on the card's branch and ends. In Try it, a card with no app shows that
  output (a draft page, a report or a message) and offers Run the step and Mark it done, on the card and on Home.
- After Run the step, the verifier reads the result back from where it went. Try it shows what it found and the link.
- Land on main with a step still owed asks first. The commit lands, and the card stays in Ship as "Ship · still owed"
  until the step is done or marked done. Done shows the result's link.

**How to verify:**

- Run a card whose spec's `## The result` has a step "Publish the draft to a test artifact", marked "Waits for your
  yes". When it reaches Try it, the panel shows the draft and "Waits for your yes", and the artifact is unchanged.
- Press Run the step on Home. Home asks first, naming the step and where it goes. Confirm: the developer publishes,
  the verifier reads the artifact back, and Try it shows the link and what it found. Accept, then Land on main: the card goes to Done, with the link in its side column.
- Run a second such card, Accept it and press Land on main without running the step. A confirm names the step. After
  the landing the card stays in Ship, and Home lists it as "Ship · still owed". Run the step there: the card goes to
  Done.
- A card whose spec says "Steps outside the repo: none" goes from Try it through Ship to Done as it does today.

## Key decisions

- **The result lives in the spec** (extends). A new `## The result` section, after Outcome, in a fixed form that
  shared `resultOf()` parses, beside `howToVerify()`. Every sign-off and every spec keeper or amendment commit stores
  the parse as `Card.result`, and every later lane reads that copy. The person signs off which steps wait for a yes, so
  the spec owns it. The brief carries the same facts as `Brief.result`, written through `write_brief`. The parse fails
  closed: a step with no flag line the parser knows waits for your yes. Sign-off, and each keeper or amendment commit,
  refuses a section that is missing or doesn't parse. A spec change that takes a yes away from a step comes to you.
- **The form is in `roles/spec-writer.md`** (diverges). The spec format's `format.md` lives in
  `~/.claude/skills/spec-format/`, outside this repo. The role file adds the section, so the hive's own repo holds the
  form its parser reads.
- **One rule for every kind** (new). A step is a name, when it runs (at your yes, in Build, or after the landing) and
  read-back words. The hive never knows
  "artifact", "message" or "deploy". The page picks the destination's icon from its shape (a link, a path in the repo,
  or words), never from its kind.
- **The yes stops the card, not the session** (new). The developer prepares the output, commits it, reports its path
  and ends its turn. Run the step resumes the same developer session with a new rider, `step-runner`, at the top of
  its message, as the spec keeper rides in the spec writer's session. `canUseTool` refuses `AskUserQuestion` in a step
  turn and a verifier turn, as it does for the keeper: neither ever waits on a picker.
- **The verifier is a new one-off role** (new). A read-only Opus session per read-back, never resumed, kept for the
  Sessions page, as the spec reviewer and the committer are. It gets your MCP servers and the Artifact tools, unlike
  the tester. A wrong "found" hides a lost step, so the cheaper tiers don't clear the bar.
- **Per-step facts are keyed by the step's name** (reuses). `Card.stepRuns` maps each step's one-line name to its run,
  as `Card.ticks` maps a How-to-verify bullet's text to its tick. An amended step with a new name starts owed.
- **A card with a step still owed stays in Ship after landing** (diverges). Land on main lands the commit, keeps the
  worktree at the landed commit and deletes the branch. The card leaves Ship for Done only when its last step is done
  or marked done. Run the step after the landing runs from that commit. A step that says "Runs after the landing", such
  as a deploy, runs only there. This diverges from "on main is Done" and
  from removing the worktree at the landing, and it replaces the brief's Out of scope line on steps after the landing,
  as you chose in Mockup.
- **A landed card counts as on main, not only a card in Done** (extends). An idea waits for code on main, and a
  still-owed card's code is there. Every place that asks whether a card is on main reads `landed` as well as Done:
  `WaitLink` gains `landed`, and `stillWaits()` and `waitingChain()` treat a landed card as Done.
- **A step that needs no yes runs in Build, and Check's reviewer reads it back** (extends). `CHECK_SCHEMA` gains
  `readBack`, and a step the reviewer doesn't find counts as one bug in `roundBugs()`. So does a Build step with no
  run. Any step whose run isn't done is still owed at the landing, whatever its flag.

## Goals

- Every card says what it delivers and where it goes, before Build starts.
- No session waits on a picker for a yes.
- Nothing outside the repo is lost between Accept and Done, and the board shows what is still owed.
- An artifact, a message, a report and a deploy take the same path, with no rule per kind.

## Non-goals

- Why the hive ended the developer's session three times on 3 and 4 December before you answered its picker. That
  bug has its own card.
- The publish that card `252cf947` still owes.
- A ready-made tool per destination, such as a mail sender or a deploy command. Sessions use the tools they have.
- Cards already in Done. A card signed off before this change behaves as today until its next sign-off, which needs
  the section.
- Undoing a step that ran, such as an unpublish or an unsend.
- Two steps at once. Run the step and Mark it done act on the first step still owed, in the spec's order. Before the
  landing, Run the step skips a step that runs after the landing.

## Design

### The result, in the brief and the spec

`Brief.result` is `{ what, goesTo, steps: { name, when }[] }`, required in `write_brief`'s input and read as null in
a brief stored before it. `when` is `yes`, `build` or `after`. `BriefPanel` shows it as "The result", after What done
looks like: What, Goes to, and each step with "Waits for your yes", "Runs in Build" or "Runs after the landing". A code
card's result is "The app", or a path in the repo, with no steps.

The spec writer turns it into this section, right after Outcome:

```markdown
## The result

- **What:** The review page, round three.
- **Goes to:** Artifact · https://claude.ai/artifact/Qm3x7Rk2vB
- **Steps outside the repo:**
  1. Publish the draft to the review page.
     - Waits for your yes.
     - Read back: the page's version is new, and its banner says round two is closed.
```

Each step has one flag line: "Waits for your yes.", "Runs in Build." or "Runs after the landing." A card whose result
lands with its commit says `- **Steps outside the repo:** none.` `resultOf(specText)` returns `CardResult { what,
goesTo, steps: ResultStep[] }`, with `ResultStep { key, name, when, readBack }` and the key the name on one line. A
step with no flag line the parser knows gets `when: yes`. For a spec with no section, or one that doesn't parse, it
returns an error that says why.

The parse fails closed:

- **Sign-off** refuses with 409 and the parser's reason when the section is missing or doesn't parse. Otherwise
  `Hive.signoff()` writes `Card.result` in its move transaction, from the text it commits.
- **A keeper or amendment turn** that leaves a section that was there unreadable isn't committed. The turn fails with
  "The spec's `## The result` doesn't read: <why>." and Retry. Otherwise the hive writes `Card.result` again with the
  commit.
- **A spec change that takes a yes away** from a step (its `when` was `yes` and isn't, or the step is gone) comes to
  you. After a keeper turn, `Card.result` keeps the yes, and a question waits through the keeper's question path:
  "The spec keeper changed “…” so it no longer waits for your yes." Keep the yes (Recommended) sends the keeper an
  `answers` turn that writes it back. Drop the yes takes the new parse. An amendment, or Review & sign off, that would
  sign off on its own doesn't: Sign off is yours, with a note that names the step.

### Per-step facts

`Card.stepRuns` (`cards.step_runs`, JSON) maps a step's key to its `StepRun`:

| Field | Holds |
| --- | --- |
| `state` | `ran` (ran in Build, not read back), `running`, `reading`, `done` or `failed`; missing means not run |
| `prepared` | The prepared output's path in the worktree, from the developer's report; null for a deploy, whose output is the branch |
| `ran`, `link` | What the run did, in its own words, and where the result is now |
| `found`, `readBy` | What the read-back found, and `verifier`, `reviewer` or `you` (Mark it done) |
| `reason`, `at` | Why it failed, and when the run last changed |
| `base` | The prepared file's blob, or the branch's tree when `prepared` is null, when it ran |

A step **still owed** is any step whose run isn't `done`, whatever its `when`. A run in state `ran` counts as done
only on a card whose route leaves out Check. `CardSummary.owed` is the first one's name and `when`, or null.
`CardDetail.result` joins `Card.result` with the runs, for the page. Each change writes a `step` event for History.

At each developer `done` report, a step that is `done` loses its run when its prepared file's blob changed. A `yes`
or `after` step with no prepared file loses it when the branch's tree changed. A `build` step with no prepared file
keeps its run, unless the developer reports that it ran again: the developer runs it again only when the visit changes
its output, and the tree can't tell. A note in Build says "The draft changed since “Publish …” ran. It waits for your
yes again." A Build step that lost its run and wasn't reported run again in that report is a bug in Check.

### Build stops at the yes

Every developer message that starts a Build visit lists `Card.result`'s steps, numbered, each with its own line:

- **`yes`:** "Prepare it on the branch, report where, and don't run it."
- **`after`:** "Prepare it on the branch, report where, and don't run it: it runs after the landing."
- **`build` with no run, or a failed read-back:** "Run it, and report what you did and its link."
- **`build` that is `done`:** "Done at <link>. Run it again only if this visit changes its output, and report it."

`DEVELOPER_SCHEMA` gains `steps: { step, prepared, ran, link }[]`, matched by number. The hive writes `prepared` for
a `yes` or `after` step, and `state: ran` with `ran` and `link` for a step it ran.

`ChecklistView` adds each `yes` and `after` step after the session's own items, with the hourglass and "Waits for
your yes, in Try it." or "Runs after the landing, in Ship." It reads `CardDetail.result`, so it never depends on the session's task list. The planner's plan ends at the
yes, with no second run.

### Check reads back the steps that ran

The reviewer's message lists each `build` step, numbered, with the developer's words and link. `CHECK_SCHEMA.readBack`
is `{ step, found: string[], link, ok }[]` for the steps in state `ran`. `ok: true` sets the run `done`, `readBy:
reviewer`. `ok: false` sets it `failed`, and `roundBugs()` counts it as a bug: "“…” didn't reach its place: …".
`roundBugs()` also counts each `build` step with no run, from `Card.stepRuns`: "“…” didn't run in Build." A `yes` or
`after` step that ran early is a bug too. A failed step that Move on takes past Check stays still owed. With Check left out, a step stays `ran`, and Try it says "Not read back:
Check is left out.", as keeper fixes close with a note today.

### Try it shows the result

`TryItPanel` draws **The result** in place of "Nothing to run: you try this card yourself.", and under The app for a
card with an app:

- **What** and **Goes to**, with one icon chosen by the destination's shape.
- **The prepared output:** a `yes` or `after` step's `prepared` file, or the Goes to path when it is a file in the worktree. An
  `.html` file opens in a new tab through `GET /api/cards/:id/result/<path>`, sandboxed and never cached, as a mockup
  page is. A `.md` file renders inline with `Markdown`. Any other file shows its path and size.
- **The result route's scope:** it serves only the card's stored `prepared` paths and a Goes to file, each resolved
  inside the worktree, and refuses every other path with 404. Like the mockup route, it is an exception to the API
  guard in `security.ts` (`Origin: null` passes, with `Access-Control-Allow-Origin: *`), so this list keeps another
  page from reading the card's git-ignored local files through it.
- **Steps outside the repo,** each with a pill: Waits for your yes (needs-you tint), Running or Reading back (working
  tint), Done (done tint, with what was found and the link), Ran in Build, Runs after the landing, Didn't run (stopped
  tint, for a failed run that never ran: stopped, blocked, failed or no report), or Read-back failed (stopped tint, for
  a step that ran but the verifier didn't find).

**Run the step** (`POST /api/cards/:id/run-step`, `Hive.runStep`) takes the first step still owed. Before the landing
it skips `after` steps, and it is greyed with "“…” runs after the landing. Land on main first." when only those are
left. It refuses while a turn runs, on a paused or waiting card, and in Ship while the card lands or is queued. It sets the run
`running`, notes "You said yes. The developer runs “…”.", and resumes the developer's session (its `build` row) in
the card's worktree. The message has `roles/step-runner.md` at its top, the step, its read-back words and the prepared
path, and ends with `STEP_SCHEMA { status, blockedReason, step, ran, link }`. The turn speaks in the card's lane chat
as the developer, with the label `Step · <name>`.

- **`done`:** the run is `reading`, and the verifier starts.
- **`blocked`, no report, failed or stopped:** the run is `failed`, with the error line "“…” didn't run: <reason>",
  Run the step, Mark it done, and Back to Build in Try it.

**The verifier** (`roles/verifier.md`, `VERIFY_SCHEMA { status, blockedReason, found, lines, link }`) runs in the card's
worktree with the spec path, the step, its read-back words, the step runner's words and link, and the prepared path.
It changes nothing.

- **`found: true`:** the run is `done`, with `readBy: verifier`, `lines` and `link`, and the note "Read back. Accept
  lands the card."
- **`found: false`:** the run is `failed`, with the error line "The read-back failed: <first line>", Run the step,
  Mark it done and Back to Build.
- **`blocked`:** the error line "The verifier couldn't read it back: <reason>", with Retry, which starts a new
  verifier, and Mark it done.

**Mark it done** (`POST /api/cards/:id/mark-done`) asks first: "Mark “…” done? No read-back runs, and History says you
marked it." It sets the run `done`, `readBy: you`.

**Accept** stays on offer while a step is owed or failed, and waits while a step or read-back runs. On the card page
Run the step is the lit action while it is enabled, and Accept is lit once no step is owed but one that runs after
the landing. After a failed step or read-back, the lane's newest line is an error, and the card page's way-on rule
for a stopped card wins: it lights that line's action, Back to Build in Try it, or Retry after a blocked verifier. Run
the step then stays on offer, plain. The card page runs the step on one press: the press is your yes. Stop shows while
a step or read-back runs, as it does for the seeder.

### Ship keeps what is still owed

`ShipPanel` shows a **Still owed** box first, in the needs-you tint, never a lamp: each step still owed, its prepared
path and Goes to, with "Runs after the landing" on an `after` step. What Land on main will do ends with "Keep the card
in Ship, on Home, until “…” is done."

**Land on main** with a step still owed that isn't an `after` step asks first. An `after` step asks nothing: "Land on main with a step still owed? “…” hasn't run. The commit
lands, and the card stays in Ship, on Home, until the step is done." `LandBody` gains `owed`, and `Hive.land` refuses
with 409 without it, as it guards `discard`. On the card page, Land on main and Discard them and land ask in the lane
bar's confirm row; on Home, `LandConfirm` asks. Both send it.

`finishLanding` with a step still owed switches the worktree to the landed commit, detached, deletes the card's
branches, and keeps the worktree. It writes `landed` and its event, and runs `restartWaiting` as today. The card stays
in Ship, needs you, with "Landed on main as 02e6eec. The card stays in Ship: “…” is still owed." It offers only Run the
step, Mark it done and Pause. Run the step runs from the landed commit, and the verifier reads it back there. When the
last owed step is done or marked done, `finishOwed` removes the worktree and moves the card to Done. A removal that
fails is a note, as at a landing.

Run the step also works in Ship before the landing, and the card stays in Ship. Done's side column adds **The
result** under the landed commit: each step's link, and when and by whom it was read back or marked.

A landed card that still owes a step counts as on main everywhere code asks:

- `stillWaits()` is false for it, and `waitingChain()` gives it no chain, as for a card in Done.
- The Waits for picker (`c.lane !== "done"` in the picker's list in `hive.ts`) and `plannerCardList()` leave it out.
- Delete card keeps the ideas that waited for it, since they read ready, and removes the kept worktree.

### Home

| Kind | When | Tag and line | Main action |
| --- | --- | --- | --- |
| `your-yes` (new) | Try it, a step still owed that isn't `after` | "Try it · your yes", "“…” waits for your yes." ("“…” is still owed." for a `build` step) | Run the step |
| `still-owed` (new) | Ship, landed, a step still owed | "Ship · still owed", "Landed on main as 02e6eec. Still owed: “…”." | Run the step |
| `land` | Ship, not landed, a step still owed | "Ready to land on main. Still owed: “…”." ("… “…” runs after the landing." for an `after` step) | Land on main |

Both new kinds notify under Ready for you. On Home, Run the step asks first, in the entry's confirm row: "Run
“Publish …”? It goes to Artifact · claude.ai/artifact/Qm3x7Rk2vB, and nothing undoes it." `forYouActions` adds this
`confirm` to `run-step`, so the card page's list has none. `ForYouItem.result` (`{ what, goesTo, prepared, owed }`) fills the open
entry's panel in Try it and Ship, with Open the draft for an `.html` output. `ENTRY_ACTIONS` and `SHIP_ACTIONS` add
`run-step` and `mark-done`. The phone's Home uses the same entry.

### Lane actions, turns and roles

- **Lane actions:** `LANE_ACTIONS.tryit` starts with `run-step` and `mark-done`. `ship` lists them after
  `leave-queue`. `LaneActionInput.step` is `{ name, when, state, landed }` or null. Mark it done carries `confirm`.
- **Hands-off turns:** the step turn and the verifier wait on the plan's limit and on API failures like the
  reviewer's. Both get `HANDS_OFF_ENV`. Pause stores them, and Resume runs them again. A restart resumes a cut-off step
  turn once, and starts a cut-off verifier again. `step-runner.md` tells the session to check whether the step already
  happened before it runs it again.
- **Roles:** `ROLE_TURNS` gains `"step-runner": { report: STEP_SCHEMA, ridesIn: "developer" }` and `verifier: { report:
  VERIFY_SCHEMA }`. `AUTHOR` and `ChatAuthor` gain `verifier`. Both new roles join the `roles:` lists of
  `roles/shared/hands-off.md` and `writing.md`. `product-owner.md` adds the result to the brief, `spec-writer.md` the
  section and its form, `planner.md` the plan's end at the yes, `developer.md` "prepare, don't run, never ask for the
  yes", and `reviewer.md` the read-back.
- **Docs:** CONCEPT.md first (the Board table's Try it, Ship and Done rows, Where You Come In, Ship, Lane Actions),
  then PRODUCT.md, ARCHITECTURE.md's Roles table, `card-moves.md`, `sessions.md`, `data-model.md`, `lane-actions.md`
  and `api.md`, with the changelog entry `docs/changelog/2026-12-09-steps-outside-the-repo.md`. The result route and
  its keyed twin for a paired phone join `api.md`.

## Open questions

- **Q:** A step that is done, whose prepared file changes in a later Build visit: does it run again? **Default:** yes,
  with a note in Build: a `yes` step waits for your yes again, and a `build` step runs again in that visit. The
  result out there no longer matches the branch. A `build` step with no prepared file runs again only when the
  developer judges its output changed, and reports it.
- **Q:** When the verifier finds the step done in Try it, does the card go on to Ship by itself? **Default:** no. You
  Accept, as the brief says, after you look at the link.
- **Q:** May a card with a yes step leave out Try it? **Default:** yes. Ship offers Run the step, so nothing is lost.

## Alternatives considered

- **The developer declares the owed steps in its report.** Rejected: you sign off which steps wait for your yes, so
  the spec owns the list.
- **A `set_result` hive tool for the spec writer.** Rejected: a second copy of the spec's words, which the keeper and
  the amender would have to keep in step.
- **The verifier reads back every step, the ones Build ran too.** Rejected: the brief settles the reviewer, and it
  would add a turn to every round.
- **A new session for Run the step.** Rejected: the developer's session knows how it made the output, and the brief
  asks for that session.
- **Mark it done as the only way out after the landing.** Rejected by you in Mockup, for Run the step in Ship.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 3 chunks.** The lead builds the backend core first: `resultOf()`, `cards.result` and
  `cards.step_runs`, the three schemas, `runStep`, the verifier, Mark it done, the Land on main and `finishLanding`
  changes, `forYou.ts` and `laneActions.ts`. It also writes `developer.md`, `step-runner.md` and `verifier.md`. That
  settles `CardDetail.result`, `ForYouItem.result` and the lane actions.
- **Then, in parallel:** the page (`TryItPanel`, `ShipPanel`, Done, `BriefPanel`, `ChecklistView`, `ForYouEntry`); the
  other role files and the docs; and backend tests against the Outcome bullets, with one test that no path starts a
  step turn without a press. The lead integrates and runs the whole suite.
- **Opus 5.5 lead, Sonnet 5.5 for the three chunks.** The lead interprets the `(new)` and `(diverges)` decisions and
  writes the instructions that decide whether a step runs without your yes. The chunks build against settled types.

## Amendments

- 2026-12-09: On the card page, Land on main asks in the lane bar's confirm row, not in `LandConfirm`. The card page has no `LandConfirm`; only Home uses it.
- 2026-12-09: After a failed step or read-back, the way-on rule lights Back to Build, or Retry after a blocked verifier, and Run the step stays plain. The page-wide rule for a stopped card already decides this, and the spec didn't override it.
- 2026-12-09: A `build` step with no prepared file keeps its run after a code change, unless the developer reports it ran again. The tree rule forced an extra Check round and ran the step outside the repo twice.
- 2026-12-09: A failed run that never ran shows the pill "Didn't run"; "Read-back failed" is only for a step that ran. The old label could lead you to mark done a step that never happened.
