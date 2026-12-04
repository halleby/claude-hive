# Shared role rules in roles/shared/, and the card's size in every role that does its work

Rules several roles shared are now written once, in `roles/shared/talk.md`, `hands-off.md` and `sizing.md`, and the
role loader adds them after each named role's own text. The designer, spec writer, developer and reviewer now get the
card's size line the planner already got, and each has a short form for a minor or small card. The developer reports
only decisions the person might want the other way, and the reviewer reports only bugs it's confident of. Role prompts
lists "Shared by several roles" first. Extends `2026-12-03-size-and-route`. Spec:
`docs/specs/2026-12-03-review-the-role-instructions.md`.

## Detail

- **Words per role,** counted from each file's body without front matter, as `wc -w` counts them. "Session gets" is
  the own text plus the shared files that name the role: Talk 297 words, Hands-off 169, Sizing 113, 579 in all.

  | Role | Before | Own after | Session gets |
  | --- | ---: | ---: | ---: |
  | committer | 244 | 153 | 322 |
  | designer | 737 | 469 | 879 |
  | developer | 786 | 674 | 956 |
  | feedback-reader | 441 | 332 | 501 |
  | idea-draft | 281 | 202 | 371 |
  | phases-draft | 284 | 199 | 368 |
  | planner | 357 | 347 | 629 |
  | product-owner | 750 | 466 | 876 |
  | project-chat | 421 | 421 | 421 |
  | reviewer | 630 | 517 | 799 |
  | setup | 798 | 712 | 881 |
  | spec-amender | 407 | 312 | 481 |
  | spec-keeper | 706 | 605 | 774 |
  | spec-reviewer | 246 | 184 | 353 |
  | spec-writer | 549 | 243 | 653 |
  | **All** | **7,637** | **5,836 + 579 shared** | **9,264** |

- **Who gets which shared file** is held to `ROLE_TURNS` by `roles.test.ts`: `talk.md` names the roles with
  `set_status`, `hands-off.md` the roles with a report. A new role file that misses its rules fails that test.
- **A broken shared file** (unreadable, no front matter, empty title, summary or roles, or a role with no file) gives
  every role its error, so every turn fails before it starts and Role prompts shows the reason. Chosen over skipping
  the file, which would drop a role's rules in silence.
- **Riders get the whole text in their message.** The spec keeper, feedback reader and spec amender get `hands-off.md`
  after their own text, as their rulebook rules ride; `ROLE_TURNS[...].ridesIn` names the session that carries them,
  for the page. Rejected: sending a rider only what its host session lacks, since a host started before this change
  lacks the shared files.
- **The developer's size line sits before its merge line** ("Bringing in …"), after what the message asks, in every
  branch that starts a Build visit. In the plain branch that is right after the opening line; in the feedback and
  landing branches the opening line ends with a colon and introduces the person's words, so the line goes after them.
  The carry-on messages `resumeDeveloper` sends get none: the visit's first message carried it.
- **`PLAN_SCHEMA.tests` carries its description on the list,** not on its items, so Role prompts shows it, as it does
  `owns`. No schema changes shape: only descriptions changed, so no parser and no stored report changes.
- **The shared-file links on Role prompts take `--color-link`,** as DESIGN-PRINCIPLES says links do, where the mockup
  drew them in the accent text colour.
- **Rejected,** from the spec: keeping every rule in each file and only adding size lines (15 copies drift); one "Every
  role" file for all 15 roles (it gives the committer, the drafts and the blind reviewer rules that don't apply);
  picking talk and hands-off in code from `ROLE_TURNS` with no `roles:` list (the file wouldn't say who gets it); the
  signed-off Implementation strategy winning on a small card (three roles could staff one card three ways); the
  reviewer dropping bugs it can't confirm (it now lists them in its summary instead).
- **Known gap:** the spec's small-card baseline (Tokens per lane for three small cards, $20.65–31.33) can only be
  compared once a small card sized under these rules lands. Nothing checks it automatically.
- **Not applied here:** the spec's recommended changes to `~/.claude/skills/spec-format/` (`format.md` length and
  staffing for small cards, model aliases; `review.md` on small specs). They live outside the repo, for the person to
  apply.
- `project-chat.md` is unchanged: no shared file fits a chat, so it keeps its own ask and missing-tool rules.
