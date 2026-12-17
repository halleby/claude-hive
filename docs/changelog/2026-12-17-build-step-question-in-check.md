# A Build step that fails its read-back twice comes to you in Check

Check now counts the rounds that found a step that runs in Build failed, unread or not run.
At the second, the step is no bug. It becomes a question, "Your step", with four options and none recommended:
Mark it done, Run it after the landing, Run it again in Build, Back to Spec.
Before, such a step went to Build again and again, though only you could fix it.
Spec: `docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md`.

## Detail
- **Earlier decisions:** the read-back and `readBy: reviewer` come from `2026-12-09-steps-outside-the-repo`. The line under
  `## Steps run` comes from `2026-12-12-step-results-recorded-in-the-repo`. Mark it done writes that line in Check.
- **Held round:** with other bugs in the same round, the card stays in Check (`Card.check.held`) and the bugs go to
  Build once, with your answer. The round count goes on (round 3), where a keeper fix restarts at round 1.
- **Small additions beyond the spec:** `keeperFixList` leaves out "The spec keeper:" for a step issue, since the
  keeper never judged it. Build's note says "You asked the developer to run “<name>” again."
- **Known gap:** a restart between a Mark it done line and the keeper's `answers` turn for a Run it after the landing,
  in the same question, can leave that `answers` turn unstarted.
- **Rejected: a pending kind and a question part of its own.** It would copy the hold in Check, Home, the restart
  sweep and the close on a lane change. The issue path already carries a non-keeper question.
- **Rejected: count by round number or on `Card.check`.** Answers and Try it feedback clear `Card.check`, so the count
  would reset where the loop goes on. It lives on `StepRun.checkFails`.
- **Rejected: the hive edits the flag line itself.** Every spec change after sign-off goes through the keeper.
- **Rejected: three options, Build only through your own words.** A missing export needs the route to Build.
- **Rejected: ask after the first failure.** One failure is often a slip that the next run fixes.
