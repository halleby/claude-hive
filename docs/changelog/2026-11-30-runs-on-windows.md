# The hive runs on Windows

A card now goes from Ideas to Done on Windows 11: worktree, Refine, Mockup, Spec with its review, Plan, Build, Check,
Try it with the hive running the app, a Send back that came round as an amendment, and Land on main in a project with
no remote. Commands the hive runs itself go through Git for Windows' `sh.exe`, the shell Claude Code's own Bash tool
uses, and a process tree is ended with `taskkill`. Port checks read `netstat`. A spec's path is always written with `/`.

## Detail
- **Install:** `npm ci` fails on a Windows machine without Visual Studio's C++ tools, because npm runs `node-gyp
  rebuild` for `better-sqlite3`, whose package has a `binding.gyp` and no install script. `npm ci --ignore-scripts`
  works: the package ships `prebuilds/win32-x64.node`, which loads as it is. Then run `node
  node_modules/esbuild/install.js`, the one install script that is skipped. The root `CLAUDE.md` says so, under
  Windows, so a card's setup session installs that way. The install itself isn't fixed: a root `.npmrc` can't switch
  scripts off for one package.
- **No gentle stop on Windows.** `killTree` ends the tree at once for SIGTERM and SIGKILL alike: `taskkill` without
  `/F` only posts a close message, which a console process never sees. An app that saves on exit loses that.
- **`taskkill /T` from the shell alone leaves the app running** when the command goes through a script (`npm run dev`,
  `./run.sh`, anything with a `#!` line): Git Bash drops the processes in between, so the app's parent id points at
  nothing and `/T` never reaches it. Stop then said Stopped with the port still taken, and a test run past its time
  limit never came back, its output pipe held open. So `spawnShell` sets `HIVE_TREE=<uuid>` in each command's
  environment, and `killTree` first asks sh.exe which Git Bash processes carry it (`/proc/<pid>/environ`) and ends
  those trees too. The scan costs about 20 ms per Git Bash process on the machine, so Stop takes up to a second
  longer. Rejected reading Git Bash's `ps` for the shell's process group: after an `exec` its WINPID no longer
  matches the process the hive started. Rejected one `grep` over every `environ`: reading the environment of a
  leftover program whose Git Bash parent has ended hangs up the reader, so one leftover made every later scan find
  nothing; each process is read in a job of its own. A program that isn't a Git Bash one and whose parent has ended
  is still missed, and `runToEnd` no longer waits for one: 10 s after the kill it answers "ran longer" anyway. No
  test covers this; it was run by hand on Windows 11 against `npm run dev`, `./run.sh`, `exec node` and a shell that
  had already ended.
- **An ended shell's id is never given to `taskkill`:** Windows hands ids out again, and Ship's time limit can fire
  after the shell has gone while its tests still hold the pipe.
- **`netstat` is read without its State column,** which Windows writes in its own language (`ABHÖREN`). A listener is
  the TCP line with no other end, `0.0.0.0:0` or `[::]:0`.
- **The process list is read as UTF-8** and with each process's start time. Without the first, a worktree path with
  `ø` in it never matched; the second stops the climb at a "parent" that started after its child, an id given out
  again. The worktree is matched as a whole folder name, also as Git Bash writes it (`/c/...`).
- **Known gap, leftover app after the hive is killed:** an app the hive started with a command that names no path
  (`PORT=5200 exec node src/server.js`) isn't recognised as the worktree's by the sweep, so if the hive ends without
  its exit handler (Task Manager, a closed terminal), the leftover keeps the port and the next start fails on it.
- **"Inside the worktree" is read from command lines on Windows,** since Windows doesn't say what a process's working
  folder is. A listener counts as the card's when it, or a process above it, names the worktree in its command line or
  runs a program from inside it. One that names no path (`python -m http.server`) is left running. Rejected stopping
  whatever listens on the card's ports: another program may have taken the port, and the person's own copy must
  never be the one stopped.
- **Rejected `shell: true`** for the hive's own commands: it means `cmd.exe`, and a setup session writes and checks its
  start and test commands in Git Bash (`PORT=5200 exec node src/server.js`).
- **Still macOS only:** notifications (`terminal-notifier`) and their sounds (`afplay`). On Windows Settings says a
  notification can't reach you, and nothing is sent.
- **Tests on Windows:** 40 of 1,827 failed before this change. Most are the tests' own assumptions: symlinks need a
  privilege, temp folders can't be removed while a handle is open (`EPERM`), `core.autocrlf` turns `\n` into `\r\n`
  in throwaway repos, file modes, and expected messages built with `/`. `apps.test.ts` and `ports.test.ts` look for
  listeners with `lsof` themselves. `ports.windows.test.ts` covers the Windows side as pure functions on every
  platform.
- **A gap this run met that isn't about Windows:** in a new, empty project the worktree's setup runs before there is an
  app, finds no start or test command, and isn't run again after Build. Try it then has no app and Ship would run no
  tests; `POST /api/cards/:id/setup` by hand fixed both.
- **Docs not changed here:** `ARCHITECTURE.md` still says the backend runs on your Mac, that ports are read with
  `lsof`, and that each app is a process group.
