# Claude Hive — Design principles

This doc says how the page looks and behaves on every screen. New page-wide UI rules go here. Code that breaks one is a mismatch: point it out and ask which is right, as with `CONCEPT.md` and `ARCHITECTURE.md`.

## Look

The look is the cockpit's **Instrument** system (claude-code-cockpit v0.60.0), so the two tools that run side by side
read as one. `.interface-design/system.md` records it: its tokens, every component pattern with its measurements, and
what to do after an upstream merge. The reference is the approved mockup of
`docs/specs/2026-12-01-restyle-hive-fully-in-the-cockpit-s-inst.md`, `docs/mockups/restyle-hive-in-the-cockpit-s-instrument-7c0b1a/`
(its `#/sheet` shows the shared pieces). The token values in `docs/mockups/README.md` are the first look's history.

**Skins replace it, not yet built** (`docs/changelog/2026-12-02-skins-density-and-card-state.md`): Fluent calm, the
default, Swiss precision and Hyperlegible, each with a light and a dark version, chosen in Settings beside the Theme,
the Density and the Card state. The sketches are in `docs/mockups/skins-and-card-state/`. Every skin shares one
structure; **a skin changes token values only, never a component's CSS,** and the rules below hold in every skin.

The CSS is built so that the whole app can be restyled without touching any component:

- **Design tokens are the only place a raw value lives.** Colors, fonts, font sizes, spacing, radii and shadows are CSS custom properties in one file, `packages/frontend/src/styles/tokens.css`.
- **`tokens.css` has two layers.** The first holds the Instrument primitives under the cockpit's own names and values (`--plane`, `--surface-1`…`3`, `--ink`…, `--accent`, `--st-*`, `--sc-*`, `--fs-*`, `--sp-*`, `--r-*`, `--dur-*`), so a value the cockpit retunes copies over 1:1. The second is hive's role names, which point at the primitives with `var()`. **Components use only role names;** a primitive read anywhere but `tokens.css` fails the styling-rules test. Where the Instrument needs a role hive has no name for, it gets a new hive-style name, such as `--color-working` or `--shadow-popover`.
- **Tokens are named by role, not by look:** `--color-needs-you-bg`, not `--orange-100`. Restyling changes the values and never the names, so CSS merged from upstream still resolves.
  - **The one exception is the project palette,** named by hue (`--color-project-blue` … `--color-project-slate`), since the Projects page names each color to you. A restyle still changes only the values: the shade changes, and blue stays blue.
  - **`[data-project-color="<key>"]` maps a project's key to its token** as `--project-color`, in `global.css`. A component sets the attribute on its root and styles with `var(--project-color)`.
  - **`[data-state="<state>"]` maps a card state to its colours** in the same way: `--state-color`, `--state-tint`, `--state-ink` and `--state-border`, for `working`, `needs-you`, `stopped`, `versions` and `done`.
