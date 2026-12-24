# One mockup link, with the versions toggled inside it

A mockup with versions now shows one "Open ↗" per version on the card page and on Home. You open two or three tabs to
compare A, B and C, and the Board can't open a mockup at all. This card gives a mockup with versions one link,
"Open the mockup ↗". It opens a new hive page, `/cards/<id>/mockup`: a bar with one tab per version over that version's
page, shown in a frame. A tab switches the version in place, and the address keeps it over a reload. Pick stays on the
card page and Home, one Pick per version's name. A single page, a picked version and a Claude Design link keep today's
link. A Mockup card's tile on the Board gets the same link.

## Outcome

**What you get:**

- One "Open the mockup ↗" link for a mockup with versions, on the card page, on Home and on the card's Board tile.
- A hive page with a bar of tabs, one per version by its name ("A · Slider", "B · Field"), over that version's page. A
  tab, or ← and →, switches the version in the same tab, and each version keeps its place. A reload keeps the version,
  and the link opens the version you showed last.
- Notifications reach you while you look at the mockup, as they do today.
- Pick stays by each version's name on the card page and Home, with no link of its own, and still asks first.
- After a pick, for a single page and for a Claude Design link, the link opens the page as it does today, with no bar.
  The bar and its frame work on a paired phone over Meshnet too.

**How to verify:**

- Open a Mockup card with three versions. Its Mockup panel shows one "Open the mockup ↗" link, the line "Its bar
  switches between the 3 versions. Reload the tab after the designer's changes.", and one row per version with its name
  and Pick. No "Open ↗" shows. Home's entry for the card shows the same link and rows. Checked by: the tester.
- Click the link. A new tab opens at `/cards/<id>/mockup` with tabs "A · …", "B · …" and "C · …" over A's page. Click
  B: B's page shows in the same tab, and the address ends `?version=<B's folder>`. Press →: C shows. Reload: C still
  shows. Close the tab, and click the link again: it opens on C. Checked by: the tester.
- In the viewer, follow a link in A to A's second page. Click B, then A: A still shows its second page. Checked by: the
  tester.
- With the viewer tab open, press Pick on B on the card page, and confirm. The viewer tab drops its bar and shows B's
  page alone. The card page's link now goes to `/api/cards/<id>/mockup/<B's folder>/…` and opens no bar. Checked by:
  the tester.
- On the Board, a Mockup card's tile with a mockup shows "Open the mockup ↗" under its title. A click opens the mockup
  and not the card. A Mockup card with no mockup yet, a tile in another lane and Home's mini tiles show no link.
  Checked by: the tester.
- At 390px width, the viewer's bar is one row: the hive mark and the tabs, which scroll sideways. The card's name is
  gone. Checked by: the tester.
- On a paired phone over Meshnet, open the link from the card page. The bar and A's page load, and a tab switches the
  version. Checked by: you.
- The viewer picks the version from the address, then from this browser's memory, then the first. A folder that is no
  longer a version falls back the same way. Checked by: a test (`pages/MockupView.test.tsx`).
- While the viewer shows, its tab posts `inFront: false`, also while it has the focus. It posts its real state again
  when it unmounts. Checked by: a test (`pages/MockupView.test.tsx`).

## The result

- **What:** The app.
- **Goes to:** The app.
- **Steps outside the repo:** none.

## Key decisions

- **The viewer is a route of the hive's own page** (new). `/cards/:id/mockup`, drawn by `pages/MockupView.tsx`. It
  stands outside `PageFrame` and the header: a bar and a frame fill the window. As an app route it gets the skins, the
  card's live state through `useCardLive`, and the gate's phone key, with no new server code.
- **The viewer tab never counts as in front** (extends). `api/events.ts` gains `setOutOfFront(on)`. While it is on,
  the tab posts `inFront: false`. So "Stay quiet while the hive's page is in front" doesn't silence a notification while
  you compare versions. The viewer has no Home count and no lamp, and today the mockup's tab isn't the hive's page.
