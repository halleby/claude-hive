# Remove Home's comb backdrop

With nothing waiting, Home fills the window with the comb: a Game of Life on faint honeycomb cells that grow and fade
behind everything, under a see-through header. It is motion on the page the hive opens on, and nobody asked to watch
it. This spec deletes it from the fork, all of it: the canvas and its rules, their tests and tokens, the header's
see-through mode, and Settings' Animation switch. An empty Home goes back to one line under a solid header, as it was
before `empty-home-comb`. The comb came from upstream (the original claude-hive), so the merge checklist learns to
drop it again.

## Outcome

**What you get:**

- An empty Home is a still page: "Nothing is waiting for you. Everything is running on its own." under a solid header,
  the same header as on every other page. The line lasts until the next merge from upstream, which takes upstream's
  silent empty Home (see Design, Home).
- Nothing of the comb is left: no cells, no click on bare background that wakes any, no fade when an entry arrives.
- Settings has no Animation panel: Theme, then Remote access, then the notification panels.
- The activity line under chats and in the Sessions feed still moves, and still stands still under reduced motion.

**How to verify:**

- Open Home with nothing waiting: the line shows under a header with its fill and bottom line, nothing moves, and a
  click on bare background changes nothing.
- With Home open, make a card need you: its entry appears at the top at once, and the header doesn't change.
- Open Settings: there is no Animation panel.
- Open a card with a turn running: the activity line's logo and words move. Emulate reduced motion in the browser:
  they stand still.
- Search `packages/frontend/src`, case-sensitively, for `Comb` (capital C), `combLife`, `--comb`, `color-comb`,
  `useAnimation`, `hive.animation` and `data-clear`: nothing is found outside test files, and in test files only
  tests that assert the header has no `data-clear`. A lowercase or case-insensitive search for "comb" also finds
  `combobox` and `combine`, comments in test files that cite this spec or say the comb is gone, and two mentions that
  stay on purpose: `HiveMark.tsx`'s "three cells of a comb" (the icon's honeycomb) and the "His comb and activity
  band greys" comment in `styles/tokens.test.ts`. The build, the tests and the typecheck pass.

## Key decisions

- **The fork drops upstream's comb** (diverges). Upstream keeps working on the comb; the fork deletes it rather than
  switching it off by default. Code that nothing shows still costs every merge, every test run and every reader.
- **Deleted by hand, not by `git revert`** (diverges). The comb's two commits (`c4101dd`, `8146b8c`) came in through
  the upstream merge `eec1e9f` and were restyled since, so reverting them would conflict and take later work with them,
  such as Home's restyled error line.
- **Home goes back to its pre-comb shape** (reuses). `ForYou` renders `Header` and `<main>` in a fragment, as it did
  before `c4101dd` and as its phone branch still does. The `.page` wrapper, its `isolation` and `min-height: 100dvh`,
  `.main`'s `flex: 1` and `mainRef` existed only to put the comb behind the page and hand it clicks.
- **`Header` loses its `clear` prop** (breaking). The prop, its `data-clear` attribute and the transparent and
  transition rules in `Header.module.css` go. Home is the prop's only caller, in this repo.
