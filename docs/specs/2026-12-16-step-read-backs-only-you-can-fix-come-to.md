# Step read-backs only you can fix come to you

A step that runs in Build can need something only you have, such as an export. Check's reviewer then can't find
its result, every round fails on it, and Back to Build loops. This card counts each `build` step's failures in
Check. When the same step fails in a second round, that failure is no bug: the hive asks you in Check instead,
through the spec keeper's question path. You answer **Mark it done**, **Run it after the landing**, **Run it again
in Build** or **Back to Spec**, and the card moves on. The round's other bugs go in the same trip to Build, unless you answer Back to Spec.

## Outcome

**What you get:**

- A `build` step that fails in a second Check round comes to you as a question in Check, not as a bug.
- The question names the step, what the reviewer found and what the developer said it did.
- Each answer moves the card on. The round's other bugs go to Build with your answer, in one trip, unless you
  answer Back to Spec.

**How to verify:**

- Give a card a `build` step whose result the reviewer can't find, and let two Check rounds fail on it. Round 2
  asks: the card waits in Check as needs you, on the card page and on Home, with one notification.
- Answer **Mark it done**. The step shows Done, read by you, and its line is under `## Steps run` on the branch.
- Answer **Run it after the landing**. The spec's step has the flag line "Runs after the landing." After Land on
  main, the card waits in Ship as "Ship · still owed".
- Answer **Run it again in Build**. The card goes to Build, and the developer's message asks it to run the step
  again.
- Answer **Back to Spec**. The card is in Spec, and Sign off stays greyed until a new review runs.
- Let the asking round also find another bug, and answer. The card goes to Build once, and the developer's message
  lists that bug.

## The result

- **What:** Check asks you about a Build step that fails twice.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **The question is a spec issue that waits** (extends). The hive raises it as `keeperResult` raises a yes the
  keeper took away: `addIssue`, a fixed judgment, status `waiting`. It is told apart by its `where`, which starts
  with `STEP_WHERE` ("Step outside the repo: "). So `askWaitingIssues`, the hold in Check, Home, the notification,
  the restart sweep and the close when the card leaves all work as they are. No new pending kind, no new page part.
- **The count lives on the step's run** (extends). A new optional `StepRun.checkFails`, in the `step_runs` JSON
  column, so no migration. It survives the developer's new run and `rebaseRuns`.
- **The second failure asks, in the round that counts it** (new). `STEP_ASK_AFTER = 2` in `board/steps.ts`. That
  step is no bug in that round. Both kinds count: a failed read-back and "didn't run in Build".
- **A step question holds a failing round** (diverges). Today a round with bugs goes to Build at once, or stops the
  card after round 2. A round that raises a step question stays in Check instead. Its other bugs wait on
  `Card.check`, marked `held`, and go to Build with your answer, past the round limit too.
- **Mark it done writes its line in Check** (extends). `writeRecord` accepts a card in Check. A line that fails is a
  note there, not an error with Retry: Land on main writes every failed line before its squash already.
- **Run it after the landing goes through the keeper's answers turn** (reuses). Keep the yes does the same. The
  keeper changes the flag line and adds an `## Amendments` line. The hive then checks that the step reads `after`.
- **Back to Spec reuses Back to Spec's move from Check** (reuses). It wins over the item's other answers: the spec
  writer gets every unsettled issue, as after a severe verdict.

## Goals

- End the loop between Build and Check on a step the developer can't make succeed.
- Give you the four ways out, with what you need to pick one, in the question itself.

## Non-goals

- The developer flagging a step as yours in Build, so you are asked after the first round.
- Steps that wait for your yes or run after the landing: the verifier reads those back.
- A card whose route leaves out Check: no reviewer reads its steps back.
- Changes to how the reviewer reads a step back, or to the verifier.

## Design

### The fail count

`StepRun.checkFails` counts the Check rounds that found a `build` step failed, since the reviewer last read it back
or you last answered its question. Absent means 0.

- **What counts.** `readBack` in `hive.ts` adds 1 for each `build` step that is a step bug this round: a failed
  read-back, a listed step the reviewer didn't read back, or a step with no run state ("didn't run in Build"). A
  `yes` or `after` step that ran early doesn't count: it is no `build` step.
- **Where it is kept.** A step with no run gets `blankRun` to hold the count. Its state stays null, so `stepBugs`,
  `stepOwed` and the page still read it as not run.
- **What keeps it.** `applyReportedSteps` carries it into the developer's new run, and `rebaseRuns` keeps it.
- **What clears it.** The reviewer's `ok` read-back, and your answer to the step's question.
- **A step under the limit** is a bug, as today. A step that reaches `STEP_ASK_AFTER` goes into a new optional
  `checkRun.reviewer.stepAsks: { key, found }[]` instead of the round's `stepBugs`. The count is written at the
  reviewer's end, with the read-back result, so a tester Retry for the same round doesn't count it twice.

