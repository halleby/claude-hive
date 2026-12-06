# Home's project headings open the mark picker

The project's mark on Home's headings is a button that opens the same Color and Icon picker as on Projects: in the
In progress column on the desktop, and in the phone's By status Projects list and By project groups. A pick saves at
once. The picker is one shared component now, `components/ProjectMarkPicker.tsx`, which Projects and Home both use.

## Detail
- **The picker sits in the top layer** (`popover="manual"`), anchored under the mark with CSS anchor positioning, so
  the In progress column's scrolling doesn't clip it. Where the browser can't anchor, it takes the top layer's own
  place; on a phone it's the sheet at the foot of the screen, as on Projects
  (`2026-12-06-projects-page-rows-with-a-mark-picker`). A browser without the popover API, jsdom among them, gets no
  `popover` attribute, since it hides every `[popover]` element, and the picker floats under the mark instead.
- **The mark is outside the `h3`,** beside it in a `.title` wrapper that carries `data-size` and the heading's font.
  Inside, the heading's name would read "Color and icon of flux flux", and a dialog would sit in an `h3`. The owner
  approved moving the tests that read the mark through the `h3` to read it through the button.
- **The 32px target (44px on a phone) is pulled back to the mark's size** with negative margins, so the mark stays where
  it was, centred on the name's first line. On a phone the target reaches 6px past the screen's left edge, without
  sideways scrolling. `--project-mark-first-line-sm`, used only here, is gone.
- **What you pressed shows at once** and stays shown until the project you get back carries it
  (`usePick`): Home's lists take the pick from `project.updated`, so the mark never flickers back while the event is on
  its way.
- **Checked in a browser** on a scratch hive: Andon light and the picker in dark on Projects, at 1600px and 390px. A
  pick saved, Esc closed the picker and put the cursor back on the mark. The other skins were checked by measuring the
  headings, not by eye.
