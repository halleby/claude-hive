# One focus per lane on the card page

Each lane of the card page now has one focus, and the rest goes quiet or folds. Plan, Build, Check, Try it, Ship and
Done give the chat a 24rem side column and the work the rest. Ideas, Refine, Mockup and Spec keep the even split.
Lane actions show once, in the lane bar, at every width. Below 60rem the page stacks and the chat is one closed row.
Spec: `docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md`.

## Detail
- **Revisits `2026-11-27-card-page-even-columns`:** the even split now holds only for the talk lanes. The hands-off
  lanes use `data-layout="side"`, `minmax(0, var(--card-side-column)) minmax(0, 1fr)`.
- **Diverges from `2026-11-30-card-page-two-columns`:** its lane actions next to Send, next to Send back and beside
  Stop are gone. The bar holds them once. Try it keeps one plain Send back under its feedback box, and the bar leaves
  out Send back. Accept is the bar's main button on the card page only.
- **Folds** keep their open state in `localStorage` key `hive.openFolds`, a list of `<lane>:<panel>` keys, for every
  card. A fold shows only where its panel showed before. Look-backs have no folds and keep the even split.
- **The side column's chat** sets a session's messages at `--text-base`, with no box. This departs from "chat is set at
  `--text-read`" in that column only.
- **Every chat** shows a speaker's name once per run and clamps a Hive note to two lines.
- **Rejected: the mockup's CSS `order` trick.** The DOM is in reading order (lead, bar, chat, work), so Tab follows
  reading, and the grid areas place it.
- **Rejected: folds as `<details>`.** The open state must be controlled to be stored, and a button head matches
  Home's folds.
- **Rejected: Accept primary in shared `PRIMARY`.** `TryItView` marks it on its own list instead, so Home's Try it
  entry is unchanged.
- **A stopped card's way on is lit** on the card page: the newest error line's first action on offer is the bar's
  only primary button, as the mockup draws it, since the line has no buttons of its own. Home keeps shared `PRIMARY`.
  Added after the finish review.
- **The closed chat row** shows the session's last words, else the chat's newest message (Try it's chat holds only
  Hive notes), and "No messages yet" only with no message at all. The spec said "No messages yet" whenever no session
  spoke; the finish review found that read "2 messages · No messages yet".
- **The stacked lead is the question card alone while one waits.** An error line behind it, such as a review cut off
  by a restart, stays at the closed chat's end, so the question is always the first thing under the lane track. Check
  round 1 found the lead drawing the error line first.
- **Known gap:** Esc still stops a reply while the stacked chat row is closed.
- **Known gap:** crossing 60rem, or opening or closing the chat row, remounts the question card, so unsent picks clear.
- **What the visual walk didn't cover:**
  - It ran on the built page with fixtures through Playwright's routing, no backend: no live events, so no streaming
    text, no activity line other than "Thinking…", and no question or error arriving while a chat row is open.
  - Ideas has no mockup, and was checked by eye against the old layout's rules, not against a shot of main's page.
  - The other skins and Dark were shot for each lane's main state only; the other states only in Andon Light.
  - No real phone and no touch: 390 wide is a desktop Chrome window. Keyboard and screen reader order were checked
    in the unit tests only.
  - The usage meter, Home's count and the size chip's figures were not stubbed.
