# The ProjectChat URL checks wait for the navigation, and file-database tests close before deleting

`ProjectChat.test.tsx` no longer fails now and then in a full frontend run on a busy machine, so it no longer fails a
Ship run by chance: three full runs in a row passed 1,856 of 1,856. And a failing assertion in `projects.test.ts`'s
file-database tests now shows itself on Windows, instead of an EBUSY from deleting a folder whose database was left
open. Follows `backend-suite-passes-on-windows`, which listed both as left for later.

## Detail
- **The URL checks:** every check of the page's address in `ProjectChat.test.tsx` now waits for it with `waitFor`, as
  two already did since `line-icons`: React Router commits a navigation in a transition, so right after Send, New chat,
  Enter or a deleted chat the address could still be the old one. In two full runs before the change, 2 of these
  failed on the old address. The expected addresses are unchanged.
- **"Leaves focus where you put it":** it waited one `act` flush for the refetch a `projectChat.updated` starts; it now
  waits for the refetch call, flushes its answer, and only then checks that focus stayed where the test put it, so the
  check still covers a refetch that steals focus.
- **The file databases:** `projects.test.ts` tracks each file database a test opens (`track`) and closes them all,
  open or not, before the folder is deleted (`closeFileDbs`, then `removeTemp`): the backfill-on-open tests in
  `afterEach`, and "turns on every project in a database from before the column" in its `finally`.
- No assertion was removed or loosened.
