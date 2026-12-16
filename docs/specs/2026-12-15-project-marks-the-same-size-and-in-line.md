# Project marks the same size and in line with their names

The project marks on Home's column look like different sizes, and they sit at different places beside their names.
The design review found the main cause: the pale detail tone has 1.09–1.84:1 contrast on Andon's grey ground, so
half of each drawing disappears. This card fixes the marks in four parts. The tones get a narrow OKLCH lightness band
per theme, so the details read and every colour keeps a mark of its own. A script gives all 124 icon files one optical size and centre. `ui/ProjectMark` moves the
ink to the box's left edge. One new slot puts each mark's centre on its name's centre. The fix is in the tokens, the
icon files and two `ui/` components, so the Board, Projects, the card band, the filter and the phone get it too.

The look is the approved mockup: `docs/mockups/align-the-icons-in-the-project-pane-on-t-53e1dd/index.html` (Home's
column, Today beside New), `icons.html` (all 124 icons at 24, 20 and 16px), `phone.html` (390px) and `critique.html`
(the review). Where this spec's tones differ from the mockup's, the spec wins: each colour keeps part of its own
lightness in a narrow band, and the header's shell has its own band (see Tones).

## Outcome

**What you get:**

- Every project mark shows its whole drawing: the confetti, the steam, the handles and the flask base read on every
  ground a mark rests on, in all four skins, light and dark. A row under the pointer is left out: there the details
  can fade a little, and the shape still reads.
- All 124 icons look the same size at 24, 20 and 16px.
- Each mark's centre sits on its name's centre, and its ink starts at the column's edge, in line with the tiles and
  the folder mark.
- The folder mark is a 19.5px square at the same edge, centred on the folder's name.

**How to verify:**

- Open Home at 1440px and at 390px, and open the mockup's Home column page with Guides on. The app's column matches
  the mockup's New column: mark sizes, centres and left edges agree within 0.5px. The tones match the Tones section,
  not the mockup: the app's shape and tint agree with `skins.test.ts`'s sums within 1/255 per channel.
- Run `node scripts/size-project-icons.mjs --check` from the repo root. It lists all 124 icons with a visual size of
  14.7–17.0px at 24px (within 0.1px), and exits 0. A plain run after it changes no file.
- Open the Board, the Projects page, a card page and the Projects filter in all four skins, light and dark. The marks
  have the same size and tones as on Home, and each sits level with its name.
- Run the frontend tests. They pass, and they now fail a detail tone under 1.5:1 on any ground a mark rests on:
  `--plane`, `--surface-1` and `--surface-2`, and `--shell` and `--shell-2` in Andon light's header.

## The result

- **What:** The app: project marks with one optical size, centred on their names.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **Tones: a narrow lightness band per theme** (new). `[data-project-color]` in `tokens.css` maps each colour's own
  OKLCH lightness into a band 0.08 wide, and makes the tint a fixed step from the shape, with 60% of the chroma. This
  replaces today's lightness clamp and the tint's `color-mix(… white)`, a rule made for a white ground.
- **Size and centre live in the 124 files** (new). A script, `scripts/size-project-icons.mjs`, measures each icon in
  Chrome and writes one outer transform into its file. The picker's grid and every other place then get the fix with
  no code.
- **The script uses the installed Chrome through `playwright-core`** (reuses). The tester's browser already works
  this way (`@playwright/mcp` brings `playwright-core`). Nothing new is installed, and nothing is downloaded.
- **The left edge lives in `ui/ProjectMark`** (extends). A new `ink` prop, `"start"` by default, shifts the drawing
  left by the icon's ink edge, from a table the script writes. The picker's grid passes `"centre"`.
- **One slot puts a mark on its name** (new). `ui/MarkSlot` and the token `--project-mark-name-centre` replace four
  margin rules written four ways (`HomeProjectHeading`, `FolderRow`, `FolderHead`, `ProjectHeading`).
