# With nothing waiting, desktop Home is its projects

When no card or chat waits for you, the List on the desktop shows the projects from the left edge across the page, one row
each, with larger names and buttons. Beside each name stand its cards in progress and next idea, its three newest landed
cards and its three latest chats. Before, the projects stood in a narrow column on the right with nothing beside them, and
a window under 60rem showed nothing at all.

## Detail
- Asked for by the owner on 2026-12-26, from a screenshot at 2560px: "the projects should be on the left hand side, larger
  also", with more shown than on the phone.
- **Revisits `2026-12-25-home-that-leads` for the quiet case only.** With an entry in the list, the projects stay in the
  column on the right, folds and "Nothing in progress." included. One at a time and the phone are unchanged.
- **Cards that only work don't count as waiting,** so they show in the rows, not in a list.
- **A column with nothing in any row isn't drawn,** and an empty place stays empty: with only landed cards and chats, those
  two are all there is.
- **In progress and Next share a column.** As two they left mostly empty places and cut titles at 1440px.
- **Chats goes first in a smaller window** (under 90rem): Chat on the row opens the last chat already.
- **A folder's row shows its landed cards only.** Its projects' cards and ideas are one press away, and the row already
  counts them.
- **Rejected a grid of project panels:** a project's place is moved up and down, and Home's brief refuses equal tiles.
- **Rejected a Start button on the next idea:** the Next page and the idea have it.
- **Inside a folder the note "Only clau-apps. …" is hidden while nothing waits there,** by `ForYou.module.css`: the
  folder's head says the same with its own Back to Home. The note stays in the page's markup.
- The projects wait for the list's first load, so they don't open on one side and jump to the other.
- **A drag ends, unsaved, when the projects change place under it:** an entry that arrives moves them to the column on the
  right, and the lifted copy was measured against the old place. A move made with the keys goes on.
