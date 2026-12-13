# Folders in the Projects filter

The Projects filter lists each project folder, such as clau-apps, as one row with its projects indented under it. A
tick now means shown: on All projects every box is ticked, and you untick a folder or a project to hide it. Each row
gets an **Only** button, which replaces today's tick-one-to-focus. The browser still stores the hidden project ids, so
a stored filter keeps its meaning. Folders come from `projectFolders`, as on Home, and nothing new is stored.

## Outcome

**What you get:**

- The filter shows each project folder as a row with the folder mark, its projects indented under it, in board order.
- A tick means shown. One click on a folder's box shows or hides all its projects.
- An Only button on each row shows just that project, or just that folder's projects.
- The button names the filter: a project's or folder's name, "All but clau-apps", or "N projects".

**How to verify:**

- With two or more projects outside clau-apps, on All projects, open Projects: every box is ticked, and clau-apps is
  one row with its projects under it. Untick clau-apps: Home and the Board show every project but clau-apps's. The
  button says "All but clau-apps". With one project outside clau-apps, the button names that project instead.
- Tick clau-apps again, then untick one of its projects: clau-apps's box shows mixed. Click it: all its projects
  show again.
- Press Only on clau-apps: only its projects show, and the button says "clau-apps". Press Only on one project: only
  that project shows, and its box is greyed. Tick All projects: every project shows again.
- Store `["<id>"]` in `localStorage["hive.projectFilter"]` and reload: that one project is hidden, and its box is empty.
- At 390px wide, open the filter on Home: the sheet shows the same rows, and each Only button is 44px tall.

## The result

- **What:** Folder rows in the Projects filter, shown ticks and an Only button per row.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **A tick means shown** (diverges). This replaces the include ticks of
  `docs/specs/2026-11-28-project-filter-in-the-header.md` and its open question's default. With folders, include ticks
  would still need a tick per project to hide one folder. The person picked shown ticks in Refine.
- **Storage stays the hidden ids** (reuses). `localStorage["hive.projectFilter"]` keeps its JSON array of hidden
  project ids. `isShown`, the `effective` guard and the clearing effect in `projectFilterContext.tsx` stay as they are.
  Only the UI's ticks and the actions change.
- **Folders from `projectFolders` and `homeUnits`** (reuses). The provider runs `projectFolders(projects)` and exposes
  it as `folders`. The filter draws `homeUnits(projects, folders, isShown)`: a loose project is a row, and a folder is
  a row at its first project's place with all its projects. The label and the list use one finding.
- **One `toggle` for a project and a folder** (breaking). `toggle(projectId: string)` becomes
  `toggle(projectIds: string[])`. Its only caller outside tests is `ProjectFilter.tsx`. Three test files call it too,
  and Tests and docs names each change. A mixed folder's click shows all its projects, as a native tri-state box does.
- **The last shown project can't be hidden** (new). A new `canHide(projectIds)` says whether a project outside them
  still shows. A box whose click would hide every project is greyed. This replaces "untick the last shown project is
  All projects again".
- **Only replaces tick-to-focus** (new). A new `only(projectIds)` hides every other project.
- **A row is a `div`, not a `label`** (extends). A button can't sit inside a `label`. The row's `label` keeps the box,
  the mark and the name, and the Only button stands after it. The folder row uses `ui/FolderMark` as it is on Home.

## Non-goals

- Folders on the Board's rows, the Projects page, New idea's list and Waits for: they keep flat lists.
- Folding a folder's projects away inside the filter.
- Storing folders, a new storage format, or a migration of stored filters.

## Design

### The provider (`components/projectFilterContext.tsx`)

`ProjectFilterValue` gains `folders`, `only` and `canHide`, and `toggle` takes a list:

```ts
folders: ProjectFolders;                     // projectFolders(projects), memoised
toggle: (projectIds: string[]) => void;      // was (projectId: string)
only: (projectIds: string[]) => void;
canHide: (projectIds: string[]) => boolean;
```

Each action first drops ids of projects that don't exist, and does nothing before the list has loaded, as today.

- **`toggle(ids)`:** if every one of them shows, hide them all, unless `canHide(ids)` is false. Then nothing changes.
  Otherwise show them all. Showing the last hidden project leaves the hidden set empty, which is All projects.
- **`only(ids)`:** the hidden set becomes every existing project not in `ids`. With `ids` covering every project, it
  is empty.
- **`canHide(ids)`:** true when at least one existing project outside `ids` shows.
- **`showAll()`** and `commit` stay as they are. Every write still keeps only the ids of projects that exist.

`EVERYTHING`, the value outside a provider, gets an empty `folders`, a no-op `only`, and `canHide` false.

**The label,** checked in this order:

1. No filter: "All projects".
2. One project shows: its name.
3. Exactly one folder's projects show, all of them and nothing else: the folder's name.
4. One project is hidden: "All but <name>".
5. Exactly one folder's projects are hidden, all of them and nothing else: "All but <folder>".
6. Else: "<N> projects", with N the shown count.

