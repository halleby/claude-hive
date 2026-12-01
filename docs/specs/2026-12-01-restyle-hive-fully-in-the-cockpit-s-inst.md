# Restyle hive fully in the cockpit's Instrument look

The fork's hive takes on the "Instrument" design system of claude-code-cockpit v0.60.0, in Light and Dark, so the
two tools that run side by side read as one. `tokens.css` gets a layer of the cockpit's own tokens, and hive's
existing token names point at them, so UI that comes in from upstream lands close to the look. Then every shared
component and every page is restyled to the approved mockup, in three stages on one card. `.interface-design/system.md`
records the system, so `/interface-design` can bring upstream's UI back to it after each merge. What each page shows,
its lane actions and its behaviour stay as they are.

## Outcome

**What you get:**

- Every page in the Instrument look, in both themes: navy-graphite surfaces in Dark and cool white in Light,
  hairline panels with no tile shadows, one blue accent, Segoe UI Variable and Cascadia Mono, a 1.25 type scale and a
  4px grid. Match system still follows Windows.
- Card states as status pills (a drawn mark, a sentence-case word, a tint) on the cockpit's colours: Working green,
  Needs you amber, Stopped red, Versions violet, Done gray. Tiles, mini tiles and Home entries carry a status rail in
  the same colour, and a project's colour is a 7px dot by its name.
- `.interface-design/system.md`, which records hive's Instrument system for `/interface-design`, and docs that say what
  the look now is.

**How to verify:**

- Put each page next to the cockpit at http://127.0.0.1:4319, first in Light and then in Dark. Check Home, Board (By
  lane, Compact and By project), the card page in every lane, Sessions, Tokens, Usage, Projects, Role prompts,
  Settings, Ideas and a project chat. The surfaces, borders, accent, fonts, pills, buttons, menus, switches and meters
  match, and Home, Board and the card page in Spec, Build and Try it match the approved mockup. If the cockpit isn't
  answering, the comparison with it is `cant-verify`, and the approved mockup is the reference instead. A lane with no
  card to open is `cant-verify` too.
- Run a contrast check (axe DevTools, or a script over the DOM) on the same pages in both themes. No text is below
  4.5:1, apart from disabled controls.
- Set Theme to Match system and change `prefers-color-scheme` between light and dark: the page follows without a
  reload. A session emulates the change in the browser. Switching Windows' own app mode is yours to try in Try it.
- `npm test` and `npm run typecheck` pass. Add `color: #fff`, `text-transform: uppercase` or `var(--surface-1)` to any
  `.module.css`, and the styling-rules test fails.

## Key decisions

- **Two layers in `tokens.css`** (new). The first layer holds the Instrument primitives under the cockpit's own names
  and values (`--plane`, `--surface-1…3`, `--ink…`, `--accent`, `--st-running…`, `--sc-*`, `--fs-*`, `--sp-*`,
  `--r-*`, `--dur-*`), copied from the cockpit's `web/styles.css`. The second layer is hive's role names, which point
  at the primitives with `var()`. The dark block redefines only primitives, plus `--font-chat` and the few role tokens
  that really differ by theme. When the cockpit retunes a value, copying it over is a 1:1 diff.
- **Hive's names stay, and components use only them** (extends `2026-11-26-css-design-tokens`). No hive token is
  renamed or removed, so upstream CSS still resolves, and now resolves to Instrument values. Only `tokens.css` uses
  the primitives, and the styling-rules test guards that. Where the Instrument needs a role hive has no name for, it
  gets a new hive-style name, such as `--color-working` for a state's mark and rail, or `--shadow-popover`.
- **Status tints and inks mixed with `color-mix()`** (new). Each state gets one colour. Its tint is 14% of that colour
  over transparent, and its text is 70% of it mixed with `--ink`, as in the cockpit. This replaces the hand-picked
  `-bg` and `-text` pairs per theme, so a tint always follows the theme. It needs Chrome or Edge 111+, Safari 16.2+ or
  Firefox 113+.
