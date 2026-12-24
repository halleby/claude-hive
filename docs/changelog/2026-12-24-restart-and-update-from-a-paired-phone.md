# Restart and update from a paired phone

A paired phone shows "Update available · 3 commits" at the top of Home, and ☰ holds Restart and update. The phone can
update and restart the hive, cancel, and press Restart now. Restart and update and Restart now ask first there.
Until now all of it was the desktop's alone (`2026-12-02-restart-and-update-from-the-page`).

## Detail
- **This opens a security limit, by the owner's choice:** the press makes the computer run git, a typecheck, a build and
  sometimes `npm install`. They were offered three scopes: everything with a question first, everything but Restart now,
  and only looking. They picked everything. `/api/remote*` and `/api/adb*` stay the desktop's.
- **An unpaired phone still gets nothing:** `/api/restart*` now passes the guard as every other route does, over https
  with a paired phone's cookie. Without one it gets 401 instead of 403.
- **No path of the computer's reaches a phone** (`restart/phoneView.ts`): a failed check's output, git's own words in a
  failure or refusal, a rollback's output, the helper's log and the commands that start the hive by hand. The
  restarting event sent the last two to every phone's stream before this, though the phone's page never showed them.
- **A failed check closes on the phone only.** Its output is kept nowhere but in the hive's memory, so a Close from the
  phone would lose it before anyone read it. The phone offers Try again instead. Home's line after a rollback does close
  for every page, since the helper's log keeps that output.
- **The question follows the phone, not the width:** a paired phone held sideways has the desktop's layout and still asks.
  A narrow window on the computer has the phone's layout and doesn't ask.
- **The notice isn't in the phone's header:** that row never wraps and is full. On pages other than Home, ☰ has it.
- **Not verified:** a restart pressed on a real phone over Meshnet. The page was looked at on fake data at 390px and
  sideways, and the guard, the phone's view and the event stream have tests over the Meshnet listener.
