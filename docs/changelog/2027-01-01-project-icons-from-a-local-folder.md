# Project icons from a local folder, in Pikaicons' two-tone style

A computer can now draw the project icons from Pikaicons too: where the git-ignored
`packages/frontend/src/icons/pika/projects/` has drawings, the page draws a project's mark from it, and the picker
offers only the icons it has. Each project keeps the icon it chose, since the ids stay. A fresh clone draws
`projects/`, as before.

## Detail
- Follows `line-icons-from-a-local-folder`, which left `projects/` alone. `pika.json`'s `projects` maps 109 of the 124
  ids to a Pikaicons name, names only, and `scripts/pika-icons.mjs` writes the drawings. `keptProjects` holds Beehive,
  which stays as `projects/` draws it: the person said the hive's icon stays, which was read to cover the Beehive the
  claude-hive project uses, and Pikaicons has no beehive.
- A run that finds no duo drawing writes nothing to `pika/projects/`, the kept Beehive included, and removes what
  is there: a folder of Beehive alone would be the computer's whole set, and its picker would offer one icon.
- 14 ids have no Pikaicons drawing and are left out of the picker on such a computer: anchor, bee, circuit-board,
  cooking-pot, flower, gamepad, guitar, handheld-console, joystick, sprout, sticky-notes, stylus, vinyl and
  wand-sparkles. Their files stay in `projects/`. Gamepad is left out because Game console takes Pikaicons' one
  gamepad, and Wand sparkles because Wand takes its one wand. Rejected: a stand-in drawing under the old name (an
  Anchor that shows something else), and removing the 14 from `PROJECT_ICONS` (a fresh clone would lose icons it can
  draw).
- A project whose id has no drawing there keeps `projects/`'s drawing, and its picker ticks no icon. The hive gives a
  new project the first icon in `PROJECT_ICONS`' order that no project uses (`nextProjectIcon`), over all 124, and
  Anchor and Bee are its first and third. So on such a computer the next new project gets one of the 14, and shows
  the repo's drawing until you pick. Rejected: the folder's own Folder for such an id, since two new projects would
  then share a mark. Still open: `nextProjectIcon` could pass over the ids a computer doesn't draw, but the backend
  doesn't know the page's folder.
- Four picks are Pikaicons' drawings of a brand's logo, used for what they show: `twitter` for Bird, `sketch` for Gem,
  `midjourney` for Sailboat, and Pikaicons has no other bird, gem or boat. Three are a stretch the person may want
  changed: `activity-square` for Heart pulse, `accessibility` for Person standing, `gaming-pad` for Game console.
- Two tones: Pikaicons' duo solid style marks its second tone with an opacity, and which layer is the larger differs
  by icon. The script measures both layers' ink in Chrome and makes the larger one the shape, in `currentColor`, so a
  mark keeps its 3:1 on the page (`project-marks-one-size-on-the-name`). Keeping Pikaicons' own roles was rejected:
  most marks would then be mostly the pale tone, which holds only 1.5:1. The pale layer is drawn first, whatever its
  place in the file: see-through there, it hides nothing, and opaque here it would (the pulse line of
  `activity-square` was gone). Where the smaller layer is part of an outline, as on Heart, Star and Shield, it shows
  as a pale edge on the shape.
- Atom and Smartphone have no duo solid drawing and use duo stroke, so they are outlines among filled marks.
- A duo drawing with a clip path or a mask is refused: the two layers are written as two passes over the file, and
  could not share one. None of the picks has one.
- Size and centre: `scripts/project-icon-ink.mjs` now holds the rule that `size-project-icons.mjs` had, and both
  scripts use it, so a mark keeps its size and place whichever set draws it. `pika/projects/ink.json` holds the ink
  edges, and `icons.ts`' `pickProjectIcon` never pairs one set's drawing with the other set's edge.
- The script checks each drawing with the same allowlists as the line icons, since `ui/ProjectMark` inlines it. A file
  put into `pika/projects/` by hand skips that check.
- The tests never read `pika/projects/` (`import.meta.env.MODE === "test"`), so the picker's tests count 124 icons on
  every computer. What the page draws from the folder was checked by looking: a sheet of all 124 beside their
  drawings, and the Projects page and Home on a scratch hive at 1440px and 390px.
- Not covered: `build-icon-preview.mjs` still shows `projects/` only.
