# Divider and toggle in the projects pane

Home's In progress column puts every folder row first, then one hairline, then the loose projects. A grip moves a
folder only among the folders and a project only among the loose projects. A project's chevron folds away its
"Next: <title>" line together with its cards. The phone's By project view does the same, and the Projects filter lists
folders first. Frontend only: one new pure ordering function, a band on the reorder hook, and one wrapper per project.

## Outcome

**What you get:**

- Home's column, and the phone's By project view, show the folder rows first, a hairline, then the loose projects.
- A drag or the keys can't move a folder below the line or a project above it. A move on Home stores the order as Home
  shows it, so the Board, New idea and the Projects page match.
- A folded project is one line: its heading. Its "Next:" line folds away with its cards.
- The Projects filter lists its folder rows first.

**How to verify:**

- Put two projects in `demo-repos/clau-apps/` and one project straight in `demo-repos/`, such as
  `demo-repos/claude-hive`. Home then shows a clau-apps folder row. Without a project straight in `demo-repos/`, no
  folder forms, and Home has no folder row and no line.
- Open Home with clau-apps and loose projects shown: the clau-apps row comes first, then a hairline, then the loose
  projects. Press **Only** on clau-apps in the Projects filter, or open `/?folder=clau-apps`: no line shows.
- Drag claude-hive's grip above the line and drop it: it lands first under the line. Open the Board: clau-apps's
  projects come first, then the loose projects in Home's order.
- Fold a project with a "Next:" line: the line and the cards go. Reload: it stays folded. Unfold: both come back.
- At 390px, By project: the same order, line and fold. Open the Projects filter: clau-apps and its projects come
  first.

## The result

- **What:** The app: Home's column and the phone's By project view, with folders first, the line and the Next fold.
- **Goes to:** The app.
- **Steps outside the repo:** none.

## Key decisions

- **Folders first in one pure function** (extends). `foldersFirst(units)` in `components/projectFolders.ts` returns
  the folder units in their order, then the project units in their order. `useHomeFolder` and `ProjectFilter` call it
  on `homeUnits()`'s result. `homeUnits()` keeps today's order, so its own tests stay as they are.
- **The save follows the folders-first units** (reuses). `unitOrderToProjectIds(home.units, keys)` already fills the
  units' slots with `fillSlots`. With `home.units` folders first, a top-level drop stores every folder's projects
  first. A fully hidden unit keeps its slot inside its own band. No backend or API change.
- **A band on the reorder hook** (extends). `ReorderItem` gets an optional `band`. `useProjectReorder` moves an item
  only among the items of its band. A grip shows only while its band has two or more items, so a lone folder row
  has none. Rejected: two hook instances, which would share one column ref, `data-folded` and Esc.
- **One hairline between the bands** (diverges). It revisits "no rule between projects"
  (`docs/changelog/2026-12-06-home-folds-projects-and-the-phone-filters-from-home.md`) for the folders only. Between
  two projects space alone still sets them apart.
- **The fold takes the Next line** (diverges). Until now the Next line stayed while folded, on purpose
  (`PhoneHome.tsx`: "so it shows while folded, as on the desktop"). One wrapper per project now holds the Next line
  and the cards, and carries the chevron's `aria-controls` id.
- **Eight existing test changes** (diverges). They pin today's order, the kept Next line, the fold's target or the
  phone's ban on `border-top`. The person agreed on 2026-12-14 to all eight, as Design, Tests lists them: the first
  four at the spec's draft, the other four at its review.

## Non-goals

- A line between two projects, or a line in the Projects filter.
- Rewriting the stored order before a move: until a move on Home, the Board and the other lists keep today's order.
- Home inside a folder (`/?folder=`), folding a folder row, and the Next page.
- The phone's By status Projects list: it has no folder rows and keeps the stored order.

## Design

**Order.** `foldersFirst<T extends HomeUnit>(units: T[]): T[]` is a stable split by `kind`. `useHomeFolder` sets
`units = foldersFirst(homeUnits(...))`, so `shown`, the column, the phone's By project and the save all read the
folders-first order. `ProjectFilter` draws `foldersFirst(homeUnits(...))` the same way.

**Bands in the hook.** At the top level each `ColumnItem` carries `band: "folder" | "project"`, equal to its
`kind`. Inside a folder the items carry no band, which is one band, as today. The name is `band` because the project
kind already has `group: ProgressGroup`. In `useProjectReorder`:

- A pure `moveInBand(preview, id, index, bandOf)` in `components/projectReorder.ts` moves `id` to `index` among the
  keys of its own band and leaves the other keys where they are.
