# Claude Hive icons

This folder is the master copy of hive's two icon sets, both made with the `kubai-icons` skill:

- **The line icons:** 58 files that cover hive's lanes, lane actions, card controls, navigation, card badges, usage and
  list controls. Outline variant, stroke 2 (the style's regular weight, matched to text at 400), drawn in
  `currentColor` so they take the surrounding text colour in either theme.
- **The project icons:** 124 two-tone files, herdr's 108 and hive's own from before them. The shape is in
  `currentColor` and its details in `--icon-detail`, which `ui/ProjectMark` sets from the project's colour.

The files:

- `svg/`: one static SVG per line icon, 24 × 24, no script or stylesheet needed. `icons.test.ts` limits what a file may hold.
- `projects/`: one static SVG per project icon, 16 × 16, named by its id in `PROJECT_ICONS` (`packages/shared/src`).
- `icons.json`: which line icon each hive feature uses, keyed by hive's own ids (`Lane`, `LaneActionId` and the badges,
  from `packages/shared/src`). Some features share an icon, such as the three "back to" actions.
- `icons.ts`: the maps the page reads. Components draw a line icon through `ui/Icon` and a project's through
  `ui/ProjectMark`, and never import an SVG themselves.
- `preview.html`, git-ignored: every icon on a light and a dark panel. Build it from the repo root with
  `node scripts/build-icon-preview.mjs` after changing `icons.json`, `svg/` or `projects/`.

## Changing or adding a line icon

Pick a name from the skill's catalogue (`~/.claude/skills/kubai-icons/styles/line/CATALOG.md`). The skill's tools
stay outside the repo:

1. Copy `~/.claude/skills/kubai-icons/styles/line/` to a scratch folder outside the repo, and run `npm install esbuild`
   there.
2. In that folder, check the icons, then export them straight into this folder:

   ```bash
   node check.mjs --only name-a,name-b --out check-out/new
   node export.mjs --only name-a,name-b --stroke 2 --variant outline --color currentColor --out <repo>/packages/frontend/src/icons/svg
   ```

3. Map the new icons in `icons.json`, rebuild the preview, and run the frontend tests (`icons.test.ts` checks every
   file and every name).

## Changing or adding a project icon

1. Draw it, or pick a name, with the skill's two-tone style (`~/.claude/skills/kubai-icons/styles/duotone/`), from a copy
   outside the repo.
2. Render it at 16 × 16 with the shape in `currentColor` and the details in `var(--icon-detail, currentColor)`, and save
   it in `projects/` under its id.
3. Add the id and its name to `PROJECT_ICONS` in `packages/shared/src/index.ts`, in id order.
4. Run `node scripts/size-project-icons.mjs` from the repo root. It measures every file in the installed Chrome, gives
   it the same optical size and centre as the others in one outer `<g transform="matrix(…)">`, and writes the ink's
   left edge into `projectInk.json`. Then run the frontend tests. `--check` lists each icon's visual size at 24px and
   writes nothing.

## Licences

The icons are Kubai Icons' line and two-tone sets, published under the MIT licence (`LICENSE-ICONS`), and six two-tone
ones drawn with the skill (`atom`, `bird`, `chart-line-up`, `hexagon`, `palette`, `wand-sparkles`), which its licence
gives to whoever draws them. The skill's
tools are its own code, under the source-available Kubai Icons License, which doesn't allow publishing them: never
copy them, or their output folders, into this repo, git-ignored or not. This repo is public.
