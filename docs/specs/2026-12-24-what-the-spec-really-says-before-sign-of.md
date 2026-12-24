# What the spec really says, before sign-off

Sign off asks you to trust a spec you may not read in full. This card puts two short reads above the spec in the Spec
lane. The first is the blind reviewer's retelling of the spec, in two to five sentences, from the spec alone. The second
is the spec writer's list of points where the spec decides differently from the brief, each settled or not. The list is
a section of the spec itself, so the review gate's hash already ties it to the text you sign off. A difference that
isn't settled stops Review & sign off and Send & sign off from signing off by themselves. Plain Sign off stays yours.

## Outcome

**What you get:**

- Above the spec in the Spec lane, and in Home's opened Spec entry: the reviewer's retelling, and the list of
  differences from the brief, each marked settled or not settled.
- Review & sign off and Send & sign off don't sign off while a listed difference isn't settled. A note in the Spec chat
  says that Sign off is yours, and why.
- History's Spec visit, and the look-back from the lane strip, show both as the spec was signed off.

**How to verify:**

- Open a card in Spec whose review has run, with one difference not settled and one settled. At the top of the Spec
  panel, above the spec, "The reviewer's retelling" shows its text, and "Differences from the brief" shows
  `2 · 1 not settled`. The open difference has the needs-you tint, a hand and "Not settled". The settled one has a
  check, "Settled" and its reason. A spec whose list says `None.` shows "The spec decides nothing differently from the
  brief." Checked by: the tester.
- Open that card's entry on Home. The retelling and the differences show in grey boxes above What you get. The closed
  row says "Reviewed. 1 difference from the brief isn't settled." Checked by: the tester.
- Open the Spec visit on the History page of a card that signed off with an open difference. The retelling and the list
  show as at sign-off, and the open difference says "Signed off as it is". Checked by: the tester.
- Press Review & sign off on a spec with a difference not settled, or with no `## Differences from the brief` section.
  The card stays in Spec, and the chat says why Sign off is yours. With every difference settled, or `None.`, the card
  signs off and moves to Plan as now. Plain Sign off is never refused for a difference. Checked by: a test,
  `packages/backend/src/spec-plan.test.ts`.
- An amendment shows no retelling and no list in Spec, and still signs off on its own. Checked by: a test,
  `packages/backend/src/sendback.test.ts`.

## The result

- **What:** The app: the reviewer's retelling and the spec writer's differences from the brief, above Sign off
- **Goes to:** The app
- **Steps outside the repo:** none.

## Differences from the brief

- **What done looks like**
  - Brief: The Spec lane shows the retelling, and the list under it, above Sign off.
  - Spec: The retelling and the list sit at the top of the Spec panel, under the lane bar that holds Sign off.
  - Settled: You picked version A, "In the Spec panel, above the spec", in Mockup.
- **What done looks like**
  - Brief: The writer marks a listed difference that you asked for in the Spec chat as settled.
  - Spec: A point you asked for or chose after the brief counts as settled: in the Mockup chat, by the version you
    picked, or in the Spec chat.
  - Why: A change you already made in Mockup would otherwise stop Review & sign off until you said it again in Spec.
- **Out of scope**
  - Brief: Sign off on a minor or small card: it stays yours already, so nothing changes there.
  - Spec: On a minor or small card, an answer the hive took for you never settles a difference.
  - Settled: You chose "Hive answers never settle" in the Spec chat.

## Key decisions

- **The list is a section of the spec** (extends). The spec writer writes `## Differences from the brief` right after
  `## The result`, in a fixed form that a shared parser reads, as `resultOf()` reads The result. The review gate's hash
  covers it, so the list always matches the reviewed text. History's sign-off copy keeps it, and it lands with the spec.
- **The retelling is a field of the reviewer's report** (extends). `REVIEW_SCHEMA` gains a required `retelling`. Only
  the reviewer's instructions set the order (spec first, code after). No code enforces it, as the brief says.
- **The card stores the retelling with the hash it read** (new). `cards.retelling` keeps `{ text, hash, at }`. The
  reviewer reads the spec before the spec writer applies its fixes. So when the spec's hash differs from the stored
  one, the page adds "The spec has changed since the reviewer read it." No second reviewer turn runs.
- **The gate sits in `autoSignoff`** (extends). It runs beside the `stepAsks` check, outside an open amendment. Review &
  sign off, Send & sign off and the restart path all reach it. It fails closed: a missing or unreadable list stops the
  request too, and its note says to press Sign off. Plain `signoff()` never reads the list.
