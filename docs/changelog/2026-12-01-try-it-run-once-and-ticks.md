# Try it runs a command once, or nothing, and the test guide is a list you tick

Try it now works for work that isn't a web app. The worktree's setup can name a command that runs once (install the
debug build on the phone, open the ROM in the emulator), and the hive runs it by itself as the card enters Try it,
after any servers are up. A setup with neither says "Nothing to run". The test guide lists How to verify with ✓ Pass
and ✗ Fail, kept on the card, and a Fail writes a line into the Send back box. Built to
`docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md`; extends `2026-11-27-try-it-runs-the-app` and
`2026-11-27-worktree-setup-and-try-it`.

## Detail
- **The setup report's `once` is a nullable object written as a type array,** `type: ["object", "null"]` with its
  properties, the way `SETUP_SCHEMA` already writes nullable strings. Not tried against the live SDK's `outputFormat`
  in this build (tests never call it): if a setup turn ever ends with no report because of it, `anyOf` is the fallback.
  A report without `once` still parses, as none; a malformed one is refused like a bad start entry.
- **`Card.onceActive` is cleared by `HiveDb.updateCard` on every lane change**, and `tryit_ticks` emptied on every move
  into Try it, in the same statement as the lane, so no path in or out (Accept, Send back, Back to Build, park, delete)
  can forget. The hive's exit leaves `onceActive` set on purpose: startup reruns only what the exit cut off.
- **`AppRunner.stop(cardId, { restarting })`.** Stop drops a run-once still waiting for the servers ("Didn't run: you
  stopped the servers."); Restart holds it waiting, and the next `start` checks it again. Without the flag, the servers
  going down during a restart would drop it as "didn't start". `clear` and `killAll` end both.
- **The wait is the runner's,** checked on every server state change: any server stopped (a refused one counts) drops
  it with the server named, all running runs it, no servers runs it at once.
- **Run again replaces the record,** after ending the old run (SIGTERM, then SIGKILL after the grace), so the old run's
  late exit can't land on the new one. A run-once's exit while the hive is ending it reads as the hive meant: Stop gives
  "You stopped it.", Prepare it again gives Not run, whatever the exit code (on Windows taskkill's exit is 1).
- **Out of date is marked from the `started` change** of a run, on every other card of the project in Try it whose
  run-once is done, running or stopped, each with its own `app.updated`.
- **A worktree path stored with forward slashes** made `dir: "."` read as outside the worktree on Windows, since
  `resolve()` gives backslashes; `onceEntry` resolves the worktree too. `appEntries` has the same comparison for
  servers and was left as it is.
- **Ticks:** at most 199 per card, a bullet at most 2,000 characters, stored as entries so a bullet named like an
  object key is kept as text. A tick sends `ticks.updated`, never `card.updated`, so Home doesn't reload.
- **The panel's stopped line is red,** as the mockup draws it; Home's stopped line isn't (the spec's table reds only
  failed and out of date). The duration reads in whole seconds under a minute, else whole minutes ("3 min").
- **Smoke run,** on Windows against a scratch database seeded with two Try it cards of a throwaway repo, no servers:
  after a restart the card left with `onceActive` ran `sleep 3 && echo installed` by itself (Running, then Done with
  `installed`), Run again, the other card's run putting it out of date on the panel and on Home, Stop ending a
  `sleep 600` in about a second with nothing left running, a failing command shown Failed with its output, Accept
  ending a running one, and on the page a ✗ Fail writing `✗ 1. It runs by itself — ` with the cursor after it, kept
  across a reload and removed by unmarking. Not covered live: a run-once waiting for a real server, entering Try it
  from Check, and Prepare it again with a real setup session; the tests cover them on the fake runner.
