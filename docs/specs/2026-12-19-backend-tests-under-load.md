# Backend tests under load

On the owner's Windows PC, backend tests time out when several full suites run at once. This card cuts the git
processes that the tests start themselves. A push into a test's bare remote starts no maintenance child, and
`makeRepo` starts half its processes. The card then measures the tests beside two other full suites. A group still
over its Windows limit gets 2× its worst loaded time. The hive's own code doesn't change.

## Outcome

**What you get:**

- A push into a test's bare remote starts no `git maintenance run --auto` child, and `makeRepo` starts 3 git
  processes instead of 6.
- The named slow tests, and every other backend test, pass within their Windows limit beside two other full suites.
  Mac and Linux limits stay as they are.
- A changelog entry with each named test's time before and after, and the git process counts. The item in
  `docs/CLAUDE_TODO.md` goes, or keeps only what is left.

**How to verify:**

- On Windows, run `ship.test.ts` with `GIT_TRACE` set to a file: the file has no `git maintenance run --auto` line
  (54 today).
- Start root `npm test` in two other worktrees of the card's branch. Then run root `npm test` in the card's worktree:
  its backend tests pass, 3 runs in a row. A frontend or shared failure is in the changelog, and doesn't break the
  count.
- `git diff main...HEAD -- packages/backend/src` changes no `expect` line, and no limit on a platform other than
  `win32`. The three dots diff from the merge base, so commits that land on main meanwhile don't show.

## The result

- **What:** Backend tests that start fewer git processes, with Windows limits fitted to two other suites' load.
- **Goes to:** `packages/backend/src` (`testing.ts` and the test files), `docs/changelog/` and `docs/CLAUDE_TODO.md`.
- **Steps outside the repo:** none.

## Key decisions

- **Maintenance off in each bare remote's own config** (extends). A new `makeBareRemote(path)` in `testing.ts` runs
  `git init -q --bare -b main` and appends `maintenance.auto = false` to the bare's `config` with `appendFileSync`.
  `receive-pack` reads the bare's config, and git unsets `GIT_CONFIG_COUNT` for it, so `vitest.config.ts`'s env
  can't reach it. `queue.test.ts` already sets this key in its bare, with a `git config` process.
- **Every test bare remote that takes a push uses it** (extends). That is 13 files, not only the six of the brief. The
  load is two more copies of this same suite, so a process cut anywhere in it lightens the load on the slow tests.
- **`makeRepo` writes its config with one file write** (extends). Its three `git config` calls (`user.name`,
  `user.email`, `core.autocrlf`) become one append to `.git/config`. `makeRepo` has 93 call sites in 52 files, most in
  a `beforeEach`.
- **The slow tests' own git gets shorter** (reuses). `pushFromElsewhere` in `ship.test.ts` and
  `rulebook/index.test.ts` pulls only into a clone that already existed, and makes folders with `mkdirSync`.
- **The hive's own git stays as it is** (reuses). The slow tests in `keeper.test.ts`, `tester.test.ts` and
  `queue.test.ts` spend their time in the hive's worktrees, commits and landings. The cuts reach only their setup and
  the load, so expect limits there.
- **Limits per group, Windows only, from full times** (extends). The rule of
  `2026-12-16-tests-pass-under-load-on-windows`: 2× the worst loaded time, rounded up to the next 10 s. The measuring
  runs lift every limit in an edit that isn't committed, so each test reports its full time. Any backend group whose
  full time is more than its limit gets a new one. It goes on the innermost `describe` that holds the slow test, in
  the existing form
  `process.platform === "win32" ? N : <the value today>`. `testTimeout` in `vitest.config.ts` stays 20 s.
- **The Constrained Language Mode test is no timeout** (diverges). The brief counts it with the timeouts. It failed
  in 2.1 s against its 60 s, so neither a cut nor a limit fixes it. The builder reproduces it beside the load and
  fixes it in the test, if the cause is in the test.
- **No worker cap and no `retry`** (reuses). Both stay out, for the brief's reasons.

## Goals

- Every backend test passes within its Windows limit beside two other full suites, the named tests included.
- The tests start fewer git processes, measured with `GIT_TRACE`.
- No assertion, expected value or count changes.

## Non-goals

- The hive's own code: Ship, the queue, the git service and `windowsProcesses.ts`.
- Ship's 20 min limit on a landing's test run, `LANDING_TEST_LIMIT_MS` in `hive.ts`. The changelog records it.
- Fixes in frontend or shared tests. A failure there is recorded, not fixed.
- Loads heavier than two other suites, and timing on Mac or Linux.
- A shared repo template that `makeRepo` copies (see Alternatives considered).

## Design

### Where the time goes

A trace of one push into a bare repo on this PC (git 2.56.1.windows.1) shows 7 processes: `sh.exe`, `receive-pack`,
`pack-objects`, `unpack-objects`, `rev-list`, `for-each-ref`, and last `git maintenance run --auto --quiet --detach`.
The trace says `unset GIT_CONFIG_COUNT GIT_PREFIX` before `receive-pack`. The maintenance child's own trace lines come
back through the push as `remote:` lines, so the push waits for it. With `maintenance.auto = false` in the bare's
config, the trace has no maintenance line. Each process takes 110–350 ms to start on a quiet machine.

