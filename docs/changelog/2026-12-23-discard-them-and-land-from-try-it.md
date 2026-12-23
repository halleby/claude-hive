# Discard them and land from Try it on Home

Home's confirm row for Accept & land on main offers Discard them and land when the card's worktree has uncommitted
work, as Land on main's row does in Ship. One press accepts the card, throws the work away and lands it. Before, the
row greyed the button and sent you to press Accept, then Discard them and land in Ship. Ported from Martin's `f96296a`.

## Detail
- **One request, `accept { land: true, discard: true }`.** `discard` without `land` is a 400. The discard runs after
  every landing check passes and once the app has stopped, so a file the app writes as it stops goes too. A refused
  check discards nothing, and the card stays in Try it with its app running. A git failure in the discard itself
  leaves the card in Try it with its app stopped.
- **Home only.** The card page's Accept & land on main doesn't read the ship plan, so it has no place to show the
  files a discard throws away. Its refusal still says "Press Accept, then Discard them and land in Ship, or send the
  card back."
- **The fork's own questions stay:** a step still owed and an unfinished setup are asked and sent (`owed`, `untested`)
  on this press too.
- **Edited test:** `LandConfirm.test.tsx`, "never offers Discard them and land…", which pinned the old behaviour.
