# Claude Hive line icons

This folder is the master copy of hive's icon set: 105 line icons in eight groups, covering hive's lanes, lane actions, card controls,
navigation, card badges, list controls and project icons. They were made with the `kubai-icons` skill's line style: outline variant,
stroke 2 (the style's regular weight, matched to text at 400), drawn in `currentColor` so they take the surrounding text
colour in either theme.

- `svg/`: one static SVG per icon, 24 × 24, no script or stylesheet needed. `icons.test.ts` limits what a file may hold.
- `icons.json`: which icon each hive feature uses, keyed by hive's own ids (`Lane`, `LaneActionId` and the badges, from
  `packages/shared/src`). Some features share an icon, such as the three "back to" actions.
- `icons.ts`: the map the page reads; components draw an icon through `ui/Icon` and never import an SVG themselves.
- `preview.html`, git-ignored: every feature with its icon on a light and a dark panel. Build it from the repo root
  with `node scripts/build-icon-preview.mjs` after changing `icons.json` or `svg/`.

## Changing or adding an icon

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

## Licences

The exported icons are part of Kubai Icons' line set, published under the MIT licence (`LICENSE-ICONS`). The skill's
tools are its own code, under the source-available Kubai Icons License, which doesn't allow publishing them: never
copy them, or their output folders, into this repo, git-ignored or not. This repo is public.
