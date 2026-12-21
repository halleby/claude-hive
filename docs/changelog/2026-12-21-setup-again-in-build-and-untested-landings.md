# Build runs an unfinished setup again, and an untested landing asks first

A card whose setup failed before Build gets one more setup as it enters Build, and Build waits for it. A setup now
has 20 minutes, and the seeder keeps its 10. Land on main and Accept & land on main ask "Land with no tests? The setup
didn't finish." while the card has no finished setup, and the server refuses without `untested`. On 2026-12-21 three
cards landed untested because their setup ran out of time (`docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md`).

## Detail
- **`SetupReport.endedIn`** is the lane the card was in when the setup ended. Build runs a failed setup again only when
  it is Refine, Mockup, Spec, Plan or missing. Rejected: a card column (a migration for one flag) and reading the
  `setup` events on every Build entry. A setup stored before the field reads as missing, so a setup that failed in
  Build before this change also runs once more on the card's next Build entry.
- **Never a third run:** the second run's end writes `endedIn: "build"`, done or failed, Stop included. A setup that
  fails after Prepare it again in Check, Try it or Ship has its own lane, and Build passes it by. Prepare it again that
  fails after a done setup still keeps the done one and writes nothing new.
- **One rule for "no finished setup":** shared `setupUnfinished(setup)`, true for none, `running` or `failed`.
  `landingTests`, `refuseLandingUntested`, `ShipPlan.untested` and the page read it. A setup still running after
  Prepare it again counts as unfinished: Land on main asks rather than waits for it.
- **The question's order:** the owed step's question first, then the untested one (`landQuestion`). The server checks
  `owed` before `untested`. Retry in Ship (`RECORD_LINE` and the plain landing retry) and `carryOn()` after the limit
  send both flags: the press was the yes, and Retry has no confirm row.
- **Home shows the question once:** `LandConfirm` leaves out `ShipPlanWarnings`' "No tests will run: the worktree has
  no finished setup" line when it asks. Ship's panel keeps its "No tests will run: …" step.
- **Two limits, one test hook:** `SETUP_LIMIT_MS` and `SEEDER_LIMIT_MS` in `hive.ts`. `HiveDeps.setupLimitMs` still
  overrides both, so the seeder's tests keep their short limit. The setup's failed line is built from
  `SETUP_LIMIT_MS`, not from the hook.
- **Rejected in Refine:** refusing to land with no finished setup, and running a setup again in Ship before the squash
  (Ship would wait up to 20 minutes at the press, and Check's tester and Try it's app would still have had none).
  Out of scope: an earlier card's test command or a project setting as a fallback.
- **Test fixtures changed, with the person's yes:** `restart.test.ts`, `Card.test.tsx` and `LaneBar.test.tsx` give the
  card that lands a done setup; `seeder.test.ts` and `tester.test.ts` mark a setup that fails in their helpers
  `endedIn: "build"`, so Build doesn't run it again. The three 10-minute texts in `setupQueue.test.ts` and
  `tryit.test.ts` now say 20.
- **What verification didn't cover:** the browser look ran the page from a test harness on the card's port, with the
  fake runner and no Next or Restart routes, so no real session started. It covered Home's Land on main and Accept &
  land on main, Ship's lane bar and Try it's lane bar, in Andon light at desktop width only: no phone width, no other
  skin. Build's second run is covered by the fake runner's tests, not by a real slow setup.
