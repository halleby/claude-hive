# Home entries start collapsed, one row each

Every Home entry now starts as one row: title, track and tag, age, one line of what it wants, and its main action. A click on the row or its toggle opens the entry to its full content, as before. Home keeps the open set in memory only, so every new visit starts collapsed. Built to `docs/specs/2026-12-04-collapsed-entries-on-home.md`.

## Detail
- Rejected: `<details>` and `<summary>`. A summary can't hold the title link and the main action button. The toggle is its own button, with `aria-expanded` and `aria-controls`.
- Rejected: open state inside each entry. The phone's By status and By project switch, and a resize across 40rem, remount the entries and would close them.
- Rejected: rendering the body only while open. A stray click on the head would drop a picked answer or typed words. The body stays mounted with `hidden`.
- Rejected: two lines in Comfortable. The person kept the two-line layout for Compact and chose the full-width line for Comfortable.
- The open set is `useOpenEntries(ids)` in `packages/frontend/src/components/openEntries.ts`. Ids that leave the list drop out, so a card that returns arrives collapsed. Nothing goes to `localStorage` or the server.
- `mainAction(item)` in `packages/frontend/src/components/ForYouEntry.tsx` picks the row's button from the `primary` and `enabled` flags set by `laneActions`. A question, a permission or a stuck card gets no button.
- Compact's open row keeps the actions row in the head's right column. `ForYouEntry` places it from `useDensity()` and `usePhoneWidth()`.
- New token `--entry-track-width-collapsed: 176px` in `tokens.css`. No skin redefines it.
- `ConfirmRow` and `LandConfirm` take an optional `takeFocus`. The head passes it, so focus moves into a confirm group. The body's own buttons don't pass it.
- The Leaves out line moved into the head. The body no longer draws it.
- `cardStateMarks.test.tsx`: the Compact row test's three assertions were rewritten, as the spec approved. Other Home tests open the entry first.
- Five more Home tests changed with the person's approval during Build: three in `ForYouEntry.test.tsx` and one in `pages/ForYou.test.tsx` leave the toggle out of their button lists (`aria-expanded`), and "opens nothing from the tag…" clicks the tag twice, since the tag now sits in the head. No expected value changed.
- Known gap: a resize across 40rem swaps the desktop list for the phone's and remounts the entries. The open set survives, but an entry's own state doesn't: an open confirm row or Land on main panel closes, and words typed into a question are lost. A full-page Playwright screenshot triggers it too.
- `/api/for-you` didn't change.
