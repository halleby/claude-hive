# The rail resizes, and its foot reads as usage and the phone

You drag the rail's edge to make it wider or narrower, from 14 to 26rem, and the width is kept per browser. The rail's
foot is rebuilt: session and week stand side by side, each its name and figure over a bar and when it resets in words,
and the phone on adb says its words beside its icons.

## Detail
- **Why:** the owner found the foot weak after trying the rail, and wanted the rail's width to be theirs. The first
  foot reused the phone menu's usage rows, which put a label, a bar, a figure and "· now" on one cramped line, and drew
  the phone as two icons with no words.
- **The width is `--desk-rail-width` on `<html>`,** written by `components/deskLayout.ts` (`hive.railWidth`, in rems)
  over tokens.css's own 17rem, and by `index.html`'s script before the first paint. The header and `body`'s padding
  read the one token, so they can't differ.
- **It never leaves the page less than 60rem:** `fitRailWidth` caps it at the window's width less 60rem, on a drag, on
  a key and when the window changes. The kept width stays as picked, so a wider window gives it back.
- **The edge is a `separator`** you reach with Tab: the arrow keys move it a rem, Home and End go to its limits, and
  Enter or a double click takes the usual width back. It is as wide as a small target, half over the rail's inset and
  half over the page's gutter, and shows as a line only while pointed at, held or focused.
- **A drag follows the pointer with `style.setProperty`,** as DESIGN-PRINCIPLES allows for what follows a pointer, and
  is kept when the pointer lets go. `<html data-rail-resizing>` stops text selection on the way.
- **`UsageMeter` has a `rail` layout:** two windows in two columns, no gauge, and the reset as "resets in 2h 10m". A
  note and the limit's line take the `rows` form there. Fable's week has no bar and stands under both.
- **`AdbItem` takes `words`:** the words it hid for a screen reader stand beside the icons in the foot.
- **A mini tile's track in the rail:** `--color-stub-future-border` is the shell's hairline inside `[data-shell]`. It
  was the page's light hairline there, so the lanes to come were brighter than the lanes behind.
- **Rejected:** capping the width in CSS with `min()`. Two tests pin `width: var(--desk-rail-width)` and the body's
  padding, and one value set in one place is simpler to follow.
- **Not seeded, so not looked at:** the foot while the plan's limit holds, and with an update waiting.
