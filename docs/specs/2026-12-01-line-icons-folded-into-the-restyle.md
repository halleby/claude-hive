# Line icons on the restyle's Instrument look

Hive's 39 line icons, drawn for its own lane, lane action, card control, navigation and badge ids, go into the
frontend. They take the place of the restyle's drawn marks: on the status pills, the lane steps, the lane action
buttons, the Board's lane headers, the header and both ☰ menus. The SVGs and their `icons.json` are copied as they
are into `packages/frontend/src/icons/`, with Kubai Icons' MIT notice beside them. One `Icon` component draws an icon
by hive's id (`lanes.build`, `laneActions.retry`). The shared blocks take icons through props, so most call sites
change by one attribute. This card builds on top of the restyle (`restyle-hive-in-the-cockpit-s-instrument`), which
was already in Build when this brief was ready, so it builds only once the restyle is on main.

## Outcome

**What you get:**

- Every status pill shows its icon in place of its drawn mark: a hand for Needs you, a loader for Working, an
  octagon for Stopped, two branches for Versions, and a circle check for Done. This includes Compact's mark-only
  pills, "Running" on Sessions and Tokens, and the card header's pill.
- Lane action buttons show their action's icon in front of the words: in the lane bar, next to Send, on Home's
  entries, on error lines, on Stop, and on Start on an idea tile and on the Ideas page. The Board's lane headers and
  the card's lane steps show each lane's icon before its name. The header shows icons on New idea, the Projects
  filter, Usage and ☰. Both ☰ menus show icons on their items.
- A chat that asks shows the hand, on the project headings' Chat and in the project chat list. Build's checklist
  ticks and Settings' ▶ per sound become icons too.
- The 39 SVGs, `icons.json` and `LICENSE-ICONS` are in `packages/frontend/src/icons/`. Nothing from the icon skill's
  `work/` is copied, and neither is `preview.html` or `build-preview.mjs`.

**How to verify:**

- Open Home, the Board (By lane, Compact and By project) and a card page in Spec, Build and Try it, first in Light
  and then in Dark. Put each next to this card's mockup with **Icons: On**. Icons show where the mockup shows them,
  in the colour of the text around them. Every mark this spec replaces is gone: the pills' marks, the lane steps'
  tick, the asking dot, ☰'s drawn lines, the checklist's tick and dot, and the sound tiles' ▶. The checklist's
  waiting ring, the Projects filter's caret, the warning dots on ☰ and its Settings item, and the chat's spark stay.
- In the browser's accessibility tree, only the skipped lane step has a new name: a skipped Mockup step reads
  "Mockup, skipped". Every other name is unchanged: buttons are still "Retry" and "More", a Compact pill is still
  "Working", and no icon has a name of its own.
- `packages/frontend/src/icons/icons.json` and the 39 files in `svg/` have the same content as their copies in
  `C:\Users\rhj\ClaudeCode\hive-icons`, line endings aside (the repo converts them on checkout).
- `npm test` and `npm run typecheck` pass. The typecheck includes `icons.test.ts`'s `@ts-expect-error` lines, so it
  fails if the guard against a missing lane or lane action is gone.

## Key decisions

- **Built after the restyle is on main** (new). This card replaces the restyle's drawn marks and `MenuIcon`, so
  without them it has nothing to build on. Hive has no card dependencies, so three steps hold the order:
  - **Before sign-off:** once the restyle has landed, the spec writer re-reads this spec against main. It updates
    whatever moved: `MenuIcon`, `markOnly`, `asking`, `--icon-size`, `--color-faint`, the files touched, the tests
    named and the restyle's changelog slug. A new review then runs, and you sign off.
  - **At Plan:** this card's worktree still has the code from before the restyle, because main is merged in only
    when Build starts. So the planner reads the restyle's files from the base hive builds from (`origin/main`, or
    local main without a remote), with `git show <base>:<path>`, never from the worktree. If the base lacks
    `packages/frontend/src/components/ui/IconButton.tsx` or `.interface-design/system.md`, the planner reports
    `blocked` with "The restyle isn't on main yet".
  - **At Build:** the developer checks again after Build's merge of main, and blocks the same way. Retry carries on
    once the restyle has landed.