- **The folder square shrinks to 13/16 of the large mark** (diverges). DESIGN-PRINCIPLES says "the size of the large
  project mark"; that rule changes with this card. The full 24px square was the hardest edge in the column.
- **The picker button's ring takes no space** (reuses). Its 1px border pushed the mark 1px right on the phone. The
  ring becomes an inset `box-shadow`, as the picker's icon cells already draw theirs.
- **Four existing tests change with the rules they pin** (breaking). `skins.test.ts` pins the old tone formula,
  `tokens.test.ts` pins the three old tone tokens, `HomeProjectHeading.test.tsx` pins the old `.mark` margin, and
  `ProjectHeading.test.tsx` expects the name right after the mark, not after its slot. Each is replaced by an equally
  strict assertion of the new rule. Your sign-off is the yes for the first three edits, and your yes in Plan for the
  fourth; no other test changes.

## Goals

- One optical size for the 124 project icons at 24, 20 and 16px.
- Readable details on every ground a mark rests on, in every skin and theme.
- Each mark's centre on its name's centre, and its ink at the edge of the name's column.
- One rule for that placement, owned by one component.

## Non-goals

- New icons, or a change to what an icon shows.
- Chat's 23px shift with the Ideas count, the two chevron sizes, and the folder counts' two left edges.
- The folder-first order and the hairline (landed as `927162c`), and the mini tiles' track.
- Saving the critique to `.impeccable/critique/`, and fixing what `/impeccable doctor` reports.

## Design

### Tones

Each colour keeps part of its own lightness. The shape's OKLCH lightness is the colour's own, mapped into a narrow band
per theme. The tint is a fixed step lighter or darker than the shape, with 60% of the colour's chroma. One fixed
lightness for all colours, as in the mockup, would give three pairs the same mark (see Alternatives considered).

`tokens.css` replaces `--project-mark-lightness-min`, `--project-mark-lightness-max` and `--project-mark-tint-share`
with these tokens, and the `[data-project-color]` rule reads them:

- `--project-palette-lightness-min` (0.561) and `--project-palette-lightness-span` (0.259): the OKLCH lightness range
  of the 28 palette colours. They are the same in every skin and theme, as the palette is.
- `--project-mark-shape-lightness`: the band's low end. The palette's darkest colour maps to it.
- `--project-mark-shape-band`: the band's width, 0.08 everywhere. The palette's lightest colour maps to its top.
- `--project-mark-tint-offset`: the tint's lightness minus the shape's.
- `--project-mark-tint-chroma`: 0.6 everywhere.

```css
[data-project-color] {
  --project-mark-shape-l: calc(var(--project-mark-shape-lightness) + (l - var(--project-palette-lightness-min)) *
    var(--project-mark-shape-band) / var(--project-palette-lightness-span));
  --project-mark-color: oklch(from var(--project-color) var(--project-mark-shape-l) c h);
  --project-mark-tint: oklch(from var(--project-color) calc(var(--project-mark-shape-l) + var(--project-mark-tint-offset))
    calc(c * var(--project-mark-tint-chroma)) h);
}
```

`--project-mark-shape-l` is a plain token stream, so `l` resolves where it lands, inside `oklch(from …)`. If Chrome
refuses that, the build writes the sum inside each of the two functions.

| Where | Shape band | Tint offset | Set in |
| --- | --- | --- | --- |
| Light | 0.49–0.57 | +0.22 | `:root`, and the shell's `[data-page-colors]` reset |
| Dark | 0.66–0.74 | −0.23 | `:root[data-theme="dark"]` |
| Andon light's graphite shell | 0.72–0.80 | −0.24 | the `[data-shell]` island block |

Measured with `skins.test.ts`'s own colour sums, on every ground a mark rests on:

