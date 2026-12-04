# Pause and Resume set a card aside where it stands

Any card from Refine to Ship can now be paused. Pause stops the card's running turns and keeps its lane, worktree,
branch, sessions and any open question. A paused card starts nothing until Resume, leaves Home and sends no
notification. The pause lives in `cards.paused`, and the card shows as a grey `paused` state.

## Detail
- Rejected: held turns (`held_turns`) with a `why` column. Every reader of those rows (the restart panel, "Waits for the
  restart", Stop, the startup carry-on) would need to tell the two apart.
- Rejected: a `pause` kind of `Card.waiting`. A waiting card is ▶ working and offers only Stop, and `carryOnAll` and the
  limit's count read it.
- Rejected: `paused` in the `state` column. Every `setState` and `settle` would need a guard, or a turn's end would
  unpause the card.
- Rejected: Stop plus a flag. Stop's handlers write error lines and clear Review & sign off.
- Rejected: counting paused hours in Time and a size's stay. One long pause would skew a size's median. Paused spans
  (`paused_spans`) are subtracted instead.
- Rejected: warning before a paused card's sessions expire, and copying its session files beside `hive.db`. The limit
  is stated in the docs instead.
- Stop is refused on a paused card. A paused card has nothing running but a background setup, and Pause leaves that to
  finish.
- Resume with no paused turn in Build or Check offers the way-on line (Retry, Back to Spec, Move on) when the last line
  has none. Recovery passes a paused card by, so no line of its own would carry one.
- A question answered after Resume runs with `optionsFor` (the keeper's, the amendment's or the role's), never plain
  `turnOptions(role)`.
- Pause writes no chat line. The page draws the paused line from `paused`, so an error line's Retry stays the lane's
  last line.
- The setup isn't stopped by Pause. It runs at most 10 minutes and asks nothing.
- Known gap: a pause longer than Claude Code's `cleanupPeriodDays` (30 days by default) can lose the card's sessions.
  Resume then fails. The hive doesn't warn about this or copy the files.
- Pause ends every Home entry, a question's and a permission's included: `forYouActions` offers Pause alone for those.
- In Spec the lane bar shows Stop, Retry, Pause and Resume before the spec is written, not only Stop and Retry.
- The chat's "The <role>'s turn stopped. Resume runs it again in the same session." is left out while a question waits:
  Resume doesn't run that turn, your answer does.
- History's `VisitEntry.time.stayed` is sent only for a visit the card was paused in; a missing one reads as the whole
  window, so older readers and tests see no change.
- Try it greys Restart as well as Start while paused, since both start the app. Prepare it again stays enabled and the
  server refuses it with "The card is paused. Resume it first."
- Not verified in a browser: pressing Resume on a card with a stored turn, which would start a real Claude session. The
  fake runner's tests cover it (`pause.test.ts`). Home's empty line still says "Everything is running on its own." when
  every card left is paused.
