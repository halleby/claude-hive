# Next on its own page

Next moves off Home to a page of its own at `/next`, with a Next tab in the header after Home and Board, and an item
in ☰ after Board on a phone. Home then shows only what waits for you, and each project's heading still names its next
idea. The page holds Next's two jobs as two panels, **Rank** and **Scan**, filled by today's one ranker session with
one Rank again. Only the frontend and the docs change: no route, event, setting or table is new.

## Outcome

**What you get:**

- A Next tab in the header, after Home and Board, that opens the Next page. On a phone, Next sits in ☰ after Board.
- The Next page: its ranking state and Rank again, the Auto mode switch, then Rank (every idea to start, numbered,
  with its reason and Start) and Scan (every suggestion, with Add and Decline). Nothing folds, and there's no Show all.
- Home without the Next panel, on the desktop and the phone. Each project's heading still says "Next: <title>", on
  the phone's By project headings too.

**How to verify:**

- Open Home on the desktop: no Next panel stands above the entries. Each heading in the column with a ranked idea says
  "Next: <title>".
- Press Next in the header: the page lists every idea that can start and every suggestion, with no Show all. Press Rank
  again: the head says "Ranking…", then "Ranked <time>".
- Tick one project in the Projects filter on the Next page: only that project's ideas and suggestions stay.
- Turn Auto mode on on the Next page, then open Settings: its Auto mode switch is on too.
- At phone width, open ☰: Board, then Next. Home's By project shows "Next: <title>" under each heading with an idea.

## The result

- **What:** The app: a Next page in the header, and a Home without the Next panel.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **A page of its own at `/next`** (new). `pages/Next.tsx`, in `PageFrame width="reading"` as Ideas, Settings and
  Usage are. The header's nav gets a third `NavLink`, after Board, with no count: Home's count stays the one count of
  what waits for you.
- **`NextList` becomes the page's two panels** (extends). Its rows (`NextItem`, `SuggestionItem`) stay as they are.
  The fold, `NEXT_SHOWN`, Show all and `components/nextFolded.ts` go, since a page of its own has the room.
- **Rank and Scan stay one ranking** (reuses). The page calls `useNext()` once, and one Rank again sits in the page's
  head. No backend change: `GET /api/next`, `next.updated` and the ranker stay as they are.
- **Auto mode: one switch in two places** (extends). Settings' `AutoModePanel` gives its switch to a shared
  `components/AutoModeSwitch.tsx`, and the Next page draws the same one. The switch reads no state of its own: each
  page gives it its one `useNext()` state. Both pages so set `PATCH /api/next`. `useNext()`'s one `error` splits in
  two, `rankError` and `autoError`, so a refused Rank again never shows under the switch.
- **Auto mode on the phone's Next page** (diverges). Settings keeps Auto mode on the desktop only, beside the
  notifications. The Next page shows it on a paired phone too: it is the hive's setting, the route takes a phone's
  request, and the phone has no other way to it.
- **The Projects filter, not a folder** (reuses). The page shows the projects `useProjectFilter().isShown` passes, as
  the Board does. The header shows the filter on `/next`. Home's folders don't reach the page.
- **One "Next:" line under a heading** (extends). The line moves out of `InProgressColumn` into
  `components/NextIdeaLine.tsx`. The column and the phone's By project headings both draw it.
- **The tests this change reverses are rewritten** (breaking). The tests of Next on Home, its fold, Show all, the
  "Suggested from your repos" heading and the phone's ☰ links test what changes. Sign-off on this spec is the person's
  yes for the list under Design. Any other test change still asks.

## Goals

- Home shows only what waits for you.
- Next keeps both its jobs and its one ranking, on a page you open when you want it.

## Non-goals

- Links between ideas proposed by Rank or Scan (a separate idea, which waits for this card).
- Two ranker sessions, or changes to what the ranker reads, its limits or its cost.
- How Auto mode picks and starts an idea.
- A Next view inside a project folder (`/?folder=`).
- Clearing a stored `hive.nextFolded` value. The code stops reading it, and the value does no harm.

## Design

### The header and ☰

- `Header.tsx`: a `NavLink to="/next"` after Board, named "Next", with Board's class, so it hides below 40rem as
  Board's tab does. The Projects filter shows on `/`, `/board` and `/next`.
- `HeaderMenu.tsx`, phone only: a Next item after Board, with the note "The ideas to start next, and work your repos
  list". It looks current on `/next`, as Projects' item does on `/projects`.