| Where | Shape on ground | Tint on ground | Shape on tint | Nearest two marks (OKLab) |
| --- | --- | --- | --- | --- |
| Light, four skins | 3.54:1 or more | 1.57:1 or more | 2.25:1 or more | 0.033 (indigo, violet) |
| Dark, four skins | 3.94:1 or more | 1.56:1 or more | 2.46:1 or more | 0.033 (indigo, violet) |
| The shell, on `--shell` and `--shell-2` | 4.01:1 or more | 1.58:1 or more | 2.40:1 or more | 0.033 (indigo, violet) |

One visible step is about 0.02 in OKLab. Today the nearest two marks are 0.010 apart in light and 0.037 in dark. The
detail contrast now differs a little by colour, and every colour stays above the floors.

The shell has its own band because the Projects filter opens in the header, on `--shell-2`. The dark band gives its
tint too little contrast there.

### Size and centre: the script and the 124 files

`scripts/size-project-icons.mjs` runs from the repo root, by hand, as `scripts/build-icon-preview.mjs` does. It opens
the installed Chrome headless (`chromium.launch({ channel: "chrome" })`) and draws each file in `icons/projects/`
large, with both tones in black. From the pixels it reads the ink's box, its density (ink over box area) and its
centre of mass. It then applies the rule the mockup picked ("Tint + weight", the `b` values in the mockup's
`icons.js`):

- **Scale:** the icon's visual size is `sqrt(w × h) × density^0.3`. Each icon scales to a visual size of 11.33 of 16
  units. Its ink box never passes 15.5 units, so ink stays inside 0.25–15.75.
- **Centre:** the point halfway between the ink box's centre and the centre of mass moves to (8, 8). A box that then
  passes 0.25–15.75 moves back inside.

The script writes the fix as one outer `<g transform="matrix(s 0 0 s tx ty)">` around everything in the file,
`<defs>` included, so masks scale with the drawing. It owns that one wrapper. It removes the wrapper before it
measures, so a second run writes the same files. The 49 files that already carry `translate(8 8) scale(1.083)
translate(-8 -8)` keep it, inside the new wrapper.

The same run writes `packages/frontend/src/icons/projectInk.json`: each id's ink left edge after the fix, in 16-units.
`--check` writes nothing. It lists each icon's visual size at 24px, and exits 1 when a file or the table differs from
what a run would write. Its scales match the mockup's `b` values within 0.01, and its offsets within 0.05 units.

`icons/README.md`'s "Changing or adding a project icon" gets a step: run the script, then the tests.

### Left edge: `ui/ProjectMark`

`ProjectMark` gets `ink?: "start" | "centre"`, `"start"` by default. With `"start"` it wraps the icon's markup in
`<g transform="translate(-left 0)">`, `left` from `projectInk.json`. The ink then starts at the box's left edge. The
box keeps its width, so the name stays where it is. An unknown icon takes the folder's edge, as it takes its drawing.
The picker's icon grid passes `ink="centre"`, so each icon stays centred in its cell. A transform attribute in the
markup is not an inline style, so DESIGN-PRINCIPLES' rule holds.

### On the name: `ui/MarkSlot`

The name's centre is halfway between the middle of its x-height and the middle of its capitals. The new token
`--project-mark-name-centre: calc(0.25ex + 0.25cap)` is that height above the baseline. `ex` and `cap` resolve in
the font of the element that uses the token, so it holds in every skin and at every size.

`ui/MarkSlot` (`size: "lg" | "md" | "sm"`, one child) is the one placement rule:

- The slot is a zero-height box, as wide as the mark, aligned on the name's baseline (`align-self: baseline`,
  `vertical-align: baseline`). It never sets the row's height.
- It is shifted up by `--project-mark-name-centre` with a relative offset, so the token resolves in the slot's font.
  The caller gives the slot the name's font, by inheritance or on the slot.
- Its child hangs from it: `position: absolute; left: 0; bottom: 0; translate: 0 50%`. The child's centre is then on
  the name's centre, whatever the child's height.

