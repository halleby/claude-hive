# Longer test waits on Windows

On Windows the backend tests now wait longer: `waitFor` in `testing.ts` waits 30 s by default (10 s elsewhere), the
"steps outside the repo" group in `steps.test.ts` may take 120 s (60 s elsewhere), and the "Ship lane" group in
`ship.test.ts` and "the Land on main queue" group in `queue.test.ts` 60 s each (30 s elsewhere). The first two files
failed in both of Ship's test runs, so no claude-hive card could land.

## Detail
- **Why `steps.test.ts` failed every time:** "writes an earlier failed line with a later step's line, so a landed card
  reaches Done" waits for two lines on main, one after the other, inside one `waitFor`. Each `recordOnMain` took
  7–9 s on the owner's PC: fetch 2.6 s, `commitFileOnBase` 1.7 s, push 3.0 s, `moveLocalMain` 2.1 s, since one git
  command takes 110–350 ms to start there. Two lines need about 14 s against a 10 s wait. It failed alone too, on
  `main`, which corrects the note in `ee6807c` that it passed alone. With the longer wait it passes alone in 38 s.
- **Why `ship.test.ts` failed:** "sends a conflict back to Build, and the card comes straight back to Ship after
  Check" takes about 23 s alone and 33–36 s in a full run, over the group's 30 s. `queue.test.ts` lands up to three
  cards in one test, and "takes the 2nd place behind a card already queued" ran past the same 30 s in a full run.
- **No assertion changed.** A `waitFor` that holds returns as soon as it holds, so the longer default costs time only
  in a test that fails. A test's own limit (20 s on Windows, from `vitest.config.ts`) still ends a stuck one first.
- **Rejected: fewer git commands in `recordOnMain`.** It would halve the time at best, and the test would still sit
  near its limit on a loaded machine.
- **Not fixed: `preview/apps.test.ts` also failed in both runs** of the landing on 2026-12-13. Alone it failed 5 of 34
  tests, on `main` as well, while another worktree ran the full suite: `EPERM` in "the app runner"'s `afterEach`
  `rmSync`, and the 30 s hook limit in "the run-once"'s. With no other test run on the machine it passed all 34 in
  28 s. See `docs/CLAUDE_TODO.md`.
