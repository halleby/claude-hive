# Project folders on Home

A folder on disk with 2 or more projects, inside a folder that holds a project of its own, is one row in Home's In
progress column and the phone's By project list. Its grip moves all its projects at once. A click opens Home for that
folder alone at `/?folder=<name>`, column and list, with All projects as the way back. So 13 `clau-apps` projects no
longer bury the 7 others. Nothing new is stored.

## Detail
- **A door, not a fold:** the brief asked for a folder that folds open in place. The person chose a door in Mockup,
  so the folder has no chevron of its own (`docs/specs/2026-12-06-project-folders-on-home.md`).
- **Three existing test lines changed, with the person's OK:** `icons.test.ts` counts 106 icon files (the new
  `folder.svg`), and `projectReorder.test.ts` and `InProgressColumn.test.tsx` pin the grip's help line, which now says
  "pick it up" so it fits a folder's grip too.
- **`InProgressColumn` and `PhoneHome` still read their own board without a `board` prop,** so the tests that mount
  them alone stay as they were. Home passes its one board read.
- **A top-level drop sends every project's id,** hidden ones included, where a drop sent only the shown ones before.
  The stored result for hidden projects is the same: they keep their slots.
- **The phone's By status stays flat** inside a folder: it lists all of Home (the spec's open question, default kept).
- **Going in on the phone** scrolls the page to its top, but doesn't move the focus to All projects: only the desktop
  column does.
- **Checked live** on a scratch hive in Andon light and dark and at 390px: the row, its click, a reload inside, the
  note, the keys inside, the row's drag (the folder's projects stored side by side), the filter down to 2 and to none,
  and an unknown address. **Not checked live:** the lamp and All projects' asking form (no card needed you, and no
  chat asked), Back to Home from a card inside a folder, and two folders that share a name. Tests cover each.
