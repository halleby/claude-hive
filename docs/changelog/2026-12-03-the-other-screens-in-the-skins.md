# Nine defects from the sweep of the other screens are fixed

A sweep of the page in the four skins (light and dark, at 1440 and 390 px) found nine defects. They are fixed.
The header no longer wraps when the update notice or the usage-limit line shows: the version then leaves the header and
shows in ☰, as it already does on a phone.

## Detail
- **A1, Andon Light header popovers:** `Header.module.css` `.header` now sets `color: var(--color-text)`. Children that
  set no colour inherited the page's ink (1.23:1 on graphite); they now measure 9.08:1.
- **A2, the header wraps at 1440:** `.nav` is `flex: none; flex-wrap: nowrap`, and the header's controls don't shrink
  (below). The owner decided: when the header is short of room, the version shows in ☰ and not in the
  header, never both. "Short of room" is `useHeaderCrowded()` (`components/headerCrowded.ts`): the update notice
  (`controlLine` is not null) or the usage-limit line shows. `Header` sets `data-crowded` and CSS hides its `.version`;
  `HeaderMenu` renders the version in the list on a desktop only while crowded. The header's version stays in the DOM,
  so `Header.test.tsx` still finds it. Verified at 1440 in all four skins, light and dark, in four states (normal,
  update notice, limit line, both): the header is one 41 px row and no text wraps. Rejected: a width breakpoint. Nothing
  wrapped in the normal state at 1440, and a media query would need a matching JavaScript query for ☰.
  The bar's own controls never shrink (`flex-shrink: 0`), so no word wraps inside a control, and the header is
  `flex-wrap: wrap`: on a window too narrow for one row (about 1280 px and below), `.right` moves whole onto a second
  row. Rejected: `white-space: nowrap` on `.right` and the header's buttons, which also reached the ☰ list's notes and
  the popovers and made the page 1461 px wide. At 1280 and 1024 the header is at most two rows. `.right` wraps its own
  controls (`flex-wrap: wrap`, `max-width: 100%`), since they can't shrink: on a window narrower than all of them
  (about 50rem with the update notice and the limit line both showing) they would otherwise run past the page's edge.
  Not checked in a browser.
- **A3:** a mono Chip shrinks and breaks (`min-width: 0; max-width: 100%; overflow-wrap: anywhere`), so the spec path
  no longer pushes the card page past 390 px.
- **A4:** History's chip times get `margin-inline-start`. The space in the markup collapses inside the chip's
  inline-flex box, and `History.test.tsx` compares the chip's whole text, so the space stays in the markup.
- **A5:** Tokens' price table sits in `.tableScroll`.
- **A6:** Andon Light's header count badge: needs-you background at 12% (was 18%). 4.24:1 became 4.79:1.
- **A7:** Andon Dark's `--color-stopped-text` is 60% stopped, 40% ink (scoped to Andon's dark block). The chat list's
  Delete went from 4.42:1 to 4.88:1. The new mix is lighter on the dark ground, so the other users of the token (the
  critical usage text) gain contrast too.
- **A8:** the phone ☰ sheet's `.item` is `--target-touch` tall; the Ideas page's Delete and the Sessions feed's `.toggle`
  buttons are `--control-height-sm` (24 px) tall. At 390 px the sweep's phone rule (44 px) still lists the toggles.
- **A9:** `RolePrompts` `group()` now groups by lane label across the whole list, in first-appearance order. The
  backend (`Hive.roles()`) already sorts by lane, own role first, then name, so the real list never repeats a lane; the
  duplicate key came from a list that wasn't in that order. The new grouping doesn't depend on it.
- **The activity line is announced when a turn starts** in Plan, Build, Check and Ship. Its row, with its live region,
  was mounted only while Stop showed, so it appeared together with "Thinking…" and the first line wasn't announced.
  `Chat` now passes `lineEnd` as null between turns, so the row and its live region stay.
- **☰'s note under Settings says Look:** "Look, notifications and remote access", and "Look and this phone's
  notifications" on a phone, since Settings' first panel is Look (Skin, Theme, Density, Card state). Five existing
  assertions in `HeaderMenu.test.tsx` changed to the new words, with the owner's approval.
- **Tests added:** `headerCrowded.test.tsx` (the version shows in the header or in ☰, not both) and
  `RolePromptsGroup.test.ts` (a returning lane stays under one heading). No existing test changed.
- **Verification:** typecheck, frontend and shared tests pass; the impeccable detector found nothing; the sweep was
  re-run on the touched views in all four skins. Not covered: the other views' captures, and a width between 40rem and
  1440 with the notice showing.
- **Known gaps (the sweep's second pile, not fixed):** chat list titles are cut at 1440 by the inline Delete; Tokens'
  round tables scroll at 390 with no cue; Tokens shows "– · 1.90M" when there is no price; standalone links are under
  24 px; phone fields are under 44 px (Ideas' Add an idea, New idea's selects, Waits for); Roles list entries are 36 px
  on a phone; Try it's ticks are 24 px on a phone; the card page's lane strip links (42 px) and card ☰ (32 px) are under
  44 px on a phone; Sessions' "Resume a copy" command wraps at 390. Also seen: the ☰ list at 1440 in Hyperlegible is
  wider than the page (the Projects note is cut), and "Thinking…" reads 1.00:1 in the sweep (animated text).
