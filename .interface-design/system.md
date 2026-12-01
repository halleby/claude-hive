# Design System

Claude Hive in the cockpit's **Instrument** look. Source: claude-code-cockpit v0.60.0 `web/styles.css` (its token
blocks) and its spec `docs/specs/2026-11-28-dashboard-visual-overhaul.md`, in the cockpit repo. Hive's spec:
`docs/specs/2026-12-01-restyle-hive-fully-in-the-cockpit-s-inst.md`. The approved mockup, with a component sheet at
`#/sheet`: `docs/mockups/restyle-hive-in-the-cockpit-s-instrument-7c0b1a/index.html` (its `instrument.css` holds the
treatments). This file records only what hive uses.

## Direction

**Personality:** Precision & Density. A local tool that runs beside the cockpit and should read as the same instrument:
quiet surfaces, one blue accent, status colour only where something has a status.

**Foundation:** cool. Navy-graphite in Dark, cool white in Light.

**Depth:** borders-only. Hairlines and surface steps carry the structure; a shadow appears only on popovers.

**Feel:** sentence-case labels, mono tabular figures, status pills with a line icon, a status rail on a card's leading
edge, the project's colour as a 7px dot by its name.

## Tokens

`packages/frontend/src/styles/tokens.css` has two layers.

1. **Instrument primitives**, under the cockpit's own names and values, in the `:root` block headed
   `/* Layer 1: Instrument primitives (cockpit v0.60.0 web/styles.css) */`, and redefined for Dark in the first
   `:root[data-theme="dark"]` block. Copy a retuned cockpit value over 1:1. Only `tokens.css` reads them.
2. **Hive's role names**, which point at the primitives with `var()`. Components use only these. No hive name is ever
   renamed or removed, so CSS merged from upstream still resolves.

**The mix rule.** A state has one colour. Its tint (`-bg`) is `color-mix(in srgb, <colour> 14%, transparent)`, its
text (`-text`) is `color-mix(in srgb, <colour> 70%, var(--ink))`, and its border (`-border`) is 55% over transparent.
Accent text (`--color-accent-text`) is the accent 70% with ink. Every mix lives in `tokens.css`; a component never
writes `color-mix()`.

### Spacing
Base: 4px. Scale (`--sp-1`…`--sp-6`): 4, 8, 12, 16, 24, 32.

Hive's eight steps land on it: `--space-1` 4, `--space-2` 8, `--space-3` 8, `--space-4` 12, `--space-5` 12,
`--space-6` 16, `--space-7` 24, `--space-8` 24 (a half-step goes to the nearer cockpit step, a tie rounds up).

### Colors

| Hive token | Instrument | Light | Dark |
| --- | --- | --- | --- |
| `--color-page` | `--plane` | `#eef1f5` | `#0b0e14` |
| `--color-surface` | `--surface-1` | `#ffffff` | `#141922` |
| `--color-surface-muted` | `--surface-2` | `#f1f3f7` | `#1b212c` |
| `--color-selected-bg`, `--color-code-bg`, `--color-switch-off`, `--color-lane-future` | `--surface-3` | `#e4e8ee` | `#232b39` |
| `--color-surface-hands-off` | `--group-bg` | ink at 2.5% | white at 2.2% |
| `--color-border` | `--border` | ink-black at 12% | white at 7% |
| `--color-border-strong` | `--border-strong` | ink-black at 20% | white at 13% |
| `--color-text`, `--color-selected-text` | `--ink` | `#141922` | `#e8ecf3` |
| `--color-text-secondary` | `--ink-2` | `#454d5d` | `#a7b0c0` |
| `--color-text-muted`, `--color-text-subtle` | `--ink-muted` | `#5f6879` | `#8892a5` |
| `--color-faint` (hairline marks only, never text) | `--ink-faint` | `#a0a8b6` | `#566173` |
| `--color-primary-bg`, `--color-focus`, `--color-control-accent`, `--color-accent`, `--color-logo-accent`, `--color-switch-on`, `--color-picked-border`, `--color-lane-current`, `--color-usage-normal` | `--accent` | `#2364c8` | `#3987e5` |
| `--color-accent-text`, `--color-link`, `--color-link-hover` | accent 70% with ink | | |
| `--color-picked-bg`, `--color-bubble-own-bg` | `--accent-soft` | accent at 12% | accent at 14% |
| `--color-primary-text` | `--on-accent` | `#ffffff` | `#07101e` |
| `--color-working` | `--st-running` | `#178a4e` | `#33c17a` |
| `--color-needs-you`, `--color-notify-warning`, `--color-usage-warning` | `--st-waiting` | `#a86f00` | `#f5b120` |
| `--color-stopped`, `--color-usage-critical` | `--st-error` | `#d03b3b` | `#e2564f` |
| `--color-versions` | `--st-paused` | `#5b4cc7` | `#8b7bff` |
| `--color-done` | `--st-ended` | `#7a8598` | `#566173` |
| `--color-neutral` | `--st-idle` | `#64708a` | `#6b7688` |
| `--color-project-blue`, `orange`, `green`, `purple`, `pink`, `teal`, `amber` | `--sc-blue`, `orange`, `green`, `purple`, `pink`, `cyan`, `yellow` | | |
| `--color-project-slate` | its own (the cockpit has no slate) | `#5b6b82` | `#9aa7ba` |
| `--shadow-popover` | `--shadow` | | |
| `--color-row-hover` | `--row-hover` | | |
| `--color-switch-thumb`, `--color-switch-thumb-on` | `--knob`, `--knob-on` | | |

