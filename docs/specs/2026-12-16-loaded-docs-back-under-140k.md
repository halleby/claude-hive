# Loaded docs back under 140k

`CLAUDE.md` and the three docs it loads hold 141,212 characters with LF line ends at `bda8d28`. `CLAUDE.md` sets a
limit of 140k, and says to move an ARCHITECTURE section out. `docs/ARCHITECTURE.md` has no section left to move. This
card moves two sections of `docs/CONCEPT.md`, The Page and Feasibility Notes, into `docs/concept/`, in the same shape
as `docs/architecture/`. That brings the loaded docs to about 111,500 characters. A new vitest counts them on every
`npm test`, and `CLAUDE.md`'s rule names the folders a section can move into.

## Outcome

**What you get:**

- `CLAUDE.md` and its loaded docs hold about 111,500 characters, about 28,500 under the limit.
- The Page and Feasibility Notes live in `docs/concept/`. Their headings stay in `docs/CONCEPT.md`, each with a
  one-line pointer.
- `npm test` fails when the loaded docs pass 140,000 characters. The message gives the count, and tells the session
  to ask you which section moves.

**How to verify:**

- Run `npm test`. The loaded-docs test passes.
- Add 30,000 characters to `docs/DESIGN-PRINCIPLES.md` and run the test again. It fails, and gives the total, each
  file's count, the two folders a section can move into, and an instruction to ask you which section moves.
- Put each `docs/concept/` file's body back in place of its pointer. `docs/CONCEPT.md` is then byte for byte the main
  the card cut it from.
- `docs/architecture/risks-to-check-first.md` points to `docs/concept/feasibility-notes.md`. `docs/CLAUDE_TODO.md`
  has no item about the limit.

## The result

- **What:** The loaded docs under the limit, two CONCEPT sections in `docs/concept/`, and a test that holds the limit.
- **Goes to:** `CLAUDE.md`, `docs/` and one test file in the repo.
- **Steps outside the repo:** none.

## Key decisions

- **Two sections move, in ARCHITECTURE's shape** (extends). The Page (about 23,800 characters) and Feasibility Notes
  (about 6,800) go to `docs/concept/the-page.md` and `docs/concept/feasibility-notes.md`. Each file gets a
  `# Concept — <section>` heading, as `docs/architecture/roles.md` has `# Architecture — Roles`. The body moves byte for
  byte. Neither section has sub-headings, so no heading level changes.
- **The Page leaves every session's context** (diverges). Until now each session saw every view of the page. After
  the move, a session that changes a view must open `docs/concept/the-page.md` first. `CLAUDE.md` tells it to, as it
  does for `docs/architecture/`. The person picked this pair in Refine.
- **You pick the next section** (new). When the docs next pass the limit, the session that hits it asks you which
  section moves, with `AskUserQuestion`. In Build the question reaches you through the manager. A section leaves
  every session's context only on your answer. The person settled this in the spec review.
- **The count is characters, with LF line ends** (new). The test counts `string.length` after it turns CRLF into LF.
  The brief's 141,425 and the earlier changelog counts (`2026-12-14-adb-phone-in-the-header`) were UTF-8 bytes. The
  rule's own word is characters, and the two differ by about 0.15%. See Open questions.
- **The test reads the imports from `CLAUDE.md`** (new). It counts `CLAUDE.md` and each file `CLAUDE.md` imports with
  an `@` path. Today that is the three docs. A doc added to the imports counts with no change to the test.
- **The test lives in the backend package** (reuses). `packages/backend/src/loadedDocs.test.ts`. The backend has
  Node's types, and `restart/helper.test.ts` already reads a repo file through `new URL(…, import.meta.url)`. The
  shared and frontend packages have no Node types, and the repo root has no vitest.
- **The test gates every landing** (extends). Ship runs the tests on the squash. A card that takes the docs over
  140,000, alone or on top of a card that landed first, fails both runs. It stays in Ship with Back to Build, as for
  any test file that fails twice.

## Non-goals

- Rewording or shortening any section to save characters.
- Moving a section of `docs/DESIGN-PRINCIPLES.md` now. The rule only names its folder.
- Edits to old specs, changelog entries, `PRODUCT.md` or code comments that cite a moved section. Its heading stays
  in `CONCEPT.md`, so each citation still finds it.
- The header of `docs/CLAUDE_TODO.md`, which points to an "Owed follow-ups" section that `CLAUDE.md` doesn't have.

## Design

### The move

- **The Page** runs from its `## The Page` heading to the line before `## A Card's Journey`. Its last paragraph,
  "You start an idea with New idea …", moves with it.
- **Feasibility Notes** runs from its heading to the end of the 2026-12-02 note. The file's last line, "The spec format
  is read from `~/.claude/skills/spec-format/` …", is not a feasibility note. It stays in `CONCEPT.md`, after the
  pointer.
- **Each heading keeps a one-line pointer,** in ARCHITECTURE's form:

