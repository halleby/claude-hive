# Collapsed entries on Home

Home draws every entry fully open today: the question card with its options, What you get, the idea's text and every
lane action. With several cards waiting, the list is long, and you can't see at a glance what waits for you. This card
makes every Home entry start collapsed, as a short row: project · title, the coupon track and its tag, the age, one
line of what the entry wants, and its main action when it has one. A toggle before the title, or a click anywhere on
the row, opens the entry to exactly what it shows today. The Home page holds which entries are open, in memory only:
they stay open through live updates, and every new visit starts collapsed. Only the frontend changes:
`/api/for-you` sends the same fields.

## Outcome

**What you get:**

- **Home opens with every entry collapsed:** three lines in Comfortable, two in Compact, and one stacked column on a
  phone. A row shows project · title, the track and tag ("Spec · sign off"), the age, and what the entry wants, cut
  to one line.
- **The main action on the row:** Start, Good, Keep, Sign off, Land on main or Accept, while it's enabled. A question,
  a permission or a stuck card shows no button. Land on main, and an action whose session says it's waiting, open the
  entry to their confirm row. A Refine row whose route leaves lanes out shows its "Leaves out Plan and Try it." line
  next to Good.
- **One toggle per entry:** a click on the row or on its chevron, or Enter or Space on the chevron, opens the entry to
  today's content, and the same control closes it. Many entries can be open at once.
- **Open entries stay open while you stay on Home.** A new entry arrives collapsed, and a new visit to Home starts
  with all entries collapsed.

**How to verify:**

- With a Spec card ready to sign off, a card with a question and a Try it card waiting, open Home. You see three
  collapsed rows. The Spec row shows Sign off, the Try it row shows Accept, and the question row shows no button.
- Click the question row anywhere but its title: the question opens with its options. Click the chevron: the entry
  closes. Tab to the chevron and press Space: it opens again, and a screen reader says "expanded".
- On a Refine card whose route leaves out Plan, the collapsed row says "Leaves out Plan." after its tag, next to its
  Good.
- Press Land on main on a collapsed Ship row. The entry opens to the Land on main panel, and nothing lands until you
  press its Land on main button.
- Open two entries, then let another card join Home. Both stay open, and the new entry is collapsed. Go to the Board
  and back: every entry is collapsed.
- Repeat the first check in Compact, in Dark, in each skin and at phone width, By status and By project.

## Key decisions

- **The Home page owns which entries are open** (new). `ForYou` holds a set of open card ids, in memory, and hands
  each entry its `open` and `onOpenChange`, through `PhoneHome` on a phone. Ids that leave the list are dropped, so a
  card that comes back arrives collapsed. Nothing goes to `localStorage` or the server. The set outlives live updates,
  the phone's By status / By project switch and a resize across 40rem, and dies when you leave Home.
- **A toggle button, not `<details>`** (diverges). The card page's folds (`Rounds`, `SpecView`, `BuildView`) are
  `<details>` with a `<summary>`. An entry's head holds the title link and the main action, which can't sit inside a
  `<summary>`. So the toggle is its own `<button>` with `aria-expanded` and `aria-controls`, before the title. It
  reuses the folds' drawn chevron (`--fold-chevron-size`, `--tick-line`).
- **The main action is a pure rule over the entry's actions** (new). `mainAction(item)` in `ForYouEntry.tsx`
  reads the `primary` and `enabled` that `laneActions` already sets. It picks no action for a question, a permission
  or a stuck card. Otherwise it picks the first enabled primary action, or else Try it's enabled Accept.
- **The leaves-out line moves into the head** (extends). A Refine entry whose route leaves a lane out shows "Leaves
  out Plan and Try it." after its tag, collapsed and open. So Good on the row is never pressed blind, as CONCEPT.md's
  Size and route asks. The body no longer draws the line, so it shows once.
- **The row's button presses as the body's buttons do** (extends). It calls the entry's existing `press()`. Land on
  main and a `confirm` action open the entry and show today's `LandConfirm` or `ConfirmRow` there, and focus moves
  into that group. A call that fails opens the entry, so its error line shows where it shows today.
- **The body stays mounted while closed** (new). It's hidden with the `hidden` attribute, so a picked answer or words
  typed into a question survive a close and reopen. Closing an entry cancels its open confirm row or Land on main
  panel, as Cancel does, since both listen for Escape on `window`.
- **The row's line is `item.text`, plain** (reuses). It's one line, cut with an ellipsis, with the whole text in its
  tooltip. For a question it is the server's `questionLine()` ("…(and 2 more)"), as notifications show it. Markdown
  isn't rendered on the row.
- **The layout per density lives in `ForYouEntry.module.css`** (extends). The person picked the mockup's two layouts:
  three lines in Comfortable, two in Compact. One new size token, `--entry-track-width-collapsed: 176px`, narrows the
  track on a Compact or phone row. The open entry keeps today's layout.

