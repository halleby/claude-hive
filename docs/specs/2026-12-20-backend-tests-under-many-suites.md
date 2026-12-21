# Backend tests under many suites

On the owner's Windows PC, git takes 110–350 ms to start under load. Beside three other full suites,
`rulebook/index.test.ts` "refuses a rulebook that changed on main since Edit, then Save over it replaces it" took 37.0 s
against its 30 s. This card cuts git processes in the hive's git helpers for Rulebook Save and Land on main. It also
cuts them in the tests' origin setup. Then it measures beside three loads, as
`2026-12-19-backend-tests-beside-two-suites` did beside two. A group that still passes its limit gets a Windows-only
limit of 2× its worst loaded time. The hive behaves the same, and Mac and Linux limits stay.

## Outcome

**What you get:**

- Root `npm test`'s backend tests pass on the owner's Windows PC beside three other worktrees' full suites.
- A Rulebook Save that commits to an origin starts 4 fewer git processes. A landing starts 5 fewer.
- A test's origin setup starts 3 git processes and one `sh.exe`, instead of 8–11 git processes.
- A changelog entry with each slow test's loaded time and the git counts before and after.

**How to verify:**

- Read the changelog entry's proof. The developer runs it in Build, since it takes 12 runs of about 40 min. It names
  three runs in a row at the card's last code commit, each started 20 s after three loads at that commit. In each
  run, the backend tests pass in all four suites, apart from failures recorded under Measuring and limits' rules.
  A frontend, shared or Constrained Language Mode failure is in the changelog, and doesn't break the count.
- Run `src/ship.test.ts` and `src/rulebook/index.test.ts` alone with `GIT_TRACE` to a file. Each shows fewer
  `trace: built-in:` lines than at the card's base commit, measured the same way.
- Read `git diff main...HEAD -- packages/backend/src`. It adds or removes no line with `expect`. Every changed limit reads
  `process.platform === "win32" ? <new> : <old>`, with the old value as it was.

## The result

- **What:** The app: backend tests and the hive's git helpers they drive.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **A known origin passes through** (extends). `mainBase(root, origin?)` and `unpushedCount(root, origin?)` take the
  caller's own `hasOrigin` answer, and ask git only when it is missing. `Rulebooks.saveIn`, `landFlow`,
  `landingCheck`, `shipPlan` and `recoverLanding` pass it. Each of these flows already acts on that one answer (push
  or move), so its base now follows the same answer.
- **Two facts from one process** (extends). `blobAt` reads `<ref>^{commit}` and `<ref>:<path>` with one
  `git cat-file --batch-check` on stdin, not two `rev-parse` calls. `squashTree` and `commitFileOnBase` read the base's
  commit and tree with one `git log -1 --format=%H%x00%T <ref> --`, not two `rev-parse` calls. The answers and the
  throws on a ref that isn't a commit stay. Both helpers serve `git/record.ts` too.
- **`moveLocalMain` reads main from the worktree list** (extends). It reads `git worktree list --porcelain` first.
  When main is checked out, main's commit is that block's `HEAD` line, and `git rev-parse refs/heads/main` doesn't run.
  `mainCheckout` keeps its contract, through a shared private reader.
- **`addOrigin` in `testing.ts`** (new). One helper replaces `makeBareRemote`, `remote add`, `push` and the optional
  `fetch` at the 12 sites that give a fresh repo an origin. It starts 3 git processes and one `sh.exe`:
  `git clone -q --bare --no-hardlinks` with its `upload-pack`, and `git update-ref refs/remotes/origin/main main`.
  Today's setup starts 8 git processes, or 11 with the fetch.
- **Setup changes, assertions don't** (reuses). As in `2026-12-19-backend-tests-beside-two-suites`: no line with
  `expect` changes, and a git call that reads an asserted value stays.
- **Windows-only limits at 2× the worst loaded time** (reuses). Only a group that passes its limit beside three loads
  gets one. `testTimeout`, `hookTimeout`, `retry` and the worker count stay.

## Non-goals