- **"Settled" is the spec writer's word** (new). A `Settled:` line with a reason marks it. No code checks the reason
  against the chats. An answer the hive took on a minor or small card never settles a difference.
- **One component draws the block in four places** (new). `components/SpecSays.tsx` serves the Spec lane, the
  lane-strip look-back, History's Spec visit and Home's opened Spec entry.
- **Home's closed row names the open differences** (extends). `whatItWants` changes the `sign-off` line for a fresh
  review with a difference not settled. The designer added this, and it is in the approved mockup.
- **Amendments stay as they are** (reuses). The block hides while the card has an open amendment. An amendment's review
  sends an empty retelling, and the hive stores none. The amender and the keeper keep each `Spec:` line true to the
  spec's body, and change nothing else in the list.

## Goals

- Show how a cold reader understands the spec before you sign off.
- Show each point where the spec departs from the brief you agreed, and whether you settled it.
- Keep a sign-off you didn't press from passing over a departure you didn't settle.

## Non-goals

- Amendments: no retelling, no list, and their sign-off on their own is unchanged.
- Code that enforces the retelling's order, such as a first turn that reads only the spec.
- New points the brief never raised, even ones that change stored data, an endpoint or a dependency.
- Changes to the review's findings, its six lenses or the decide/fix split.
- Plan, Build and Check acting on the retelling or the list. They see the list only as part of the spec.
- Plain Sign off on a minor or small card: it stays yours already. Its Review & sign off is gated like any card's.

## Design

### The reviewer's retelling

- **The report.** `REVIEW_SCHEMA` in `packages/backend/src/spec/reports.ts` gains `retelling`, a required string:
  "Two to five sentences: what the spec builds, as you take it from the spec alone. Write it before you read any code
  or doc the spec points to. Plain words, and no judgment: findings go in findings." `parseReviewReport` reads a
  missing `retelling` as `""`, so older fake reports still parse.
- **The instructions.** `roles/spec-reviewer.md` gains one bullet: "Retell the spec first. Read only the spec, then
  write `retelling` before you open any code or other doc." A second bullet sits beside the one for "Checked by:":
  "`## Differences from the brief` is the hive's own, and you don't have the brief. A difference that isn't settled is
  no finding. No finding may settle, add or remove one. A `Spec:` line that contradicts the rest of the spec is a
  finding."
- **An amendment's review.** The review brief in `Hive.review()` adds one line during an amendment: "An amendment's
  review has no retelling: send it empty."
- **Storing it.** `onReviewEnded` stores `Card.retelling = { text, hash: started.hash, at }` after its hash check passes,
  with findings or without them. It stores nothing during an open amendment, or for an empty retelling. A review that
  is stopped, fails, is blocked or reads a changed spec stores nothing, and the earlier retelling stays. Park clears it
  with the brief and the spec.
- **To the page.** `SpecInfo` gains `retelling: { text: string; current: boolean } | null`. `current` is true while the
  spec's hash on disk equals the stored hash. `refreshSpec` builds it, and its change key adds the text and `current`.

### The list of differences

The spec writer writes it right after `## The result`, in this form:

```markdown
## Differences from the brief

- **Out of scope**
  - Brief: The print preview stays as it is.
  - Spec: The print preview uses the printer's font size.
  - Why: Otherwise the preview and the paper differ.
- **What done looks like**
  - Brief: The size runs from 8 to 24 pt.
  - Spec: The size runs from 8 to 32 pt.
  - Settled: You asked for 32 in the Spec chat.
```

- **What it lists.** Each point the brief settled that the spec decides differently: in the brief's problem, What done
  looks like, Out of scope or result. The top-level bullet names that part. A point the brief never raised is no
  difference. With none, the section holds the one line `None.`
- **Settled.** The spec writer adds `Settled:` only for a point the person asked for or chose after the brief, and says
  where: in the Mockup chat, by the version they picked, or in the Spec chat, an answer to a question included. Every
  other difference carries `Why:`, the spec writer's reason.
  - **An answer the hive took never settles.** On a minor or small card, `recommendedAnswers` answers a question with
    its "(Recommended)" option. Such an answer leaves the difference with `Why:`. `SMALL_CARD_LINE` in
    `spec/reports.ts` and `roles/spec-writer.md` say so.
  - **Agreeing settles nothing in the file.** When the person only agrees with a listed difference, the spec writer
    leaves the list as it is. A change to the list changes the spec's hash, and Sign off then waits for a new review.
    The person settles it by pressing Sign off.
