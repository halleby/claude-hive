# A Stats page shows where the money goes, and what the check roles catch for theirs

☰ has a Stats page. It opens with every role's turns, time, tokens, estimated dollars and share of the hive's spend, then
each role's dollars by week or by project. Under that it sets what the reviewer, tester, seeder and blind spec review
cost against what they caught, with the dollars a catch and the bugs you still found in Try it. Ported from Martin's
`61936be` and `f50ce1e`.

## Detail
- **Rows his version doesn't have:** the step runner, whose turns ride in the developer's session as "Step · <name>", and
  the verifier. A role `SPEND_ROLES` doesn't name still gets a row, so the rows always add up to the hive's spend.
- **A step the reviewer didn't find where it went** counts as one of its bugs (`stepBugs`). The question a second failed
  read-back asks you isn't a spec issue, and isn't counted again.
- **Not recorded anywhere, so not in it:** Next's rankings, project chats, the trust probe and usage reads. Setup's wait
  in the queue, a wait for the plan's limit and a paused stretch aren't in a role's time.
- **No bin here:** every card on the hive counts, dropped ones and every start of a parked one. A deleted card's rows are
  gone.
- **Colour:** his four role colours are left out, since green, amber and red mean a card's state here. Bars and shading
  are the skin's accent. His panels' role descriptions come from a field this fork's roles don't have; the page says
  one line of its own.
- **His `history/feedbackReading.ts`** (`4bb05c3`), left out in `send-back-reading-kept`, is in now: Stats is its caller.
- **"The review found …" is written and read in `spec/reviewNote.ts`,** since the review's report isn't stored. Rewording
  the note means teaching the reader both wordings: `reviewNote.test.ts` pins the stored one.
- **Fixed beside it:** a turn that carries on after a pause ("… · resumed after a pause") now counts with the turn it
  resumed on the Tokens and History pages too. It had a row of its own.
- **Known gaps:** a spec writer session from before turns were recorded counts as the spec writer's, even if it carried
  keeper work. Two Check reports with the same words on one card both count as the tester's. The page isn't live: it
  reads once, when it opens.
- **Existing tests changed:** ☰'s lists of links and icons in `HeaderMenu.test.tsx` (three tests), the icon count in
  `icons.test.ts`, and the full-width pages in `pageWidth.test.ts`. Each gained Stats.
- **Rejected:** a stored table of figures, and a verdict from the hive on whether a role is worth its cost.
