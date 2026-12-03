# Owed follow-ups

Work this project owes and hasn't done, written and drained by Claude — the rules are
under *Owed follow-ups* in `CLAUDE.md`. Items are deleted when the work lands, so this
is not a record of anything; `docs/changelog/` is. A line you add here is read as a request.

- **Roles are enforced only by their instructions** — every session runs with full access in auto mode, so a
  reviewer told not to edit, or a blind spec reviewer told what to read, can still do otherwise. A per-role
  permissions policy is parked. Surfaced by `2026-11-26-full-access-auto-mode`.
- **Stopped cards have no way out** — Card Moves has no move out of ■ stopped (redesign, rethink, narrow, drop,
  retry), a missing or blocked report has no kind of item waiting for you, and Drop isn't in Card Moves or the
  data model. Surfaced by a design review of the docs.
- **Picking a mockup version is undefined** — how the picked version's code reaches the card's branch, and one
  port per version for comparing side by side, since only the card has a port. Surfaced by a design review of the docs.
- **The `git init` first commit takes everything in the folder** — secrets or build output a `.gitignore` would
  keep out end up committed. Surfaced by `2026-11-26-projects-always-git`.
- **Ship's Approve item isn't built** — the docs make the push at Ship an Approve item (`PendingItem` kind `approve`),
  which Home would list. The code's Land on main button on the card page stands in for it, so Home lists a Ship
  card by its lane and opens the card. Surfaced by `2026-11-27-for-you`.
- **A question cut off by a restart is never closed** — a pending item whose turn the hive cut off keeps
  `answer IS NULL`. `dropOpenPending` only withdraws items that still have a waiter, and nothing closes them when the
  card leaves the lane. So after the resumed session carries on, the card page and Home, which lists a question
  first, can show an old Build question on a card in Try it, and answering it starts a new turn there. Surfaced by
  the commit-time review of `2026-11-27-for-you`.
- **The Board scrolls sideways on a phone** — below 40rem By lane keeps its ten lane columns and scrolls
  horizontally, and By project keeps its panels; the phone layout reworked Home only. A phone Board could list each
  project's cards with their tracks, as the phone's Home does. Surfaced by the finish review of
  `2026-12-03-coupon-track-on-tiles-and-home`.
- **Backend tests that fail under load on Windows** — in a full run they fail about one run in two, and pass when run
  alone: `packages/backend/src/preview/apps.test.ts`, `src/preview/windowsProcesses.test.ts`, and at times
  `src/restart/helper.test.ts`, `src/rulebook/index.test.ts` and `src/remote.attack.test.ts`. Ship's second test run
  only hides them from a landing; each wants its root cause found and fixed. Surfaced by
  `2026-12-03-ship-runs-failing-tests-once-more`.
- **Three look questions for the owner, from the hand landing of 2026-12-03** — the owner asked to keep them for a
  later decision, so don't change them unasked:
  1. "Size each card and recommend its route" draws its recommended "Good · skip to Spec (Recommended)" as the
     primary button; DESIGN-PRINCIPLES' "a recommended option is drawn plain until picked" may cover only question
     options.
  2. Its size chip's and title's hover cards sit on `--color-surface` with no shadow, while DESIGN-PRINCIPLES puts
     popovers on `--color-popover-bg` with `--shadow-popover`: code and docs disagree.
  3. History's time figures wrap onto two or three lines at 390 ("1 h / 20 / min").
  Surfaced by the hand-merge review of `2026-12-03-route-lanes-on-every-coupon-track`.
