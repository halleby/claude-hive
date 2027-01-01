# Three desktop layouts, picked in Settings, on one frame

The desktop has three layouts, picked under Layout in Settings' Look panel and kept per browser: **Tightened** (the top
bar), **Rail** (the shell on the left with the projects in it, on every page) and **Workbench** (the rail, and Home as a
list with the picked card open beside it). Every layout and every skin shares one frame and one set of parts: one left
edge, six text steps, three button tiers, light fields, and the lane track as a ruler. The phone keeps its structure.

## Detail
- **Why:** the desktop read as janky while every automatic check passed. Measured at 1440px in Andon: three left edges
  (72, 24 and 240px), four text sizes for everything (12, 14, 17, 22), one outlined button look, boxes inside boxes, and a
  condensed face in 12 to 15px labels. The owner asked for all three directions as a setting, to decide by using them, as
  they did with the skins.
- **The layout is `<html data-desk>`,** not `data-layout`: the card page's columns carry a `data-layout` of their own,
  and two Card tests read the first one in the document. `components/deskLayout.ts` holds it (`hive.layout` in
  `localStorage`), and `index.html`'s pre-paint script writes it. Tightened is the default.
- **The rail is the same `Header`,** drawn another way when `useRail()` says so: Rail or Workbench, in a window wider
  than 77rem. It is fixed on the left, and `global.css` moves `body` aside by `--desk-rail-width`, only where a rail is
  drawn: the mockup's page and the pairing pages have no header. A narrower window keeps the top bar in every layout.
- **Why 77rem:** the rail's 17rem beside 60rem of page. The pages' own widths (`60rem`, `72rem`) read the window, not
  the room beside the rail, so a rail from 60rem left a card page in its wide layout in 43rem. Settings says so under
  the pick while the window is too narrow.
- **`--desk-rail-width`, not `--rail-width`:** that name is a status rail's 3px, which the Check bugs and Card state's
  Rail read. The first draft reused it and drew both 17rem wide; the code review caught it.
- **The Projects filter stands in the rail on every page,** since it narrows the rail's own projects there. The top
  bar keeps it on Home, the Board and Next. Its projects are Home's `InProgressColumn` with `rail`, so folders, the order and the fold
  work there as on Home. It reads the board once more per page: the rail's own `useCardsInProgress`.
- **Workbench is One at a time's desktop view** (`OneAtATime` with `bench`), so its keys, Later and the kept words are
  the same code. It shows wherever the rail does, whatever Settings' Home says; narrower, Home follows that setting.
  The page is as tall as the window there (`ForYou`'s `.bench`), so the restart's line or a folder's note over the
  desk takes its height from the desk, and a new card starts at the top of the sheet, which scrolls on its own. With nothing waiting, Home is the projects, as in the list.
- **In the rail's layouts Home drops its projects column,** since the rail has them, and the list is one sheet of
  `--home-list-width`.
- **One frame:** `--page-max-width` is 100rem (was 1920px) and Home's and the Board's `--home-max-width` is the same. A
  reading page stands in that frame with its content at `--page-reading-width`, so its title starts at the same left
  edge as every page's. It is no longer centred.
- **Six text steps:** `--text-lg` is `--fs-3` less 1px, `--text-xl` is `--fs-3` plus 1px, and `--text-3xl` is `--fs-5`. A
  page's title takes `--text-3xl`. `--text-xs` and `--text-sm` still share 12px: a 13px step moved 159 rules on the phone.
- **Andon's labels are IBM Plex Sans** at 500 (`--face-label`, `--fw-label`), and a button's words are 14px. Barlow Semi
  Condensed stays for headings (`--face-head`, now 600). Only Andon's values changed: the other skins keep their faces.
- **Buttons have three tiers:** primary is filled with the accent, secondary with `--color-button-bg`, a wash of the
  ink with no edge, and ghost has no fill until you point at it. On the ground the wash is about 1.2:1, so the label
  carries it. New idea is secondary now: in the top bar it was the loudest thing on every page.
- **A field's ground is `--color-field-bg`,** the pane's own light surface, where it was the page's grey, which read as
  greyed out.
- **The track is a ruler wider than a phone:** ten rules with each lane's name under its rule, and a fill only on a lit
  stub. Wider than 72rem the lane icons are hidden there. The phone's stubs are unchanged.
- **The card page, wider than 60rem:** the chat has no box and no visible title, a session's message has no box in any
  lane, and the lane bar joins the panel under it. Only a panel that stands first joins: a question that waits there,
  or the folds alone, keep their box and the gap.
- **Home's list, wider than a phone:** one sheet, an entry is a row with no box, and a group's title is a small label.
  A row reads title, what it wants, then where it is with its track beside that. Compact keeps its own row.
- **Times are in the UI's face,** not mono: "2 min ago" is words. Counts and figures stay mono.
- **Rejected:** keeping the old layout as a fourth choice. The shared parts change in every layout, so it would have
  been a second look to maintain.
- **Rejected:** lighting every row of Workbench's list. Every card there waits for you, so only a stopped one is lit.
- **The look tool** takes `--layouts` and `--keep key=value`, so a layout or any kept Settings choice can be shot.
- **The rail's tabs have an icon before their word:** `navigation.home`, which `2027-01-01-line-icons-from-a-local-folder`
  added, `navigation.board` and `navigation.next`. The top bar's tabs stay words alone.
- **Known gap:** a card's lane bar wraps Pause to a second row in the rail's narrower column at 1440px.
- **The rail's projects have a left inset as wide as a heading's grip,** so the grip stays in the window at its full
  24px target, and a project's mark starts near where a tab's word does. Dragging a project in the rail, and moving one with Space and the arrow keys, were tried on test data.
- **Left as it is:** the lane bar's wrap. Making the even split uneven would fix it at 1440px, but DESIGN-PRINCIPLES
  says `even` is two equal columns, and a narrower window wraps either way.
- **Not verified:** a real phone.
