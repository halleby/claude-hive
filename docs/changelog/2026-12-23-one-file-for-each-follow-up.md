# One file for each follow-up

Claude's follow-ups in this repo are one file each in `docs/follow-ups/`, in place of the one `docs/CLAUDE_TODO.md`.
Two cards that each noted or finished one met in the same lines there: that file was in 10 of the last 13 merge
conflicts, and the only file in 6.

## Detail

- `CLAUDE.md` has the rules (Follow-ups). The three open items moved over with their words unchanged.
- Next still reads `docs/CLAUDE_TODO.md` too, since other repos have one. It reads all the files of `docs/follow-ups/` as
  one text, so the ranker's cut at 12,000 characters holds for all of them together.
- `next-suggests-missing-work` and other older entries name `docs/CLAUDE_TODO.md`: they say what was true then.
