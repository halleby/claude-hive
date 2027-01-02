# Settings on one grid

Every setting is now a row: its name in one column, its control on one line beside it, and what it does under or after
the control. Look, Remote access, Auto mode and Notifications share the same two edges, so nothing on the page starts at
a place of its own. The owner found Settings messy and not aligned, Look most of all.

## Detail
- **What was wrong, measured at 1440px in Top bar:** Look's controls started at 41 and 516px and its tick boxes at 45px,
  in a two-column grid that Skin, Icon style and Card state each broke. Remote access stood in boxes inside its panel,
  and Notifications indented its words by a switch's width. Now every control, tick box and switch starts at 265px.
- **The pieces:** `SettingRows`, `SettingBlock` and `SettingRow` (`components/settings/SettingRow.tsx`), and `Switch`
  with `setting`. The names' column is `--setting-name-width` (14rem); `--look-column-min-width` is gone.
- **The rows measure their panel, not the window,** with a container query, so the rail and the side column need no rule
  of their own. Under 54rem the name stands over its control, and a switch has its label beside it, as elsewhere. 54rem
  is where Skin's six options fit on one line in Hyperlegible, the widest (597px). The same query stands in six
  stylesheets, since a container query can't read a token: `SettingRow.test.tsx` holds them together.
- **Look's order changed:** Skin, Theme, Icon style and Density, then Layout and Home, then Card state: what the hive
  wears, how its pages are laid out, how a card shows its state.
- **Boxes gone from Remote access:** the trust code, the pairing code and Meshnet's address stand in their rows. Only a
  problem keeps a box, in the needs-you tint. A paired phone's buttons stay at its row's end, and under its words at
  phone width.
- **Notifications' folds** have their chevron at the row's end, so their titles start with the other names. `FoldPanel`
  on the card page keeps its chevron first.
- **On a phone** a pick runs across the page: two or three options share the line, and six stand two to a row.
- **Rejected:** every pick as wide as its column, since "List" would be a 350px button; switches at the panel's right
  edge, which puts them far from both their name and the other controls.
- **Left as it was:** "✓ Meshnet is up." keeps its glyph, which the design rules don't want in a state's words. A test
  holds the words.
