# Loaded docs under the 140,000 limit, held by a test

`CLAUDE.md` and the docs it loads hold 111,668 characters, down from 141,212. CONCEPT.md's The Page and Feasibility
Notes moved byte for byte into `docs/concept/the-page.md` and `docs/concept/feasibility-notes.md`, and their headings
keep a one-line pointer, as ARCHITECTURE's do. `packages/backend/src/loadedDocs.test.ts` now fails `npm test` over
140,000. `CLAUDE.md` says the session then asks the person which section moves. Spec:
`docs/specs/2026-12-16-loaded-docs-back-under-140k.md`.

## Detail

- **The count is characters with LF line ends:** `string.length` after CRLF turns into LF. The test counts `CLAUDE.md`
  and each `@` path that starts a word in it, outside code blocks and inline code spans. A new import counts with no
  change to the test. It reads one level of imports, since the loaded docs import nothing of their own.
- **Earlier counts were UTF-8 bytes,** such as 139,961 in `2026-12-14-adb-phone-in-the-header`. At `bda8d28` the
  loaded docs held 141,425 bytes and 141,212 characters: "·", "—" and the quotes are two or three bytes each.
- **The Page left every session's context.** A session that changes a view of the page now opens
  `docs/concept/the-page.md` first. The person picked The Page and Feasibility Notes in Refine.
- **The person picks the next section,** with `AskUserQuestion`, from CONCEPT.md into `docs/concept/` or from
  DESIGN-PRINCIPLES.md into `docs/design-principles/`. Rejected: the session that hits the limit picks it, and a
  fixed order of CONCEPT sections, largest first. Either could take a core section, such as Key Concepts or a UI rule,
  out of the context unasked.
- **Rejected: raise the limit to 150,000,** Martin's. It only delays the next move, and takes room from the person's
  own `CLAUDE.md` and memory.
- **Rejected: a fixed list of the four files in the test,** which wouldn't count a fifth import, and a vitest at the
  repo root, which `npm test` doesn't run without a new script and dependency.
- **No warning below the limit.** A test has no warning state. The docs grew by about 1,460 bytes from 2026-12-14 to
  2026-12-16, so 28,332 characters of room last weeks.
- **CONCEPT.md's last line,** "The spec format is read from `~/.claude/skills/spec-format/` …", isn't a feasibility
  note. It stays in CONCEPT.md, after the Feasibility Notes pointer.
- **Cards in flight** that edit The Page or Feasibility Notes meet a conflict in `docs/CONCEPT.md` at their next merge
  of main. Their edit goes into the new file.
- Old specs, changelog entries, `PRODUCT.md` and code comments that cite a moved section are unchanged: its heading
  still stands in CONCEPT.md.