### The round that asks

`landRound` turns each `stepAsks` entry into a spec issue, in its transaction:

- `foundIn: "check"`, `where: "Step outside the repo: <name>"`, `problem: "It failed in Check twice: <found>"`,
  `guess: "The developer: <ran>"`, or "The developer's report doesn't say it ran." when the run has no `ran`.
- A fixed judgment, as `keeperResult` writes one: `level: "changes-signoff"`, `plain: null`, `repeats: null`, and
  a reason that says Check couldn't find the step's result twice. Status `waiting`, so the keeper never judges it.

Then the round moves by `laneAfterCheck`, which gets a new input `stepAsked`:

- **No other bugs.** The round passes, as today. Open issues are judged first, and the keeper's question then holds
  every waiting issue, the step's included (`afterBatchJudged`'s `waitingBefore`).
- **Other bugs.** `stepAsked` keeps the card in Check, in any round. `Card.check` stores the round with
  `held: true`. No developer starts, and no round-limit line shows. Open issues wait for a passing round, as with
  any failing round. Check's note says: "Round 2: “<name>” failed in Check a second time. Its question waits here.
  The round's 2 other bugs go to Build with your answer, unless you answer Back to Spec." Then `askWaitingIssues`
  asks.
- **Move on past a tester that didn't finish** (`landRound` with `move: false`) raises the issue too, but sets no
  `held`. Move on keeps its meaning, "Try it as built".

### The question

`keeperQuestion` builds the step's question as it builds the yes question, from the issue and the card's step run:

- **Text:** `<n>. “<name>” failed in Check twice. The reviewer found: <found>. The developer said: <ran>.` When the
  round's bugs are held, it adds: "The round's 2 other bugs go to Build with your answer, unless you answer Back to
  Spec."
- **Header:** "Your step".
- **Options**, in this order, none recommended:
  - **Mark it done**: "You did it yourself, or it needs no read-back. It counts as done, and the hive records its
    line in `<file>`."
  - **Run it after the landing**: "The spec keeper changes the step to “Runs after the landing.”. The card lands,
    and waits in Ship until you run it or mark it done."
  - **Run it again in Build**: "The developer runs the step again, with the round's other bugs. Check reads it back
    in the next round."
  - **Back to Spec**: "The card goes back to Spec with this problem. The spec needs a new review and sign-off. The
    round's other bugs don't travel. The next Check round finds them again."

The page draws it with the existing question card. Home shows it as Check · needs you, and the card's join to Home
sends the one notification.

### Your answers

`answerKeeper` routes a step issue's answer before the generic branch, as it does a yes issue's. Every answer
clears the step's `checkFails`.

| Answer | Issue status | The step's run | The card goes |
| --- | --- | --- | --- |
| Mark it done | `no-change` | `done`, `readBy: "you"`, `base: null`, an owed record with `MARKED_DONE_SAID` | `moveAfterAnswers`, once the line is written |
| Run it after the landing | `kept`, to the answers turn | Cleared when the turn ends, with `prepared` kept | `moveAfterAnswers`, after the answers turn |
| Run it again in Build | `held`, with no words | Stays as it is | Build |
| Back to Spec | `settled`, with the rest | Stays as it is | Spec |
| Your own words | `held`, with your words | Stays as it is | Build, with your words |

- **Mark it done.** The hive writes the line in a hand-off, then starts any answers turn or moves the card. That
  order keeps the record's commit and the keeper's spec commit apart. `base: null` keeps the run done through later
  Build visits, since `rebaseRuns` skips it. `buildStepLine` then tells the developer "You marked it done. Don't run
  it." for a run with `readBy: "you"`.
