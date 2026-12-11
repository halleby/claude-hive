# The page lines up: the design check's first round

The design check's ten largest faults are fixed, on the desktop and on a phone. The card's buttons are one row with
the main one first, pinned to the bottom of the screen on a phone. A question in Plan, Build and Check sits across the
wide column. Home's and the Board's buttons are outlined, so the amber lamp is what stands out, and the lamp is the
same amber in every skin. Every page shares one frame, and the Board fits the window.
What is left is in `docs/design-check-2026-12-10.md`.

## Detail
- **Four rules changed, by the person's pick:** the phone's buttons at the bottom with Pause in ☰; a question in a
  hands-off lane in the wide column; one filled button at a time; one amber in every skin. They replace the sticky-less
  bar and the lead on a phone, the question in the side column's chat, Home's filled main actions, and Fluent calm's,
  Swiss precision's and Hyperlegible's rust lamps.
- **The lane bar's order is drawn, not decided:** `barOrder()` in `components/LaneBar.tsx` puts the main action first
  and Pause last. `LANE_ACTIONS` keeps its order, which Home's entries read too.
- **The phone's pinned buttons ignore a press for 700 ms after they change** (`useJustChanged`): Stop gave way to
  Accept & land on main in the same spot when a turn ended, and that lands with no question.
- **Stop is never behind More on a phone.** While a turn runs it is the pinned button, since the others wait for it.
- **The phone's dock steps aside while a text field has focus** (`:has(textarea:focus)`), so the keyboard never has a
  button row on top of it. On a narrow desktop window it hides in the same way.
- **An option and its description are said once** (`PendingCard`): the button, with its words beside it, and on a phone
  in it. The separate list repeated every option's name.
- **Try it's worktree fold** (`WorktreeFold`, key `tryit:worktree`) holds the folder, the commands, a running app's
  output, "Shared with your checkout" and Prepare it again. A stopped app's output stays on top, since it says why.
  "Shared with your checkout" is no longer amber: nothing in it waits for you.
- **Fail on a phone leaves you where you are.** The feedback box is screens below the guide, and the line goes in
  either way, as "In your feedback" under the bullet says.
- **One page frame** (`components/PageFrame.tsx`, `ui/PanelHead.tsx`) replaces nine pages' own gutters, titles and panel
  heads. Ideas, Projects, Settings and Usage are one 60rem column; a page's stylesheet sets no width. New chat moved from
  the chat list to the page's head, and below 60rem the chat list is one closed row.
- **On a stacked page a list and its item are two screens** (History, Sessions, Role prompts): tapping an item showed
  nothing before, since it opened under the list. `useTopOnPick` starts the item at the top, and going back doesn't move.
- **Home's main action keeps its place when an entry opens.** Compact's own place for it (the head's right column) is
  gone, since every density now works that way. While its question is open in the entry, the button is greyed.
- **Home's In progress column is 26rem (416px),** from 456px. The longest heading still keeps its buttons on one line in
  every skin (`2026-12-06-wider-in-progress-column`): 22rem broke that in Swiss precision.
- **The Board By lane scrolls in its own box** with the lane and project names sticky. The lanes share the width, 120px
  or more, which fits ten at 1440px; below that it scrolls sideways under the project names. It replaces the fixed
  210px lanes, and Compact's own columns (`2026-11-28-compact-by-lane`).
- **On a phone By lane stacks** (`components/LaneSections.tsx`). A card can't be dragged there; Start moves an idea.
- **Tokens and Where the time went are rows on a narrow page,** since their tables were cut off at 840px and 451px.
- **Esc, Enter and focus are unchanged,** and so is the DOM order: lead, bar, chat, work.
