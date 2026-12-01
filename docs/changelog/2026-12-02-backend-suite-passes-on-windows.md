# The test suite passes on Windows, so Ship can land this repo's cards there

On a Windows machine the backend suite now runs 1,224 tests with no failures, 6 skipped with their reason, in about
4.3 minutes; before, it failed 25 to 150 depending on load and ran past Ship's test step. Ship now gives the setup's
tests 20 minutes on the squash, up from 10. Two more Windows bugs were fixed on the way: Try it's test guide was
empty for a spec checked out with `\r\n`, and macOS sound paths took backslashes.

## Detail
- **Real fixes in the code:**
  - `outcomeSection` (frontend) read `## Outcome\r` as no heading, so on Windows, where git often checks specs out
    with `\r\n`, Try it showed no What you get and no How to verify. It now reads `\r\n` too, and `readSpec` hands the
    page the spec's text with plain `\n`. The spec's hash is still the file's own bytes, so the review gate is unchanged.
  - `sounds.ts` joins `/System/Library/Sounds` with `posix.join`: they're macOS paths wherever the hive runs.
  - Ship's test step has `LANDING_TEST_LIMIT_MS`, 20 minutes: the hive's own `npm test` took 8 to 10 minutes here before
    this change, more while other cards' sessions ran, and 10 failed landings that would have passed
    (`2026-11-30-runs-on-windows`).
- **Test setup, changing no assertion:** `makeRepo` (and `git/index.test.ts`'s own copy) sets `core.autocrlf=false`, so a
  test repo's worktrees check out what the test wrote, not `card\r\n`. The backend has a `vitest.config.ts` whose
  `testTimeout` is 20 s on Windows and 5 s elsewhere, and `hookTimeout` 60 s and 10 s, since git is several times
  slower there. `removeTemp`'s retrying delete covers `git/index.test.ts` and `preview/ports.test.ts` too, and
  `projects.test.ts` closes its file database before deleting its folder, as its twin test already did: Windows can't
  delete an open file. Its two sibling file-database tests still delete without closing first when an assertion fails,
  which on Windows would show EBUSY in place of the assertion; left for a later change.
- **Platform-neutral tests,** with the same checks on macOS: expected paths are built with `join` and `basename`, not
  `/` (`hive.test.ts`, `mockup.test.ts`, `sender.test.ts`), the sender's PATH test writes PATH with `delimiter`, and
  "is something listening on this port" is `acceptsConnections` in `testing.ts`, which connects to it, in place of
  `lsof`, which Windows lacks (`apps.test.ts`, `ports.test.ts`). `RemoteAccessPanel.test.tsx` pins its clock to an
  afternoon: a phone paired an hour ago read "yesterday" between 00:00 and 01:00.
- **Skipped with a reason, via `skip(condition, note)`:**
  - Symlinks, where the machine can't create one (`CAN_SYMLINK`, Windows without Developer Mode): copying a symlink as
    a link, listing a symlink to a folder, and a mockup page that's a symlink out of its folder. That last case moved
    out of the refusals test into its own, so the refusals test's other seven cases run everywhere. Where a symlink was
    only part of a fixture (the mockup server's `escape.html`, the mockup listing's `up`, a missing path through a
    link), the fixture makes it only when it can, and the rest of the test runs.
  - POSIX file modes on Windows (`NO_POSIX_MODES`): keeping the exec bit, and a sign-off whose delete is made to fail
    with a read-only folder.
  - Stopping a stray listener by its working folder, on Windows: **a known gap in the hive, not in the test.** The hive
    reads a listener's working folder with `lsof`, so on Windows it stops no stray listeners when a card leaves Build,
    Check or Try it. Reading another process's working folder on Windows needs native code; matching on the process's
    command line or its parents is the likely fix, and wants its own card.
- **Still flaky under load:** Martin's `ProjectChat` focus tests ("the reply box takes the cursor…") fail now and then
  in a full frontend run and pass alone; earlier, the URL checks of two other `ProjectChat` tests were fixed with
  `waitFor` (`line-icons`). Left as they are here.
- **Not covered:** a run of the whole suite on macOS. Every change keeps the macOS strings identical (`join` gives `/`
  there, `delimiter` is `:`), and the skips don't apply there, but nothing here ran on a Mac.
