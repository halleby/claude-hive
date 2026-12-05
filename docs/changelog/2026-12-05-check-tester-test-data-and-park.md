# Check tests in a browser on test data, small bugs ride along, and Park sends a card back to Ideas

Check now runs a seeder and a tester after the reviewer, for a card with a page to open, and Try it opens on the
seeder's test data. A small Check bug rides along to the next trip to Build, and Ship shows what nobody tried when the
route leaves Try it out. Park sends a card back to Ideas with its work kept, and the planner can say a card has to
wait. Nine of Martin's 26 commits since `2fa3303` are ported by hand, with his specs as the design
(`docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md`).

## The 26 commits

| Commit | Where it goes |
| --- | --- |
| `8afeec3` tester in Check · `185e44c` data put back exactly · `892ee29` seed before the tester | This card |
| `251fea8` seeder and `.hive-data/` | This card, without the role lines and `RolePicker` |
| `795550a` small bugs, keeper weighs a code fix | This card |
| `88f1ca6` skip Try it | This card takes Ship's Try it skipped section only |
| `adda7e3` Park · `cd3e4dd` Park in ☰ · `c2e6f4b` planner wait | This card |
| `23addbd` Sign off & pause · `43dbc0d` one hive per database · `5f34c53` project drag · `d540053` password managers · `a2f807b` chats rerun after the limit · `bead3fd` narration · `7b6466b` silent empty Home | The second card |
| `b17d509`, `6f6f2e2`, `775f990` Tailscale and the iPhone app | Left out: the fork reaches the phone over Meshnet, as an Android app |
| `3840eb9`, `11c1a57` Home's comb | Left out: the fork removed the comb |
| `7d9bc85`, `8d84c0d` lane strip colours | Left out: the skins own every colour |
| `c8ae15d` band on History · `d845566`, `605b7be` Projects selector | Left out: not picked |

## Detail

- Pause and the route: this card extends `2026-12-04-pause-a-card` and `2026-12-03-route-leaves-out-lanes`. Pause holds
  the tester's run and the seeder's turn, Park works on a paused card, and the route, not the spec, says Try it is
  skipped.
- Martin's `paused` field and `resume` action (`23addbd`) mean something else than the fork's Pause. Nothing was ported
  from his current `hive.ts`: each feature came from its own commit's diff. `skippedTryIt`, `movedOn`, `pastCheck`,
  `nothingToTry` and his `Nothing to try:` spec line are left out, since two ways to skip Try it would disagree.
- Rejected: a real merge of Martin's main. The fork's skins, Pause, route and Windows code conflict throughout.
- Rejected: Park rebuilding the worktree from the kept branch. A card that starts again begins fresh, on a new branch
  `hive/<slug>-<n>`. History keeps the earlier start.
- Rejected: hooking the tester's run into each fork path separately. `runTesterTurn` is the one starter, and `startTurn`
  refuses a tester turn whose run isn't up.
- Rejected: bundling Playwright's own Chromium. The tester opens the installed Google Chrome, and nothing is downloaded.
- Rejected: small bugs failing the round on a card whose route leaves Try it out. They are listed in Ship's Try it
  skipped section instead.
- Check seeds before the tester even when the route leaves Try it out. Martin's `88f1ca6` skips the seeder there. Here
  the tester is then the only check of the bullets.
- Bullet parser: `howToVerify()` in shared `specChapters.ts` is the one parser for the tester, the ticks and Ship. Where
  Martin's parser differed, the fork's rules were kept: a lead-in paragraph before the first bullet, an unindented code
  fence inside a bullet, an indented label line, a case-insensitive label, a fence that holds a look-alike label, and
  sub-bullet indentation in the markdown. The bullet keys are unchanged, so stored Try it ticks still match.
- The guide's file is `verifyGuide.ts`. `testGuide.ts` collides with `TestGuide.tsx` on Windows, which has a
  case-insensitive file system.
- Windows: `COPYFILE_FICLONE` falls back to a full copy on NTFS, so a large `.hive-data/` costs time and disk.
- Windows: the put back retries `EBUSY`, `EPERM` and `EACCES` 10 times over 5 s, then keeps the copy and writes
  "Putting the local data back failed". Park's worktree removal retries the same way, and a removal that still fails
  finishes the Park with a note, since git then no longer knows the folder.
- The startup put back is an awaited step in `server.ts`, before `recoverAfterRestart`. It stands in for Martin's
  deferred-turn machinery (`a2f807b`), which this card doesn't take. Try it's seeder on the limit ends with a plain line
  and Retry, and doesn't set the hold.
- The tester's browser tools are an allowlist (`BROWSER_TOOLS`). `browser_run_code_unsafe` and `browser_file_upload` are
  refused for the tester. This is a security choice beyond Martin's, since a page the tester opens could ask for either.
- `@playwright/mcp` is pinned at 0.0.86 and run with the hive's Node and `cli.js`, under `strictMcpConfig`.
- Park's icon is `undo-2`, the icon of Back to Spec and Back to Build.
- Park is in ☰ on the card page only, at every width. Martin's Park on History, Sessions and Tokens (`c8ae15d`) and in the
  phone's Card sheet (`b17d509`) is left out.
- A path review of every start and end of a tester's or seeder's turn, and of Park, found these, each fixed with a
  test in `testerPaths.test.ts`: a folder Windows holds no longer leaves a tester's run up (its cleanup only logs); a
  Park whose checkpoint fails puts the tester's copy back into the worktree it keeps, since the spec's "the copy is
  dropped, since the worktree goes" holds only once the worktree is gone; a copy a failed put back kept goes with
  the worktree, and Start drops any left behind; Resume waits while a stopped turn or a put back still runs; a seed
  that stood down for a failed Park, or that a paused card holding another turn couldn't hold, ends as didn't finish.
- Check seeds only once `testerPlan` says run, as `892ee29` orders it. A card whose tester never runs keeps Try it's
  seeding. A setup again that didn't finish wakes a tester that waits for it.
- The later-visit note keeps `892ee29`'s words, "the seeder runs only the first time a card enters Try it", though a
  card whose tester ran was seeded in Check.
- History reads every `size` event, so a parked card's earlier size stays in its size line and its "Expected for a
  <size> card" row. The card page reads only the current start's.
- Small bugs skip an amendment's first Build visit, as in `795550a`: its plan starts fresh, and the next reviewer
  reads the whole branch again. A Send back that goes straight to Build carries them.
- A stopped or failed tester turn offers Retry only, as a stopped or failed reviewer does. A blocked or missing
  report, such as from a tester with no Chrome, offers Retry and Move on.
- Not covered by verification: a live run on a real card with a real Claude session and Chrome. Check's own tester and
  Try it on this card are the first such run.
