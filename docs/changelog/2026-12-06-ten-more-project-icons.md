# Ten more project icons

A project's icon now comes from 58, not 48: Credit card, Dumbbell, Heart pulse, Inbox, List checks, Pencil, Person
standing, Plane, Smile and Timer join the picker, picked for the owner's repos (a subscriptions app, a lifting app, a
health app, a capacity app, a todo app, a sketching app, a movement app, a shift app, a day planner and a focus timer).
The set is 105 icons.

## Detail
- **Exported from the kubai-icons line set** (stroke 2, outline, `currentColor`) with the skill's tools, run from a copy
  outside the repo, as `src/icons/README.md` says. `icons.json`'s `projects` group and shared `PROJECT_ICONS` list them
  in id order.
- **The owner approved the pinned counts changing:** shared `index.test.ts`'s list of 48 became 58, `icons.test.ts`'s
  file count 105, and `Projects.test.tsx`'s radio and icon counts 58.
- **The picker's grid stays 12 across,** now five rows, the last of ten; 7 across on a phone.
- **A rollback to an older hive** backfills an icon id it doesn't know, so a project set to one of the ten loses it
  there.
- **ARCHITECTURE.md said `svg/ (93 files)`** while the set held 95; it now says 105.
