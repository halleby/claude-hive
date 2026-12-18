# Mockup versions to pick

The designer can build a real choice as two or more versions, each a subfolder of the card's mockup folder.
The Mockup panel and the Home entry list each version with Open ↗ and a Pick button. Pick asks first, deletes the other versions and makes the picked page the mockup.
The violet Versions state is gone. A card with versions to pick shows Needs you. Colour means status with three colours: green, amber and red.
The docs no longer plan one worktree, branch and port per version.

## Detail
- Revisits `2026-11-28-mockup-lane-and-designer-role`, which made mockups plain HTML pages that the hive serves. That is why a subfolder is enough.
- Rejected a worktree and a port per version: it needs a branch per version, a merge of the pick and a running app per version.
- Rejected Pick as a lane action with a picker in the lane bar: a lane action takes no argument, and a picker adds a pattern for one lane. Pick is a button by each version, as Keep it after all is.
- Rejected moving the picked version up to the card's folder: its links to shared files, such as `../style.css`, would break.
- Rejected taking versions out of the docs: the brief chose to build them.
- Constraint: the picked page stays in its subfolder, and files the versions share stay in the card's folder.
- Constraint: the designer hears of the pick only on your next message in Mockup, as one line before your words. The pick starts no turn.
- Constraint: Good · keep and Good · don't keep refuse with "Pick a version first." while versions wait, in the page and on the server.
- Constraint: a later `set_mockup` with a page or a link keeps `picked`. The designer works on in the picked folder and
  names its page again, and the spec writer must still hear which version you picked. Only a new set of versions
  clears it.
- Constraint: Pick resolves the card's folder with `realpathSync` and checks it is inside the worktree before it
  deletes, so a symlink in its path can't aim the delete elsewhere. A version's subfolder name is checked at
  `set_mockup` against `^[a-z0-9][a-z0-9-]*$`.
- Known gap: no screenshot of the picked version in History, though CONCEPT.md still says "kept as its screenshot".
- Known gap: no pinned comments on a version.
- Known gap: Retry after a pick doesn't tell the designer. Only a message you send does.
- Known gap: no cap on the number of versions.
- Closes the `docs/CLAUDE_TODO.md` item "Picking a mockup version is undefined".
