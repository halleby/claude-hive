# The repo's files in a list when you type @

Typing `@` in a box where you write to a session or an idea lists the repo's files and folders that match, best first.
A file pick writes its path in backticks, so the session reads the file itself; a folder pick goes into the folder.
The list never names a file git ignores, such as an ignored `.env`. It searches the card's worktree, a project chat's
checkout, or the project's main for an idea. Ports Martin's `9ce2cda`.

## Detail
- **What git ignores decides, nothing else.** A tracked `.env`, or an untracked one the repo's `.gitignore` doesn't name,
  is listed, by its name only: no route reads a file's content. An idea's list, from main, holds committed files only.
- **The query never becomes a path.** `searchFiles` matches it in memory against git's own list, so `../` and `C:\` match
  nothing. Git's paths use `/` on Windows too; a typed `\` counts as `/`.
- **The path goes without @:** Claude Code attaches a whole file to a message that names it as `@path`. An @ word you
  leave unpicked goes as typed.
- **A folder with a space in its path** is written in backticks as a file is. As `@My Docs/` the @ word would end at the
  space, so the list couldn't go on into it.
- **Two `ls-files` runs, merged:** git refuses `--format` with `--others`, and only the mode (160000) shows a submodule,
  which is listed as a folder. A run that fails gives an empty list, and the box is a plain box.
- **Lists are kept 10 s** per folder, with one git run at a time, since each keystroke asks.
- **The list follows the pointer's moves, not its hover:** Chrome sends `mouseenter` when the log scrolls the list under
  a resting mouse, which took the highlight off the best match.
- **New idea's box keeps its wrapper before a project is chosen** (`source: null`), so choosing one doesn't mount the box
  again and lose its focus.
- **Different from Martin's:** the box stays a `textbox` for screen readers, not a `combobox`, so no test that finds it
  by role changed. Ctrl+Enter still presses the box's button while the list is open. Enter picks on a phone too, since
  Enter sends there in this hive. The box for a question you talk over lists under itself everywhere, also on Home. Narrow the scope's box
  has the list too. Left out: his phone dock's placing and his handling of the iPhone's keyboard; the page shrinks above
  the keyboard here.
- **No list in** a question's one-line own words, a title, Waits for's search and the Rulebook editor.
- Not checked: a real session reading a picked file, and a real phone.
