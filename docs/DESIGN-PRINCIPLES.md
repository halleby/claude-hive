# Claude Hive — Design principles

This doc says how the page looks and behaves on every screen. New page-wide UI rules go here. Code that breaks one is a mismatch: point it out and ask which is right, as with `CONCEPT.md` and `ARCHITECTURE.md`.

## Look

The look is six **skins** (`docs/changelog/2026-12-02-skins-density-and-card-state.md`,
`docs/changelog/2026-12-03-andon-default-skin-and-coupon-track.md`,
`docs/changelog/2026-12-03-skins-and-the-coupon-track-on-the-card-page.md`,
`docs/changelog/2026-12-25-hi-fi-and-munich-72.md`): **Andon**, the default, **Fluent calm**,
**Swiss precision**, **Hyperlegible**, **Hi-fi** and **Munich '72**, each with a light and a dark version, chosen in Settings' Look panel beside
the Theme, the Density and the Card state (`docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md`). The sketches are in
`docs/mockups/skins-and-card-state/`, and the card page's direction is
`packages/frontend/.impeccable/surfaces/src-pages-card-tsx.md`. Every skin shares one structure; **a skin changes token
values only, never a component's CSS,** and the rules below hold in every skin. They replace the cockpit's Instrument
look (`docs/specs/2026-12-01-restyle-hive-fully-in-the-cockpit-s-inst.md`), whose token names hive's primitives keep;
`DESIGN.md` at the repo root records the skins as built (tokens per skin and theme, components, named rules); the Instrument look's record, `.interface-design/system.md`, was retired with it and stays in git history, as does `docs/mockups/README.md`.

- **Andon** is the lamps of the production line where kanban comes from: a graphite shell over a floor-grey ground and
  light work panes, lamp amber only for needs you and red only for stopped, Barlow Semi Condensed for headings, IBM Plex
  Sans for labels and to read in, and IBM Plex Mono for code and figures. **Fluent calm** is Fluent 2's greys and one brand blue in the system's Segoe UI Variable and
  Cascadia. **Swiss precision** is slate on white with square corners, IBM Plex Sans to read in and Geist Mono for
  headings and every figure, links in a blue of their own. **Hyperlegible** is Atkinson Hyperlegible Next and Mono at
  a larger reading size, with a focus ring in ink. **Hi-fi** is a walnut amplifier of the 1970s: a walnut shell over
  paper cream, Caprasimo for headings, Jost for labels, Work Sans to read in, DM Mono for figures, and links in dial
  teal. **Munich '72** is the 1972 Games' signs: sky blue and white, square corners, navy ink, and Archivo for all but
  figures.
- **Andon's discipline holds in every skin:** what needs you is lit (needs you, stopped), and what's running stays
  quiet. The needs-you lamp is one amber, with dark ink, in every skin and theme. Working's colour is half its green and half the secondary ink, never as loud as a state that wants you. A lit
  thing is a **lamp**: a fill in the state's lamp colour with its own ink on it (`--color-needs-you-lamp`,
  `--color-stopped-lamp`, and `--state-lamp` through `[data-state]`); working and done only ever take their
  tint.
- **One lit thing at a time.** While a question or permission waits on the card page, the question card is the lamp:
  the lane bar's actions go quiet (none drawn primary; an action that asks first still asks), the
  reply's Send isn't primary, and the coupon track's stub drops its lamp and its colour to the plain current outline.
- **The signature move is the coupon track,** the same in every skin: a card's journey through the ten lanes as ten
  stubs of one width (`components/LaneSteps.tsx`). The lanes behind it are filled quietly and link back to themselves,
  the lanes to come are an outline with a faint icon, and a skipped lane is a dashed outline with its name struck
  through. The card's own stub is outlined in ink and carries its state: needs you lights it as a lamp with the hand
  after the lane's name; working keeps the plain outline with the loader in secondary ink, never its colour. Its
  tooltip and its spoken name carry the state's word ("Refine, needs you"). On the card page the track is the lane
  strip, a row of its own under the title, and the one place the card's state shows; narrower than 72rem only the
  card's own stub keeps its name, and the others their icon and tooltip. Wider than a phone the strip is a ruler
  (`docs/changelog/2027-01-01-three-desktop-layouts.md`): each stub is a rule with its lane's name under it, an ink
  rule for the lanes behind and the card's own, a hairline for those to come, and a fill only on a lit stub. Wider
  than 72rem it shows no lane icons.
- **Skins bundle their own fonts** (SIL OFL), in `packages/frontend/public/fonts/`, one folder per family with its
  `OFL.txt`, served by the hive itself; nothing loads from the network. Fluent calm's are the system's.

The CSS is built so that the whole app can be restyled without touching any component:

- **Design tokens are the only place a raw value lives.** Colors, fonts, font sizes, spacing, radii and shadows are CSS custom properties in one file, `packages/frontend/src/styles/tokens.css`.
- **`tokens.css` has three layers.** The first holds the primitives under the names the cockpit's Instrument look gave them (`--plane`, `--surface-1`…`3`, `--ink`…, `--accent`, `--st-*`, `--sc-*`, `--fs-*`, `--sp-*`, `--r-*`, `--dur-*`) and the few the skins added (`--lamp-*`, `--shell*`, `--link`, `--focus`, `--face-*`, `--fw-label`, `--fw-head`, `--fs-read`, `--lh-read`, `--fs-control`), with Andon's values: light in `:root`, dark in `:root[data-theme="dark"]`. The second is hive's role names, which point at the primitives with `var()`. Links and the focus ring point at the skin's own `--link` and `--focus` there too. The third is the other skins: `:root[data-skin="…"]` and its `[data-theme="dark"]` twin redefine the primitives, and nothing else. **Components use only role names;** a primitive read anywhere but `tokens.css` fails the styling-rules test, and `styles/skins.test.ts` holds every skin to the same names and to the contrast below. Where a skin needs a role hive has no name for, it gets a new hive-style name, such as `--color-needs-you-lamp` or `--text-read`.
- **Tokens are named by role, not by look:** `--color-needs-you-bg`, not `--orange-100`. Restyling changes the values and never the names, so CSS merged from upstream still resolves.
  - **The one exception is the project palette,** named by hue, since the Projects page names each color to you: 28 tokens, `--color-project-` then crimson, red, coral, orange, rust, amber, gold, mustard, lime, green, mint, teal, cyan, aqua, sky, blue, indigo, periwinkle, violet, lavender, purple, magenta, pink, rose, brown, sage, slate and stone, one set for every skin and theme. A restyle still changes only the values: the shade changes, and blue stays blue. Some sit near the stopped and needs-you colours, but they are project colours only, shown only in the project mark.
  - **`[data-project-color="<key>"]` maps a project's key to its token** as `--project-color`, in `global.css`, and `tokens.css` makes the mark's two tones from it: `--project-mark-color`, the colour's own OKLCH lightness mapped into a band 0.08 wide per theme (`--project-mark-shape-lightness`: 0.49 light, 0.66 dark, 0.72 in Andon light's shell), and `--project-mark-tint`, a fixed step from it (`--project-mark-tint-offset`: +0.22, −0.23, −0.24) with 60% of the chroma. Only `ui/ProjectMark` and its picker read them.
  - **`[data-state="<state>"]` maps a card state to its colours** in the same way: `--state-color`, `--state-tint`, `--state-ink` and `--state-border`, for `working`, `needs-you`, `stopped` and `done`.