In flex and grid, only baseline-aligned items share a baseline. So each row in the table below also puts its name on
the baseline, as the mockup's `mock.css` does: `align-items: baseline` on a flex row, or `align-self: baseline` on the
name in a grid (`FolderRow`'s `.link`). The row's other items keep their alignment today. Those rows are
`flex-start` (`HomeProjectHeading`'s `.title`), `start` (`FolderRow`'s `.link`) and `center` (`Card.module.css`'s
`.project`, `ProjectFilter`'s `.pick`).

On a phone, `Card.module.css` puts the band's mark beside the card's title, and the project's name on the line below.
There the slot aligns on the title's first baseline, in the title's font, so the mark centres on the title's first
line.

A name that wraps keeps the mark on its first line, since flex and grid align on the first baseline. A row the mark's
box made taller than `1lh` keeps that height with `padding-block: max(0px, calc((mark - 1lh) / 2))`, as the mockup's
band and filter rows do. `--project-mark-first-line` is retired, and stays defined, as the file's other retired
tokens do.

The slot goes where a mark or folder mark stands by a name:

| Place | Component and CSS | Child |
| --- | --- | --- |
| Home's headings, the phone's lists | `ProjectMarkPicker`, `HomeProjectHeading.module.css` | the picker's button |
| The Projects page's rows | `ProjectMarkPicker`, `Projects.module.css` | the picker's button |
| The Board's headings | `ProjectHeading` | `ProjectMark` |
| Home's folder row, a folder's own Home | `FolderRow`, `FolderHead` | `FolderMark` |
| The card band, the pages' card band, the Ideas head | `Card.tsx`, `PageFrame`'s `CardBand`, `Ideas.tsx` | `ProjectMark` |
| The Projects filter's rows | `ProjectFilter` | `ProjectMark`, `FolderMark` |

`ProjectMarkPicker` puts its button in the slot itself. The button keeps its 32px target around the mark (44px on a
phone). Its own CSS sets `margin-inline-start: calc((mark - target) / 2)` on the desktop, and 0 on a phone, so the
target reaches past the mark as today. The popover still anchors to the button.

### Folder mark

`FolderMark`'s square is `--folder-mark-size: calc(var(--project-mark-size) * 13 / 16)`, 19.5px, with the `md` (14px)
folder icon inside. It stands in a 24px slot, at the slot's left edge, so the folder's name does not move. The square
is the same in all three places that draw it.

### Phone

The picker button's hover ring becomes `box-shadow: inset 0 0 0 var(--border-width) var(--color-border-strong)`, with
no border. The mark then starts at the button's edge, in line with the tiles. The ring looks as it does today.

### Tests and docs

- `skins.test.ts`: `markTones` makes the new tones from the new tokens. "Become the mark's two tones in one rule"
  asserts the new formula strings. The 3:1 and 2:1 checks stay. A new check fails a tint under 1.5:1 on `--plane`,
  `--surface-1` and `--surface-2`, for all 28 colours, all four skins and both themes, and on `--shell` and
  `--shell-2` in Andon's island. These are the grounds a mark rests on. The hover ground `--color-popover-hover` is
  left out: `--surface-3` in the dark skins and `--shell-3` in the island, under a Projects filter row while the
  pointer is on it. There crimson's tint falls to 1.25–1.41:1, and the shape keeps 3.17:1 or more. Another new check
  fails two marks nearer than 0.03 in OKLab, in each theme and in
  the island.
- `tokens.test.ts`: the dark block's allowed names lose the three old tokens and gain
  `--project-mark-shape-lightness` and `--project-mark-tint-offset`. The value check that pinned
  `--project-mark-tint-share` at `50%` and `34%` pins those two tokens' values in light and dark instead.
- `HomeProjectHeading.test.tsx`: the `.mark` margin assertion becomes an assertion that the mark stands in a
  `MarkSlot`.
- `ProjectHeading.test.tsx`: the check that the name follows the mark now finds the name after the mark's
  `MarkSlot`.
- New tests: `projectInk.json` has a number in 0–8 for every id in `PROJECT_ICONS`; `ProjectMark` shifts by it with
  `ink="start"` and not with `"centre"`; `MarkSlot`'s CSS holds the zero height, the baseline and the token.
- DESIGN-PRINCIPLES' "The project mark" gets the optical size, the centre on the name, the ink at the edge and the
  1.5:1 tint floor on the grounds a mark rests on, with a row under the pointer left out. "The folder mark" gets the 13/16 square. Its `[data-project-color="<key>"]` bullet (line 49) says
  the shape takes the colour's own lightness mapped into a narrow band per theme, and the tint a fixed step from it,
  with 60% of the chroma. `DESIGN.md`'s
  Project Mark Rule follows.
- A changelog entry, `docs/changelog/2026-12-15-project-marks-one-size-on-the-name.md`, records the rejected options
  below, the tone bands and their measured floors, and the shell's own band.

## Open questions

- **Q:** Should marks in tiles and lists also go into a `MarkSlot`? These are `CardTile`, `MiniTile`, `ForYouEntry`,
  `NextList`, `WaitParts` and `WaitsForPicker`, all `sm` beside UI text. **Default:** no. They get the new size,
  centre, tones and left edge from the files and `ProjectMark`. Their box stays centred on the row, as today.
- **Q:** Is the shell's band (0.72–0.80, tint −0.24) right? The mockup didn't show the header's filter.
  **Default:** yes. It clears every floor on `--shell` and `--shell-2`, with the shape still the loudest part.

## Alternatives considered

- **Scale each icon in CSS at runtime** (`getBBox()` in `ProjectMark`). It ignores masks, costs a layout per mark and
  flashes on load. Rejected for a one-time fix in the files.
- **Measure the paths in Node, without a browser.** Masks, strokes and clip paths make the sums wrong.
- **One fixed lightness per tone, with the merged pairs noted** (the mockup's tones). Orange and rust, cyan and aqua,
  indigo and violet would give the same mark (0.007–0.019 apart in OKLab). You picked the narrow band instead.
- **Change the hue or chroma of one colour in each pair.** It would change palette values that `tokens.css` and its
  tests pin, and the picker's swatches. You picked the narrow band instead.
- **One tone only** (the critique's question). It ends the drift, but it changes what every icon shows.
- **Move each mark 1.5px left** (the critique's own F5 fix). The ink would still start 0.75–3px in, by icon.
- **Ink edge in the files too.** The picker's grid would then show every icon off-centre in its cell.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk.** The lead builds the script and runs it over the 124 files, then the tones,
  `ProjectMark`'s `ink`, `MarkSlot`, `FolderMark` and the tests, and settles `MarkSlot`'s API. Then one subagent moves
  the places in the Design's table onto `MarkSlot`, including the picker's button, and checks each at 1440px and
  390px. The lead ends with the visual pass in four skins and two themes, and the docs.
- **Opus 5.5 lead, Sonnet 5.5 for the sweep.** The script and the tones carry the `(new)` decisions. The sweep applies
  a settled rule across ten CSS modules.

## Amendments

- 2026-12-15: How to verify's first bullet compares the tones with the Tones section, not the mockup. The spec's tones differ from the mockup's, so the old check could not pass.
- 2026-12-15: The (breaking) Key decision and Tests and docs name a fourth test edit, `ProjectHeading.test.tsx`. The name now follows the mark's slot, and the person gave the yes in Plan.
- 2026-12-15: The Outcome, Goals, Tones and Tests and docs limit the 1.5:1 tint floor to the grounds a mark rests on, and leave out a Projects filter row under the pointer. The person chose to keep it as built: there crimson's tint is 1.25–1.41:1, and the shape keeps 3.17:1 or more.