- **Each version shows in a frame of its own, kept** (reuses). A version's frame is made when it first shows, and stays,
  hidden, while another shows. So each version keeps its page, scroll and state until a reload, as its own tab does
  today. Each frame's `src` is the version's href from
  `versionLinks()`, which already carries a paired phone's key. The route's sandbox policy stands, and each frame also
  carries `sandbox="allow-scripts allow-forms allow-popups allow-modals"`. The page's policy (`default-src 'self'`)
  already lets the page frame its own origin. So `pagePolicy.ts`, `security.ts` and `routes/api.ts` don't change.
- **Only versions go through the viewer** (extends). `openMockupHref` returns `/cards/<id>/mockup` for versions. A page
  and a link keep today's address, as the brief asks. A new `OpenMockupLink` draws the anchor: target
  `mockup-<cardId>` with no `rel` for the viewer, so a second click finds its tab again, and `_blank` with `noopener`
  for the rest, as today.
- **Which version shows** (new). The address's `?version=<folder>` first, then the version this browser showed last for
  the card, then the first. The memory is `localStorage` `hive.mockupVersion`, a JSON map of card id to folder, as
  `hive.lastChat` is. The viewer writes the shown version to both, the address with `history.replaceState`.
- **The tabs are `ui/Segmented` as a tab list** (extends). `Segmented` takes `role="tablist"`, and
  `Button.module.css` gives `aria-selected="true"` the look `aria-pressed="true"` has. The tabs follow the ARIA tab
  pattern: one tab in the Tab order, and ←, →, Home and End select.
- **The bar is the header's shell** (reuses). It carries `data-shell`, so each skin's header colours apply, Andon
  light's graphite included. It holds `HiveMark`, the tabs, and the card's project mark and title at its end.
- **The Board tile reads `CardSummary.mockup`** (extends). `cardSummary()` adds `mockup: { folder, current }` for a card
  in Mockup only, as `landedAt` is only on a Done card. The Board applies `mockup.updated` to the card's summary.
- **The per-version links go** (diverges). This reverses "each opens in its own tab" from
  `2026-12-16-mockup-versions-to-pick`. Four existing test cases assert the old links and change with this card:
  `MockupPanel.test.tsx` "lists each version with an Open ↗ link into its own named tab" and the `Open ↗` count in
  "greys Pick with the reason…", `ForYouEntry.test.tsx` "lists each version with Open ↗ and Pick…", and
  `mockupLink.test.ts`'s `expect(openMockupHref("c1", versions)).toBeNull()`. Your sign-off is the yes for these edits.

## Goals

- Compare a mockup's versions in one tab, from one link.
- Open a mockup from the Board without opening the card.

## Non-goals

- Pick in the bar.
- The link on Home's mini tiles (`MiniTile`, which the phone's Home uses too), or on tiles outside Mockup.
- A bar for a Claude Design link, a single page or a picked version.
- Pinned comments on a version, and a cap on the number of versions.

## Design

### The link

`components/mockupLink.ts`:

- `openMockupHref(cardId, mockup)` returns `/cards/<id>/mockup` for `kind: "versions"`. Pages and links are as today.
- `openMockupTarget(cardId, mockup)` returns `{ target: "mockup-<cardId>" }` for versions, and
  `{ target: "_blank", rel: "noopener" }` otherwise.
- `versionLinks()` stays. The viewer builds its frames from it.

`components/OpenMockupLink.tsx` draws `<a>` with `OPEN_MOCKUP`, the href and the target, and takes a `className`. It
draws nothing when `openMockupHref` is null. The Mockup panel, Home's `MockupLine` and `CardTile` use it, so the three
links can't drift. `MockupLookBack` keeps its own link, since a card past Mockup has no versions.

The viewer's target needs no `noopener`. The tab is the hive's own page. Its frame runs in an opaque origin with no
`allow-top-navigation`, so it can neither read nor navigate the hive's tab.

### The version rows

`VersionRow` in `components/MockupPanel.tsx` loses its "Open ↗" link. A row is the version's name, then Pick. The
confirm row, the question and the refusal line are as today.

In the Mockup panel, a mockup with versions draws, in order: `OpenMockupLink`, the note "Its bar switches between the N
versions. Reload the tab after the designer's changes.", then `VersionList`. Home's `MockupLine` draws the link in its
`.app` line, then `VersionList`, with no note. A paused card still shows no Pick, and the link still shows.

### The viewer page