- **A state's tint, text and border are mixes of its one colour,** in `tokens.css`: the tint is 14% over transparent, the text 70% mixed with ink, the border 55%. A component never writes `color-mix()`.
- **Labels are sentence case.** No `text-transform: uppercase`, and no letter-spacing.
- **A card's state shows in the marks you tick in Settings' Card state, in any mix** (`docs/changelog/2026-12-05-card-state-marks-you-mix.md`). The icon comes from the state (a hand for needs you, a loader for working, an octagon for stopped, a circle with a check for done, a pause sign for paused), and its sentence-case word ("Needs you", "Working") is its name wherever the word isn't shown. **Lit track**, the default and the only mark at first: the card's journey as ten lane stubs under the title, the current stub carrying the state as on the card page (lit for needs you and stopped, quiet while working); a card with no track, an idea that needs you, shows the state's icon before its title instead. A mini tile draws the track as the slim bar at every width; on the desktop its line says the state, "Build · Working", unless Pill is ticked. Without Lit track the track stays, its current stub only marking where the card is, never its state. **Icon by title:** the icon in the state's colour before the title. **Rail:** a rail on the leading edge in the state's colour (3px on tiles and mini tiles, 4px on Home entries). **Pill:** icon and word, Outlined (a thin outline of the state's colour) or Filled (`ui/Badge`), picked beside the tick; without it a Home entry's tag is plain words. **Project mark:** the project's mark (`ui/ProjectMark`) by its name. One of the four state marks (Lit track, Icon by title, Rail, Pill) always stays ticked; Project mark says the project and never counts. Several ticked marks say the same state together, by your choice; the default says it once. A glyph never marks a state in text. The choice is `<html data-card-marks>`, the ticked marks as a token list in Settings' order (`track icon rail pill project`), and `<html data-card-pill>` (`outline` or `filled`): a tile, a mini tile and a Home entry draw every mark, each tagged `data-card-mark`, and each stylesheet rule asks for its own mark with `[data-card-marks~="…"]`; a missing attribute reads as Lit track. The pill stays for screen readers under every mix, visually hidden unless Pill is ticked, so the state's word is said once. Only a card in progress carries a track, its ten stubs one width so tracks line up, a skipped lane struck through as on the card page; an idea and a landed card carry none. A Dropped card says "Dropped" in words under every mix, since it has no track to say it. A paused card's stub is the plain current outline on the page's ground, with the pause icon in secondary ink, and its title steps back to secondary ink, with "Paused since 14:02" under the track.
- **Icons are one line set,** in `packages/frontend/src/icons/`, the set's master copy, with its MIT notice (`LICENSE-ICONS`). A computer can draw its own drawing of a line icon in its place, from the git-ignored `icons/pika/`, file by file (`docs/changelog/2027-01-01-line-icons-from-a-local-folder.md`): the ids, sizes and rules here stay the same, and a fresh clone draws the repo's set. `icons/pika/projects/` does the same for the project icons (`docs/changelog/2027-01-01-project-icons-from-a-local-folder.md`), and the picker there offers only the icons it draws. The project icons are the one other set: two-tone, in `icons/projects/`, drawn only by `ui/ProjectMark`. A component asks `Icon` (`components/ui/Icon.tsx`) for an icon by hive's id, such as `lanes.build`, and never imports an SVG. An icon stands in front of words. It stands alone in seventeen places only, and its words stay its name: ☰ (`aria-label`), the card's ⋯ ("Card menu"), the phone header's + ("New idea"), the ✕ on the phone's New idea ("Cancel"), the ✕ on an image you're about to send ("Remove image"), a card's state icon when Card state shows no word, the coupon track's stubs where they're too narrow for names, the project chat list's asking mark, a sound's play button, the grip that moves a project on Home ("Move <project>"), the chevron that folds a project on Home ("Fold <project>", "Unfold <project>"), the card band's project mark once its name gives way in a tight band, the project mark that opens a project's picker on Projects and on Home's headings ("Color and icon of <project>"), the connected phone with its Wi-Fi or USB icon in the header, ☰ and the rail ("Phone · USB"), the phone on a Home card that holds it ("Holds the phone"), Chat and Ideas in the phone's By project rows and the rail's ("Chat", "Ideas, 2"), and the picker's Icon radios, where the icon's name stays its name for screen readers. The chevron at the end of a Projects row isn't alone: the row's name beside it is the toggle's name. Icons take `currentColor`, and their sizes are tokens (`--icon-size`, `--icon-size-md`, `--icon-size-sm`) that only `Icon.module.css` reads. A new icon is exported straight into that folder with the icon skill's tools, run from a copy outside the repo, as the folder's `README.md` says. The tools themselves are never copied in: their licence doesn't allow publishing them.
- **Colour means status:** green, amber and red mean working, needs you and stopped, and nothing else. The Wi-Fi or USB icon of a connected phone is green too (`--color-connected`), and is drawn only while it's connected. The project mark is the other exception: an icon in two tones of the project's colour, told apart from the lamps by having no fill behind it, its fixed small size and its place by a project's name. Paused is grey, from the neutral tokens (`--color-paused*`), never a lamp: grey is not one of those three, and it lights nothing. Dropped is grey too: the track's Done stub, a tile and the Done cell show "Dropped" with the Drop icon in the neutral tokens, never a lamp.
- **The project mark** (`ui/ProjectMark`, `docs/changelog/2026-12-10-project-marks-in-herdrs-look.md`) is the project's icon in two tones of the project's colour, alone, with no block behind it: the shape in the colour and its details in the pale tint. It comes in three sizes, which the icon fills: `lg` 24px, `md` 20px and `sm` 16px. It always sits by a project's name, or holds the name as its label. It is never a stripe, a rail, a tile's border or a coupon stub. It shows on Home's headings and the phone's By project groups (`lg`) and the phone's By status Projects list (`sm`), each the button that opens its picker, the Board (`lg`), a Projects row, as the button that opens its picker (`lg`), the card page's band and the band on Ideas, History, Sessions, Tokens and a project's chat (`md`), the Projects filter's rows (`sm`), a Home entry or a phone By status tile (`sm`), and Waits for's lists and picker (`sm`). A card carries it only when Settings' Card state ticks Project mark. The shape holds 3:1 on every ground it stands on, in every skin and theme, and 2:1 against its details, and the details hold 1.5:1 on every ground. The 124 icons have one optical size and centre, which `scripts/size-project-icons.mjs` writes into their files. `ui/ProjectMark` moves the ink to its box's left edge (`icons/projectInk.json`); the picker's grid keeps it centred. By a name, the mark stands in `ui/MarkSlot`, which puts its centre on the name's centre (`--project-mark-name-centre`, `0.25ex + 0.25cap` in the name's font), on a wrapped name's first line; the row puts the name on the baseline too (`docs/changelog/2026-12-15-project-marks-one-size-on-the-name.md`).
- **The folder mark** (`ui/FolderMark`) stands beside a project folder's name on Home and in the Projects filter: the
  `folder` icon at its `md` size in secondary ink, in an outline square of 13/16 of the large project mark
  (`--folder-mark-size`, 19.5px), with `--radius-md`, at a large `MarkSlot`'s left edge. The square and the plain line
  icon keep it from reading as a project's mark (`docs/specs/2026-12-06-project-folders-on-home.md`,
  `docs/specs/2026-12-12-folders-in-the-projects-filter.md`). Its `lg` size (`--folder-mark-size-lg`, 44px) is the phone's
  folder card and folder view: a filled square in `--color-selected-bg`, with no slot.
