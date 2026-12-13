# Folders in the Projects filter

The Projects filter shows each project folder as one row, with its projects indented under it. A tick now means
shown: you untick a folder or a project to hide it, and **Only** on a row shows just that row. The button reads
"All but clau-apps" or a folder's name where that fits. Spec: `docs/specs/2026-12-12-folders-in-the-projects-filter.md`.

## Detail
- **Revisits `2026-11-28-project-filter`'s include ticks.** There, from All projects a tick showed only that project,
  and every box was empty on All projects. With folders, include ticks still needed a tick on every other row to hide
  one folder. Tick-to-focus is now Only.
- **Storage didn't change.** `localStorage["hive.projectFilter"]` still holds the hidden ids, so a stored filter keeps
  its meaning and needs no migration. `isShown`, the `effective` guard and the clearing effect in
  `projectFilterContext.tsx` are as they were.
- **A project added to a hidden folder shows,** since nobody hid its id, and the folder's box turns mixed. Rejected:
  storing folder keys beside the hidden ids. Folders stay found from paths (`projectFolders`), as on Home.
- **The last shown project can't be hidden.** Its box is greyed, with the row's title "The last project shown can't be
  hidden." This replaces "untick the last shown project is All projects again".
- **`toggle(projectId)` became `toggle(projectIds[])`.** `NewIdea.test.tsx`, `PhoneHome.test.tsx` and
  `cardsInProgress.test.tsx` were changed to match; their expectations stayed the same.
- **The mixed box** is the input's `indeterminate` property, set from a layout effect after every render, since React
  has no prop for it and a click clears it in the browser.
- **Folders only here:** the Board's rows, the Projects page, New idea's list and Waits for keep flat lists, and a
  folder can't be folded inside the filter.