New hive names the Instrument needed: `--color-accent-text`, `--color-picked-bg`, `--color-picked-border`,
`--color-working`, `--color-needs-you`, `--color-stopped`, `--color-versions`, `--color-done`,
`--color-needs-you-border`, `--color-danger-border`, `--color-neutral` (with `-bg` and `-text`),
`--color-accent-border`, `--color-code-bg`, `--color-code-block-bg`, `--color-faint`, `--color-primary-hover`,
`--color-header-bg`, `--color-row-hover`, `--color-working-glow`, `--color-popover-bg`, `--color-popover-hover`,
`--shadow-popover`, `--color-bubble-own-bg`, `--color-bubble-own-border`, `--color-usage-warning-track`,
`--color-usage-critical-track`, `--color-usage-stale`, `--color-switch-thumb-on`.

**What differs by theme besides the primitives:** `--font-chat` (UI font in Light, mono in Dark), `--color-scheme`,
`--color-popover-bg` (`--surface-1` / `--surface-2`), `--color-popover-hover` (`--surface-2` / `--surface-3`),
`--color-done-text` (a 60% mix in Dark, which holds 4.99:1 where 70% measured 4.18:1), `--color-project-slate`, and
the comb's three cells (`--color-comb-cell`, `-new`, `-old`: ink over the plane at 3.5, 15 and 7% in Dark, 3, 13 and
6% in Light). Nothing else: `--decoration-link` (`none`), `--color-selected-*` and `--color-control-accent` are the
same in both.

**Martin's names stay.** His tokens keep his names in the role layer, with Instrument values, so his CSS modules
resolve and later merges conflict less: `--color-comb-cell`, `--color-comb-new`, `--color-comb-old` (ink over the
plane), `--comb-cell-size`, `--comb-generation`, `--comb-fade`, `--comb-leave`, `--color-activity-band` (ink),
`--activity-logo-size` (16px), `--activity-logo-dim`, `--activity-logo-turn`, `--activity-sweep` and the
`--history-*` sizes. None of his hex values is kept. What a restyle of his screens needs beyond them goes in the two
blocks headed "Martin's additions" at the end of the light set.

### Radius
Scale: `--r-1` 2px (meters, chips, inline code: `--radius-sm`), `--r-2` 6px (controls, pills, menus: `--radius-md`),
`--r-3` 10px (cards and panels: `--radius-lg`). `--radius-pill` (999px) is for circles only. A nested item takes its
container's radius minus the inset: a segmented item is `calc(var(--radius-md) - var(--segmented-inset))`.

### Typography
Font: system. `--font-ui` starts with "Segoe UI Variable Text", `--font-mono` with "Cascadia Mono"; on macOS they fall
back to SF. No font is bundled.