- **The new-reply dot** (`ui/UnreadDot`, `docs/changelog/2026-12-12-project-chat-unread-replies.md`) marks a project chat whose reply you haven't seen:
  a round dot of `--unread-dot-size` in `--color-unread`, the skin's accent, which is never a status colour and never
  a lamp. It stands after Chat's word on Home's and the Board's headings, in a folder row's lamp place while nothing
  lights the lamp, on the corner of the chat icon in the phone's By project, and after the chat's name in the chat list, where the name turns semibold. A chat that asks shows
  the needs-you hand instead, or in the phone's By project the tinted box alone. The dot has no word: Chat's name says "Chat, a new reply", and alone it is an image
  named "A new reply".
- **Depth is hairlines and surface steps.** Panels and tiles have no shadow; menus, popovers and a project heading lifted while you move it on Home are the only depth, on `--color-popover-bg` with `--shadow-popover`.
- **Figures are mono with tabular numerals:** counts, percentages, tokens, money, ports and the version. A time such as "2 min ago" is words, in the UI's face.
- **Text has six steps a title can take:** `--text-md` (14px in Andon), `--text-read`, `--text-lg` (a panel's or an entry's title), `--text-xl` (a lead, such as a question), `--text-2xl` (a section's title) and `--text-3xl` (a page's title). A page's title, a section's and an entry's never share a size, and a group's title over a list is a small label in secondary ink.
- **Targets are 32, 28 and 24px** (a button, a compact one, a small one), which pass WCAG 2.2's 24px minimum. Text holds 4.5:1 in every skin and theme; disabled controls are the only exception. A focus ring, a field's edge and a picked option's edge hold 3:1.
- **Compact is token values and one row layout:** `<html data-density="compact">` turns `tokens.css`'s padding and gap tokens down (never a reading size), and Home's entries become rows.
- **A field and the buttons beside it share one height.** A chat's reply field starts one line high at `--control-height-reply`, with Send beside it at the same height, and grows with what you write. The reply row holds the box and Send only; the lane's actions are the lane bar's.
- **Reading is its own size:** a chat's messages, a question, the brief and the spec are set at `--text-read` (15px in Andon, Fluent calm and Swiss precision, 17px in Hyperlegible) at `--leading-read` (1.5), in a column of about 72 characters (`--measure`). The side column's chat is the one exception: a session's messages there are set at `--text-base` and `--leading-body`, with no box (see Card page). A document's headings are real steps over it (`--text-doc-1`…`4`: 1.6×, 1.4×, 1.25× and 1.15×), in the skin's heading face; a section head is never the same size as the text under it.
- **Links have a colour of their own in every skin** (`--color-link`, the skin's `--link`), apart from the text and held to 4.5:1, with no underline until you hover them. Ghost buttons use `--color-accent-text`, the accent 70% mixed with ink, never the raw accent. A recommended option is an ordinary button whose words end "(Recommended)", drawn plain until you pick it: no outline, no tag, and never picked for you. That holds for a question's options; a lane action the hive recommends, such as a sized card's Good, is the lane's main action and is drawn primary; the line under the buttons says "Recommended: skip to Spec.", so the button keeps its short words, and only a stopped card's way out carries "(Recommended)" in its label.
- **Selected inside a group, picked when alone.** In a segmented control (`ui/Segmented`: Settings' skin and theme) the pressed item is selected: `--color-selected-bg` (surface-3) with ink at 600 and the strong edge, in a box with a hairline edge. A pressed thing that stands alone (a question's picked answer, a feed's picked answer) is picked: `--color-picked-bg` with a `--color-picked-border`, and a question's picked answer carries a check after its words.
- **Buttons have three tiers** (`ui/Button`): primary is filled with the accent, secondary with `--color-button-bg`, a wash of the ink with no edge, and ghost has no fill until you point at it. A field you write in has a strong edge and the pane's light ground (`--color-field-bg`), so an empty one never reads as greyed.
- **One filled button at a time.** A lane bar and a form fill one button, the main one, and a greyed main button keeps
  only its wash. A closed Home entry and the Ideas page's ideas fill none: the lamp is what stands out. An open Home
  entry fills its main button (`docs/changelog/2026-12-25-home-that-leads.md`), and so does a closed one whose
  recommended answer you just picked, since its next press sends it.
- **Focus is its own ring, never picked's look:** one rule in `global.css`, a 2px ring in the skin's `--color-focus`, standing `--focus-offset` off what it rings (the coupon track's stubs ring inside). Selected text and the caret take the focus colour too, and scrollbars the strong hairline.
- **Markdown takes its colors from where it sits:** its fill, border, quote text and link colors come from `--md-fill`, `--md-border`, `--md-quote-text` and `--md-link` when the container sets them. Left unset, they fall back to the usual tokens. Your own bubble is an accent tint with ink text, so it needs no overrides, and the `--color-on-primary-*` tokens are retired. `Markdown.module.css` never names another component's class.
- **Components are styled with CSS Modules:** one `.module.css` next to each component, using only `var(--…)` role tokens. No hex codes, pixel sizes or font names appear outside `tokens.css`; the visually hidden pattern's `width: 1px` and `height: 1px` are the one exception.
- **No inline styles,** and no style objects in TSX. A state that changes the look (picked, needs you, stopped) is a class or a `data-` attribute that the CSS selects on. Three things follow the finger or the pointer: moving a project on Home (`components/useProjectReorder.ts`), the lifted copy's place and each heading's slide offset, a swipe between cards (`components/useCardSwipe.ts`, `--swipe-x`), and the rail's width as you drag its edge (`components/deskLayout.ts`, `--desk-rail-width`). They change with every move, so code sets them as custom properties with `element.style.setProperty('--…')`, never a `style` prop, and the CSS reads them.
- **The fonts are the skin's:** `--font-ui` (the UI and what you read), `--font-label` (buttons, panel titles, chips, badges, the lane stubs), `--font-head` (the card's title and a document's headings) and `--font-mono` (code, tool calls and figures) point at the skin's faces. The bundled ones are declared with `@font-face` in `tokens.css` and served from `public/fonts/`; Fluent calm's are the system's Segoe UI Variable and Cascadia, falling back to SF on macOS. Nothing loads from the network.
- **The hive's icon files keep fixed colors:** `packages/frontend/public/favicon.svg`, the phone app's `manifest.webmanifest` and its PNGs (`hive-icon-192.png`, `hive-icon-512.png`, `hive-icon-maskable-512.png`, `hive-badge-96.png`, `hive-splash-1024.png`), and the notification image `packages/backend/assets/hive-icon.png` hold their colors as raw values, since a tab strip and a notification don't know the theme. `scripts/hive-icons.py` draws the SVG and the PNGs from `scripts/hive-icons/symbol.svg`. The header's mark, `components/HiveMark.tsx`, takes its colors from tokens like any component: the comb in `--color-logo`, its top cell frosted.
- **Shared building blocks live in `components/ui/`:** button, icon button, segmented control, badge, panel, chip, switch, chat bubble, text box. Pages are built from them.
- **A canvas reads its colors and sizes from tokens,** with `getComputedStyle` on its host element, and reads them again when `useTheme().resolved` changes, so the theme rule below holds for a canvas too. Its CSS size comes from its module; code sets only its backing size, from its CSS size.
- **A mask's `transparent` and `black` stops need no token:** a mask reads only alpha, so they aren't colors you see.
- **Motion follows the system's reduced-motion setting,** read live through `useReducedMotion()` (`components/animation.ts`). Anything that moves has a still form for it, and it isn't only slowed down. Three things move. The activity line (`components/ActivityLine.tsx`) has the logo standing at full strength and the words in plain muted ink as its still form. The Usage page's changed figures pulse to the accent text twice; their still form is no pulse. While you move a project on Home, the other headings slide out of its way (`--reorder-slide`); their still form is the jump to their places. A CSS animation follows the hook through a `data-` attribute (`data-still`), never an `@media` query, so the hook stays the one place that decides.
- **The dark theme is a second set of token values:** Andon's in the `:root[data-theme="dark"]` blocks, and each other skin's in `:root[data-skin="…"][data-theme="dark"]`. They redefine the primitives, and only the role tokens that really differ by theme; no other stylesheet mentions `data-theme` or `data-skin`, so a component never gets dark or skin styles of its own. **Andon's light version keeps a graphite shell:** the header carries `data-shell`, and tokens.css turns the role colours inside it to the shell's, its menus and New idea included. A rule that must look different in dark uses a role token whose two values differ:
  - **`--font-chat`** is what a chat is written in: chat messages, the reply box and a question's text. It is the skin's reading face in both themes; it no longer differs by theme. Bubble labels and buttons take `--font-label` and a question card's chrome `--font-ui`; code, tool calls and figures `--font-mono`.
  - **`--color-scheme`** is `light` or `dark`; `global.css` sets `color-scheme` from it, so native scrollbars, inputs and checkboxes follow.
  - **`--color-popover-bg` and `--color-popover-hover`:** a menu sits on surface-1 in light and a step up, surface-2, in dark.
  - **`--color-done-text`** is a 60% mix in dark, where 70% falls under 4.5:1 on its tint.
  - **`--decoration-link`, `--color-selected-*` and `--color-control-accent` no longer differ by theme.** The names stay, since `styles/rules.test.ts` requires them in the light set. The recommended outline's token is gone, with the outline.
  - **`styles/rules.test.ts` guards it:** it fails on a dark name the light set lacks, on `data-theme` in any stylesheet but `tokens.css`, on a primitive read outside `tokens.css`, on a pixel size outside `tokens.css`, and on uppercase or letter-spacing. **`styles/skins.test.ts`** fails on a skin that sets other names than the rest, a dark block that sets a name its light one doesn't, `data-skin` outside `tokens.css`, a font that isn't bundled with its licence, and contrast under 4.5:1 (text) or 3:1 (focus, field edges) in any skin and theme.

## Pages

How every page is framed (`docs/changelog/2026-12-10-the-page-lines-up.md`).

- **Three layouts, one frame** (`docs/changelog/2027-01-01-three-desktop-layouts.md`). Settings' Layout picks the desktop's: **Top bar** has the top bar; **Rail** has the shell as a rail on the left of every page, with the projects and their cards in it (on Home, only those that don't wait for you), and Settings, Bin and Computer by name at its foot in place of ☰; **Workbench** is the rail with Home as a list and the picked card open beside it as the page's one sheet. `<html data-desk>` carries the pick, a window of 77rem or narrower keeps the top bar, and the phone's layout is its own. The rail has the Projects filter on every page, at the end of its Projects row, and its edge drags it from 14 to 26rem (`docs/changelog/2027-01-01-rail-you-resize.md`). Every page shares `--page-max-width` and so one left edge: centred under the top bar, and one gutter from the rail beside it, so it follows the rail as you drag it (`docs/changelog/2027-01-02-quiet-projects-and-pages-beside-the-rail.md`).
- **One frame.** Every page but Home, the Board, the card page and the mockup's page stands in `PageFrame` (`components/PageFrame.tsx`). The mockup's page (`pages/MockupView.tsx`) has its own frame: a bar that is the header's shell (`data-shell`), then the version's page filling the rest. Every other page has:
  the header, then one column with the same gutters (`--page-gutter`, `--page-gutter-phone`), top edge and gap. Ideas,
  Next, Projects, Settings, Usage and Computer are `reading`: what is in them keeps `--page-reading-width` (60rem), from the same left edge as every page. The rest run from
  gutter to gutter. A page's stylesheet sets no width or padding of its own. Where the page has 86.5rem beside the rail
  (`useSideColumn`), a reading page puts panels it already has in a side column of `--page-side-width`, through
  `PageColumns`, never new content; the Bin, with no second panel, sets its cards two to a row.
- **The title comes first,** through `PageHead`, at the same height on every page. The page's own buttons stand at the
  right end of its row, and the card's or project's band and the page's note under it.
- **A panel's head is `Panel`'s own,** or `ui/PanelHead` when more than a title stands in it.
- **A setting is a row** (`settings/SettingRow`, or a `Switch` with `setting`): its name in one column, its control on one
  line beside it, and what it does under or after the control. Every Settings panel shares both edges; a narrow one stacks them.
- **A list beside an item** (History, Sessions, Role prompts) is `ListAndItem`. Below 60rem it is one or the other.
- **Home's entries share their columns** (subgrid): the words, Details, and the one main action, all as wide as the
  widest. In a list 56rem or wider, where the card is and its track stand in a column of their own after the words. The main action stays in its place when the entry opens; the quiet row at the entry's end holds the others.
- **An open entry reads from the decision down:** what you decide, what helps you decide, one-line folds, the quiet row.
  It has no box inside it but what you press or tick, since the entry is the box.
- **A quiet Home is its projects** (`components/ProjectLedger.tsx`, `docs/changelog/2026-12-26-quiet-home-shows-the-projects.md`):
  with nothing waiting they run from gutter to gutter, one row each between hairlines, the name at `--text-2xl`, and what
  a project has in columns beside it. A column with nothing in any row isn't drawn, and no line says there is nothing.
- **The Board is one line per card** (`components/BoardProject.tsx`): title, track, state in words, in
  `--board-columns`, under lane names that stay in view. A line is one link and has no buttons. Its track is thin bars
  with the card's own stub standing up from them (`LaneSteps`' `line`). Below 60rem the lane is said in words and the track goes under the title.

## Keys

- **Every multi-line text box is a `TextBox`** (`components/ui/TextBox.tsx`), never a bare `<textarea>`. A frontend test fails on a `<textarea` anywhere else.
- **Every one-line text field is a `TextField`** (`components/ui/TextField.tsx`), never a bare `<input type="text">`. A frontend test fails on an `<input` anywhere else that isn't a literal non-text type, such as a checkbox or a radio. `TextBox` and `TextField` both carry the password managers' ignore attributes (`ui/noPasswordManagers.ts`), after the caller's props, so no field offers to fill in a password.
- **Enter, and Cmd+Enter / Ctrl+Enter, press the box's button.** Shift+Enter makes a new line. Shift is the only modifier that does: Alt+Enter sends too.
- **While the box's button is greyed out, Enter does nothing:** no send and no new line.
- **Every box where you write to the hive takes images** (`docs/changelog/2026-12-23-pasted-images.md`), through
  `useImageTray()` and `ImageField`, or `ImageHead` where the box has a form of its own. The label row ends in "Paste or
  drop images", or in **Add a photo** on touch and at phone width. The images wait as thumbnails above the box, each
  with its ✕, and a line says "Drop to add the image" while a file is over the box. The button is enabled with words,
  images or both, and greyed with "Wait for the images to finish." while one uploads. Your sent words always show through
  `YourWords`, which draws their images and opens them in `ui/ImageViewer`; where only a line of them shows, use
  `imagesAsWords`.
- **While an input method (IME) is picking a word,** Enter only picks the word.
- **A box's @ list takes its keys first** (`TextBox`'s `files`, `docs/changelog/2026-12-23-file-list-with-at.md`). While
  it's open, Enter and Tab pick, ↑ and ↓ move, and Esc closes the list only. While it's still looking, Enter and Tab do
  nothing. Shift+Enter and Cmd/Ctrl+Enter keep their meaning.
- **Its / list works the same way** (`TextBox`'s `commands`, `docs/changelog/2026-12-23-command-list-with-slash.md`), with one
  difference: after other words nothing is highlighted until ↑ or ↓, so Enter still sends, and Tab picks the best match.
  A pick of the hive's own presses the place's button, and what can't be undone always asks first, in a row that takes
  the focus.
- **The card list after `/hive:read` has the @ list's keys** (`components/ui/CardPicks.tsx`,
  `docs/changelog/2026-12-24-hive-list-and-hive-read.md`). It is as wide as its box. A row is two lines at every width:
  the title, on up to two lines, and under it the lane and a short time in mono.
- **One-line fields keep the browser's own Enter,** except Waits for's search, where Enter does nothing: it would save
  the idea around it, and the command menu's field.
- **Ctrl+K, or Cmd+K on a Mac, opens the command menu** (`components/CommandMenu.tsx`) on every page, also from a text
  box: a dialog over `--color-scrim`, in the popover's look, whose field is its one tab stop. ↑ and ↓ move through its
  rows, Enter runs one, and Esc, the scrim or the key again close it and give the focus back. "Jump to…" opens it
  from the rail and the top bar.
- **A chat's reply box takes the cursor when you arrive,** or when Esc puts your message back in it (below): you open
  a project chat or a card whose lane has a reply box, you pick a chat, or the card moves to a new lane while you're
  on its page. It doesn't while a question waits, when the box is greyed out, when you're typing in another field, or
  on any live update afterwards. A chat screen gets this from `useFocusOnArrival` (`components/focusOnArrival.ts`).
  **Chat about this** puts it there too, and opens a stacked page's closed chat row for it.
- **The talk box** (`components/TalkBox.tsx`) stands in the question card's place, in its lit frame, in Plan, Build and
  Check once you press Chat about this: the question's words, no options, a box and Send. It takes the cursor.
- **Esc stops a chat's reply,** as the bar's Stop does, on a card in Refine, Mockup or Spec and in a project chat, while Stop
  is shown. It doesn't stop anything while you're typing in another field, on a card whose reply box is greyed out,
  or on a card that waits for Claude's API. It works on the hive's page only, not in the mockup's own tab. If the
  reply was answering the message you last sent from the reply box, and the box is empty, that message comes back
  into it, with the cursor at its end. A chat screen gets this from `useEscToStop` (`components/escToStop.ts`).
- **Whatever closes on Esc takes it first.** While it's open, its root carries `data-takes-escape`, and Esc stops
  nothing. Menus, confirm rows, New idea, Waits for's list, a box's @ list, Delete questions and every dialog do this.

## Phone width

Below 40rem the page takes a phone layout by itself (`docs/specs/2026-12-01-mobile-view-over-meshnet.md`). There's no
layout toggle: the width decides, whether the page is opened on a phone over Meshnet or in a narrow window.

- **Every phone rule sits under `@media (max-width: 40rem)`,** written out, as the 60rem queries are; `PHONE_QUERY` in
  `components/phone.ts` is the same query for the one place the structure differs, Home (`usePhoneWidth()` renders
  `PhoneHome` there). The desktop rules aren't touched, and between 40rem and 60rem Home is as it is on the desktop.
- **Targets are 44px:** a compact `Button` is `--target-touch` (44px) tall in `--text-base` on a phone, as are the
  sheets' rows and the Pair page's field and links. The desktop's `--target-min` stays 32px.
- **Home's track is a slim bar** (`LaneSteps`' `slim`), on entries, and on mini tiles at every width, with no icons:
  muted ink behind, the lamp for now (plain ink while it works), faint to come, a gap for a left-out lane.
- **By project is folder cards, then one panel** (`components/PhoneProjects.tsx`,
  `docs/changelog/2026-12-25-phone-projects-in-one-panel.md`). A project is a row, parted by hairlines, and what stands in
  a row has no box of its own but Chat and Ideas: their icons, each in a filled 40px box at one place on every row
  (`docs/changelog/2026-12-26-phone-chat-and-ideas-boxes.md`), and a long name wraps instead of moving them. The mark and
  Ideas' box stand the same 16px from the panel's edges. A chat that asks is Chat's box in the needs-you tint, with no
  hand, and Ideas' number sits on its box's corner, in ink, never in a status colour. A row shows only what there is: no fold, and no line that says there is nothing.
- **The mark's target ends before the name.** Its 44px reach out into the room before the mark (`--picker-reach`).
- **A Home entry's foot** has Details at the left and the main action at the right, both 44px. Open, the foot sticks to
  the window's bottom until the entry's own end. In One at a time it has Later and the main action, and a swipe is never
  the only way: the arrows over the card and Later do the same.
- **Text fields are 16px** (`--text-input-touch`), so iOS doesn't zoom into one that gets focus.
- **The card's buttons are pinned to the bottom of the window** (`LaneBar`'s `.dock`): the main one, or Stop while a
  turn runs, with the rest behind **More** once there are three. Pause is in the card's ⋯ there. The row steps aside
  while you type, and what a press asks takes its place. The bar's words stay in the page, above the lane's work.