- `icons/icons.json`: a new `navigation.next`, drawn with `list-ordered.svg`, which `lanes.plan` also uses. No new
  file is exported. `icons.test.ts`'s list of ids the screens added gets `navigation.next`.
- `main.tsx`: `<Route path="/next" element={<Next />} />`.

### The Next page

From the top, in `PageFrame width="reading"`:

1. **`PageHead`** with the title "Next". Its `actions` hold the ranking state, then Rank again (compact, greyed while
   a ranking runs or the press runs). The state keeps today's words, with `role="status"`: "Ranking…", "Ranked
   14:02", "Ranked Sat 6 Dec 14:02" or "Not ranked yet". The time is mono with tabular numerals.
2. **`PageNote`:** "The ideas to start, in order, and the work your repos list that no idea covers yet. One ranking
   fills both."
3. **`AutoModeSwitch`**, labelled "Auto mode", with Settings' description. The page passes it the same `useNext()`
   state the rest of the page reads. "Couldn't save Auto mode: …" shows under it only after a failed Auto mode press
   (`autoError`), and "Couldn't read Auto mode: …" only while no read has answered.
4. **The line**, `role="alert"`: `rankError` after a refused Rank again, such as the 409 while the plan's limit holds,
   else `view.line` (why the last ranking failed or waits). A failed Auto mode press never shows here.
5. **The Rank panel.** Its head says "Rank" and the count ("8 ideas"), mono. One line under it: "Every idea that can
   start, in the order to start it. Home names each project's first one under its heading." Then an `<ol>`
   ("Ideas to start") of every idea of the shown projects. Each row: its place as a mono number, the project's `sm`
   mark and name, the title as a link to the card, the reason, and Start. An idea not ranked yet has no number and
   says "Not ranked yet". After a Start the row leaves, and a line over the list says "“<title>” is in Refine now.
   Open the card", the Ideas page's words. A refused Start shows under its idea, as today. With no idea, the panel
   says "No idea can start now.", or "No idea can start in the projects shown." while the filter hides a project.
6. **The Scan panel.** Its head says "Scan" and the count ("4 suggested"). One line under it: "Work your repos list
   that no idea or card covers yet. Add makes it an idea. Decline drops it for good." Then every suggestion of the
   shown projects, as today's row: project, title, text, "From <source>", Add and Decline. With none, the panel
   stays and says "Nothing to suggest.", or "Nothing to suggest in the projects shown." while the filter hides a
   project.

Before the first read answers, the page shows its head and nothing under the note. A read that fails says "Couldn't
read Next: <reason>" there. Titles wrap and nothing is cut. Nothing on the page is a lamp: it isn't a card's state.

The idea links on the page carry no Home location state, as the Board's tiles don't. So a lane action on a card opened
from Next doesn't send you back to Next or to Home.

At phone width the rows stack: the project line, the title, the reason, then the buttons at 44px. Compact buttons
already take that height below 40rem. The phone shows no filter on the page: it follows the filter set on Home, as
the phone's Board does.

### Home

- `ForYou.tsx` drops `NextList` from both layouts. It still calls `useNext()` and builds `nextByProject`, each
  project's first idea in the ranking, for the headings.
- `PhoneHome` loses its `top` prop and gains `next`, the same map. By project draws `NextIdeaLine` under each
  project's `HomeProjectHeading`, inside a folder too. By status's Projects list stays without it.
- `NextIdeaLine` keeps the column's look and link: "Next:" in quiet words, the title linking to the card with
  `fromHome(...)`, and the reason as the link's `title`. Its CSS moves out of `InProgressColumn.module.css`.

### Settings

`AutoModePanel` keeps its panel, its title "Auto mode" and its place, desktop only. The switch inside it is
`AutoModeSwitch`, labelled "Start the next idea by itself", as today. The panel's own `useNext()` state feeds it, and
its error line reads `autoError`.

### Tests whose behaviour the change reverses

`components/NextList.test.tsx` becomes the page's test. Its tests change as follows:

- **The three fold tests go:** "starts open; its title folds it…", "says why Rank again was refused while folded" and
  "opens folded when this browser kept it folded".
- **The two Show all tests become tests that every row shows.** "shows the first five, and Show all opens the rest",
  for ideas and for suggestions, becomes "shows every idea, with no Show all" and "shows every suggestion, with no Show
  all".
