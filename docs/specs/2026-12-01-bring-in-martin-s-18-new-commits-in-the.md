# Bring in Martin's 18 new commits, in the fork's own look

Martin's claude-hive (`upstream/main`) has 18 commits since the fork last merged it (`b3e8ec7`, 2026-11-30). They bring
features, fixes and three visual touches. This card merges them, up to `2fa3303`, into the card's branch with a real
merge. It does that only after the Instrument restyle and the Line icons have landed, so Build starts from the restyled
code. Martin's behaviour comes in as it is. Everything his commits draw is redrawn in the Instrument look with the line
icons, to the approved mockup, and the fork's Windows support is kept. While the card is still in Try it, you merge
its branch into the fork's main by hand, so that Martin's history stays linked to the fork's. Then Accept and Land on
main move the card to Done without a squash. The Manually merged mark on that ending comes from a small card of its
own, which lands first.

## Outcome

**What you get:**

- Main holds Martin's 18 commits through `2fa3303`, joined by a real merge. The next update shows only what he pushed
  after them.
- His features and fixes work in the fork on Windows: the usage-limit wait, ideas that wait for another card, Make it
  phases, a rulebook in each project's repo (with his rulebook file and its one rule), the card's History page, Add &
  start, ready or waiting with a confirm on Good, What you get on Home, and the six fixes.
- Everything they draw is in the Instrument look with the line icons, as in the approved mockup: the comb, the moving
  activity line, "(Recommended)" in the button, History, the rulebook, phases, the waits and limit lines, and the
  confirm row.
- This card reaches Done after your hand merge, with nothing squashed. It's marked Manually merged once the Manually
  merged card is on main.

**How to verify:**

- In Check: on the card's branch, `git merge-base --is-ancestor 2fa3303 HEAD` succeeds. After you land:
  `git merge-base --is-ancestor 2fa3303 main` succeeds, `git log --oneline main..upstream/main` lists only commits
  Martin made after `2fa3303`, and the card is in Done.
- On Windows: install as `CLAUDE.md` says, then run `npm test` and `npm run typecheck`. No test fails except those
  that already fail on the base Build started from, which the developer's report lists. The styling-rules test passes
  over Martin's CSS modules too. `tokens.css` holds none of the colour values Martin's commits added.
- In Try it's scratch hive, open each view the mockup's Page bar lists, first in Light and then in Dark. Each one
  matches the mockup, with Session says set to Waiting and then to Ready. Try Add & start, Waits for, Make it phases,
  Esc on a running reply, typing over a picked option, and History's Earlier and Later. A state the scratch hive
  can't reach, such as a hit usage limit, is `cant-verify` for its look.

## Key decisions

- **Built only once the restyle and the Line icons are on main** (reuses the Line icons spec's guard,
  `2026-12-01-line-icons-folded-into-the-restyle`). The hive can't yet make a card wait for another one: Martin's
  waits-for arrives with this card. So the guard has three steps:
  - **Before sign-off:** once both cards have landed, the spec writer re-reads this spec against main, updates any
    names that moved, and a new review runs.
  - **At Plan:** the planner reads the base with `git show <base>:<path>`. If the base lacks `.interface-design/system.md`
    (the restyle) or `packages/frontend/src/icons/icons.json` (the Line icons), it reports `blocked` with "The restyle
    and Line icons cards aren't on main yet".
  - **At Build:** the developer checks again after Build's merge of main, and blocks the same way.
