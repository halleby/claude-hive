# Claude Hive

## Source of truth

These three docs are the source of truth for what we're building and how it's built. They run ahead of the code: much of what they describe isn't built yet, and building it is the work. Where existing code does something differently from the docs, don't change either one to match the other: point out the mismatch and ask which is right.

- @docs/CONCEPT.md — what the hive does. Its longer sections are files in `docs/concept/`, which aren't loaded: read the one for an area before you touch it.
- @docs/ARCHITECTURE.md — how it's built. Its longer sections are files in `docs/architecture/`, which aren't loaded: read the one for an area before you touch it.
- @docs/DESIGN-PRINCIPLES.md — how the page looks and behaves.

CLAUDE.md and the docs it loads stay under 140,000 characters together, counted with LF line ends. `packages/backend/src/loadedDocs.test.ts` counts them, so `npm test` fails over the limit. When they'd pass it, ask the person with `AskUserQuestion` which section moves: one of `docs/CONCEPT.md` into `docs/concept/`, or one of `docs/DESIGN-PRINCIPLES.md` into `docs/design-principles/`. Never pick it yourself. Move it byte for byte, as a file of its own, and leave its heading with a one-line pointer to the file, as `docs/ARCHITECTURE.md` does.

`PRODUCT.md`, at the root, is a short record of the product, written from CONCEPT.md. A product fact goes into CONCEPT.md first, and PRODUCT.md changes with it in the same change. Where they disagree, CONCEPT.md wins.

## Changelog

Every change gets its own file in `docs/changelog/`, named `YYYY-MM-DD-<slug>.md` and written as part of the same change. There is no `CHANGELOG.md`, no entry numbers and no digest file.

- **Before you touch an area,** run `ls docs/changelog` and `grep -rli <term> docs/changelog/` with the words you'd use for it. That's how earlier decisions are found.
- **The slug names the thing, not the activity:** `expired-refresh-tokens`, not `auth-fixes`.
- **The lead**, 1–5 short lines under the `#` heading, says what is now true that wasn't before, and why when that isn't obvious. It doesn't recap the diff.
- **`## Detail`** holds what would be lost when the session ends: rejected alternatives, constraints that still bind, known gaps, what verification didn't cover. Name them in words someone would grep for, and don't restate the lead. Leave it out when there's nothing.
- **Never rename, move or delete an entry:** other docs cite it by slug. When a change revisits an earlier decision, cite that entry's slug.

Bad, a recap of the diff:

```
# Auth changes

Updated auth files, reworked middleware, added tests, renamed AuthHelper.
```

Good, `docs/changelog/2026-03-14-expired-refresh-tokens.md`:

```
# Expired refresh tokens rejected before session lookup

Auth now rejects expired refresh tokens before session lookup; stale sessions can
no longer silently renew. Validated at the middleware boundary, so handlers can
assume every request they see is current.

## Detail
- Rejected checking this in the session store: the store can't tell "expired" from
  "never existed", so the error the client got would have been wrong.
```

## Follow-ups

Work this repo owes and hasn't done, noted by Claude, is one file each in `docs/follow-ups/`, so two changes that each add one never meet in the same lines.

- **Name it for the thing,** `<slug>.md`, with no date: `loaded-pc-process-trees.md`.
- **Write** a `#` heading that says what is owed, a few lines on why it matters and what is known, and a last line `Surfaced by <changelog slug>.`
- **Add to a file that already covers it** before you make another: `ls docs/follow-ups` first.
- **Delete the file in the change that does the work.** `docs/changelog/` is the record.
- Never start one because it's there. Mention it when work in its area comes up.

## Local files

- `packages/frontend/src/icons/pika/` is git-ignored: this computer's own drawings of the line icons and, in `pika/projects/`,
  of the project icons, which the page draws in place of `icons/svg/` and `icons/projects/` where the folder has a file. A worktree needs a copy of the checkout's folder to look
  like the checkout. Never commit a file from it, or a mockup, a sheet or a test that inlines one: those take their
  icons from `icons/svg/` and `icons/projects/`. `packages/frontend/src/icons/README.md` says why.

## Windows

- Install with `npm ci --ignore-scripts`, then `node node_modules/esbuild/install.js`. Plain `npm ci` fails on a machine without Visual Studio's C++ tools: npm compiles `better-sqlite3`, whose shipped Windows build loads without that step.

## Commits

- Commit straight to `main`, without a branch.
- When the user asks to commit a non-trivial diff, first ask with `AskUserQuestion`: run `/code-review high --fix` (recommended), or commit now. Skip the question for a trivial diff.
