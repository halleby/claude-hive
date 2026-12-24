# Commands in a list when you type /

Typing `/` in a card's reply box, a project chat, a question you talk over or Try it's feedback lists what you can run there,
wherever the `/` word stands. First come the hive's own buttons for that place, as `/hive:good`: a pick presses the
button and sends nothing. Then come Claude Code's own commands and your skills, where the session can take them: a pick
writes the name, and the message runs as a turn of its own. Ports Martin's `d568b13` and the list part of `47fd72c`.

## Detail
- **`HIVE_WORD_COMMANDS` in `shared/src/commands.ts` is the one place** to add a `/hive:` name the session reads as
  words, such as his `/hive:list` and `/hive:read`. It's empty: those two need tools the sessions don't have yet. An
  entry there shows in every box with a `/` list, writes itself into the message, and follows every rule for words.
- **Claude Code's commands show in Refine, Mockup, Spec and project chats only.** A Plan, Build or Check question, and
  an amendment's own turn, must end with a report, and a command's turn brings none: the server refuses one there with
  409. A box for a question you talk over shows only in those turns, on the card page and on Home, so it lists the
  hive's buttons alone.
- **A command never joins a running turn or another message.** It waits for the turn to end, then runs alone; words
  after it wait behind it. An open question stays open, since a command answers nothing.
- **It's refused where it would join a stored message:** while a retry waits for the plan's limit, while a restart
  waits, and before the session's first turn has run. Martin's appends it there, and it reaches Claude as words.
- **Refused by name:** `/clear`, `/model`, `/resume`, `/continue`, `/exit`, `/quit`, `/login`, `/logout`, `/config` and
  their aliases, which end or switch the session or change your settings. Terminal-only commands and those that last one
  process are left out of the list, not refused.
- **Run the step, Land on main, Accept & land on main and Discard them and land always ask first from the list,** also
  where the button goes ahead at once, and the question takes the focus out of the box. Martin's lands at Enter. Nothing
  undoes a landing or a step's run, and Enter in a text box is easier to press by accident than a button.
- **A picked mockup version isn't told before a command:** the line would make the command words. It goes with your
  next message of words.
- **A half-typed `/acc` alone in Try it isn't feedback,** so it doesn't grey Accept & land on main. Beside words, it does.
- **The list is read without a turn** (`initializationResult()`, in that folder, with no tools, hooks or MCP servers)
  and kept 60 s a folder. A read that fails or takes 15 s gives none, and the hive's entries still show.
- **Partway through a message nothing is highlighted** until ↑ or ↓, so Enter still sends; Tab picks the best match.
- **No list in** an idea's box, Narrow the scope, a question's one-line own words, or titles. Martin's idea boxes list
  only `/hive:list` and `/hive:read` (`21c2634`), so they get theirs with those two. His card list after `/hive:read`
  (`47fd72c`, `1022db1`) isn't here either.
- **Different from Martin's:** the box stays a `textbox`, Ctrl+Enter presses its button with the list open, and Enter
  picks on a phone, as with the @ list. Pause has a name. Left out: his phone dock's placing.
- Not checked: a real session running a command, the real list from Claude Code, and a real phone.