The first rule that fits wins. So a hidden folder that leaves one project shown names that project, not
"All but <folder>".

A project added to a hidden folder shows, since nobody hid its id. The folder's box then turns mixed. This is the
cost of storing project ids and not folders, which the brief keeps.

### The dropdown (`components/ProjectFilter.tsx`)

The panel keeps its `fieldset`, its legend "Show projects", All projects and the divider. All projects is ticked
while no filter is on, and unticking it still does nothing. Under the divider, the filter draws each unit in board
order:

- **A project row:** the box, `checked={isShown(id)}`; the `sm` project mark; the name; then Only.
- **A folder row:** the box; `FolderMark`; the folder's name; then Only. The box is ticked when all its projects show,
  mixed when some do, and empty when none do. React has no `indeterminate` prop, so a ref sets the input's
  `indeterminate` property.
- **The folder's projects** follow it as project rows, indented by `--space-6`. They sit in a `role="group"` named
  after the folder, so a screen reader hears the nesting.

A box is `disabled` when its click would hide every project: it is fully ticked and `canHide` is false for its ids.
Its row's `title` then says "The last project shown can't be hidden."

**Only** is a `Button compact variant="ghost"` at the row's end, with the visible word "Only" and the name
"Only <name>". It calls `only(ids)`. A compact button is 28px on the desktop, which fits `--menu-row-height`, and 44px
on a phone, as the phone's sheet needs. Only on a row that already is the only one shown changes nothing.

`ProjectFilter.module.css` moves `cursor: pointer` from `.row` to the new label class, which takes the row's free
width. The row keeps its hover ground, and its phone height of `--target-touch`.

### Home inside a folder

Hiding every project of the folder that `?folder=` names opens all of Home. That is the existing rule for a folder
that's all hidden (`docs/specs/2026-12-06-project-folders-on-home.md`), and nothing changes for it.

### Tests and docs

- **Rewritten for shown ticks,** as the brief agreed. In `ProjectFilter.test.tsx`: "opens to All projects ticked and
  empty project boxes, in board order", "ticks a project, staying open, and names the button after it", and "changes
  nothing when All projects is clicked while ticked, and clears a filter when it isn't". In
  `projectFilterContext.test.tsx`, the harness's `toggle {id}` buttons: a test that focused on one project with a tick
  calls `only([id])`, and a label of "2 projects" with one of three hidden becomes "All but <name>". The tests of
  "unticking the last shown is All projects again" and "showing the last hidden project is All projects again" become
  tests of the greyed last box and of `toggle` showing the last hidden one.
  - `NewIdea.test.tsx`: the `Ticks` harness calls `toggle([id])`. "drops an earlier choice of a project hidden
    since" hides p2 with one press of "tick p2", in place of ticking p1 and p3. It expects the same options.
  - `PhoneHome.test.tsx`: "shows the Projects filter beside By status / By project…" presses Only on hive, in place
    of hive's box. It still expects `["p1"]` stored.
  - `cardsInProgress.test.tsx`: the call `toggle("p2")` becomes `toggle(["p2"])`, with the same expected order.
- **`docs/CONCEPT.md`,** the Projects paragraph under The Page: a tick means shown, folder rows, Only, the greyed last
  box and the label's forms.
- **`docs/DESIGN-PRINCIPLES.md`,** the folder mark: it stands beside a folder's name on Home and in the Projects filter.
- **`docs/changelog/2026-12-12-folders-in-the-projects-filter.md`,** citing `2026-11-28-project-filter` as the entry
  whose include ticks it revisits.

## Open questions

- **Q:** Should Only show on every row all the time, or only on hover and focus? **Default:** all the time, in ghost
  ink. A phone has no hover, and a hidden button is hard to find by keyboard.
- **Q:** Should the folder row use a smaller folder mark, to match the 16px project marks? **Default:** no. `FolderMark`
  at 24px fits the 28px row, and the bigger mark sets the folder row apart as the head of its group.
- **Q:** Should Only be greyed on a row that already is the only one shown? **Default:** no. It changes nothing, and a
  greyed Only would need a reason line of its own.

## Alternatives considered

- **Keep include ticks and add folder rows.** Hiding clau-apps would still take a tick on every other project and
  folder. The person rejected it in Refine.
- **Store folder keys beside the hidden ids.** A project added to a hidden folder would then hide too. Rejected in the
  brief: folders stay found from paths, and the stored format doesn't change.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** Two components, their CSS and their tests on one code path. The context's actions and
  the dropdown's rows depend on each other, and every decision is pinned here. Look at the sheet at 390px and the
  dropdown in Andon light and dark before calling it done.

## Amendments

- 2026-12-12: How to verify's first bullet now needs two or more projects outside clau-apps, and The label says the first rule that fits wins. With one project left shown, rule 2 names that project before rule 5's "All but clau-apps", as built.
