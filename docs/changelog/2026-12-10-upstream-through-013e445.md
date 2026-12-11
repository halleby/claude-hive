# Martin's commits through 013e445, ported by hand

The fork now has five of the 11 commits on Martin's main after `aa1618f` (6–10 Dec): Accept & land on main, the failing
test in Ship's error, the line for a message a hook blocks, the draft forms, and one part of the phone header. Six are
skipped. No merge commit marks upstream as merged: the next intake starts after `013e445` and reads this entry.

## Detail

- **`e6de291` Accept & land on main.** Try it's lit button on the card page and Home's main action, as in Martin's
  hive; the person picked it over keeping Accept lit. Fitted to the fork:
  - A step owed that doesn't run after the landing keeps Run the step lit. Accept & land on main then asks Land on
    main's own question and sends `owed`, which the server refuses to land without.
  - The card page draws it as the bar's main button even greyed, so the bar's reason line says why. Send back stays
    plain under the box, as `one-focus-per-lane-on-the-card-page` has it.
  - A press while the hive waits to restart goes through `startOrQueueLanding`, taken out of `land()` unchanged.
  - The phone had no dock here then, so Martin's dock part had nothing to fit. `2026-12-10-the-page-lines-up` adds one.
- **`f721750` the failing test.** Replaces the last 30 lines in Ship's error line. The fork's second run and its
  "Failed:" and "Failed in both runs:" lists stay, above the excerpt. `runToEnd` keeps 2,000 lines, up from 200. Known
  gap, also Martin's: dozens of failures in one file can fill the excerpt with × lines and leave the messages out.
- **`013e445` a message a hook blocks.** As written. A hook block used to end as "didn't return a report". The seeder
  keeps generated keys out of `made`, since `made` goes into every tester message. Rejected, as by Martin: passing
  the list through a file, which routes the secret around the person's scanner. Not covered: the committer's message
  and a project chat show the runner's own words, without a role.
- **`fc7fd50` draft forms.** As written: an edit made right as a draft arrives is no longer undone.
- **`91ba954`, one part.** On a phone, what scrolls into view stops below the pinned header. Martin measures the
  header in code and sets a style; here it is a token, since components carry no inline styles. "Catching up…", while
  it shows, isn't counted. The rest isn't taken: the fork's header was pinned already, and it has no comb.
- **Skipped, on Claude's recommendation** (asked whether to take any anyway, the person left it blank): `b240ee5` (one Stay quiet for the Mac and the iPhone: the fork
  has Windows toasts and an Android phone), `2f30848` (Settings in groups, built on that), `6e6a749` (which
  subscription to switch to), `1fac36e` and `62f8146` (iPhone only), and `60b4dbf` (stop what you started in the
  background: `roles/shared/hands-off.md` already says it).
- **Existing tests changed, with the person's yes:** 9 that pin Try it's buttons, `ship.test.ts`'s early-failure test
  (the error now starts at the failing test) and `apps.test.ts`'s kept-output test (2,000 lines).
- **Not verified:** a real hook block and a real landing from Try it, which need real sessions and a push. The scroll
  offset was measured in Chrome at phone width, not on the Android phone.