- Ship's 20-minute `LANDING_TEST_LIMIT_MS`. It stays in `docs/CLAUDE_TODO.md`.
- `git maintenance` in test remotes: `makeBareRemote` already turns it off (`2c27ceb`).
- Loads above three other suites, a Mac or Linux run under load, and other machines.
- The frontend and shared suites.
- The Constrained Language Mode test in `preview/windowsProcesses.test.ts`.
- The two landing checks, at the press and at the card's turn. Both still run.

## Design

### The hive's git helpers

| Helper | Git processes before → after | Who gains |
| --- | --- | --- |
| `mainBase` with `origin` given | 3 → 2, plus the fetch's own children | Save, each landing attempt, `recoverLanding` |
| `unpushedCount` with `origin` given | 2 → 1 | `landingCheck` (twice per landing), `shipPlan` |
| `blobAt` | 2 → 1 | Save, the rulebook refresh, a step's record |
| `squashTree` | 3 → 2 | each landing attempt |
| `commitFileOnBase` | 7 → 6 | Save, a step's record |
| `moveLocalMain`, main checked out | 5 → 4 | Save, each landing |

The other `mainBase` callers in `hive.ts`, such as `enterRefine`, don't ask `hasOrigin` first, so they pass nothing.
`RulebookGit` and the hive's git deps get the optional second argument, so the test fakes still fit.

`blobAt` needs stdin. The runner in `git/rulebook.ts` gets an `input` option that it writes to the child's stdin.
`needFolder` still runs first, so `blobAt("", …)` still throws `NO_FOLDER`. A line that answers `missing` for
`^{commit}` throws as `resolveCommit` does. A `missing` path is `null`. In the same change, the `Rulebooks` bullet in
`docs/architecture/git.md`, Project rulebook, names `git cat-file --batch-check` instead of `git rev-parse`.

A ref that doesn't resolve can give a different git message through `git log` than through `rev-parse`. Save and the
landing reach these helpers only after `mainBase` has found the ref, so no user sees the difference.

### Test setup

`addOrigin(root, bare)` in `testing.ts`:

1. `git clone -q --bare --no-hardlinks <root> <bare>`. `--no-hardlinks` keeps each repo's files its own, so Windows
   can delete one while git reads the other.
2. Append `[maintenance] auto = false` to the bare's `config`, as `makeBareRemote` does.
3. Append `[remote "origin"]` with `url` and `fetch = +refs/heads/*:refs/remotes/origin/*` to the repo's
   `.git/config`, in one `appendFileSync`. The url doubles each backslash, as `git remote add` writes it.
4. `git update-ref refs/remotes/origin/main main`, which a push would have set.

The repo and its bare then match the state after today's push: the bare's `main` at the repo's commit, and
`origin/main` known. The bare keeps `main` in `packed-refs`, and its own config names the repo as its origin. No test
reads either file. The sites: `app.test.ts`, `git/record.test.ts`, `git/rulebook.test.ts`, `git/ship.test.ts`,
`queue.test.ts`, `restart/git.test.ts`, `rulebook/index.test.ts`, `rulebook.test.ts`, `ship.test.ts` (two),
`stepAsks.test.ts` and `steps.test.ts`. `makeBareRemote` stays for `git/index.test.ts` and `hive.test.ts`, whose bares
take no push.

Two smaller cuts. `ship.test.ts`'s committer group writes `maintenance.auto` and `gc.auto` with one append, not two
`git config` calls. `rulebook/index.test.ts` "refresh reads local main" makes its folder with `mkdirSync`, not a
spawned `mkdir -p`.

### Measuring and limits

The method is `2026-12-19-backend-tests-beside-two-suites`'s, with three loads:

- Three detached worktrees under the temp folder, at the measured commit, each run root `npm test`. They start 20 s
  before the card's own run. Git for Windows comes first on `PATH` in all four.
- A run during which a fifth vitest runs on the machine is void.
- A measuring run lifts every backend limit to 600 s in an edit that isn't committed, and writes vitest's JSON
  report. The loads run without the lift.
