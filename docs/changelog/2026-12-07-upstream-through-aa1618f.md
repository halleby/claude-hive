# Martin's commits through aa1618f, ported by hand

The fork now has the behaviour of the 11 commits on Martin's main after `775f990`, up to `aa1618f` (4–6 Dec), each
fitted to the fork's Pause, route, skins, Android phone and Meshnet. Spec: `docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md`.
No merge commit marks upstream as merged: the next intake starts after `aa1618f` and reads this entry.

## Detail

- **`68295e0` ARCHITECTURE split.** Redone on the fork's text: Martin's eight parts with his file names, then the
  fork's `parts.md` (the Overview table in full), `git.md`, `preview-service.md`, `time-worked-and-waited.md` and
  `project-structure.md`, so the core is about 26k. A round-trip check put every part back byte for byte. The budget
  is 140k for CLAUDE.md, CONCEPT, the core and DESIGN-PRINCIPLES (Martin's is 150k): the rest is for the person's own
  CLAUDE.md and memory. Roles, Versioning and Tech Stack stay in the core, since code comments cite them. Bringing in
  main's one-focus card page (5a2979e) pushed the four docs to 142.6k, so Lane Actions and Risks to Check First moved
  too, to `lane-actions.md` and `risks-to-check-first.md`, as CLAUDE.md's rule says.
- **`bf2717f`, `db9cdf7`, `bd3016b` role texts.** As written, in `roles/developer.md` and `roles/setup.md`.
- **`d74d66b` an amendment with nothing to build.** Through the fork's `moveToTryIt` (gains a note) and `openTryIt`,
  which reuses this start's seed. `onPlannerEnded` is async and checks the card again after `changedSince`. The
  planner's size counts on an empty plan. A route without Plan gets no shortcut: there's no planner to say so.
- **`691942b` subscriptions.** Keyed by `id`, the first 16 hex of the SHA-256 of the organization, not by its name:
  a personal organization's name holds the email. The page shows the Claude username for the personal one, from a
  slim `.claude.json` reader (`displayName`, `organizationName`), else "Personal". No email reaches the page, the
  API, `hive.db` or a log. The signed-in line stays at the Usage page's top right; Martin's Signed in badge isn't
  taken. Revisits `usage-history-on-the-usage-page`, whose account reader shrinks.
- **`a7a29f7` Refresh.** As written.
- **`aa1618f` Pause before the planner.** Reverses Sign off & pause from `upstream-seven-independent-commits`. Built
  on the fork's `CardPause.signoff` (`pause-a-card`), read at the move. Rejected Martin's "Plan · paused" Home entry
  and its notification: the card stays off Home, as a paused card does. On a route without Plan the switch, its title
  and the note say "developer". Back to Spec from the pause takes an open amendment over.
- **`73f7954` phone header and fixed usage file.** The meter is `UsageMeter layout="stacked"`; ☰ keeps `PhoneUsage`
  with the limit line, Retry all and "Signed in to", the name in bold. Home, + and ☰ keep 44px targets, not Martin's 32px.
  The meter follows the approved mockup, not Martin's code: "Session" and "Week", not his "S" and "W", `--space-1`
  gaps, its two lines 1px apart, and the red note's time in mono with `--space-4` sides.
  `fixed-usage.json` beside the database is for a test hive only: there the page hides Forget and the route refuses it,
  so the real store is never touched. Revisits `phone-over-meshnet`.
- **`48e273b` keyboard.** Only the non-iPhone half: `interactive-widget=resizes-content` in the viewport meta, `100dvh`
  panels, and forms whose fields scroll above a pinned actions row. Left out: `useVisibleScreen`, `StatusBarStrip`,
  `ui/Sheet`, safe-area insets and Safari's tint. If the tag fails on the phone, the fallback is Martin's
  `useVisibleScreen`. The card page and a project chat don't shrink with the tag: below 60rem both keep `height: auto`,
  and Chrome scrolls the focused reply box into view above the keyboard.
- **`7f87616`** needed nothing: the fork's phone Home already puts Working right under the entries.
- **Left for the next intake:** `1fac36e` (the iPhone status bar) and `6e6a749` (which subscription to switch to).
- **Not verified here:** the keyboard on the Android phone, and the large-memory-files warning in a new Claude Code
  session. Both are checks for Try it.
