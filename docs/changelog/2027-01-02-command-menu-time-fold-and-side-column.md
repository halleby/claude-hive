# A command menu on Ctrl+K, History's time folded, and a side column in wide windows

Ctrl+K opens a command menu on every page: type a few letters to jump to a card, a project's chat or ideas, or a page,
or to run an action. History's "Where the time went" is a fold with its totals on one line, so the visits come first.
In a window with the room, Settings, Usage and Projects put panels they already have in a side column, and the Bin
sets its cards two to a row.

## Detail
- **Why:** the three things the desktop audit (`2027-01-02-desktop-pages-after-the-audit`) left for the owner's call.
  The owner took all three.
- **The command menu** (`components/CommandMenu.tsx`, `commandMenuRows.ts`, `commandMenuStore.ts`) reads `api.board()`
  on each open and keeps that answer while it is open; nothing in it updates live. It searches every project, whatever
  the Projects filter shows. With an empty field it lists the cards that need you, then the pages and the actions.
  Pause and Resume rows show only when the first word starts "pause" or "resume", so a card's name never offers to
  pause it by accident. A queued or landing card has no Pause row: its own page asks first.
- **Its rows are ranked:** every word must be found; a label the words start comes first, then a label one of whose
  words they start, then the rest; among equals, cards that need you or have stopped, then cards in progress, ideas,
  and landed cards. At most 30 cards show, with a line saying how many more match.
- **Actions lead the list once the first word is three letters of "pause" or "resume":** a paused card's own state
  word matches "pause" too, and Enter should run the action then. Before that the cards lead.
- **The pure part is `commandMenuRows.ts`, not `commandMenu.ts`:** on Windows' case-blind file system that name
  resolves as `CommandMenu.tsx` and the type check fails.
- **The page behind the menu still scrolls with the wheel:** it has no scroll lock.
- **The cursor stays in the menu's field:** a `focusin` outside the dialog gives it back. The project mark's picker
  and Waits for's list take Esc in the capture phase, before the menu, and focus their own button as they close;
  without this the menu stayed open with no key reaching it.
- **Enter waits for the cards** while they are being read and only "New idea: “…”" is highlighted: the words may
  name a card. A click on the row, and Enter once the cards are read or couldn't be, still make the idea.
- **The mockup's page has no New idea and no Restart and update rows:** it has no header, which draws both, and New
  idea would stay open unseen and show on the next page. `useMatch` on its route decides.
- **Needs you is cut at eight,** with a line that says how many cards need you when there are more.
- **Its way in without the key** is a "Jump to…" button with the key's hint, under New idea in the rail and in the top
  bar. A phone has none: its header row has no room. The top bar has none in a window of 79rem or narrower either,
  where the button put the bar on two rows; the key still opens the menu there.
- **Existing checks changed, with the owner's yes (none removed or loosened):** in `pages/History.test.tsx`, the
  checks of "Where the time went" open the fold by its button before they read its table, and the check that a card
  without times draws no panel looks for that button.
- **The side column** (`PageColumns` in `components/PageFrame.tsx`, `components/sideColumn.ts`): `useSideColumn()` is
  true where `body`'s content box, which is the page beside the rail, has 86.5rem: the reading column, the gap, the
  side column (`--page-side-width`, 22rem) and two gutters. It follows a `ResizeObserver` on `body`, so it follows the
  window and the rail's width as you drag it. At 1440px that is Top bar; Rail and Workbench get it from about 1660px.
- **The page's own panels keep their state when the side column comes or goes:** a page hands `PageColumns` `null`
  where there is no room, and its panels stand in the same two boxes with a side and without one. Returning them
  bare without a side made React mount them again at each flip, so a rulebook you were editing on Projects lost its
  text when you resized the window, dragged the rail's edge or picked another Layout. The hook measures in a layout
  effect, before the first paint: on a first load the rail isn't in the page at the first render, so the first
  answer counts the rail's width as the page's.
- **A page decides what stands there,** and leaves it out of its own column, so each panel is drawn once. Settings:
  Role prompts, Stats and Bin as rows, and Auto mode. Usage: What's contributing. Projects: the Add project form in a
  panel, with what it says back under it. No page gets new content for it.
- **The Bin has no second panel,** so its list and its head take both columns and the cards stand two to a row
  (`data-both-columns`). Rejected: moving Empty the bin into a side panel, since every other page keeps its own button
  at the end of the title's row.
- **Rejected for the side column:** a media query on the window's width, which doesn't know the rail or its dragged
  width; a container query, since the page has to leave the panel out of one place and draw it in the other, which
  CSS can't do without drawing it twice; and centring the reading column again, which gives up the one left edge of
  `2027-01-01-three-desktop-layouts`.
- **The fold** is `ui/FoldPanel` with the key `history:time`: closed until you open it, then open in this browser,
  as a card's folds are. Its line is the card's total time, Claude's and yours.
- **Looked at in a browser on test data:** the menu in Rail, Top bar dark, Workbench and at phone width (the key, the
  button, a jump, Pause, Esc), Settings, Usage, Projects, the Bin and History at 1440px. Not looked at: the menu's
  line for a failed read of the cards, a Pause that is refused, and Restart and update's row, which the test hive
  doesn't offer.
- **A narrower window, a phone and the tests' jsdom see no side column:** where nothing can be measured
  `useSideColumn()` is false, and the pages are as they were.
