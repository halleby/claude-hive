# The accepted answers and ideas, 2026-12-23 and 24

The four reviews of 2026-12-23 ended with seven questions and 31 ideas. The answers came the same evening: yes to every
idea, and to the questions as listed here. This is the log of building them, on `claude/project-thread-h2xdgu`, cut from
main at `aff499f`. Each changelog entry holds its own decisions, rejected ways and gaps in full.

## The answers

| Nr | What | Changelog entry | Decided on the way |
| --- | --- | --- | --- |
| Q | A spec change that adds or moves a step into Build asks first | `2026-12-23-new-build-steps-ask-you` | Each step change is taken on its own |
| Q | A paused card in Build stays still when its setup ends | `2026-12-23-a-paused-build-stays-still` |  |
| Q | A setup that hits the plan's limit in Build runs again by itself | `2026-12-23-build-waits-for-a-setup-at-the-limit` | Stop ends the wait |
| Q | A chat reply waiting for the limit survives Make it an idea | `2026-12-23-a-waiting-chat-reply-survives-a-draft` |  |
| Q | Dropped in words in every Card state | `2026-12-23-dropped-shows-in-words` | `2026-12-24-dropped-tile-says-it-once` then took away a second icon the look found |
| Q | Shorter Good buttons | `2026-12-23-shorter-good-buttons` | The words moved to the line under the buttons |
| Q | History keeps a picture of the mockup | `2026-12-23-the-picked-mockup-keeps-its-picture` | Drawn in the installed Chrome or Edge, with no way out to the network |
| + | Review & sign off on Home's closed row | `2026-12-23-review-and-sign-off-on-the-closed-row` |  |

The phone check the function review left open, the hive's mark and not a bell in the phone's status bar (card
`51b4da0a`), was answered the same evening: it is fine now.

## The ideas from the reviews

| Nr | What | Changelog entry | Decided on the way |
| --- | --- | --- | --- |
| 1 | Spec's review starts by itself | `2026-12-23-the-spec-s-review-starts-by-itself` | The first time only. Sign off stays a press |
| 2 | Small cards take the recommended answers | `2026-12-23-small-cards-take-the-recommended-answers` | A question with nothing marked still asks |
| 3 | Land by itself, per project | `2026-12-23-a-project-can-land-by-itself` | Off by default. In this repo most cards change a doc `CLAUDE.md` imports, so most still wait for a press |
| 4 | One file for each follow-up | `2026-12-23-one-file-for-each-follow-up` |  |
| 5 | One full test suite at a time | `2026-12-23-one-test-suite-at-a-time` | A landing's run goes before a session's |
| 6 | An API outage costs no night | `2026-12-23-an-api-outage-costs-no-night` | No notification during the wait. The committer keeps three tries, since a landing holds its project |
| 7 | A slow app gets a second start | `2026-12-23-a-slow-app-gets-a-second-start` |  |
| 8 | A docs-only conflict skips Check | `2026-12-23-a-docs-conflict-skips-check` |  |
| 9 | Each How-to-verify bullet says who checks it | `2026-12-23-each-bullet-says-who-checks-it` | The words stand in the bullet, so the spec is still plain Markdown |
| 10 | No card stands still unseen after a start | `2026-12-23-no-card-stands-still-unseen` |  |
| 11 | A landing never leaves the branch | `2026-12-23-a-landing-never-leaves-the-branch` | Main is merged into the branch, and the tests run only on a tree equal to the squash |
| 12 | One write to main at a time | `2026-12-23-one-write-to-main-at-a-time` | A Save or a step's line during the tests keeps their result |
| 13 | Every role's model has a price | `2026-12-23-every-role-s-model-has-a-price` |  |
| 14 | A full Content-Security-Policy | `2026-12-23-page-content-security-policy` | The pre-paint script is let through by its hash |
| 15 | A phone unused for 90 days expires | `2026-12-23-unused-phones-expire` | A notification isn't use |
| 16 | Sign out one phone | `2026-12-23-sign-out-one-phone` |  |
| 17 | A landing names the instructions it changes | `2026-12-23-a-landing-names-changed-instructions` | When in doubt a file counts |
| 18 | Git takes every path as written | `2026-12-23-git-takes-every-path-as-written` |  |
| 19 | Leftover listeners end with all they started | `2026-12-23-leftover-listeners-end-with-all-they-started` |  |
| 20, 21 | `npm run look`, and contrast and targets measured on the drawn page | `2026-12-23-look-at-every-page` | No new dependency: Playwright came with the tester's browser |