- Before is one measuring run at the card's base commit. After is two at the cut commit.
- `GIT_TRACE` to a file counts `trace: built-in:` lines over one file's run, for `ship.test.ts` and
  `rulebook/index.test.ts`, before and after.

A group whose worst after time passes its limit gets, on `win32` only, that time doubled and rounded up to the next
10 s. A group that then times out in a proof run is measured again with lifted limits. It gets 2× its full time, and
the proof count starts again. The proof is three runs in a row at the final commit. A run counts when the backend
tests pass in all four runs.

A wait inside a test, such as a `waitFor` timeout, counts as that test's limit. A measuring run lifts it with the
others. When the test runs out at the wait under load, the wait and the test's own limit both get 2× the test's worst
full time, on `win32` only.

Other failures beside the load follow `docs/specs/2026-12-19-backend-tests-under-load.md`:

- **A backend test that fails for another reason,** such as a race: fix it in the test, with no assertion change.
  The proof count then starts again.
- **A cause in the hive's own code:** out of scope. Record it in the changelog and `docs/CLAUDE_TODO.md`. It doesn't
  break the count.
- **A frontend or shared test, or the Constrained Language Mode test:** record it in the changelog and
  `docs/CLAUDE_TODO.md`. It doesn't break the count.

The changelog entry is `docs/changelog/<date>-backend-tests-beside-three-suites.md`, in the form of
`2026-12-19-backend-tests-beside-two-suites`: times per slow test, git counts, changed limits, total times against
`LANDING_TEST_LIMIT_MS`, the proof runs and what wasn't covered. In `docs/CLAUDE_TODO.md`, the Ship-limit item loses its
sentence on the 37.0 s rulebook test and takes the new total times.

## Open questions

- **Q:** Must the three loads' backend tests pass too, or only the card's? **Default:** all four, as in
  `2026-12-19`. A load runs the card's own commit, so its failure is the card's failure.
- **Q:** Does a group close to its limit, but not over it, get a raise? **Default:** no. Only a group that passes its
  limit in a measuring or proof run, as in `2c27ceb`.
- **Q:** Does `addOrigin` go to all 12 sites, or only the git-heavy files? **Default:** all 12. The same four lines
  stand at each, and the change is mechanical.

## Alternatives considered

- **Keep `init --bare` and the push, and drop only `remote add` and the fetch.** It saves 1–4 processes a test, not
  5–8. Rejected.
- **Make the bare without a clone, with `cpSync` and a written ref file.** It keeps 2 git processes, but the helper
  then depends on git's file layout. Rejected by the person.
- **A strict proof that stops after 3 void runs.** Every suite must pass, and the developer reports `blocked` after 3
  void runs. Rejected by the person for the 2026-12-19 rules.
- **A strict proof that widens the scope.** Frontend and shared time-outs get the Windows-only limit rule too.
  Rejected by the person: those suites stay out of scope.
- **Pass the commit `blobAt` resolved into `commitFileOnBase`.** It saves one more process and closes the gap between
  the two reads. But it changes `RulebookGit`'s contract and `git/record.ts`'s, which a small card shouldn't.
- **A worker cap or `retry` on Windows.** `2c27ceb` rejected both: a cap slows every run, and a retry hides a real
  timeout.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** The helper cuts touch the git code that pushes to the user's main, so each needs a
  careful read for equal behavior. The test sweep is short. Most of the time goes to six loaded runs of about 40 min
  each, in the foreground, on a quiet machine. A subagent would only wait for the same runs.

## Amendments

- 2026-12-21: Measuring and limits counts a wait inside a test, such as a `waitFor` timeout, as that test's limit, with 2× the test's worst time for both. `preview/apps.test.ts` "stops a process that never listens, once its time is up" ran out at its wait beside three loads, and the spec named only test and group limits.
- 2026-12-21: How to verify's first bullet reads the changelog's proof runs, made in Build. Twelve runs of about 40 min don't fit a tester turn, and the bullet had a broken first sentence.