- The pointer's `retarget` reads only the same band's headings for `dropIndex`. A lifted copy above the line keeps
  the project first among the loose projects, and the slot stays under the line.
- ArrowUp and ArrowDown stop at the band's ends, silently, as they stop at the column's ends today.
- The spoken positions count within the band: "Picked up flux, position 2 of 7."
- `followLive` puts an item that comes in during a move at the end of its own band, so the bands stay in one piece.

**The line.** `InProgressColumn` draws an `<hr>` before the first loose project when a folder row comes before it.
So it shows only while the column has a folder row and a loose project. The `<hr>` is no `section`, so the hook's
slides and the tests' row maths ignore it. It is a hairline in `--color-border`, as `ProjectFilter.module.css`'s
`.divider`. It sits in the middle of the column's usual gap, so the folders and the projects stand as far apart as two
projects. `PhoneHome`'s By project draws the same `<hr>` between its sections, in the middle of the page's gap.

**The fold.** In `InProgressColumn` a `.foldable` wrapper, `display: contents`, holds the `NextIdeaLine` and the
tiles or "Nothing in progress.". It takes the id that `fold.controls` names and the `hidden` attribute. The phone's
`.foldable` already exists: the `NextIdeaLine` moves into it. `.column[data-folded] .foldable` hides it during a move,
so the column folds to its headings, Next lines included.

**Docs.** `docs/CONCEPT.md`: Projects have an order (a folder moves among folders, a project among loose projects),
Home (the line, folders first, the fold hides the Next line, the phone's By project) and Projects filter (folders
first). `PRODUCT.md`'s Views line changes with it. `docs/architecture/frontend.md`: `foldersFirst()` and the hook's
`band`. A changelog entry, `docs/changelog/2026-12-14-folders-first-on-home.md`, cites the two entries above.

**Tests.** New tests cover `foldersFirst()`, `moveInBand()`, the line (shown, gone with only folders, only projects
or inside a folder), the bands (a lone folder has no grip, a project can't cross the line, the save is folders
first) and the Next fold, in the column and on the phone. Eight existing test changes follow, each keeping what it
guards. Changes 7 and 8 are in the "no rule" tests, which still forbid a line between two projects. No other
existing test changes:

1. `InProgressColumn.test.tsx`, "shows one clau-apps row among the loose projects' headings": the order becomes
   `["clau-apps", "claude-hive", "flux"]`.
2. `InProgressColumn.test.tsx`, "drags the folder's row above claude-hive…": a lone folder has no grip now. It drags
   flux above claude-hive with clauzap hidden, and saves `["p-doe", "p-focus", "p-zap", "p-flux", "p-hive"]`.
3. `PhoneHome.test.tsx`, "By project names each project's next idea…": folded, the Next line is now hidden.
4. `ProjectFilter.test.tsx`, "draws the folder as one row…": the rows become
   `["All projects", "clau-apps", "one", "two", "hive", "flux"]`.
5. `InProgressColumn.test.tsx`, the `tileNames()` helper: it reads `section ul > li > a`, so "shows a section and
   heading…", "flips a badge…" and "drops a tile…" read the tiles inside the wrapper again.
6. `InProgressColumn.test.tsx`, "folds a project's tiles away under its heading…": the `aria-controls` target is
   the `.foldable` wrapper, not the `UL`, and the test checks that it holds the tiles.
7. `InProgressColumn.test.tsx`, "has no rule between projects…": the CSS pin `.tiles[hidden], .none[hidden]`
   becomes `.foldable[hidden]`.
8. `PhoneHome.test.tsx`, "sets By project's groups apart with space alone…": it bans `border-top` on `.section`
   only, not in the whole stylesheet, so the line's `.divider` can use it.

## Open questions

- **Q:** Should a lone folder row keep a grip that can't move it anywhere? **Default:** no. It has no place to go,
  and a grip that does nothing reads as broken.

## Alternatives considered

- **Change `homeUnits()` to put folders first.** One function fewer, but its tests pin "a folder at its first
  project's place", and the save's slot maths reads the same order. Rejected for a separate `foldersFirst()`.
- **Two lists, each with its own `useProjectReorder`.** Rejected: see Key decisions.
- **No wrapper in the column.** The tiles stay under the `section`, the Next line gets its own `hidden`, and
  `aria-controls` names both ids. It keeps the column's tests, but the person chose one wrapper, as on the phone.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** The card is small and stays in Home's column, the phone's Home and the filter. The
  hook's band is the one tricky part, and the spec pins it, so the build transcribes settled decisions.

## Amendments

- 2026-12-14: How to verify gets a first bullet that sets up the clau-apps folder in the test data. Check's seed put every loose project in a subfolder of `demo-repos/`, so no folder formed.