## From Martin's hive

Judged up to `60e19e2`. Each was read in his repo, then written again on this fork's code and skins.

| Nr | What | Changelog entry | Decided on the way |
| --- | --- | --- | --- |
| 22 | Pasted images (`a079965`) | `2026-12-23-pasted-images` |  |
| 23 | Files with @ (`9ce2cda`) | `2026-12-23-file-list-with-at` | Files git ignores are never listed |
| 24 | The bin (`b791d55`) | `2026-12-24-deleted-cards-go-to-a-bin` | Built on this fork's Pause, so a restored card resumes in the same session |
| 25 | A project chat starts, edits and reads cards (`5a51b48`, `f53c525`) | `2026-12-23-project-chat-starts-and-edits-ideas` | Reading is `2026-12-23-project-chat-reads-cards` |
| 26 | Commands with / (`d568b13`, `47fd72c`, `b0036d9`, `21c2634`, `1022db1`) | `2026-12-23-command-list-with-slash` | The two reading words are `2026-12-24-hive-list-and-hive-read`. Their rows are two lines, where Martin's list widens |
| 27 | Stats (`61936be`, `f50ce1e`) | `2026-12-23-stats-page` |  |
| 28 | Usage windows side by side (`62ddfed`) | `2026-12-23-usage-windows-side-by-side` | Without its several-machines parts |
| 29 | A scratch folder for each chat (`2e4744b`) | `2026-12-24-a-project-chat-makes-files-in-its-own-folder` | A hook holds the file tools to the folder. Files is hidden while the folder is empty |
| 30 | Chat about this closes at the press (`be6cc19`) | `2026-12-23-chat-about-this-closes-at-the-press` |  |
| 31 | Waiting project chats on Home (`60e19e2`) | `2026-12-23-waiting-chats-on-home` | The question is read on Home and answered in the chat |

## How each was done

- **Research:** the area's file in `docs/concept/` and `docs/architecture/`, its changelog entries, and Martin's commit.
- **Spec:** the idea's own words in the review it came from. CONCEPT, ARCHITECTURE and DESIGN-PRINCIPLES changed with it.
- **Build:** the larger pieces grew on side branches of their own (`ideas/stats`, `ideas/chat-tools`, `ideas/composer`) and were merged here.
- **Verify:** new tests for each, the affected suites, and the pages looked at in a browser in the four skins, light and dark, at 1440 and
  390 px. `look/drawn.test.ts` measures contrast and target sizes on every page.
- **Review:** each piece was read again before its commit, and an automated security check read the commits.

## What the checks found, and the fix

- **An image marker could make the hive read thousands of files.** A message now reads only what it sends, each file once,
  and a text with over 50 markers is refused.
- **What may land with no press had gaps.** A card could change an instruction file behind a symbolic link, a linked folder,
  an import that ends in `#` or a backtick, or an escaped `@`. The reader now tries every place an import may end, with
  bounded work, and counts a file when it can't tell. A restart can't turn a landing nobody pressed into a pressed one.
- **A docs-only conflict could skip Check with an instruction change unseen.** It no longer does.
- **A project chat's tools act on words.** Code can't tell your ask from text the chat read. So the limits protect you: only ideas
  made from that chat, only while they are in Ideas, at most three starts a reply, and a line in the chat for each.
