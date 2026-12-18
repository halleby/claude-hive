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
- **Backend tests still time out under more load than one other suite on Windows** — beside one other full suite
  every git-heavy group stays under its limit (`2026-12-16-tests-pass-under-load-on-windows`), but with several cards'
  suites at once `packages/backend/src/ship.test.ts`'s "Ship's committer and Claude's API" group took 36.8 s and
  40.0 s against its 30 s, and `src/rulebook/index.test.ts` "refuses a rulebook that changed on main since Edit, then
  Save over it replaces it" 37.0 s against 30 s. Each git process takes 110–350 ms to start on that PC, and a
  landing runs tens of them. `git receive-pack` still starts a detached `git maintenance run --auto` for each push into
  a test's bare remote (54 in one `ship.test.ts` run), since git clears `GIT_CONFIG_COUNT` for it. Ship's two test
  runs (`2026-12-08-ship-lands-when-no-test-file-fails-twice`) still hide these from a landing. The landing of
  `2026-12-16-build-refuses-a-card-without-a-worktree` failed its first run on 3 tests in `src/keeper.test.ts`, 3 in
  `src/tester.test.ts`, 1 in `src/queue.test.ts` and 1 in `src/preview/windowsProcesses.test.ts`, at 27–75 s against
  the 20 s test timeout. Each passed alone in 6–17 s, and the second run went past Ship's 20-minute limit.
- **The restart helper's kill can miss what npm starts meanwhile, on Windows** — `endStarted` in
  `scripts/restart-hive.mjs` ends the launcher with `taskkill /F /T`, which ends the tree as it reads it: a
  `node server.cjs` that npm starts after the read runs on, holding the checkout and the port. Found by reading, and
  by `src/restart/helper.test.ts` "fails as health when what it started never answers", which failed with `EPERM` on
  its temp folder on 2026-12-03; not reproduced in 4 suites under load. The test now ends what still runs inside its
  checkout. `2026-12-17-stop-ends-what-starts-during-the-kill` fixed the same race in `preview/shell.ts` only.
- **The spec keeper's commit is skipped without a note while a merge is open** — `commitSpecChange` (`hive.ts`)
  commits nothing while the card's worktree has an unfinished merge, and says nothing about it. Seen on 2026-12-15,
  when a Retry on a seeded Build card merged main in the hive's own folder. Left out of
  `2026-12-16-no-git-without-a-worktree`, which fixed the merge itself.