- **`useReducedMotion` stays in `components/animation.ts`** (reuses). Only the switch leaves the file
  (`ANIMATION_KEY`, `readAnimation`, `storeAnimation`, `useAnimation` and the module's `refused`). The file keeps its
  name, so `ActivityLine`'s import and DESIGN-PRINCIPLES' citation still hold, and a merge meets the same file.
- **The comb's tests are deleted with it** (diverges). Existing tests are never removed without asking, so this asks:
  the comb's own test files go, with the tests of the header's `clear`, the Animation panel, the switch and the
  activity line ignoring the switch. The three comb names leave `tokens.test.ts`' allowed dark set. The reduced-motion
  tests stay.
- **The merge checklist learns to drop the comb** (extends). `.interface-design/system.md`'s "After an upstream merge"
  gains a step, beside the changelog entry's line, because that list is what the next merge from upstream follows.

## Goals

- An empty Home with nothing that moves.
- No comb code, tests, tokens or switch left in the fork.
- Source-of-truth docs that no longer describe the comb.
- A next merge from upstream that knows to leave the comb out.

## Non-goals

- The activity line's moving logo and sweeping words.
- The `data-pulse` spark in `global.css`, and the Usage page's spinner.
- The phone's Home, which never had the comb.
- Upstream's newer comb work (Animation as Off / When nothing waits / Always), not merged into this fork.
- A new design for the empty Home.

## Design

### Deleted files

`components/Comb.tsx`, `Comb.module.css`, `Comb.test.tsx`, `combLife.ts`, `combLife.test.ts`,
`pages/ForYouComb.test.tsx` and `styles/combBackdrop.test.ts`, all under `packages/frontend/src/`.

### Home

`pages/ForYou.tsx` drops the `Comb` and `useAnimation` / `useReducedMotion` imports, `want`, `combId`, `hasComb`,
`wanted`, `leaving`, `box`, `mainRef`, the leave timer and the comb's comment. The desktop branch returns
`<><Header /><main className={styles.main}>…</main></>`; the list inside `<main>` is unchanged, `EMPTY_LINE` included.

`pages/ForYou.module.css` drops `.page`, `.combBox` and `.combBox[data-leaving]`, and `.main`'s `flex: 1`. `.list`,
`.empty`, `.error` and the 60rem query stay as they are now.

The line is temporary. Upstream's `7b6466b` (changelog `silent-empty-home`) removes `EMPTY_LINE`, its `<p>` and
`.empty`, and has the `ForYou`, `Card` and `main` tests expect an empty list. It isn't a comb hunk, and the next merge
from upstream takes it: from then on an empty Home shows nothing in the list, only the In progress column. This card
keeps the line, since it isn't merging upstream.

### Header

`components/Header.tsx`: `export function Header()`, with no props, and no `data-clear` on `<header>`. The comb
sentences leave its doc comment. `Header.module.css` drops the `.header[data-clear]` and `.header[data-clear="true"]`
rules and their comment. `Header.test.tsx` drops the "the header's clear prop" block and the imports only it used.

### Settings

`pages/Settings.tsx` drops the Animation `Panel`, the `useAnimation` and `useReducedMotion` calls and their import.
`RemoteAccessPanel` follows Theme directly. `Settings.module.css`'s `.note` stays: Theme's note uses it.
`Settings.test.tsx` drops the "Animation panel" block and its `ANIMATION_KEY` import. The Remote access test ("sits
between Theme and the notification panels") already reads Theme, Remote access, notifications and stays as it is.

### The switch

`components/animation.ts` keeps `useReducedMotion` and its query helper, under a doc comment that says what it is now:
the system's reduced-motion setting, read live, for anything that moves. `animation.test.tsx` keeps its
`useReducedMotion` block and drops "readAnimation and storeAnimation" and "useAnimation".

Browsers that stored `hive.animation` keep the key. Nothing reads it, and clearing it would be code kept for good to
save a few bytes.

### Tokens

`styles/tokens.css` drops the comb's light block (`--color-comb-cell`, `-new`, `-old`, `--comb-cell-size`,
`--comb-generation`, `--comb-fade`, `--comb-leave`, with its comment) and the three comb lines and their comment in
the dark block. `styles/tokens.test.ts` drops the three comb names, and their comment, from the dark names it allows.
Its check that none of upstream's hex values is in `tokens.css` stays: it still holds.

### Loose ends in code

- `ActivityLine.tsx` drops the line "Settings' Animation switch is the comb's alone and isn't read here."
- `ActivityLine.test.tsx` drops "ignores Settings' Animation switch": there is no switch left to ignore.
- `lastChat.ts`' comment says "kept in this browser like the theme", without the animation switch.
- `pages/Card.test.tsx`' comment "Home's comb reads the theme" goes. The `ThemeProvider` wrappers the comb added to
  `Card.test.tsx` and `ForYou.test.tsx` stay: they mirror `main.tsx` and cost nothing.
- `HiveMark.tsx`'s "three cells of a comb" is the honeycomb of the icon, not the Game of Life, and stays.

### Docs

- **CONCEPT.md, The Page:** Home's comb sentences go, from "With nothing waiting, **the comb**" to "an emptied list
  grows a new one.", replaced by: with nothing waiting, Home says so in one line. Settings' **Animation** sentence goes.
- **ARCHITECTURE.md, Frontend:** the whole **The comb** passage goes. In **The activity line**, "Settings' Animation
  switch is the comb's alone and isn't read." goes. **The last chat** says "kept in this browser like `hive.theme`".
- **DESIGN-PRINCIPLES.md, Look:** the canvas rule loses its last sentence, which names the comb. The backdrop rule
  goes: it describes the comb's click hand-off, and nothing else on the page is a backdrop. The mask rule stays:
  `FeedEntryTool.module.css`' mask uses `black` and `transparent`. The reduced-motion rule names the activity line as
  the thing that moves, without the comb sentence or "The second thing that moves".
- **`.interface-design/system.md`:** the comb leaves "What differs by theme", "Martin's names stay", "Still drawn, not
  icons", "The other loops" and "Martin's screens". "After an upstream merge" gains a step: leave upstream's comb out
  (`Comb*`, `combLife*`, `ForYouComb.test.tsx`, `combBackdrop.test.ts`, its hunks in `ForYou`, `Header`, `Settings`,
  `animation.ts` and `tokens.css`, and its doc passages), keeping `useReducedMotion`. The step says upstream's
  `7b6466b` (`silent-empty-home`) isn't part of the comb and is taken: Home's empty line goes with it.
- **Changelog:** `docs/changelog/2026-12-02-home-comb-removed.md`. The lead says an empty Home is one still line again
  and the comb, its see-through header and Settings' Animation switch are gone from the fork. Its Detail cites
  `empty-home-comb` and `home-comb-backdrop`; `upstream-through-2fa3303`, saying its "His token names stay" no longer
  covers `--color-comb-*` and `--comb-*`, the dark set no longer has the three comb names, and the comb's colour
  probes are gone; and `moving-activity-line`, saying the Animation switch it kept as the comb's is gone. It says a
  future merge from upstream drops upstream's comb changes (with
  the system.md step) but takes `7b6466b` (`silent-empty-home`), so the empty line kept here goes then, that
  `useReducedMotion` stays in `animation.ts`, that browsers keep a stale `hive.animation`, and why a hand deletion and
  not `git revert`.