- **"lists each idea with its project…"** finds the page's heading "Next" and the "Ranked" status in the page's head,
  not inside `NextList`.
- **"draws nothing until the first read answers"** becomes "shows only the head until the first read answers".
- **"draws no heading when there's nothing to suggest"** becomes "Scan says there's nothing to suggest".
- **"Decline declines it, and the row leaves with the hive's answer"** expects the row to go and Scan to stay.
- **Four suggestion tests find Scan, not "Suggested from your repos":** "lists each under its heading…", "shows only
  the suggestions of the projects Home shows", "Add adds it, and the row leaves with the hive's answer" and "greys
  both buttons while Add runs…". The `suggestionRows()` helper finds the region "Scan" too.
- **"shows only the ideas of the projects Home shows"** and its suggestions twin test the Projects filter instead.

The other files:

- `pages/ForYou.test.tsx`: "puts Next first, above the entries, once the board has loaded" becomes "Home has no Next
  panel".
- `components/HeaderMenu.test.tsx`: "opens with Board, Usage and the version, then today's links" expects six links on
  a phone: `/board`, `/next`, `/usage`, `/projects`, `/roles` and `/settings`.
- `components/forYou.test.tsx`: "Header nav" › "lists Home then Board, marks the current one, and links the name to
  /" expects three nav links, Home, Board and Next, with the hrefs `/`, `/board` and `/next`. It also checks that Next
  is the current link on `/next`.

### Docs

- `docs/CONCEPT.md`, Next: "Home shows it first …" becomes the Next page: a tab after Board, in ☰ on a phone, its
  Rank and Scan panels, every idea and suggestion with no fold, the Projects filter, and Auto mode's switch. Home's
  headings still name each project's next idea, the phone's By project ones too. Auto mode's bullet names both places.
- `docs/CONCEPT.md`, The Page: Home's bullet loses "Above the entries, **Next** …". A new **Next** bullet follows
  Board. The phone header's ☰ "also holds Board, Next, Usage and the version". The Projects filter narrows the Next
  page too. Settings' Auto mode says the Next page shows the same switch.
- `PRODUCT.md`: Views drops "above the entries, Next: …" from Home and lists Next as a view of its own.
- `docs/architecture/frontend.md`: the Next paragraph describes the page, `AutoModeSwitch` and `NextIdeaLine`, and
  drops `NEXT_SHOWN` and `hive.nextFolded`. Pages adds `/next`.
- `docs/DESIGN-PRINCIPLES.md`: Pages adds Next to the `reading` pages. Phone width: "Board, Next and the version move
  into ☰".
- A changelog entry, `docs/changelog/<date>-next-on-its-own-page.md`, citing `2026-12-12-up-next` and
  `2026-12-12-next-suggests-missing-work`.

## Open questions

- **Q:** Should Next get an icon of its own, drawn from the icon skill's catalogue? **Default:** no. It shares
  `list-ordered` with Plan, and only the phone's ☰ draws it.
- **Q:** Should the Next page show how many ideas the Projects filter hides, as the Board's summary does?
  **Default:** no. The empty line says "in the projects shown", and the header's filter says what is ticked.
- **Q:** Should a card opened from the Next page go back to Next after a lane action? **Default:** no. Only Home's
  entries go back, as CONCEPT says.

## Alternatives considered

- **Keep a short Next on Home, folded by default.** It still pushes the waits down once opened, and the brief asks for
  a Home with only what waits for you.
- **Rank and Scan as two tabs on the page.** Two short lists fit one page, and tabs would hide the suggestions.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk.** The lead builds the code and its tests: the page, `NextList`'s panels,
  `AutoModeSwitch`, `NextIdeaLine`, the header, ☰, the route, Home and `PhoneHome`. These share `useNext()` and the
  rows, so they stay in one context. In parallel, a subagent writes the docs and the changelog entry from this spec's
  Docs section: `docs/CONCEPT.md`, `PRODUCT.md`, `docs/architecture/frontend.md` and `docs/DESIGN-PRINCIPLES.md`.
- **Opus 5.5 lead, Haiku 5.5 for the docs.** The docs transcribe settled decisions. The lead reads their diff against
  CONCEPT.md before Build ends.

## Amendments

- 2026-12-13: Added the `components/forYou.test.tsx` "Header nav" test to the tests the change rewrites. The new Next tab breaks its exact list of two links, and the person kept the edit as built.
