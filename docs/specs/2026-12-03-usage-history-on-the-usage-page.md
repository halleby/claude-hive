# Usage history on the Usage page

The Usage page shows only the plan's windows as they stand now and `/usage`'s tips. Since the cockpit was
uninstalled on 2026-12-02, nothing shows how usage adds up over time, per project, or how fast a window fills. This
card adds four things to the page: the account Claude Code is signed in with, a pace line on each plan window, a
History panel (cost per hour or day, and the top 5 projects), and a weekday × hour heatmap. The history counts every
Claude Code session on this PC, terminal and hive alike. The backend reads it from Claude Code's own transcripts in
`~/.claude/projects`, counts each API response once, keeps one row per response in `hive.db`, and pushes a change to
the page when a scan finds new usage. Cost is an estimate from the hive's own price table.

The look is the approved mockup, `docs/mockups/expanded-usage-section-cdb93c/index.html`, with its styles in that
folder's `app.css` and its new tokens in the `:root` block near the end of `app.css` ("The new sizes and the
heatmap's steps"). The black bar at the bottom of the mockup isn't part of the app. The mockup's dates and figures
are sample data from the cockpit dump, about 2.4× high ("No history before 22 Nov", "12 of the 30 days"). The page's
own `firstDay` and figures win.

## Outcome

**What you get:**

- The top of the Usage page names the account Claude Code is signed in with, and its plan: for example "Hallaxy 💫"
  and Max plan, for that account.
- Each window in Plan limits shows how much of the window has gone, and its pace. A window that fills before its
  reset says when, in amber.
- A History panel with Today, 7 days and 30 days: bars of estimated cost, tokens as the second figure, and the top 5
  projects. A Busiest hours heatmap shows the last 30 days by weekday and hour.
- The history covers every Claude Code session on this PC from 21 Nov, and an open page follows new usage without a
  reload.

**How to verify:**

- Open Usage. The head says "Claude Code is signed in as" with the `displayName` from `~/.claude.json`, and a chip
  with the plan for the account's `organizationType`: "Team plan" for `claude_team`, "Max plan" for `claude_max`.
  Sign in with the other account and wait 5 minutes: the head shows that account.
- Compare a window's pace line with a hand calculation: % used ÷ % of the window gone. The mark on the bar sits at
  the share gone.
- Pick 30 days. The bars start on 21 Nov, and the days before carry a grey "No history before 21 Nov" band. A hive
  card's usage counts under claude-hive, never under its worktree's name.
- Keep the page open. End a hive turn: today's figures grow at once. End a turn in a terminal session: they grow
  within a minute.
- Note the cost and tokens of yesterday's bar and of one earlier day. Restart the hive. Those finished days show the
  same figures: nothing is counted twice.

## Key decisions

- **Claude Code's transcripts are the only source** (new). The hive reads every `*.jsonl` under Claude Code's
  projects folder, the subagents' files too, and counts each API response once by its `message.id`. It doesn't use
  the hive's own `turns.usage`: that misses terminal sessions, and counts subagents' output low
  (`docs/changelog/2026-11-29-card-token-usage.md`).
- **No cockpit import script** (diverges from the brief). Every one of the dump's 34,038 ids is still in this PC's
  transcripts. The cockpit also summed its figures per transcript line, not per API response: those 34,038 lines are
  14,378 responses, so its totals run about 2.4× high. The hive's first read counts that period from the transcripts,
  per response, and keeps it in `hive.db` long before Claude Code's 30-day cleanup deletes the 21 Nov files. You
  chose this in Spec, on 2026-12-03.
- **A row per API response** (new). `usage_messages` holds each response once, keyed by `message.id`, with its time,
  session, `cwd`, project, model and five token counts. The route sums the last 30 days when it reads. Claude Code
  deletes transcripts after about 30 days, so the rows are all that is left after that: they keep enough to fix a
  project rule later, and give exact local hours in any time zone. You chose this in the review, on 2026-12-03.
