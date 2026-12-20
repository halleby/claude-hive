# Owed follow-ups

Work this project owes and hasn't done, written and drained by Claude — the rules are
under *Owed follow-ups* in `CLAUDE.md`. Items are deleted when the work lands, so this
is not a record of anything; `docs/changelog/` is. A line you add here is read as a request.

- **Roles are enforced only by their instructions** — every session runs with full access in auto mode, so a
  reviewer told not to edit, or a blind spec reviewer told what to read, can still do otherwise. A per-role
  permissions policy is parked. Surfaced by `2026-11-26-full-access-auto-mode`.
- **A full test run beside other suites outruns Ship's 20-minute limit on Windows** — beside two other full suites,
  root `npm test` passes but takes 1733–1767 s, against `LANDING_TEST_LIMIT_MS` (1200 s) in
  `packages/backend/src/hive.ts`, so a landing beside two other cards' suites fails on time
  (`2026-12-19-backend-tests-beside-two-suites`). Beside a third suite, `src/rulebook/index.test.ts` "refuses a
  rulebook that changed on main since Edit, then Save over it replaces it" took 37.0 s against its 30 s. Also open:
  `src/preview/windowsProcesses.test.ts` "keeps a command line's “ ” and ø in Constrained Language Mode, in both
  calls" failed at 2.1 s in the first test run of the landing of `2026-12-16-build-refuses-a-card-without-a-worktree`,
  and passed 10 runs of 10 beside two suites; its cause is unknown.
