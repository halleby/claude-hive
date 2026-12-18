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
- **Backend tests that fail under load on Windows** — in a full run they fail about one run in two, and pass when run
  alone: the git-heavy timeouts in `packages/backend/src/ship.test.ts` and `src/queue.test.ts`, and at times
  `src/restart/helper.test.ts`, `src/rulebook/index.test.ts`, `src/remote.attack.test.ts`, and, in two full runs
  on 2026-12-04, `src/push.attack.test.ts` (both) and `src/phone.test.ts`; in the frontend,
  `packages/frontend/src/pages/Tokens.test.tsx` "gives each round an id", which queries the rounds before they
  render. On 2026-12-08 two more full runs each failed one file that passed alone: `src/push.attack.test.ts` ("keeps
  another phone's endpoint, handed in as this phone's own, on this phone's row alone": 2 sealed pushes, not 1), and
  `src/forYou.test.ts` at import, when `CAN_SYMLINK` in `src/testing.ts` got `EPERM` removing its
  `hive-symlink-probe-*` folder. Cards that run their tests while Ship runs its own load the machine too.
  The landing of `2026-12-16-build-refuses-a-card-without-a-worktree` failed its first run on 3 tests in
  `src/keeper.test.ts`, 3 in `src/tester.test.ts`, 1 in `src/queue.test.ts` and 1 in
  `src/preview/windowsProcesses.test.ts`, at 27–75 s against the 20 s test timeout. Each passed alone in 6–17 s, and
  the second run went past Ship's 20-minute limit.
  Each wants its root cause found and fixed. Surfaced by
  `2026-12-03-ship-runs-failing-tests-once-more`. `2026-12-08-ship-lands-when-no-test-file-fails-twice` moved
  `src/preview/apps.test.ts`, `ports.test.ts` and `windowsProcesses.test.ts` from fixed card-range ports to free ports
  from the system, and Ship now lands when no test file failed in both of its runs. Ship's two runs only hide the
  flakes from a landing.
- **The spec keeper's commit is skipped without a note while a merge is open** — `commitSpecChange` (`hive.ts`)
  commits nothing while the card's worktree has an unfinished merge, and says nothing about it. Seen on 2026-12-15,
  when a Retry on a seeded Build card merged main in the hive's own folder. Left out of
  `2026-12-16-no-git-without-a-worktree`, which fixed the merge itself.