`main.tsx` adds `<Route path="/cards/:id/mockup" element={<MockupView />} />` inside the same providers, so `RemoteGate`
has set the phone's key before the page builds a frame's `src`. `MockupView` calls `useCardLive(id)` and reads
`detail.mockup`, `detail.title`, `projectName`, `projectColor` and `projectIcon`. It draws one of:

| The card's mockup | What the page shows |
| --- | --- |
| Versions | The bar, and the shown version's page in a frame under it |
| A page (after a pick, or a reload after one) | The page alone in a frame that fills the window, with no bar. `?version` leaves the address. |
| A link | One line: "This mockup is a Claude Design link:", then the link, opening in a new tab. The page's policy can't frame another site. |
| None | "This card has no mockup yet." |
| The card is gone, or the load fails | "This card is gone.", or the load's error |

The lines sit in the page's ground, in secondary ink, at `--page-gutter`.

The page is a column of `100dvh`: the bar at the header's height, and the frame fills the rest with no border. The
document's title is "<version name> · <card title> · Claude Hive".

**The frames.** Each version gets its own frame the first time it shows, keyed by its folder and page. A frame stays
in the page after you switch away, with `hidden`. A tab press shows another frame and changes no frame's `src`, so it
adds no history entry, and Back leaves the bar and the address in step. Each frame has `role="tabpanel"`,
`aria-labelledby` its tab, and the version's name as its `title`. A reload starts with one frame again. A version that
leaves the list takes its frame with it. A version whose page changes gets a new frame.

**Notifications.** `MockupView` calls `setOutOfFront(true)` from `api/events.ts` when it mounts, and
`setOutOfFront(false)` when it unmounts. While it is on, `inFront()` returns false, and each change posts the presence
at once. So the server never counts the viewer's tab as in front, and `deliver()` in
`packages/backend/src/notifications/index.ts` and the phones' check notify as they do today. The hive's own tab still
counts as in front when it is.

**The bar.** A `header` with `data-shell`, one row that never wraps, at the header's padding:

- `HiveMark`, with the title "Claude Hive". It is no link: Home is in the hive's own tab.
- The tabs: `Segmented` with `role="tablist"` and the label "Versions". Each tab is a compact `Button` with
  `role="tab"`, `aria-selected`, `aria-controls` the frame, and the version's name. It shrinks no name: with too many
  for the width, the tab list scrolls sideways in one row with no scrollbar, and the selected tab scrolls into view.
- The card at the row's end, in secondary ink at `--text-sm`: the project's mark (`sm`), then "<project> · <title>",
  cut with an ellipsis. It takes only the room the tabs leave, so it gives way first. Below 60rem the project's name
  drops. Below 40rem the card drops, and the bar keeps the mark and the tabs at `--page-gutter-phone`.

No tab is a lamp, and nothing in the bar is filled: the selected tab has the selected look (`--color-selected-bg`, ink at
600), which the shell's tokens turn to the shell's.

**Keys.** The selected tab is the only tab in the Tab order. ← and → select the previous and the next version, round the
ends, and Home and End the first and the last. Each moves the focus with the selection. Tab leaves the tab list for the
frame.

**Which version shows.** `components/lastVersion.ts` holds `rememberVersion(cardId, folder)` and
`lastVersion(cardId)`, on `localStorage` `hive.mockupVersion`, a JSON map of card id to folder. A missing or broken
value reads as none, and a storage that refuses keeps nothing. Stale entries aren't pruned. On each draw with versions,
the shown version is the first of these that names a current version's folder:

1. `?version=` in the address.
2. `lastVersion(cardId)`.
3. The first version.

The page then writes the shown folder to the address with `history.replaceState`, and to `rememberVersion`. A tab press
does the same. So a reload keeps the version, and the link, which carries no `?version`, opens the one you showed last.

**Live.** `useCardLive` applies `mockup.updated`. A new set of versions keeps the shown one while its folder is still a
version, and else falls back as above. A pick on the card page or Home makes `current` a page, and the bar goes. No
frame reloads on an event: a designer's edit to a file sends no event. The panel's note says to reload.

### The Board tile