- **Two fresh reviews at the end** read how the pieces work together, one the server and one the page. They found 16 faults,
  2 medium and 14 small, and all are fixed with a test each (`2026-12-24-pieces-that-met`). The two medium ones: a restart
  swapped the words of a project chat's reply and its idea form, and an idea restored from the bin could forget what it
  waits for and read ready.
- **The look** found phone controls under 44 px, muted words at 4.34:1 on a highlighted row, and "Dropped" marked twice.

## Existing tests changed

None was skipped. Each pinned behaviour that an accepted change replaced, or an exact list that grew.

| File | Tests | Why |
| --- | --- | --- |
| `pause.test.ts` | the three about a setup's end while paused | A paused Build starts nothing |
| `usageLimit.test.ts` | the reviewer's tries, the blind review's tries, the setup at the limit in Build | A day of tries; the setup runs again |
| `chats.test.ts` | "clears the retry when Make it an idea runs", "puts a question on the chat, not on For you" | The retry stays; the question is on Home |
| `size.test.ts`, `laneActions.test.ts`, `Card.test.tsx` | the recommended Good's label | Shorter buttons |
| `projects.test.ts`, `app.test.ts` | exact answers and one refusal's words | `landByItself`, `chats` and the full page policy |
| `roles.test.ts` | tool lists, role counts, the project chat's rule on files | New tools, one new role, the scratch folder |
| `git/index.test.ts` | `changedByHand`'s call | It takes the branch |
| `preview/ports.test.ts` | one time limit, 20 s to 60 s | It failed on a busy computer only. This one is looser |
| `PendingCard.test.tsx` | the message box's tests; "Back to the question restores the options…" removed | The question closes at the press, with no way back |
| `ForYouEntry.test.tsx`, `ProjectChat.test.tsx` | Chat about this | The same |
| `CommandList.test.tsx` | the rows each list shows | The two reading words |
| `DeleteCard.test.tsx` | the two about what was left behind | The branch goes an hour later, from the bin |
| `CardTile`, `CardMenu`, `IdeaItem`, `Board`, `Ideas` tests | what the replaced `deleteCard` answers | The answer is the bin's entry |
| `commandList.test.tsx` | "works on Home, through the entry's own press" | It also checks that a second pick waits |
| `visits.test.ts` | set-up only | A session row has the new `afterRetry` field |
| `HeaderMenu.test.tsx`, `icons.test.ts`, `pageWidth.test.ts` | link, icon and page lists | Stats and Bin |
| `phoneKeyboard.test.ts` | the idea form taken off one list, with a test of its own; one test reads the whole file | Its fields scroll at every width |
| `TryItFeedback.test.tsx`, `mockup.test.ts`, `ship.test.ts` and others | set-up and imports only | |

## Not checked

- No test calls Claude, so no real session has read a pasted image, run a command from the list, made a file in a chat's
  folder, or used the new reading tools.
- Nothing was tried on a real Android phone: Add a photo, Sign out one phone, and the 90 days.
- An answer's images follow as a second message. A Retry or a restart between the two loses the images, not the words.
- Bash isn't held to a chat's scratch folder, only the file tools are, and the folder has no size limit.
- Stats leaves out Next's rankings, project chats and usage reads.
- Hive notes and Home's one-line question show `**` as typed. Seen, not changed.

## The full run

On 2026-12-24, on the code with all 16 fixes, one suite after the other. The type check of all three packages and the page's
build pass.

| Suite | Files | Tests |
| --- | --- | --- |
| shared | 22 of 22 | 286 passed |
| page | 201 of 201 | 3873 passed |
| server | 164 of 165 | 3339 passed, 7 skipped |

The one file is `look/drawn.test.ts`: a made-up card hadn't reached Try it when its time ran out, so its 2 tests were skipped.
Run alone, both pass. The other 5 skipped tests skip themselves on this computer.
