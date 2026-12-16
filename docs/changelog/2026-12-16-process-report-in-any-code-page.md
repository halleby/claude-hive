# Windows process report parses in Constrained Language Mode

Both PowerShell scripts in `preview/windowsProcesses.ts` now write ASCII-only JSON: every character above U+007F goes
out as a `\uXXXX` escape. The cause of the failing Constrained Language Mode test was the code page, not parallel
runs. That mode refuses `[Console]::OutputEncoding`, so PowerShell wrote in code page 850, which turned a command
line's “ ” into a bare `"` and broke the JSON. A process with curly quotes in its command line ran at that time. On a
PC whose PowerShell runs in that mode, the sweep had no process list at all; now it has one.

## Detail
- **The UTF-8 line is gone from both scripts.** `2026-12-02-windows-listeners-by-working-folder` set
  `[Console]::OutputEncoding` to UTF-8 so a folder's `ø` came through. With ASCII output it does nothing in full mode,
  and Constrained Language Mode refuses it, so one mechanism now holds in both modes.
- **The escape is one snippet, `ASCII_JSON`,** that ends both scripts. It uses only `[regex]::Matches`,
  `[string].Replace`, `[int][char]` and `-f`, which Constrained Language Mode allows. It replaces each character once,
  keyed by its `[int]` code: a hashtable's string keys ignore case, so `Ø` and `ø` would share one. On a 226 KB string
  with 4,000 non-ASCII characters, one `Replace` per match took 1.1 s, once per character 0.12 s. A character outside
  the Basic Multilingual Plane goes out as two escapes, and `JSON.parse` joins them. It is written with `String.raw`:
  in a plain template literal `\u{0:x4}` is a syntax error and `\x00` a NUL.
- **The plain fallback call stays on `-Command`.** The snippet holds no double quote, so Node's argument quoting
  passes it unchanged. `PLAIN_SCRIPT` is exported for its test only.
- **Rejected:** fixing only the test (no such process, or a retry), since the sweep really had no list in that mode;
  `cmd /c chcp 65001 && powershell …`, since the encoded combined script is 9,976 characters and cmd's command line
  holds 8,191; base64 of the UTF-8 bytes, since Constrained Language Mode refuses `[Convert]` and
  `[System.Text.Encoding]`; a temp file written with `Set-Content -Encoding UTF8`, which works in that mode but adds a
  file to create, read and delete; `[regex]::Replace` with a script block, whose output didn't parse in that mode
  ("Bad Unicode escape").
- **Not verified:** a real system lockdown policy (WDAC or AppLocker). The tests set the language mode from inside
  the script. Folders stay null in Constrained Language Mode, since `Add-Type` stays refused there.
