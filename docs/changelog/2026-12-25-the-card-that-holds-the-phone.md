# A card on Home shows a phone icon while it holds the phone

A session takes the Clau kit's phone lock before it uses the phone over adb. While a card's session holds it, the card's
tile or entry on Home has a small phone icon, so you see which card is testing on your phone.

## Detail
- The hive reads the lock's owner file and nothing else. It never takes, tries or ends the lock: a try would hold it for
  a moment, and could turn a waiting session away.
- The card is found by the folder the lock was taken from, inside the card's worktree. A hold taken from another folder,
  such as `clau-appkit` running a card's phone steps, shows on no card. Neither does your own hold (`--owner`).
- A session that uses adb without the lock shows nothing: the hive can't tell whose adb command it is.
- A holder that was killed leaves its file behind, so a hold counts only while its process lives, and until a minute past
  its end. The file's end has no date, so a hold of 24 hours or more reads as over too early.
- The icon is in plain ink: green, amber and red say how a card is doing.
- Only Home shows it. The Board's lines and the card page don't.