- **The parser.** `briefDifferences(specText)` in a new `packages/shared/src/differences.ts` reads the section with
  `specChapters`, and returns `{ items: BriefDifference[] }` or `{ error }`. `BriefDifference` is
  `{ part, brief, spec, settled: string | null, why: string | null }`. It fails closed: a missing section, an item
  without `Brief:` or `Spec:`, or other text gives an error. `openDifferences(specText)` returns the number not
  settled, or the error.
- **The spec writer's instructions.** `roles/spec-writer.md` gains a bullet with the form above, beside The result's.
  It says to keep the list true to the spec on every change.
- **The findings message.** Outside an amendment, `findingsMessage` adds one line: "Keep `## Differences from the brief`
  true to the spec as your turn ends. A finding never settles a difference: only the person's answer does." A fix can
  change a point the brief settled.
- **Amendments and the keeper.** `roles/spec-amender.md` and `roles/spec-keeper.md` each gain one line: "When you
  change a point that `## Differences from the brief` lists, keep its `Spec:` line true to the body. Change nothing
  else in the list." So the spec never lands on main with a `Spec:` line that is no longer true.

### The gate

`autoSignoff` in `packages/backend/src/hive.ts` reads the list after its `stepAsks` check, when the card has no open
amendment. When `openDifferences` isn't 0, it ends the request as the `stepAsks` branch does. It clears
`signoffAfterReview` and `signoffAfterAnswers`, adds a note, refreshes the spec, emits the card and returns:

- "The spec differs from the brief on 1 point you didn't settle, so Sign off is yours." ("on 2 points" for more.)
- "The spec doesn't list its differences from the brief, so Sign off is yours. <the parser's error> Read the spec,
  then press Sign off."

A card whose spec writer started before this card lands gets the same note. That session keeps the role file of its
first turn, so it doesn't know the list's form. The hive doesn't ask it for the list.

Review & sign off, Send & sign off and the startup path that finishes a cut-off sign-off all reach `autoSignoff`, so
one check covers them. The check reads the spec on disk, the reviewed text. Plain Sign off is never refused.

### The block on the card page

`components/SpecSays.tsx` and its module take the mockup's look (`Says_*` in
`docs/mockups/show-what-the-spec-really-says-before-i-2a7ddd/mockup.css`), with role tokens only. The approved page is
`docs/mockups/show-what-the-spec-really-says-before-i-2a7ddd/a-in-the-spec-panel/index.html`. Its props are the
retelling, the parse, and `place`: `live`, `back` or `home`.

- **The reviewer's retelling** (an `h3`): the text at `--text-read`, with a left rule. Under it, "The blind reviewer
  wrote this from the spec alone, before it read the code." With `current` false, the line "The spec has changed since
  the reviewer read it." follows. With no retelling: "The blind review writes its retelling here when it runs."
- **Differences from the brief** (an `h3`), with a mono count: `None`, `2 · all settled` or `2 · 1 not settled`. Under
  it, "The spec writer lists each point the brief settled that the spec decides differently." Then each item: its part,
  its state, and "Brief" and "Spec" with their words in quotes. `None.` shows a check and "The spec decides nothing
  differently from the brief." An error shows the count "Not listed", then the parser's error and "Read the spec, then
  press Sign off." in muted ink.
- **Live:** an open item has the needs-you tint and border (`--color-needs-you-bg`, `--color-needs-you-border`), the
  hand (`badges.needs-you`) and "Not settled". Its Why follows, then "Sign off as it is, or reply in the chat to change
  it." A settled item has the check (`laneActions.accept`), "Settled" and its reason. The tint is not a lamp: the
  coupon track's stub stays the one lit thing.
- **Back:** nothing waits for you. An open item is quiet, with the check and "Signed off as it is", and its Why alone.
  `back` draws the retelling part only when a retelling is stored, and the differences part only when the section
  exists. With neither, it draws no block, so a card signed off before this card shows no false "Not listed".
