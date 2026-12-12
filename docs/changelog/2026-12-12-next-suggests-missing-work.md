# Next suggests the work your repos list, and Up next is Next

Up next is now Next, and stands first on Home, open until you fold it. The same ranking also suggests up to three
pieces of work per project that its TODO files, `docs/CLAUDE_TODO.md` or a changelog Detail list and no idea or card
covers yet. Add makes one an idea; Decline drops it, and the ranker is told never to suggest it again. Builds on
`2026-12-12-up-next`.

## Detail

- **The rename is everywhere but the earlier entry:** page words, the routes (`/api/next`, was `/api/up-next`), the
  event (`next.updated`), the settings keys (`next`, `nextAuto`), `next/` in the backend and `NextList`, `useNext` in
  the frontend. `moveOldSettings` copies `upNextAuto` into `nextAuto` once at startup and deletes `upNext` and
  `upNextAuto`, so Auto mode survives and the old order is ranked afresh. `2026-12-12-up-next` keeps its name.
- **Rejected: the ranker reading code, or getting tools.** It reads text it doesn't control, so it stays without
  tools, and a session that greps repos would cost far more than a ranking. What it reads instead is what the repos
  already say is open: the three notes files, the last ten commit subjects, and now the `## Detail` sections of the
  eight newest changelog entries and the titles of the last 20 landed cards, so it doesn't suggest what landed.
- **Only files named `YYYY-MM-DD-*.md` count as changelog entries:** a `README.md` in the folder would sort above
  every date and take a newest entry's place.
- **The changelog cap is 4,000 characters per repo.** Measured on the 22 projects on 2026-12-12: the eight newest
  Details are about 16,000 characters per repo and 260,000 in all, against about 107,000 for every notes file. With
  the cap, one ranking reads about 45,000 tokens, up from about 30,000. A repo with no `docs/changelog/` reads none.
- **Every project is in the message now,** with an id `p1`, `p2`… for its suggestions, even one with no idea that can
  start, since its notes can still list work. So a hive with projects but no ideas still ranks; only a hive with no
  project starts no session (basis `"none"`).
- **The declined list sits outside the basis.** It is appended after the hash, so Decline starts no ranking. The list
  keeps the newest 50 per project, in `nextDeclined`.
- **Dedupe is by title only** (`sameWork`: case, spacing and punctuation don't count), against ideas, cards in
  progress, landed cards and declined suggestions of the same project, checked when the ranker ends, so an idea added
  meanwhile counts. The page also hides, at once, a suggestion whose title a card of its project has since, and Add
  refuses it with 409, so an idea typed while the limit holds isn't added twice. The ranker is told to skip the same
  work in other words; nothing in code catches a paraphrase.
- **A suggestion keeps its id while the ranker keeps suggesting it,** so an Add or Decline pressed during a ranking
  still finds it. One that a new ranking dropped answers 404 "That suggestion is gone: Next ranked again since."
- **A failed, stopped or blocked ranking keeps the last suggestions,** as it keeps the last order.
- **Next's fold is per browser** (`hive.nextFolded`), one store for the page, as Home's project folds are. Folded,
  its head keeps Rank again and says how many ideas and suggestions wait.
- **Tests whose behaviour the change reverses were rewritten:** `next.test.ts`'s "starts no session with no idea that
  can start" is now "starts no session with no project", beside a new "ranks a project with no idea that can start";
  `rank.test.ts`'s "leaves out a project with nothing to start" is now "lists every project".
- **Not verified:** a live ranker turn. The schema, the message and the parsing are tested with the fake runner, but
  nobody has yet read what Sonnet suggests from the real repos, nor measured a real ranking's tokens.
