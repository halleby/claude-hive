# Line icons from a local folder, with the repo's set as the fallback

A computer can now draw hive's line icons from Pikaicons: where the git-ignored `packages/frontend/src/icons/pika/` has
a file, the page draws it in place of `svg/`'s, file by file. A fresh clone has no such folder and draws the repo's
Kubai set, as before. The Pikaicons drawings are never in this repo: most are paid, and their licence keeps them out of
a public one.

## Detail
- Follows `icons-master-copy-in-the-repo`: `svg/` stays the repo's set and the fallback, and its 60 files and their
  ids are unchanged. `pika.json` maps each file of `svg/` to Pikaicons' own name, names only.
  `scripts/pika-icons.mjs` writes `pika/` from a folder of Pikaicons' stroke files (`--from`), or fetches what is
  missing through Pikaicons' CLI with its owner's sign-in (`--fetch`), into `pika/source/`.
- The override is per file of `svg/`, so ids that share a file share a Pikaicons drawing too: Pause and Paused, the
  "back to" actions and Park. `pika.json`'s `ids` gives one id a drawing of its own, as `pika/<id>.svg`, with no new
  file in `svg/`: `navigation.next` has a numbered list, and Plan, which shares `list-ordered`, a checklist. On a
  fresh clone both still draw `list-ordered`.
- The tests never read `pika/` (`import.meta.env.MODE === "test"` in `icons.ts`), so the suite says the same with the
  folder and without it, and Ship's run in a worktree that copied the folder is the run a fresh clone gets. What the
  page draws from `pika/` is checked by looking: `npm run look -- --shoot`, which builds the page from the worktree.
- `ui/Icon` inlines the files with `dangerouslySetInnerHTML`, and `icons.test.ts` can't check files that aren't in the
  repo. So the script checks each drawing as it writes it, with allowlists: plain shapes, a fixed set of attributes,
  `currentColor` or `none`, `url(#…)` only to an id in the file. It refuses a file with anything else, and that icon
  keeps `svg/`'s. A file put into `pika/` by hand skips that check. `pika.test.ts` holds the check to made-up drawings.
- Pikaicons' files lean on the outer svg's `fill="none"`, which `innerMarkup` strips. The script gives each shape the
  outer svg's fill, unless the shape or a group around it has one. It refuses a file whose outer svg carries a stroke,
  or has no fill while a shape leans on it.
- The script removes a drawing from `pika/` when no folder has its file any more, so `pika/source/` keeps a copy of
  each file a run used, from `--from` as from `--fetch`. A run without the `--from` folder of an earlier one then
  finds the files. `--from` is read before `pika/source/`.
- `pika.test.ts` fails when `.gitignore` stops ignoring `pika/`. Nothing checks a commit for a paid drawing under
  another path: `preview.html` (git-ignored) and any comparison sheet inline them, and must stay out of the repo.
  A kept mockup lands on main, and earlier ones inline the line icons, so `CLAUDE.md` tells every session that a
  mockup, a sheet or a test takes its icons from `svg/`.
- A worktree gets `pika/` as a git-ignored local file the setup copies from the checkout; `CLAUDE.md` names the folder.
  A worktree without the copy draws the repo's set, so its look differs from the checkout's until it has one.
- Rejected: committing the free MIT part of Pikaicons as the fallback (about half the icons, so a fresh clone would
  mix two sets); a build-time alias to a folder outside the repo (a worktree couldn't copy it with the setup's own
  tool); `@pikaicons/react` as a dependency (the paid icons come through a signed-in CLI, not the package).
- One icon is new: `navigation.home`, Kubai's `inbox` in `svg/` and Pikaicons' `inbox-default` in `pika.json`, for
  Home in the left rail the desktop overhaul is building. Nothing draws it yet. `icons.test.ts` counts 61 files, with
  the person's OK.
- `docs/architecture/project-structure.md` said `svg/` holds 58 line icons. It held 60, as `icons.test.ts` and the
  folder's `README.md` said; the line now says 61.
