# Stop stray listeners on Windows by their working folder

When a card leaves Build, Check or Try it, and at the hive's other sweeps, the hive stops whatever listens on the
card's ports from inside its worktree. On macOS it reads each listener's working folder with `lsof`. Windows has no
`lsof`, so since 2026-11-30 the Windows sweep has guessed from the command line and the parent processes
(`windowsStartedInside` in `packages/backend/src/preview/ports.ts`). That guess misses a listener whose command line
names no path and whose parents have ended, such as `node dist/server.js` or `python -m http.server`. That is how the
Restyle test hive on 5210 kept its port, and why `ports.test.ts` skips its stop test on Windows. With this change, the
Windows sweep reads each listener's real working folder from the process itself. PowerShell compiles a small C#
reader at runtime and reads the folder from the process's memory. A listener whose folder is inside the worktree is
stopped. Today's command-line match still applies, so nothing it stops today is left running.

## Outcome

**What you get:**

- On Windows, a dev server or test hive that a session started inside a card's worktree is stopped at every sweep,
  even when its command line names no path and its parents have ended.
- An app left running when the hive was killed no longer keeps its port. The startup sweep stops it, and Try it can
  start the app again. This closes the 2026-11-30 "leftover app after the hive is killed" gap.
- Your own copy, and any other program on the card's ports, are still left alone. Nothing changes on macOS.
- The backend suite's "stops a listener started inside the worktree, and leaves one started elsewhere alone" test runs
  on Windows, unchanged, and passes.

**How to verify:**

- Run the backend tests on Windows. That test runs with no skip and passes, and the rest of the suite still passes.
- Take a card in Try it. In Git Bash, `cd` into its worktree, start `python -m http.server <a card port its app
  doesn't use> &` and close the terminal. Then press Accept, or Send back with a bug. Try it's notes, reached from the
  lane strip, say "Stopped what was running on <port>.", and nothing answers on that port any more.
- Do the same from a folder outside the worktree, on another of the card's ports. After the Accept or Send back it
  still answers.
- From a folder outside the worktree, start a listener on a card port whose command line names the worktree
  (`node <worktree>\listen.js`). Under the second Open question's default, the next sweep stops it, as today's
  command-line match does.
- Kill the hive from Task Manager while a Try it card's app runs, then start the hive. The card's app comes up
  Running, instead of failing because its port is taken.

## Key decisions

- **Read the folder from the process's own memory, through PowerShell and C# compiled at runtime** (new). The C#
  snippet uses `Add-Type` to read `CurrentDirectory` from the process's PEB. That is the same fact `lsof` gives on
  macOS, and it is how `psutil` reads `cwd()` on Windows. No native module or helper `.exe` ships with the hive.
- **One PowerShell call per sweep, and none when nothing listens** (extends). Today's process list read
  (`windowsProcesses`) becomes one script. It takes the listeners' ids and returns the process list and each
  listener's folder together. Today the process list is read on every sweep, even when nothing listens. After this
  change, a sweep that finds no listener starts no PowerShell at all.
- **The script is passed as `-EncodedCommand`** (new). The C# needs double quotes, which Node's argument quoting and
  `powershell.exe`'s own command-line parsing don't pass through reliably. Base64 of UTF-16LE text passes through
  unchanged. The listener ids are put into the script text, and they are integers only.
- **The folder or today's match: either one stops the listener** (extends). A listener whose folder is inside the
  worktree is stopped. If the folder is elsewhere, or can't be read, `windowsStartedInside` decides as it does today.
  So nothing that is stopped today stops being stopped. Your own copy and another program are still left alone,
  because their folder is elsewhere and their command lines don't name the worktree. On macOS the folder alone
  decides, as before.