## Goals

- Show every waiting card as one scannable row, so you can pick the next one without scrolling past open forms.
- Keep the quick path for entries you only need to move on: the main action stays on the row.
- Keep the open entry exactly as it is today.

## Non-goals

- The Board's tiles and the In progress column's mini tiles.
- Any change to what an open entry shows.
- Expand all or Collapse all.
- Remembering open entries across visits or reloads.
- Server changes: `/api/for-you` sends the same fields.

## Design

### The entry's parts

`ForYouEntry` becomes three parts in one `<article>`: the toggle, the head and the body.

- **The head** is what a collapsed entry shows, and the top of an open one. It holds today's `.top` (the project on a
  phone, the state icon, the dot, project · title with the title link), the age, today's `.where` (the track, none for
  an idea, the tag, and a Refine entry's leaves-out line), the line, and the main action. Every card-state mark (rail, icon, dot, tag pill) sits in the
  head, so each Card state draws as today in both states.
- **The line** is `item.text` in secondary ink at `--text-md`, `white-space: nowrap` with `text-overflow: ellipsis`,
  and `title` set to the whole text. It hides while the entry is open, since the body shows the text or the question.
- **The body** is everything else today's entry draws, unchanged and in today's order: the text or `PendingCard`,
  `AppLine`, the run-once line, `MockupLine`, `WhatYouGet`, `TheIdea`, the error line, then
  `LandConfirm` or the actions row with `ConfirmRow` and the reasons. It is `<div id={bodyId} hidden={!open}>`, with
  `bodyId` from `useId()`. `.body[hidden] { display: none }` keeps `display: flex` from showing it.

### The toggle

- **A 24px button** (`--control-height-sm`) in the entry's first grid column, centred on the head's first line, so
  every line of the head starts under the title. It has `aria-expanded`, `aria-controls={bodyId}`,
  `aria-label="Details for “<title>”"`, and the tooltip "Open this entry" or "Close this entry".
- **The chevron** is the folds' `::before` drawing in muted ink: it points right while closed and down while open. It
  turns without a transition, as the folds' chevrons do, so reduced motion needs nothing.
- **A click on the head** toggles the entry too. It doesn't when the click comes from inside `a`, `button`, `input`,
  `textarea`, `select` or `label`, or when the selection holds text. The head has `cursor: pointer` and no role: the
  toggle is the control for keyboards and screen readers.
- **Under the pointer,** a closed entry's edge turns `--color-border-strong`, as a mini tile's does, and the toggle
  takes its hover look (hairline, `--color-surface-muted`) while the pointer is anywhere on the head.

### The main action

| Entry | The collapsed row's button |
| --- | --- |
| Ideas · ready | Start |
| Refine, ready or your turn | The primary Good: the recommended one when the card has a route. The row also shows the leaves-out line |
| Mockup | Good · keep in docs/mockups, once the designer has named a mockup |
| Spec · sign off | Sign off |
| Spec, your turn or review again | None: Sign off is greyed |
| Try it | Accept, unless it's greyed |
| Ship · land on main | Land on main |
| Question, permission, stuck, or nothing running | None |

- **The row shows no greyed button.** A disabled main action is left off the row, and its reason shows in the open
  entry, as today.
- **Pressing it** runs `press(action)`. Land on main calls `onOpenChange(true)` and sets `confirming`, so
  `LandConfirm` shows in the body. An action with `confirm` calls `onOpenChange(true)` and sets `asking`, so
  `ConfirmRow` shows. Any other action runs its call while the button is disabled. On success Home reloads and the card
  leaves the list. On failure the entry opens with its error line.
- **Focus follows the confirm.** `ConfirmRow` and `LandConfirm` take an optional `takeFocus` prop. With it, their group
  gets `tabIndex={-1}` and takes focus when it appears, so a second Enter presses nothing. The head passes it, and the
  body's own buttons don't, so the open entry behaves as today.
- **While the entry is open,** the head shows no main action: the actions row has it.

### Which entries are open

A new hook, `useOpenEntries(ids)` in `components/openEntries.ts`, holds a `Set<string>` in `useState` and returns
`isOpen(id)` and `setOpen(id, open)`. An effect drops ids that are no longer in `ids`. `ForYou` calls it with the
card ids of `items` and passes `open` and `onOpenChange` to each `ForYouEntry`. It passes the hook's result to
`PhoneHome` as a new prop, which hands the same two props to the entries in By status and By project. Both props are
required on `ForYouEntry`, so no entry can lose its state by accident.

The entry is keyed by card id, as today. An entry whose kind changes on a live update, for example a second question,
keeps its open state.

### Layouts

