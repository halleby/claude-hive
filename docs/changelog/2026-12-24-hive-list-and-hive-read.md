# /hive:list and /hive:read in every box you write in

Point any session at the project's other cards: `/hive:list` asks it to list them, `/hive:read` to read one. After
`/hive:read` a list offers the cards, newest first, and a pick writes the card's id. In an idea, the product owner
reads those cards before the brief. The product owner, designer, spec writer, planner, developer and reviewer got
the project chat's `list_cards` and `read_card` for it. Ports Martin's `b0036d9`, `21c2634`, `1022db1` and the rest of
`47fd72c`, and fills the list `command-list-with-slash` left empty.

## Detail
- **They're words, never commands.** They can join a running turn, carry images and answer a talked-over question. The
  runner puts one line before a message that starts with either, since Claude Code would read `/hive:read` as a command
  it doesn't have. The stored message stays as you typed it.
- **The tools only read,** and only the card's own project. They work after Park and are refused once the card is deleted.
  A read of a long spec starts the summary session a project chat's does.
- **No tools for** the blind spec reviewer, which must read the spec cold, or for the tester, seeder, setup, verifier
  and committer, which your words never reach.
- **Different from Martin's:** the list is as wide as its box, and a row has two lines at every width. His grows past the
  box to 640px on a wide window, by a room and a shift measured in code. Two lines show a long title without that. Ctrl+Enter
  sends with the list open and Enter picks on a phone, as with the other two lists. A Dropped card is dated by its drop.
- **`CardRow.createdAt`** is new to the code, not to the database: it reads the column every card has had.
- Not in Narrow the scope, a question's one-line own words or titles, which have no `/` list.
- Known gaps: a pick writes over the whole word the cursor is in. The card's id shows in the text, not its title. A live
  session following either word was not checked, only the fake runner.
