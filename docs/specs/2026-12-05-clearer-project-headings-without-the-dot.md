# Clearer project headings, without the dot

The 7px project dot goes from all 13 places it shows. In its place comes the **project mark**: the project's own icon
on a square block of the project's colour. You pick the icon on the Projects page, and a new project gets one assigned,
as with its colour. Home's In progress column also gets real project headings: a 2px ink rule opens each project's
group, and the name is set in the skin's heading face, well over the tile titles. The mark is one new `ui/ProjectMark`
component in three sizes, and the icons are a new `projects` group in hive's line icon set, made with the kubai-icons
skill.

## Outcome

**What you get:**

- On Home's In progress column, each project opens with a heavy ink rule and a heading: its mark, then its name in the
  heading face at 22px (Andon), clearly bigger than the 14px tiles. "In progress" steps down to a small label.
- No 7px dot anywhere. The mark sits by the project's name on Home, the Board, Projects, the Projects filter, the card
  page's band, Ideas, History, Sessions and Tokens, and on Home entries and phone tiles under the card state
  renamed **Pill, rail and icon**.
- An **Icon** picker on each project's panel on the Projects page, under Color. Every existing project gets an icon of
  its own, and a new project gets one nobody else uses.

**How to verify:**

- Open Home: every project group starts with a 2px ink rule, the first group too, and its heading is the mark and a
  name larger than the tile titles under it.
- On Projects, pick another icon for a project: its panel shows the new mark at once, and Home, the Board and an open
  card page in another tab show it without a reload. A reload keeps it.
- Add a new project: it gets an icon that no other project has.
- Open Home on a phone, or at 390px width. By project: each group opens with the 2px ink rule and the big heading. By
  status: the Projects list is a list of rows, each a small mark and the name at today's size, with no rule.
- Look through every page in all four skins, Light and Dark, Compact and at 390px width: no dot shows. Settings' Card
  state offers "Pill, rail and icon", and only under it do Home entries carry the mark.

## Key decisions

- **One `ProjectMark` replaces `ProjectDot`** (extends). A new `components/ui/ProjectMark.tsx` takes the project's
  `color`, its `icon` and a `size` (`lg` 24px, `md` 20px, `sm` 16px), and draws the icon through the existing `Icon` at
  its matching size (16, 14 and 12px). It keeps the dot's contract: decorative, `aria-hidden`, styled through
  `data-project-color`. `ProjectDot` and its module and test are deleted.
- **A full colour block beside the lamps** (diverges). DESIGN-PRINCIPLES keeps "a fill in a colour, with its own ink on
  it" for lamps, and the mark is built the same way. You chose the full block after the Mockup's palette page showed
  the clash. Orange and amber sit close to the amber needs-you lamp, closest in Dark and in the Swiss skin. The mark is
  told apart by its square shape, its icon, its fixed small size and its place: always by a project's name, never on a
  coupon stub.
- **The icon's ink is the skin's `--on-accent`** (new). A new role token, `--color-project-on`, points at it, so the
  ink is light in light themes and dark in dark ones. `styles/skins.test.ts` holds that ink to 3:1 on all eight project
  colours in every skin and theme. The lowest today is Andon Light orange, at about 3.8:1.
- **Project icons are an eighth group in the icon set** (extends). `icons.json` gains `projects`, keyed by the icon's
  id. Shared `PROJECT_ICONS` lists the same 48 ids with names, as `PROJECT_COLORS` does for colours. A `ProjectIcons =
  Record<ProjectIcon, string>` type in `icons.ts` fails typecheck when `icons.json` misses one, as `LaneIcons` does.
- **The icon lives on the project, assigned as its colour is** (extends). A `projects.icon` column, backfilled in
  `created_at` order. `nextProjectIcon` uses `nextProjectColor`'s rule: the first icon in `PROJECT_ICONS` order that
  nobody uses, then the least-used. `PATCH /api/projects/:id` takes `icon`. It rides on `ProjectSummary`, and as
  `projectIcon` beside `projectColor` on `ForYouItem` and `CardDetail`.
