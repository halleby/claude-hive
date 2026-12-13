# Usage reads that hang

The header often says "Usage unavailable", because a usage read gets no answer within 2 minutes. Today each read
starts a new Claude Code process and sends `/usage` into it. A measurement on 2026-12-12 found two slow parts: the
start-up of each process, and the transcript scan inside `/usage`. The hive now keeps one Claude Code process for
usage. Its frequent reads use the SDK's usage request without the scan, which answers in under 1 s. A full `/usage`
read runs every 15 minutes, for the colours and the tips. While a read fails, the header keeps its last numbers,
greyed.

## Outcome

**What you get:**

- The header shows numbers a few seconds after the hive starts, and they stay current while cards run.
- Refresh on the Usage page ends with numbers or a reason within 30 s.
- While a read fails, the header keeps the last numbers, greyed. Its tooltip gives the error, their age and the
  retry countdown. With no good read since the hive started, it says "Usage unavailable", on the phone too.
- The hive's log has one line per read, with its time and how it ended.

**How to verify:**

- Start the hive with cards running. The header shows numbers within 30 s. The log has one "Usage process started"
  line, then "Usage quick read: ok in …" lines, each under 15 s. Within 5 minutes it has "Usage full read: ok in …",
  and the Usage page shows its tips.
- Press Refresh on the Usage page 5 times over 10 minutes. Each press ends within 30 s with "Updated just now".
- End the usage process in Task Manager, by the pid in its "Usage process started" line. The next read logs "Usage
  process restarted: it exited", and the header shows numbers again.
- Turn the network off and wait for a read. The header keeps its numbers, greyed, and its tooltip names the error,
  "Last read at …" and "Tries again in …". Restart the hive with the network still off: the header says "Usage
  unavailable". At phone width the stacked meter does the same.

## The result

- **What:** The app: usage reads from one kept Claude Code process, and a header meter that greys its last numbers.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **One kept usage process** (new). A new `usage/usageProcess.ts` keeps one Claude Code process, with its input
  open, for the hive's life. Every usage read goes into it. Today each read starts and ends its own process.
- **The quick read uses the SDK's usage request** (diverges). The frequent reads call
  `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true })`. It skips the transcript scan and
  answered in 4–385 ms. This revisits `2026-11-29-usage-meter`, which rejected the request: it is experimental, and
  its type declares no `severity`. The real answer also carries the server's `rate_limits.limits` rows, with `severity`
  and `percent`, but the SDK's type doesn't declare them. The hive doesn't read those rows: a rename of them would pass
  the type check. The SDK is pinned to 0.3.332, so a rename of a declared field in a later SDK fails the type check.
- **The full read stays `/usage`, every 15 minutes** (extends). It brings the server's rows, with `severity` and
  labels, and the tips. The quick read's windows take their colour and label from it, so the hive still never grades
  a percentage itself. A full read lends for 30 minutes at most, and only to a window with the same reset time. The
  limit hold gets only the quick read's own windows.
- **A stored answer counts as failed** (new). Without the network, the usage request answers from the snapshot in
  `.claude.json` (`cachedUsageUtilization`), up to 1 hour old, and marks nothing. The hive reads that snapshot's
  `fetchedAtMs` beside each quick read, and an answer from a snapshot over 2 minutes old is a failed read. The field is
  undocumented.
- **Deadlines: 15 s for a quick read, 5 min for a full read** (extends). A missed deadline fails the read and restarts
  the process. This revisits `2026-12-07-usage-read-time-limit`, whose 2 minutes covered a start-up on every read.
- **A changed sign-in restarts the process** (new). Before each quick read the hive compares the account in
  `.claude.json` with the one at the process's start. A kept process might go on reading the old account.
- **The greyed meter reuses the Usage page's grey** (extends). `UsageMeter` draws the last numbers with `UsageBar`'s
  `stale` and muted text, as `.limits[data-stale]` does. A new `UsageInfo.windowsLive` says the numbers come from a read
  since the hive started.
- **`UsageSource` keeps `read()`** (extends). `read()` becomes the quick read, and `readFull?()` and `close?()` are new.
  Every test's `FakeUsageSource` works as it is, and a source without `readFull` has no full reads.

## Goals

- Usage reads that answer in seconds on this Windows PC, while cards run.
- A header that keeps useful numbers while reads fail.
- A record in the log of how each read went.

## Non-goals

- Reading the usage endpoint outside Claude Code: it is undocumented, and the hive would read the login token.
- Pacing the hive near the limit (CONCEPT.md, Open Question 5).
- A change to the Usage page's History, Busiest hours, or how its tips look.
- A change to `fixed-usage.json` on a test hive: fixed mode starts no usage process.
- A change to the limit hold's rules. It gets its windows from the quick read.

