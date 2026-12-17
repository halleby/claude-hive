# Land on main is Ship's approval

The architecture docs now say Land on main is Ship's approval, as `docs/CONCEPT.md` (Ship, step 1) and the code
already did. `PendingItem` has no `approve` kind. A permission request auto mode passes on is a `permission` item in
every lane, which Home lists as "Allow <tool>?". Spec: `docs/specs/2026-12-16-land-on-main-is-ship-s-approval.md`.

## Detail
- **This reverses `2026-11-27-for-you`,** whose Detail said "The docs are right that pushing at Ship is an Approve
  item". That entry stays as written. The person chose the code's way in Refine.
- **Rejected: building the `approve` kind.** Land on main already asks first on Home, and Home lists a Ship card as
  "Ready to land on main." (`board/forYou.ts`). An Approve item would ask the same thing twice.
- **The owed item "Ship's Approve item isn't built"** is gone from `docs/CLAUDE_TODO.md`.
- **`severe` and `loop` stay listed and unbuilt** in `data-model.md`'s `PendingItem` row, and so does api.md's
  "decide", which answers them. No code makes either kind yet.
- **api.md's answer route** names `allow { allow }` in place of "approve": `Hive.answer` refuses a permission's answer
  without `allow` (400, "Send allow.").
- **`restarts-and-long-waits.md` names questions only.** A late answer to a question starts a new turn. A late answer
  to a permission starts none.
