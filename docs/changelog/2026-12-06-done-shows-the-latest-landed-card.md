# Done shows the latest landed card

On the Board By lane, a project's Done cell shows only its newest landed card, with "+N" after it for the others.
"+N" opens them as a list in the cell, under it, newest first, and closes them again. Compact's Done is unchanged: "N
landed" opens every landed card in a strip under the row.

## Detail
- **"Newest" is when the card last entered Done:** `CardSummary.landedAt`, from its Done visit's `entered_at`
  (`HiveDb.doneTimes()` for the board, `doneTime()` for one card's `card.updated`). It's sent only for a card in Done,
  and is null for a card that landed before lane visits were recorded. Those come after the dated ones, the later in
  board order first (`newestLanded` in `ProjectRow.tsx`).
- **The list opens in the cell, not under the row.** The full layout's board scrolls sideways (ten lanes of 210px), so
  a strip from the row's start, as Compact has, opened out of view for someone scrolled to Done. That was the first
  build, and the browser check showed it.
- **The owner approved replacing** `ProjectRow.test.tsx`'s "keeps landed tiles in the Done cell, with no landed
  button", which pinned the old behaviour, with tests of the new one.
- **By project is unchanged:** its panels already fold landed cards behind "N landed".
- **Checked in a browser** on a scratch hive at 1600px and 2400px, Andon light only.
