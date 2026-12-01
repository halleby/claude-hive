# Martin's main through 2fa3303, in the fork's own look

The fork now holds Martin's 18 commits since `5a543d8`, up to `2fa3303`, joined by one real merge (`b7bb556`, second
parent `2fa3303`), so the next update lists only what he pushed after it. His behaviour came in as it is; everything
it draws is redrawn in the Instrument look with the line icons, and the fork's Windows support, Try it run-once and
ticks, and Fable week are kept beside it (`2026-11-30-runs-on-windows`, `2026-12-01-instrument-look`,
`2026-12-01-line-icons`, `2026-12-01-try-it-run-once-and-ticks`, `2026-12-01-fable-in-the-usage-meter`).

## The 18 commits, and what was fitted to the fork

- `eeaacb0` usage-limit wait: tiles, mini tiles and the chat show "Waiting for the limit · resets 15:50" with the
  `badges.limit-wait` hourglass, in secondary text with mono figures. The header meter's limit line is in the critical
  tint with a compact Retry all; with no limit it is the fork's meter, Fable week included.
- `c4101dd`, `8146b8c` the comb: cells are ink over the plane (3, 13, 6% in Light; 3.5, 15, 7% in Dark) under his
  `--color-comb-*` names; the canvas resolves the `color-mix()` tokens through a probe element. Home's header is clear
  over it. Settings' Animation note names your system's reduced-motion setting, not macOS's.
- `5c166ef` Add & start: Add (primary), Add & start with `laneActions.start`, and Close.
- `368bcca` ready or waiting: the lane bar's status line takes `lanes.done` or the hand; the confirm row is a surface-2
  panel with the hand, the action's own label as primary, and Cancel.
- `720153a` Recommended: taken as it is, so the restyle's accent outline on the recommended option goes too, with
  `--color-recommended`, Button's `recommended` prop and its `data-recommended` rule.
- `d6f9749`, `8904b49` the rulebook: a Rulebook section on Projects with `navigation.rulebook`, roles with lane chips,
  Add a rule and Remove with `controls.add` and `controls.remove`, in sentence case. His `docs/hive/rulebook.md` came
  in as it is.
- `017d8ba` History: the ☰ item takes `navigation.history`; Earlier and Later take `controls.earlier` and
  `controls.later`, the link back `navigation.back`; the visit's pill is the fork's status pill.
- `1eb0477` typed answer un-picks options: behaviour only.
- `3e998af` reply-box focus on arrival: behaviour only.
- `5da3913` What you get on Home: an inset surface-2 section with a small secondary label.
- `9a73e48` Chat opens the last chat: behaviour only; the fork's asking form of Chat (`data-asking`, the hand) is kept
  in place of his ●.
- `ba4fc9a` the Usage page's retry countdown: in mono figures, like the reset countdowns.
- `35daa9a` the moving activity line: the header's mark as the header draws it (the top cell filled in the accent,
  the lower two outlined in ink, where Martin filled them) with a band of ink over the muted words, still under
  reduced motion. It replaces the fork's pulsing spark in the chat.
- `098ec62` ideas that wait, and Make it phases: the waits line with `badges.waits-for` and a lane chip, or `lanes.done`
  once that card is on main; Start greyed with the reason; phases numbered with `controls.move-up`, `move-down` and
  `remove`, later phases "Waits for phase n". An idea whose card landed shows the fork's Needs you pill, not "● needs
  you".
- `243582c` Change the code says which change: behaviour only.
- `2fa3303` Esc stops a chat's reply: behaviour only.

## Detail

- **The next update from upstream** starts after `2fa3303` and cites this entry, `upstream-through-2fa3303`, for how
  Martin's screens were fitted. `.interface-design/system.md` records the patterns, under "Martin's screens".
- **Both sides kept, not Martin's side alone,** where the fork's side is a feature that landed after the spec was
  written: `once_active` and `tryit_ticks` beside his `waiting`, `turn_status` and `waits_for` columns; `entryOnce`
  and `ONCE_OUT_OF_DATE` beside `entryWhatYouGet`; the Fable week in the meter beside his limit line; `relative, sep`
  and `.split(sep).join("/")` in `sdkRunner.ts` beside his `apiError` import, `SDKRateLimitInfo` and `set_status`.
- **His token names stay** (`--color-comb-*`, `--color-activity-band`, `--activity-logo-*`, `--comb-*`,
  `--history-*`) in `tokens.css`'s role layer, so his CSS modules resolve and later merges conflict less. None of his
  eight hex values is in `tokens.css`; `styles/tokens.test.ts` guards it.
- **The dark set gains the three comb names,** the only role tokens it adds: the comb is a little stronger over the
  dark plane.
- **The comb reads its colours through probes.** Martin's `parseColor` read only hex and `rgb()`, and
  `getComputedStyle` hands a `color-mix()` token back unresolved, so with Instrument values the comb would have drawn
  nothing. `Comb.tsx` now appends a hidden span whose CSS-module class sets `color` to the token, reads its computed
  colour (`rgb()` or `color(srgb r g b)`), and removes it. No inline style.
