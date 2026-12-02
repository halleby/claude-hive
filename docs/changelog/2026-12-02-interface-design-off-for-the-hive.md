# interface-design is off for the hive; impeccable does its UI work

The repo's `.claude/settings.json` turns the user-wide `interface-design` plugin off here, so UI work in this repo, and
in the hive's card sessions on it, uses `/impeccable`. `.interface-design/system.md` stays as a plain doc until the
redesign lands its own `DESIGN.md`.

## Detail
- Rejected a 1:1 swap of `system.md` into a `DESIGN.md` of today's Instrument look before the redesign. impeccable's
  redesign writes DESIGN.md at the end, from the built world, and while one existed its per-edit design-system drift
  check would flag the redesign's new values as drift from the old look. impeccable reads the old look from the code,
  tokens and components instead.
- The change that lands the redesign's DESIGN.md also deletes `system.md`, rewrites its "After an upstream merge"
  checklist for the new look, re-points the docs that name `system.md` (DESIGN-PRINCIPLES.md, ARCHITECTURE.md,
  `packages/frontend/CLAUDE.md`, `tokens.css`, `docs/mockups/README.md`), and drops DESIGN-PRINCIPLES.md's "so the two
  tools read as one" (`product-record-for-impeccable`).
- The plugin is uninstalled for the whole user only later: `hallebrews.beer` and the 13 clau-apps repos still keep a
  `system.md`, and `clau-apps/CLAUDE.md` rules that UI work there uses interface-design only.
- Project settings win over user settings for `enabledPlugins`, so the `false` here overrides the user's `true`.
  It takes effect in a new session, not in the one that wrote it.