- **The set is copied as it is** (new). The 39 SVGs and `icons.json` go into `packages/frontend/src/icons/` unchanged,
  so copying a new version of the set is a plain diff. `LICENSE-ICONS` is the MIT notice from
  `~/.claude/skills/kubai-icons/LICENSE-ICONS`: hive-icons names this file, but doesn't have a copy of it.
- **One `Icon`, asked by hive's id** (new). `components/ui/Icon.tsx` takes a `name` such as `lanes.build`. The name's
  type comes from `icons.json`'s own keys. `icons.ts` assigns the JSON's `lanes` to `Record<Lane, string>` and its
  `laneActions` to `Record<LaneActionId, string>`, so typecheck fails if the set misses a lane or a lane action. No
  component imports an SVG file directly.
- **Inlined from the repo's own files** (new: the frontend's first `dangerouslySetInnerHTML`). Vite reads the SVGs as
  text at build time. `Icon` puts each file's inner markup into its own `<svg>`, so it can set the class, the size
  and `aria-hidden`. The icons take `currentColor`, which `<img>` can't do. `coins.svg` has a mask with a fixed id,
  so `Icon` adds `useId()` to that id, and two copies never share one. A test limits what the files may contain.
- **Icons go in through the shared blocks** (extends the restyle's `Badge`, `Button` and `IconButton`). `Badge`
  draws its tone's icon. `Button` and `ButtonLink` get an `icon` prop. `asking` draws the hand. The drawn
  `::before` marks and `MenuIcon` go. A lane action's call site changes by one attribute,
  `icon={`laneActions.${action.id}`}`, so an upstream conflict there stays one line. The changes reach 20 existing
  TSX files, most of them by one line.
- **Decorative everywhere, alone only where a symbol is alone today** (reuses the restyle's names). Every icon is
  `aria-hidden`, and the words stay the name. An icon stands without words in four places. ☰ keeps its
  `aria-label`. Compact's mark-only pill keeps its word as its name. The chat list's asking mark keeps
  "A question waits". The sound tile's play button keeps its `aria-label`, "Play <name>".
- **Sizes are tokens** (extends). The restyle's `--icon-size` (16px) is used beside 13px words. `--icon-size-md`
  (14px) is new, for 11px words, small buttons, pills and the lane steps. `--icon-size-sm` (12px) is new, for a small
  pill. `Icon`'s `size` prop (`lg`, `md`, `sm`) picks one, and only `Icon.module.css` reads them.
- **Tests that pin a drawn mark are rewritten to assert the icon** (breaking, for tests). This covers the marks
  pinned in `Badge.test.tsx`, `Button.test.tsx` (the asking dot), `IconButton.test.tsx` (`MenuIcon`),
  and `LaneSteps.test.tsx` (the ✓ and – by `data-status`), and any other test that pins a mark this spec replaces. No test is removed, skipped or loosened. The developer lists every
  test it rewrote in its report. Signing off this spec is the approval your rule on editing tests asks for.

## Goals

- Show lanes, lane actions and card states as shapes you can scan, in the same drawing in both themes.
- Replace the remaining glyphs and drawn marks with one set, so a mark no longer depends on a font or a hand-drawn
  CSS shape.
- Keep the reach into components small, since every TSX file touched can conflict with upstream later.

## Non-goals

- Icons on the lane names of tiles and mini tiles, Chat and Ideas on project headings (apart from the asking hand),
  Settings' Theme, and page titles. `icons.json` maps some of these, but they stay as they are.
- New or redrawn icons, or any change to the set. A change is made in `hive-icons` first, then copied.
- New card states. Stopped and Versions have their icons ready, but `cardBadge` still produces only Working and Needs
  you.
- Animating the loader. Every icon is static. The checklist's in-progress mark stops pulsing (see the checklist row),
  so the chat's spark is the one pulse left on the page.
- The favicon, the header's `HiveMark` and the notification image.
- Anything from `hive-icons/work/`: the skill's tools are under the source-available Kubai Icons License, which
  doesn't allow publishing them.

## Design

### The approved look

The approved mockup is `docs/mockups/use-the-line-icon-set-across-the-board-73b600/index.html`. It's the restyle's
mockup, with the icons added at the end of its `instrument.css`. With **Icons: Off** in its bar, it shows the restyle
without icons, for comparison. It shows Home, the Board, the card page in Spec, Build and Try it, and a Components
sheet (`#/sheet`) with every lane's buttons, the lane steps, Sessions, the checklist, the sounds and the whole icon
map. Where the mockup and this spec disagree, the spec wins.

### The icons folder (`packages/frontend/src/icons/`)

- `svg/`: the 39 files from `hive-icons/svg`, unchanged. Each is 24 × 24, drawn in `currentColor` at stroke 2.
- `icons.json`: unchanged, with its `about` line and the ids nothing uses yet (`theme`, `chat`, `ideas`).
- `LICENSE-ICONS`: Kubai Icons' MIT notice. It also covers the icon markup that the bundle inlines.
- `icons.ts`: the map and the markup. `IconName` is the union of `` `${group}.${id}` `` over the JSON's five groups.
  The markup comes from `import.meta.glob("./svg/*.svg", { query: "?raw", import: "default", eager: true })`, with
  each file's outer `<svg>` stripped. `iconMarkup(name)` returns one icon's inner markup.
- `icons.test.ts`:
  - Every value in `icons.json` names a file in `svg/`, and every file in `svg/` is named by at least one id.
  - Every `Lane` and `LaneActionId` has an entry.
  - Two `// @ts-expect-error` lines assign a map that lacks one lane, and a map that lacks one lane action, to the
    same `Record` types `icons.ts` uses. If that guard is gone, the expected error is gone too, and
    `npm run typecheck` fails without anyone editing `icons.json`.
  - Each file is one `viewBox="0 0 24 24"` `<svg>` that holds only `path`, `g`, `defs`, `mask` and `rect`.
  - No file has a `script`, a `style`, an `on…` attribute or an `href`.
  - Outside a `<mask>`, every stroke and fill is `currentColor` or `none`.

### `Icon` (`components/ui/Icon.tsx`)

`<Icon name="lanes.build" size="md" />` renders
`<svg class viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-size>` with the markup inside it. Any `id`
in the markup, and the `url(#…)` that points to it, gets the instance's `useId()` appended. The size defaults to
`lg`. `Icon.module.css` sets the width and height from the size token, with `flex: none`, and nothing else, so the
icon takes the text colour around it.

### The shared blocks

- **`Badge`.** Each tone draws an icon in front of the word. `needs-you` is `badges.needs-you` (hand), `working` is
  `badges.working` (loader), `stopped` is `badges.stopped` (octagon-x) and `versions` is `badges.versions`
  (git-compare). `done` is `lanes.done` (circle-check), since the set has no Done badge. `neutral` has none. The
  icon is `md`, or `sm` in a small pill. `markOnly` draws the icon alone, and the word stays in `aria-label` and
  `title`. The per-tone `::before` shapes in `Badge.module.css` go, and the gap stays. Every pill gets the icon,
  wherever it shows: tiles, mini tiles, Home's entry tag, the card header, Sessions' and Tokens' "Running", Try it's
  app state and Build's issue status.
- **`Button` and `ButtonLink`.** A new `icon?: IconName` draws the icon before the children: `lg`, or `md` at
  `size="sm"`. `asking` draws `badges.needs-you` in front of the words, and its `::before` dot goes. Callers that
  pass `asking` today (the project headings' Chat on Home and on the Board) don't change.
- **`IconButton`.** `MenuIcon` is removed. Both ☰ buttons pass `<Icon name="navigation.menu" />`. The warning dot
  stays.

### Where each icon goes

| Place | File | Icons |
| --- | --- | --- |
| Lane bar, next to Send, Try it's Send back row | `LaneActionButtons` | `laneActions.<id>` on each button |
| Home entries, and their Land on main confirm | `ForYouEntry`, `LandConfirm` | the same |
| Error lines | `ChatLog` | the same |
| Stop beside Send and under a chat | `Chat` | `laneActions.stop` |
| An idea tile's Start, and Start on the Ideas page | `CardTile`, `IdeaItem` | `laneActions.start` |
| A chat that asks, in the project chat list | `ProjectChatList` | ● becomes `badges.needs-you` (hand), `md`. Its `role="img"` and "A question waits" stay |
| Board's lane column headers | `pages/Board` | `lanes.<id>` before the name, in secondary text: `lg`, or `md` in Compact |
| Header | `NewIdea`, `ProjectFilter`, `UsageMeter` | `navigation.new-idea`, `navigation.projects-filter`, `navigation.usage` (muted, in front of the meters, in both of the meter's forms) |
| ☰ in the header | `HeaderMenu` | `navigation.menu`. Items: `navigation.projects`, `navigation.role-prompts`, `navigation.settings` |
| The card's ☰ | `CardMenu` | `navigation.menu`. Items: `navigation.sessions`, `navigation.tokens`, `cardControls.delete` |
| Lane steps | `LaneSteps` | `lanes.<id>` before each name, `md` |
| Build's checklist | `ChecklistView` | done `laneActions.accept` (check), in progress `badges.working` (loader), `md`. The in-progress dot's `data-pulse` goes with it, so the loader is static |
| Settings' sound tiles | `settings/SoundPicker` | ▶ becomes `laneActions.start` (play), `md` |

- **Menu items** (`HeaderMenu`, `CardMenu`) become a two-column grid: the icon at `lg` in secondary text, then the name
  with its note under it, as in the mockup. Delete card's icon takes the item's stopped ink. Only these two
  `.module.css` files change layout, apart from the shared blocks.
- **Lane steps.** The icon replaces the restyle's ✓ on past lanes. A past lane's link holds the icon and the name,
  and only the name is underlined on hover. The current lane stays selected. A future lane has a muted name and its
  icon in `--color-faint`. A skipped lane has a faint icon and its name struck through, and gets a visually hidden
  ", skipped", so its accessible name is "Mockup, skipped". The thin strip (`compact`) has no names, so it stays
  without icons.
- **The checklist's waiting ring** stays as the restyle draws it, since the set has no icon for it. Each item keeps its
  hidden "Done:", "In progress:" or "Waiting:".

### Tokens

`tokens.css` adds `--icon-size-md: 14px` and `--icon-size-sm: 12px` beside the restyle's `--icon-size: 16px`, in
hive's role layer. No colour token is added. Icons use `currentColor`, and the faint lane-step icon uses
`--color-faint`.

### Docs

- **`DESIGN-PRINCIPLES.md`, Look:** a new **Icons** bullet. It says:
  - The line set lives in `packages/frontend/src/icons/`, copied as it is from `hive-icons`, with its MIT notice.
  - A component asks `Icon` for an icon by hive's id, and never imports an SVG.
  - Icons stand in front of words. They stand alone in only four places, whose words stay the name: ☰, Compact's
    pill, the chat list's asking mark, and the sound tile's play button ("Play <name>").
  - Icons take `currentColor`, and their sizes are tokens.
  - A new icon is made in `hive-icons` first, then copied.
  - Nothing from the icon skill's `work/` is ever copied: its licence doesn't allow publishing it.
- **`CONCEPT.md`, The Page:** the four badges become pills with an icon and a word (hand, loader, two branches,
  octagon). Home's Chat while a chat asks shows the hand. "● needs you" stays as the state's name in prose, as the
  restyle left it.
- **`ARCHITECTURE.md`, Project Structure:** a `frontend/src/icons/` line, with `svg/`, `icons.json`, `LICENSE-ICONS`
  and `icons.ts`.
- **`.interface-design/system.md`:** the status pill, button, icon button, menus, lane steps and checklist patterns
  name their icons in place of the drawn marks. A new **Icons** pattern gives the sizes and the rule. "After an
  upstream merge" swaps state glyphs for a pill or an icon.
- **Changelog:** `docs/changelog/2026-12-01-line-icons.md`. It cites the restyle's entry (`2026-12-01-instrument-look`).
  It's this card's own entry, since this card ships on its own and not inside the restyle.

## Open questions

- **Q:** Should the Done pill take the Done lane's circle-check, as the mockup draws it? **Default:** yes. The set
  has no Done badge, and nothing in the set changes.

## Alternatives considered

- **Paste the brief into the restyle's Spec chat,** as Refine planned. The restyle was already in Build by then.
  Back to Spec would mean re-planning a build that's half done.
- **Hand this design to the restyle as an amendment** from its Try it, and park this card. Offered in Spec, and not
  taken: this card waits for the restyle and builds on top of it. Sign off once the restyle has landed.
- **From the spec review,** offered and not taken: merging main into this card's branch by hand before sign-off, or
  relying only on the two-file check and the spec keeper. Chosen instead: the planner reads the base, and this spec is
  re-checked and reviewed again against the landed restyle before sign-off.
- **Leave out the Ideas page's Start and the chat list's ●,** to touch two fewer files. Offered in Spec, and not
  taken: a lane action and an asking chat show the same icon everywhere they appear.
- **Build now on today's look.** The icons would go into the components the restyle is rewriting, and the two cards
  would conflict in every one of them at Ship.
- **`<img>` tags or CSS masks.** An `<img>` can't take `currentColor`. A mask needs a CSS rule per icon, which would
  repeat the map.
- **An SVG sprite with `<use>`,** or **`vite-plugin-svgr`.** A sprite needs ids in the files, which changes the set.
  The plugin adds a dependency for 39 files.
- **Parsing each file into React `<path>` elements.** This avoids `dangerouslySetInnerHTML`. But `coins.svg`'s mask
  would make the parser grow, and the test already limits what the files may contain.
- **An icon library such as `lucide-react`.** It adds a dependency, and the set drawn for hive's own ids would go
  unused.
- **An `<Icon>` child at each call site.** Every caller would then set its own gap and size. A `Button` prop keeps
  them in one module.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead, then 2 chunks in parallel.** The lead (Opus 5.5) checks that the restyle is on the base
  after Build's merge of main, and blocks if it isn't. It copies the set and builds `icons/icons.ts` with its test, `ui/Icon`, the tokens, `Button`'s `icon` and `asking`,
  `Badge`, `IconButton`, `LaneSteps`, `HeaderMenu` and `CardMenu`. This settles the `icon` prop.
- **Call sites (Sonnet 5.5):** `LaneActionButtons`, `ForYouEntry`, `LandConfirm`, `ChatLog`, `Chat`, `CardTile`,
  `IdeaItem`, `ProjectChatList`, `pages/Board`, `NewIdea`, `ProjectFilter`, `UsageMeter`, `ChecklistView` and
  `settings/SoundPicker`, with the tests of those files that pin a glyph.
- **Docs (Sonnet 5.5):** `DESIGN-PRINCIPLES.md`, `CONCEPT.md`, `ARCHITECTURE.md`, `.interface-design/system.md` and
  the changelog entry.
- **The lead integrates.** It compares the pages with the mockup in both themes, runs `npm test` and
  `npm run typecheck`, and gathers the rewritten tests into its report.
