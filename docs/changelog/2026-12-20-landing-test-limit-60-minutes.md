# Ship gives a landing's test run 60 minutes

Ship now lets a landing's test run go on for 60 minutes per run, up from 20, so a root `npm test` that runs beside two
other cards' full suites on Windows lands. `LANDING_TEST_LIMIT_MS` in `packages/backend/src/hive.ts` is about 2× the
worst loaded run. A run past it stops with "It ran longer than 60 minutes.", with no second run.

## Detail
- **The measured times,** from `2026-12-19-backend-tests-beside-two-suites`, root `npm test` beside two other full
  suites: proof runs 1733 s, 1767 s and 1748 s, and 1960 s at that card's base commit. All of them passed and all of
  them outran 1200 s. 60 minutes is 3600 s, about 2× 1767 s, the same rule that card used for test limits.
- **Revisits `2026-12-02-backend-suite-passes-on-windows`,** which set 20 minutes when the suite took 8 to 10 minutes
  on a quiet machine.
- **Rejected:** cutting test time again (the 2026-12-19 card already cut git processes), stopping a run on silence
  (a loaded run is slow, not silent), and 30 or 45 minutes (1767 s leaves 33 s and 933 s, and a third suite would
  fail both).
- **A landing holds the hive longer.** While a landing's tests run, the card has no Stop: `rule("stop")` in
  `packages/shared/src/laneActions.ts` needs a running turn, and `Hive.stop` never ends a `runToEnd` run. Pause is
  greyed. Delete card, Back to Build and Back to Try it answer 409. Restart and update waits for the landing with
  Restart greyed (`LANDING_ONLY` in `restart/controller.ts`), and its gate starts no new turn in any project. The
  project's Land on main queue waits too.
  - A hung test command now holds all of this for 60 minutes, not 20, and the landing then stops. Only ending the
    hive's process gets out sooner.
  - A first run that exits failing gets a second, so a squash's tests can take 2 h. When origin's main moves, the
    landing squashes and tests again, up to 3 squashes.
  - The person accepted this in the blind review. The missing Stop is an item in `docs/CLAUDE_TODO.md`.
- **One constant, with no seam:** no `deps` override and no per-project setting. `runToEnd` in `preview/apps.ts`, the
  second-run rule and both call sites stay as they were. The time-out line comes from `timeoutMs / 60_000`, so no
  string changed.
- **Not covered:** loads heavier than two other suites, and Mac or Linux. No test runs a landing to its limit.
- **When it holds:** the hive reads the constant when it starts, from the code it runs. The running hive keeps
  20 minutes until it restarts on the new main, so this card's own landing still runs under 1200 s.