- **One real merge of `2fa3303`, pinned** (reuses `b3e8ec7`'s way). The developer runs `git merge` with the full hash
  in the card's branch, after Build's own merge of main. There's no cherry-pick, no rebase and no squash. Commits
  Martin pushes later belong to the next update.
- **Behaviour from Martin, the look from the fork** (extends the restyle's "hive's names stay, and components use only
  them"):
  - In a conflict, the backend, shared code, roles and TSX logic take Martin's side. The fork's own features on main
    stay beside his: its Windows support, and Try it's run-once and ticks and the Fable week in the usage meter, which
    landed after this spec was written.
  - CSS modules and `tokens.css` take the fork's side, and Martin's new rules are rewritten in Instrument terms.
  - Martin's own token names stay (`--color-comb-*`, `--color-activity-band`, `--activity-logo-*`, `--comb-*`,
    `--history-*`), so his CSS modules still resolve and later merges conflict less. They get Instrument values in
    `tokens.css`'s role layer.
- **Martin's removals win where you chose his behaviour** (diverges from the restyle). `720153a` puts "(Recommended)"
  in the button's words and removes `--color-recommended`, together with the outline. So the restyle's accent outline
  on the recommended option goes too.
- **The comb in ink grey, the activity logo in the brand colours** (new; your Mockup answers). The comb's cells are
  ink mixed over the plane. The activity line's logo is the header's mark: the top cell in accent blue, the other two
  in ink. The values are in the mockup's `upstream.css`.
- **The icons Martin's screens need are drawn in `hive-icons` first** (reuses the Line icons rule "a new icon is made
  in `hive-icons` first, then copied"). Ten new files and twelve new ids, listed under Design. No component imports
  an SVG.
- **Fitting to Windows changes words, and code only where Windows needs it** (diverges from Martin). His page text and
  docs say "macOS Reduce motion" where the code reads `prefers-reduced-motion`, which follows Windows' own setting. The
  fork's text names your system's setting instead. In `sdkRunner.ts`, the one file both sides change, both sides are
  kept. A test of Martin's that fails for a Windows cause is fixed in code. A defect in his behaviour that isn't about
  Windows or the look isn't this card's bug: it goes in the reviewer's summary and the changelog, never to Build.
- **Tests that pin Martin's look are rewritten to the Instrument look** (breaking, for tests). This covers the colour
  values, CSS declarations and markup that his tests assert, in `Comb.test.tsx`, `combBackdrop.test.ts`,
  `ActivityLine.test.tsx`, `History.test.tsx`, `PendingCard.test.tsx` and any others. No test is removed, skipped or
  loosened, and the developer lists every test it rewrote in its report. Signing off this spec is the approval your
  rule on editing tests asks for.
- **Manually merged comes from a card of its own, landed first** (reuses that card's Ship change). This card changes
  nothing in Ship. Today's Ship already moves a card whose branch is on main to Done, as "(already on main)". The
  small card adds the mark, and lands by the normal squash while this card waits for the restyle and the Line icons.
- **This card lands by hand, before Accept** (diverges from Ship's one squashed commit per card). Ship would squash
  away Martin's parent. So while the card is still in Try it, you merge its branch into the fork's main with
  `--no-ff` and push it to `origin`, your fork. Then you start the hive again, Accept, and press Land on main. Accept
  commits nothing, so the card reaches Ship with its branch already on main, and no press can squash it.

## Goals

- Take in all 18 of Martin's commits so the fork keeps up with the original, and later updates stay small.
- Keep the fork's own look, and its Windows support, through the merge.
- Land this card on main without squashing away Martin's history, and still let it reach Done.

## Non-goals

- Changing the fork's look beyond fitting Martin's additions into it.
- Any change beyond what Martin's commits do, except fitting them to the fork (Windows, the Instrument look).
- The Manually merged mark: its own card.
- Fixing defects in Martin's behaviour that aren't about Windows or the look.
- Teaching Ship to land a merge commit itself.
- A tool or routine for future updates from upstream.
- "Pause near the plan's usage limits": it overlaps Martin's usage-limit wait, but it stays its own card.
- Doing anything to Martin's repo but fetching from it. Nothing is pushed there: the `upstream` remote's push URL
  stays `DISABLED`, and every push in this spec goes to `origin`, your fork.
- Restyling Martin's mockup folders (`api-failure-bug-ccaea0`, `spec-issue-fd1042`, `lane-history-for-cards-5587e2`,
  `home-animation-0d38f8`). They come in as they are: they're records of his approvals.
- Making notifications work on Windows. His Usage limit kind comes in, and still reaches only macOS.

## Design

### The approved look

The approved mockup is `docs/mockups/update-from-the-original-claude-hive-94d39e/index.html`. Its base is the Line
icons card's mockup, which is the restyle's mockup with the icons added. `upstream.css` holds Martin's additions, each
block named by the commit it draws. Its bottom bar switches the Page, the card's lane, what the session says, the usage
limit and the theme. The dashed "new" tags mark what Martin adds, and aren't part of the app. Main's restyled
components win wherever they differ from the mockup's base. The mockup is the reference for Martin's additions, and
this spec wins over the mockup.

### The merge

1. Build merges main into the card's branch, as it always does. The guard above then checks that the restyle and the
   Line icons are on main.
2. The developer runs `git fetch upstream` and
   `git merge --no-ff 2fa33031e0050cecd6cade11b39ea65c33127349`. The message follows `b3e8ec7`'s form:
   "Merge the original's main: …", then "Takes in IngvarKofoed/claude-hive 2fa3303 …".
3. The merge commit resolves every conflict, so the tree builds and its tests run. Fitting Martin's screens to the look
   comes in commits after it, on the same branch.
4. Later Build visits merge main again as usual. The upstream merge is never repeated.

A trial merge onto today's main conflicts only in `packages/backend/src/sessions/sdkRunner.ts`. The resolution keeps
the fork's `relative, sep` import and `.split(sep).join("/")` in `describeTool`, beside Martin's `apiError` import,
the `SDKRateLimitInfo` type and the `set_status` tool. Onto the restyle and the Line icons, about 60 more files are
changed by both sides. Most of them are CSS modules, TSX and tests in `packages/frontend/src`, plus the three source
docs. They're resolved by this table:

| Files | Resolution |
| --- | --- |
| Backend, shared, `roles/` | Martin's side. Where the fork's own code touches the same lines, both sides are kept: its Windows support, and the features that landed on main after this spec was written (Try it's run-once and ticks, the Fable week in the usage meter). |
| TSX | Martin's behaviour and markup, with the fork's own features kept beside it, as in the row above. The restyle's and the icons' markup stays wherever the look needs it: the pill's icon, `data-state` for the rails, the project dot, and `icon` props. |
| `.module.css` | The fork's side. Martin's new rules are rewritten with hive role tokens, as the mockup draws them. |
| `tokens.css` | The fork's two layers. Martin's new names are added to the role layer with Instrument values, and the names he removed are removed. |
| Tests | Both sides. Tests that pin a look are rewritten to the fork's look (Key decisions). |
| `CONCEPT.md`, `ARCHITECTURE.md`, `DESIGN-PRINCIPLES.md` | Both sides. Where Martin describes his look, the text is rewritten to the fork's look (Docs). |
| Martin's specs, changelog entries, mockups, `docs/hive/rulebook.md`, `vite.config.ts` | As they are. |

### Martin's screens in the Instrument look

| Commit | What it draws, in the fork |
| --- | --- |
| `eeaacb0` usage-limit wait | Tiles and mini tiles show "Waiting for the limit · resets 15:50" under the Working pill, with the `badges.limit-wait` hourglass, in muted text and with mono figures, as the mockup draws it. In the chat, the activity line becomes the same line and stands still. While the limit holds, the header's meter becomes one line in the critical tint ("5-hour limit hit · 2 cards wait · resets 15:50"), still a link to Usage, with a compact Retry all. Settings gets a Usage limit switch. |
| `c4101dd`, `8146b8c` comb | While nothing waits, a Game of Life on hexagonal cells fills the window behind an empty Home. Its cells are ink over the plane: 3, 13 and 6% in Light, and 3.5, 15 and 7% in Dark. While it shows, the header has no fill and no bottom line. Settings gets an Animation panel with one switch. When the system asks for less motion, the comb is one still picture. |
| `35daa9a` activity line | The header's mark, with its cells lighting in turn, and a band of ink sweeping over the muted words. It stands still when the system asks for less motion. |
| `720153a` Recommended | The recommended option reads "Keep it as built (Recommended)" in an ordinary button, with no outline and no tag. |
| `368bcca` ready or waiting | The lane bar gets a status line: "Spec ready" with `lanes.done`'s circle check, or "Waiting for your reply: …" with the hand. Home's tags read "Refine · ready" or "Refine · your turn". While a session waits for your reply, Good, Review and their siblings open a confirm row under the button: the hand, "The spec writer is waiting for your reply: …", the action's own label as the primary button, and Cancel. Esc closes the row. |
| `5da3913` What you get | Spec entries on Home show "What you get", and Refine entries "What done looks like", in an inset section under the entry's line. Each has a small secondary label over its list. |
| `5c166ef` Add & start | New idea and Make it an idea offer Add (primary), Add & start (with `laneActions.start`) and Close. |
| `098ec62` waits and phases | New idea gets a Waits for select, grouped by lane, with a note under it. While an idea waits, its tile shows "Waits for <title>" with the `badges.waits-for` link icon and a lane chip, and its Start and Add & start are greyed with the reason. Once that card is on main, the line reads "<title> is on main" with `lanes.done`'s icon, and Home lists the idea as "Ideas · ready". In a project chat, Make it phases (`navigation.make-phases`) opens numbered phases. Each phase has Move up, Move down and Remove. The first phase has Waits for, and every later one shows "Waits for phase n". |
| `d6f9749`, `8904b49` rulebook | Each project's card on Projects gets a Rulebook section with `navigation.rulebook`. Read, it groups the rules by role, each role with its lane chip, and has Edit. Edited, each rule is a text box with Remove, with Add a rule (`controls.add`) and an "Add rules for" select, and Save and Cancel. A project without a rulebook has one line and Add a rule. |
| `017d8ba` History | The card's ☰ gets History (`navigation.history`) above Sessions. The page has the timeline on the left: days, a dot per visit on a hairline rail, an Amendment chip, a "sent back" line with the back icon, and the current visit's pill. The open visit is on the right: chips with mono times, links to Sessions and Tokens, the sent-back box, and two read-only columns. It has Earlier and Later (`controls.earlier`, `controls.later`) and a link back to the card (`navigation.back`). Its Done visit shows the Done panel. |
| `1eb0477`, `3e998af`, `9a73e48`, `ba4fc9a`, `243582c`, `2fa3303` | Behaviour only. The Usage page's retry countdown counts down in the reset countdowns' form, with its figures in mono. |

`.interface-design/system.md` gets the patterns this adds: the comb, the activity line, History's timeline, the confirm
row, and the waits and limit lines. Then the next merge can be brought back to the look from it.

### The new icons

The ten files are drawn in `C:\Users\rhj\ClaudeCode\hive-icons` with the kubai-icons skill, in the set's line style
(stroke 2, `currentColor`). They're added to its `icons.json`, and the set is copied into
`packages/frontend/src/icons/` as the Line icons card does. `icons.test.ts` then covers them.

| Id | File | Where |
| --- | --- | --- |
| `navigation.history` | `history` | the card ☰'s History |
| `navigation.rulebook` | `book-open` | the Rulebook heading on Projects |
| `navigation.make-phases` | `list-plus` | Make it phases. Make it an idea beside it takes `navigation.ideas`. |
| `navigation.back` | `arrow-left` | History's link back to the card |
| `badges.limit-wait` | `hourglass` | the limit line on tiles, mini tiles, the chat and the header |
| `badges.waits-for` | `link` | the waits line, and "Waits for phase n" |
| `controls.earlier`, `controls.later` | `chevron-left`, `chevron-right` | History's Earlier and Later |
| `controls.move-up`, `controls.move-down` | `arrow-up`, `arrow-down` | a phase's move buttons |
| `controls.add`, `controls.remove` | `plus`, `trash` (existing files) | Add a phase, Add a rule, New chat, and a phase's Remove |

`controls` is a new group in `icons.json`, so `IconName` includes it.

### Windows

- **Words:** Settings' Animation note reads "Your system asks for less motion, so Home shows it as a still picture."
  Martin's comments and `DESIGN-PRINCIPLES.md` say "the system's reduced-motion setting" where they say macOS.
  `useReducedMotion()` is unchanged.
- **Tests:** Before merging, the developer runs `npm test` on the base Build started from and records what fails. Its
  report lists those tests, so Check can compare. After the merge, nothing else fails: a test of Martin's that fails
  for a Windows cause is fixed in code. Martin's tests that write `#!/bin/sh` hooks run through Git for Windows, as
  git's own hooks do. His slower Vitest timeouts in `vite.config.ts` come in as they are.
- **Dependencies:** Martin's commits change no `package.json`, so the install is the same one `CLAUDE.md` gives.

### Manually merged, in its own card

Manually merged is a small card of its own, and it lands before this one reaches Ship. On a card whose branch is
already on main (`git merge-base --is-ancestor <branch> <base>`), its Land on main skips the squash, the committer,
the tests and the push. It records the commit that brought the branch in, and moves the card to Done marked Manually
merged. This spec's first draft sketched it in `landFlow`, and that card's own spec starts from there. One pitfall
this spec's review found carries over: `moveLocalMain` must get the base's tip (`git rev-parse <base.ref>`). Only
`Landed.commit` is the merge it found, which is behind the tip once anything else has landed.

This card needs that card only for the mark. If it isn't on main when this card reaches Ship, Land on main still moves
this card to Done, as "(already on main)", through today's Ship.

### Landing this card by hand

Do this while the card is still in Try it, once you've tried it. Don't press Accept before it.

1. Stop the hive. Copy `~/.claude-hive/hive.db`, together with `hive.db-wal` and `hive.db-shm` when they exist: the
   database runs in WAL mode, and Martin's migrations change it at the hive's next start. A hive left running under
   `npm run dev` would also restart by itself on the half-written tree during the merge.
2. In your checkout, on an up-to-date main, run
   `git merge --no-ff hive/update-from-the-original-claude-hive-94d39e`. The message is "Merge the original's main: …"
   in `b3e8ec7`'s form, ending with `Spec: docs/specs/2026-12-01-bring-in-martin-s-18-new-commits-in-the.md` and
   `Hive-Card: 94d39eff-4311-4531-96cf-8372405aa142`.
   If the merge conflicts because main has moved since Build, run `git merge --abort`, start the hive, and press Send
   back with the conflict as your feedback. Build brings main in, and the card comes back through Check and Try it.
3. `git push origin main`. `origin` is your fork. Nothing goes to Martin's repo.
4. Start the hive.
5. Accept, then press Land on main. The card moves to Done: marked Manually merged once that card is on main, and as
   "(already on main)" while it isn't.

### Docs and changelog

- **`CONCEPT.md`, `ARCHITECTURE.md`, `DESIGN-PRINCIPLES.md`** take Martin's additions, with his look's words rewritten
  to the fork's. That means his colours, his outline, and "macOS Reduce motion" where the code follows the system. The
  restyle's and the Line icons' statements stay.
- **Changelog:** `docs/changelog/<date>-upstream-through-2fa3303.md` lists each of the 18 commits by hash, with what was
  fitted to the fork. It cites `2026-11-30-runs-on-windows` and the restyle's entry. Its Detail lists each defect in
  Martin's behaviour that this card left as it is, with its cause.

## Open questions

- **Q:** Should the hand landing be one commit with Martin's main as its second parent? That's `b3e8ec7`'s exact shape,
  made with `git commit-tree` from the branch's tree, and it leaves the card's checkpoint commits off main. The
  Manually merged card detects a branch on main by ancestry, so that shape would end as "(already on main)", without
  the mark. **Default:** no. Merge the card's branch with `--no-ff`. Ancestry is the exact test "already on main"
  means, and the card's commits stay off main's first-parent line.
- **Q:** What if Martin pushes more before Build? **Default:** the merge stays pinned to `2fa3303`, and the newer
  commits are the next update's.
- **Q:** This card's worktree setup failed: it ran past 10 minutes. So Try it would have no app to start.
  **Default:** set the worktree up again from the card before Build. The developer doesn't change setup.

## Alternatives considered

- **Cherry-picking or squashing Martin's commits.** That would lose the link to his history, and the next update would
  list all 18 again.
- **Merging before the restyle.** The restyle would then have had to fit Martin's screens as well. You chose "Restyle
  first" in Refine.
- **Taking Martin's look as it is, and restyling later.** That would put two looks on main in the meantime. The brief
  asks for the Instrument look at once.
- **Keeping the restyle's recommended outline beside "(Recommended)".** You picked Martin's version, with the word
  inside the button.
- **Merging by hand in Ship, with or without a warning in Try it's guide.** One press of Land on main before the merge
  would squash away Martin's history. You chose to merge before Accept.
- **Changing none of Martin's code, or fixing every defect Check finds in it.** The first leaves his tests red on
  Windows, and the second drifts the fork away from the original. You chose to fix Windows causes only.
- **Manually merged built in this card, or left out.** In this card, its first real run would be this card. Left out,
  the card ends without the mark you asked for. You chose a card of its own, landed first.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 3 chunks.** The lead (Opus 5.5) runs the guard, the merge of `2fa3303` and every
  conflict in the ~60 files both sides touch, and settles Martin's token names in `tokens.css`. From the start, in
  parallel, a Sonnet 5.5 subagent draws the ten icons in `hive-icons` and copies the set into
  `packages/frontend/src/icons/` with the new ids.
- **After the merge commit, in parallel:** two Sonnet 5.5 subagents restyle Martin's screens to the mockup. One takes
  Home and the card page (comb, activity line, What you get, confirm row, lane bar status, the waits and limit lines,
  usage meter, `PendingCard`). The other takes the pages (History, Projects' rulebook, Settings, New idea and Make it
  phases).
- **The lead finishes** with the Windows test comparison, the docs, `system.md` and the changelog entry.

## Amendments

- 2026-12-01: The merge rules keep the fork's own features beside Martin's, not only its Windows code. Try it's
  run-once and ticks and the Fable week landed on main after the spec was written, and taking Martin's side alone would
  have dropped them.
- 2026-12-01: The Usage page's retry countdown is in mono figures, in the reset countdowns' form, without "like the
  reset countdowns". Those use the UI font with tabular figures, so the comparison was wrong.
- 2026-12-02: The limit line on tiles and mini tiles is in muted text, not secondary text. The approved mockup draws it
  in muted ink, and that's how it was built.
