# The coupon track carries a card's state on tiles and Home entries too

Coupon track is now the Card state setting's default: on the Board's tiles and Home's entries, as on the card page, a
card's journey shows as ten lane stubs and the current one carries its state (lit for needs you and stopped, quiet while
working), with no other state mark. Under the other styles (Icon by title, Rail and icon, Outlined pill, Pill, rail and
dot) the track stays and only marks where the card is, so the state is said once. Settles the open point of
`andon-default-skin-and-coupon-track`.

## Detail
- Chosen from three sketched options (`docs/mockups/skins-and-card-state/coupon-track-and-card-state.html`): A, the
  track carries the state. Rejected: B, the track says only where and Icon by title says what; C, the track on Home only,
  since the Board's lane column already says where.
- How the other styles combine with the track (the track kept, its current stub only marking the lane) is the owner's
  A applied to every style; easy to revisit once Home and the Board are built.

## Built: Home, the Board, and the Card state and Density settings
- **One track, two sizes.** The Board's tiles, Home's mini tiles and entries, and the phone's Home draw the same
  `LaneSteps` as the card page: its `compact` form, which used to be a thin aria-hidden strip, is now the track in
  miniature (ten small stubs, `--mini-track-*` tokens), its own stub lit for needs you, the loader in secondary ink
  while working, and done plain. It stays aria-hidden, as the strip was: a tile's pill (visually hidden where the style
  doesn't draw it), a mini tile's link name and an entry's tag say the state and lane in words, once. The owner kept
  the word on the pill rather than on the stub's own name (the existing tests need the track hidden from screen
  readers).
