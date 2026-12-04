# Review the role instructions

The 15 files in `roles/` grew from 26 lines on 2026-11-26 to about 600 lines in 20 commits, one feature at a time. This
spec checks them as a set: against current practice for agent role prompts, and against what the roles did on the
hive's 17 cards. It gives each role a verdict. Rules that several roles share move into three files under
`roles/shared/`, which the role loader adds after each role's own text. Each role that sizes work gets a short form for
a minor or small card, keyed on the card's size from "Size each card and recommend its route". The developer reports
fewer "decided for you" items. One finding up front: the role texts are a small part of what a card costs. A session's
role text is 400 to 1,250 cached tokens, in turns that read millions. The savings come from what the roles do on a
small card, not from shorter text.

## Outcome

**What you get:**

- Each rule that several roles share is written once, in `roles/shared/`. The hive adds it after the role's own text.
  The 15 role files lose about a quarter of their words.
- On a card sized minor or small, the designer, spec writer, planner, developer and reviewer are told the size. Each
  does a short form of its work: a short spec, a one-chunk plan, no subagents, a review of the diff.
- Try it's "decided for you" list holds only the choices you might want the other way.
- Check's reviewer reports a bug only when it's confident, and lists the bugs it suspects in its summary.
- Role prompts lists "Shared by several roles" first, as in the mockup, and each role lists the shared rules it gets.
- This spec holds the research, a verdict per role, each role's length before and after, a small-card baseline, and
  the changes recommended for `format.md` and `review.md`.

**How to verify:**

- Open ☰ → Role prompts. "Shared by several roles" lists Hands-off roles, Sizing the work and Talk roles. Each one
  opens with its "Given to" roles. The developer's panel lists Hands-off roles and Sizing the work under Also appended.
- Search `roles/*.md` for "a tool you don't have": only `project-chat.md` holds it. Run `npm test`: it passes.
- Take a card sized small through Spec to Build. On its Sessions page, the spec writer's first message and the
  developer's first message each hold a line that starts "The card is small".
- After that card lands, compare its Tokens page with the baseline table below.

## Key decisions

- **Shared rules in `roles/shared/`, added by the role loader** (new). Three files, each with front matter that names
  the roles it's for. `loadRole` and `listRoles` (`sessions/roles.ts`) append the files that name a role, in
  file-name order, after its own text. `Role.instructions` becomes that whole text, so the system prompt, the rider
  messages and the chat drafts get it with no change where they're used. `Role.own` keeps the file's text for the page.
- **Who gets which file is checked against `ROLE_TURNS`** (new). A new test holds `talk.md`'s roles equal to the roles
  with `set_status`, and `hands-off.md`'s equal to the roles with a report. A new role file can't miss its rules
  silently.
- **Three blocks, not the mockup's "Every role"** (diverges from the mockup's draft texts). The committer, the idea
  draft and the blind reviewer have nothing to size and may not ask. A block they all get would add rules that don't
  apply to them. So the blocks are Talk roles, Hands-off roles and Sizing the work. The mockup's look stays.
- **A rider gets its whole text in its message** (extends). The spec keeper, feedback reader and spec amender get the
  Hands-off block in their message, after their own text, as their rulebook rules ride today. A session started
  before this change still gets every rule.
- **The card's size sets the effort** (extends `2026-12-03-size-each-card-and-recommend-its-route`). The designer's,
  spec writer's, developer's and reviewer's messages get the size line the planner already gets. On a minor or small
  card the size wins over an Implementation strategy that names agents: the spec writer writes "Single agent", the
  planner one chunk, and the developer runs no subagents. A role that finds the card bigger says so and doesn't scale
  up by itself; only the planner's new size changes the card's size. A card with no size gets no line, and the role
  judges for itself. The blind reviewer gets no size: its brief stays the two paths.
- **Check reports confident bugs, and lists what it suspects** (extends). A bug the reviewer can't confirm goes in its
  summary, which you read in Check and Try it, so nothing it suspects is lost.
