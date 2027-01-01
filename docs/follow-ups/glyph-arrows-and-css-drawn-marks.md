# Arrows written as glyphs, and marks drawn in CSS, are not from the icon set

The person asked for Pikaicons "everywhere". These are still not icons of the set:

- "↗" in the words of links that open a new tab: "Open the mockup ↗", "Open the app ↗", "Open the draft ↗", "Open ↗".
  The set has no external-link icon, so it needs a new file in `svg/` and a pick in `pika.json`
  (`external-link-square`). The glyph is part of each link's name, which about ten tests read.
- "↓" in "↓ New messages" (`ChatLog.tsx`) and "↓ New activity" (`SessionFeed.tsx`). `controls.move-down` would do.
  `SessionFeed.test.tsx` reads the glyph in the button's name.
- The fold chevrons of `BuildView`, `Rounds` and `SpecView`, and Try it's Pass tick, are borders turned 45 degrees in
  their stylesheets.
- `ProjectFilter.tsx` draws its own caret as an inline `<svg>`. `controls.expand` is the set's chevron.

Each changes a test that pins today's name or look, so each needs the person's yes.

Surfaced by project-icons-from-a-local-folder.
