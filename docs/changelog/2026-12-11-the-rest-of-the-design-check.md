# The design check's other findings, and nine redraws

The 104 findings the first round left (`2026-12-10-the-page-lines-up`) are done, apart from the four under Detail.
Nine pages are redrawn from mock-ups the person picked: the Board in both layouts, Add project (now on Projects),
Settings' notifications, Tokens, a card in Ideas, Plan and Check while a session works, and on a phone the top of a
card and Home's rows.

## Detail
- **Eight rules changed, by the person's pick.** Desktop: the version is always in ☰; the Projects filter is in the
  header on Home and the Board only; inside a folder the way back is a plain "Back to Home" with a count, never lit;
  Home's pause switch shows only in an opened entry, and a closed row says "Pauses before the planner." Phone: a
  session's messages have no box; a question has **Answer** and a stopped card **See why** on Home's row, which only
  open the entry; inside a folder By status lists that folder's cards; New idea is light in Andon light.
- **Not done:** M21 (one "All lanes" link instead of the ten stubs on a phone) was dropped. F77 (a bar for Fable in the
  header) stays, since CONCEPT.md says Fable's week is just "Fable 2%". F32 and F33 were false: the check ran on a
  stand-in server that cut the spec's text, which the hive doesn't do.
- **Two looks CONCEPT.md didn't say, kept by the person's pick** after the code review, and CONCEPT.md now says them.
  An idea's tile names the card it waits for without its lane, and the idea's card page says it only in the form's
  Waits for, with no link there (F54). Home's opened entry writes out one greyed reason, so on a phone, with no
  pointer, the other greyed buttons say nothing (F31); listing them all on a phone was offered and not picked.
- **The version's own rule is gone:** `useHeaderCrowded` (`components/headerCrowded.ts`) and its test are deleted,
  since no header shows the version any more. `Header.test.tsx` holds the new rule.
- **The Board By lane, one-line projects** (picked over "two rows per project" and the old board). `isQuiet` and
  `splitIdeas` in `components/boardPlacement.ts` decide it; what you open lasts for the visit and isn't stored. A
  landed-only project counts as quiet too. Bands over a single lane are a rule alone, since the lane head says who.
- **The Board By project places its panels once** for a set of projects and a column count. Placing them again as
  cards move would remount a panel in another column and lose what you type in its Add an idea field. The heights are
  estimates (`estimatePanelHeight`), so a column can end longer than another. It replaces the equal rows of
  `docs/specs/2026-11-29-by-project-columns-follow-the-number-of.md`; `panelColumns` still gives the column count.
- **Plan's and Check's chat is wide only while a turn runs** and nothing waits or is there to show
  (`showsWorkingLayout` in `pages/Card.tsx`). The columns swap; the DOM order and so Tab don't.
- **On a phone Pause before the planner is behind More,** and the bar's line says "Pauses before the planner" while
  it's on, so the switch never takes a row of the pinned buttons.
- **A queued card says its place once,** in the bar's line, and Leave the queue is the bar's main button on the card
  page. The greyed buttons' "Queued to land on main." is left out there only; Home keeps it.
- **Settings' first fold starts open.** `hive.openFolds` lists what is open, so a fold that starts open is kept shut
  with its own `:closed` key (`components/settings/NotifyFold.tsx`).
- **A long project name breaks after a dot or a hyphen** in the Board's narrow column, which Swiss precision's mono
  heading face needs: before, "hallebrews.beer" ran into the next column in Compact.
- **A phone's Home row is a grid with the entry's parts in it** (`.where { display: contents }` in
  `ForYouEntry.module.css`). The DOM order is the desktop's, so a screen reader hears the title before the age. With
  Pill ticked the project's name is cut, never the pill.
