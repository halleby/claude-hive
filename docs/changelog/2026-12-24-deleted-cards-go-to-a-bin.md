# A deleted card stays in a bin for an hour

Delete card puts the card in the bin, with its project's ideas that wait for it. For an hour you can bring them back:
with **Undo** on the Board or the Ideas page right after, or with **Restore** on the new Bin page, behind ☰. Then the card
goes for good with its worktree, branches and history, as Delete did at once until now. Martin's `b791d55`, built on this
fork's Pause.

## Detail

- Delete pauses the card first, so nothing of it runs in the bin. A card whose work Delete stopped comes back paused, and
  Resume carries on in the same session. One that only waited for you waits for you again. Martin's version stops the
  turn and offers Retry.
- A binned card keeps its worktree, branches and ports, and leaves Home, the Board, Next, Stats and every list. Its own
  routes answer 404 with "This card is in the bin."
- `cards.binned` holds when, the card it went with, and the ideas of other projects that lost the wait. Restore gives
  those the wait back, unless they started meanwhile.
- The hour is kept over a restart. A card whose hour ran out while the hive was down goes at the start.
- Removing a project deletes its binned cards for good, and asks as before.
- A git step that fails when the hour ends is only in the hive's log. Delete for good and Empty the bin show it.
- The question before Delete stays, since it names the ideas that go too.
- A card that Drop ended is not in the bin: it stays in Done, and its branches for 30 days.