- **Try it on a phone** gives a bullet's words the whole row, with Pass and Fail under them at 44px. A Fail doesn't move
  you to the feedback box. The app's address has no link on a paired phone, which can't open it.
- **The phone header** keeps the hive mark, the usage meter, Home with its count, New idea as a + and ☰, in one row
  that never wraps, and sticks to the top. Only the meter shrinks: session over week (`UsageMeter layout="stacked"`),
  its bars between `--usage-phone-bar-min` and `--usage-phone-bar-max` first, then it clips its end. While the limit
  holds it's a red note that opens ☰. Board, Next and the version move into ☰. The Projects filter sits on Home instead, beside Status / Project, and
  applies on the phone as on the desktop. ☰, New idea and the Projects filter open across the width, over
  `--color-scrim`; the colour and icon picker, on Projects and Home, opens across the width at the foot of the screen, over the
  same scrim, with Cancel and Save pinned at its foot: a pick is a draft until Save. A tap on the scrim or Escape closes each of them.
- **Restart and update** (`docs/changelog/2026-12-24-restart-and-update-from-a-paired-phone.md`): its notice is a full-width
  button at the top of Home, since the header's row has no room, and its panel is a sheet under the header, over the
  scrim. A paired phone's Restart and update and Restart now ask first, in a confirm row in the buttons' place.
