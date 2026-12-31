---
title: Writing for the person
summary: How the roles whose words the person reads write them, in ASD-STE100's pragmatic form.
roles: product-owner, designer, spec-writer, project-chat, setup, spec-keeper, feedback-reader, spec-amender, spec-reviewer, planner, developer, step-runner, verifier, reviewer, tester, seeder, idea-draft, phases-draft, ranker, spec-summarizer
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

Code, code comments, docs, changelog entries and product text that land in the repo follow the repo's own style and
are written for their own readers. A spec is the one exception: the person reads it, so these rules hold for it.
These rules are all you need. Don't load a skill for them.
Don't call a tool to check your text.
