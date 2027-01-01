# A restart that installs ends the TypeScript language servers first

Before an install moves `node_modules` aside on Windows, the restart helper now ends every TypeScript language server on
the computer and logs each one. A server watches folders inside the `node_modules` of each project it has read, and
Windows won't rename a folder while a handle inside it is open. A move that still fails names what may hold the folder,
in the log and in the failure's output, before the move's own line.

## Detail
- **Found on 2027-01-01.** The update onto `34bbc719` (Agent SDK 0.3.358) failed twice at the install, with EPERM on
  the rename of `node_modules`. A script that listed the processes in a loop through the second failure saw none with
  its exe, a module or its command line in `node_modules`. The holder was the TypeScript language server of a Claude Code terminal session
  (`typescript-language-server` with its `tsserver.js` and `typingsInstaller.js`), which had run since the day before.
  With it ended, the same restart moved the folders and installed. The last install before, on 2026-12-24, ran before that
  server started. A test now reproduces the failure with one `fs.watch` on a folder inside `node_modules`.
- **What counts as a server:** `LANGUAGE_SERVERS` in `scripts/restart-hive.mjs`, matched on the command line:
  typescript-language-server, vtsls, `tsserver.js`, `typingsInstaller.js`, and `tsgo` or `tsc` with `--lsp`. Not the
  typecheck's `tsc --noEmit`, the hive's tsx or its Claude Code processes. One `taskkill /F` ends them all, and the
  helper waits up to 5 s for them to end. An editor or Claude Code starts its server again when it next needs it. A
  Claude Code session did so on its next edit.
- **Chosen by the person over two other ways:** naming the servers in the failure so they end them and press Restart
  again, and asking on the Restart panel before the hand-off. Both leave a second press, and a Claude Code session's
  server can't be closed without closing the session.
- **The helper's one rule on processes changes:** it used to end only the old hive's pid and what it started itself.
  Its header says the new rule.
- **A move that fails ends the servers once more and tries again,** once, before it names what holds the folder. VS
  Code starts its TypeScript server again as soon as it ends, and the new one can open watches in `node_modules` before
  every folder has moved, such as while an earlier restart's `node_modules-prev` is removed.
- **Only on Windows, and only before an install.** A plain restart moves no `node_modules`, and elsewhere a folder
  moves while a handle inside it is open.
- **The holder finder** looks for a process that runs from the folder, names it in its command line, is a TypeScript
  language server, or, for node, has loaded a module from it. It can't see a plain open handle or folder watch, so when
  it finds none it says that a program, such as an editor's file watcher, can still hold a folder open.
- **Strings reach PowerShell single-quoted,** in a base64 `-EncodedCommand`, with every quote it ends a string at
  doubled: `'` and the curly quotes U+2018 to U+201B. Doubling `'` alone let a folder named with `’` end the string
  early. A Windows test runs such a folder through PowerShell and gets it back whole.
- **The flow tests' shared fake** (`fakeDeps` in `src/restart/helper.test.ts`) gets a fake ender and holder finder that
  do nothing, by the person's choice, so the tests never end a real server. The real ones are tested on Windows only
  through patterns that match nothing but the test's own node.
- **Takes effect from the restart after this one:** the hive runs the helper of the commit it runs, and this change
  has no lockfile change, so its own restart installs nothing.
