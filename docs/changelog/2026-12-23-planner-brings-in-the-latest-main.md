# Planner brings in the latest main before every turn

Every planner turn outside an amendment, at sign-off, Resume and Retry, first merges the latest main into the card's
branch, as Build does. A plan that waited for code that has landed since goes on with Retry and keeps its brief, mockup
and spec. Before, the only way on was Park, and Start then began again from the idea. Once the card a wait names is on
main, Home and the line say so and Retry is the main button. Ported from Martin's `acaccc6`.

## Detail
- **An amendment's planner brings nothing in.** Its empty plan's way back to Try it rests on nothing outside the spec
  changing since the amendment's base, and Build brings main in anyway.
- **A conflict is aborted, not left in the worktree:** the planner changes no files, and Build meets the conflict again
  and gives it to the developer. An unfinished merge already there is left for Build.
- **Retry replaces the message's opening paragraph** (`withoutMainLine`) and the list of the project's cards at its end
  (`withFreshCardList`), and sends the rest as before, in the same session.
- **Sign off and Resume answer once main is in and the planner's turn has started,** so they wait for the fetch.
  Rejected, as Martin did: starting the planner in the background, which drops the move lock over the merge.
- **A named card that landed with a step still owed counts as on main** (`stillWaits`), which Martin's version doesn't
  have. **Drop** and **Pause** wait for the merge as Stop and Park do. A planner that can't start, or whose start a
  restart cut off, reads ■ stopped here.
- **The page's own rule that lights a stopped card's first action** (`wayOnFirst`) leaves a wait line alone, or it would
  light Park again.
- Known gap: a spec written against older code may not fit the main the planner now reads. It reports `blocked`, and
  Back to Spec follows.
- Edited tests, which pinned the old words or a planner that started in the same tick: `planWait.test.ts` (4),
  `spec-plan.test.ts` (12), `history.test.ts` (1), `pause.test.ts` (2), `waits.test.ts` (2), `ChatLog.test.tsx` (1).
- Not verified: a live planner after a real merge, or a fetch from a real remote.
