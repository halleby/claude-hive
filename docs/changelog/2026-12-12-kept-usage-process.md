# Usage reads from one kept Claude Code process

The hive keeps one Claude Code process for usage (`usage/usageProcess.ts`). Frequent reads use the SDK's usage request
without the transcript scan, and answer in under a second. A full `/usage` read runs at start and every 15 minutes, for
the colours and the tips. While a read fails, the header greys its last numbers instead of saying "Usage unavailable".
This revisits `2026-11-29-usage-meter`, which rejected the usage request, and `2026-12-07-usage-read-time-limit`, whose
2 minutes covered a start-up on every read.

## Detail

- **Probe figures** (2026-12-12 and 2026-12-13, Agent SDK 0.3.332, Windows, cards running): a fresh process's first
  quick read took 4.0 s and 9.0 s. Seven quick reads during a 44 s `/usage` scan in the same process took 10–122 ms.
  Later quick reads took 9–397 ms. A full `/usage` read in the kept process took 44 s and 8.7 s. The smoke run of the
  real service: first quick read 1.8 s, full read 8.7 s, a restart after a kill, 5 refreshes under 0.1 s each.
- **Gate:** a quick read doesn't wait for a full read's scan, so the spec's fallback (a short-lived process per full
  read) wasn't needed. Both reads share the kept process.
- **Rounding:** `utilization` came as whole numbers equal to `/usage`'s `percent` (10 and 10, 6 and 6), with the same
  `resets_at`. `utilization_precise` sits beside them (9.8, 5.1): the server rounds up. `Math.round` keeps the whole
  numbers as they are.
- **Stored answer, and the wait for the snapshot.** Claude Code answers from `.claude.json`'s `cachedUsageUtilization`
  while it is under 60 s old, and writes a new one only when the old one is 60 s old or more. It writes it 44 ms to
  1.2 s after it answers. Read at once, a fresh answer would count as stored whenever the last fetch was over 2 minutes
  ago. So `SdkUsageSource` reads a snapshot that looks old again, every 100 ms for up to 3 s (`SNAPSHOT_SETTLE_MS`),
  inside the read's 15 s.
- **How the stored answer was checked:** a second probe process with `HTTPS_PROXY=http://127.0.0.1:9` in its own `env`,
  asked once the snapshot was over 60 s old. It answered in 76 ms with the snapshot's figures, and `fetchedAtMs` stayed
  72 s old for 10 s after. The PC's network was never turned off: the hive's cards run on it.
- **A stored answer with no plan limits never fails a read.** A snapshot left from another sign-in would otherwise fail
  every read of an API-key login.
- **Rejected: the quick answer's own `limits` rows.** The usage request's answer carries the server's `limits` rows,
  with `severity`, but the SDK's type doesn't declare them, so a rename would pass the type check. The colours come from
  the full read, as the spec says.
- **The 7 `SdkUsageSource.read()` tests** in `sdkUsage.test.ts` now call `readFull()`, with the same assertions: the
  person chose this on 2026-12-13. Their timeout constant is `FULL_TIMEOUT_MESSAGE`.
- **Order of the windows:** the full read's matched rows in its order, then the other quick windows in their own order,
  then the rows only the full read had.
- **A sign-in key the process couldn't read at start** (a `.claude.json` mid-write) is taken from the next readable
  read, with no restart.
- **Not covered:** a real network outage (the dead proxy stood in for it), a sign-in change on a real account, and a
  process that hangs instead of exiting. The young-process rule, the deadlines and the sign-in restarts were checked
  with a fake `query()` and a fake spawn; the exit restart also with one real kill.