- **Comfortable, desktop: three lines.** The head is a grid of `minmax(0, 1fr)` and `fit-content(50%)`. Row 1 is the
  title, with the age at the right edge, so ages line up down the list. Row 2 is the track and tag, with the main
  action under the age. Row 3 is the line across both columns. The track keeps today's width when the entry opens.
- **Compact, desktop: two lines.** Row 1 is the title and the age. Row 2 is the track at
  `--entry-track-width-collapsed`, the tag, then the line in the rest of the row, and the main action on the right.
  Entries join into one list with hairlines, as today. Open, the track goes back to today's width, and the actions
  row sits in the head's right column, where today's Compact row puts it. The entry reads `useDensity()` and
  `usePhoneWidth()` to place it.
- **Phone, both densities: one column.** The project and the age, then the title, then the track at
  `--entry-track-width-collapsed` and the tag on one row, then the line, then the main action on its own row, at the
  phone's 44px button height. The toggle centres on the project line. Open, the track takes the full width and the tag
  sits under it, as today. In By project the project line holds only the age, as today.
- **The leaves-out line** sits after the tag on the track's row, in every layout, in today's muted `.appLine` type.
  On a narrow row it wraps under the track and the tag. In Compact the one line follows it.
- **The new token** `--entry-track-width-collapsed: 176px` goes in `tokens.css` beside `--mini-track-max-width-wide`.
  No skin redefines it.

### Docs

- **CONCEPT.md, The Page, Home:** each entry starts collapsed, as one row with the title, the track and tag, the age,
  one line of what it wants and its main action. A Refine row keeps its "Leaves out …" line next to Good. A click on
  the row or its toggle opens it to the rest. Entries stay open while you stay on Home, and a new visit starts
  collapsed.
- **PRODUCT.md:** Home's view line says the entries start collapsed.
- **DESIGN-PRINCIPLES.md, Phone width:** after "Targets are 44px", one exception: a Home entry's toggle stays 24px,
  because the whole head is the tap target.
- **Changelog:** `docs/changelog/2026-12-04-collapsed-home-entries.md`.

### An existing test the person approved rewriting

`cardStateMarks.test.tsx`, "makes a Home entry a row in Compact, with the actions beside the title and track, and a
card again on a phone", checks three rules that the new structure removes: Compact's `.entry` is a grid,
`.entry > .actions` sits in grid column 2, and the entry is flex on a phone. The person approved rewriting its three
assertions to the new structure: the head's grid in Compact, the actions in the head's right column, and one column on
a phone. No behaviour assertion is weakened.

## Open questions

- **Q:** Other existing Home tests read an open entry's content: in `ForYouEntry.test.tsx`, `PhoneHome.test.tsx`,
  `ForYou.test.tsx`, `LandConfirm.test.tsx` and `cardStateMarks.test.tsx`. Can the build edit them to render the entry
  open, or to open it first, and pass the new required props? **Default:** yes. No assertion changes, except the
  Compact row test above. If another must change, the developer asks with a picker first.
- **Q:** On a phone the toggle is 24px, below the phone's 44px targets. Should it grow? **Default:** no. The whole head
  is the tap target, and a 44px toggle would push the title right.
- **Q:** Should Escape close an open entry? **Default:** no. Escape keeps its job on the confirm rows and the Land on
  main panel.

## Alternatives considered

- **`<details>` and `<summary>`, as the card page's folds.** A `<summary>` can't hold the title link and the main
  action button.
- **Open state inside each entry.** Simpler, but the phone's By status / By project switch and a resize across 40rem
  remount the entries, which closes them while you're still on Home.
- **Render the body only while open.** A stray click on the head would drop a picked answer or typed words.
- **Two lines in Comfortable too (the mockup's A).** The person kept A for Compact and picked B for Comfortable, where
  the line gets the full width.
- **Hide the leaves-out risk another way.** No Good on such a Refine row, a Good that opens the entry first, or
  rewording CONCEPT.md so Good on Home may be blind: the person chose to show the line on the row instead.
- **Keep the Compact row test as it stands.** Asking during Build, or keeping `.entry > .actions` a direct child:
  the person approved the rewrite in the spec instead.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead builds the head, toggle and body in `ForYouEntry.tsx` and its CSS
  module, `mainAction`, `useOpenEntries`, the wiring in `ForYou.tsx` and `PhoneHome.tsx`, `takeFocus` on
  `ConfirmRow` and `LandConfirm`, the token and the new tests, then checks the look in a browser. Once the props and
  the toggle's name are settled, two chunks run in parallel. One edits the existing tests named in Open questions to
  open the entry first, and rewrites the approved Compact row test. The other writes CONCEPT.md, PRODUCT.md,
  DESIGN-PRINCIPLES.md and the changelog entry.
- **Opus 5.5 lead, Sonnet 5.5 for the tests, Haiku 5.5 for the docs.** The layout and focus work need judgment. The
  test edits are mechanical, but must not weaken an assertion. The docs follow the Design's words.
