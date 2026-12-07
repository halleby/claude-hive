# Project folders on Home

Home's In progress column gives each project its own heading. Today 13 of the 20 projects sit in `clau-apps`, and
their headings bury the 7 others. This change groups projects into folders, found from their paths: a folder on disk
with 2 or more projects in it, inside a folder that holds a project of its own. Home shows each folder as one row. A
click on the row opens Home for that folder alone, at its own address, with a way back. The row's grip moves all the
folder's projects at once. Nothing new is stored: the order stays per project.

The brief asked for a folder that folds open in place. In Mockup the person chose a door instead: the folder opens
Home for itself alone, column and list. This spec follows the Mockup chat, so "a folder starts folded" and the
folder's chevron are gone.

## Outcome

**What you get:**

- `clau-apps` is one row in Home's In progress column: a folder mark, its name, "13 projects · 4 in progress", and
  the lit hand while something in it needs you. The 7 other projects keep their headings.
- A click on the row opens Home for `clau-apps` alone, at `/?folder=clau-apps`: its projects with Chat, Ideas, fold
  and cards, and only its entries in the list. All projects, the header's Home or the browser's Back comes out.
- The row's grip moves all 13 projects at once. Inside the folder, a project's grip moves it among the folder's
  projects.
- The phone's By project list shows the same row, and the same view inside the folder.

**How to verify:**

- Open Home with all projects shown: the column shows one `clau-apps` row and 7 project headings. Click the row: the
  column lists only `clau-apps`' projects, the list shows only their entries under "Only clau-apps.", and a reload
  stays inside.
- With a `clau-apps` card that needs you, the row shows the lit hand. Inside `clau-apps`, with a `claude-hive` card
  that needs you, All projects takes its asking form and the note says "1 more waits for you in other projects."
- Drag the row's grip above `claude-hive` and drop: all 13 projects move together, and the Projects page lists them
  there after a reload. Inside the folder, move `claudoes` up with Space and the arrow keys: only its place among
  `clau-apps`' projects changes.
- Set the Projects filter to two `clau-apps` projects: the row says "2 projects". Hide all 13: the row is gone, and
  `/?folder=clau-apps` opens all of Home.

## Key decisions

- **Folders come from the paths, in the page** (new). A pure `projectFolders(projects)` in
  `components/projectFolders.ts` finds them from `ProjectSummary.path` whenever the projects change. A folder is a
  parent folder with 2 or more projects straight in it, whose own parent holds a project straight in it. Folders come
  from every project, whatever the Projects filter shows. Nothing is stored and no API changes: only the page reads
  folders.
- **A folder is a door, not a fold** (new). `/?folder=<name>` shows Home for that folder alone: the column, the list,
  and the phone's By project. A search parameter on `/` keeps Home one route. So the header's Home tab stays current
  inside, and Home's open entries stay open going in and out.
- **One board read for Home** (extends). `ForYou` calls `useCardsInProgress()` once and hands it to
  `InProgressColumn` and `PhoneHome`, so the folders, the column and the list read the same projects. The hook also
  hands out `projects`: every project in the order the column draws, hidden ones included.
- **The reorder hook moves keyed items** (extends). `useProjectReorder` takes items with a key and a name instead of
  `ProgressGroup`s. The top level moves loose projects and folders; a folder's view moves its projects. The pointer,
  keys, slides, lifted copy and announcements work as today.
- **A top-level drop rewrites the whole order** (extends). It sends every project's id, hidden ones included, through
  the existing `reorder` and `PUT /api/projects/order`. A folder's projects end up side by side in the stored order. A
  drop inside a folder sends its shown projects, as a drop does today, so hidden ones keep their slots.
- **Needs you is what Home already shows** (reuses). The row's lamp and All projects' asking form read Home's entries
  (`useForYou().items`) and the chats' `asking` state: the two signals Home shows today.
- **Back to Home keeps the folder** (extends). Home's entry links and mini tiles carry the Home address in their
  location state, and `useBackToHome` goes back to it, not to `/`.
- **The folder mark** (new). An outline square the size of the large project mark, with a new `folder` icon in
  secondary ink. It is never a colour block, so it never reads as a project. The icon is `folder` from the line set's
  catalogue, mapped as `navigation.folder`.

