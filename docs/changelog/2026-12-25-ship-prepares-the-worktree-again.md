# Ship prepares the worktree again when its setup is out of date

Before a landing's tests, Ship runs the worktree's setup again when a `CLAUDE.md` or a lockfile changed since it ran, as
when main brought in a new dependency. The tests no longer fail for a missing package that main added.
A failed test run also offers **Prepare again & land**, which runs the setup again on your press, then lands.

## Detail
- Ported by hand from upstream `1cc89ca3`, `464dce0a`, `850be381` and `043e5963`, in a smaller version. Upstream prepares
  again each time main moved. Rejected here: a setup can take 20 minutes, and most commits on main change no dependency.
  A change that needs a new setup but touches neither file, such as a new `.env` key, is what the button is for.
- `git.setupInputs()` hashes the tracked `CLAUDE.md` files and lockfiles by staged content. A symlinked `CLAUDE.md` adds
  the content it reads as, since git keeps only the target's path; one that leads out of the worktree reads as empty. A
  setup stored before this has no fingerprint and is left alone.
- What the setup changed in the worktree goes before the tests: a commit or a switch of branch is put back first
  (`restoreBranch`), so a `.gitignore` it committed hides nothing, then uncommitted files are discarded. Else the tests
  could pass on code other than what lands.
- An automatic run that doesn't finish keeps the earlier setup and stores the new fingerprint, so it doesn't cost 20
  minutes at every landing. One you asked for stops the landing instead.
- The limit: the landing waits as it does for the committer, and prepares again once the limit lifts.
- A restart waits for a landing under way, and no turn starts while a restart waits. A landing that waited for its setup
  would then hold the restart forever. So a setup with no turn yet is withdrawn, and the card goes back to the landing
  queue, for after the restart.
- The setup a running one replaces is stored on it (`SetupReport.previous`), where it was in memory only. A restart in
  the middle no longer loses the working setup, in any lane.
- A hive that stops in the middle of a landing's setup doesn't resume it (`setupOfCutLanding`): the earlier setup comes
  back at the next start. Resumed, it would read as running, and Retry would land the card with no tests.
- A setup that runs again and finds no test command, where the earlier one had one, stops the landing. Retry then lands
  with no tests, as for any setup that found none.
- Not changed: a setup that found no test command, or that never finished, isn't run again by Ship; a landing in the
  setup queue has no priority over other cards (`2026-12-19-worktree-setup-queue`); and Land with no tests still asks
  (`2026-12-21-setup-again-in-build-and-untested-landings`).
- Upstream is reviewed through `ef0747d1`. Left out of that batch: `3ad6956a`, `ef0747d1`, `03171858`, `c8eb07d4`,
  `b485dd92`, `265c9fe7` and `adc1f500`.