- **Dollars worked out when read** (reuses). The route prices each model's tokens with `modelDollars` from
  `shared/prices.ts`, as the Tokens page does. Nothing stores a dollar figure, so a corrected price changes all
  history.
- **An incremental scan, at startup, after each turn and every 60 s** (new). The scan reads only the complete lines
  added since the last scan of each file. After-turn scans ride on `refreshUsageAfterTurns`, which already tells the
  usage service when a turn ends.
- **A worktree counts under its repo** (new). A path inside `.claude/worktrees/<name>` counts under the folder above
  `.claude`, so every hive card adds to its project. A folder that exists and holds no repo counts under its own name;
  you chose this in the review, on 2026-12-03.
- **The account comes from Claude Code's own config** (new). `.claude.json`'s `oauthAccount.displayName` and
  `organizationType`, read with every plan-usage read and carried in `UsageInfo`. The email is never read into the
  hive.
- **Pace is worked out on the page** (extends). A pure `windowPace()` beside `resetText` in `usageTime.ts` takes the
  window's kind, `resetsAt` and percent. The backend's `UsageWindow` doesn't change.
- **SVG and CSS from tokens, no chart library** (reuses). The chart, share bars and heatmap are drawn in SVG, styled
  by CSS Modules on role tokens, and every position that comes from data is an SVG attribute, as in `UsageBar`. No
  new dependency.

## Goals

- Show where the plan's usage goes over time and per project, and how fast each window fills.
- Count every Claude Code session on this PC once, whoever started it.
- Keep the history after Claude Code deletes the transcripts it came from.

## Non-goals

- The cockpit's other History charts: cost per account, cost by token type, a calendar heatmap, tokens per chat,
  subagents by type, tool usage, and table views.
- A split by account. Only the current account's name shows.
- Budgets, or anything that limits or paces the hive's work.
- Changes to the header's usage meter.
- A per-session list, and active time.
- Reading the cockpit dump in any form.

## Design

### Reading the transcripts

`UsageHistory` (`usage/history.ts`) owns the scan, the tables and the read the route serves.

- **Where:** `$CLAUDE_CONFIG_DIR/projects` when that variable is set, else `~/.claude/projects`. Every `*.jsonl` at
  any depth, which takes in `<session>/subagents/agent-*.jsonl`. On this PC: 668 files, 2.2 GB, the largest 98 MB.
- **Line by line, as a stream.** A whole-file read of these files ran Node out of memory during the research. A full
  stream of all 668 files took 13 s on this PC.
- **A line counts** when it parses as JSON with `type: "assistant"`, a `message.id`, a `message.usage` and a model
  that isn't `<synthetic>`, and has at least one token. The hive stores figures, paths and model names only, never a
  message's content.
- **Its figures:** `input_tokens`, `cache_creation_input_tokens` as `cacheWrite`,
  `cache_creation.ephemeral_1h_input_tokens` as `cacheWrite1h`, `cache_read_input_tokens` and `output_tokens`. That is
  `TokenCounts`' own shape, so the shared sums and prices apply unchanged.
- **Once per response.** Claude Code writes one line per content block, and copies earlier lines into a new file when
  a session is forked or resumed. On this PC, 37,268 lines repeat an earlier `message.id`, 3,593 of them in another
  file, and every repeat carries the same usage. So the first complete line of a response counts, and the
  `usage_messages` primary key drops the rest.
- **Offsets.** `usage_files` keeps, per file, how many bytes were read up to the last complete line. A scan stats
  every file and reads only what grew. A file that shrank is read again from the start, and the primary key makes
  that harmless. A file that is gone loses its offset row, and its usage stays.
- **One transaction per file:** its new `usage_messages` rows and its new offset. A scan cut off by a restart leaves
  no half-counted file.
- **When it runs:** at startup, in the background; after each runner turn ends, through `refreshUsageAfterTurns`;
  and every 60 s, for terminal sessions. One scan runs at a time. A trigger during a scan runs one more scan after
  it.