Scale: 1.25. `--fs-1` 11, `--fs-2` 13 (body), `--fs-3` 16, `--fs-4` 20, `--fs-5` 25. Hive's names: `--text-xs` and
`--text-sm` 11; `--text-md` and `--text-base` 13; `--text-lg` and `--text-xl` 16; `--text-2xl` and `--text-3xl` 20;
`--tokens-figure-size` 25.

Weights: 400, 500, 600 (`--weight-bold` is 600). Leading: body 1.45 (`--leading-body`), tight 1.25.

Figures are mono with `font-variant-numeric: tabular-nums`, set by the component.

## Patterns

### Status pill (`ui/Badge`)
- Tones: `needs-you`, `working`, `stopped`, `versions`, `done`, `neutral` (`data-tone`).
- 24px high (`--pill-height`), 20px at `size="sm"` (`--pill-height-sm`), radius `--radius-md`, 11px semibold, padding
  8px (4px small).
- Background is the state's tint, text its ink. An `Icon` in front of the word takes the pill's ink: `badges.needs-you`
  (a hand), `badges.working` (a loader), `badges.stopped` (octagon-x), `badges.versions` (git-compare, two
  branches), `lanes.done` (circle-check; the set has no Done badge). Neutral has no icon. md, or sm in a small pill.
- `markOnly`: a 20 × 20 square with the icon alone, `role="img"`, the word in `aria-label` and `title` (Board's
  Compact).
- Words are sentence case: "Needs you", "Working". Never a glyph in the text.

### Button (`ui/Button`, and `ButtonLink` for a link drawn as one)
- 32px (`--control-height`), 28px `compact`, 24px `size="sm"` (11px text). Radius `--radius-md`, 13px at 500.
- Secondary: transparent with a `--color-border-strong` hairline; `--color-surface-muted` on hover.
- Primary: `--color-primary-bg` with `--color-primary-text`; hover `--color-primary-hover` (accent 86% with ink).
- Ghost: no border, `--color-accent-text`.
- Danger: `--color-stopped-text` with a `--color-danger-border` (stopped at 50%); the stopped tint on hover. For Delete
  and Remove.
- Disabled: 45% opacity, nothing else changes.
- **Picked vs selected.** Pressed and alone (`aria-pressed="true"`: a question's answer, a feed's answer, the picked
  sound) is *picked*: `--color-picked-bg` with a `--color-picked-border` and ink text. Pressed inside a `Segmented`
  group is *selected*: `--color-selected-bg` (surface-3) with ink at 600. On its own, surface-3 is only 1.13:1 from
  surface-2, so a lone pick takes the accent tint.
