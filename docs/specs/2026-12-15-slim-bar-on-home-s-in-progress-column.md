# Slim bar on Home's In progress column

On the desktop, Home's In progress column draws each mini tile with the miniature coupon track: ten small stubs, with
the hand or the loader in the card's own stub. The phone's Home draws the same `MiniTile` with the slim bar
(`docs/changelog/2026-12-11-slim-bar-on-the-phones-home.md`), which reads quicker in a long list. This card gives the
desktop column the slim bar too. The line above the bar says the lane and the state in words, "Build · Working", since
the bar has no icons. The change stays inside `MiniTile`: it passes `slim` at every width and adds the state's word on
the desktop.

## Outcome

**What you get:**

- Each mini tile in Home's In progress column on the desktop draws the slim bar, as the phone does.
- The line above the bar says the lane and the state: "Build · Working", "Check · Needs you", "Plan · Paused".
- With Pill ticked in Card state, the pill says the state and the line says the lane alone.

**How to verify:**

- Open Home in a window wider than 60rem, with a card working in Build. Its tile reads the title, then
  "Build · Working", then a slim bar with no icon. Lanes behind Build are muted, Build is plain ink, the rest are faint.
- A card that needs you in Check reads "Check · Needs you", and the bar's Check segment is the amber lamp.
- Tick Pill in Settings' Card state. The tile shows the pill with the state, and the line says "Check" alone.
- Open a folder's Home (`/?folder=<name>`): its tiles look the same. Home shows a folder only for 2 or more projects
  straight in one folder whose own parent holds a project straight in it. Without one, `/?folder=` opens all of Home.
  Narrow the window to phone width: each tile shows
  the lane alone over the bar, as before. The Board's tiles and Home's entries still show the ten stubs.

## The result

- **What:** The app: Home's In progress column draws mini tiles with the slim bar and the lane and state in words.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **Slim bar at every width on a mini tile** (extends). `MiniTile` passes `slim` always, not `slim={phone}`.
  `LaneSteps.module.css` already draws the slim bar's lamp, Lit track off and a left-out lane as a gap, so no
  `LaneSteps` code or CSS changes.
- **The state's word goes in the lane's line, on the desktop only** (new). A span after the lane's name holds
  ` · Working`, from `cardBadge(card).label`. The phone keeps the lane alone: its By status headings already say the
  state, and its By project view says "Paused since".
- **Pill ticked hides the word** (reuses). One rule in `MiniTile.module.css`,
  `:global(:root[data-card-marks~="pill"]) .state { display: none; }`, the pattern `ForYouEntry.module.css` uses for
  its tag. With no `data-card-marks` attribute the page reads Lit track, so the word shows.
- **The hand and the loader leave the desktop mini tile's stub** (diverges). The slim bar has no icons, so on a mini
  tile Lit track shows the state only by the lamp for needs you. The line's word is part of the lane's line, not of
  Lit track: it shows under every Card state mix that doesn't tick Pill, Rail alone or Icon by title alone included.
  The Board's tiles and Home's entries keep the stub with its icon. `docs/DESIGN-PRINCIPLES.md` says this.
- **Screen readers hear nothing new** (reuses). The link's `aria-label` already says "Title, Build, working", and the
  strip stays `aria-hidden`. The word in the line is for the eye.

## Non-goals

- The phone's Home tiles: they keep the lane alone over the slim bar.
- The Board's tiles, in both layouts, and Home's entries on the desktop: they keep the miniature stubs.
- The card page's coupon track, and the other Card state marks (Icon by title, Rail, Pill, Project mark).
- `PRODUCT.md`: it doesn't name the mini tile's track.

## Design

`MiniTile` (`packages/frontend/src/components/MiniTile.tsx`) has one caller per width: `InProgressColumn` on the
desktop, the folder view included, and `PhoneHome` on a phone. Its `.meta` grid becomes:

```tsx
<span className={styles.meta}>
  <span className={styles.lane}>
    {laneName}
    {!phone && badge ? <span className={styles.state}>{` · ${badge.label}`}</span> : null}
  </span>
  <LaneSteps current={card.lane} compact slim state={stubStateOf(card)} hint={queued} skipped={card.skipped ?? []} />
</span>
```

- **The dot lives in the state span's own text,** not in a separate element. So the Pill rule hides the dot with the
  word, and text queries on the lane's name ("Build") and on the pill ("Working") each still find one element.
- **The order stays:** the title, the lane's line, the bar, then each extra line when it applies (the pill when Pill
  is ticked, "Queued · 2nd", "Paused since 14:02", the limit or restart wait).
- **The line fits:** `.lane` is `--text-xs` and `nowrap`, and the longest line, "Try it · Needs you", fits the 26rem
  column (`--progress-col-width`).
- **Comments and docs say the mini tile's track is the slim bar at every width:** `MiniTile`'s docblock, `LaneSteps`'
  `slim` prop comment, `docs/CONCEPT.md` (Home's column, and the Board's Card state passage that says "as Home's
  entries and mini tiles do"), `docs/DESIGN-PRINCIPLES.md` (Card state, and Phone width's "Home's track is a slim bar")
  and `DESIGN.md`'s Signature Track Rule.
- **A changelog entry,** `docs/changelog/2026-12-15-slim-bar-in-homes-in-progress-column.md`, records the change and
  cites `2026-12-11-slim-bar-on-the-phones-home`.

## Open questions

- **Q:** `cardStateMarks.test.tsx`'s test "carries the state on its stub, and tags its pill, its icon and, on a phone,
  its project's mark" asserts the loader icon in a desktop mini tile's own stub (line 161). The slim bar has no icon. Change that
  one assertion to check that the stub has no icon and that the line says " · Working"? **Default:** yes, and your
  sign-off of this spec is the yes. No other existing test needs a change.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** One component, one CSS rule, one test assertion and a few doc lines, all on one code
  path. Nothing in it needs a design call the spec hasn't made.

## Amendments

- 2026-12-15: The fourth Key decision now says the line's word shows under every Card state mix without Pill, not as part of Lit track. It contradicted the third decision, the Design and the Outcome, which the code follows.
- 2026-12-15: How to verify's folder step now says when Home shows a folder, and that `/?folder=` opens all of Home without one. The test data had no folder, so the step couldn't be carried out as written.
