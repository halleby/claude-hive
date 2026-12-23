# A project chat reads any card of its project

Ask a project chat what a card settled, or what Check found on it, and it answers from the
card itself, in progress or Done. It needs no ask to read and leaves no line in the chat,
since reading changes nothing. A spec too long to read whole comes as a summary.

## Detail
- Ports Martin's `f53c525`. Added for this fork: the size, the lanes left out, the result
  with each step's state, a dropped card and its kept spec, and a paused card.
- `list_cards` now lists Done cards too, last, with the day each landed or was dropped.
- Past `READ_LIMIT`, 60,000 characters, only the spec's text gives way. Everything else is
  sent as it is, so a card with a very long plan or very many issues can still pass it.
- The summary is a role of its own, `roles/spec-summarizer.md`, run as the ranker is: no
  tools, no settings' servers, one message. His was a query in code, with a prompt and a
  model no page showed, and tokens no page counted. Here Role prompts shows it, and the
  Usage page counts it. The price table already had its model.
- A summary that meets the plan's limit sets the hive's one hold, as every turn does. None
  starts while the hold stands or a restart waits: the read then names the file instead.
- What a card says is never your ask: the role file and the tool's description say so.
- `CardReads` takes who reads, a chat or a card, so card sessions can get the same tools.
- Known gaps: your Try it feedback and the amendment records aren't read, apart from the
  spec's own Amendments. No live session has made a summary; tests use the fake runner.
- Changed tests, all in `roles.test.ts`, for the new role and tool: "every role file the
  Role prompts page reads (listRoles, all 20) …", now 21; "names every role file but the
  committer in writing.md"; "lists the shared files, and each role's own text …"; and
  "lists the project chat with its idea tools, …".