- **Three stages, and TSX changes only where the markup must change** (extends). The stages are tokens, then the
  shared components, then the pages. The restyle goes into the CSS modules. TSX changes only for markup the look
  needs: the pill's mark, `data-state` for the rails, the project dot, inline SVG icons and the header's order. An
  upstream conflict in a CSS module can be resolved again from `system.md`, while a conflict in TSX touches behaviour.
- **System fonts, and Fontsource goes** (diverges; reverses the bundled fonts of `2026-11-30-dark-theme`). `--font-ui`
  and `--font-mono` take the cockpit's stacks, which start with Segoe UI Variable Text and Cascadia Mono. We remove
  `@fontsource/inter` and `@fontsource/jetbrains-mono` from `packages/frontend/package.json` and `main.tsx`. Nothing
  loads from the network, and no dependency is added.
- **A status pill with a drawn mark and a sentence-case word** (diverges from CONCEPT's The Page). `Badge` draws ●, ▶,
  ■, ◆ or ○ from its tone in CSS, and its word reads "Needs you" or "Working". In Compact a tile shows the mark alone,
  and the word stays as its accessible name. Other glyphs that mark a state in text become drawn marks too: Chat's ●,
  "▶ running", the lane steps' ✓ ● – and the checklist's ▶.
- **Tests that pin what this spec changes are rewritten to assert the new design** (breaking, for tests). That covers
  the old words (about 75 lines in 15 test files), the stripe and the dot (`ForYouEntry.test.tsx`), token values
  (`HiveMark.test.tsx`'s dark logo colour), restyled CSS declarations (about 41 assertions in 7 files), and Compact's
  role (six assertions in `Board.test.tsx`). **No test is removed, skipped or loosened**, and the developer lists every
  test it rewrote in its report. Signing off this spec is the approval your rule on editing tests asks for. Markup and
  CSS follow the design, never an old assertion.
- **A status rail on cards, and the project colour as a dot** (diverges; reverses the stripes of
  `2026-11-28-project-colors`). Tiles and mini tiles get a 3px rail on their left edge, and Home entries a 4px rail,
  in the state's colour. The project's colour shows as a 7px dot by its name, everywhere, and never as a rail. Ideas
  tiles have no rail.
- **Dark's highlights turn accent blue** (diverges; reverses Amendment 1 of `2026-11-30-dark-theme`). In both themes,
  primary buttons, the focus ring and the recommended outline are filled or drawn in the raw accent. Text in the
  accent (links, ghost buttons, the recommended option's words) takes its own ink, a new `--color-accent-text`: 70% of
  the accent mixed with `--ink`, as the status inks are. The raw accent as text falls to 3.91:1 on `--surface-3` in
  Dark. Links have no underline until you hover them. Your own chat bubble becomes an accent tint with ink text.
  Chats stay in the UI font in Light and in mono in Dark.
- **Selected in a group, picked when alone** (diverges from the cockpit). Inside a segmented control (By lane / By
  project, the lane steps), the selected item is `--surface-3` with ink text, as in the cockpit, and its neighbours
  make it readable. A pressed thing that stands alone (a question's picked answer, a feed's picked answer, the picked
  sound) takes the accent tint with an accent border. On its own, `--surface-3` is only 1.13:1 from `--surface-2`. A
  picked recommended option keeps its accent outline.

## Goals

- One visual language across hive and the cockpit, in both themes.
- A recorded design system that later upstream merges are brought back to.
- Text that meets WCAG AA (4.5:1) in both themes. Disabled controls are the only exception.
- Every page, lane action and behaviour kept.

## Non-goals

- The cockpit's own data features: the ribbon's figures, History's sections and table views, the Settings index, and
  skeleton loaders.
- Changes to what hive does: lane actions, data, routes and the theme choices.
- Astryx or any other UI library, and any new UI dependency.
- Changes to the cockpit, offering the look upstream, or keeping merges free of conflicts.
- The favicon and the notification image. They keep their fixed orange, so the tab icon and the header's blue mark
  differ. The brief accepts that.
- New card states. `cardBadge` still produces only Working and Needs you. The pill and the rail support Stopped,
  Versions and Done, but nothing shows Stopped or Versions until those states exist.

## Design

### The approved look

The approved mockup is `docs/mockups/restyle-hive-in-the-cockpit-s-instrument-7c0b1a/index.html`. It shows Home,
Board, the card page in Spec, Build and Try it, and a component sheet (`#/sheet`), in both themes. Its
`instrument.css` holds the treatments to copy. As with the cockpit's own spec, the mockup sets layout and visual
treatment only. Copy and behaviour count only where this spec names them, and where the mockup and this spec
disagree, the spec wins. One example: the mockup selects on `:root:not([data-theme="dark"])` for menus, which hive's
rules forbid, so menus use popover tokens instead (below). The pages the mockup doesn't draw keep their own layout.
They are built from the same components and checked against the cockpit's matching views: its Sessions table, its
Settings and its usage gauges.

### Tokens (`packages/frontend/src/styles/tokens.css`)

**Primitives** are copied by name and value from the cockpit's `:root` (dark) and `[data-theme="light"]` (light)
blocks, in hive's order: the light values go in `:root` and the dark values in `:root[data-theme="dark"]`. That
includes the surfaces, borders, ink, accent and `--on-accent`, the six `--st-*` and the `--sc-*` session colours, `--group-bg`,
`--knob`/`--knob-on`, `--shadow`, `--row-hover`, and the type, space, radius and motion scales. The chart, model-chip
and heatmap tokens are left out, since hive draws no charts. **Role tokens** point at the primitives:

| Hive tokens | Instrument |
| --- | --- |
| `--color-page`, `-surface`, `-surface-muted` | `--plane`, `--surface-1`, `--surface-2` |
| `--color-surface-hands-off` | `--group-bg` (a 2–2.5% wash) |
| `--color-border`, `-border-strong` | `--border`, `--border-strong` |
| `--color-text`, `-text-secondary`, `-text-muted` and `-text-subtle` | `--ink`, `--ink-2`, `--ink-muted` |
| `--color-primary-bg`, `-focus`, `-recommended` (the outline), `-control-accent`, `-accent`, `-logo-accent` | `--accent` |
| `--color-accent-text` (new), `--color-link`, `-link-hover` | accent 70% mixed with `--ink` (5.58:1 on `--surface-3` in Dark) |
| `--color-primary-text`, and `--color-on-primary-*` for text on the accent | `--on-accent` and its mixes |
| `--color-selected-bg`, `-selected-text` | `--surface-3`, `--ink` |
| `--color-picked-bg`, `-picked-border` (new) | `--accent-soft`, `--accent` |
| `--color-working`, `-needs-you`, `-stopped`, `-versions`, `-done` (new) | `--st-running`, `-waiting`, `-error`, `-paused`, `-ended` |
| `--color-<state>-bg`, `--color-<state>-text`, `--color-stopped-border` | 14% tint, 70% ink mix, 55% border mix. In Dark, `--color-done-text` is a 60% mix: at 70% it measures 4.18:1 on its tint over `--surface-2`, and at 60% 4.99:1 |
| `--color-project-blue`, `orange`, `green`, `purple`, `pink`, `teal`, `amber` | `--sc-blue`, `orange`, `green`, `purple`, `pink`, `cyan`, `yellow` |
| `--color-project-slate` | its own value, `#5b6b82` light and `#9aa7ba` dark (the cockpit has no slate) |
| `--color-usage-normal`, `-warning`, `-critical` (the meter fills) | accent, needs-you, stopped |
| `--color-usage-normal-text`; `-warning-text`, `-critical-text`; `-warning-bg`, `-critical-bg` | `--ink`, as the cockpit's gauges draw the figure; the needs-you and stopped inks; their tints |
| `--color-switch-on`, `-off`, `-thumb` | `--accent`, `--surface-3`, `--knob` |
| `--color-lane-past`, `-current`, `-future` | accent 45% over `--surface-3`, `--accent`, `--surface-3` |
| `--color-notify-warning` | `--st-waiting` |
| `--shadow-tile`, `-tile-hover` | `none` |
| `--shadow-popover`, `--color-popover-bg`, `--color-popover-hover` (new) | `--shadow`; `--surface-1` light / `--surface-2` dark; `--surface-2` / `--surface-3` |
| `--color-bubble-own-bg`, `-own-border` (new) | `--accent-soft`; accent 30% over transparent |
| `--font-ui`, `--font-mono`; `--font-chat` | the cockpit's stacks; UI in Light, mono in Dark, as today |
| `--text-xs`, `sm` / `md`, `base` / `lg`, `xl` / `2xl`, `3xl` | `--fs-1` 11 / `--fs-2` 13 / `--fs-3` 16 / `--fs-4` 20px |
| `--tokens-figure-size` | `--fs-5` 25px |
| `--weight-regular`, `medium`, `semibold`, `bold` | 400, 500, 600, 600 |
| `--leading-body`, `-tight`; `--tracking-label` | 1.45, 1.25; 0 |
| `--space-1` … `--space-8` | 4, 8, 8, 12, 12, 16, 24, 24px: a half-step goes to the nearer cockpit step, and a tie rounds up |
| `--radius-sm`, `md`, `lg`; `--radius-pill` | `--r-1` 2, `--r-2` 6, `--r-3` 10px; 999px, for circles only |
| `--target-min`; `--project-dot-size` | 32px; 7px |

- Layout sizes keep their values: the board's columns, Home's 272 + 760px, the 1920px page cap and the chat sizes. The
  mockup uses the same numbers, so `pageWidth.test.ts` holds.
- `--color-recommended`, `--decoration-link` (now `none`), `--color-selected-*` and `--color-control-accent` no
  longer differ by theme. Their names stay, because `rules.test.ts` requires them in the light set. `--font-chat`,
  `--color-scheme`, `--color-popover-*` and `--color-done-text` still differ by theme.
- The contrast figures are computed from the cockpit's values, not measured in a browser. Check measures them.
- Retired, but kept defined for upstream: `--project-stripe-width`, `--shadow-tile*`, `--tracking-label` and, for your
  bubble, `--color-on-primary-*`. `system.md` lists them, so an audit catches any new use.

### Shared components (stage 2)

The sizes and treatments are the mockup's `instrument.css`, written with role tokens:

- **Pill** (`ui/Badge`). Its tones are `needs-you`, `working`, `stopped`, `versions`, `done` and `neutral`. It is 24px
  high (20px small) at `--radius-md`, in 11px semibold, with a 6–8px mark drawn by `::before` per tone: circle,
  triangle, square, diamond, ring. A `markOnly` form is 20×20, with the word in `aria-label` and `title`.
  `cardBadge` returns sentence-case words and no glyph.
- **Button** (`ui/Button`). It is 32px high, 28px `compact`, and 24px at a new `size="sm"`. Primary is accent with
  `--on-accent`, and its hover mixes the accent 86% with ink. Secondary is transparent with a strong border, and
  `--surface-2` on hover. Ghost is `--color-accent-text`. A new `danger` variant has stopped ink and a stopped
  border at 50%, for Delete and Remove. Pressed, standing alone, is picked: `--color-picked-bg` with a
  `--color-picked-border` and ink text. Pressed inside a segmented control is selected: `--surface-3` with ink at 600.
  Disabled is 45% opacity. Recommended is outlined in the raw accent, with its words in `--color-accent-text`, and
  it keeps that outline when picked. The asking Chat button takes the needs-you tint with its dot.
- **Icon button** (new, `ui/IconButton`). A 32×32 button with a 16px inline SVG. ☰ draws three lines. Its warning
  mark is a 7px needs-you dot with a ring in the page colour. Accessible names don't change.
- **Panel, chip, switch, text box, segmented control.** A panel is `--surface-1` with a hairline border at
  `--radius-lg` and no shadow, and its head is at least 44px with a 16px semibold title. A chip is 20px, mono 11px,
  at `--radius-sm`. A switch is a 36×20 track at `--radius-md` with a 12px knob, accent when on. A field is at least
  32px, on the page colour, and a textarea is in `--font-chat`. A group of pressed buttons (By lane / By project, the
  lane steps) is drawn as the cockpit's segmented control.
- **Menus and popovers** (☰, the card's ☰, Projects, New idea, folder suggestions) take the popover tokens and
  `--shadow-popover`, with 28px rows. This is the only depth on the page.
- **Chat.** Their bubble is `--surface-2` with a border, and yours is the bubble-own tint. Both are at
  `--radius-lg`, with labels in 11px muted UI text. The `--md-*` overrides on your bubble go, since its ground is now
  light.
- **Markdown.** h1 is 20px, h2 is 16px with a hairline under it, and h3 is 13px semibold. Inline code is `--surface-3`
  at `--radius-sm`, and blocks are `--surface-2`. Table headers are muted 11px regular, and rows are hairlines.
- **Meters and the lane strip.** A meter is a track at `--radius-sm`, filled with accent, amber or red by
  severity, beside a mono figure. It is 4px in the header, and 8px on the Usage page, as the cockpit's usage gauges
  are. The lane strip is 4px segments with 2px gaps, and the current lane is 8px of accent.
- **Status rail, error line, focus, motion.** A rail is a `::before` on the card's leading edge. On tiles and mini
  tiles, Needs you and Stopped also tint the border at 55%. A Home entry keeps a plain hairline, and only its rail
  takes the state's colour, as the mockup draws it. An error line is the stopped tint with a 4px inset rail. Focus is a 2px accent
  outline, offset 2px. The only looping animation is one shared pulse, on the marks of work under way: a working
  session's spark and the in-progress mark of Build's checklist, as the mockup draws them. It stops under
  `prefers-reduced-motion`. The Usage page's spinner, while a read is being gathered, is kept from main as it is.

### Pages (stage 3)

Every page keeps what it shows, its lane actions and its behaviour, and nothing moves between pages. All labels are
sentence case, and figures are mono with tabular numerals.

- **Header.** The brand is the mark and the name at 16px. Home and Board are tabs, with Home's count as a needs-you
  tinted mono figure. Then the Projects filter, and on the right the usage meter, New idea (primary, compact), ☰, and
  the version, which moves to the end. In `HiveMark`, the top cell is accent and the other cells are ink.
- **Home.** The column and list keep their widths. Mini tiles and entries carry rails, and an entry's tag becomes a
  pill in its state's tone. A question inside an entry sits on `--surface-2` with no rail of its own.
- **Board.** By lane is one bordered box. The phase bands are a 2px rule with a label, in amber for the lanes with
  you, and hands-off columns have the group wash. Project cells show the dot, the name, a small Chat button and a mono
  path. Compact draws mark-only pills, and Done becomes a small "N landed" button. By project draws group-wash panels
  whose tiles show the lane name, the lane strip and the pill.
- **Card page.** The top band holds the project's dot and name, the title at 20px, the state pill, the lane steps as a
  segmented strip, and ☰. In the lane steps, past lanes are links with a neutral ✓, the current lane is selected, and
  a skipped lane is struck through. Under it, the chat panel sits beside the sticky lane bar and the lane's panels.
  In Try it, Ship and Done, Check, Build and Plan (`EarlierWork` in `Card.tsx`) stay open panels, only restyled. The
  mockup's closed folds aren't taken, so what Check covered and the decisions made for you stay in view. Try it's app
  block keeps hive's layout, restyled: the app's own Start, Stop and Restart above its stacked processes, each with
  its name, a small state pill and its address. The mockup's Stop and Restart on each process aren't taken, since the
  hive starts and stops the app as a whole. Build's checklist gets drawn ticks, and Check's bugs become rows with a
  stopped rail.
- **Sessions, Tokens, Usage, Projects, Role prompts, Settings, Ideas, project chat.** Tables sit on hairline rules,
  with muted 11px headers. Feed tool calls are mono 11px. Usage windows use the meter. Sections are panels, settings
  are switches, and the picked sound tile is drawn as picked.

### Guards (`styles/rules.test.ts`)

The existing checks stay. Two are added. No stylesheet but `tokens.css` may read a primitive. No stylesheet may use
`text-transform: uppercase`, or `letter-spacing` other than `0` or `normal`.

### `.interface-design/system.md`

This file is in the shape `/interface-design` reads. It holds:

- the direction and feel, with its source (cockpit v0.60.0's `web/styles.css` and its visual-overhaul spec);
- the two token layers and the table above, with the light and dark values;
- depth: hairlines and surface steps, with a shadow only on popovers;
- the 4px base and the 1.25 scale;
- every component pattern with its measurements;
- the rules: sentence case; green, amber, red and violet only as status; the project colour only as a dot; mono
  figures;
- the retired tokens, and what replaces each one;
- what to do after an upstream merge: run the rules test, search for retired tokens, compare new UI with the
  patterns, and restyle it to them.

### Docs (the crossings, listed as the brief asks)

- **`DESIGN-PRINCIPLES.md`, Look.**
  - The look is the Instrument system. `system.md` records it, and this card's mockup is the reference.
  - `docs/mockups/README.md`'s values are the first look's history.
  - `tokens.css` has two layers, and components use only role names.
  - The project colour is a 7px dot and never a stripe.
  - New rules: sentence case, status pills and rails, colour only for status, hairline depth, mono figures, and
    targets of 32, 28 and 24px. These sizes pass WCAG 2.2's 24px minimum.
  - Text in the accent uses `--color-accent-text`, never the raw accent. Selected inside a group is `--surface-3`,
    and a lone pressed thing is picked: the accent tint and border.
  - Your bubble no longer needs the `--color-on-primary-*` overrides.
  - In the dark theme's list, the four role tokens above no longer differ by theme, and the popover tokens are added.
- **`CONCEPT.md`, The Page.** The four badges become status pills with drawn marks and sentence-case words. Home's
  "Chat (● …)" becomes Chat in the needs-you tint with its dot. Elsewhere, "● needs you" stays as the state's name in
  prose.
- **`ARCHITECTURE.md`.** Under Frontend, "The fonts ship with the page" becomes system fonts. Fontsource leaves the
  Tech Stack. Project Structure gets `.interface-design/system.md`, and the `styles/` line names the two layers.
- **`docs/mockups/README.md`.** One line under Design Tokens points to `system.md`.
- **`packages/frontend/CLAUDE.md`.** Its Styling line ("The look is the mockup… read its `.dc.html`… and the token
  table in `docs/mockups/README.md`") points to `.interface-design/system.md` and this card's mockup instead, so later
  sessions don't build to the first look.
- **Changelog.** One entry, `docs/changelog/2026-12-01-instrument-look.md`. It cites `2026-11-30-dark-theme`,
  `2026-11-28-project-colors` and `2026-11-26-css-design-tokens`.

## Open questions

- **Q:** Board's Compact is a pressed button today, and the mockup draws it as a switch. Should it use `ui/Switch`,
  which changes the control's role from button to switch? **Default:** yes, as the mockup shows. The six Compact
  `aria-pressed` assertions in `Board.test.tsx` move to `getByRole("switch")`, under the approval to rewrite tests.
- **Q:** Should `system.md` also record the cockpit tokens that hive doesn't use: model chips, chart series and the
  heatmap? **Default:** no. It records only what hive uses, plus the cockpit version it came from.
- **Q:** Do the pages the mockup doesn't draw (Sessions, Tokens, Usage, Projects, Role prompts, Settings, Ideas,
  project chat) take the cockpit's layouts for its matching views? **Default:** no. They keep hive's layouts, restyled
  with the shared components, and Check compares them with the cockpit for "the same system", not for the same layout.

## Alternatives considered

- **Restyle through tokens only.** It would keep merges clean, but token values can't draw the pill's marks, the
  rails, the dots, sentence case or the control shapes. The brief chose the full restyle and accepted the conflicts.
- **Rename hive's tokens to the cockpit's names.** Upstream's new CSS would then resolve to nothing. It was rejected in
  Refine ("Keep hive's names").
- **Precomputed tint pairs per theme.** They double the colour tokens and drift whenever a state's colour is tuned,
  which is the cockpit's own reasoning.
- **Bundling Segoe UI Variable and Cascadia Mono.** Segoe isn't ours to redistribute, and the cockpit uses system
  fonts too. On macOS the stack falls back to SF.
- **The mockup's theme selectors for menus.** They break the rule that only `tokens.css` knows the theme, so the
  popover role tokens replace them.
- **Astryx.** It was rejected in Refine, because it would rebuild hive on its component library, and upstream's UI
  would then stop merging at all.
- **The tile stripe for the project colour, and one dot for every state.** These were rejected in Mockup, for the
  status rail and a shape per state, so a Compact tile's mark is never colour alone.
- **From the spec review**, offered and not taken:
  - For accent text in Dark: raw accent moved onto `--surface-1` grounds, or accent text on the raised grounds named
    as a second exception to AA. Chosen instead: `--color-accent-text`.
  - For tests: naming each extra test in the spec, or approving the words only and asking about every other test in
    Build. Chosen instead: any test that pins what this spec changes is rewritten.
  - For Check, Build and Plan in Try it: folds that start closed, as the mockup draws them, or folds that start
    open. Chosen instead: open panels, only restyled.
  - For selected things: `--surface-3` everywhere, as the cockpit draws it, or the accent tint everywhere. Chosen
    instead: `--surface-3` in groups, and the accent tint for lone picks.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead, then 4 page chunks in parallel.**
  - The lead (Opus 5.5) builds the core: `tokens.css`, `global.css`, the rules-test guards, `components/ui/*`,
    `cardBadge` with its test updates, `PendingCard`, `CardTile`, `MiniTile`, `LaneSteps`, the meters, the header and
    the menus. Then it writes `system.md`, which the chunks build against.
  - **Home + Board:** `ForYou`, `ForYouEntry`, `InProgressColumn`, `HomeProjectHeading`, `Board`, `ProjectRow`,
    `ProjectPanel`, `ProjectHeading`, `AddIdea`, `NewIdea` and `ProjectPathInput`.
  - **Card page:** `Card` and its lane views, from `LaneBar` and `Chat`/`ChatLog` through `SpecView`, `BuildView`,
    `CheckView`, `TryItPanel` and `ShipPanel`.
  - **Sessions + Tokens:** `Sessions`, `Session*` and `FeedEntry*`, and `Tokens`.
  - **The rest:** `Usage`, `Projects`, `RolePrompts`, `Settings` with `settings/*`, `Ideas` with `IdeaItem` and
    `IdeaPanel`, and `ProjectChat` with its list, pane and draft form.
- **Sonnet 5.5 for the chunks.** Each applies a settled system to CSS modules it alone owns, and rewrites the tests of
  those files that pin the old look. Each chunk checks its pages in a browser in both themes, against the mockup and
  the cockpit, and runs `npm test`.
- **The lead integrates.** It runs the contrast check, writes the docs and the changelog, and gathers every rewritten
  test into its report.

## Amendments

- 2026-12-01: The usage tokens' row is split: the normal meter's figure is ink, and warning and critical figures take their state inks, with only the fills in accent, amber and red. Read literally, the row made the figure accent-coloured text, while the cockpit's gauges and the approved mockup draw it in ink.
- 2026-12-01: Motion now names both marks of work under way, the spark and Build's checklist in-progress mark, as one shared pulse that reduced motion stops, and leaves the Usage page's spinner as it is on main. The approved mockup pulses the checklist mark too, and the spinner was never part of the restyle.
- 2026-12-01: The card page says Try it's app block keeps hive's layout, restyled, without the mockup's Stop and Restart on each process. The hive starts and stops the app as a whole, so the mockup's per-process buttons would be new behaviour, which the spec rules out.
- 2026-12-01: Meters now say they are 4px in the header and 8px on the Usage page. The spec gave the Usage page both a 4px meter and the cockpit's gauges, which are 8px, as the reference; the build follows the cockpit.
- 2026-12-01: The border tint for Needs you and Stopped now applies to tiles and mini tiles only, and Home entries keep a plain hairline with only the rail coloured. The approved mockup draws entries that way, and since every Home entry is needs-you, a tinted border would add nothing the rail doesn't show.
