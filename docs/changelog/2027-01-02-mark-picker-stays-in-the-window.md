# The mark picker stays in the window

A project's Color and Icon picker now stands at the window's foot, over its mark, when the window has room for it
neither under the mark nor above it. Before, it ran past the window's lower edge there, and Save and Cancel were out
of reach of the mouse.

## Detail
- Found by the review of `mark-picker-saves-on-save`, which made the picker about 75px taller (470px) and put its
  only way to store a pick, Save, at its foot. In a window 780px high, a mark between about 275px and 475px from the
  top fits neither way: Home's second project did. A popover in the top layer can't be scrolled to, and the Projects
  page often doesn't scroll at all.
- One more `position-try-fallbacks` entry, `--mark-picker-in-window` (`ProjectMarkPicker.module.css`), tried after
  the three flips, and once more with `flip-inline` for a mark near the right edge. The phone's sheet is as it was.
- Known gap: a window lower than the picker itself, under about 490px, still cuts it. Enter in the picker presses
  Save there. Rejected for now: a height limit with the choices scrolling above the buttons, as on a phone, since
  that changes the picker in every window.
- Checked in a browser on the look hive at 1440 × 780: Home's second mark opened the picker from 307px to 772px, with
  Save at 759px. The marks that fitted before open where they did.