- **The keyboard shrinks the page,** not covers it: the viewport meta's `interactive-widget=resizes-content` makes
  every `dvh` height end above it, so New idea's and ☰'s panels use `100dvh`, and a form's fields scroll in a box above
  its actions row, which stays pinned and inside the `<form>`.
- **A press shows at once, and leaves nothing behind** (`docs/changelog/2026-12-25-touch-answers-at-once.md`): `global.css`
  dims what you press to `--press-opacity` until you let go, at every width. A hover that only changes a look works
  with a mouse only: `hoverOnlyWithMouse.ts` adds that as the CSS is built, so a stylesheet writes plain `:hover`. A
  hover that opens something (`display`, `visibility` or `opacity`) also answers a tap.
- **What scrolls into view stops below the pinned header:** `scroll-padding-top` on `html`, at
  `--header-height-phone`, which adds up the header's target, padding and hairline.
- **"Catching up…"** is a still line under the paired phone's header, in muted ink on the page's ground with
  `role="status"`, while a reopened event stream waits more than 2 s (`components/CatchingUpLine.tsx`). It has no status
  colour, since it isn't a card's state.
- **The app files load only on Meshnet.** The manifest link and the worker are added and registered only once a phone is
  paired over https (`components/phoneApp.ts`), so desktop Chrome never offers to install the hive on localhost. Android
  is asked for notification permission only on a press of **Turn on notifications**, never on a page load.
