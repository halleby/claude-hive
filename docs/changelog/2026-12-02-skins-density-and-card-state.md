# The hive is to be skinnable, with an app-wide Compact and a card-state setting

CONCEPT.md now has three skins chosen in Settings, Fluent calm (the default), Swiss precision and Hyperlegible, each
with a light and a dark version; Compact as an app-wide Density; and Card state, how a card shows its state, Icon by
title by default. Nothing is built yet. The sketches are in `docs/mockups/skins-and-card-state/`.

## Detail
- **Why skins:** the owner liked three directions for different reasons and wants the readability of one as an option,
  not a compromise between them. Modelled on herdr's themes (a named theme with light and dark siblings; density and
  status indicators as separate settings), but a hive skin also changes fonts, corners and depth, and still only
  through token values: a skin never brings component CSS of its own.
- **Why the default card state changed:** a card said its state three ways at once (rail, filled pill, and the
  project's dot beside it), which the owner found busy. Icon by title keeps one channel; the others stay as choices.
  The project colour now marks project headings and appears on a card only in Pill, rail and dot. Revisits
  `project-colors` (shown wherever its cards appear) and `compact-by-lane` (Compact was the Board's alone).
- **Compact keeps reading sizes:** it tightens Home, the Board and lists, never a spec, a chat or a transcript.
- **Rejected skins:** Paper (E-Ink / Paper; the catalogue advises against a dark version, and it reads less densely),
  Dense navy (a business-intelligence feel; its row layout lives on as Compact), Calm reader (Lexend + Source Sans 3,
  low-glare neutrals; its quiet chrome looked washed out). Swiss headings: Geist Mono 800 over Martian Mono, JetBrains
  Mono 800 and IBM Plex Mono.
- **How the directions were made:** ui-ux-pro-max's `--design-system` mode filed the hive under categories such as
  "Sustainable Energy" and "wellness" and returned the same style for every query, so each direction was composed from
  its style, palette and font catalogues instead. Nothing it wrote was persisted (`--persist` would add a competing
  `design-system/…/MASTER.md`).
- **Fonts to bundle with the build,** all OFL: IBM Plex Sans, Geist Mono and JetBrains Mono (Swiss), Atkinson
  Hyperlegible Next and Mono (Hyperlegible). Fluent calm uses the system's fonts, falling back to SF on macOS.
- **What impeccable's checker says about these choices:** it calls a coloured bar down one side of a rounded card
  `side-tab`, a pattern it treats as generic, so Rail and icon and Pill, rail and dot will draw findings once built,
  while Icon by title won't. It calls Geist `overused-font`. Both are the owner's choices, so `.impeccable/config.json`
  ignores `overused-font` for Geist Mono project-wide, and `side-tab` and a `tiny-text` false positive (it reads
  `calc(var(--fs) + 1px)` as 1px) only in `compare.html`. Left standing for the build: `nested-cards` (the question card
  inside the card page's chat) and a flat type scale (headings within 1.07× of body text).
- **Skins fit impeccable's design-system rules if DESIGN.md declares them all** (tested the same day on a throwaway
  page per skin). Declaring one skin made every other skin's font fail `design-system-font`, with its colours and
  radii as advisories; declaring all three under skin-prefixed keys (`swiss-bg`, `legible-mono`, and theme too, such
  as `fluent-dark-bg`) was clean. Those rules need a rendered page: the per-edit hook scans CSS and TSX by pattern
  only, so they run in an audit of the running app.
- **Open, for the build:** ARCHITECTURE.md's theme section gains the skin, density and card-state attributes
  and their `localStorage` keys; each skin's exact values; and DESIGN-PRINCIPLES.md's Instrument passages, which the
  skins replace.
