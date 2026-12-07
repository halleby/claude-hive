# Hive sessions write in ASD-STE100

Every role but the committer now gets `roles/shared/writing.md`: ASD-STE100's rules in their pragmatic form, for the
text the person reads. The person's global CLAUDE.md already asked for it, but sessions often let role text win over
it. Role prompts lists "Writing for the person" with its 16 roles. Spec:
`docs/specs/2026-12-07-hive-sessions-write-in-asd-ste100.md`.

## Detail

- **The project chat gets a shared file for the first time.** `2026-12-04-shared-role-rules` left `project-chat.md`
  with none, since no shared file fit a chat. This one fits.
- **The committer is left out.** Commit messages keep the repo's commit style.
- **No checker.** Nothing in code checks the text, and no session calls `validate_ste`. The file tells a session not
  to load a skill for these rules and not to call a tool to check its text. The `asd-ste100` skill's description
  triggers on "ASD-STE100", so without those lines a session could load it on every turn. Other skills, such as
  impeccable for the designer, load as before.
- **The form stays the role's.** The rules set how a sentence reads. The role's instructions, `format.md` and the
  report schemas still set sections, headings, lists and fields.
- **Riders get the text twice.** The spec keeper, feedback reader, spec amender, idea draft and phases draft get
  `writing.md` in their message. A host session started after this change also holds it in its system prompt. That
  repeats 219 words (`wc -w` on the body), as `hands-off.md` already does.
- **Sessions already past their first turn** keep their old system prompt. They get the rules only through rider
  messages: the spec keeper's batches and an amendment's turn.
- **`roles.test.ts` holds the list:** `writing.md` names every role file but `committer`. A new role file fails that
  test until someone decides whether it writes for the person. Five existing assertions now name `writing`; the person
  approved those edits in Spec.
- **Not verified here:** whether a live session's replies follow the rules. The spec's last How-to-verify bullet (ask a
  project chat a question) needs a real session.
- **Rejected:** copies in `talk.md`, `hands-off.md` and `project-chat.md` (three copies drift); one file for every role
  with the committer; leaving out setup, tester and seeder (their notes and `made` lines show on the card).