The named tests:

| Test | Group, Windows limit today | Seen under load | Where its time goes |
| --- | --- | --- | --- |
| `ship.test.ts`, its committer group's slowest | "Ship's committer and Claude's API", 30 s | 36.8 s, 40.0 s | Two landings, each with a push into the bare |
| `rulebook/index.test.ts` "refuses a rulebook that changed on main since Edit, then Save over it replaces it" | "Rulebooks", 30 s | 37.0 s | Three saves and one push from a clone: 4 pushes, a clone and a pull |
| `keeper.test.ts` "judges a card moved on from Check as built: a code fix becomes a question" | "the batch", 20 s | 27.0 s | The hive's worktree, commits and merges; no remote |
| `keeper.test.ts` "Keep it as built: …" and "Change the code: …" | "your answers in Check", 20 s | 26.1 s, 27.0 s | The same |
| `tester.test.ts` "stores both roles' spec issues with the round, …" | "a passing card", 30 s | 39.0 s | The same; no remote |
| `tester.test.ts` "starts a new tester for the same round on Retry after a stopped one, …" | "a failing bullet", 30 s | 39.4 s | The same |
| `tester.test.ts` "starts a Try it card's app only once its kept copy is back" | "a restart mid-test", 30 s | 34.2 s | The same |
| `queue.test.ts` "takes a card out with Leave the queue, and the card ahead of it still lands next" | "the Land on main queue", 60 s | 75.3 s | Landings; its bare already has maintenance off |
| `preview/windowsProcesses.test.ts` "keeps a command line's “ ” and ø in Constrained Language Mode, in both calls" | its own, 60 s | failed at 2.1 s | Two PowerShell calls; no git |

The keeper, tester, queue and Constrained Language Mode rows come from the first test run of the landing of
`2026-12-16-build-refuses-a-card-without-a-worktree`, read from its Ship chat line.

Each timed-out figure is over its limit. Vitest stops a test's body at its limit, and the reported time adds the
hooks. So each such figure is the limit plus hook time, less than the time the test needs.

### Cut 1: no maintenance child in a bare remote

`makeBareRemote(path: string): void` goes into `testing.ts` beside `makeRepo`. It makes the bare repo on `main` and
appends this to `<path>/config`:

```ini
[maintenance]
	auto = false
```

It does this on every platform, as `queue.test.ts` does today. Callers keep their own temp folder, `remote add` and
first push. Each `git init -q --bare -b main <bare>` line in these files becomes a call: `app.test.ts`,
`git/index.test.ts`, `git/record.test.ts`, `git/rulebook.test.ts`, `git/ship.test.ts`, `hive.test.ts`,
`queue.test.ts`, `restart/git.test.ts`, `rulebook.test.ts`, `rulebook/index.test.ts`, `ship.test.ts` (both groups),
`stepAsks.test.ts` and `steps.test.ts`. `queue.test.ts` drops its `sh(bare, "config", "maintenance.auto", "false")`.
A bare repo that no test pushes into keeps its plain `git init --bare`. So does the one in `git/record.test.ts` made
by `clone --bare`, unless a test pushes into it.

### Cut 2: `makeRepo`'s config in one write

After `git init`, `makeRepo` appends its `[user]` and `[core]` settings to `<root>/.git/config` with one
`appendFileSync`. Git allows a second `[core]` section. The values stay the same: `Test`, `test@example.com` and
`autocrlf = false`. `makeRepo` then starts `init`, `add` and `commit` only.

### Cut 3: the slow tests' own git

Both `pushFromElsewhere` helpers clone the bare on first use and then always `pull`. After a fresh clone the pull is
redundant, so it runs only when the clone already existed. In `rulebook/index.test.ts` the spawned `mkdir -p` becomes
`mkdirSync(..., { recursive: true })`. The helpers return the same values, so no test body changes.

### Measuring

The measuring follows `2026-12-16-tests-pass-under-load-on-windows`, with two load suites instead of one:

- **The load:** two other worktrees of the card's branch at the card's commit, each running root `npm test`. Both
  start first. Git for Windows comes first on PATH in all three. A run during which another card's vitest ran doesn't
  count.
- **The report:** each backend run writes vitest's JSON report, which gives each test's time. A failure in a load
  suite goes into the changelog too.
- **Lifted limits:** in the measuring runs, an edit that isn't committed sets `testTimeout` in `vitest.config.ts` and
  every Windows group limit to 600 s. Each test then runs to its end and reports its full time.
- **Before:** one loaded run on the base commit, with lifted limits, for the before column.
- **After the cuts:** two loaded runs with lifted limits. The worst full time per test decides the limits.
- **Proof:** three loaded runs in a row, with the committed limits.
- **Ship's limit:** the changelog records each loaded run's total time against Ship's 20 min
  (`LANDING_TEST_LIMIT_MS`).