`CardSummary` in `packages/shared/src/index.ts` gains `mockup?: Pick<MockupInfo, "folder" | "current"> | null`.
`cardSummary()` in `packages/backend/src/hive.ts` sets it from `c.mockup` for a card in Mockup only, and leaves it out
elsewhere. `pages/Board.tsx`'s event handler adds `mockup.updated`: it sets that card's `mockup` to the event's `folder`
and `current`.

`CardTile` draws `OpenMockupLink` under the title, before the meta row, for a card in Mockup whose `mockup.current` is
set. It shows By lane, By project, in Compact and at every width, since it is one tile. The link is `--color-link` at
`--text-sm`, semibold, with no underline until you hover it. `openFromTile` already skips a click on an `a`, so the
link never opens the card.

### On a paired phone

Nothing new on the server. The guard lets `/cards/<id>/mockup` through as the page's own file. The frame reads
`/api/m/<key>/cards/<id>/mockup/…`, as today's link does, and the keyed route needs no cookie. The phone's Home entries
draw the same `MockupLine`, so they get the one link too.

### The docs

- **`docs/CONCEPT.md`:** the Mockup row says one link opens every version, with a tab for each, and Pick by each
  version's name. The Mockups section's first bullet adds that a Mockup card's Board tile links to the mockup too.
- **`docs/concept/the-page.md`:** the Board's bullet gains the Mockup tile's link. Home's sentence on the Mockup entry
  says a mockup with versions has one link, then a Pick per version. A new bullet describes the mockup's page and its
  bar, and says that its tab never counts as the hive's page in front.
- **`docs/DESIGN-PRINCIPLES.md`:** Pages' "One frame" names the mockup's page as a fourth page outside `PageFrame`, with
  the header's shell as its bar.
- **`docs/architecture/frontend.md`:** a paragraph on `MockupView`, its kept frames, `setOutOfFront`, `lastVersion.ts`
  and `CardSummary.mockup`.
- **`docs/changelog/2026-12-24-one-mockup-link-with-a-tab-per-version.md`:** this change's entry. It cites
  `2026-12-16-mockup-versions-to-pick`.

`loadedDocs.test.ts` counts the loaded docs. If these lines pass the 140,000 limit, the developer asks which section
moves, as `CLAUDE.md` says.

## Open questions

- **Q:** Should the frame reload when `mockup.updated` arrives? **Default:** no. A designer's edit to a file sends no
  event, so a reload on the event would help only now and then. The panel's note says to reload.
- **Q:** Should a Compact Board tile show the link? **Default:** yes. It is one line of text, and it is the reason to
  open the tile.
- **Q:** Should the bar's hive mark link to Home? **Default:** no. The viewer is a tab of its own, and Home is in the
  hive's tab.

## Alternatives considered

- **A wrapper page the server builds per card.** No skins, no live update, and a second place that builds the phone's
  key path. Rejected: an app route gets all three for free.
- **A switcher the designer builds into each mockup.** Every designer turn would rebuild it, and the hive couldn't rely on
  it. Rejected.
- **Every mockup through the viewer.** One address for all kinds, but a single page would no longer open "as today", and a
  Claude Design link can't be framed. Rejected.
- **Home's count in the bar, with the tab in front.** Notifications would stay quiet while you compare. Rejected: you
  chose to have them arrive.
- **The viewer counts as the hive's page in front.** No notification would arrive while you compare versions. Rejected.
- **One frame, made new at each tab press.** Each press starts the version at its first page, as the mockup did.
  Rejected: you lose your place in a version, which its own tab keeps today.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead builds the `(new)` viewer: `pages/MockupView.tsx` and its CSS module
  and test, the route in `main.tsx`, `lastVersion.ts`, `setOutOfFront` in `api/events.ts`, the `Segmented` tab list,
  and `mockupLink.ts` with `OpenMockupLink`. It then moves the Mockup panel's and Home's rows to it, with the four test edits.
- **In parallel, once `OpenMockupLink` exists:** one subagent builds the Board tile end to end (`CardSummary.mockup`,
  `cardSummary()`, `Board.tsx`'s `mockup.updated`, `CardTile`). Another writes the docs and the changelog entry.
- **Opus 5.5 lead, Sonnet 5.5 for both chunks.** The viewer's version logic and frame carry the design risk. The tile
  follows a settled helper, and the docs follow this spec.