- **No secure-context API on the phone's way in:** the phone opens the hive over https, but the Trust page that
  hands out the hive's certificate runs on plain http, before the phone trusts it. So no `crypto.randomUUID`, and every
  `navigator.clipboard` call is guarded.

## Card page

- **The top band:** the project's mark and name and the title, which wraps to at most two lines, with the size and the card's ⋯ at
  the row's end, which holds Park and Drop above Delete card (each asks first, in the band); under it, the coupon track across
  the whole width (see Look). The title carries no state at all: the track's stub shows it and says its word. In
  a tight band the project's name gives way first, down to the mark alone. On a phone the title has the band's width
  and three lines (`--card-title-lines-phone`), and one small line under it holds the size and the project's name.
- **One focus per lane** (`docs/changelog/2026-12-07-one-focus-per-lane-on-the-card-page.md`). Each lane has one thing
  you read or press, and the rest goes quiet or folds. Each live lane view draws, in DOM order, the lead, the lane bar,
  the chat, then the work, so Tab follows reading. Four layouts, set on `.columns` as `data-layout`:
  - **`even`** (Ideas, Refine, Mockup, Spec): two columns of `1fr`. Left is where you talk, right is what the lane is about.
  - **`side`** (Plan, Build, Check, Try it, Ship, Done): `minmax(0, var(--card-side-column)) minmax(0, 1fr)`, with
    `--card-side-column` 24rem. The chat is a narrow column on the left over both rows. The lane bar is the right
    column's first row, and the work scrolls on its own under it. A question or permission that waits sits between them,
    across the wide column, and not in the chat.
  - **`working`** (Plan and Check while the session works and there is nothing to show yet): one column of `--measure`:
    the bar, then the chat. A `side` lane with no chat and no reply box (`data-no-chat`) is one column too.
  - **`single`** (an idea with no chat): one column of `--page-reading-width`, from the left gutter.
  - Below 60rem they all stack (see Stacked order). On a phone the focus panel (`data-focus`) keeps its head for screen
    readers only, and so does a wider window's panel that is joined to the bar and named for its lane.

