# The four skins are built, and the card page carries the coupon track

The page now comes in Andon (the default), Fluent calm, Swiss precision and Hyperlegible, each light and dark, picked
in Settings' new Look panel beside the Theme and kept in this browser (`hive.skin`). A skin changes token values only.
The card page is the first screen in them: its lane strip is the coupon track, the one place the card's state shows,
and only one thing on it is lit at a time: what needs you is a lamp, working stays quiet, and while a question waits
the question is the lamp.

## Detail
- **Andon is layer 1:** its light values sit in `tokens.css`'s plain `:root` block and its dark ones in
  `:root[data-theme="dark"]`; the cockpit's Instrument values are gone, and only the primitives' names stay from it.
  The other skins are `:root[data-skin="…"]` blocks after them. The owner approved rewriting `tokens.test.ts`'s
  "has the cockpit's light values…" and "takes the cockpit's system fonts" for this. The marker comment
  `/* Layer 1: Instrument primitives (cockpit v0.60.0 web/styles.css) */` keeps its words, since `rules.test.ts` and
  `tokens.test.ts` find the primitives by it.
- **Links and the focus ring are in layer 2:** `--color-link` and `--color-link-hover` point at each skin's `--link`
  and `--color-focus` at its `--focus`, Andon included, so no `:root[data-skin]` block is left. The owner approved
  changing the two `tokens.test.ts` pins that tied them to the accent (Andon's accent is graphite, the primary
  button's fill, so links would have read as text).
- **The primitives keep the cockpit's names** (`--plane`, `--ink`, `--st-*`…) as the skins' shared vocabulary, plus
  `--lamp-*`, `--shell*`, `--link`, `--focus`, `--face-*`, `--fw-label`, `--fw-head`, `--fs-read`, `--lh-read` and
  `--fs-control`. `--st-waiting` and `--st-error` stay text-safe colours that mix into tints and words; the lamps are
  separate fills, since Andon's lamp amber (#F2B705) is far under 4.5:1 as text on a light pane.
- **Andon's graphite header in its light version** is an island: the header carries `data-shell`, and one block in
  `tokens.css` turns the role colours inside it to the shell's. Its menus and the New idea form open graphite too;
  splitting them back out would have needed a second copy of every role name.
- **Working is half its green and half the secondary ink** in every skin and theme, the critique's F1. Each skin's
  `--st-running` is the literal hex the browser computes for that mix, with the green and the ink named in a comment
  beside it, so DESIGN.md's `<skin>-<theme>-running` values are colours the token file holds (impeccable's doctor
  flagged the mixes). Two mixes land exactly on a half step (swiss-dark, legible-dark); they take the browser's
  rounding. `skins.test.ts` checks each literal is within one level of the mix. On the card page a working card's stub doesn't even take that: it keeps the plain ink
  outline with the loader in secondary ink.
- **Fonts bundled,** woff2, latin and latin-ext, from Google Fonts' own files, each folder with its family's OFL:
  Barlow Semi Condensed (500, 600, 700), IBM Plex Sans (variable 400–600, with italic), IBM Plex Mono (400, 500, 600;
  Andon's mono), Geist Mono (variable 400–800), Atkinson Hyperlegible Next (variable 400–700, with italic) and
  Atkinson Hyperlegible Mono (variable 400–700); about 510 KB, of which a browser loads only the current skin's.
  JetBrains Mono is dropped (F10). IBM Plex's OFL reserves the name "Plex"; the files are Google Fonts' own subsets,
  redistributed unchanged.
- **Chats read in the skin's reading face in dark too** (the owner's answer): `--font-chat` no longer differs by theme.
  Mono stays for code, tool calls and figures. This revisits the dark-theme spec
  (`docs/specs/2026-11-29-dark-theme-chosen-in-settings.md`), which set dark chats in mono.
- **The card page's state shows once:** the title's status pill is gone, and so is any word for it by the title; the
  coupon track's stub carries the state (the hand on the needs-you lamp, the loader in secondary ink for working)
  with its word in the stub's tooltip and spoken name ("Refine, Needs you"). The owner approved dropping the one
  `Card.test.tsx` assertion that pinned the word inside the title group.
- **One lit thing at a time (F6):** while a question or permission waits, the lane bar (`data-quiet`) and the Send row
  draw no primary, the reply's Send isn't primary, and the stub drops its lamp and its colour (`data-dim`) to the plain
  current outline. Confirmations still ask. The question card is lit all round, with the hand on a lamp in front of its
  question; its old one-sided rail went, as did the inset rails on the card page's error lines.
- **Stop sits beside the turn it stops:** in Plan, Build, Check and Ship the chat's Stop is next to the activity line
  inside the log, not at the pane's foot. On a phone the lane bar leaves Stop to the chat, so it shows once.
- **On a phone** the chat flows with the page (no scroll inside a scroll, so a question is never cut at the pane's
  fold), the question's own-words field is a 44px target, and the project's dot stands alone by the title. The reply
  box's placeholder wraps to two lines there, so the reply's Send and Stop stretch to the box's height and stay level
  with it as it grows.
- **The card title wraps to at most two lines** (`--card-title-lines`), the second cut with "…" past that; the owner
  approved changing `CardTitle.test.tsx`'s one-line test. Revisits `docs/specs/2026-11-29-one-line-title-on-the-card-page.md`.
- **Picked vs focus (F3):** a picked answer gets a check after its words as well as its tint; focus is a 2px ring in
  each skin's own `--focus` colour, `--focus-offset` off the element (F19), ink in Hyperlegible, blue in the others.
- **F5:** the reply box's placeholder now says "Talk it over: the question closes unanswered", as CONCEPT.md's Chat
  about this says (the owner approved the two tests that pinned the old words).
- **The greyed reason names the real blocker:** while a question or permission waits, Refine's Goods say "Answer the
  product owner first" and Mockup's Keep and Don't keep "Answer the designer first", on the card page and on Home
  (`laneActions` in `packages/shared`, which `Hive.forYou()` runs too). "Wait for … to finish" stays for a session
  still working with nothing waiting. A pending item wins, since the turn that asked runs on while it waits. The
  server's own 409 refusals (`hive.ts`) say the same ("Answer the product owner first."), so a greyed action reads
  alike wherever it shows.
- **From the code review** (`/code-review high --fix`): the graphite header's native controls take the dark scheme
  in Andon Light (`color-scheme` on `.header`); the card's menu comes before the coupon track in the DOM, so focus
  order matches the screen; the card's own stub, as a way-back link, is named with its state ("Spec, Needs you");
  and the chat's Stop sits beside the activity line but outside the log's live region, so a screen reader isn't
  told "Stop" each turn.
- **`packages/frontend/CLAUDE.md`'s Styling bullet** now points at the skins (applied outside this change's own edits,
  with the owner's approval).
- **Not done:**
  - **Density and the Card state setting** aren't in this change, nor are Home and the Board, which pick the skins up
    only through shared parts (buttons, badges, panels, the header).
  - **F38** (Swiss's Geist Mono 800 headings inside documents) is left as the owner's pick.
- **Verified** with the frontend's Vite server on its own port, no API proxy, every `/api` call answered from
  Playwright fixtures: a Refine card with a waiting question and a Build card working, at 1440×900 and 390×844 in every
  skin and theme, captures in the worktree's `.impeccable/review/` (git-ignored). Not covered: macOS rendering, the
  built page served by the backend, and the Meshnet phone path.