- **Home's groups open with a 2px ink rule** (new). Today a hairline sits between groups, and none above the first. Now
  a `--project-rule-width` rule in `--color-text` opens every group. It's a divider, heavier than the page's
  hairlines on purpose. Only Home's In progress column and the phone's By project groups draw it. The phone's By status
  keeps its hairlines, and its Projects list keeps quiet rows.
- **"Pill, rail and dot" becomes "Pill, rail and icon"** (extends). Only the label in `theme.tsx` changes. The stored
  value stays `pill`, so no browser's choice is lost. `data-card-mark="dot"` becomes `data-card-mark="project"` in
  `ForYouEntry`, `MiniTile` and `global.css`.
- **`--project-dot-size` retires and stays defined** (reuses). It follows `--project-stripe-width`: defined for
  upstream CSS, read by nothing here, and named in DESIGN-PRINCIPLES' upstream-merge search.

## Goals

- Each project reads as its own group on Home at a glance.
- One project mark, the same in every place, that tells projects apart by icon as well as colour.

## Non-goals

- Changing the project palette or its values.
- Home's waiting entries, apart from where they show the project.
- What Chat and Ideas on a project's heading do.
- Notifications, the favicon, `HiveMark` and the phone app's icons.
- Icons on Chat, Ideas or anything else that has none today.

## Design

### The mark

`ProjectMark` is an inline-flex square of `--project-mark-size` (24px), `-md` (20px) or `-sm` (16px), with
`background: var(--project-color)` and `color: var(--color-project-on)`. The `lg` and `md` blocks take `--radius-md`,
and `sm` takes `--radius-sm`. Inside is `<Icon name={`projects.${icon}`} size=…>`, so icon sizes stay with
`Icon.module.css`, as DESIGN-PRINCIPLES says. The new tokens go in `tokens.css` beside `--project-swatch-size`:
`--project-mark-size`, `--project-mark-size-md`, `--project-mark-size-sm`, `--project-rule-width` (2px) and
`--color-project-on`. They hold the same values in every skin.

| Place | File | Size |
| --- | --- | --- |
| Home's In progress headings, and the phone's By project groups | `components/HomeProjectHeading.tsx` | lg |
| The phone's By status Projects list | `components/HomeProjectHeading.tsx`, `size="row"` | sm |
| The Board: By lane's row and By project's panel | `components/ProjectHeading.tsx` | lg |
| A project's panel on Projects | `pages/Projects.tsx` | lg |
| The card page's band | `pages/Card.tsx` | md |
| The band on Ideas, History, Sessions and Tokens | `pages/Ideas.tsx`, `History.tsx`, `Sessions.tsx`, `Tokens.tsx` | md |
| The Projects filter's rows | `components/ProjectFilter.tsx` | sm |
| A Home entry, under Pill, rail and icon | `components/ForYouEntry.tsx` | sm |
| A phone's By status tile, under Pill, rail and icon | `components/MiniTile.tsx` | sm |

`MiniTile`'s `projectColor` prop becomes the project's color and icon, and so do its callers in `InProgressColumn` and
`PhoneHome`. Sessions and Tokens also pick `projectIcon` from the card. `cardState.ts` copies `project.icon` into
`detail.projectIcon` on `project.updated`, as it does the colour. `CardTile`'s `projectColor` prop is read nowhere and
goes.

### Home's In progress column