- **The activity line replaces the chat's pulsing spark,** so `data-pulse` in `global.css` has no reader for now. It
  stays defined for the next mark of work under way. A wait's line (the plan's limit, an API retry, the committer's
  retry) shows the `badges.limit-wait` hourglass and stands still, its times in mono figures.
- **Fitted words:** "macOS Reduce motion" became the system's reduced-motion setting in Settings' note, comments, test
  names and the three source docs; History's sent-back line lost its ↩ for the Back to Build or Back to Spec icon;
  "+ Add a phase" lost its +; a phase's ↑ and ↓ read "Move up" and "Move down" beside their icons, since an icon stands
  alone only in the four places `DESIGN-PRINCIPLES.md` names.
- **Tests rewritten to the fork's look** (none removed, skipped or loosened): `ui/Button.test.tsx` (the asking Chat,
  and no recommended look), `styles/tokens.test.ts` (no `--color-recommended`, none of Martin's hexes, the comb names
  allowed in the dark set), `cardBadge.test.ts` and `pages/Ideas.test.tsx` (the Needs you pill for a ready idea, the
  done icon on its line), `HeaderMenu.test.tsx` (Martin's "Colors, rulebooks, trust…" note),
  `HomeProjectHeading.test.tsx` and `ProjectHeading.test.tsx` (his last-chat cases in the fork's asking form),
  `PendingCard.test.tsx` and `ForYouEntry.test.tsx` ("(Recommended)" with no tag, chip or `data-recommended`),
  `Comb.test.tsx`, `styles/combBackdrop.test.ts`, `ActivityLine.test.tsx`, `ChatLog.test.tsx`, `CardTile.test.tsx`,
  `MiniTile.test.tsx`, `IdeaItem.test.tsx`, `LaneBar.test.tsx`, `pages/Card.test.tsx`, `pages/ForYouComb.test.tsx`,
  `pages/History.test.tsx`, `CardMenu.test.tsx`, `pages/Settings.test.tsx`, `WaitsForPicker.test.tsx`,
  `PhaseListForm.test.tsx` and `pages/ProjectChat.test.tsx` (icons by `data-icon` in place of glyphs, Instrument
  values in place of his greys). Extended: `icons/icons.test.ts` (49 files, the `controls` group, the twelve new ids),
  `Rulebook.test.tsx`, `UsageMeter.test.tsx`, `Header.test.tsx`, `NewIdea.test.tsx` and `pages/Usage.test.tsx`.
- **The phone over Meshnet (`333bc38`) came in by Build's merge of main,** with both sides kept. Home runs the comb's
  hooks before the phone layout's early return, so the phone shows no comb. Settings holds Animation and then Remote
  access after Theme. On a phone, PendingCard keeps its full-width option rows with the description inside, and the
  recommended row says "(Recommended)" in its words, with no chip, as Martin's `720153a` has it on the desktop. The
  phone card's two PendingCard tests that pinned the chip now read the word in the option.
- **A throwaway repo's cleanup retries on Windows.** `makeRepo().cleanup` in `testing.ts` now removes its folder
  through `removeTemp`, `rmSync` with `maxRetries: 10, retryDelay: 100` (at most about 5.5 s, inside the 10 s hook
  limit). Windows refuses to delete a folder a process still runs in, and the hive's own background git (a worktree
  setup's `listLocalFiles`, the post-turn `mergeInProgress`) can still be finishing when a test ends: Martin's
  `waits.test.ts` (3) and the fork's `turns.test.ts` (1) failed with `EPERM` there, and passed with a pause before
  cleanup. The spec keeper judged it a Windows cause to fix in code; it removes, skips and loosens nothing. It also
  clears most of the `EPERM` class `2026-11-30-runs-on-windows` lists as the tests' own assumptions.
- **Tests on Windows, against the base Build started from (`05fcab4`):** shared 0 of 53 failed before and 0 of 86
  after; frontend 1 of 1,292 before and 4 of 1,855 after, of which only `outcome.test.ts` (it reads this card's own
  spec) fails alone, the other three (`pages/ProjectChat.test.tsx`) passing on their own; backend 51 of 853 before and
  52 of 1,223 after. The backend's failures are the same classes on both sides: removing a temp repo while a handle is
  open (`EPERM`, 28 before, 12 after the retrying cleanup), 5-second timeouts (11 before, 28 after, with more tests
  sharing the machine), and CRLF, `C:\` path, file-mode and macOS-only assertions. Rerun alone, every file with a
  failure outside the baseline passes; what still fails alone (`git/ship.test.ts` 2, `projects.test.ts` 1) is in the
  baseline.
- **Defects in Martin's behaviour left as they are:** none found. No test of his failed for a reason that isn't
  Windows or the look.
- **Not verified:** notifications still reach only macOS, so Martin's Usage limit kind was never sent here; a hit
  usage limit's look (the header's limit line, the tiles' and chat's wait lines) can't be reached in a scratch hive
  and was checked only in component tests.