## Goals

- Make Home's column short enough to scan when one folder holds most projects.
- Keep a folder's projects one click away, with everything a project heading offers today.
- Keep the order per project, so the Board, the Projects page, the filter and New idea need no change.

## Non-goals

- The Board, the Projects page, the Projects filter's list and New idea: they keep flat project lists.
- The phone's By status list and its Projects list: they stay flat.
- Folders you name or set by hand, and folders inside folders.
- A folder as a hive project: no cards, chats, ideas, rulebook, colour or icon of its own.
- Notifications: every project notifies as now.
- Moving projects on the phone, which has no moving today.

## Design

### Finding folders

`projectFolders(projects)` returns each folder as `{ key, name, projectIds }`, and a map from project id to folder.

- Each path is split at `/` and `\`, without a trailing separator. A project's parent is its path less the last part.
  Parents compare without case, as Windows and macOS folders do.
- A parent with 2 or more projects is a folder when its own parent is some project's parent.
- `key` is `folder:` and the parent's path in lower case. `name` is the parent's last part, as written on disk.
- There is no nesting. A folder deeper down, such as `clau-apps\games` with 2 projects, is a folder of its own at
  the top level.

`homeUnits(projects, folders, isShown)`, in the same file, walks every project in order. A loose project is a unit. A
folder is one unit at its first project's place, and holds all its projects in their stored order. A unit shows while
the filter shows any of its projects, and a folder shows only those.

### The column at `/`

- "In progress" and its count stay as today, counting every shown card, folders' too.
- Each shown unit follows in order: a loose project's section as today, or a `FolderRow` (new,
  `components/FolderRow.tsx`).
- `FolderRow` is the grip in the gutter, as a project heading's, then one `Link` to `/?folder=<name>` that is the whole
  row. Inside it: the folder mark; the name in the heading face, as loud as a project's name; "13 projects · 4 in
  progress" in the muted UI face with tabular figures ("1 project", "nothing in progress"); the lamp, a hand on
  `--color-needs-you-lamp`, while something in it needs you; and a `chevron-right` where a project's fold sits. It has
  no Chat, Ideas or fold.
- The lamp and the chevron sit inside the link, after its name and counts, so neither stands alone under
  DESIGN-PRINCIPLES' Icons rule: the link's words are their name, as a Projects row's name is its chevron's. The rule's
  list of icons that stand alone stays as it is.
- The link's name is "Open clau-apps: 13 projects · 4 in progress", with ", needs you" while the lamp shows. The lamp's
  title names what needs you: the cards' titles, and "claufocus's chat".
- Grips show while 2 or more units show, as they do for projects today.

### Home for one folder

`useHomeFolder()` reads `folder` from the address and finds that folder among the shown units by its name.

- **The column** starts with `FolderHead` (new): All projects, a small `ButtonLink` to `/` with `navigation.back`,
  then the folder mark, the name as the column's `h2`, and the counts. The column's label follows that `h2`. Each shown
  project of the folder follows, as the column draws a project today: grip, mark, Chat, Ideas, fold and tiles.
- **All projects takes the asking form** (`ButtonLink`'s `asking`, the hand in front) while something outside the
  folder needs you, as a project's Chat does while a chat asks. Its title names what needs you.
- **The list** shows only the entries of the folder's shown projects, under a note: "Only clau-apps. 2 more wait for
  you in other projects. All projects", the count in the needs-you text colour. With nothing waiting elsewhere, it
  reads "Only clau-apps. All projects". With nothing waiting inside, "Nothing in clau-apps waits for you." follows it.
  The mockup showed the link only when something waited elsewhere; it shows always here, because below 60rem the
  column hides and the note is the page's only way back.
- **The header's count** stays Home's whole count.
- **Going in or out** scrolls the column and the page to the top. In the desktop column, going in puts the focus on All
  projects, and All projects puts the focus back on the folder's row. On the phone, going in or out only scrolls the
  page to the top, and the focus doesn't move.
- **An address Home can't show,** for a folder that is gone or whose projects the filter hides, opens all of Home once
  the board has loaded. It replaces the address, so Back doesn't return to it.

### Moving

- `useProjectReorder(items, reorder)` takes items of `{ key, name }`. It returns the items in the preview order,
  `copy` as the lifted item, and `grip(key)`. The column draws the lifted copy as a project heading or a `FolderRow`.
- **At the top level** the keys are project ids and folder keys. On a drop the column turns the unit order into the
  full project order: the shown units fill the shown units' slots, fully hidden units keep theirs, and each folder
  expands to all its projects in their stored order. It calls `reorder` with every id. `fillSlots` then gives back that
  order exactly, and the server stores it as sent.
- **Inside a folder** the items are its shown projects, and a drop calls `reorder` with their ids, as today.
- **The words.** The folder's grip is "Move the clau-apps folder", titled "Drag to move the folder and all its
  projects". A project's grip inside is titled "Drag to change the order of projects in clau-apps". The live region
  names a folder as "the clau-apps folder". `REORDER_HELP` says "pick it up", so it fits both.
- Going in or out during a move ends it as Esc does: `followLive` already ends a move whose item leaves.

### The phone

- **By project at `/`** draws a loose project as today, and a folder as a `FolderRow` with no grip, 44px tall.
- **By project inside a folder** starts with `FolderHead`, then the folder's projects as By project draws them: entries,
  tiles and fold.
- **By status** ignores the folder: it lists all of Home, flat, as today (see Open questions).

### Back to Home

`FROM_FOR_YOU` becomes `fromHome(address)`: `{ from: "for-you", home }`. `ForYouEntry` and `MiniTile` set it from the
current location. `useBackToHome` goes to `home`, or to `/` when a state from before this change has none.

### Docs

The change brings along `CONCEPT.md`'s Home bullet (the column, the folder view, the phone's By project),
`PRODUCT.md` with it, `ARCHITECTURE.md`'s Frontend (the `?folder=` address, `projectFolders.ts`), and
`DESIGN-PRINCIPLES.md`'s Look (the folder mark beside the project mark).

## Open questions

- **Q:** On the phone, does By status narrow to the folder too? **Default:** no. By status lists all of Home, flat,
  and By project shows the folder again, as in the mockup.
- **Q:** What opens when two folders in different places share a name? **Default:** each clashing folder's address
  carries its full path instead of its name, so both rows open their own folder.

## Alternatives considered

- **Fold in place,** as the brief first said. The person turned it down in Mockup: a door keeps the column short and
  gives the folder all of Home.
- **Narrow only the column.** The person picked All of Home in Mockup, so the list follows the folder too.
- **One shared root:** the folder all projects have in common, with every folder under it. Rejected: projects on two
  drives have no folder in common, and every parent would then become a folder.
- **Folders on the backend,** as a field on `ProjectSummary`. Rejected: nothing on the backend reads them, and the page
  has the paths.
- **A route of its own, `/folders/:name`.** Rejected: the header's Home tab (`NavLink end`) would go dark inside a
  folder, and Home would mount again on every way in and out.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead builds `projectFolders.ts`, the hook change, `FolderRow`,
  `FolderHead`, the column, `ForYou`'s list and address, back to Home, the docs and the changelog entry.
- **At the start, in parallel:** one subagent exports `folder` with the kubai-icons tools from a scratch copy outside
  the repo, maps `navigation.folder` in `icons/icons.json`, rebuilds the preview and runs `icons.test.ts`.
- **Once `FolderRow` and `FolderHead` exist:** one subagent builds the phone's folder view in `PhoneHome.tsx`, with its
  tests in `PhoneHome.test.tsx`.
- **Opus 5.5 lead, Haiku 5.5 for the icon, Sonnet 5.5 for the phone.** The hook and the column carry the (new) door and
  the order rewrite; the icon export is mechanical; the phone view follows settled components.

## Amendments

- 2026-12-07: Home for one folder now says only the desktop column moves the focus; on the phone, going in or out only
  scrolls to the top. The phone view was built that way, and a tap leaves no keyboard focus worth keeping.
- 2026-12-07: The column at `/` now says the folder row's lamp and chevron sit inside its link, beside its words, so
  they don't stand alone under DESIGN-PRINCIPLES' Icons rule. The rule's Projects-row reading already covers them.
