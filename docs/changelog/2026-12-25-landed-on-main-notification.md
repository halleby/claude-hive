# A notification when a card lands on main

Each card that lands sends one notification: "Landed on main as abc1234." It has its own switch in Settings, Landed on
main, on by default, and reaches a paired phone the same way.
A landing you started and left, or one that Land by itself started, now tells you that it's through.

## Detail
- Ported by hand from upstream `ded03827`, onto this fork's Notifier.
- A card that landed with a step still owed sends none when it reaches Done: Home already listed it as "still owed", and
  that entry sent its own. `HiveDb.landedSince()` tells the two apart by time: such a card's `landed` event is older
  than its Done visit. No marker was added to the event and no index to the table.
- A landing is offered for 12 hours (`LANDED_NOTICE_MS`), so the list the notifier reads stays short. What had landed
  before the hive started is seeded as seen, so a restart never repeats one. A card that lands while the hive is down
  can't happen, since the hive does the landing.
- The notifier keeps a landing's key once it has seen it, so a landed card restored from the bin sends no second one.
- It isn't a Home entry and doesn't count in Home's count: nothing is asked of you.
