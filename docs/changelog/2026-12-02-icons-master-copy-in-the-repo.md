# The repo's icons folder is the icon set's master copy

`packages/frontend/src/icons/` is now where hive's line icons live and change: a new icon is exported straight into its
`svg/` with the icon skill's tools, run from a copy outside the repo, and its `README.md` has the steps. The outside
`hive-icons` folder it used to be copied from is retired. The preview page is built by `scripts/build-icon-preview.mjs`.

## Detail
- Before retiring `hive-icons`, its `svg/` (49 files) and `icons.json` were compared with the repo's, ignoring line
  endings: identical, so nothing was copied in. Its `work/` folder (the skill's own tools, plus esbuild and old
  check-out output) was never part of the repo and still must never be: the tools are under the source-available Kubai
  Icons License, which doesn't allow publishing them, and this repo is public. The icons themselves are MIT
  (`LICENSE-ICONS`).
- `scripts/build-icon-preview.mjs` is the old `build-preview.mjs`, reading `packages/frontend/src/icons/` and writing
  `preview.html` beside the icons, which `.gitignore` keeps out. Its group list gained `controls` (List controls), which
  `icons.json` had and the old script skipped.
- Supersedes the "made in hive-icons first, then copied" rule of `line-icons`, in `DESIGN-PRINCIPLES.md`,
  `ARCHITECTURE.md`, `.interface-design/system.md` and `icons.ts`. Older specs and entries still say it, as written.
- `icons.test.ts` reads only `svg/*.svg` and `icons.json`, so the README and the ignored preview sit in the folder
  without changing what it checks.
