# Stopped cards have ways out

A card whose newest chat line is an error now reads ■ stopped, and a severe verdict offers four ways out: Back to Spec,
Back to Refine, Narrow the scope and Drop. Check adds Move on. Drop ends a card from Refine through Ship as Dropped in
Done, and its branch goes after 30 days.

## Detail
- Stopped is read, never stored: `cardSummary()` sets it from `stoppedBy(last)`. `CardRow.state` stays
  `working | needs-you`, and `waitsForYou` reads the stored state, so Home's list, its count and the Stuck
  notification didn't change.
- A plan's wait line stays needs you: nothing failed, and DESIGN-PRINCIPLES draws it as a tint, never a lamp.
- A limit line (`plainLimitLine`) reads stopped until the retry runs. The loop guard asks a question, and an open
  question keeps the card needs you.
- The keeper's judgment isn't stored with `wayOut`. The severe error line keeps it as `recommended` in the `error`
  event's data. A severe judgment with no valid `wayOut` reads as `spec`.
- Back to Refine and Narrow the scope take an open amendment over (`takenOver`), as your own message in Spec does, so
  Sign off is yours. The `narrow` event `{ text, lane }` is written in the leaving lane, and History reads it.
- The leave step is two halves: `stopForRevision` (servers, an unfinished merge, the build's checkpoint) and
  `settleForRevision` (issues, the keeper's question, the review, the move). Back to Spec runs them apart, with
  `reopenSpec` between, and the settle half drops Check's held bugs (`check.held`) for all three moves.
- Back to Refine keeps the worktree, branch, spec, mockup, route and size. After the first sign-off, PATCH `/route` is
  refused in Refine too, and `size_card` records the size but keeps the stored route.
- Back to Refine finds its finding again at Good from the newest Build or Check error line that offers it, so it
  stores nothing new. Good · on to Mockup resumes the card's designer when it has one.
- The Board's landed counts leave Dropped cards out and add ", N dropped" when there are any, so a project whose Done
  holds only Dropped cards doesn't read "0 landed" alone. The Board's panel height still counts every Done card, since
  the Done list shows them.
- Drop keeps `branch` on the row so Delete of a Dropped card removes it. The sweep (`sweepDroppedBranches`) runs at
  startup and every 6 hours, so a branch can live up to 6 hours past its 30 days. A branch git refuses to delete stays,
  and the next run tries again.
- Home offers Back to Refine but not Narrow the scope (it needs words) or Drop (its question lists the ideas that go).
- Rejected: storing `stopped` in `cards.state` (a missed `settle` would leave a card red after Retry); Drop as a
  Delete that keeps a record (it loses history, chat and spec); Narrow the scope through Refine (slower, and the spec
  writer already holds the finding); git's own expiry (git never expires a named branch); deleting the dropped ideas'
  branches at once (their unfinished work would have no 30 days); keeping the ideas that wait (CONCEPT.md says Drop
  takes them); leaving a limit line out of Stopped (you chose every error line but a plan's wait).
- Existing tests: the person approved updating those the new state and lists break by design. 65 waits for
  `needs-you` in 15 backend test files now use `waitsOnYou` (`needs-you` or `stopped`), and 29 assertions on a card whose
  newest line is an error expect `stopped`. Also updated: shared `laneActions.test.ts` (Build and Check lists),
  `keeper.test.ts` lines 492, 621 and 868 (the severe lines' actions), frontend `BuildView.test.tsx` (the `dropped`
  status label), `icons.test.ts` (58 icons) and the `forYou.test.ts` helper's state type. After the merge of
  origin/main, the person also approved `build.test.ts`'s new "ends Build's start with the line and Retry" test
  expecting `stopped`. After the next merge, it approved two more of origin's new lines: `build.test.ts`'s "keeps a
  Build card whose folder is gone" test expects `stopped`, and `queue.test.ts`'s wait for card C uses `waitsOnYou`.