- **Only a card in progress has a track** (owner's decision): Ideas and Done tiles, in both layouts, and Home's
  "Ideas · ready" entry draw none, as CONCEPT gives the track to "each card in progress". An idea tile is its title,
  then Start.
- **A skipped lane is struck through on every track** (owner's decision). The rule moved to shared `skippedLanes`
  (`packages/shared/src/skippedLanes.ts`; the frontend's `components/skippedLanes.ts` re-exports it for the card page),
  and `CardSummary.skipped`, optional so a summary without it reads as none, is filled by the backend's
  `cardSummary()`. The miniature draws a skipped stub dashed, with a hairline struck through it. That changed one
  existing test, with the owner's approval: `LaneSteps.test.tsx`'s "draws a skipped lane as past in the compact
  strip" became "draws a skipped lane as skipped in the compact strip", expecting `data-status="skipped"`.
- **Tracks line up** (finish review): the ten stubs are always one width (the lit stub's extra width is gone), and
  the lane's name sits above the track on a By project tile and a mini tile, so every track in a panel or the column
  starts at the tile's edge. Rejected: a fixed column for the name, which left By project's tracks too narrow for the
  state's icon. A tile's pill sits on its own line under the track (Compact's mark-only pill, the same size on every
  tile, stays beside it). A track under 10rem (Compact's lanes) drops the state's icon by a container query and keeps
  the stub's lamp or outline. At phone width an entry's tag goes under its track.
- **Card state is CSS, keyed on `<html data-card-state>`.** Every tile, mini tile and entry draws each style's mark,
  tagged `data-card-mark` (`pill`, `icon`, `dot`, `tag`), and `global.css` shows only the picked style's. The rail's
  width is a token (`--card-rail-width`, 0 unless Rail and icon or Pill, rail and dot), `LaneSteps.module.css` quiets
  the lit stub under every style but the coupon track, and `Badge.module.css` outlines a card's pill under Outlined
  pill. Rejected: reading the style in React and rendering one mark. It would re-render every tile on a pick, the
  pre-paint attribute would do nothing, and the existing tests, which render tiles without a provider and expect the
  pill, would all have needed changing.
- **Density is `<html data-density>`:** `tokens.css` turns its padding and gap tokens down in Compact (nothing that
  sets a reading size), Home's entries become a grid row with the actions on the right (a card again at phone width),
  and the Board reads it through `useDensity()` for its JS-driven Compact: lanes sharing the width, mark-only pills,
  Done as a count. `useDensity()` falls back to this browser's own read and write outside `ThemeProvider`, since the
  Board renders without one in its tests.
- **The Board's Compact switch is a second control** for the Density. `readDensity` takes `hive.boardCompact` while
  `hive.density` is missing, and `storeDensity` keeps that old key in step (`on`/`off`), as the Board's tests read it.
- **Entries keep "project · title" on one line,** the track and the tag ("Try it · your turn") under it: the tag is
  plain secondary words beside the track, and the entry's pill only under Outlined pill and Pill, rail and dot. The
  project's dot by the name, on an entry or a phone's mini tile, shows only under Pill, rail and dot.
- **Titles clamp at two lines** with the whole title as a tooltip: on a tile's words (the Compact tile keeps it on its
  button, as before), a mini tile's title and an entry's link.
- **Quieter Board:** the tiles lost the needs-you border tint and the error line's side rail (a hairline in the stopped
  colour now), and the phase bands lost their amber: "you" and "with you" are ruled in ink, "hands off" in a hairline,
  since amber is the lamp. Delete shows over the end of the track row on hover and focus, so it takes no room. On a
  touch screen (`hover: none`) it stays tappable while unseen, as before, since a tap there has no hover to arm it
  and would otherwise fall through to the tile and open the card. A
  project's name no longer breaks mid-word in Compact's narrow column: Chat drops under it.
- **Settings' Look panel at phone width** lists Skin and Card state down the screen, one option a row, rather than a
  box that wrapped unevenly (`settings-*` captures).
- **A switch's knob shows when it's on in every dark skin.** `--knob-on` was white in all four dark skins, so on Andon's
  and Swiss precision's near-white accent the knob vanished and an on switch read as a plain bar; on Fluent calm's and
  Hyperlegible's light blue it stood under the 3:1 a control's state needs. Each dark skin's `--knob-on` is now its
  `--on-accent`, the colour already used on the accent. A token value only; the light skins keep their white knob on a
  dark accent.
- **Kept by the owner after the finish review:** no amber on the phase bands, no needs-you tint on tiles, no side rail
  on the error line, and Delete over the end of the track on hover.
- **Settled by the owner after the code review:**
  - **A ready idea shows the lit hand by its title under the coupon track.** It has no track, and the pill is hidden
    there, so its tile showed nothing that said it needs you. A tile's or entry's icon mark carries `data-untracked`
    on a card with no track, and `global.css` keeps that mark under the coupon track (and before the attribute is
    written); Outlined pill and Pill, rail and dot still say it in their pill. Rejected: a track for ready ideas only,
    with the Ideas stub lit; leaving it to the "is on main" line and Start.
  - **A paired phone's Settings shows the whole Look panel,** each choice the phone's own, kept in its browser.
    CONCEPT said Theme only, as main's code did; CONCEPT now says the Look panel.
  - **The activity line is announced again in Plan, Build, Check and Ship.** Since
    `skins-and-the-coupon-track-on-the-card-page` it sat beside Stop outside the log's live region, so a screen reader
    no longer heard it change; the owner's call then was only to keep Stop out. The line now has an always-present
    live region of its own in that row, and Stop stays outside every live region. One existing test changed, with the
    owner's approval: `CardPageLook.test.tsx`'s "keeps Stop, and the line beside it, out of the live region…" became
    "keeps Stop out of every live region…, and announces the line beside it".
- **Known gaps:** Home's compact rows hold "What you get" and a question card at full width under the row, so those
  rows stay tall. The Board at phone width still scrolls sideways, as before. DESIGN.md doesn't yet record these
  pieces. Verified in jsdom tests and in captures against fixtures (`.impeccable/review/home-*`, `board-*`,
  `settings-*`), not on the live hive.
