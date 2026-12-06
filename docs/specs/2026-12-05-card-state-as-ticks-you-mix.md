# Card state as ticks you mix

Settings' Card state stops being one pick of five fixed styles. It becomes five ticks, one for each mark a card can
show its state with: Lit track, Icon by title, Rail, Pill (Outlined or Filled) and Project dot. Board tiles, Home's
mini tiles and Home's entries show every ticked mark, and only those. The page already draws every mark on every
tile and lets CSS show the chosen ones; this keeps that, and swaps the one-value `<html data-card-state>` for a token
list, `<html data-card-marks="track rail">`, that each mark's rule reads with `~=`. Frontend only, kept per browser.

## Outcome

**What you get:**

- Settings' Card state is five ticks in any mix: Lit track, Icon by title, Rail, Pill and Project dot. Pill has an
  Outlined or Filled choice beside it.
- Board tiles, Home's mini tiles and Home's entries show every ticked mark, from the first paint.
- Your current style carries over as its ticks. A new browser starts with Lit track alone.

**How to verify:**

- Tick Rail with Lit track still ticked: a needs-you card's tile, mini tile and Home entry show the lit stub and the
  amber rail together.
- Untick marks down to one of Lit track, Icon by title, Rail and Pill: its tick greys and can't be cleared. Project
  dot alone is never possible.
- Tick Pill and press Outlined, then Filled: the pills on tiles and the tag on Home's entries change from outline to
  fill.
- In devtools, set `hive.cardState` to `pill` and remove `hive.cardMarks` and `hive.cardPill`, then reload: Pill
  (Filled), Rail and Project dot are ticked, and the first frame already shows them.

## Key decisions

- **Every mark drawn, CSS shows the ticked ones** (reuses). Tiles, mini tiles and entries keep drawing every mark,
  tagged `data-card-mark`, as `coupon-track-on-tiles-and-home` built them. No component changes; only the selectors
  that decide what shows.
- **A token list on `<html>`** (new). `<html data-card-marks>` holds the ticked marks, space-separated in Settings'
  order (`track icon rail pill dot`), and `<html data-card-pill>` holds `outline` or `filled`. Each rule asks for one
  token with `[data-card-marks~="rail"]`. `data-card-state` goes. The attribute selector `~=` is new in the
  codebase.
- **New keys, the old pick read while they're missing** (extends). `hive.cardMarks` and `hive.cardPill` hold the
  choice. While one is missing, it's read from the old `hive.cardState`, as `readDensity` reads `hive.boardCompact`.
  Nothing writes or deletes `hive.cardState`, so an older hive, after Restart and update rolls back, still finds its
  pick.
- **At least one state mark stays ticked** (new). Lit track, Icon by title, Rail and Pill say the state; Project dot
  says the project. So the rule counts the four state marks, and Project dot alone is refused. This narrows the
  brief's "at least one tick": a dot alone would leave the Board with no state at all.
- **A state can show in more than one mark** (diverges). DESIGN-PRINCIPLES says a card's state "takes one channel"
  and "is said once"; DESIGN.md says "Don't draw a card's state twice". Both give way to your mix. Screen readers
  still hear it once: the pill stays the spoken word under every mix, visually hidden unless Pill is ticked. The
  default stays one mark.
- **Ticks are native checkboxes** (reuses). The same label rows as the Projects filter (`ProjectFilter.tsx`), in a
  group named Card state. The Pill style is a `Segmented`, like the Look panel's other choices. Rejected: `Switch`,
  which reads as on/off for one thing, not a multiple choice.

## Goals

- Mix any of the five marks on the Board's tiles, Home's mini tiles and Home's entries.
- Keep every user's current look across the change, with no step from them.
- Keep the first paint in the stored look, and keep the choice per browser, a paired phone's included.

## Non-goals

- The card page's coupon track: it always shows the state, whatever is ticked.
- New marks, or new looks for the existing ones.
- Presets: no one-press buttons for today's five styles.
- Skin, Theme and Density.
- Keeping the choice in the hive.

