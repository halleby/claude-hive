# Usage read time limit is 2 minutes

A `/usage` read may now take 2 minutes before it fails. With 30 s, reads on Windows often timed out, and the header
said "Usage unavailable". This revisits the 30 s limit in `docs/specs/2026-11-29-usage-status.md`. That spec measured
4–7 s on a Mac.

## Detail
- Measured on Windows 11 on 2026-12-07, Agent SDK 0.3.332, with the hive running: 8, 15, 20, 20, 25, 27 and 53 s per
  read. The read was in the timeout in 3 of 7 tries at 30 s.
- Cause, from Claude Code's debug log (`debugFile`): `/usage` is a local command and starts no model turn. Claude Code's
  `[startupWorkGate]` waits for a turn, and opens only on `fallback_timeout` after about 11 s. Then plugin start-up and
  the `/usage` work run. That last part took 1–13 s, and grows with load on the PC. The SDK has no option for the gate.
- Rejected: show the last good numbers in the header while a read fails. That changes the look, so it is not part of
  this fix.
- Not changed: the retry after a failure (30 s, then the 5-minute tick). A retry can now stand at "Trying again…" for up
  to 2 minutes.
- Verification did not cover a read that hangs for the whole 2 minutes.
