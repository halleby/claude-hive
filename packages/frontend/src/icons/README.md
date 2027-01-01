# Claude Hive icons

This folder is the master copy of hive's two icon sets, both made with the `kubai-icons` skill:

- **The line icons:** 61 files that cover hive's lanes, lane actions, card controls, navigation, card badges, usage and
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
- `pika.json`: which Pikaicons drawing stands for each file of `svg/` and of `projects/`, by name only.
- `pika/`, git-ignored: this computer's own drawings of the line icons, which the page draws in place of `svg/`'s,
  and in `pika/projects/` of the project icons, drawn in place of `projects/`'s (see "Pikaicons on your own
  computer").
- `preview.html`, git-ignored: every icon on a light and a dark panel, with `svg/`'s beside it where `pika/` draws
  another. Build it from the repo root with `node scripts/build-icon-preview.mjs` after changing `icons.json`, `svg/`,
  `pika/` or `projects/`.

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

## Pikaicons on your own computer

The page can draw the line icons from [Pikaicons](https://pikaicons.com) in place of `svg/`. Most of Pikaicons is
paid, and its licence keeps the files out of a public repo, so they live only in `pika/`, which git ignores:

- **`pika/<file>.svg` is drawn in place of `svg/<file>.svg`,** by the same file name. Where `pika/` has no file, the
  page draws `svg/`'s. A fresh clone has no `pika/` and draws `svg/` throughout, and so do the tests, always: they never
  read `pika/`, so they say the same on every computer.
- **`pika.json` says which drawing stands for which file,** by Pikaicons' own names. It holds names only. Under
  `ids` it gives one id of `icons.json` a drawing of its own, written as `pika/<id>.svg` and drawn before the file's:
  the Next page has a numbered list there, while Plan, which shares its file, has a checklist.
- **`node scripts/pika-icons.mjs --from <folder>`** writes `pika/` from a folder of Pikaicons' stroke files, named
  `<name>.svg`. `--fetch` fetches what no folder has into `pika/source/`, through Pikaicons' own CLI; its owner signs in
  once with `npx pikaicons login`, in a terminal of their own. `--check` writes nothing and says what is missing.
- **`pika/source/` keeps a copy of each file a run used,** so a later run finds it without `--from`. A folder you name
  with `--from` is read first. A drawing whose file no run can find any more is removed from `pika/`.
- **The script checks each drawing** as `icons.test.ts` checks `svg/`, since `ui/Icon` inlines it: plain shapes in
  `currentColor`, nothing that runs or loads. It refuses a file that holds anything else, and that icon keeps `svg/`'s.
- **A worktree gets the folder as a copy** of the checkout's `pika/`, like any other git-ignored local file the page
  needs.
- **Never commit a Pikaicons file,** and never a mockup, a sheet or a test that inlines one: those take their icons
  from `svg/` and `projects/`.
  `pika.test.ts` fails if `pika/` stops being git-ignored. To change a pick, change its name in `pika.json` and run the
  script again.

### The project icons

The same script writes `pika/projects/<id>.svg`, which the page draws in place of `projects/<id>.svg`:

- **`pika.json`'s `projects` names the drawing of each project icon,** in Pikaicons' duo solid style, or in another
  where the value says so (`atom:duo-stroke`). The script looks for `<name>-duo-solid.svg` in the folders it reads, and
  `--fetch` fetches it in that style.
- **A drawing becomes two-tone as the files of `projects/` are.** Pikaicons marks the second tone of a duo drawing with
  an opacity. The layer with more ink becomes the shape, in `currentColor`, and the other its details, in
  `--icon-detail`: a project's mark holds 3:1 on the page by its shape, so the shape has to be the larger part. The
  pale layer is drawn first, since in Pikaicons' file it is see-through and hides nothing.
- **Each drawing gets the one size and centre every project icon has,** by the rule in
  `scripts/project-icon-ink.mjs`, measured in the installed Chrome as `size-project-icons.mjs` measures `projects/`.
  `pika/projects/ink.json` holds each one's ink edge. A drawing always takes its own set's edge.
- **`keptProjects` lists the project icons that stay as `projects/` draws them:** the script copies their files, so
  the set still holds them. Beehive is one: the claude-hive project uses it, and Pikaicons has no beehive. With no
  drawing to write, the script copies none and leaves `pika/projects/` empty: the kept icons alone are no set.
- **A computer with `pika/projects/` picks only from it.** Its picker offers the icons the folder has, and leaves out
  the ones Pikaicons has no drawing for. A project whose icon the folder doesn't have keeps `projects/`'s drawing
  until you pick another. A fresh clone has no folder and offers all of `PROJECT_ICONS`, as the tests always do.
- **The script needs Chrome and `playwright-core`** for the project icons only; `--check` measures nothing.

### The five styles

Pikaicons draws its icons in five styles: stroke, solid, duo stroke, duo solid and contrast. Settings' **Icon style**
picks one for every icon, or Standard, which is the page without the choice: the line icons in stroke and the project
icons in duo solid.

- **`pika/styles/<style>.json` holds every icon in one style:** the line icons by the names `pika/` gives them, and the
  project icons sized, placed and with their ink edge. The script writes the five files from `<name>-<style>.svg`
  (`<name>.svg` is the stroke style), and `--fetch` fetches each pick in every style.
- **Pikaicons hasn't drawn every icon in every style.** A chevron has a stroke drawing only. Such an icon is left out
  of the style's file, and the page draws it as Standard does. `pika/source/no-such-style.json` keeps what Pikaicons'
  CLI said it has none of, so a later `--fetch` doesn't ask again.
- **A line icon's second tone keeps Pikaicons' own opacity,** since `ui/Icon` draws in the text's colour. A project
  icon's second tone is `--icon-detail`: in the duo styles the layer with more ink is the shape, and in contrast the
  outline is. Stroke and solid have one tone.
- **The page fetches a style's file when the style is first picked** (`icons/iconStyle.ts`), so the five sets cost
  nothing until then. The choice shows only where the folder has a set. A kept project icon, Beehive, is `projects/`'s
  own in every style.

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

The icons in this repo are Kubai Icons' line and two-tone sets, published under the MIT licence (`LICENSE-ICONS`), and six two-tone
ones drawn with the skill (`atom`, `bird`, `chart-line-up`, `hexagon`, `palette`, `wand-sparkles`), which its licence
gives to whoever draws them. The skill's
tools are its own code, under the source-available Kubai Icons License, which doesn't allow publishing them: never
copy them, or their output folders, into this repo, git-ignored or not. This repo is public.

Pikaicons' drawings are not in this repo. Its free icons are MIT, and the rest are under the licence of whoever bought
them, which allows them in that person's own products and never in a public repo. `pika/` holds them on that person's
computer only.
