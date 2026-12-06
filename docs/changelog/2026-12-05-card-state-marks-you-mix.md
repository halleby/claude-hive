# Card state is five marks you tick in any mix

Settings' Card state is now five ticks, Lit track, Icon by title, Rail, Pill (Outlined or Filled) and Project dot, and
the Board's tiles, Home's mini tiles and Home's entries show every ticked mark. A state can now show in several marks
at once, by your choice; this revisits the "said once" of `coupon-track-on-tiles-and-home`. Your old pick carries over
as its ticks, and a new browser starts with Lit track alone.

## Detail
- **A token list on `<html>`.** `<html data-card-marks="track rail">` holds the ticked marks in Settings' order, and
  `<html data-card-pill>` holds `outline` or `filled`. Each rule asks for its one mark with `[data-card-marks~="…"]`,
  the first `~=` in the codebase; `data-card-state` is gone. A missing attribute reads as Lit track, so no page paints
  wrong before the pre-paint script runs. The components are unchanged: they still draw every mark.
- **The old pick is read, never written.** `hive.cardMarks` and `hive.cardPill` hold the choice. While one is missing
  it's read from `hive.cardState`: `coupon` (and missing or unknown) is Lit track, `icon` Icon by title, `rail` Rail
  and Icon by title, `outline` Pill, `pill` Pill (Filled), Rail and Project dot. Nothing writes or deletes
  `hive.cardState`, so an older hive after Restart and update rolls back still finds its pick.
- **One state mark stays ticked.** Lit track, Icon by title, Rail and Pill count; Project dot says the project and
  doesn't. Settings greys the last state mark's tick, and `setCardMarks` refuses a mix without one, as do both reads
  (they add Lit track). Narrower than the brief's "at least one tick": a dot alone would leave the Board with no state.
- **Outlined or Filled ticks Pill** when Pill is unticked, since you asked for a pill; unticking Pill keeps the style.
- **The Badge outline asks for both tokens** (`pill` and `outline`): without Pill a Home entry's tag is plain words and
  must not get the outline's box-shadow.
- **A ready idea's icon stands in for Lit track.** An idea with no track still shows the hand before its title while
  Lit track is ticked; with Lit track unticked it shows only when Icon by title is ticked.
- **Screen readers still hear the state once:** the pill stays the spoken word under every mix, visually hidden unless
  Pill is ticked.
- Rejected: one key holding everything (`"track rail pill:filled"`), which would lose the pill style whenever Pill is
  unticked and read as unknown in an older hive; rendering only the ticked marks in React, rejected again for the
  reasons in `coupon-track-on-tiles-and-home`; one `data-card-mark-<name>` attribute per mark, five writes in two
  places where one token list is one.
- Not built: presets for the five old styles, and keeping the choice in the hive. A paired phone keeps its own ticks
  in its own browser storage.
