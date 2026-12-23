# New idea opens on the last project used

New idea from the header opens on the project of the last idea added in this browser, with the cursor in Title, so
several ideas for one project need one pick. Ported from Martin's `0163c0f`, for one hive.

## Detail
- **Only a successful add is remembered,** never a pick or a Cancel. A project passed in, from the Board or an Ideas
  page, still wins, and its add is remembered too.
- **A remembered project the Projects filter hides, or that was removed, is skipped,** and not forgotten: show it again
  and New idea opens on it.
- **Martin's value holds the hive's address too,** since his page lists several hives. Here it's the project id alone.