## Design

### The marks

| Tick | Token | What shows when ticked | When not ticked |
| --- | --- | --- | --- |
| Lit track | `track` | The track's current stub lit as a lamp for needs you and stopped, with the state's icon in it | The track stays, its stub the plain outline: it marks the lane only |
| Icon by title | `icon` | The state's icon before the title | Hidden |
| Rail | `rail` | The rail on the leading edge, 3px on tiles, 4px on entries | No rail (`--card-rail-width` 0) |
| Pill | `pill` | The pill on tiles and mini tiles; an entry's tag drawn as a pill | Pill visually hidden, kept for screen readers; the tag is plain words |
| Project dot | `dot` | The project's dot by its name, on entries and a phone's mini tiles | Hidden |

The old styles map to ticks:

| `hive.cardState` | Marks | Pill style |
| --- | --- | --- |
| `coupon`, missing or unknown | Lit track | Outlined |
| `icon` | Icon by title | Outlined |
| `rail` | Rail, Icon by title | Outlined |
| `outline` | Pill | Outlined |
| `pill` | Pill, Rail, Project dot | Filled |

### Reading and storing (`components/theme.tsx`)

- **Types.** `CardMark = "track" | "icon" | "rail" | "pill" | "dot"` and `PillStyle = "outline" | "filled"` replace
  `CardStateStyle`. `CARD_MARKS` lists the five in Settings' order with their labels, and `STATE_MARKS` the four
  that say the state. `DEFAULT_CARD_MARKS` is `["track"]` and `DEFAULT_CARD_PILL` is `"outline"`.
  `CARD_STATE_KEY` becomes `LEGACY_CARD_STATE_KEY`.
- **`readCardMarks()`.** `hive.cardMarks` split on whitespace. Unknown tokens and repeats drop out, and the rest is
  put in Settings' order. With the key missing, the old pick's marks from the table. A list with no state mark gets
  Lit track added. Storage that throws reads as the default.
- **`readCardPill()`.** `hive.cardPill` when it's `outline` or `filled`; else Filled if the old pick is `pill`; else
  Outlined.
- **`storeCardMarks()` and `storeCardPill()`** write the new keys and swallow a storage that refuses, as
  `storeSkin` does.
- **`ThemeProvider`** holds `cardMarks`, `setCardMarks`, `cardPill` and `setCardPill` in place of `cardState` and
  `setCardState`. A setter writes the attribute in the same call, as the skin's does. `setCardMarks` ignores a list
  with no state mark. The `storage` listener follows `hive.cardMarks`, `hive.cardPill` and a cleared storage.
- **The pre-paint script** in `index.html` repeats both reads and writes both attributes before the stylesheet loads.
  It builds the attribute only from known tokens, never from the stored text, as today.

### The rules (CSS)

Each rule that named a style now asks for its mark. Missing attribute reads as the default, Lit track, so no page
paints wrong before the script runs.

- `global.css`: the pill is visually hidden under `:root:not([data-card-marks~="pill"])`; the dot hidden under
  `:root:not([data-card-marks~="dot"])`; the icon by the title as below.
- `tokens.css`: `:root[data-card-marks~="rail"]` gives `--card-rail-width` and `--card-rail-width-wide` their width.
- `LaneSteps.module.css`: the stub quiets under `:root[data-card-marks]:not([data-card-marks~="track"])`.
- `ForYouEntry.module.css`: the tag is plain words under `:root:not([data-card-marks~="pill"])`.
- `Badge.module.css`: the outline asks for both tokens, since the tag is plain words without Pill and must not get a
  box-shadow then:

```css
:global(:root[data-card-marks~="pill"][data-card-pill="outline"]) .badge[data-card-mark] { … }
```

The icon by the title has one exception, as today. A card with no track (a ready idea) has no stub to light, so its
icon stands in for Lit track:

