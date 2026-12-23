# Parallel questions, and safer Drop, moves and restarts

Two questions asked at once no longer hide each other: answering one shows the next. Drop and Delete never take an idea
that stopped waiting for the card meanwhile. A move to another lane checks the next role first, so a broken role file
refuses the press and doesn't strand the card. A restart check that throws ends the restart, and the hive goes on.

## Detail
- **Questions:** an answer to one of several sent "nothing waits" to the page, so the card read working with a question
  still open. In a project chat, a second question while one waits is denied with the reason, since a chat holds one.
- **Drop and Delete** mark the whole chain of waiting ideas until they end. An edit of an idea's Waits for, and its
  Start, are refused meanwhile. The marks go when the delete fails.
- **Moves:** Back to Spec, Back to Refine and Narrow the scope load the next role and its options before they move the
  card (`checkedOptions`). Start does it before it makes the worktree.
- **Waits for Claude's API** also refuse Edit on your Send back words, and Send back itself.
- **Prepare it again** is refused while the card lands or is queued.
- **Answers you gave in Check survive a restart** also when the card had a step of its own to answer for.
- **The restart:** `runChecks` could throw, for example on a lockfile another program held. The gate then held every
  turn back until the hive was closed by hand. It now ends as a failed check.
- **Adb tests** take their free port below the range the system hands out, so no other test's server gets it.
