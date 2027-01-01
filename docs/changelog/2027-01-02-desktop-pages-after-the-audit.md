# Every desktop page after an audit, and a rail without ☰

Every page was read in the three layouts against written rules for hierarchy, button placement and spacing, and what
the audit found is fixed. The rail has no ☰: Settings, the bin and Computer stand at its foot by name, its Projects row
opens the Projects page and holds the filter, and on every page but Home it shows the cards that wait for you, lit.
The first layout is named Top bar.

## Detail
- **Why:** the owner asked for all three layouts to work as a place to do the day's work, and for buttons and functions
  to stand where the guides put them. The rules came from GitHub Primer, GitLab Pajamas, Fluent 2, Carbon, Atlassian and
  NN/g, and from how Linear, Vibe Kanban, Conductor, Zed and the Codex app lay out agent work. Three reviewers found 83
  defects; this entry lists what changed by area, in words to grep for.
- **The rail** (`Header.tsx`, `RailLinks.tsx`, supersedes parts of `2027-01-01-rail-you-resize`): one text edge two
  insets in (`--rail-inset`), for the mark, every icon and every heading. `RailLinks` replaces `HeaderMenu` there:
  Settings with the can't-reach-you mark (never on a paired device, as in ☰), Bin while it holds a card, Computer with
  the phone on adb from `useAdb()`, and the version with Restart and update. `AdbItem`'s `words` form is gone with the foot's phone line. The Projects row
  stands outside the box that scrolls, so the filter's panel isn't clipped; `ProjectFilter quiet` says "All". A project's
  mark has no picker in the rail, and its cards stand under its name, not under its mark.
- **Waiting cards in the rail:** hidden on `/`, where the page lists them; elsewhere first in their project, their state
  word in the state's ink. The rail's own drag strip stands outside the rail now, so it never covers the list's
  scrollbar, and a drag keeps the distance the pointer grabbed it at, measured from the rail's own right edge. A press
  on the strip that never moves keeps no width: it would write this window's fitted width over the one you picked.
- **Mini tiles:** the lane's words have one width and the track one width after them (`MiniTile.module.css`), so tracks
  line up in the rail and in Home's column.
- **Segmented control:** the group's box is a hairline and the selected item has the strong edge, so the selection has
  the contrast. A current link in a group (`aria-current="page"`) takes the selected look: History, Sessions and Tokens
  link to each other that way in their heads.
- **Switch:** an off knob is `--color-text-muted`, visible on its track. On stays the accent: an on switch should look
  on. Rejected moving all of its weight to the knob.
- **Home's list:** in a list 56rem or wider (a container query on the list, since the window's width doesn't say how
  wide the list is) a row is its words, then where it is over its track in a fixed column, then Details and the button.
  The recommended answer is a line, "Recommended: Per printer.", not a label over the button; a phone keeps the label.
  Groups are parted by a hairline.
- **Workbench:** the question is `--text-xl`, each option is a full row with its explanation inside the target
  (`PendingCard`, at every width above a phone), the foot follows the card's words with Send last, the list has the
  three groups' names as labels, and the sheet has the page's gutter. This reverses "buttons stay at the window's foot"
  of `2027-01-01-three-desktop-layouts`.
- **The Board:** its title is the page title's size with the summary under it, stubs are 16px over 4px bars, and the
  title column is wider (`--board-columns`).
- **Next:** titles lead at `--text-lg`, Auto mode's switch stands in the head on the desktop, and the help is cut to
  the page note and one line on Decline.
- **The lane bar:** while a question or permission waits it draws only what you can press, with Stop and Pause. A row
  too long for the bar puts its ways back behind More; Spec keeps two rows. "Good · keep in docs/mockups" is
  "Good · keep", as CONCEPT already wrote it.
- **The card page:** the ruler's stubs are one width (a grid; the lit stub was 16px wider). `working` is one column at
  `--measure`. A `side` lane with no chat and no reply box is one column (`data-no-chat`). A panel joined to the bar
  and named for its lane hides its head. In `even` a short chat stands on its reply box. Try it has document heads,
  quiet app buttons beside the app and no nested boxes round Pass and Fail. Spec's differences are rows under
  hairlines. A stopped card's checklist draws no loader.
- **Other pages:** the project chat's title is "Chat" over the project's band, its session messages have no box at any
  width, and Make it an idea and Make it phases stand in the chat's head. Role prompts, Stats and Bin link back to
  Settings. Times are in the UI's face everywhere. Chips have a hairline edge. History's time table is as narrow as its
  figures, with its notes beside it. A session that can't be resumed shows the reason in the command's place. A failed
  first read of Usage's history offers Read again and hides the period control and Busiest hours.
- **Settings:** Skin, then Theme beside Density, then Layout beside Home, then Card state. Home is greyed with its
  reason while Workbench shows. Role prompts, Stats and Bin are one row of three.
- **Existing checks changed, with the owner's yes (none removed or loosened):** the layout's label in
  `deskLayout.test.tsx` and `SettingsLayout.test.tsx`; the rail's Projects label and ☰ in `deskLayout.test.tsx`;
  `--color-switch-thumb` in `tokens.test.ts`; the chat page's title and one alert check in `ProjectChat.test.tsx`;
  `.chipTime`'s face in `History.test.tsx`; a regex in `Tokens.test.tsx`; the resume line in `Sessions.test.tsx`; and
  the Good · keep label in five test files.
- **Left as it was, on purpose:** Projects' Add project stays greyed beside an empty field, as every greyed action in
  the hive does. Reading pages keep their one left edge in Top bar, which leaves the right third of a 1440px window
  empty there. History's "Where the time went" still stands over the visits. The reply box keeps "Talk it over: the
  question closes unanswered" beside Chat about this.
- **Not looked at in a browser:** the rail's version row with Restart and update offered (the look tool's hive has it
  off), the Usage page's failed read, a lane bar's More in a real narrow window, and a session that can't be resumed.
- **Gaps:** Computer's row borrows the gauge icon, since the line set has no computer. The three back-to-Settings links
  and the three card-page switches are copies in their pages' own files.
