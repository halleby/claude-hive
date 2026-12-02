# Windows stops stray listeners by their working folder

On Windows the sweep now reads each listener's working folder from the process itself, so a dev server or test hive
started inside a worktree is stopped even when its command line names no path and its parents have ended. That closes
`2026-11-30-runs-on-windows`'s "leftover app after the hive is killed" gap, and `ports.test.ts`'s stop test, skipped in
`2026-12-02-backend-suite-passes-on-windows`, runs on Windows unchanged.

## Detail
- **How it reads the folder:** one `powershell -NoProfile -NonInteractive -EncodedCommand` call per sweep, the script in
  `preview/windowsProcesses.ts`. It reads `Win32_Process` first, as before, then `Add-Type`s a C# reader that opens
  each listener with `PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ` and reads `CurrentDirectory.DosPath` from
  its PEB: `+0x20` / `+0x38` / buffer at `+8` for a 64-bit process, the WOW64 PEB's `+0x10` / `+0x24` / buffer at
  `+4` for a 32-bit one. Windows keeps a trailing `\` on the folder; it's dropped when compared.
- **The union rule:** a listener is the card's when its folder (through `realpath`) is the worktree or inside it,
  compared without case and with `/` read as `\`, or else when `windowsStartedInside` finds the worktree in its command
  line or a parent's, as before. So nothing the command-line match stopped is left running, and a listener whose
  folder is elsewhere but whose command line names the worktree is still stopped (the spec's second open question).
  On macOS the folder alone decides, as before.
- **netstat is read once per sweep,** TCP and TCPv6, and each port looked up in that output; before, it was read twice
  for each port, about 5 s for a card's 10. A sweep that finds no listener starts no PowerShell at all (77 ms by hand).
  `listeners()` and `assign`'s per-port reads are unchanged.
- **Cases that give the old behaviour** (the command-line match alone): Constrained Language Mode (`Add-Type` is
  refused; the script still returns the list), a 32-bit PowerShell (`IntPtr.Size != 8`), a listener that is elevated,
  another user's, protected or gone (its folder is null), and a combined call that fails as a whole (it won't start,
  exits other than 0, antivirus refuses the script, its output isn't the report), after which today's plain
  `Get-CimInstance` call runs. The first of these in a start logs, once: "The Windows folder reader didn't run:
  <reason>. Listeners are matched by their command line only." Only when the plain call fails too is nothing stopped.
- **Constraints that bind the script:** the result is a plain hashtable, since Constrained Language Mode refuses
  `[pscustomobject]` and the whole call failed with it; `-Depth 4` keeps `CreationDate` as `/Date(<ms>)/`; and the C#
  must compile without a warning, since `Add-Type` refuses code that has one (CS0162 was refused by hand), which would
  turn the reader off everywhere. The Windows-only reader test in `windowsProcesses.test.ts` catches that.
- **Rejected:** a native Node addon or a helper `.exe` (a binary to build or ship, on a repo that already works around
  `better-sqlite3`'s build); WMI, `wmic` or Sysinternals `handle.exe` (`Win32_Process` has no working folder, `wmic` is
  gone from Windows, `handle.exe` isn't on every machine); the folder alone deciding when it can be read (a listener
  the old match stopped would be left running); caching the compiled reader as a DLL (the compile is about 0.35 s, and
  a cached DLL could be stale or locked); a failed combined call stopping nothing, silently (a refused script would
  also lose the command-line match, with no hint why); PowerShell 7 (`pwsh`), which isn't on every Windows machine.
- **Checked by hand on Windows 11:** a 64-bit node process's folder and a 32-bit PowerShell listener's (WOW64 branch
  alone, with the 64-bit branch switched off) came back, `ø` intact; System gave null; the whole call took 0.6 to 0.9 s.
  A sweep over three listeners stopped the one started inside a folder with its Git Bash parent ended and the one whose
  command line named the folder, and left the one started outside running.
- **Not verified:** a machine whose endpoint security refuses `ReadProcessMemory` from PowerShell (the folder would be
  null and the command-line match would decide, but the log says nothing then, since the reader did run); the
  hive-level How-to-verify bullets (Try it's notes after Accept, killing the hive from Task Manager), left to Check; and
  any run on macOS, whose branch of `stopListeners` is unchanged.
