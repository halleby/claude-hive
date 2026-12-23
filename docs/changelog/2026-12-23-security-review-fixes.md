# Secrets stay out of a card's commits, and a repo can't run its own git.exe

Setup copies a local file, such as `.env`, only when the card's branch ignores it too, and a checkpoint leaves out
every new file setup copied. On Windows the hive finds `git`, `node` and `npm` on PATH only, so a `git.exe` committed
to a repo never runs. Local data that can't go back keeps its copy, the start sweep keeps a folder with a working
`.git`, and no other page can draw the hive in a frame.

## Detail
- **`.env` on main.** `copyLocalFiles` asked only your checkout's `.gitignore`. A line you hadn't committed yet let the
  copy through, the worktree didn't ignore the file, and Build's `git add -A` committed it. Both the copy
  (`localFiles.ts`) and `commitAll` guard it now, since a card can change `.gitignore` itself.
- **A refused copy says why:** "git-ignored in your checkout, but not on the card's branch: put its .gitignore line on
  main first". The setup session reads it, and the app may then miss the file.
- **`NoDefaultCurrentDirectoryInExePath`** (`plainNames.ts`) reaches everything the hive starts. A `package.json`
  script that runs a `.bat` beside it by its bare name needs `.\` in front. Claude Code sets the same variable for its
  own commands, so a command setup checked already ran that way.
- **Output lines** go through one `LineSplitter` (`lines.ts`), which holds 64 KB of an unfinished line at most. A
  command that never ended a line made the hive hold and reread all of it. A progress bar shows its last state only.
- **The Meshnet listener** hands its connections to two servers that never listen themselves, so Node never started
  the check that ends half-sent requests. `listening` is emitted on both by hand. 128 connections at most.
- **A page that stops reading** its event stream is cut at 8 MB unread, and connects again.
- **`worktreeStatus` throws** when git fails. An empty answer read as "nothing uncommitted" and let a landing go on.
- `cross-spawn` 7.1.2 and `hono` 4.13.28 replace versions with published advisories, one of them critical on Windows.
- Not changed: ending a process by its id alone, in the restart helper and as the tree ender's roots. Node holds the
  handle of a child it started, so Windows can't give its id away, and the helper polls the old hive's id.
- Not covered: a full Content-Security-Policy for the page, only `frame-ancestors`.
