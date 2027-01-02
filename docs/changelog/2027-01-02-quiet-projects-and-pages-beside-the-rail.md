# Quiet projects, pages beside the rail, and device names

A project with nothing in progress is its heading alone: no "Nothing in progress." and no fold chevron. The line
between project folders and loose projects has a whole gap on both sides.
In Rail and Workbench every page starts one gutter from the rail, and follows it as you drag its edge.
The rail names the account you're signed in to, with its plan, over the session and week.
The Computer page lists the "Devices on ADB" by name, and pointing at the phone icons shows the same names.

## Detail

- **A wide window used to centre the page in what the rail left,** so on a 2230px window the page stood far from the
  rail and moved by half of each drag. The user asked for it on Home and in chats. It holds for every page, since pages
  share one left edge (`three-desktop-layouts`). Under the top bar a page is still centred.
- **The chevron stays where a Next line stands under the heading,** in Top bar's column, since there is something to
  fold. The rail draws no Next line. A project whose cards are all listed on Home has no chevron in the rail there.
  Its place stays empty, so Chat and Ideas stand in one column down the list.
- **A fold you made is kept** while a project is quiet, so its next card comes in folded.
- **A paired phone still gets no device name, serial or model.** It reads "Phone · USB" or "2 phones", from
  `/api/machine` (`phone-menu-tiles-and-the-computers-load`).
- **The account line is the rail's only.** The top bar has no room for it, and its meter's tooltip already names the account.
  It shows the account's name and plan, never its email.
- **In the rail a folder's name is set as the projects' names are,** and the line under the folders ends on the rail's
  text edge, in the colour of the rail's other lines: on Munich '72's blue rail the page's own line nearly vanished.
- **An emulator and a device adb can't use yet** are in the lists, with no green icon.