The comb's specs (`2026-11-30-empty-home-animation.md`, `2026-12-01-home-s-comb-as-a-quiet-backdrop.md`), its
changelog entries and its mockup `docs/mockups/home-animation-0d38f8/` stay: they are history, and entries are never
deleted.

## Open questions

- **Q:** The brief asks for lint to pass, but the repo has no lint script. Is the typecheck, with the styling rules in
  `styles/rules.test.ts` running among the tests, enough? **Default:** yes: build, tests and typecheck.
- **Q:** Should DESIGN-PRINCIPLES keep the canvas rule now that no canvas is left? **Default:** keep it, without its
  comb sentence. It is a general rule about tokens and theme that a future canvas would need again.

## Alternatives considered

- **Switch the comb off by default and keep the code.** Rejected in Refine: the person chose to delete it all.
- **Keep the Animation switch for later motion.** Nothing else would read it, and the activity line ignores it on
  purpose, so it would be a switch that does nothing.
- **Rename `animation.ts` to `reducedMotion.ts`.** A clearer name, but more churn here and a conflict on every merge
  from upstream, where the file keeps its name.
- **`git revert c4101dd 8146b8c`.** See Key decisions: they came in by a merge and were restyled since.
- **Keep the empty line for good, leaving upstream's `silent-empty-home` out at merges; or drop it now.** The review
  suggested keeping it for good; you chose to keep it only until the next merge takes upstream's silent Home.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk, in parallel.** The lead deletes the code and tests (every Design section but
  Docs) and runs the build, the tests and the typecheck. One subagent does the Docs section alone: CONCEPT,
  ARCHITECTURE, DESIGN-PRINCIPLES, `.interface-design/system.md` and the changelog entry. The lead reads its diff.
- **Opus 5.5 lead, Haiku 5.5 for the docs.** The code is deletions on settled lines; the docs chunk is the cheapest
  tier's work, each edit named above.

## Amendments

- 2026-12-02: How to verify's search now allows tests that assert the header has no `data-clear`, and test comments that cite this spec or say the comb is gone. Guard tests for an empty, still Home have to name what they guard against, and the check is about comb code being left, not about its name in a test.