```markdown
## The Page

In `docs/concept/the-page.md`: every view of the page and what it shows: Home, the Board in both layouts, Next, Ideas, the Projects filter, the card page and its ⋯ menu, History, Sessions, Tokens, Lane, Project chat, Usage, Phone, Projects, Role prompts, Settings, Restart and update, and the ways to start an idea.

## Feasibility Notes

In `docs/concept/feasibility-notes.md`: what was tested against Claude Code and the Agent SDK, and when: questions mid-run, resume and copies, fixed-format reports, worktrees, auto mode, folder trust, the task-list and Artifact tools, the `/usage` read and the usage request, token counts, and how a limit failure looks.
```

- **`docs/architecture/risks-to-check-first.md`** line 11 says the results are "in the Feasibility Notes of
  `CONCEPT.md`". It now names `docs/concept/feasibility-notes.md`.
- **Cards in flight.** A card that edits The Page or Feasibility Notes meets a conflict in `docs/CONCEPT.md` at its
  next merge of main. Its developer puts the edit in the new file. This card does nothing to prevent that.

### The count test

`packages/backend/src/loadedDocs.test.ts` finds the repo root from its own path (`../../..`). It reads `CLAUDE.md`,
drops inline code spans, and takes each `@path` that starts a word. It resolves each path from the root and reads the
file. For each file it turns CRLF into LF and takes `string.length`. The loaded docs import nothing of
their own today, so the test reads one level of imports.

It fails in three cases:

- It finds no `@` import. A broken parse then can't pass with `CLAUDE.md` alone.
- An imported file doesn't exist. The message names the path.
- The total is over 140,000. The message says, for example: "CLAUDE.md and the docs it loads hold 141,212 characters,
  over the 140,000 limit. CLAUDE.md 3,163; docs/CONCEPT.md 92,270; docs/ARCHITECTURE.md 3,807;
  docs/DESIGN-PRINCIPLES.md 41,972. Ask the person with AskUserQuestion which section moves: one of docs/CONCEPT.md
  into docs/concept/, or one of docs/DESIGN-PRINCIPLES.md into docs/design-principles/. Then move it as CLAUDE.md
  says."

The limit is a named constant, `LOADED_DOCS_LIMIT = 140_000`, in the test file.

### `CLAUDE.md`

The CONCEPT import line gets the same sentence the ARCHITECTURE line has:

> - @docs/CONCEPT.md — what the hive does. Its longer sections are files in `docs/concept/`, which aren't loaded: read
>   the one for an area before you touch it.

The rule under the three imports becomes:

> CLAUDE.md and the docs it loads stay under 140,000 characters together, counted with LF line ends.
> `packages/backend/src/loadedDocs.test.ts` counts them, so `npm test` fails over the limit. When they'd pass it, ask
> the person with `AskUserQuestion` which section moves: one of `docs/CONCEPT.md` into `docs/concept/`, or one of
> `docs/DESIGN-PRINCIPLES.md` into `docs/design-principles/`. Never pick it yourself. Move it byte for byte, as a file
> of its own, and leave its heading with a one-line pointer to the file, as `docs/ARCHITECTURE.md` does.

### The follow-ups and the changelog

- Both items about the limit leave `docs/CLAUDE_TODO.md`: "CLAUDE.md and the docs it loads are over 140k characters"
  and "CLAUDE.md and its loaded docs pass 140k characters".
- `docs/changelog/2026-12-16-loaded-docs-limit.md` records what moved, the count before and after, and the counting
  method. Its Detail names the rejected options below and the earlier byte counts.

## Open questions

- **Q:** Should the test count characters or UTF-8 bytes? **Default:** characters (`string.length`), the rule's own
  word. Bytes read about 0.15% higher, and match the earlier changelog counts.
- **Q:** Should the test also warn below the limit, for example at 135,000? **Default:** no. A test has no warning
  state, and the docs grew by about 1,460 bytes from 2026-12-14 to 2026-12-16. That leaves weeks of room.

## Alternatives considered

- **Raise the limit to 150,000,** Martin's. It only delays the next move, and it takes room from your own `CLAUDE.md`
  and memory.
- **Move a DESIGN-PRINCIPLES section now.** Every session that touches the UI needs its rules loaded. Out of scope.
- **The session that hits the limit picks the section.** Rejected by the person in the spec review: a hands-off
  developer could move a section every UI session needs.
- **A fixed order: CONCEPT sections first, largest first; DESIGN-PRINCIPLES only on a yes.** Rejected by the person
  in the spec review: large core sections such as Key Concepts could leave the context unasked.
- **A fixed list of the four files in the test.** A fifth import would go uncounted, with no failure.
- **A vitest at the repo root.** `npm test` runs only the workspaces, so it needs a new script and dependency.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** Two text moves, one short test and four small doc edits. The moves are mechanical, and
  the round-trip check catches a wrong extent. Nothing here needs Opus's judgment.