- **Run it after the landing.** `startAnswersTurn` tells the keeper to change the step's flag line to `Runs after
  the landing.`, keep its name, and add an Amendments line. `onAnswersEnded` checks that the stored result has the
  step, under the same key, with `when: "after"`. When it doesn't, `keeperFailed` leaves Retry. Then Try it skips
  the step, Land on main asks nothing for it, and the card waits in Ship as still owed.
- **Run it again in Build.** The issue goes to the developer in `keeperFixes`, with the round's held bugs.
  `keeperFixList` prints "The person asks you to run this step again." for it, in place of "The person chose to
  change the code.". The run stays failed, so `buildStepLine` says "Run it". The count starts over, so two more
  failed rounds ask again.
- **Back to Spec.** The answers move into a private method that holds `backToSpec`'s Check move: stop the card's
  servers, settle every unsettled issue, clear the review, and start the spec writer. Its opening names the step,
  what the reviewer found and what the developer said, and asks for a new review and sign-off. An open amendment
  stays open, as on every Back to Spec from Check. The held bugs don't travel: the build after the new sign-off
  starts from the new plan, and the next round finds any bug still there.
- **Your own words.** The issue goes to the developer in `keeperFixes`, so `keeperFixList` prints "The person said:".
  The run stays failed, so `buildStepLine` says "Run it". The count starts over.

### The trip to Build

`laneAfterAnswers` gets a new input: the round's bugs are held. Any held bug takes the card to Build.
`moveAfterAnswers` then keeps `Card.check` with its round, so the next round counts on from it, and drops `held`.
`startDeveloper` sends the round's bugs when `Card.check` holds them, also next to `keeperFixes`. The message lists
the round's bugs first, then the code fixes and your words. Without held bugs, the move is as today: `check: null`,
and Check starts again at round 1.

### Restart, pause and closing

- **A cut-off answer.** Mark it done sets the issue `no-change`, then waits for a git write before the card moves.
  A restart can fall between the two. Today `offerCheckWayOn` moves a card after a restart only for a `held` issue,
  so this card would get "Check hasn't started yet." and Retry, a new round, and the held bugs would never reach
  the developer. So at startup, `offerCheckWayOn` finishes a cut-off answer on a Check card when:
  - no turn runs, no issue is `waiting`, no keeper question is open, and `Card.judging` is null;
  - and `Card.check.held` is true, or a step run has `readBy: "you"` and an `owed` record.

  The hive writes each owed line, then runs `moveAfterAnswers`.
- **The rest is as today.** `checkRun` keeps `stepAsks` across a restart until the round lands. The startup sweep
  asks a waiting issue with no open question. A pause keeps the question open and greyed. The question closes with
  its note when the card leaves Check, and Park parks the issue with the rest.

### Docs

The developer updates these with the code, and writes the card's changelog entry:

- `docs/CONCEPT.md`: Check's row in The Board, Check under Where You Come In, and Hands Off item 2.
- `PRODUCT.md`, where its line on the result says what Check reads back.
- `docs/architecture/card-moves.md`: the asking round, each answer, and the held trip to Build.
- `docs/architecture/sessions.md`: the reviewer's read-back passage, with the count.
- `docs/architecture/data-model.md`: `StepRun.checkFails`, `CheckRound.held` and `checkRun.reviewer.stepAsks`.

## Open questions

- **Q:** Should one option be recommended? **Default:** none. The hive can't tell which way out fits. The empty
  answer still falls back to the first option, Mark it done, as `answerKeeper` does today.
- **Q:** Where do your own words go? **Default:** Build, as Run it again in Build does, with your words added, so
  you can say where the missing thing is. The count starts over, so two more failed rounds ask again.
- **Q:** In an open amendment, should Back to Spec make Sign off yours? **Default:** no. It acts as every Back to
  Spec from Check does: the amendment carries on and signs off on its own, unless you write in its chat.
- **Q:** Past round 2, should the held bugs still go to Build without a stop? **Default:** yes. You answered in this
  round, and the question told you about them. The next round's bugs stop the card as today.
- **Q:** Does a listed step the reviewer didn't read back count as a failure? **Default:** yes. Today it is the same
  step bug as a failed read-back.

## Alternatives considered

- **A pending kind and a question part of its own.** It would copy the hold in Check, Home, the restart sweep and
  the close on a lane change. The yes question already showed the issue path carries a non-keeper question.
- **Count by round number or on `Card.check`.** Answers and Try it feedback clear `Card.check`, and the round
  number starts over. The count would reset where the loop goes on.
- **The hive edits the flag line itself.** Every spec change after sign-off goes through the keeper, with an
  Amendments line. Keep the yes set that pattern.
- **Three options, with Build reached only through your own words** (named in the question or not). Rejected by
  you in review: today's round-2 stop offers Back to Build, and a missing export needs that route.
- **Ask after the first failure.** One failure is often a slip that the developer's next run fixes. The brief left
  an earlier flag out of scope.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk, in sequence.** The lead builds the count, the asking round, the question,
  the five answer routes and the held trip, in `hive.ts`, `board/steps.ts`, `board/moves.ts` and the shared types,
  with a test for each answer and one for a restart between your answer and the move. Then one subagent updates the five docs and writes the changelog entry from the diff.
- **Opus 5.5 lead, Sonnet 5.5 for the docs.** The lead interprets the `(diverges)` hold on one coupled code path;
  the docs transcribe settled behaviour.