- **One place per rule** (extends). A rule for every turn lives in the role file. A rule for one situation rides in
  the message that brings the situation. So `spec-writer.md` loses its review section, which `findingsMessage` sends
  with every review, and the developer's file loses its merge and Check-bug bullets. One exception stays: the
  checklist and report lines in every Build message, which `2026-11-28-build-lane-checklist` asked for and tests hold.
- **The developer reports fewer decisions** (diverges). Only a choice the person might want the other way counts:
  what they'd see or use, the scope, a dependency, stored data. Helper names and test ports go in the summary. On 14
  cards the developer reported 181 decisions, and Try it lists every one.
- **Schema descriptions only** (reuses). Report fields get clearer descriptions. No schema changes shape, so no parser
  and no stored report changes.

## Goals

- A verdict on each role, from outside practice and from the hive's own cards.
- Each shared rule said once, in one wording.
- Small cards get small work, from the size the hive already records.
- No role loses a limit it has today: which files it may change, its report, how it asks.

## Non-goals

- Changing which lanes a card takes. "Size each card and recommend its route" does that.
- Editing `~/.claude/skills/spec-format/`. This spec only recommends changes, for you to apply.
- Writing the tester's and the manager's roles.
- Changing a role's model, or enforcing role limits with permissions.
- The project rulebook. Its rule "Add cards in all lanes…" sits under `feedback-reader` and likely belongs to the
  designer; that's yours to move.

## Design

### Research

Read on 2026-12-03. Stars from GitHub. Quotes come from page summaries, not a byte-exact read.