- **The folder is compared as on macOS, but without case** (extends). Both sides go through `realpath`, which expands
  8.3 short names and junctions. The trailing `\` that Windows keeps on a working folder is dropped. The listener
  counts as inside when its folder equals the worktree or starts with the worktree followed by `\`, compared without
  case, as NTFS compares names.
- **A reader that can't run gives today's behaviour, and says why in the log** (new). The C# is compiled and called
  inside a `try`. If PowerShell runs in Constrained Language Mode, if a policy refuses `Add-Type`, or if the
  PowerShell is a 32-bit one, the script still returns the process list, with no folders and the reason the reader
  didn't run, and today's match applies. If the whole combined call fails (antivirus refuses the script text, the
  spawn fails, or its output can't be parsed), the hive runs today's plain process-list call, so the command-line
  match still applies. Either way the reason goes to the hive's log once per start. Only when the plain call fails
  too is nothing stopped, as today.
- **Nothing outside the Windows branch of `stopListeners` changes** (reuses). These stay as they are:
  - the `PortService` interface, and `lsofPorts`, whose name stays because `ports.test.ts` imports it and must run
    unchanged;
  - every call site: the lane exits, Try it's sweep before the app starts, landing, Delete and the startup sweep;
  - `taskkill /T /F`;
  - the macOS path.
- **netstat is read once per sweep** (extends). Today the Windows path reads `netstat` twice for each port. On this
  machine that took about 0.5 s a port, so 5 s for a card's 10 ports. The sweep now reads it once and looks up every
  port in that output. See Open questions.

## Goals

- Stop the stray listeners that today's Windows match misses: a working folder inside the worktree, no path in the
  command line, and parents that have ended.
- Keep every listener that today's match stops, and every one it leaves alone, except where its folder is inside the
  worktree.
- Unskip the stop test in `ports.test.ts` on Windows, with no other change to the test.

## Non-goals

- Listeners on ports outside the card's 10.
- A gentle stop on Windows. It stays `taskkill /T /F`.
- Cards landed by hand, which the hive never swept as they left a lane.
- Tagging sessions' environments to find their processes.
- Other Windows gaps: notifications, and the symlink and file-mode test skips.
- `assign`'s per-port `listeners()` reads, when a card gets its ports.

## Design

### Today

`lsofPorts.stopListeners` resolves the worktree with `realpath`. On Windows it then reads every process through
`Get-CimInstance Win32_Process` (`windowsProcesses`), and runs `netstat -ano` for TCP and for TCPv6 once for each
port. A listener whose own command line, or a parent's, names the worktree is stopped (`windowsStartedInside`). When
`ports.test.ts` starts its listener, the command line names no path and the parent is the vitest worker, so the
listener is never matched.

### The Windows sweep, after this change

1. **Listeners.** Read `netstat -ano -p TCP` and `-p TCPv6` once. `netstatListeners(stdout, port)` already parses one
   port from the combined output, so each of the sweep's ports is looked up there. Skip the hive's own pid, as today.
   If nothing listens, return `[]` at once.
2. **Processes and folders.** Run one `powershell -NoProfile -NonInteractive -EncodedCommand …` with the listener
   ids. It returns
   `{ processes: [...today's rows...], folders: { "<pid>": "C:\\…\\" | null }, reader: null | "<why it didn't run>" }`,
   as UTF-8 JSON, as today's call does.
3. **Decide.** For each listener, `realpath` the folder it returned. If `realpath` fails, use the folder as it was
   read. The listener is the card's when `folderInside(folder, inside)` is true, or else when
   `windowsStartedInside(pid, inside, processes)` is true. Both are pure functions over plain data, so
   `ports.windows.test.ts` covers them on every platform, as it covers the match today.
4. **Stop.** `taskkill /PID <pid> /T /F` for each listener, as today.

If the combined call fails as a whole (a non-zero exit, a refused script, output that isn't the JSON above), the
sweep runs today's plain `Get-CimInstance` call (today's `windowsProcesses`) and decides with no folders, so today's
match still applies. The hive writes why the reader didn't run to its log (`console.error`, as the hive's own `log`
does by default) once per start: "The Windows folder reader didn't run: <reason>. Listeners are matched by their
command line only." Only if the plain call fails too is nothing stopped, which is today's failure behaviour.

### The C# reader

The script and its C# live in a new module, `packages/backend/src/preview/windowsProcesses.ts`, as one string
constant. The backend runs from source through `tsx`, so no build step would copy a `.ps1` file next to it. The
script gets the process list first. Then, inside `try`, it runs `Add-Type` and reads each listener's folder. Any
failure leaves that listener's folder `null`.

For each pid, the reader does this:

1. `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ)`.
2. A 64-bit target:
   1. `NtQueryInformationProcess(ProcessBasicInformation)` gives the PEB address.
   2. `ProcessParameters` is at PEB `+0x20`.
   3. `CurrentDirectory.DosPath` is a `UNICODE_STRING` at `+0x38` in the parameters. Its buffer pointer is at `+8`.
3. A 32-bit target under WOW64 (`IsWow64Process`):
   1. `NtQueryInformationProcess(ProcessWow64Information)` gives the 32-bit PEB address.
   2. `ProcessParameters` is at `+0x10`.
   3. `CurrentDirectory` is at `+0x24`. Its buffer pointer is at `+4`.

   The build checks this branch against a real 32-bit listener. The 32-bit PowerShell that ships with every 64-bit
   Windows, `C:\Windows\SysWOW64\WindowsPowerShell\v1.0\powershell.exe`, opens a `TcpListener` on a card port from
   inside a folder, and the reader must return that folder.
4. A reader in 32-bit PowerShell (`IntPtr.Size != 8`) returns `null` for every pid.

These offsets have been stable since Windows XP. A process that is elevated, belongs to another user, is protected
(`lsass`) or has already ended can't be opened. Its folder is `null`, and today's match decides.

The prototype was run on Windows 11 on 2026-12-02 with Defender's real-time protection on. It read a node process's
folder correctly, as `C:\Users\…\Temp\hive-cwd-probe-…\` with a trailing `\`. For System and `lsass` it returned
null. The compile took about 0.35 s, and the whole PowerShell call about 1.8 s. Today's process list read alone took
about 2.3 s.

### Docs

- **ARCHITECTURE.md, Preview Service.** Extend the bullet "Besides those, when a card leaves Build, Check or Try it…"
  with how "from inside its worktree" is read. On macOS the hive reads the working folder with `lsof`. On Windows it
  reads the folder from the process through PowerShell's compiled C# reader. When a folder can't be read or is
  elsewhere, the command line and the parents still decide.
- **The comments in `ports.ts`.** Bring up to date the header comment and the doc comment of
  `windowsStartedInside`, which say that Windows can't tell a process's working folder.
- **A changelog entry, `windows-listeners-by-working-folder`.** It cites `2026-12-02-backend-suite-passes-on-windows`,
  where the skip was explained, and `2026-11-30-runs-on-windows`, whose known gap about a leftover app after the hive
  is killed this closes. Its Detail keeps:
  - the rejected alternatives below;
  - the union rule;
  - the cases that give today's behaviour (Constrained Language Mode, 32-bit PowerShell, elevated listeners, a
    refused or failed combined call), and the log line that says so;
  - what wasn't verified: a machine where an endpoint security product refuses `ReadProcessMemory` from PowerShell.

## Open questions

- **Q:** Read `netstat` once per sweep, as in Key decisions, or leave the per-port reads as they are? This cuts about
  4.5 s from a 10-port sweep on this machine, and the sweep runs before the next lane's work starts. **Default:** read
  it once. The new Windows path collects every listener before it reads folders anyway. Drop the Key decision and
  step 1's first sentence if not.
- **Q:** A listener whose folder can be read and is outside the worktree, but whose command line or a parent's names
  the worktree. Is it stopped? **Default:** yes, as today. Only a stray matches this, because your own copy doesn't
  name a card's worktree. The other choice is that the folder alone decides, as on macOS.

## Alternatives considered

- **A native Node addon, or a small helper `.exe`.** Rejected in Refine. It is a binary to build or ship, and this
  repo already has to work around `better-sqlite3`'s build on Windows.
- **WMI, `wmic` or Sysinternals `handle.exe`.** `Win32_Process` has no working folder, `wmic` has been removed from
  Windows, and `handle.exe` isn't on every machine.
- **The folder alone decides when it can be read**, as on macOS. Rejected as the default because a listener that
  today's match stops would then be left running (see Open questions).
- **Cache the compiled reader as a DLL** in the hive's data folder. Rejected: the compile costs about 0.35 s for each
  sweep that finds listeners, and a cached DLL could be stale or locked, which would be a new way to fail.
- **A failed combined call stops nothing, silently,** as the first draft had it. Rejected after the review: a refused
  script would also lose today's command-line match, with no hint why.
- **PowerShell 7 (`pwsh`).** It isn't on every Windows machine. Windows PowerShell 5.1, which the hive already calls,
  is.

## Implementation strategy

*Not part of the design. It is a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** All of it is on one code path: the Windows branch of `stopListeners`, the new
  `windowsProcesses.ts` script, its pure helpers in `ports.windows.test.ts`, the unskip, and two doc edits. Each step
  depends on the one before it. The C# reader has to be run and checked on a real Windows machine, which a subagent
  would have to set up all over again.
