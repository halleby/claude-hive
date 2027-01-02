# A project's page in Ctrl+K, and three small faults gone

Type a project's name in the command menu and its page comes first, over its Chat and its Ideas. This closes the known
gap in `2027-01-02-project-page`. A last look at the day's design changes also found three small faults, now gone: the
sidebar lit "Projects" together with the open project, a project's name on two lines on the phone had its mark by the
second, and the Board's title on the phone was smaller and lower than every other page's.

## Detail
- **The row is the project's name alone,** with its mark, while Chat and Ideas keep "Chat · flux" and "Ideas · flux". So
  it needs no word of its own, such as "Page".
- The tests of the menu's list in `commandMenuRows.test.ts` and `CommandMenu.test.tsx` expect the new row, with the
  owner's yes.
- **"Projects" stays lit on a project's Chat and Ideas,** as before, since no row in the list is lit there.
- **The mark slipped with the link around the name:** an inline-block's baseline is its last line, and a block's is its
  first.
- **The look:** Home, Board, Next, a project's page, its Chat and Ideas, Settings and Computer, in the three layouts in
  Andon, light and dark; Home, Board, Settings and a project's page in the other five skins; and all eight at 390px, in
  Andon and Munich '72. Every page's title measured at one size and one place. Not tried on a real phone.
