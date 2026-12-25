# The phone's By project is folder cards and one panel of projects

On a phone, Home sorted by Project shows each folder as a card with the hand and how many wait in it, then one panel
with a row for each project. Chat and Ideas are icons there. Inside a folder, what needs you comes first. Nothing folds,
and a project with nothing going on is its row alone.

## Detail
- **Chosen by the owner on 2026-12-25** from three clickable options: C, one panel with rows, with icons in place of the
  words Chat and Ideas, and every other fix the review found. Rejected: a card for each project (22 boxes, and a box in
  a box once an entry stands in one), and today's list with only its gaps changed.
- **Changes `2026-12-06-home-folds-projects-and-the-phone-filters-from-home` on the phone only:** no chevron and no
  "Nothing in progress.". The phone also ignores the folds the desktop's column stores (`hive.foldedProjects`), since it
  has no button to open one.
- **Changes `2026-12-14-folders-first-on-home` on the phone only:** the titles Folders and Projects part the two, not a
  hairline.
- **The folder's number counts Home's entries in it,** cards and asking chats, as the header's Home count does.
- **A loose project's entries stay in its row,** without a box of their own, since the panel is the box: a container
  sets `--entry-box-border-width` and `--entry-box-radius`.
- **Paused cards are counted apart,** "1 in progress · 10 paused", in the desktop's folder row and folder head too. They
  were counted as in progress. The desktop's "In progress 14" over the column still counts both.
- **A Next line that names an idea already waiting as an entry is left out,** on the phone.
- **The mark's 44px target ends before the name.** It covered the name's first letters, so a tap on the name opened the
  picker. A place with room before its mark gives it as `--picker-reach`; the Projects page has none and needs none.
- **Status and Project are one segmented control** (`ui/Segmented`), as Settings' switches.
- **A name too long for its row wraps, and the icons keep their place.** At 360px, `remarkable-sketcher` takes two lines
  in every skin but Andon when its chat asks.
- Looked at in Chrome at 360px, in all six skins, light and dark, over the running hive's data with an asking chat, a new
  reply, a stopped and a working card staged in. **Not verified:** a real phone.
