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
  the commit-time review of `2026-11-27-for-you`. It hit on 2026-12-06 (card `0a0bce69`), with two more defects.
  Three copies of a 4 Dec developer question were still open when Check's keeper judged an issue `changes-signoff`.
  `askWaitingIssues` returns when any item is open, so the keeper's question was never made, though its note said
  the card waits for you. Each stale answer ran the developer while the card sat in Check. Its two done reports
  started rounds 2 and 3 side by side, with two keeper turns on one session. The round-2 batch then moved the card to
  Try it: `afterBatchJudged` picks the lane from its own batch only, not from issues already `waiting`. The issue
  stayed `waiting` with no question, so `refuseWhileKeeperAsks` refused Accept and Send back with no way out. It was
  set to `kept` by hand in the database. Fix all three: close a lane's open questions when the card leaves it, ask the
  keeper's question even while another item is open, and hold the card in Check while any issue waits.
- **The Board scrolls sideways on a phone** — below 40rem By lane keeps its ten lane columns and scrolls
  horizontally, and By project keeps its panels; the phone layout reworked Home only. A phone Board could list each
  project's cards with their tracks, as the phone's Home does. Surfaced by the finish review of
  `2026-12-03-coupon-track-on-tiles-and-home`.
- **Backend tests that fail under load on Windows** — in a full run they fail about one run in two, and pass when run
  alone: `packages/backend/src/preview/apps.test.ts`, `src/preview/windowsProcesses.test.ts`, and at times
  `src/restart/helper.test.ts`, `src/rulebook/index.test.ts`, `src/remote.attack.test.ts`, and, in two full runs
  on 2026-12-04, `src/push.attack.test.ts` (both), `src/queue.test.ts` and `src/phone.test.ts`; in the frontend,
  `packages/frontend/src/pages/Tokens.test.tsx` "gives each round an id", which queries the rounds before they render. Ship's second test run
  only hides them from a landing; each wants its root cause found and fixed. Surfaced by
  `2026-12-03-ship-runs-failing-tests-once-more`. Found on 2026-12-05 for `apps.test.ts`: its servers listen on fixed
  ports 5971–5982, inside the cards' port range, so two worktrees that run the suite at once (Ship on one card, Build
  on another) fight over the same ports; and a server its teardown missed outlives its run (two did, on 5980 and
  5981, hours after their parents ended), so that port fails the file in every later run until the process is
  stopped. Free ports per run, or a port range per worktree, would remove both.