- **Process counts:** `GIT_TRACE` to a file over `ship.test.ts` and `rulebook/index.test.ts`, before and after. Count
  the `trace: built-in:` lines and the `git maintenance run --auto` lines.

### Limits

A backend group whose full time in an after-cut run is more than its Windows limit gets 2× that time on Windows. A
group that then times out in a proof run is measured again with lifted limits, and gets 2× its full time. The proof
count then starts again. The non-Windows side keeps its value of today. That is 30 s for the committer group,
"Rulebooks", "Check's tester"'s groups and "the Land on main queue". It is 5 s for `keeper.test.ts`'s groups, which
today take the config's default. Any other group keeps its non-Windows value too. Each changed limit gets a comment
that cites the new changelog entry.

### Other failures beside the load

- **A backend test over its limit:** its group gets the rule above.
- **A backend test that fails for another reason,** such as a race: fix it in the test, with no assertion change, as
  `2026-12-16-tests-pass-under-load-on-windows` did. The proof count then starts again.
- **A cause in the hive's own code:** out of scope. Record it in the changelog and `docs/CLAUDE_TODO.md`, as for the
  Constrained Language Mode test. It doesn't break the count.
- **A frontend or shared test:** record it in the changelog and `docs/CLAUDE_TODO.md`. It doesn't break the count.

### The Constrained Language Mode test

The landing's line cut the error, so its cause isn't on record. `2026-12-08-ship-lands-when-no-test-file-fails-twice`
saw it fail once when two copies of the port test files ran at once. The builder runs the file beside the load, up to
10 times, until it fails, and reads the error:

- A race in the test, such as reading the process list before it shows the pid: fix it in the test, with no assertion
  change.
- A cause in `windowsProcesses.ts`: out of scope. It stays in `docs/CLAUDE_TODO.md` with the error.
- No failure in 10 runs: record "not reproduced", and keep it in `docs/CLAUDE_TODO.md`.

### Records

The entry `docs/changelog/<date>-backend-tests-beside-two-suites.md` holds the before and after table per named test,
the limits that changed and why, and the process counts. It also holds each loaded run's total time against Ship's
20 min. Its Detail names what the measuring didn't cover. It cites `2026-12-16-tests-pass-under-load-on-windows`. The
`docs/CLAUDE_TODO.md` item keeps only what is left: Ship's 20 min limit on a landing's test run, the Constrained
Language Mode test if it isn't fixed, and each recorded failure from Other failures beside the load.

## Open questions

- **Q:** A group stays under its limit after the cuts, but within 10% of it. Does it get a higher limit too?
  **Default:** no. The brief's rule raises only a group over its limit. A proof run that passes the limit raises it
  then.
- **Q:** The sweep in Cut 1 covers 13 files. Should it cover only the six files the brief names? **Default:** all 13.
  The two load suites run the same files, so each cut process lightens the load.
- **Q:** The Constrained Language Mode test doesn't fail in 10 loaded runs. Does the card still land?
  **Default:** yes, with "not reproduced" in the changelog and the item kept in `docs/CLAUDE_TODO.md`.

## Alternatives considered

- **`GIT_CONFIG_GLOBAL` or `GIT_CONFIG_SYSTEM` in `vitest.config.ts`'s env,** pointing at a file with
  `maintenance.auto = false`. Git doesn't unset them for `receive-pack`, so one line would cover every bare repo.
  Rejected: it replaces the machine's global or system git config for the hive code under test. Git for Windows's
  system config holds `core.fscache`, a credential helper and `core.autocrlf`.
- **`receive.autogc = false` in the bare's config.** Same effect. Rejected, to keep one key across the env, the
  working repos and the bare remotes.
- **A template repo that `makeRepo` copies with `cpSync`.** It starts no git process at all. Rejected for now: every
  test would start from a copied index and the same commit hash. Limits are the brief's second step if the cuts fall
  short.
- **A higher `testTimeout` in `vitest.config.ts`.** Rejected: it raises every test's limit, and the rule is per group.
- **Only the named tests count toward the proof.** Rejected: another backend test that fails beside the load fails a
  landing the same way.
- **Every test of root `npm test` must pass.** Rejected: frontend and shared tests stay out of scope.
- **Limits from the reported time.** Rejected: a timed-out test reports its limit plus hook time, less than it needs.
- **Raise `LANDING_TEST_LIMIT_MS`.** Rejected: it changes the hive's own code.
- **Drop the whole `docs/CLAUDE_TODO.md` item.** Rejected: Ship's 20 min limit can still stop a landing beside two
  suites.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** The edits are small: one helper, `makeRepo`, two `pushFromElsewhere` helpers and a
  one-line swap in 13 files. The cost is in about seven loaded runs of 20 min, one after the other, on a machine with
  no other card's tests. A subagent's brief for the swap would be longer than the swap.

## Amendments

- 2026-12-20: How to verify's third bullet diffs with `git diff main...HEAD`, from the merge base. `git diff main` also listed the `expect` lines of 3 commits that landed on main during Build.
