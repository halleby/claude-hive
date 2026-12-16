# Constrained Language Mode output that parses

The Windows process reader (`packages/backend/src/preview/windowsProcesses.ts`) writes its report as JSON on stdout.
In Constrained Language Mode, PowerShell refuses the scripts' `[Console]::OutputEncoding = UTF8` line and writes in
the console's code page, 850 on this PC. Windows then turns “ and ” into a bare `"`, which breaks the JSON, and `ø`
reaches Node as a byte that isn't UTF-8. Parallel runs were not the cause: a process with curly quotes in its command
line ran on the PC at that time. The fix makes both scripts write ASCII-only JSON: every character above U+007F goes
out as a `\uXXXX` escape, which reads the same in every code page, and `JSON.parse` turns it back.

## Outcome

**What you get:**

- The process report parses in Constrained Language Mode, whatever characters a command line holds. The listener
  sweep gets its process list on a PC whose PowerShell runs in that mode.
- Command lines and folders keep their characters (“ ”, `ø`, an emoji) in both language modes, not `?` or a bare `"`.
- "still lists the processes in Constrained Language Mode" no longer fails while such a process runs.

**How to verify:**

- On Windows, run `npx vitest run src/preview/windowsProcesses.test.ts` in `packages/backend`. All four tests pass.
  The new test starts its own process with “ ” and `ø` in its command line.
- Run the new test against today's scripts: it fails, because the output doesn't parse.
- `npm test` and `npm run typecheck` in `packages/backend` pass on Windows. "reads a 64-bit node process's working
  folder" still passes, so the full-language call still reads folders.

## The result

- **What:** A PowerShell process report that parses in Constrained Language Mode, and a test that proves it.
- **Goes to:** `packages/backend/src/preview/windowsProcesses.ts` and its test.
- **Steps outside the repo:** none.

## Key decisions

- **ASCII-only JSON** (new). Both scripts escape every non-ASCII character in `$json` before they write it. ASCII
  bytes are the same in every console code page, so the output no longer depends on the code page. The escape uses
  only `[regex]::Matches`, `[string].Replace`, `[int][char]` and `-f`, which Constrained Language Mode allows.
  Checked by hand in both modes.
- **The UTF-8 line goes** (diverges). `2026-12-02-windows-listeners-by-working-folder` set `[Console]::OutputEncoding`
  to UTF-8 so a folder's `ø` came through. With ASCII output that line does nothing in full mode, and Constrained
  Language Mode refuses it. Both scripts drop it, so one mechanism holds in both modes. A full-mode run without it
  read the folder `…\hive-sø-“q”\` intact.
- **One shared escape snippet** (new). One constant in `windowsProcesses.ts`, one line of statements joined by `; `,
  ends both scripts. It is written with `String.raw`: in a plain template literal `\u{0:x4}` is a syntax error and
  `\x00` becomes a NUL character.
- **Each character is replaced once** (new). The loop keeps the codes it has replaced in a hashtable keyed by the
  `[int]` code. A string key would not work: PowerShell's hashtable keys ignore case, so `Ø` and `ø` would share one.
  On a 226 KB string with 4,000 non-ASCII characters, one `Replace` per match took 1.1 s; once per character took
  0.12 s. Today's process list on this PC has 1 non-ASCII character.
- **The plain call stays on `-Command`** (reuses). `ports.windows.test.ts` asserts the fallback call's arguments with
  `-Command`, and its fake tells the two calls apart by `-EncodedCommand`. The snippet holds no double quote, so
  Node's argument quoting passes it unchanged. Checked by hand in both modes.
- **The parser stays as it is** (reuses). `parseProcessReport` and `processRows` already call `JSON.parse`, which
  reads `\uXXXX` escapes, surrogate pairs included.

## Non-goals

- The other flaky Windows tests in `docs/CLAUDE_TODO.md`: `apps.test.ts`, `ship.test.ts`, the `killTree` race.
- Folder reading in Constrained Language Mode. `Add-Type` stays refused there, and folders stay null.
- PowerShell 7 (`pwsh`) as the reader's shell.

## Design

### The snippet

With `$json` set to the `ConvertTo-Json` output, the snippet is:

```powershell
$done = @{}; foreach ($m in [regex]::Matches($json, '[^\x00-\x7F]')) { $code = [int][char]$m.Value; if (-not $done.ContainsKey($code)) { $done[$code] = $true; $json = $json.Replace($m.Value, ('\u{0:x4}' -f $code)) } }; $json
```

- A character outside the Basic Multilingual Plane is two UTF-16 code units. The regex matches each one, so it goes
  out as two escapes, and `JSON.parse` joins them.
- `[regex]::Replace` with a script block as its evaluator is not used: in Constrained Language Mode its output did not
  parse ("Bad Unicode escape").

### The two scripts

- **`PROCESS_SCRIPT`:** delete the `try { [Console]::OutputEncoding … } catch {}` line. The last line becomes
  `$json = @{ processes = …; folders = …; reader = … } | ConvertTo-Json -Compress -Depth 4`, followed by the snippet.
  Its doc comment says that the output is ASCII, and why, in place of the UTF-8 sentence.
- **`PLAIN_SCRIPT`:** becomes `$json = Get-CimInstance Win32_Process | Select-Object … | ConvertTo-Json -Compress; `
  followed by the snippet. It is exported, for the new test only.
- `makeProcessReader`, `encodeCommand`, the C# reader and the call arguments stay as they are.

### The new test

In `windowsProcesses.test.ts`, in the same `describe` as the existing Constrained Language Mode test, Windows only:

1. Start a node child with `say “hello” sø` in its command line, through the file's `started` helper.
2. Run the combined script with `$ExecutionContext.SessionState.LanguageMode = 'ConstrainedLanguage'` before it, as
   the existing test does. `parseProcessReport` gives a report, the child's `CommandLine` contains `say “hello” sø`,
   its folder is null, and `reader` is a string.
3. Run `PLAIN_SCRIPT` with the same mode line before it, through `-Command`, as `makeProcessReader` does. The output
   parses, and the child's row has the same `CommandLine`.

The existing tests stay as they are.

### Docs

- Delete the item "`windowsProcesses.test.ts`'s Constrained Language Mode test failed in two parallel runs" from
  `docs/CLAUDE_TODO.md`.
- Add `docs/changelog/2026-12-16-process-report-in-any-code-page.md`. Its lead names the cause. Its Detail cites
  `2026-12-02-windows-listeners-by-working-folder` for the dropped UTF-8 line and lists the rejected alternatives
  below. It also says what wasn't verified: a real system-lockdown policy (WDAC or AppLocker). The tests set the
  language mode from inside the script.

## Alternatives considered

- **Fix only the test** (no such process during the run, or a retry). The bug is real in Constrained Language Mode:
  the sweep gets no process list. Rejected.
- **`cmd /c chcp 65001 && powershell …`.** The encoded combined script is 9,976 characters, and cmd's command line
  holds 8,191. Rejected.
- **Base64 of the UTF-8 bytes.** Constrained Language Mode refuses `[Convert]` and `[System.Text.Encoding]`.
  Checked by hand. Rejected.
- **Write the JSON to a temp file with `Set-Content -Encoding UTF8`.** It works in that mode, but it adds a file to
  create, read and delete. The existing test reads stdout, so it would have to change. Rejected.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** One source file, one test and two doc edits, and the snippet above is settled. The
  work is transcription plus a Windows test run, with no design call left to interpret.
