# Hive asides after an error line

A note the hive writes on its own clock is now an aside. It no longer takes a stopped card's way on away. A setup's end
after an error line, for example, leaves the card ■ stopped with Retry or the severe line's ways out on offer, and the
server takes Retry. Every reader of the lane's newest line skips asides through shared `wayOnLine`.

## Detail
- The asides are seven notes, each written with `Hive.addAside`: `endSetup`'s set-up, didn't-finish, hit-the-limit and
  "Preparing the worktree again didn't finish" notes, `retryOnLift`'s "… The worktree's setup runs again.", and
  `putBackAfterRestart`'s two notes. Each stores `aside: true` in the `chat` row and on the emitted `chat.message`
  item. Every other note stays `addNote` and still ends the stop, as `2026-12-16-way-out-for-stopped-cards` set it.
- The tester run's two "Putting the local data back failed" notes stay plain, as does `retryOnLift`'s "The <role>
  carries on.": a turn follows them.
- `ChatLog` also reads `wayOnLine` now. The spec's reader table missed it: it leaves the lead's error line out of the
  stacked log, and with `items.at(-1)` it drew the line twice when an aside followed.
- No backfill: rows stored before this carry no flag and read as plain lines. A card hidden this way before the change
  gets a plain Retry from Pause and Resume.
- Open question kept at its default: Park's failure notes ("Park didn't finish: …" and its put-back notes) stay plain.
  They follow your press. A follow-up card can make them asides.
- Rejected: marking press notes and making every other note an aside (150 `addNote` calls to sort, and a missed one
  brings settled error buttons back); reading the newest error line past every note (Edit's note must end a failed
  Send back's buttons); writing the error line again after the note (History would show it twice); matching notes by
  their words at read time (the words change, and the `stoppedCards()` SQL would repeat them).