- **The groups:** `.column`'s gap grows to `--space-7`. Every `.project`, the first too, gets `padding-top:
  var(--space-3)` and `border-top: var(--project-rule-width) solid var(--color-text)`. The old hairline rule goes.
- **The heading:** `HomeProjectHeading`'s name is the `lg` mark, then the name in `--font-head`, `--text-2xl` and
  `--weight-head`, with `--leading-tight`. Chat and Ideas stay on the right, unchanged.
- **A quiet row:** `HomeProjectHeading` gets a `size` prop, `"heading"` (the default) or `"row"`. A row is the `sm`
  mark, then the name as today: `--text-md`, `--weight-semibold`, in the UI face.
- **The column's title:** "In progress" steps down to `--font-label`, `--text-md`, `--weight-label` and
  `--color-text-secondary`. Its count drops to `--text-sm`. The project names are now the loudest thing in the column.

### The phone's Home

`PhoneHome` draws its groups as `PhoneHome.module.css`'s `.section`, not as the column's `.project`, so it gets its own
rules.

- **By project:** each group's `HomeProjectHeading` is the big heading. `[data-by="project"] .section` takes the 2px
  ink rule, the first group too, with `padding-top: var(--space-3)`. The hairline on `.section + .section` no longer
  shows there.
- **By status,** the phone's default sort: its sections keep their hairline. The "Projects" list draws each
  `HomeProjectHeading` with `size="row"`, so it stays a quiet list of rows under its "Projects" title, with no rule.

### The other places

- **The Board:** `ProjectHeading`'s name takes `--font-head` at `--text-xl`, the heading weight and the `lg` mark. The
  path line and Compact's layout are unchanged.
- **The card band:** the `md` mark, then the name, still muted at its size today. `.project`'s `min-width` becomes
  `--project-mark-size-md`, so in a tight band the name still gives way first, down to the mark alone. On a phone the
  mark stands alone and the name stays for screen readers, as the dot does today.
- **Projects:** the panel's head is the `lg` mark and the name in the heading face. The Color swatches become squares
  with `--radius-md`, since the colour is now drawn as a block.

### The Icon picker

A new **Icon** fieldset sits under Color on each project's panel, built like Color: one radio per icon in
`PROJECT_ICONS` order, each in the same `.target`, with the icon's name for screen readers. An icon that isn't
picked is a 28px square holding the icon in secondary ink, with an inset hairline in `--color-border-strong` on hover.
A `--color-surface-muted` fill would be about 1.05:1 against the panel in Andon Light, too faint to see. The picked one is drawn
as the mark: the block in the project's colour with `--color-project-on` ink, and the picked colour swatch's ring. A
pick sends `PATCH { icon }` and shows at once, and a failed one puts the old pick back with an error line, as Color
does. `api.updateProject` takes `{ color?, icon? }`.

### The project icons

The set is the 48 the Mockup showed: anchor, atom, bee, beer, bird, blocks, book-open, briefcase, camera, cat,
chart-line-up, code, coffee, compass, fish, flame, flask, gamepad, gem, globe, graduation-cap, heart, hexagon, layers,
leaf, lightbulb, message-circle, mountain, music, package, palette, pen-tool, presentation, printer, puzzle, rocket,
shapes, smartphone, sprout, star, sticky-note, store, target, terminal, trophy, users, wand-sparkles and zap.

- **Five files are already in `svg/`:** book-open, lightbulb, message-circle, rocket and terminal. The `projects` group
  points at them, and no copy is made.
- **The other 43 are exported** into `packages/frontend/src/icons/svg/` with the kubai-icons skill's `export.mjs`
  (`--stroke 2 --variant outline --color currentColor`). The tool runs from a scratch copy outside the repo, as the
  folder's `README.md` says. The skill's tools and their output folders never enter the repo: they are under the Kubai
  Icons License, and this repo is public. The icons themselves are MIT (`LICENSE-ICONS`).
- **`PROJECT_ICONS`** in `packages/shared/src/index.ts` is `{ id, name }[]` in id order, such as `{ id: "sticky-note",
  name: "Sticky note" }`, with `ProjectIcon` as its id type. That order is the picker's and the assignment's.
  `icons.test.ts` checks that the `projects` group's keys are exactly `PROJECT_ICONS`' ids.
- `scripts/build-icon-preview.mjs` gains the group, and `README.md` and `icons.ts` count eight groups and 92 files.

### Storing and assigning the icon

- **The column:** `projects.icon TEXT` joins the migration list beside `color`. `HiveDb` backfills a missing or unknown
  icon in `created_at` order, counting the icons already stored and those assigned earlier in the same pass, as
  `backfillProjectColors` does.
- **The rule:** `isProjectIcon` and `nextProjectIcon` sit beside their colour twins in `db/projectColor.ts`. The two
  `next…` functions may share one least-used helper.
- **New projects:** `insertProject` picks the icon just before the insert, as it picks the colour.
- **The route:** `Hive.updateProject` checks `icon` against `PROJECT_ICONS`. An unknown icon is 400 "Pick one of the
  project icons." An empty body is 400 "Send a color, an icon or a notify switch." One `project.updated` follows any
  change, and every page already upserts the project from it.

### Tests and docs that change

- **Existing tests that pin the dot are rewritten** to assert the mark. They are `ProjectDot.test.tsx`, which goes
  with the component, the heading, tile, entry, card-state, Card, Sessions and Projects tests, `tokens.test.ts`'s
  `--project-dot-size` check, `icons.test.ts`'s 49 files and seven groups, and the 400 message's test. Each one is an
  existing test edited, so the build asks you first, as `line-icons` did.
- **DESIGN-PRINCIPLES.md:** the "project colour is a 7px dot" rule becomes the mark's rule, with its sizes and
  places. "Colour means status" names the mark as its one exception. The card band says "mark". The places where an
  icon stands alone gain two: the card band's mark when the name gives way (in a tight band and on a phone), and the
  Icon picker's radios, where the icon's name stays its name for screen readers. The card-state list says Pill, rail
  and icon. The upstream-merge step searches for `project-dot-size` too, and says `ProjectMark`.
- **CONCEPT.md:** each project has a colour and an icon, shown as its mark. You change both on Projects. The card
  state is named Pill, rail and icon. **PRODUCT.md:** Projects "with their colour, icon and rulebook".
  **ARCHITECTURE.md:** the Project row's `icon`, the PATCH body, and `svg/` (92 files).
- **DESIGN.md:** the Project Dot Rule and its Don't line become the mark's, recorded with impeccable.

## Open questions

- **Q:** The set holds five icons that already mean a hive feature: lightbulb (Ideas), rocket (Ship), message-circle
  (Chat), terminal (Sessions) and book-open (Rulebook). A rocket project beside a Ship stub may read as the lane. Leave
  those five out of the project set? **Default:** keep all 48, as the Mockup showed. The block sets a project's icon
  apart from a lane's.
- **Q:** "Pill, rail and icon" sits next to "Rail and icon", where "icon" means the state's icon. Name it "Pill, rail
  and project" instead? **Default:** "Pill, rail and icon", as the Mockup showed.
- **Q:** Which icons do your existing projects get? **Default:** the colour's rule, in `created_at` order: anchor, atom,
  bee and on. You then pick real ones on Projects. Matching icons to project names isn't worth its code.

## Alternatives considered

- **No colour (Mockup A):** no clash with the lamps, but projects are told apart by name only. You picked C.
- **A colour line (Mockup B):** colour only ever as a rule or an underline. The underline reads like a link.
- **C on a tint, or in ink on a neutral block:** both clash less with the lamps. You picked the full block after seeing
  all three side by side.
- **The big heading in both of the phone's sorts:** By status's Projects list would become a stack of 22px headings
  with nothing under them. You chose quiet rows there, and the big heading only in By project.
- **Picking from hive's whole icon set:** those icons mean lanes and actions. A separate `projects` group keeps that
  meaning, and the five shared files are the open question above.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 4 chunks.** The lead settles `PROJECT_ICONS`, the shared fields and `ProjectMark` with
  its tokens, then builds Home's column, the phone's Home and the Board heading. In parallel: a backend chunk (`db/index.ts`,
  `db/projectColor.ts`, `hive.ts` and their tests) and an icons chunk (the export, `icons.json`, `icons.ts`, the
  preview script, `README.md`, `icons.test.ts`). Then a frontend chunk swaps the dot in the other places and builds the
  Icon picker. Last, a docs chunk.
- **Opus 5.5 lead, Sonnet 5.5 for the backend, icons and frontend chunks, Haiku 5.5 for the docs.** The lead carries the
  `(new)` rule, the `(diverges)` block and the visual pass in four skins, two themes, Compact and 390px. The icons chunk
  needs care with the licence, so not Haiku.

## Amendments

- 2026-12-05: Dropped Settings' project switches from the mark's places, in the Outcome and the table. Main removed those switches in `2026-12-05-no-projects-filter-on-the-phone-and-every-project-notifies`, so there is nothing to mark.
- 2026-12-05: An unpicked icon in the Icon picker shows an inset `--color-border-strong` hairline on hover, not a `--color-surface-muted` fill. The fill is about 1.05:1 against the panel in Andon Light and can't be seen.