- **After a scan that added usage,** the hub sends `usage.history`, with no body. During the first read it also sends
  it at most once a second, for the progress line.
- **The first read** is the scan that finds no `usage_files` rows. Until it ends, the history's status is `reading`,
  with files done and found.
- **A missing folder** gives the status `missing`, with the path. A file that can't be read is skipped and tried
  again in the next scan.

### Which project a message counts under

The line's `cwd` decides, resolved once per scan and cached by path. Paths compare case-insensitively on Windows.

1. A path with a `.claude/worktrees/<name>` segment counts under the folder above `.claude`. This holds after the
   worktree is removed.
2. A path at or inside a hive project's path counts under that project.
3. Otherwise, the nearest folder above the path, or the path itself, that holds a `.git` counts. A `.git` file is a
   linked worktree, which counts under its main checkout, through the file's `gitdir:` line.
4. Otherwise, a folder that exists counts under itself, by its own name, such as `C:\Users\rhj\ClaudeCode` or its
   `clau-apps` folder. Each such folder is a row of its own, and adds one to "N more projects" outside the top five.
5. Otherwise, the folder is gone, and the message counts under "Other folders".

The project is resolved when the message is counted, while its folder may still exist, and stored as the resolved
path, or an empty string for "Other folders". The row also keeps the `cwd`, so a later fix to these rules can
resolve it again. The name shown is the hive project's name for a project's path, else the folder's own name.

### What `hive.db` keeps

