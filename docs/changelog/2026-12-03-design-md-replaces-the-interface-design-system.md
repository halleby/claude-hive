# DESIGN.md records the skins; the interface-design system file is gone

`DESIGN.md` at the repo root, with its sidecar `.impeccable/design.json`, now records the design system as built: every
skin's tokens per theme, the components, and the named rules. It replaces `.interface-design/system.md`, which recorded
the Instrument look and is deleted. Its upstream-merge checklist moved into DESIGN-PRINCIPLES.md, rewritten for the
skins.

## Detail
- Written by impeccable's documenter from the built card page and `tokens.css`, after impeccable's finish review. Keys
  carry their skin and theme (`andon-light-plane`, `swiss-head`): impeccable's design-system rules fail any font or
  colour a skin uses that DESIGN.md doesn't declare (tested 2026-12-02, `skins-density-and-card-state`).
- impeccable's doctor flags DESIGN.md's size (about 22 KB): sessions get a map of it and read sections as needed.
  Compacting it (`impeccable design-compact`) is left for the owner to decide.
- Working's colour became a literal per skin and theme in `tokens.css`, the browser's own result for "halfway between
  the green and the secondary ink", so DESIGN.md's values exist in the token file.
- The interface-design plugin is still installed for the whole user and off in this repo
  (`interface-design-off-for-the-hive`); uninstalling it waits for hallebrews.beer and the clau-apps repos.