```css
:root:not([data-card-marks~="icon"]) [data-card-mark="icon"]:not([data-untracked]),
:root[data-card-marks]:not([data-card-marks~="icon"]):not([data-card-marks~="track"]) [data-card-mark="icon"][data-untracked] {
  display: none;
}
```

A ready idea under Rail alone shows its rail: its tile carries `data-state`. Compact still draws a pill as its icon
alone.

### Settings (`pages/Settings.tsx`)

Card state stays in the Look panel, after Density. Its field is a group named Card state, with five checkbox rows in
the table's order. The Pill row carries a `Segmented` labelled Pill style, Outlined then Filled, after its tick.

- **The last state mark's tick is disabled** while it's the only one of Lit track, Icon by title, Rail and Pill
  ticked. Project dot's tick never is.
- **Pressing Outlined or Filled while Pill is unticked ticks Pill,** since you asked for a pill. Unticking Pill keeps
  the style for next time.
- **The hint under it:** "Tick the marks that show a card's state on the Board's tiles and Home's entries. Without
  Lit track, the track still shows the lane. One of Lit track, Icon by title, Rail and Pill stays ticked. The card
  page's track always shows the state." The disabled tick takes the hint as its `aria-describedby`.
- **At phone width** each row is `--target-touch` tall, as the stacked Skin options are. A paired phone keeps its own
  ticks, since it has its own browser storage; no code is needed for that.

### Docs

Every passage in the product and design docs that says a card's state takes one channel, or names the five styles,
now says marks combine:

- `docs/CONCEPT.md`: The Page's Board passage (the five styles become five marks you tick), Project's "a card carries
  it only when … Pill, rail and dot" (now "when Settings' Card state ticks Project dot"), and Settings' "the Card
  state".
- `PRODUCT.md`: Capabilities' "how a card shows its state" becomes "which marks show a card's state".
- `docs/DESIGN-PRINCIPLES.md`: Look's "A card's state takes one channel" paragraph and the project dot line.
- `docs/ARCHITECTURE.md`: Frontend's "The card state and the density": the keys, the attributes and the provider's
  fields.
- `DESIGN.md`, `.impeccable/design.json` and `.impeccable/design-full.md`: the Project Dot and Signature Track rules,
  "Don't draw a card's state twice" and "Do give a card one state mark". Through impeccable, per the owner's rule for
  design-system work.
- A changelog entry, `docs/changelog/2026-12-05-card-state-marks-you-mix.md`, citing
  `coupon-track-on-tiles-and-home`, whose "said once" this revisits.

Two passages stay as they are:

- `.impeccable/config.json`'s three `side-tab` ignore reasons for the generated page builds, which name "Rail and
  icon; Pill, rail and dot". They are dated records of why each ignore was set, and the rails they excuse still exist
  as the Rail mark, so the ignores still hold.
- `packages/frontend/.impeccable/surfaces/src-pages-card-tsx.md`'s Unresolved line, "without saying the state twice".
  It is the card page's direction contract, the card page is a non-goal here, and the line itself says the point is
  not on that screen. `coupon-track-on-tiles-and-home` settled it before this card. Clear it the next time the card
  page's direction is reviewed through impeccable.

Code comments that name the old styles (`CardTile`, `MiniTile`, `ForYouEntry`, their stylesheets) follow.

## Existing tests that change

They test the single style, so each one changes with the setting. None is skipped or loosened: each checks the same
thing for marks. Component tests in `cardStateMarks.test.tsx` don't change, since the components don't.

`components/look.test.tsx`:

1. "lists the five card states in Settings' order, Coupon track first and the default" → lists the five marks
   (`track` Lit track, `icon` Icon by title, `rail` Rail, `pill` Pill, `dot` Project dot), `["track"]` the default
   and Outlined the default pill.
2. "reads Coupon track for a missing key, an unknown value and a storage that throws" → reads `["track"]` for the
   same three.
3. "reads each card state as stored, and swallows a storage that refuses" → reads several mixes as stored, put in
   Settings' order, and swallows a refusing storage.
