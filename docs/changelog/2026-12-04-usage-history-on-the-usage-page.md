# Usage page shows the account, each window's pace, a history and the busiest hours

The Usage page now names the account Claude Code is signed in with, gives each plan window a pace line, and adds
History (Today, 7 days, 30 days, top 5 projects) and Busiest hours. The history counts every Claude Code session on
this PC from Claude Code's own transcripts, one row per API response in `hive.db`, so it outlives Claude Code's
30-day cleanup of those files. Spec: `docs/specs/2026-12-03-usage-history-on-the-usage-page.md`.

## Detail
- **Rejected: importing the cockpit's usage dump.** Every one of its 34,038 ids is still in this PC's transcripts,
  and the cockpit summed per transcript line, not per response, so its totals run about 2.4× high. The first read
  counts that period from the transcripts instead.
- **The first read on this PC:** 685 files, 26,661 responses, 10.4 s; a later scan with nothing new takes about
  0.3 s. History starts 21 Nov.
- **Windows file calls one after another are slow.** An awaited `stat`, `readdir` or read costs 6–17 ms each here,
  however small: 685 stats one by one took 11.5 s, in parallel 49 ms. So the scan lists folders level by level in
  parallel, stats every file at once, and reads the grown files four at a time (`PARALLEL_FILES`). The first build,
  one file after another, took 61 s for the first read and 14.6 s for an empty scan.
- **Quarter-hour sums:** `usageSums` groups by UTC quarter-hour, project and model, so local hours stay exact in a zone
  30 or 45 minutes off UTC. `history.test.ts` passed under Asia/Kathmandu (+5:45), America/New_York and
  Pacific/Chatham (+13:45), set through PowerShell's `$env:TZ`; Git Bash's MSYS layer drops a `TZ` with a slash.
- **A repeated response keeps its first line's figures.** The research found every repeat of a `message.id` carries
  the same usage, so `INSERT OR IGNORE` keeps the first. A later line with larger figures would count low.
- **The project rules spell a hive project's path as the project stores it,** whichever case or slash the `cwd` used,
  so rows group. Folders that aren't hive projects keep the `cwd`'s own spelling.
- **The History panel's component is `UsageHistoryPanel.tsx`,** not the plan's `UsageHistory.tsx`: that name differs
  from `usageHistory.ts` only in case, which TypeScript refuses on Windows (TS1149) and macOS can't hold apart.
- **The chart's dollar axis** (`dollarAxis` in `components/usageHistory.ts`) steps in 1, 2 or 5 times a power of
  ten, and 2.5 times one only from $25 up, so a step from $1 up is whole dollars and a smaller one is whole cents,
  labelled with cents on every line ("$0.00 $0.50 $1.00"). The mockup's step of 0.25, 0.5 or 2.5 under whole-dollar
  labels read "$0 $3 $5 $8 $10" for a $9 hour (found in Check).
- **The chart's and the heatmap's tips size themselves** from their measured words (`getComputedTextLength`), since a
  fixed width cut "≈ $412.32" into "Estimated cost" in Andon. An hour label next to "now" is left out, so the two
  don't overlap at phone width.
- **The full backend suite** failed two tests in each of two runs, in `push.attack.test.ts`, `phone.test.ts` and
  `queue.test.ts`, which this change doesn't touch; each passes alone and beside the git and preview tests. They are
  in `docs/CLAUDE_TODO.md` with the other Windows load flakes.
- **Not verified by hand:** the account switch (it needs a sign-in with the other account), a hive turn's end
  growing today at once (the scratch hive ran no cards; `refreshUsageAfterTurns` is unit-tested), and Swiss
  precision and Hyperlegible (Andon light and Fluent calm dark were checked, and `skins.test.ts` holds every skin).
