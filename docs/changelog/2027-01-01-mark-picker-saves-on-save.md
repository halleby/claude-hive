# The mark picker saves on Save

A project's Color and Icon picker no longer saves each pick. A pick changes the picker's own preview, the mark beside
the project's name, and **Save** stores the colour and the icon in one call and closes the picker. Cancel, Esc, a
click outside and Tab out of it close it and drop the pick. The person asked for it: on a phone, a tap that saved at
once was hard to trust.

## Detail
- Revisits `projects-page-rows-with-a-mark-picker` and `home-headings-open-the-mark-picker`, where a pick saved at
  once and kept the picker open. The arrow keys still pick at every step, and now save nothing.
- The same on the desktop and on a phone, so the picker has one behaviour. On a phone Cancel and Save are pinned at
  the sheet's foot, Cancel at the left and Save at the right, each 44px, and the choices scroll above them.
- Enter presses Save: the picker is one form. Save with nothing changed closes the picker and makes no call, so Save
  is never greyed and needs no reason line.
- A failed save keeps the picker open with your pick and shows one error line above the buttons. Before, each of Color
  and Icon had its own line and put the stored value back.
- The row's mark shows the stored value while the picker is open, and what Save stored from then on, until the
  project it is handed carries it, so it never flickers back (`usePick` did this per field, and is gone).
- Save sends the fields you changed since the picker opened, never the whole draft: a field you left alone keeps a
  change another window made meanwhile.
- Esc, a click outside or the mark closes the picker during a save too. The save still runs and the mark shows what it
  stored, but its answer never closes, or writes an error into, a picker opened since.
- After a failed save the cursor goes back to Save: the browser takes it off a button that is greyed.
- On a phone the scroll box reaches into the sheet's right padding, as the icon grid does: without it the box scrolled
  sideways by that padding.
- A click outside drops a changed pick without asking. Rejected: asking first, for two fields that take one tap each
  to pick again.
- 13 tests pinned a save on every pick, 12 in `pages/Projects.test.tsx` and one in
  `components/HomeProjectHeading.test.tsx`. They now pin Save, Cancel and Enter. The person asked for Save in place of
  the save at once; they did not see the changed tests before the commit.
- Checked in a browser on a scratch hive, at 1440px and 390px: a pick changed the preview only, Save stored both and
  closed the picker, and the row's mark changed.