4. "writes Coupon track and Comfortable on mount …, and the stored ones otherwise" → writes `data-card-marks="track"`
   and `data-card-pill="outline"`, and stored marks and pill style otherwise.
5. "changes the page in the same call, and stores the pick" → `setCardMarks(["rail"])` in place of
   `setCardState("rail")`; the click on "Pill, rail and dot" becomes ticks for Pill and Project dot. The `Probe`
   helper ticks marks instead of picking a style.
6. "follows another tab's picks, and goes back to the defaults when the site's storage is cleared" → the same with
   `hive.cardMarks` and `hive.cardPill`.
7. "writes the stored card state, and Coupon track for nothing stored or an unknown value" (pre-paint) → the stored
   marks, the old pick's marks while none are stored, and Lit track for nothing stored, an unknown value and
   `<script>`.
8. "writes the defaults when storage throws" (pre-paint) → expects `track` and `outline` for the card state.

`pages/LookDensity.test.tsx`:

9. "offers them in the Look panel, …, Comfortable and Coupon track pressed by default" → the Card state group holds
   five checkboxes in order, only Lit track checked and disabled, and a Pill style group with Outlined pressed. The
   section and order checks stay.
10. "presses a card state and a density: …" → ticks Rail, unticks Lit track, presses Filled (which ticks Pill), and
    checks the ticks, both attributes and both keys after each. The density half stays.

`components/cardStateMarks.test.tsx`, "the Card state rules" (selectors read as text):

11. "keeps the pill for screen readers but hides it from the eye, unless Outlined pill or Pill, rail and dot is
    picked" → "… unless Pill is ticked", on the new selector.
12. "shows the icon by the title only under Icon by title and Rail and icon, and a card's dot only under Pill, rail
    and dot" → the icon only when Icon by title is ticked, and on a card with no track also under Lit track; the dot
    only when Project dot is ticked.
13. "gives the rail a width only under Rail and icon, and Pill, rail and dot" → only when Rail is ticked. The
    `::before` checks on the three component sheets stay.
14. "lights the track's own stub as a lamp under the coupon track, and quiets it … under the others" → lit while Lit
    track is ticked, quiet when it isn't.
15. "outlines a card's pill under Outlined pill" → when Pill is ticked with Outlined.

New tests are added for the old-pick table, the state-mark rule (read, setter and the disabled tick), and the tag's
plain words without Pill.

## Open questions

- **Q:** Does Project dot count toward "at least one stays ticked"? **Default:** no. Only the four state marks
  count, so the Board never shows cards with no state.
- **Q:** What does Outlined or Filled do while Pill is unticked? **Default:** it ticks Pill. The alternative is a
  greyed choice until Pill is ticked.
- **Q:** Which pill style does a browser with no pick start with? **Default:** Outlined, the quieter one.
- **Q:** Should the hive delete `hive.cardState` once the new keys exist? **Default:** no. It costs nothing, and an
  older hive after a rollback still reads it.

## Alternatives considered

- **One key holding everything** (`hive.cardState` = `"track rail pill:filled"`). Fewer keys, but the pill style
  would be lost whenever Pill is unticked, and an older hive would read the new value as unknown.
- **Read the marks in React and render only the ticked ones.** Rejected again, for the reasons in
  `coupon-track-on-tiles-and-home`: every tile re-renders on a tick, the pre-paint attribute does nothing, and the
  tests that render tiles without a provider would all change.
- **One `data-card-mark-<name>` attribute per mark.** Works, but five attributes to write in two places, where one
  token list is one write.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** About a dozen small files on one thread: `theme.tsx` and its pre-paint twin fix the
  token names, then `Settings.tsx`, five stylesheets, three test files and the docs use them. Each edit leans on the
  first, and no chunk is big enough to repay a brief.

## Amendments

- 2026-12-05: Design › Docs now names two passages that stay as they are: `.impeccable/config.json`'s three rail
  ignore reasons and the card page surface file's Unresolved line. Check found the Docs list silent on both; they
  are a dated record and a card-page note, and neither describes the setting.