## Design

### What the measurement found

Measured on 2026-12-12 on this PC, with Agent SDK 0.3.332, while the hive ran cards. The probes used the options of
today's `SdkUsageSource`.

| Read | In a new process | In a kept process |
| --- | --- | --- |
| `/usage` as a message | 82 s, 121 s | 5.5, 19, 22, 24, 26, 148 s |
| Usage request, no scan | 3.7 s | 4 ms – 385 ms |
| Usage request, with the scan | – | 32 s |

- **Start-up:** Claude Code's debug log shows `[startupWorkGate] open (fallback_timeout) after 13994ms`. Then the
  plugin update for headless runs (`installPluginsForHeadless`), with `FORCE_AUTOUPDATE_PLUGINS` in your user
  settings. The first turn ran 76 s after that update began. A kept process pays this once.
- **The scan:** the usage request with the scan took 32 s, without it under 0.4 s. `/usage` runs the scan on every
  read ("What's contributing to your usage?"), so even a kept process needs 5–148 s for it. The scan reads every
  transcript of the last 7 days, and the hive writes many.
- **Answers:** every `/usage` in the kept process ended with `success` and a `usage_report`, and `accountInfo()`
  answered in 0 ms each time. The usage request answers before the process's first turn: the 3.7 s was in a process
  that had no message yet.

### The usage process

`UsageProcess` (`usage/usageProcess.ts`) holds one `query()` with an `InputQueue` that stays open. It uses today's
options: `cwd: tmpdir()`, `settingSources`, `disableAllHooks`, `strictMcpConfig`, `tools: []`, `persistSession: false`.
It adds one more: `spawnClaudeCodeProcess`, which starts the process with Node's `spawn` and keeps its `ChildProcess`.
That type fits the SDK's `SpawnedProcess`, and its `pid` is the only way to the pid: the SDK's `Query` has none in
0.3.332. It consumes the query's messages in one loop. A `result` ends the full read in flight; other messages go to
it too.

- **It starts** on the first read after `UsageService.start()`, never in fixed mode. The log says
  `Usage process started (pid 1234)`, with the pid from that `ChildProcess`.
- **It restarts** when the message loop ends or throws, when a read misses its deadline, or when the sign-in changed.
  The read in flight fails, the old process is closed with `close()`, and the next read starts a new one. The log
  says why: `Usage process restarted: it exited`, `…: a read got no answer` or `…: the sign-in changed`.
- **A young process is not restarted for a missed quick read.** In its first 2 minutes, before any answer, it may still
  be starting. The read fails, and the process goes on.
- **It ends** in `UsageService.stop()`, and in the hive's `process.on("exit")` handler in `server.ts`, beside
  `apps.killAll()`.
- **The sign-in key** comes from `readSignInKey(file)` in `account.ts`: `oauthAccount`'s `accountUuid` and
  `organizationUuid`, joined. It stays in memory, and it is never logged or sent, as the rule in `account.ts` says.
  Unlike `readClaudeUser`, it tells "couldn't read the file" from "no account". Every Claude Code session rewrites
  `.claude.json`, so a read can fail mid-write. A read that fails or doesn't parse keeps the last key and restarts
  nothing. "No account" is a key of its own, so a sign-out still restarts the process.