- **A state's tint, text and border are mixes of its one colour,** in `tokens.css`: the tint is 14% over transparent, the text 70% mixed with ink, the border 55%. A component never writes `color-mix()`.
- **Labels are sentence case.** No `text-transform: uppercase`, and no letter-spacing.
- **A card's state takes one channel, chosen in Settings' Card state.** The icon comes from the state (a hand for needs you, a loader for working, an octagon for stopped, two branches for versions, a circle with a check for done), and its sentence-case word ("Needs you", "Working") is its name wherever the word isn't shown. **Icon by title**, the default: the icon in the state's colour before the title, nothing else. **Rail and icon:** a rail on the leading edge in the state's colour (3px on tiles and mini tiles, 4px on Home entries) and the bare icon. **Outlined pill:** icon and word in a thin outline of the state's colour. **Pill, rail and dot**, the look before skins: the filled pill (`ui/Badge`), the rail, and the project's dot. Compact shows a pill's icon alone. A glyph never marks a state in text.
- **Icons are one line set,** in `packages/frontend/src/icons/`, the set's master copy, with its MIT notice (`LICENSE-ICONS`). A component asks `Icon` (`components/ui/Icon.tsx`) for an icon by hive's id, such as `lanes.build`, and never imports an SVG. An icon stands in front of words. It stands alone in five places only, and its words stay its name: ☰ (`aria-label`), Compact's pill, a card's state icon when Card state shows no word, the project chat list's asking mark and a sound's play button. Icons take `currentColor`, and their sizes are tokens (`--icon-size`, `--icon-size-md`, `--icon-size-sm`) that only `Icon.module.css` reads. A new icon is exported straight into that folder with the icon skill's tools, run from a copy outside the repo, as the folder's `README.md` says. The tools themselves are never copied in: their licence doesn't allow publishing them.
- **Colour means status:** green, amber, red and violet mean working, needs you, stopped and versions, and nothing else.
- **The project colour is a 7px dot** (`ui/ProjectDot`) by the project's name, never a stripe, a rail or a tile's border. It marks the project's headings (Home's column, the Board's rows and panels, Projects); a card carries it only in the Pill, rail and dot card state.
- **Depth is hairlines and surface steps.** Panels and tiles have no shadow; menus and popovers are the only depth, on `--color-popover-bg` with `--shadow-popover`.
- **Figures are mono with tabular numerals:** counts, percentages, tokens, money, ports and the version.
- **Targets are 32, 28 and 24px** (a button, a compact one, a small one), which pass WCAG 2.2's 24px minimum. Text holds 4.5:1 in both themes; disabled controls are the only exception.
- **Text in the accent uses `--color-accent-text`,** the accent 70% mixed with ink, never the raw accent: links and ghost buttons. A recommended option is an ordinary button whose words end "(Recommended)", with no outline and no tag. Links have no underline until you hover them.
- **Selected inside a group, picked when alone.** In a segmented control (`ui/Segmented`: By lane / By project, Settings' theme, the lane steps) the pressed item is selected: `--color-selected-bg` (surface-3) with ink at 600. A pressed thing that stands alone (a question's picked answer, a feed's picked answer, the picked sound) is picked: `--color-picked-bg` with a `--color-picked-border`.
- **Markdown takes its colors from where it sits:** its fill, border, quote text and link colors come from `--md-fill`, `--md-border`, `--md-quote-text` and `--md-link` when the container sets them. Left unset, they fall back to the usual tokens. Your own bubble is an accent tint with ink text, so it needs no overrides, and the `--color-on-primary-*` tokens are retired. `Markdown.module.css` never names another component's class.
- **Components are styled with CSS Modules:** one `.module.css` next to each component, using only `var(--…)` role tokens. No hex codes, pixel sizes or font names appear outside `tokens.css`; the visually hidden pattern's `width: 1px` and `height: 1px` are the one exception.
- **No inline styles,** and no style objects in TSX. A state that changes the look (picked, needs you, stopped) is a class or a `data-` attribute that the CSS selects on.
- **The fonts are the system's:** `--font-ui` starts with Segoe UI Variable Text and `--font-mono` with Cascadia Mono, as in the cockpit, falling back to SF on macOS. Nothing is bundled and nothing loads from the network.
- **The hive's icon files keep fixed colors:** `packages/frontend/public/favicon.svg`, the phone app's `manifest.webmanifest` and its PNGs (`hive-icon-192.png`, `hive-icon-512.png`, `hive-icon-maskable-512.png`, `hive-badge-96.png`), and the notification image `packages/backend/assets/hive-icon.png` hold their colors as raw values, since a tab strip and a notification don't know the theme. The header's mark, `components/HiveMark.tsx`, takes its colors from the `--color-logo` tokens like any component: the top cell in the accent, the others in ink.
- **Shared building blocks live in `components/ui/`:** button, icon button, segmented control, badge, panel, chip, switch, chat bubble, text box. Pages are built from them.
- **A canvas reads its colors and sizes from tokens,** with `getComputedStyle` on its host element, and reads them again when `useTheme().resolved` changes, so the theme rule below holds for a canvas too. Its CSS size comes from its module; code sets only its backing size, from its CSS size.
- **A mask's `transparent` and `black` stops need no token:** a mask reads only alpha, so they aren't colors you see.
- **Motion follows the system's reduced-motion setting,** read live through `useReducedMotion()` (`components/animation.ts`). Anything that moves has a still form for it, and it isn't only slowed down. What moves is the activity line (`components/ActivityLine.tsx`): its still form is the logo standing at full strength and the words in plain muted ink. A CSS animation follows the hook through a `data-` attribute (`data-still`), never an `@media` query, so the hook stays the one place that decides.
- **The dark theme is a second set of token values,** in the `:root[data-theme="dark"]` blocks at the end of `tokens.css`. They redefine the primitives, and only the role tokens that really differ by theme; no other stylesheet mentions `data-theme`, so a component never gets dark styles of its own. A rule that must look different in dark uses a role token whose two values differ:
  - **`--font-chat`** is what a chat is written in: chat messages, the reply box and a question's text. The UI font in light, the mono stack in dark. Bubble labels, buttons and a question card's chrome stay on `--font-ui`; inline code and tool calls on `--font-mono`.
  - **`--color-scheme`** is `light` or `dark`; `global.css` sets `color-scheme` from it, so native scrollbars, inputs and checkboxes follow.
  - **`--color-popover-bg` and `--color-popover-hover`:** a menu sits on surface-1 in light and a step up, surface-2, in dark.
  - **`--color-done-text`** is a 60% mix in dark, where 70% falls under 4.5:1 on its tint.
  - **`--color-project-slate`** has its own value in each theme; the cockpit has no slate.
  - **`--decoration-link`, `--color-selected-*` and `--color-control-accent` no longer differ by theme.** The names stay, since `styles/rules.test.ts` requires them in the light set. The recommended outline's token is gone, with the outline.
  - **`styles/rules.test.ts` guards it:** it fails on a dark name the light set lacks, on `data-theme` in any stylesheet but `tokens.css`, on a primitive read outside `tokens.css`, on a pixel size outside `tokens.css`, and on uppercase or letter-spacing.

## Keys

- **Every multi-line text box is a `TextBox`** (`components/ui/TextBox.tsx`), never a bare `<textarea>`. A frontend test fails on a `<textarea` anywhere else.
- **Enter, and Cmd+Enter / Ctrl+Enter, press the box's button.** Shift+Enter makes a new line. Shift is the only modifier that does: Alt+Enter sends too.
- **While the box's button is greyed out, Enter does nothing:** no send and no new line.
- **While an input method (IME) is picking a word,** Enter only picks the word.
- **One-line fields keep the browser's own Enter.**
- **A chat's reply box takes the cursor when you arrive,** or when Esc puts your message back in it (below): you open
  a project chat or a card whose lane has a reply box, you pick a chat, or the card moves to a new lane while you're
  on its page. It doesn't while a question waits, when the box is greyed out, when you're typing in another field, or
  on any live update afterwards. A chat screen gets this from `useFocusOnArrival` (`components/focusOnArrival.ts`).
- **Esc stops a chat's reply,** as Stop does, on a card in Refine, Mockup or Spec and in a project chat, while Stop
  is shown. It doesn't stop anything while you're typing in another field, on a card whose reply box is greyed out,
  or on a card that waits for Claude's API. It works on the hive's page only, not in the mockup's own tab. If the
  reply was answering the message you last sent from the reply box, and the box is empty, that message comes back
  into it, with the cursor at its end. A chat screen gets this from `useEscToStop` (`components/escToStop.ts`).
- **Whatever closes on Esc takes it first.** While it's open, its root carries `data-takes-escape`, and Esc stops
  nothing. Menus, confirm rows, New idea, Delete questions and every dialog do this.

## Phone width

Below 40rem the page takes a phone layout by itself (`docs/specs/2026-12-01-mobile-view-over-meshnet.md`). There's no
layout toggle: the width decides, whether the page is opened on a phone over Meshnet or in a narrow window.

- **Every phone rule sits under `@media (max-width: 40rem)`,** written out, as the 60rem queries are; `PHONE_QUERY` in
  `components/phone.ts` is the same query for the one place the structure differs, Home (`usePhoneWidth()` renders
  `PhoneHome` there). The desktop rules aren't touched, and between 40rem and 60rem Home is as it is on the desktop.
- **Targets are 44px:** a compact `Button` is `--target-touch` (44px) tall in `--text-base` on a phone, as are the
  sheets' rows and the Pair page's field and links. The desktop's `--target-min` stays 32px.
- **Text fields are 16px** (`--text-input-touch`), so iOS doesn't zoom into one that gets focus.
- **The phone header** keeps the hive mark, Home with its count, New idea and ☰, and sticks to the top. Board, the
  Projects filter, the usage meter and the version move into ☰. ☰ and New idea open across the width, over
  `--color-scrim`, and a tap on the scrim or Escape closes them.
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

- **Left is where you talk:** the lane's chat, or in Try it your feedback box. **Right is what the lane is about,**
  under the lane bar. Each half is half the width, and below 60rem they stack.

| Lane | Left: where you talk | Right: what the lane is about, under the lane bar |
| --- | --- | --- |
| Ideas | The project chat the idea came from, if any | The idea, with Save |
| Refine | Product owner | The brief |
| Mockup | Designer | The mockup, then the brief |
| Spec | Spec writer | The spec |
| Plan | Planner | The plan |
| Build | Developer | What sent it back, Check's bugs, the checklist |
| Check | Reviewer | The Check round, the build |
| Try it | Your call: Try it's notes and your feedback box | Try it: the app and the test guide; then Check, Build, Plan |
| Ship | Landing | Ship: what Land on main will do; then Check, Build, Plan |
| Done | The exception: the landed commit | The spec, Check, Build, Plan |

A look-back at a finished lane follows the same table, with no lane bar and nothing to press.

- **A lane the card's route left out has no panel:** no Plan panel, and no Check panel unless the card has a Check round to show. The lane strip strikes it through, a coming one too.

**Where lane actions show:**

- **The lane bar,** at the top of the right column (`components/LaneBar.tsx`), shows every action on offer, Stop
  included. It sticks while its column scrolls, and isn't drawn when it has nothing to show. In Spec it shows only Stop
  and Retry until the spec is written.
- **Next to Send** in Refine, Mockup and Spec, and **next to Send back** in Try it: the same list, but Stop, which
  sits beside Send. Each lane view calls `laneActionsFor` once and gives that list to every place.
- **Under a chat with no reply box** (Plan, Build, Check, Ship): Stop, beside the turn it stops.
- **An error line** keeps its own buttons.
- **Not lane actions,** so they stay with what they act on: Save, Keep it after all, the app's own buttons, Edit.

- **The bar holds buttons, Spec's review state and the reason, never a prompt.** One reason line, from
  `greyedReason`, shows under the bar and under the Send row: why the main action is greyed, or nothing.
- **Each place presses on its own** (`useLaneActionPress`): its own error line, and all its buttons wait while its call
  runs. The bar's buttons are compact; next to Send they are full size.