- No recommended look: a question's recommended option is an ordinary button whose words end "(Recommended)"
  (Martin's `720153a`). The restyle's accent outline went with its token.
- `asking` (Chat while a project chat asks): the needs-you tint, `--color-needs-you-border`, needs-you ink at 600,
  and the `badges.needs-you` hand before the word. Never a ● in the text.
- `icon`: an `Icon` before the words, 16px, or 14px at `size="sm"`. Lane action buttons pass `laneActions.<id>`.

### Segmented control (`ui/Segmented`)
- `role="group"` with `data-segmented`: one `--color-border-strong` hairline box, `--segmented-inset` (2px) padding
  and gap. Items are borderless, 26px (`--segmented-item-height`), `--color-text-secondary`; the pressed one is
  selected. Buttons keep their `aria-pressed`.
- The lane steps (`LaneSteps`) draw the same control, with `lanes.<id>` at md before each name. A past lane is a link
  holding icon and name, and only the name underlines on hover. The current lane is selected. A future lane has a muted
  name and a `--color-faint` icon. A skipped lane has a faint icon and a struck-through name with a visually hidden
  ", skipped". The compact strip has no icons.
- Try it's Pass and Fail (`TestGuide`) draw the same box with 24px items, each with a drawn check or cross from
  `data-kind`. Pressed, Pass takes the done tint and Fail the stopped tint, as their pills would.

### Icon button (`ui/IconButton`)
- 32 × 32 (`--icon-button-size`), borderless, a 16px (`--icon-size`) inline SVG, `--color-text-secondary`;
  `--color-surface-muted` when hovered, open or current.
- ☰ is `<Icon name="navigation.menu" />`. Its `warning` mark is a 7px (`--warning-mark-size`) `--color-notify-warning`
  dot on the corner, ringed in `--color-page`. The accessible name stays on `aria-label`.

### Panel (`ui/Panel`)
- `--color-surface`, a `--color-border` hairline, `--radius-lg`, no shadow, 16px padding.
- Its head is at least 44px (`--panel-head-min-height`) with a 16px semibold title and a hairline under it across the
  panel.
- `tone="warning"`: the needs-you tint with its border and ink.

### Chip (`ui/Chip`)
- 20px (`--chip-height`), 11px, `--radius-sm`, a `--color-border-strong` hairline, `--color-text-secondary`. `mono`
  for values (a tool's name, a port); words stay in the UI font. `tone="accent"`: `--color-accent-border` with
  `--color-accent-text`.

### Switch (`ui/Switch`)
- A 36 × 20 track (`--switch-width`, `--switch-height`) at `--radius-md`, with a hairline, `--color-switch-off`; a
  12px knob (`--switch-thumb-size`) at `--radius-sm`, 3px in. On: `--color-switch-on`, knob `--color-switch-thumb-on`.
  The row is at least `--target-min`.

### Fields
- At least 32px, on `--color-page`, a `--color-border-strong` hairline at `--radius-md`, placeholder
  `--color-text-muted`. A textarea is in `--font-chat`. `TextBox` adds no class: each owner styles its field.

### Menus and popovers
- ☰, the card's ☰, Projects, New idea, folder suggestions: `--color-popover-bg`, a `--color-border-strong`
  hairline, `--radius-md`, `--shadow-popover`, 4px padding. Rows are 28px (`--menu-row-height`) at `--radius-sm`,
  `--color-popover-hover` under the pointer. This is the only depth on the page. Never a theme selector: the popover
  tokens differ by theme instead.
- Each item is a two-column grid: its icon (16px, `--color-text-secondary`) centred on the name's row, then the name
  with its note under it. Delete's icon takes the stopped ink, like its name.

### Icons (`ui/Icon`, `packages/frontend/src/icons/`)
- `<Icon name="lanes.build" size="lg|md|sm" />` draws a 24 × 24 line icon, stroke 2, in `currentColor`: 16px
  (`--icon-size`, beside 13px words), 14px (`--icon-size-md`, beside 11px words) or 12px (`--icon-size-sm`). Only
  `Icon.module.css` reads these tokens, and no colour token exists: an icon takes the ink around it.
- Six groups in `icons.json`: `lanes`, `laneActions`, `cardControls`, `navigation`, `badges` and `controls` (Earlier,
  Later, Move up, Move down, Add, Remove), 49 files. Martin's screens added `navigation.history`, `rulebook`,
  `make-phases` and `back`, `badges.limit-wait` and `waits-for`, and the `controls` group.
- The `<svg>` is `aria-hidden` and not focusable. `data-icon` carries hive's id, for tests and the tester, not as a name.
  Every `id` in a file gets the instance's `useId()` appended, so two copies never share one.
- An icon stands in front of words. It stands alone in four places, and its words stay its name: ☰ (`aria-label`),
  Compact's pill, the chat list's asking mark ("A question waits") and a sound's play button ("Play <name>").
- Still drawn, not icons: the checklist's waiting ring, the Projects filter's caret, the warning dots on ☰ and its
  Settings item, the activity line's logo (the header's mark), the comb, History's rail dots, the status rails and the
  project dot.
- **The rule:** ask `Icon` by hive's id, never import an SVG (`icons.test.ts` fails on it). `packages/frontend/src/icons/`
  is the set's master copy: a new icon is exported straight into its `svg/` with the icon skill's tools, run from a copy
  outside the repo, and mapped in `icons.json` (its `README.md` has the steps). The skill's tools are never copied in.

### Card tile, mini tile, Home entry: the status rail
- A tile is `--color-surface` with a `--color-border` hairline at `--radius-md`, padding 8px 12px (14px on the
  leading edge).
- The root carries `data-state` (`working`, `needs-you`, `stopped`, `versions`, `done`); `global.css` maps it to
  `--state-color`, `--state-tint`, `--state-ink` and `--state-border`, in the same pattern as `data-project-color`.
- The rail is a `::before` on the leading edge: 3px (`--rail-width`) on tiles and mini tiles, 4px
  (`--rail-width-wide`) on Home entries, in `var(--state-color)`. Needs you and stopped also take
  `var(--state-border)` (55%) on the card's border. An idea has no `data-state`, so no rail; a landed card's rail is
  done gray.
- Every Home entry is needs-you, a stuck card's too ("Try it · stuck"): its tile and mini tile show it that way, and
  nothing shows Stopped until that state exists. The mockup's red "Build · stuck" entry isn't taken.
- Pills on tiles are `size="sm"`; Compact shows the `markOnly` pill.
- By project tiles show the lane's name, the lane strip and the pill.

### Lane strip (`LaneSteps compact`)
- 4px segments (`--lane-strip-height`) with 2px gaps at `--radius-sm`: past `--color-lane-past` (accent 45% over
  surface-3), current 8px of `--color-lane-current` (accent), future `--color-lane-future` (surface-3).

### Meter (`UsageBar`, `UsageMeter`)
- A 4px track in the header (`--usage-meter-bar-height`, 56px wide), 8px on the Usage page, at `--radius-sm`. The
  fill is `--color-usage-normal` (accent), `--color-usage-warning` (amber) or `--color-usage-critical` (red); the track
  is its colour at 18% over surface-3 (`--color-usage-track`, `-warning-track`, `-critical-track`). A stale read fades
  to `--color-usage-stale`.
- On the Usage page, a failed read greys the last windows and tips by colour: every word and figure, warning and
  critical ones too, turns `--color-text-muted`, never an opacity, so the text keeps 4.5:1. The cockpit dims a stale
  gauge the same way.
- Beside it a muted 11px label and a mono figure in ink, or in the warning/critical ink.

### Chat
- Their bubble: `--color-surface-muted` with a hairline, at `--radius-lg`. Yours: `--color-bubble-own-bg` with
  `--color-bubble-own-border` and ink text; it needs no `--md-*` overrides. Labels are 11px muted UI text.
- An error line: the stopped tint with a 4px inset rail (`box-shadow: inset var(--rail-width-wide) 0 0
  var(--color-stopped)`) and stopped ink.
- The hive's notes: a muted line in the UI font, its label in `--color-text-secondary` at 600.

### Question (`PendingCard`)
- `--color-surface` with a `--color-needs-you-border` and a 4px needs-you rail, at `--radius-lg`. Inside a Home entry
  (`placement="entry"`): `--color-surface-muted`, a plain hairline, no rail of its own.
- Options are compact buttons, picked when pressed; the recommended one reads "Keep it as built (Recommended)", with no
  outline and no tag.

### Markdown (`ui/Markdown`)
- h1 20px, h2 16px with a hairline under it, h3 13px semibold. Inline code on `--color-code-bg` at `--radius-sm`,
  blocks on `--color-code-block-bg` with a hairline. Table headers muted 11px regular, rows on hairlines with no
  column rules.

### Header
- The brand (`HiveMark`, 20px, and the name at 16px semibold), Home and Board as 32px tabs (`--color-surface-muted`
  when current), Home's count as a needs-you-tinted mono figure, the Projects filter, then on the right the usage
  meter, New idea (primary, compact), ☰ and the version last. `HiveMark`'s top cell is filled in
  `--color-logo-accent`, the two lower cells are outlined in `--color-logo` (ink).

### Focus and motion
- Focus is a 2px `--color-focus` outline, offset 2px (`global.css`).
- Links have no underline until hovered. `global.css` writes both link rules as `:where(a)` and `:where(a:hover)`, so
  they have no specificity: a link drawn as a button (`ButtonLink`), a row or a tile keeps its own colour and stays
  without an underline under the pointer, since any class rule of its own wins. Never write a bare `a:hover` (0,1,1):
  it outranks every single-class rule. `ui/Button.test.tsx` guards it.
- A working session's mark is Martin's activity line (see its pattern), which replaced the chat's pulsing spark. The
  shared `data-pulse` (`hive-pulse`, `--pulse-duration`, `--pulse-spread`, `--color-working-glow`) stays defined in
  `global.css` with no reader for now: a new mark of work under way takes it, never a loop of its own. Build's
  checklist marks progress with the `badges.working` loader icon, static: it doesn't pulse.
- The other loops: the comb and the activity line, both still under the system's reduced-motion setting
  (`useReducedMotion()`, through `data-still`), and the Usage page's spinner while a read is being gathered, kept
  from main as it is. None of them is a mismatch to undo after a merge.

### Martin's screens (`docs/specs/2026-12-01-bring-in-martin-s-18-new-commits-in-the.md`)
His behaviour, drawn in this system. The approved mockup is
`docs/mockups/update-from-the-original-claude-hive-94d39e/` (`upstream.css`, each block named by his commit).

- **The comb** (`Comb`, behind an empty Home): a Game of Life on hexagonal cells, fixed behind the window and masked
  into the page at its edges. Its cells are ink over the plane (`--color-comb-cell`, `-new`, `-old`). A canvas can't
  read a `color-mix()` token: `getComputedStyle` hands it back unresolved. So each colour is read from a hidden probe
  whose class sets `color` to the token, as `rgb()` or `color(srgb r g b)`. While it shows, Home gives `Header`
  `clear`: no fill and no bottom line, filling back in over `--comb-leave`. Under reduced motion it is one still
  picture that ignores clicks.
- **The activity line** (`ActivityLine`, under a chat or a session's feed): the header's mark at
  `--activity-logo-size`, drawn as `HiveMark` draws it: the top cell filled in `--color-logo-accent`, the other two
  outlined in `--color-logo`. Its cells light in turn, and a band of `--color-activity-band` (ink) sweeps the muted
  words. A wait's line has neither and stands still, and so does every line under reduced motion (`data-still`).
- **The limit line** ("Waiting for the limit · resets 15:50"): `badges.limit-wait` at sm, secondary or muted 11px
  text, the time in mono tabular figures. On tiles, mini tiles and in the chat. The header meter's limit line is one
  line in the stopped tint with its border and ink, still the link to Usage, with a compact Retry all beside it.
- **The waits line** ("Waits for <title>"): `badges.waits-for` with the title as a link and the lane in a `Chip`;
  once that card is on main, "<title> is on main" with `lanes.done`. Start and Add & start are greyed with the reason.
  A phase after the first reads "Waits for phase n" with `badges.waits-for`.
- **The confirm row** (`ConfirmRow`, while a talk-lane session waits for your reply): a surface-muted box with a
  strong hairline at `--radius-md`; the hand in needs-you ink, the line at 600, then the action's own label as the
  primary button with its lane action icon, and Cancel. Esc closes it. The lane bar's status line above says "Spec
  ready" with `lanes.done`, or "Waiting for your reply: …" with the hand.
- **What you get, What done looks like, The idea** on Home: an inset surface-muted section with a hairline at
  `--radius-md`, a small secondary label at 600 over its list.
- **History's timeline**: days as small secondary labels; each visit a dot on a hairline rail (`--history-*` sizes),
  the current one larger with its status pill; an Amendment `Chip`; a sent-back line with its icon, never a ↩ glyph.
  The open visit's times sit in mono chips. Earlier and Later take `controls.earlier` and `controls.later`, the link
  back `navigation.back`.
- **The rulebook** on Projects: a heading with `navigation.rulebook`, the rules by role with each role's lane `Chip`,
  Edit; edited, a `TextBox` per rule with Remove (`controls.remove`), Add a rule (`controls.add`) and the "Add rules
  for" select. Labels are sentence case, never his uppercase tracked ones.

## Rules

- **Sentence case** everywhere. No `text-transform: uppercase`, and no `letter-spacing` but `0` or `normal`.
- **Status colours only as status**: green, amber, red and violet mean working, needs you, stopped and versions, and
  nothing else.
- **The project colour only as a 7px dot** (`ProjectDot`, `--project-dot-size`) by the project's name, never a rail,
  a stripe or a tile's border.
- **Mono tabular figures** for counts, percentages, tokens, money, ports and versions.
- **Accent text only through `--color-accent-text`**, never the raw accent: the raw accent falls to 3.91:1 on
  surface-3 in Dark.
- **Only `tokens.css` reads a primitive.** Components use role names; a role the Instrument needs that hive has no name
  for gets a new hive-style name in `tokens.css`.
- **No theme selectors** outside `tokens.css`: a rule that must differ by theme uses a role token whose two values
  differ.
- **Targets of 32, 28 and 24px**, which pass WCAG 2.2's 24px minimum. Text holds 4.5:1 in both themes; disabled
  controls are the only exception.
- **Sizes are tokens too.** No `px` appears in a module but the visually hidden pattern's `width: 1px` and
  `height: 1px`: a fold's head and chevron, a drawn mark, a rule's width each have a name in `tokens.css`, or are
  worked out from one. Icon sizes are `--icon-size`, `--icon-size-md` and `--icon-size-sm`.
- `styles/rules.test.ts` guards raw values, pixel sizes, primitives outside `tokens.css`, uppercase and letter-spacing,
  inline styles and theme selectors.

## Retired tokens

Kept defined, so upstream CSS still resolves; a new use is a mistake.

| Retired | Use instead |
| --- | --- |
| `--project-stripe-width` | a `ProjectDot` by the project's name |
| `--shadow-tile`, `--shadow-tile-hover` (both `none`) | a hairline, `--color-border-strong` on hover |
| `--tracking-label` (`0`) | sentence case, no letter-spacing |
| `--color-on-primary-code-bg`, `-border`, `-muted`, `-link` | nothing: your bubble is a light accent tint with ink text |

## After an upstream merge

1. Run `npx vitest run src/styles` in `packages/frontend`. Fix any raw value, pixel size, primitive, uppercase or
   letter-spacing it finds.
2. Search for the retired tokens: `grep -rnE 'project-stripe-width|shadow-tile|tracking-label|color-on-primary-'
   packages/frontend/src --include=*.css`. Replace each use as the table above says.
3. Search the new UI's text for state glyphs (● ▶ ■ ◆ ○ ✓ –) and swap each for a pill, an `Icon` or a
   `data-` attribute.
4. Compare the new UI with the patterns here: buttons, pills, rails, panels, popovers, fields, sentence case, mono
   figures. Restyle it to them, in its CSS module, with role tokens.
5. Check it in Light and Dark beside the cockpit and this card's mockup.

## Decisions

| Decision | Rationale | Date |
| --- | --- | --- |
| Two token layers, hive names kept | A cockpit retune copies over 1:1, and upstream CSS keeps resolving | 2026-12-01 |
| Status tints and inks as `color-mix()` | A tint follows the theme with no second table to keep in step | 2026-12-01 |
| Borders-only depth, a shadow only on popovers | The cockpit's instrument feel; shadows add weight without information | 2026-12-01 |
| `--color-accent-text` for text in the accent | The raw accent fails AA on raised grounds in Dark | 2026-12-01 |
| Selected in a group, picked when alone | Surface-3 alone is 1.13:1 from surface-2 | 2026-12-01 |
| The project colour as a dot, the state as a rail | Identity and status never share a channel | 2026-12-01 |
| System fonts, no Fontsource | The cockpit uses them; Segoe UI isn't ours to bundle | 2026-12-01 |
| `data-state` mapped in `global.css` | One place turns a state into its colours, as `data-project-color` does | 2026-12-01 |
| `Segmented` wrapper, Button selects on `data-segmented` | Callers keep `aria-pressed`; the group decides selected vs picked | 2026-12-01 |
| Compact as a `Switch` | The mockup draws it as one; it's an on/off setting, not a choice in a group | 2026-12-01 |
| One `data-pulse` on both marks of work under way | The mockup pulses the checklist's mark too; one keyframe and one reduced-motion rule cover both | 2026-12-01 |
| The checklist's loader is static, so the spark is the one pulse left | The line icon set has a loader icon; a pulse on it added motion with no information | 2026-12-01 |
| Line icons by hive's id, through one `Icon` | Pills, steps, buttons and menus share one set; a component never imports an SVG | 2026-12-01 |
| Martin's token names kept, with Instrument values | His CSS modules resolve, and the next merge conflicts less | 2026-12-01 |
| The recommended outline removed, with its token | Martin put "(Recommended)" in the button's words; two marks for one meaning | 2026-12-01 |
| Canvas colours read through a probe element | `getComputedStyle` hands back a `color-mix()` token unresolved | 2026-12-01 |
| The activity line replaces the chat's spark | Martin's moving line already marks a working session; two marks would compete | 2026-12-01 |