| Table | Key fields |
| --- | --- |
| **usage_messages** | id (`message.id`), primary key; at (the line's `timestamp`, UTC ISO), indexed; session (`sessionId`); cwd; project (resolved path, `""` for Other folders); model; input, cache_write, cache_write_1h, cache_read, output. |
| **usage_files** | path, primary key, and size (bytes read up to the last complete line). |

Rows are never deleted. On this PC a day adds about 2,000 rows on average and up to 5,000 on a busy day.

### The account

The plan-usage read (`UsageService.read`) also reads `.claude.json` beside the projects folder (`$CLAUDE_CONFIG_DIR`,
else the home folder) and puts `account: { name, plan } | null` on `UsageInfo`. `name` is
`oauthAccount.displayName`. `plan` maps `organizationType`: `claude_max` to "Max plan", `claude_pro` to "Pro plan",
`claude_team` to "Team plan", `claude_enterprise` to "Enterprise plan", and anything else to null, with no chip. A
missing file, a missing `displayName` or a parse error gives null, and the page leaves the block out. A sign-in with
the other account shows at the next read, within 5 minutes.

### Pace

`windowPace(window, nowMs)` knows a window's length from its kind: 5 hours for `session`, 7 days for a kind that
starts `weekly`. Another kind, or no `resetsAt`, has no pace, and the window shows as it does today.

- `gone` = the share of the window gone: 1 − (time to `resetsAt` ÷ length).
- `pace` = percent ÷ (gone × 100). `fullAt` = the time 100% is reached at this pace, when that comes before the
  reset.
- **The bar** gets a thin mark at `gone`, titled "N% of the week gone".
- **The line** under the bar has the reset on the left, as today, and the pace on the right: "0.56× pace · 56% by
  the reset". With `fullAt`, it turns `--color-usage-warning-text`, with the hourglass icon: "1.30× pace · 100%
  tomorrow at 15:18".
- A window at 100% already shows no pace line. One key line closes the panel: the mark is how much of the window has
  gone, and over 1× fills the window before it resets.

### What the page gets

`GET /api/usage/history` sums the `usage_messages` rows of the last 30 local days by local hour, project and model,
in the hive's own time zone, and prices the sums. The PC's time zone is the page's, on a paired phone too.

```ts
interface UsageHistory {
  status: "reading" | "ready" | "missing";
  progress: { done: number; total: number } | null; // the first read's files
  folder: string;              // the projects folder, for the missing line
  firstDay: string | null;     // the first local day with figures, YYYY-MM-DD
  hours: UsageBucket[];        // today's 24 local hours
  days: UsageBucket[];         // the last 30 local days, today last
  projects: Record<"today" | "7d" | "30d", UsageProjects>;
  heat: number[][];            // 7 rows, Monday first, × 24 local hours: dollars over the last 30 days
}
interface UsageBucket { start: string; dollars: number; tokens: number }
interface UsageProjects {
  top: { name: string; path: string | null; dollars: number; tokens: number }[]; // up to 5, by dollars
  rest: { count: number; dollars: number; tokens: number };
  dollars: number; tokens: number; unpriced: number; // the period's totals
}
```

Today runs from local midnight. 7 days is today and the 6 days before, and 30 days is today and the 29 before.
Tokens of a model with no price count in `tokens` and `unpriced`, never in `dollars`.

### The page

`pages/Usage.tsx` keeps its frame, and follows the mockup from top to bottom:

- **Head:** the title, and "Read from Claude Code's /usage and this PC's transcripts, updated 2 min ago." On the
  right, "Claude Code is signed in as" over the name and a plan `Chip`. Below 40rem the block goes under the title.
- **Plan limits:** as today, with the pace mark, the pace line and the key line.
- **History:** a `Segmented` Today / 7 days / 30 days, opening on 7 days. Under it, the period's totals: estimated
  cost with its tokens, the busiest hour or day, and for 7 and 30 days the daily average over the days with history.
  Then the bar chart: one bar per hour (Today) or day, its height the cost, with "now" under the current hour. Hours
  still to come and days before `firstDay` draw no bar; days before `firstDay` share one grey band, "No history
  before 21 Nov". Pointing at a bar shows a tip with its time, estimated cost and tokens. A note says what is counted
  and how cost is estimated, with `PRICES_UPDATED`. When the period's `unpriced` is above 0, the note adds a line in
  the Tokens page's words (`unpricedNote` in `components/tokenWords.ts`): "Leaves out N tokens of models the price
  table has no price for." Then the top projects of the picked period, titled "Top projects, today", "… last 7 days"
  or "… last 30 days": rank, name, a share bar relative to the first, cost and tokens, an "N more projects" row, and
  what share of the cost the five hold.
- **Busiest hours:** a 7 × 24 grid of SVG cells, Monday first, each cell in one of six steps: none, then five by the
  square root of its share of the busiest cell. Pointing shows "Thursdays 21:00–22:00 · ≈ $12.40 in the last 30 days". A Less–More
  key, and a foot line: "History starts 21 Nov, so 13 of the 30 days have figures."
- **What's contributing:** unchanged.
- **States:** while `reading`, History shows "Reading Claude Code's transcripts on this PC: 812 of 2,140 files. This
  happens once; after it, each turn adds its own." with the skeleton, and Busiest hours shows "Shown once the
  transcripts are read." `missing` says "Claude Code's transcripts folder wasn't found: <folder>."
- **Live:** a `usage.history` event refetches the history, one fetch at a time. Figures that changed pulse to the
  accent text twice, and stay still under reduced motion (`useReducedMotion`, `data-still`).
- **Phone width:** the mockup's phone rules, under `@media (max-width: 40rem)`: the segmented control spans the
  width, totals stack, the heatmap labels every sixth hour on smaller cells, and a project row puts its name and cost
  on the first line, with the share bar under them and the tokens beside it.
- **Positions from data are SVG attributes,** as `UsageBar` does: the pace mark (a line in an SVG over the bar, at
  `gone` × 100), the bars, the heatmap's cells, and the tips, drawn inside the chart's or the heatmap's SVG. No
  `style` attribute and no `element.style`, unlike the mockup's `style="left:…"` and `tip.style`.

The new sizes and the heatmap's six colours go into `tokens.css` as role tokens, with the mockup's names
(`--chart-height`, `--color-heat-0` … `--color-heat-5`, `--pace-mark-width` and the rest). The heatmap's steps mix the
accent over surface-2, so the colours follow the theme, and no status colour is used. The hourglass gets a hive id,
`usage.pace-ahead`, in `icons.json`, on the existing `hourglass.svg`.

### Docs

- **CONCEPT.md:** the Usage bullet adds the account, the pace lines, History, Busiest hours, and that the history
  counts every Claude Code session on this PC. Open question 4 says this settles it for usage.
- **PRODUCT.md** follows CONCEPT.md in the same change.
- **ARCHITECTURE.md:** the `usage/` folder's new part, the two tables, the route, the `usage.history` event, and
  that the hive reads `~/.claude/projects` and `.claude.json`.

## Open questions

- **Q:** Should the pace line wait until part of the window has gone? In the first minutes, one request swings it
  wildly. **Default:** hide the line until 5% of the window has gone, 15 min of a session or 8 h 24 min of a week.
  The mark shows from the start.
- **Q:** Is a minute's delay right for terminal turns? **Default:** yes. A recursive file watch on a 2.2 GB folder
  that changes all day is noisier than stat-ing about 700 files a minute.
- **Q:** Should the page remember the period you picked? **Default:** no, it opens on 7 days.
- **Q:** Should old rows in `usage_messages` be pruned or folded? **Default:** no. At about 2,000 rows a day of about
  300 bytes each, it grows roughly 200 MB a year; fold old rows later if `hive.db` grows too much.

## Alternatives considered

- **Count from the hive's `turns.usage`.** Rejected: it misses every terminal session and counts subagents' output
  low.
- **Import the cockpit dump with a run-once script** (the brief's plan). Rejected in Spec: every id in it is still in
  the transcripts, and its figures are per line, about 2.4× too high. It would add nothing today and wrong figures
  later.
- **Hourly sums in `usage_hours`, with the ids in `usage_seen`** (the first draft). Rejected in the review: the
  smallest `hive.db`, but history older than the transcripts stays fixed at hour × project × model.
- **Hourly sums, with time, `cwd`, model and counts added to each `usage_seen` row.** Rejected in the review: two
  copies of the same figures to keep in step.
- **Every folder with no repo under "Other folders"** (the first draft's rule 4). Rejected in the review: the
  mockup lists `ClaudeCode` and `clau-apps` as rows of their own.
- **Aggregate on the page.** The payload would carry tokens per model per bucket, and every reader would price them.
  Rejected: one server read gives the page what it draws.
- **A chart library such as Recharts.** Rejected: a new dependency for one bar chart and one grid the mockup already
  draws in SVG and CSS.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead builds the core first: the shared types (`UsageHistory`,
  `UsageInfo.account`), `usage/history.ts` with its tables, the route, the event, the account read and the wiring in
  `server.ts`. Then, in parallel: one subagent builds the page (`pages/Usage.tsx`, `windowPace` in
  `components/usageTime.ts`, the new panels, tokens and icon id) against the settled types and the mockup; another
  updates CONCEPT.md, PRODUCT.md and ARCHITECTURE.md. The lead integrates, runs the tests and checks the page in a
  browser.
- **Opus 5.5 lead, Sonnet 5.5 for the page and the docs.** The scan's dedupe and offsets carry the risk; the page and
  the docs follow a settled contract and an approved mockup.

## Amendments

- 2026-12-04: Phone width keeps a project row's share bar, on a second line under the name and cost. The approved mockup's phone rule keeps it; "drop the share bar" misread the mockup.
- 2026-12-04: The top projects list and its title follow the picked period (today, last 7 days, last 30 days). The route sends all three periods, and the approved mockup's list follows the switch.
- 2026-12-04: The Docs bullet names two tables, not three. The review replaced usage_hours and usage_seen with usage_messages, leaving usage_messages and usage_files.
