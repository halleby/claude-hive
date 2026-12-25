# DESIGN.md and its sidecar change together, and a test says so

A change to `DESIGN.md` alone now fails `npm test`. Impeccable's doctor reported the same stale design record after every
card that touched the design, and each fix lasted until the next one.

## Detail
- **The cause:** `.impeccable/design.json` holds a hash of `DESIGN.md`. Hive's cards edit `DESIGN.md` by hand, as the docs
  ask, and nothing told them about the sidecar. The last one was the icon card, which added a rule to `DESIGN.md` only.
- **The guard** is `packages/backend/src/designRecord.test.ts`: the hash matches, and each named rule is in both files.
  The hash alone can be stamped over old content, which hides the drift instead of fixing it.
- **To fix a failure:** bring `.impeccable/design.json` up to date with `DESIGN.md`, then run impeccable's
  `design-sidecar stamp`.
- `packages/frontend/.impeccable/config.json` now sets `buildPath` to `code`, which `2026-12-02-product-record-for-impeccable`
  had left out. The doctor asked for it each time.
