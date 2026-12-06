# Seven of Martin's commits since 2fa3303, ported by hand

The fork now has the behaviour of seven of the 26 commits on Martin's main since `2fa3303`
(`2026-12-01-upstream-through-2fa3303`), each fitted to the fork's Pause, skins, line icons, shared role rules and
Windows support: Sign off & pause, one hive per database, project order, password managers off text fields, talk
turns that run again when the usage limit lifts, narration in the chat, and a silent empty Home. No merge commit marks
upstream as merged: the next update reads this entry to tell which commits are in.

## Detail

- **`23addbd` Sign off & pause.** Built on the fork's Pause (`2026-12-04-pause-a-card`), not Martin's separate `paused`
  column: `CardPause.signoff` marks it, written in the sign-off's own lane move, so the paused span opens on the new
  lane's visit. Nothing starts at sign-off, not even held: Resume starts the planner (an amendment's diff read again)
  or, with Plan left out, the developer, which brings in main then. Back to Spec is offered beside Resume only on such
  a card, and starts no turn. Rejected: Martin's "Plan · paused" Home entry and its notification exception (two pause
  states would disagree), and starting the planner at sign-off for Pause's gate to hold.
- **`43dbc0d` one hive per database.** `db/lock.ts` as Martin wrote it (`hive.db.lock`, an exclusive SQLite lock the
  system lets go however the process ends, `taskkill /F` included). The claim and the port probe come before anything
  reads the database, the restart record included. Landing test runs end with the hive through `shell.ts`'s
  `killTreeSync`, never Martin's `process.kill(-pid)`. The setup role's two lines name Git Bash's `sh` on Windows. The
  restart helper already copied only `hive.db`, `-wal` and `-shm`; a test now says it never copies the lock.
- **`5f34c53` project order.** Martin's `position` column, `fillSlots` and `useProjectReorder`, with the fork's fits:
  the grip is the line icon `grip-vertical` (`controls.reorder`) drawn with `Icon`; the lifted heading takes the
  popover's depth; positions are custom properties set with `style.setProperty`, the one recorded exception to "No
  inline styles"; the slide follows `useReducedMotion()` through `data-still`; `--reorder-grip-width` and
  `--reorder-slide` are role names pointing at primitives, so the slide is `--dur-1` (120 ms), not Martin's 160 ms.
  Reordering lives only on Home's In progress column, hidden below 60rem and on the phone.
- **`d540053` password managers.** `TextField` is the one-line twin of `TextBox` (`2026-11-29-text-box-keys`); both
  spread the ignore attributes after the caller's props. Ten fields swap to it, the Pair page's passphrase included,
  which isn't in Martin's commit. A source check fails on any other text `<input>`.
- **`a2f807b` retry when the limit lifts.** Revisits `2026-11-30-usage-limit-hold`: talk, setup and project chat turns
  that hit the limit set the hold and run again at the lift. Only a Refine, Mockup or Spec reply's hit counts its limit as notified, since its card's Stuck notification told the person; a setup's or a project chat's marks nothing, so the first hands-off card that waits on it still sends the Usage limit notification (Martin's quiet hit marked all three, which left cards waiting in Plan, Build or Check with no notification after a setup or a chat found the limit; the person chose this in Check). Fitted to Pause: a paused card keeps its retries,
  setup's included (a setup passes Pause's turn gate, so the retry checks the pause itself), and Resume runs them last
  when no hold stands. Fitted to the restart gate: the field clears first and the gate holds the turn as a held row.
  The retried turn takes the options `optionsFor` picks, not Martin's two-way choice.
- **`bead3fd` narration.** The installed SDK (0.3.332) doesn't declare `narration_block_indexes`, so it is read
  defensively. The reply-after-`set_status` rule is one bullet in `roles/shared/talk.md`
  (`2026-11-30-talk-lane-ready-or-waiting`); the three role files keep only their own tool order. Narration doesn't
  reach past turns' chat lines or the Sessions feed.
- **`7b6466b` silent empty Home.** Taken as `2026-12-02-home-comb-removed` said to: the desktop's and the phone's
  "Nothing is waiting" lines are gone. "Nothing is working right now." and "Nothing in progress." stay.
- **Found in the visual check:** the Spec lane bar squeezed "Reviewed: you can sign off" to a word a line once it held
  one more button. `.state` and `.states` in `LaneBar.module.css` now take `flex: auto`, so the buttons wrap below
  instead. Home's entry filter (`ENTRY_ACTIONS`) had to list `signoff-pause` too.
- **Not verified here:** a real usage limit and a real Restart and update from a worktree; the tests cover both. A
  paused card at sign-off also shows Pause's own drawn line, "You paused the card at 09:29.", under the sign-off note.
- **The other 19 commits** are the card "Bring in Martin's Check tester, test data and Park", or stay out: the comb,
  Tailscale, the iPhone app and the lane strip colours.
