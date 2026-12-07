# Hive sessions write in ASD-STE100

A new shared role file, `roles/shared/writing.md`, tells every role whose words the person reads to write in
ASD-STE100's pragmatic form. The person's global CLAUDE.md already asks for it, but role text carries more weight, so
sessions often ignore the global rule. The role loader already adds shared files after a role's own text, so the
change is one file, a test, five updated assertions and doc lines. No code path changes.

## Outcome

**What you get:**

- Every role but the committer gets the writing rules: max 20 words a sentence, max 15 for an instruction, active
  voice, one instruction per sentence, one word per concept, plain and specific words.
- Role prompts lists "Writing for the person" under "Shared by several roles", with its 16 roles.
- Paths, code, lane names and button labels stay as they are. Commit messages keep the repo's style.

**How to verify:**

- Open Role prompts. "Shared by several roles" lists "Writing for the person" with 16 roles. Its panel shows the rules.
- Open the committer on Role prompts. Its shared files are "Hands-off roles" only.
- Open the product owner and the project chat on Role prompts. Each lists "Writing for the person" among its shared
  files.
- Start a project chat and ask a question. The reply uses short, active sentences and names files in backticks.

## Key decisions

- **One new shared file** (reuses). `roles/shared/writing.md` uses the `roles/shared/` pattern from
  `docs/changelog/2026-12-04-shared-role-rules.md`. `readShared` and `withShared` in `sessions/roles.ts` pick it up
  as they are. Role prompts lists it with no frontend change.
- **Every role but the committer** (extends). The file names 16 of the 17 role files. Each of them writes text the
  person reads: replies, questions, briefs, specs, plans, report fields, setup notes, the seeder's `made` lines. The
  committer writes commit messages, which keep the repo's commit style (out of scope).
- **The project chat gets a shared file for the first time** (diverges). `2026-12-04-shared-role-rules` left
  `project-chat.md` with none, since no shared file fit a chat. This one fits.
- **Riders get it in their message too** (reuses). The spec keeper, feedback reader, spec amender, idea draft and
  phases draft get the whole text after their own, as the loader already does. Their host sessions may hold it in the
  system prompt as well. That repeats about 170 words, which `2026-12-04-shared-role-rules` accepted for `hands-off.md`.
- **No checker, and no skill for these rules** (new). The file says the rules are all a session needs. It tells the
  session not to load a skill for them, and not to call a tool to check its text. Sessions load the person's skills,
  and the `asd-ste100` skill's description triggers on "ASD-STE100". Without the lines, a session could load it, or
  call `validate_ste`, on every turn. The ban covers only a skill for these rules: other skills, such as impeccable for
  the designer, still load as before.
- **The form stays the role's** (new). The rules set how a sentence reads. The role's instructions, `format.md` and
  the report schemas still set sections, headings, lists and fields. A list item, a heading or an option label may be
  a fragment.
- **Five existing assertions change** (extends). `roles.test.ts` pins the current shared files and who gets them.
  The new file changes those lists, so the assertions must name it. The person approved these edits in Spec. See
  Design, The test.

## Non-goals

- A check in code, or a `validate_ste` call.
- Strict STE with its approved word list.
- Commit messages, and code and code comments.
- The hive's own fixed text: button labels, Home lines, notifications, the hive's messages to sessions.
- A rewrite of the role files themselves into ASD-STE100.

## Design

### The file

`roles/shared/writing.md`, written in its own rules:

