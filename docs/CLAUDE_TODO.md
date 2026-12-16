# Owed follow-ups

Work this project owes and hasn't done, written and drained by Claude — the rules are
under *Owed follow-ups* in `CLAUDE.md`. Items are deleted when the work lands, so this
is not a record of anything; `docs/changelog/` is. A line you add here is read as a request.

- **Roles are enforced only by their instructions** — every session runs with full access in auto mode, so a
  reviewer told not to edit, or a blind spec reviewer told what to read, can still do otherwise. A per-role
  permissions policy is parked. Surfaced by `2026-11-26-full-access-auto-mode`.
- **Stopped cards have no way out** — Card Moves has no move out of ■ stopped (redesign, rethink, narrow, drop,
  retry), a missing or blocked report has no kind of item waiting for you, and Drop isn't in Card Moves or the
  data model. Surfaced by a design review of the docs.
- **Picking a mockup version is undefined** — how the picked version's code reaches the card's branch, and one
  port per version for comparing side by side, since only the card has a port. Surfaced by a design review of the docs.
- **Ship's Approve item isn't built** — the docs make the push at Ship an Approve item (`PendingItem` kind `approve`),
  which Home would list. The code's Land on main button on the card page stands in for it, so Home lists a Ship
  card by its lane and opens the card. Surfaced by `2026-11-27-for-you`.
- **Spec's reason line names the wrong blocker while a question waits** — `reviewReason` and `signOffReason` in
  `packages/shared/src/laneActions.ts` check `turnRunning` before `pending`, so the bar says "Wait for the spec writer
  to finish" while the spec writer's question waits; `busyReason` says "Answer the spec writer first". Surfaced by the
  finish review of `2026-12-07-one-focus-per-lane-on-the-card-page`, where the stacked question sits right above it.
- **A chat test fails late in the evening** — `HELD` in `packages/backend/src/chats.test.ts` expects "so this is sent at",
  and the hive says "sent on Fri 11 Dec at 00:15" once the test's reset falls after midnight. The test's clock needs to
  be fixed, which edits a test: ask first. Surfaced by the checks of `2026-12-10-the-page-lines-up`.
- **Backend tests that fail under load on Windows** — in a full run they fail about one run in two, and pass when run
  alone: the git-heavy timeouts in `packages/backend/src/ship.test.ts` and `src/queue.test.ts`, and at times
  `src/restart/helper.test.ts`, `src/rulebook/index.test.ts`, `src/remote.attack.test.ts`, and, in two full runs
  on 2026-12-04, `src/push.attack.test.ts` (both) and `src/phone.test.ts`; in the frontend,
  `packages/frontend/src/pages/Tokens.test.tsx` "gives each round an id", which queries the rounds before they
  render. On 2026-12-08 two more full runs each failed one file that passed alone: `src/push.attack.test.ts` ("keeps
  another phone's endpoint, handed in as this phone's own, on this phone's row alone": 2 sealed pushes, not 1), and
  `src/forYou.test.ts` at import, when `CAN_SYMLINK` in `src/testing.ts` got `EPERM` removing its
  `hive-symlink-probe-*` folder. Cards that run their tests while Ship runs its own load the machine too.
  Each wants its root cause found and fixed. Surfaced by
  `2026-12-03-ship-runs-failing-tests-once-more`. `2026-12-08-ship-lands-when-no-test-file-fails-twice` moved
  `src/preview/apps.test.ts`, `ports.test.ts` and `windowsProcesses.test.ts` from fixed card-range ports to free ports
  from the system, and Ship now lands when no test file failed in both of its runs. Ship's two runs only hide the
  flakes from a landing.
- **A Stop during a server's start can leave it running on Windows** — the app runner's `stop` ends the shell's tree
  with `killTree` (`preview/shell.ts`): a scan for the marked processes, then `taskkill /T`. A Stop while a command
  such as `sleep 1; exec node …` is still in its `sleep` can miss the node that starts next, which then runs on in
  the worktree. In `apps.test.ts`, "is dropped by the servers' Stop, and keeps waiting through their Restart" hit it
  in both full runs on 2026-12-08: the node held the folder, and the test took about 220 s, most of it the `afterEach`'s `rmSync` retrying on `EPERM`.
  Fixed card-range ports had hidden it, since old leftovers on 5980 and 5981 kept a new node from binding. The test
  now stops what listens on its ports from inside the worktree before its teardown, as the hive's sweep does when a
  card leaves Try it, so the leak no longer fails it. The race in `killTree` stays: a real card relies on that sweep.
  The servers on 5980 and 5981, started on 2026-12-07 and 2026-12-08 by earlier runs, still ran then. Surfaced by
  `2026-12-08-ship-lands-when-no-test-file-fails-twice`.
- **`windowsProcesses.test.ts`'s Constrained Language Mode test failed in two parallel runs** — on 2026-12-08, with
  the three port test files run twice at the same time, "still lists the processes in Constrained Language Mode"
  failed in both: PowerShell's output didn't parse as the report. No port is involved. Two more pairs of parallel runs
  passed; in the second pair the same PowerShell call ran 6 more times in each run, and every output parsed. Surfaced by
  `2026-12-08-ship-lands-when-no-test-file-fails-twice`.
- **A press while the hive is down says "Failed to fetch"** — the browser's own words for a request that got no answer.
  On 2026-12-13 a Windows Update restart stopped the hive, and ☰'s Restart and update, pressed on the page Chrome kept
  open, showed only that. Nothing in `packages/frontend/src` turns a network error into the hive's words, such as "The
  hive isn't answering. It may be starting." Surfaced by a terminal session about that restart.
- **CLAUDE.md and the docs it loads are over 140k characters** — `CLAUDE.md` says to move another ARCHITECTURE section
  into `docs/architecture/` when they pass it, but `docs/ARCHITECTURE.md` has only its Overview left. origin/main held
  140,188 characters after `2026-12-14-folders-first-on-home`, and 140,383 with
  `2026-12-15-slim-bar-in-homes-in-progress-column`. What moves out of `docs/CONCEPT.md` or `docs/DESIGN-PRINCIPLES.md`
  instead, or a new limit, is the person's call. Surfaced by the merge of that card.
- **Build runs git in the hive's own folder for a card with no worktree** — Build's start calls
  `mergeMain(card.worktreePath!, base.ref)` (`hive.ts`) without a null check, and `git()` in `git/index.ts` passes
  `cwd: null` to `execFile`, so git runs in the process's folder. On 2026-12-15 the tester of "Slim bar on Home's In
  progress column" pressed Retry on a seeded Build card, which has no worktree, in the card's app. The app ran from the
  card's worktree, so `git merge main` ran there, merged the real repo's local main and stopped on a conflict in
  `docs/CONCEPT.md`. Land on main then refused for uncommitted work. `commitSpecChange` also skipped the spec keeper's
  commit without a note while the merge was open. Surfaced by a terminal session about that landing.
- **CLAUDE.md and its loaded docs pass 140k characters** — `CLAUDE.md` asks to keep them under 140k, and to move an
  ARCHITECTURE section out when they'd pass it. On 2026-12-15 they were already 140,395 on main (`docs/CONCEPT.md`
  92k, `docs/DESIGN-PRINCIPLES.md` 41k, `docs/ARCHITECTURE.md` only 3.8k of pointers), so no ARCHITECTURE section is
  left to move. The project mark's lines added 833 more. A longer section of CONCEPT.md or DESIGN-PRINCIPLES.md needs a
  file of its own, as `docs/architecture/` does for ARCHITECTURE. Surfaced by
  `2026-12-15-project-marks-one-size-on-the-name`.