| Source | Maps to | What a role prompt should copy |
| --- | --- | --- |
| Anthropic, [prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) and [prompting Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2) | all | Give the reason behind a rule. Say what to do, not what not to do. No "CRITICAL" or "MUST". "Avoid over-engineering. Only make changes that are directly requested or clearly necessary." Fable treats "never" as absolute, so scope it. Say when a subagent is worth its cost. |
| Anthropic, [multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) | developer, planner | "Scale effort to query complexity": one agent for simple work, more only with "clearly divided responsibilities". A subagent brief needs an objective, an output format, its tools and its limits. |
| Anthropic, [context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) and [building effective agents](https://www.anthropic.com/engineering/building-effective-agents) | all | "The minimal set of information that fully outlines your expected behavior." Start simple, and add complexity "only when it demonstrably improves outcomes". |
| Claude Code [subagents docs](https://code.claude.com/docs/en/sub-agents) and [claude-plugins-official](https://github.com/anthropics/claude-plugins-official) (49k) | reviewer, developer | The prompt body is all a subagent knows. Set the model per agent. The code reviewer reports "only issues with confidence ≥ 80", and leaves out issues already on main and "pedantic nitpicks". |
| [github/spec-kit](https://github.com/github/spec-kit) (154k) | spec writer, planner | One "constitution" file for shared rules. "Start simple, add complexity only when proven necessary." "Mark all ambiguities" instead of guessing. |
| [obra/superpowers](https://github.com/obra/superpowers) (332k) | planner, developer, reviewer | "A plan is the set of decisions the implementer cannot make alone. A plan longer than the code it describes has effectively written the code." "Use the least powerful model that can handle each role." |
| [BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) (56k) | product owner, developer | "A straight Fast Lane for small changes": "a single clear change goes straight to build with no planning documents". "The process sizes itself to the work." Persona files not read. |
| [wshobson/agents](https://github.com/wshobson/agents) (43k) | all | A model per agent: Opus for review and architecture, Haiku for well-specified work. Agent files not read. |

What the hive already does well: a model per role, a fixed report with a `blocked` way out, read-only roles told so,
no capital-letter emphasis. What it lacks: a size rule (every source has one), one place for shared rules (spec-kit,
superpowers), and a plan held to decisions (superpowers).

### What the hive's own cards show

From `~/.claude-hive/hive.db`, read-only, 17 cards, about $946 at API list prices:

- **Where the money goes:** developer 43%, reviewer 13%, blind spec reviewer 11%, designer 7%, planner 6%, spec
  writer 9% (writing and applying reviews), spec keeper 5%, product owner 3%, setup and committer 2%.
- **Small cards get big work.** "Remove Home's comb backdrop" deleted a feature: a 191-line spec, a 16-step plan with a
  Haiku docs chunk, 5 tests and 7 decisions, for $31. "Stop stray listeners on Windows" was one module: a 206-line
  spec and 8 steps. `format.md` asks 50–200 lines, and its worked example is 70.
- **The blind review costs the same on every card,** about $5 on Fable. On the two smallest cards it is a quarter of
  the cost, and the most or second most expensive session.
- **Decisions are noise.** 181 on 14 cards, 3–31 each, with entries such as "Use port 5993 for the Windows-only test".
- **Plans name models five ways:** `opus`, `Opus 5.5`, `claude-opus-5-5`, `Opus 5.5 (claude-opus-5-5)` and
  `Opus 5.5 (the developer session itself)`. `PLAN_SCHEMA`'s `model` has no description.
- **The rules are repeated.** The missing-tool rule is in all 15 files, about 1,500 words of 7,640, a fifth. The ask
  rule is in 5 files and `set_status` in 3. `spec-writer.md`'s review section repeats `findingsMessage`, and has drifted
  from it. The developer's merge and Check-bug bullets repeat what its messages say.
- **What works:** 27 of the spec keeper's 37 issues were minor and settled without you, and Check found bugs in 6 of
  29 rounds. Setup ($0.35–0.70) and the committer (under $1) are cheap and reliable.

### Verdicts

No role is cut: each ran on recent cards, and none does another's job. "Trim" means only that its shared rules move
to `roles/shared/`, and the place it names a missing tool stays.

| Role | Verdict | What changes |
| --- | --- | --- |
| product-owner | Change | Trim. Add the small-idea line. |
| setup | Keep | Trim. |
| designer | Change | Trim. Add the small-card line. |
| spec-writer | Change | Trim. Cut the review section. Add the small-card line. |
| spec-reviewer | Change | Trim. Add the small-spec line. |
| spec-keeper | Keep | Trim. |
| feedback-reader | Keep | Trim. |
| spec-amender | Keep | Trim. |
| planner | Change | Trim. Plans hold decisions. Add the small-card line. Name models one way. |
| developer | Change | Trim. Fewer decisions. Build only what's asked. Add the small-card line. Cut two bullets the messages hold. Merge the two spec-issue bullets. |
| reviewer | Change | Trim. Confident bugs, suspected ones in the summary. Add the small-card line. Move the earlier-bug rules into the message. |
| committer | Keep | Trim. |
| project-chat | Keep | No change: no shared file fits it, so it keeps its own ask and missing-tool rules. |
| idea-draft, phases-draft | Keep | Trim. |

### The shared files

Each file has front matter: `title`, `summary` (one line, for the page) and `roles` (comma-separated names).

`roles/shared/talk.md`, for product-owner, designer, spec-writer:

```markdown
You talk with the person in this lane's chat.

- **Questions** go through the `AskUserQuestion` tool, never in your reply: a question written in prose doesn't reach
  the person as a question. Give the likely answers as options, since the person can always answer in their own words.
  That rule is about asking. An open question still goes through the tool.
- **When the person writes to you,** including about one of your questions instead of answering it, answer them in
  plain words in your reply, unless the message that carries their words says where to put your answer.
- **Keep replies short:** what you changed and why, in a sentence or two. Moving the card on is the person's call.
- **End every turn with `set_status`** of the `hive` server (`mcp__hive__set_status`), after your last write. Home shows
  it. Say `ready` when your work (the brief, the mockup or the spec) is ready for the person to move the card on. Say
  `waiting`, with what you need in a few words in `waitingFor`, when you want their reply first, as after they chat
  about one of your questions. Say it even when your reply says the same.
- **A missing tool:** if your work needs a tool you don't have, such as an Artifact tool to read a claude.ai artifact,
  don't work around it: don't fetch the page another way or guess what it holds. Check for it before the part of the
  work that needs it. Do the rest, and say in your reply which tool is missing and what you left undone. When the work
  can't go on without it, end the turn `waiting` with the tool named in `waitingFor`, or ask with `AskUserQuestion`
  for something that stands in for it, such as an export.
```

`roles/shared/hands-off.md`, for the 11 roles with a report:

```markdown
You run without the person: nobody chats with you here, and the hive acts on your report.

- **Questions:** ask only where your own instructions allow it, and then with `AskUserQuestion`, never in your reply.
  Otherwise put what you'd ask into your report.
- **Your report** ends the turn. The hive routes on its fields, not on your prose. When you can't do the work, report
  `blocked` with the reason. Never fill a field with a guess: a made-up value passes the schema, and the card moves on
  it.
- **A missing tool:** if your work needs a tool you don't have, such as an Artifact tool to read a claude.ai artifact,
  don't work around it: don't fetch the page another way or guess what it holds. Check for it before the part of the
  work that needs it. Do the rest, and name the tool and what you left undone where your own instructions say. When
  you can't go on without it, report `blocked` with the tool named.
```

`roles/shared/sizing.md`, for product-owner, designer, spec-writer, planner, developer, reviewer:

```markdown
- **Size the work to the card.** Your message gives the card's size when it has one: minor, small, medium, large or
  complex. On a minor or small card, read what the change touches, not the whole repo, and do the short form your own
  instructions give: no subagents, no extra sections, nothing the card didn't ask for. On those cards the size wins
  over an Implementation strategy that names more agents. When the work proves bigger than its size, say so where your
  own instructions say, and don't scale up by yourself. Spend effort where a card is large or risky. The person pays
  for every token and reads everything you write.
```

The sentences "That rule is about asking." and "never in your reply" each stay on one line, since the ask-rule test
looks for them in the raw text.

### Role by role

This list is the contract. Each paragraph or bullet is named by its first words or its bold label, as in the files
on main with the sizing card merged. **Cut** removes it. **Reword** replaces it with the words given. **Add** puts a new
bullet or line where named. Everything not named stays word for word.

- **product-owner.** Reword "Ask questions with the `AskUserQuestion` tool…" to "Ask a few questions at a time, the
  ones that change the brief most." Cut "Keep replies short…". Reword "End every turn with the `set_status` tool…" to
  "Call `set_status` after your last `write_brief` and `size_card`. A card with no size isn't recorded as ready, so
  size it first." Cut "If your work needs a tool…". Add, last: "**A minor or small idea:** a short brief, with two or
  three lines of done, and only the questions that change it." In `refineFirstMessage`, "Read the repo, then open"
  becomes "Read what the idea touches in the repo, then open".
- **designer.** Cut "Ask questions with…", "End every turn with…" and "If your work needs a tool…". Reword "Keep
  replies short…" to "Leave the choice whether to keep the mockup to the person. Call `set_status` after your last
  `set_mockup`." The four Claude Design bullets stay as they are, "No session can open Claude Design" included. Add,
  last: "**A minor or small card:** one page, in the state the person needs to judge it. Build versions only for a real
  choice."
- **spec-writer.** Cut the bullets "Ask questions with…" and "If your work needs a tool…", and "When a review's
  findings arrive" with its five bullets. Reword "End every turn with the `set_status` tool…" to "With `set_status`,
  `ready` means Review, or Sign off after a review, is next. A `waiting` stops the card signing off by itself, so say it
  only when you really need their reply. During a spec keeper turn, don't call it." Add after "The person revises
  it…": "**A minor or small card:** write the short form, about the length of the spec format's worked example, with
  'Single agent' as its Implementation strategy. Leave out a section with nothing to say, and don't pad the ones you
  keep."
- **spec-reviewer.** Reword "Don't ask questions…" to "Put what you'd ask into a finding." Reword "If your review needs
  a tool…" to "Name a missing tool, and what you couldn't check, in `summary`." Add, last: "**A small spec:** hold it
  to the same bar, not to more findings. A short spec with nothing at critical or high gets an empty report."
- **spec-keeper.** Reword "Don't ask questions…" to "`AskUserQuestion` is refused during your turns: a question for the
  person is a `changes-signoff` judgment." Reword "If judging needs a tool…" to "Name a missing tool, and what you
  couldn't check, in your summary and in the reason of each judgment it bears on."
- **feedback-reader.** Reword "Change no file. Don't ask questions…" to "Change no file. `AskUserQuestion` is refused
  here." Reword "If reading the feedback needs a tool…" to "Name a missing tool, and what you couldn't check, in the
  `why` of each point it bears on."
- **spec-amender.** Reword "End with your report…" to "End with your report: a short summary of what you changed, your
  review choice, and why." Reword "If the amendment needs a tool…" to "Name a missing tool, and what you left undone,
  in your summary." "You may ask the person with `AskUserQuestion`…" stays: it is what lets the amender ask.
- **planner.** In the first paragraph, "Staff it as the spec's Implementation strategy says." gains ", except on a
  minor or small card". Reword "You run without the person… Your working folder…" to "Your working folder is the
  card's git worktree. Read the spec and the code, and change no file." "Decide for yourself…" stays: it is what lets
  the planner ask. Add after it: "**A plan is the decisions the developer can't make alone:** the files, the
  functions, the order, and how each step is checked. Don't write the code into it." "Each step names the chunk…"
  gains "Name each chunk's model `opus`, `sonnet`, `haiku` or `fable`." Reword "If you can't plan from this spec…" to
  "A blocked plan goes back to the spec writer with your reason, so make it one they can act on." Reword "If your work
  needs a tool…" to "Name a missing tool, and what you couldn't plan, in the step it bears on." Add, last: "**A minor
  or small card:** one chunk, on the developer itself, whatever the Implementation strategy says, and only the steps
  the How-to-verify bullets need. Docs and the changelog go with the code. If the code shows the card is bigger,
  report the new size in `size`, and plan for that size."
- **developer.** Reword "You run without the person… Stay in this worktree…" to "Stay in this worktree. Change code;
  don't push, and don't touch main or any other branch." Cut "Merging" (`mergeInstruction` in every Build message says
  what to do) and "Bugs from Check" (the Check message says it). Reword "Spec issues" and "Only issues that would
  change something" into one bullet: "**Spec issues:** report one only if the spec keeper would change the spec or the
  code after reading it: the spec blocked you, forced a departure, made you choose between readings that build
  different things, contradicts itself or the code, or has a How-to-verify check that can't be carried out as written.
  Note it, make your best guess, keep going, and report it with your guess. Wording, naming, a gap you filled the
  obvious way and failures that aren't about the spec go in your summary." Reword "Decisions" to "**Decisions:** decide
  wherever the spec leaves room. Report as a decision, with the alternative you didn't take, only a choice the person
  might want the other way: something they'd see or use, the scope, a new dependency, stored data. Put internal names
  and test details in your summary. Ask with `AskUserQuestion` only when you can't go on without an answer." Add after
  it: "**Build what the spec asks:** only the changes it asks for or clearly needs. A bug fix needs no clean-up around
  it, and a small feature no extra settings." Reword "Blocked" to "**Blocked:** report `blocked` when the spec can't be
  built as written in this codebase." Reword "A missing tool" to "**A missing tool:** name it, and what you left
  undone, in your summary." "Where you are", "Chunks", "No plan", "Checklist", "Tests", "Running things", "Leftovers"
  and "Your report" stay. Add, last: "**A minor or small card:** no subagents, whatever the plan or the Implementation
  strategy says. Run the tests that cover your change as you go, and the project's whole suite once, before you
  report. If the work proves bigger than its size, say so in your summary, or as a spec issue when the spec is wrong
  about it, and keep to the short form."
- **reviewer.** Cut "You run without the person…", "Fixes the spec keeper sent", "Earlier bugs" and "No questions".
  "Bugs" gains "Report a bug only when you're confident it's real. Put one you suspect but couldn't confirm in your
  summary, so the person sees it. One that's already on main isn't this branch's: say it in your summary too." Reword
  "A missing tool" to "**A missing tool:** name it, and what you couldn't check, in your summary." Add before "Your
  summary": "**A minor or small card:** read the diff and the code it touches; a small change needs no tour of the
  codebase. Run the tests once." "Blocked", with "only if you can't review at all", stays.
- **setup.** Cut "You run without the person…". Reword "A missing tool" to "**A missing tool:** name it, and the step
  it kept you from, in your notes." "Blocked", with "only if nothing can be done", stays.
- **committer.** Cut "No questions" and "If your work needs a tool…". Add, last: "Name a missing tool, and what you
  couldn't read, in your reply, never in the message." "Report `blocked` only if…" stays.
- **idea-draft.** In "Draft from what you have…", cut "Don't ask the person anything:" so it reads "Draft from what you
  have, and leave open points in the text." Reword "If drafting needs a tool…" to "Leave what a missing tool kept you
  from reading as an open point in the text, naming the tool."
- **phases-draft.** Cut the sentence "Don't ask the person anything." Reword "If listing the phases needs a tool…" to
  "Leave what a missing tool kept you from reading as an open point in the texts, naming the tool."
- **project-chat.** No change.

### Messages and report schemas

- **The size line.** The planner's size section from the sizing card is split, so its first line, "The card is small,
  by the product owner: <reason>", is one helper. `designerFirstMessage` and `specFirstMessage` add it after the idea's
  title and text, before the brief. `reviewerMessage` adds it after its opening line. Every developer message that
  starts a Build visit adds it just before its "Bringing in …" merge line. The messages that resume the developer
  inside a visit, after a blocked build is judged or after the person's answers, add none: that session already has
  it. A card with no size adds nothing.
- **Kept:** `keepChecklist` and `wholeBuild` stay in the developer's messages, and their rules stay in its file. A cut
  saves about 60 words a message and would change two tested behaviours.
- **Moves:** the reviewer's message gains "If the developer's summary says it left one on purpose, report it again only
  if it still holds after reading the developer's reason", under the earlier round's bugs.
- **`PLAN_SCHEMA`:** `title` "The step in a few words"; `detail` "What the developer can't decide alone from the spec:
  the files, the functions, the order. Not the code"; `name` "A short name the steps refer to"; `model` "`opus`,
  `sonnet`, `haiku` or `fable`"; `tests` "Each test to write, with the How-to-verify bullet it proves".
- **`DEVELOPER_SCHEMA`:** `decisions.what` "A choice the person might want the other way: something they'd see or use,
  the scope, a new dependency, stored data. Internal names and test details go in summary".
- **`CHECK_SCHEMA`:** `bugs.problem` adds "Only a bug you're confident is real, and not one already on main. One you
  suspect goes in summary".
- **`REVIEW_SCHEMA`:** `kind` "decision: more than one resolution is plausible; fix: one is plainly right"; `category`
  "Which of review.md's six lenses".

### The loader and the Role prompts page

`listRoles` reads `roles/*.md` as today. The `shared/` folder isn't a `.md` file, so it never lists as a role.
`readShared(dir)` reads `roles/shared/*.md` once per call.

- **Shapes.** `parseRole` returns what it returns today. `loadRole` and `listRoles` set `instructions` to the whole
  text, and two new optional fields on `Role`: `own`, the file's text, and `shared`, the ids of the shared files it
  gets. `RoleEntry` keeps its shape. `Hive.roles()` shows `own`, else `instructions`, and reads the shared files for
  the page through a new optional dep, `listShared`.
- **A broken shared file.** A shared file that can't be read or parsed, has no `roles`, or names a role with no file
  is broken. Every role then gets an `error` naming that file, as a broken role file does: the page shows it, and a
  turn fails before it starts. A typo can't drop a role's rules in silence.
- **Riders.** `RoleTurn` in `ROLE_TURNS` gains `ridesIn`, the role whose session carries it: `spec-writer` for the
  spec keeper, feedback reader and spec amender, and `project-chat` for the two drafts. The page reads it from
  `RoleInfo.ridesIn`.

**Existing tests.** The missing-tool tests in `roles.test.ts` read through `listRoles()`, so they read the whole text
and pass as they are. The test "tells the chat roles the rule is about asking" reads the files directly. It changes to
read through `listRoles()`, with its assertions as they are; you agreed to this in the Spec chat. No other existing
test changes: the new fields are optional and left out where today's tests compare whole objects, `parseRole` is as
it was, and the designer keeps "No session can open Claude Design". New tests: the `roles:` lists of `talk.md` and
`hands-off.md` match `ROLE_TURNS`; every name in `sizing.md` is a role file; a role's text is its own text, then its
shared files in file-name order; a broken shared file gives every role an error.

`GET /api/roles` gains an optional `shared: SharedRuleInfo[]` (`id`, `title`, `summary`, `path`, `roles`, `text`),
left out without `listShared`. `RoleInfo.instructions` stays the role's own text. `RoleInfo` gains optional `shared`
(the ids it gets) and `ridesIn`, both left out for a broken or planned role and when empty. The page reads a missing
one as none.

The page follows the approved mockup, `docs/mockups/review-role-descriptions-fd24ea/index.html`, "Own entries"
version. Its Proposed/Today switch is the mockup's alone.

- "Shared by several roles" heads the list, with one entry per file and how many roles get it. The group shows only
  when `shared` isn't empty.
- A shared file's panel: its title, a Shared chip, its path, "Given to" with a link to each role, its text, and "Where
  it goes".
- A role's panel: its own text, then "Also appended": each shared file it gets, with its summary and link, then the
  spec-format files. A rider's says these ride in its message too.
- The subtitle adds: "Rules several roles share are written once, in `roles/shared/`, and added after each role's own
  text." It keeps "Each project's rulebook, edited on Projects, is added after these instructions." word for word.

### Lengths

Own text in words, today on main with the sizing card merged, and after the change list above. "Session gets" is the
own text plus its shared files: Talk 297 words, Hands-off 169, Sizing 113. The after figures are counted from the list;
the changelog records the real ones.

| Role | Today | Own after | Session gets |
| --- | ---: | ---: | ---: |
| product-owner | 750 | 465 | 875 |
| designer | 737 | 469 | 879 |
| spec-writer | 549 | 244 | 654 |
| setup | 798 | 710 | 879 |
| spec-reviewer | 246 | 181 | 350 |
| spec-keeper | 706 | 603 | 772 |
| feedback-reader | 441 | 331 | 500 |
| spec-amender | 407 | 311 | 480 |
| planner | 357 | 344 | 626 |
| developer | 786 | 663 | 945 |
| reviewer | 630 | 525 | 807 |
| committer | 244 | 152 | 321 |
| project-chat | 421 | 421 | 421 |
| idea-draft | 281 | 201 | 370 |
| phases-draft | 284 | 198 | 367 |
| **All** | **7,637** | **5,818 + 579 shared** | **9,246** |

The role files drop by about 24%, and the repo's role text by 16%. What a session gets grows by about 20%: the size
rules and the other new lines, and for the shortest roles the general report rule they didn't state. That is about 200
cached tokens a session. Next to it, the hive's own CLAUDE.md imports about 31,000 words into every session in this
repo. Length was never the cost; what the roles do is.

### Small-card baseline

Dollars at API list prices, as each card's Tokens page shows them. None of the three had a Mockup.

| Lane | Stop stray listeners | Artifact tools | Remove Home's comb |
| --- | ---: | ---: | ---: |
| Refine (product owner, setup) | 2.04 | 2.38 | 1.91 |
| Spec (writer 2.3–2.5, blind review 5.0–5.3, applying it) | 7.97 | 9.80 | 7.73 |
| Plan | 1.85 | 1.73 | 2.40 |
| Build | 5.39 | 4.80 | 11.28 |
| Check (reviewer, spec keeper) | 2.81 | 2.14 | 6.66 |
| Ship (committer) | 0.58 | 0.79 | 1.34 |
| **Card** | **20.65** | **21.64** | **31.33** |

### Recommended for `~/.claude/skills/spec-format/`

For you to apply. Each closes a gap the cards above show.

- **`format.md`, Length calibration:** add "A minor or small change aims for the worked example's length, about 70
  lines. Leave out Goals, Non-goals, Open questions and Alternatives when they'd only restate the summary."
- **`format.md`, Calling the implementation strategy:** add "A minor or small card is Single agent. Docs and a
  changelog beside a small change stay with the lead; they don't make a chunk."
- **`format.md`, Model:** name each tier's alias too (`opus`, `sonnet`, `haiku`, `fable`), so a plan names models
  one way.
- **`review.md`, For the reviewer:** add "Hold a small spec to the same bar, not to more findings. A short spec with
  nothing at critical or high gets one line saying so."
- **`review.md`, For the reviewer:** add "Read the code the spec names, not the whole repo."

### Depends on

"Size each card and recommend its route" (`hive/round-trip-time-in-hive-15c849`, in Ship today) adds `Card.size`,
the planner's size section and three of the role lines this spec trims. It must be on main before this card's Plan.

- **The planner** runs before Build brings in main, in a worktree branched before the sizing card. So it reads
  `packages/backend/src/hive.ts`, `packages/backend/src/spec/reports.ts` and `roles/` from the base:
  `git show origin/main:<path>`, or `main` with no remote. If the base doesn't hold the sizing card yet, the planner
  reports `blocked`.
- **The developer** gets the sizing card when Build brings in main. If it still isn't there, it reports `blocked`.

### Docs

`ARCHITECTURE.md`: the Project Structure line for `roles/` names `roles/shared/`, and the Roles section says how shared
files are added. In `CONCEPT.md`, the Role prompts line adds "and the rules several roles share", and Try it's
decisions bullet becomes "every decision made without you that you might want the other way". A changelog entry,
`shared-role-rules`, records the words per role after the change.

## Open questions

- **Q:** Run the blind review on Opus for minor and small cards, at half Fable's price? **Default:** no. Keep Fable,
  since `review.md` chose it for speed. Look again once the baseline has small cards to compare.
- **Q:** Make `PLAN_SCHEMA`'s chunk `model` an enum? **Default:** no. A description is enough, and an enum changes the
  schema's shape.
- **Q:** Apply the short forms on medium cards too? **Default:** no. Medium and up get today's behaviour.

## Alternatives considered

- **Keep every rule in each file, and only add size lines.** Rejected: 15 copies of one rule drift, as the review
  section and `findingsMessage` already have.
- **An "Every role" file for all 15 roles,** as the mockup drafted. Rejected: it gives the committer, the idea drafts
  and the blind reviewer rules for sizing and asking that don't apply to them.
- **Talk and hands-off picked in code from `ROLE_TURNS`,** with no `roles:` list. Rejected: the file wouldn't say who
  gets it, and the page would have to work it out. The new test keeps the lists honest instead.
- **A rider gets only what its host session lacks.** Rejected: a host started before this change lacks the shared
  files, and the saving is a few hundred tokens on rare turns.
- **The signed-off Implementation strategy wins on a small card** (from the review). Rejected: the spec writer, planner
  and developer could staff one card three ways, and the saving would depend on each.
- **Each changed role's whole text in the spec** (from the review). Rejected for a complete change list: the list pins
  every cut and reworded line at a third of the length.
- **The reviewer drops bugs it can't confirm** (from the review). Rejected: a suspected bug would leave no trace, with
  the reviewer the only automatic check on the code.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk.** The lead builds the loader and the API types in `sessions/roles.ts`,
  `shared/src/index.ts` and `Hive.roles()` first, then writes the role texts, the shared files, the messages, the
  schema descriptions and the docs. The wording is the design here, so it stays with one author.
- **Then one subagent builds the Role prompts page** in `frontend/src/pages/RolePrompts.*` against the settled
  `RolesResponse`, from the mockup.
- **Opus 5.5 lead, Sonnet 5.5 for the page.** The page transcribes an approved mockup; the texts need judgment.

## Amendments

- 2026-12-04: The size line's place in each message now reads as built: after the idea in the designer's and spec writer's first messages, before the merge line in each developer message that starts a Build visit, and none in the messages that resume the developer inside a visit. Check found the spec said "after their opening line" for all four, which the code and ARCHITECTURE.md don't do.