| Lane | Layout | The focus | What goes quieter or folds |
| --- | --- | --- | --- |
| Ideas | even, or single with no chat | The idea, with Save | Keeps its look |
| Refine | even | The brief; a question while one waits | The route line and lane switches sit after the brief's last section, under a hairline, with no band |
| Mockup | even | The mockup | The brief folds to one row under it |
| Spec | even | The spec; a question while one waits | One state line (the writer's status and the review state, joined by " · "); Put back, Keep it after all and the amendment are plain lines in secondary ink |
| Plan | side, or working | The plan | |
| Build | side | The checklist, under what sent the card back | |
| Check | side, or working | The Check round | Build folds |
| Try it | side | The app and the test guide | The worktree (folder, commands, output, what it shares), Check, Build and Plan fold |
| Ship | side | What Land on main will do | Check, Build and Plan fold |
| Done | side | The spec, with the landed commit in the side column; a Dropped card says "Dropped from Check on 16 Dec" and what became of its branch there | Check, Build and Plan fold |

A look-back at a finished lane keeps the even split and has no folds, with no lane bar and nothing to press.

- **Wider than 60rem the chat has no box,** and a session's message has none in any lane: the chat stands on the page's ground, its title is for screen readers, and the lane's work is the page's one sheet, with the lane bar as its head.
- **The side column's chat has no boxes for the session.** A session's message is its name, then its words, at
  `--text-base` and `--leading-body`. `ChatBubble` reads the container properties `--bubble-session-bg`,
  `--bubble-session-border-color`, `--bubble-session-border-width`, `--bubble-session-padding`, `--bubble-session-size` and `--bubble-session-leading`;
  `.columns[data-layout="side"] > .chatPanel` sets them, and `working`'s. Your own messages keep the bubble, and error
  and wait lines their tint. This is the one place chat text isn't `--text-read`. On a phone every chat drops the box
  the same way, at `--text-read`, and a project's chat does at every width. In the `even` layout a short chat stands on
  its reply box.
- **A speaker's name shows once for a run of messages,** in every chat (cards, look-backs, project chats). A continued
  message hides its name visually and keeps it for screen readers. A Hive note or an error line ends a run. A Hive
  note is clamped to two lines, with **Show all** only when the clamp cuts it, and **Show less** once open.
- **A fold** (`ui/FoldPanel`) is a panel whose head is one button: a chevron (right while closed, down while open), the
  title and a one-line summary cut with an ellipsis (two lines below 40rem). It sets `aria-expanded` and
  `aria-controls`. Open, the body shows under the head. What you open stays open for every card, per lane and panel,
  in this browser. The summary counts are mono with tabular numerals, for example "Passed in round 2 · the tester
  passed 5 of 6 · 2 small bugs" for Check. A fold shows only where its panel showed before.
- **Stacked order, below 60rem:** one column in this order: the lead, the lane bar, the chat row, the work (Try it's
  feedback box after the Try it panel, then the folds). Done stacks the landed commit, the spec, then the folds. The
  chat is one closed row: a button with the chevron, the chat's title, "12 messages ·" and up to two lines, one on a
  phone (the
  activity text while a turn runs, "Paused" while paused, else the first line of the session's last message, or of
  the chat's newest message when no session spoke, and "No messages yet" only with no message at all). It starts closed on every visit and lane change. While it's closed, the lead is the open question card, or, with no question, the
  last chat line past the hive's asides while it's an error or wait line, drawn above the bar. So a waiting question is always first, and an
  error line behind it stays at the chat's end. While it's open, there is no lead.

- **The planner's wait line is a needs-you tint, never a lamp:** the coupon track's stub already lights the lane. The line says which card the idea will wait for, with its link. Park is the lane bar's first and main button, and Retry is once that card is on main.
- **A lane the card's route left out has no panel:** no Plan panel, and no Check panel unless the card has a Check round to show. The lane strip strikes it through, a coming one too.

**Where lane actions show: once, in the lane bar, at every width.**

- **The lane bar** (`components/LaneBar.tsx`) sits above the lane's work and shows every action on offer, Stop
  included. Its buttons are one row, at the panel's text edge: the main one first, Pause last, at the row's end. While a
  question or permission waits it draws only what you can press, with Stop and Pause. A row too long for the bar puts
  its ways back behind **More**. In
  Spec, beside Sign off, the first way back starts a second row with Pause, and each row's buttons share
  its width evenly. One
  line under them holds the state, the paused line and the reason, so a line that comes and goes never moves a button.
  It isn't drawn when it has nothing to show. In Spec it shows only Back to Mockup, Back to Refine, Stop, Retry, Pause and
  Resume until the spec is written. Wherever Sign off is offered, the Pause before the planner switch (`components/PauseSwitch.tsx`) ends that
  line. On Home it comes after Sign off in an opened entry, and a closed one says in words that it's on.
- **The reply row holds the box and Send only.** No lane action and no Stop sits beside Send or beside the activity
  line. Each lane view calls `laneActionsFor` once and gives that list to the bar.
- **An error line keeps its words only,** and a plan's wait line its words and link. Their actions are the bar's: Park
  is first and primary there, with its confirm row.
- **A stopped card's way on is lit:** while the lane's newest chat line is an error, past the hive's asides (`wayOnLine`), the first of its actions on offer
  and enabled is the bar's main button, and nothing else is. A severe line's recommended way out comes first (Retry, else Move on or Back to Build, elsewhere). On the card page
  only: Home keeps the shared main action.
- **Try it:** Run the step is the bar's lit main button while it is enabled, and Accept & land on main is, greyed or not, once
  no step is owed but one that runs after the landing. Plain Accept is never lit. The bar leaves out Send
  back. `TryItFeedback` draws one plain Send back under the box, with Send back's own reason while it's greyed, its
  error, Edit and Your earlier feedback.
- **Not lane actions,** so they stay with what they act on: Save, Keep it after all, Pick a version, the app's own buttons, Edit.

- **The bar holds buttons, Spec's review state and the reason, never a prompt.** One reason line, from
  `greyedReason`, shows once, under the bar: why the main action is greyed, or nothing. It names the
  real blocker: Home says to answer while a question or permission waits ("Answer the product owner first"), and only
  while the session works on with nothing waiting does the line say to wait ("Wait for the product owner to finish").
- **The bar presses through `useLaneActionPress`:** its own error line, and all its buttons wait while its call
  runs. The bar's buttons are compact.

## After an upstream merge

Martin's hive keeps its own look, so UI merged from upstream arrives in his token values and patterns. Bring it into
the skins before it lands:

1. Run `npx vitest run src/styles` in `packages/frontend`. Fix any raw value, pixel size, primitive outside
   `tokens.css`, uppercase or letter-spacing it finds, and any skin missing a name another skin sets.
2. Take upstream's token **names**, never its values: the skins own every value. A new primitive gets a value in every
   skin and theme, in `tokens.css`.
3. Search for the retired tokens: `grep -rnE 'project-stripe-width|project-dot-size|shadow-tile|tracking-label|color-on-primary-'
   packages/frontend/src --include=*.css`. Use a `ProjectMark`, a hairline, sentence case and the plain bubble instead.
4. Search the new UI's text for state glyphs (● ▶ ■ ◆ ○ ✓ –) and swap each for a pill, an `Icon` or a `data-`
   attribute.
5. Compare the new UI with `DESIGN.md` (its components and named rules) and the card page: buttons, the lamp and the
   quiet working state, rails, panels, popovers, fields, sentence case, mono figures. Restyle it in its CSS module,
   with role tokens; nothing in a component may know which skin is on.
6. Check it in all six skins, Light and Dark (Settings' Look panel), and at phone width.
7. Leave upstream's comb out: `Comb*`, `combLife*`, `ForYouComb.test.tsx`, `combBackdrop.test.ts`, and its hunks in
   `ForYou`, `Header`, `Settings`, `animation.ts` and `tokens.css`, and its doc passages. Keep `useReducedMotion` in
   `animation.ts`. Upstream's `7b6466b` (`silent-empty-home`) isn't part of the comb, and is taken: Home's empty line
   is gone. See `docs/changelog/2026-12-02-home-comb-removed.md` and
   `docs/changelog/2026-12-05-upstream-seven-independent-commits.md`.