- **Where it shows.** `SpecLaneView` draws it first in the Spec panel's scrolling body, above `SpecView`, and ends it
  with a hairline. It shows once the spec is written, while `detail.amendment` is null. `PastArtifact`'s Spec case
  draws it as `back` under the same rule. `landedSpec()` and `droppedSpec()` in `hive.ts` build `SpecInfo` without
  `refreshSpec`, so they set `retelling` from `cards.retelling` too, with `current` from the hash of their own text.
  Below 60rem and on a phone it stacks with the spec, unchanged.

### Home

- **The item.** `ForYouItem` gains `says: { retelling: string | null; differences: BriefDifferences } | null`. A new
  `entrySays()` in `packages/backend/src/board/forYou.ts` sets it for a Spec entry with a written spec and no open
  amendment, else null.
- **The opened entry.** `ForYouEntry` draws `SpecSays` as `home` in two grey `whatYouGet` sections, above What you get.
  Its items leave out the Why and Settled lines.
- **The closed row.** For a fresh review, `whatItWants` reads the list. One open difference gives "Reviewed. 1
  difference from the brief isn't settled." More give "Reviewed. 2 differences from the brief aren't settled." An error
  gives "Reviewed. The spec doesn't list its differences from the brief." The kind stays `sign-off`. A request the list
  stopped has no line of its own: the chat's note says why.

### History

- **The sign-off copy.** Outside an amendment, `signoff()` adds `retelling: { text, current } | null` to its `spec`
  event, with `current` worked out at that moment. An amendment's sign-off leaves the key out.
- **The visit.** `VisitSpec` gains `says?: { retelling: { text: string; current: boolean } | null }`, set only when the
  copy has the key. History's Spec visit draws `SpecSays` as `back` above `SpecView` when it is set. A copy from before
  this card has no key, so its visit shows no block.

### Docs

`docs/CONCEPT.md` (the Spec row, and Where You Come In's Spec paragraph), `PRODUCT.md`,
`docs/architecture/spec-keeper-and-review-gate.md`, `docs/architecture/data-model.md` (`cards.retelling`),
`docs/concept/the-page.md` (the card page's Spec lane and Home's Spec entry) and
`docs/changelog/2026-12-24-what-the-spec-really-says.md` say it. `CLAUDE.md` and its loaded docs hold about 128,600
characters of the 140,000 allowed. If the change passes the limit, the developer asks the person which section moves.

## Open questions

- **Q:** Does a point the person settled in Mockup count as settled, or only one settled in the Spec chat? **Default:**
  Mockup counts too: a comment in its chat, or the version they picked. The person said it after the brief.
- **Q:** Should Review & sign off refuse at the press when the list already has a difference not settled? **Default:**
  No. The review still runs and is still useful. Only its sign-off doesn't happen, and the panel shows why beforehand.

## Alternatives considered

- **A hive tool the spec writer calls, stored on the card.** Rejected: the list would need its own hash to match the
  signed text, and History would need its own copy. The section gets both from the spec.
- **A second reviewer turn that retells the spec after the fixes.** Rejected: a second Fable turn on every review. The
  "changed since" line says the same thing for nothing.
- **Hide the retelling once the spec changes.** Rejected: most reviews have fixes, so the retelling would rarely show.
- **The block as its own panel over the lane bar.** Version B. You picked A in Mockup.
- **Hive answers on a small card settle a difference, or such questions carry no mark.** Rejected in the Spec chat:
  you chose that an answer the hive took never settles one.
- **Give an old spec writer the list's form, or exempt specs whose writer started before the landing.** Rejected in
  the Spec chat: you chose fail closed, with a note that says to press Sign off.
- **A change from `Why:` to `Settled:` alone keeps the review fresh, or a settle in the chat costs a new review.**
  Rejected in the Spec chat: you chose "Sign off as it is, or reply in the chat to change it."
- **The list frozen at the first sign-off, with or without a note to its readers.** Rejected in the Spec chat: you
  chose that the keeper and the amender keep each `Spec:` line true.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead builds `packages/shared/src/differences.ts` and the shared types
  (`SpecInfo.retelling`, `ForYouItem.says`, `VisitSpec.says`), then the backend: the report, the store, the gate, Home's
  item, History's copy and the role files. Then, in parallel: one subagent builds `components/SpecSays.tsx` and its four
  places in `pages/Card.tsx`, `pages/History.tsx` and `components/ForYouEntry.tsx`, with their tests. Another writes the
  docs and the changelog entry.
- **Opus 5.5 lead, Sonnet 5.5 for the frontend and the docs.** The gate and the fail-closed parse carry the risk. The
  frontend copies a settled mockup onto settled types.