- **What it costs:** one Claude Code process, about 230–260 MB (the SDK's figure for an idle process).

### The two reads

- **The quick read** is the usage request with `skipBehaviors: true`, then `accountInfo()`. It runs on today's
  schedule: at start, every 5 minutes, at most once a minute after turns end, every minute while the limit hold
  stands, and on Refresh. The retry rules stay: 30 s after a first failure, then the 5-minute tick. Deadline 15 s.
- **The full read** is `/usage` pushed into the process's input, collected as `collectUsageRead` does today, up to its
  `result`. It runs at start, then 15 minutes after the last one ended, one at a time. Deadline 5 min. Its failure
  goes to the log only: the status, the windows and the tips stay as they are.
- **Refresh** stays as it is: a quick read that starts after the press, after the one in flight. Two quick-read
  deadlines make the 30 s bound.
- **Build checks** that a quick read during a full read's scan answers within its deadline. The debug log showed no
  event-loop stall during the scan, so it should.

### What the page gets

`classify.ts` gets `classifyQuick(response, hadOk)`. It maps the usage request's buckets to windows:

- `five_hour` → `session`, `seven_day` → `weekly_all`, each `model_scoped` entry → `weekly_scoped` with its
  `display_name` as `model`. The other buckets are left out. A bucket with `utilization: null` is left out.
- `utilization` is rounded to a whole percent. Build compares it with `/usage`'s `percent` at the same moment.
- `rate_limits_available: false` is `no-limits`. `rate_limits: null` is `failed`, "Claude Code couldn't fetch the plan
  usage". After an `ok` read, no windows is `failed`, as today.
- **A stored answer is `failed`,** with the same words. Claude Code 2.1.332's `get_usage` handler answers from
  `.claude.json`'s `cachedUsageUtilization` when it can't fetch: network off, or a 429. After each quick read the
  source reads that snapshot's `fetchedAtMs` (`readUsageSnapshotAt(file)` in `account.ts`). Claude Code writes the
  snapshot 44 ms to 1.2 s after it answers, and only when the old one is 60 s old or more. So a snapshot that looks
  over 2 minutes old is read again every 100 ms, for up to 3 s and within the 15 s deadline. Only a snapshot still over
  2 minutes old after that makes the read `failed`. A file that can't be read or parsed is a write in progress: the
  answer counts as fresh.
  Build first confirms with the network off that the stored answer comes back, and that `fetchedAtMs` gives its age.

The service keeps the newest `ok` full read, with the subscription it named. Each `ok` quick read builds the windows:

1. The quick read's windows, with today's `windowLabel` and `severity: ""`.
2. Each one takes `label`, `severity` and its place in the order from the full read's row of the same `kind` and
   `model`. It takes them only while the full read is at most 30 minutes old, and only when the row's `resetsAt`
   equals its own. So a window that reset since the full read loses its old colour at once.
3. A row only the full read has follows, with its own figures. An example is a model week the quick read left out.
   Once the full read is over 30 minutes old, such a row gets `stale: true`. Its `resetsAt` doesn't change that: a row
   whose reset has passed still shows as current until then. One known case: a session that resets while no new
   usage comes in drops out of the quick read (`five_hour` is null). The full read's old session row then shows its
   old percent and colour, such as "Session 95%" in the critical colour, until the next full read: up to 15 minutes,
   or 30 while full reads fail. Any new turn starts a session window, and the next quick read then brings it.

A full read of another subscription lends nothing. `tips` are the newest full read's, or `null` before one. The limit
hold gets only the quick read's own windows from step 1, never a row from step 3. The rest of `apply()` stays: the
stored subscriptions and the failed cases.

`UsageWindow.stale?: boolean` is new in `@hive/shared`. The Usage page and the header grey a `stale` window as they
grey a failed read's windows: `UsageBar`'s `stale` and muted text.

`UsageInfo.windowsLive: boolean` is new in `@hive/shared`. It is `true` when `windows` come from an `ok` read since the
hive started. A failed read keeps it as it was. It is `false` before the first `ok` read, and for a stored
subscription's windows after a sign-in change. Missing reads as `false`.

### The log

One line per read, through the service's `log`. A line never holds a name, an email or an id.

```
Usage quick read: ok in 0.4 s
Usage quick read: no plan limits in 0.3 s
Usage quick read: failed in 15.0 s: Claude Code didn't answer within 15 s
Usage full read: ok in 34.2 s
Usage full read: failed in 300.0 s: Claude Code's /usage didn't answer within 5 min
```

### The header meter

`UsageMeter` changes only its `failed` branch. The limit line still comes first.

- **With `windowsLive` and windows,** it draws the meter as for `ok`, with `data-stale` on the link. The bars get
  `UsageBar`'s `stale`. The labels, figures and countdowns turn `--color-text-muted`, and a warning or critical figure
  loses its colour, as on the page.
- **A window whose reset passed since the read** (`resetSinceRead`) shows an empty bar and no figure.
- **The tooltip** has, in order: the signed-in line, `Usage unavailable: <error>.`, one line per window as for `ok`,
  `Last read at 14:02, 12 min ago.`, and the retry countdown ("Tries again in 4m 59s.", or "Trying again…"). A reset
  window's line says "Session reset at 15:50, after this read".
- **Its spoken name** is "Usage from 12 min ago: session 42% used, week 61% used. The last read failed."
- **A `stale` window** is greyed the same way, also while the read is `ok`.
- **Without `windowsLive` or without windows,** it stays the "Usage unavailable" note.
- **All three layouts** (`line`, `rows`, `stacked`) follow these rules.

### Docs that change

- `docs/CONCEPT.md`: the Usage bullet in The Page says the full read runs every 15 minutes, for colours and tips.
  It says the header greys its last numbers while a read fails. Its Refresh, which "reads `/usage` at once", now runs
  a quick read. A Feasibility Notes entry records this measurement. `PRODUCT.md` follows where it says the same.
- `docs/architecture/sessions.md`: the fixed usage file "starts no usage process". "The trust probe and the `/usage`
  read don't use the runner" names the usage process instead.
- `docs/architecture/api.md`: `POST /api/usage/refresh` is a quick read, not "A /usage read". `GET /api/usage` lists
  `windowsLive` and a window's `stale`.
- `docs/architecture/parts.md`: "Each `/usage` read also calls the SDK's `accountInfo()`" becomes each quick read.
  `usage.updated`'s `UsageInfo` fields get `windowsLive` and a window's `stale`.
- `docs/architecture/project-structure.md`: the `usage/` line names `usageProcess.ts` and the two reads.
- A changelog entry, `docs/changelog/2026-12-12-kept-usage-process.md`, cites `2026-11-29-usage-meter` and
  `2026-12-07-usage-read-time-limit`.

## Open questions

- **Q:** Is 15 minutes right for the full read? **Default:** yes. It bounds the colours' and tips' lag, and it runs
  the scan 4 times an hour instead of up to once a minute today.
- **Q:** Should Refresh also start a full read, for fresh tips? **Default:** no. Refresh must end within 30 s, and the
  tips follow the 15-minute schedule.
- **Q:** Should a big jump in a window's percent start a full read early, so its colour catches up? **Default:** no.
  The figure is right at once, and the limit hold doesn't use the colour.
- **Q:** What if Build finds that the quick read waits while a full read's scan runs? **Default:** run each full read
  in its own short-lived process, as today, and keep the kept process for quick reads.

## Alternatives considered

- **Keep one process and send `/usage` into it each time** (the brief's fix). The kept process measured 5–148 s per
  read, because the scan runs on every read. It can't meet 30 s while cards run.
- **A new process for each quick read, and for each full read** (raised by the review). The usage request answered in
  3.7 s in a new process, so a kept process saves about 3 s a read. Rejected: a new process starts its plugin update
  at start-up, and the hive would close it about 4 s in, at every read. The kept process also pays the full read's
  76–120 s start-up once.
- **Let the full read judge a stored answer.** Quick reads count as failed while `/usage` says it couldn't fetch.
  Rejected: the header would grey up to 15 minutes late.
- **Accept a stored answer.** Rejected: for up to 1 hour of an outage the header would show old numbers as current.
- **A full read lends with no age limit.** Rejected: while full reads fail, a window near its limit would keep an old
  colour for hours, with nothing on the page that says so.
- **Show the tips' age on the Usage page.** Rejected: the brief left the tips out of scope.
- **The hive grades the colour from the percent.** Rejected: the server's `severity` stays the one source, as
  `docs/specs/2026-11-29-usage-status.md` set.
- **The SDK's `prewarm()`.** It parks a process for a later session. It is alpha, and the usage reads need a running
  query, not a parked one.
- **Colours from the usage request's own `limits` rows.** They would end the lending from the full read. Rejected: the
  SDK's type doesn't declare them, so nothing would catch a rename.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk.** The lead builds the backend first: `usage/usageProcess.ts`,
  `usage/sdkUsage.ts`, `usage/classify.ts`, `usage/index.ts`, `usage/account.ts`, the exit handler in `server.ts`, the
  `windowsLive` and `stale` fields in `@hive/shared`, and the docs. Once the fields are in, one subagent builds the
  greyed meter in `components/UsageMeter.tsx`, `UsageMeter.module.css` and `UsageMeter.test.tsx`, and the `stale` row
  in `pages/Usage.tsx`, in parallel.
- **Opus 5.5 lead, Sonnet 5.5 for the page.** The lead interprets the `(diverges)` quick read, the stored-answer check
  and the restart rules. The page follows settled fields and the Usage page's existing grey.

## Amendments

- 2026-12-13: A snapshot that looks over 2 minutes old is read again every 100 ms for up to 3 s before the read counts as stored. Claude Code writes `fetchedAtMs` up to 1.2 s after it answers, so a read at once would fail fresh answers.
- 2026-12-13: The quick-read decision now says the answer carries undeclared `limits` rows with `severity`, which the hive doesn't read, with one line in Alternatives. The spec said the request has no `severity`, which was true only of its type.
- 2026-12-13: Step 3 of What the page gets now says a full-only row shows as current for up to 30 minutes even after its reset, as a session that reset while idle does. The person chose to keep it as built: it shows only while no work runs and clears at the next full read.