```markdown
---
title: Writing for the person
summary: How the roles whose words the person reads write them, in ASD-STE100's pragmatic form.
roles: product-owner, designer, spec-writer, project-chat, setup, spec-keeper, feedback-reader, spec-amender, spec-reviewer, planner, developer, reviewer, tester, seeder, idea-draft, phases-draft
---
The person reads what you write: replies, questions and their options, briefs, specs, plans, reports and notes.
Write all of it in ASD-STE100's pragmatic form:

- **Short sentences.** Use at most 20 words in a sentence. Use at most 15 in an instruction.
- **Active voice.** Say who does what: "The hive commits the spec", not "The spec is committed".
- **One instruction per sentence,** in the imperative: "Run the tests. Then press Review."
- **One word per concept.** Pick one term for a thing and keep it. Don't switch between "card" and "ticket".
- **Plain words.** Write no filler, hype, consultancy speak or analogies.
- **Be specific.** Give the file, function, value or number, never "various", "some" or "improved".
- **Names stay as they are:** file paths, functions, fields, code, commands, lane names, button labels and quotes.
  Put code and paths in backticks. A name counts as one word.
- **The form stays as your instructions give it.** These rules set how a sentence reads. Your instructions still set
  the sections, headings, lists and report fields. A list item, a heading or an option label may be a fragment.

Code and code comments follow the repo's own style. These rules are all you need. Don't load a skill for them.
Don't call a tool to check your text.
```

"Be specific" and "no analogies" come from the person's global CLAUDE.md, How I read. They cost one line, and they
are the same rules the person already reads by.

### Where it lands in a session

The loader adds shared files in file-name order, so `writing.md` comes last: after `hands-off.md`, `sizing.md` and
`talk.md`, and before `ROLE_TURNS`' spec-format files and the rulebook block. A project rule still wins on how the
work is done, so a project can change the writing rules for its own cards.

A session keeps the instructions of its first turn. Cards already past their first turn get the file only through
rider messages: the spec keeper's batches and an amendment's turn. A new session gets it in its system prompt.

### The test

In `packages/backend/src/roles.test.ts`, "the real shared files" gets one new test: `writing.md` names every role
file `listRoles()` reads but `committer`. A new role file then fails it until someone decides whether it writes for
the person.

Five existing assertions pin today's shared files, so they name `writing` too:

| Test | Now | After |
| --- | --- | --- |
| lists the shared files… | `[["Hands-off roles", 13], ["Sizing the work", 6], ["Talk roles", 3]]` | adds `["Writing for the person", 16]` |
| same test, developer | `shared` is `["hands-off", "sizing"]` | `["hands-off", "sizing", "writing"]` |
| same test, product owner | `shared` is `["sizing", "talk"]` | `["sizing", "talk", "writing"]` |
| same test, project chat | has no `shared` | `shared` is `["writing"]` |
| gives a rider the Hands-off rules… | the keeper's text ends with `hands-off.md`'s; `shared` is `["hands-off"]` | the text holds `hands-off.md`'s and ends with `writing.md`'s; `shared` is `["hands-off", "writing"]` |

None of them gets weaker: each still pins the full list, in order. `RolePrompts.test.tsx` uses its own fake shared
files and doesn't change.

### Docs

- `docs/ARCHITECTURE.md`, Roles, the "Instructions are appended" bullet: after `sizing.md`, add "`writing.md` for
  every role but the committer: ASD-STE100's rules in their pragmatic form, for the text the person reads. Nothing
  checks the text."
- `docs/changelog/2026-12-07-sessions-write-in-asd-ste100.md`, citing `2026-12-04-shared-role-rules` for the project
  chat's first shared file.

## Open questions

- **Q:** Should `docs/CONCEPT.md`'s Role section, and `PRODUCT.md` with it, say that sessions write in ASD-STE100?
  **Default:** no. It's an instruction detail, as `talk.md` and `hands-off.md` are, and CONCEPT names neither.

## Alternatives considered

- **Add the rules to `talk.md` and `hands-off.md`, and to `project-chat.md`'s own text.** No existing test changes.
  Rejected: three copies drift, and the brief asks for one file that Role prompts lists.
- **One "Every role" file that includes the committer.** Rejected: the committer follows the repo's commit style.
- **Leave out setup, tester and seeder.** Their reports are mostly commands and evidence. Rejected: their notes, reasons
  and `made` lines show on the card, and a split rule is harder to hold in a test than "all but the committer".

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5** (the hive's developer). One text file, one test file and two doc files, all small. The
  file's text is in this spec, so Sonnet 5.5 would clear the bar if someone builds it by hand.
