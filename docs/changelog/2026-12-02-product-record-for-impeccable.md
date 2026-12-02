# PRODUCT.md records the hive's product for impeccable

`PRODUCT.md` at the repo root is impeccable's product record, written from `CONCEPT.md`, which stays the source of
truth: a product fact goes into CONCEPT.md first, and PRODUCT.md changes with it. CONCEPT.md now says who the hive is
for: one person, as their main work window, in a fork that borrows from Martin's hive.

## Detail
- First step of replacing `/interface-design` with `/impeccable`. Still to come: `.interface-design/system.md` becomes
  `DESIGN.md` as a 1:1 swap, interface-design leaves the repo, and then the redesign.
- From the owner's answers in `/impeccable init`, only the line icon set and the plain-words voice are binding. The
  name "Claude Hive", the hive mark and matching claude-code-cockpit aren't, so the redesign may change them.
  DESIGN-PRINCIPLES.md still says the look is the cockpit's so the two tools read as one: true of today's look, which
  the redesign replaces.
- At the repo root, not in `packages/frontend/`: impeccable takes the frontend as its app and inherits a root
  PRODUCT.md, and the product is the whole hive.
- The repo is public, so PRODUCT.md binds anything the redesign bundles (a font, say) to a licence that allows
  redistribution.
- Impeccable's account: signed out, it uploads nothing; signed in, a saved critique or audit uploads the report with
  screenshots of the page, localhost included. Its in-session telemetry notice says opting out also turns off world
  building and auto updates; its privacy policy says the world picker still fetches its options, and the update check
  has its own switch, `IMPECCABLE_NO_UPDATE_CHECK=1`.
- No `buildPath` in `.impeccable/config.json`: these sessions have no image generation, so there was nothing to choose.
  Live mode isn't configured yet.
