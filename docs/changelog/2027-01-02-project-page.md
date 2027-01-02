# A page for each project, opened from its name

Press a project's name, in the sidebar, on Home or on the Board, and its own page opens: a short brief of what it is,
how its cards stand, its cards in progress and its chats, with the idea to start next, its ideas and what Next suggests
beside them. Chat and Ideas lead back to it by the project's name under their title.

## Detail
- **Why:** the owner asked for it: "when i click the project it should open it as a status page with its chats, ideas
  on the right + "next" of that and a short brief at the top".
- **The brief is the repo's own words,** read on each visit from `docs/CONCEPT.md`, `CONCEPT.md` or `README.md` in your
  checkout, the first that says what the project is: its first paragraph of prose, whole sentences up to 300
  characters. Notes about the document ("Draft, …", "**Doc contract.**"), badges, lists, code and HTML are passed over.
  A repo that says nothing shows no brief. Rejected: a brief written by a session, which would cost a turn, go stale
  and need a place to keep it; and a text you type in Settings, which would be one more thing to keep true.
- **Only files inside the repo are read, and only their first 64 KB:** a link that leads out of the repo is passed over,
  since a paired phone sees the brief too, and a huge file can't hold the hive up.
- **Cards in progress stand over the chats,** though the ask named only chats: a status page that left out what the
  project is doing would send you back to the Board. Only their count and lane show; you act on a card on its page.
- **The next idea shows once,** in Next, and not again in Ideas; "All 3 ideas" counts it. Edit and Delete stay on the
  Ideas page, and deleting a chat on the Chat page.
- **Only what there is gets a panel.** Chats and Ideas always stand, since each starts something.
- **The sidebar's row lights under the pointer and while the project's page is open,** in the tabs' look. Its mark is
  part of the link there. On Home the mark still opens Color and icon, so only the name is the link.
- **A panel's head with a button is as tall as one without** (`ui/PanelHead`): it was 1px taller, which showed once two
  heads stood side by side.
- **Known gap:** Ctrl+K lists a project's Chat and Ideas but not its page.
- **`npm run look` waits up to 2 minutes for its Try it card,** since a busy computer needed more than 30 s, and has
  pages for a project in use, one that asks and an empty one.
