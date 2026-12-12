# Project chat replies you haven't seen are marked

A project chat's reply that ends while the chat isn't in front of you is now new:
a quiet dot after Chat on Home's and the Board's headings and on a folder's row,
the chat's name in bold with the dot in the chat list, and one notification under
Your turn in a chat. Chat opens that chat. It clears once the chat is in front of
you, or you write in it or answer it.

## Detail
- The person picked "Dot + notification" over a dot alone and over lighting Chat.
  Rejected the needs-you tint on Chat: a reply asks nothing, and amber means needs
  you. Rejected a Home entry: Home lists what holds work up, and a chat holds none.
- The dot is `--color-unread`, the skin's accent: graphite in Andon, the brand blue
  in Fluent calm and Hyperlegible. It holds 3:1 wherever the picked edge does. A
  chat that asks shows the needs-you hand instead, on Chat, the folder row and the
  list.
- Stored as two times, `chats.replied_at` and `chats.read_at`, not one flag. The
  notification's key carries the reply's time, so a later reply after a read
  notifies again.
- A turn counts as a reply when it ends with a reply or an error line, the restart's
  cut-off line included. A stopped turn doesn't (you were there), nor a Make it an
  idea draft (its form shows it), nor a turn the plan's limit holds (it runs again).
- The notification says "Replied: " and the reply's first line, or "Failed: " and
  the error line's, so a crash never reads as an answer.
- Read means the tab is visible and its window has the focus, as the page's presence
  counts it. A chat open in a background tab stays new until you come back to it.
  It is read for the whole hive: reading it on the paired phone clears the desktop.
- Chats from before this change have no `replied_at`, so none shows as new after
  the update.
- Stay quiet while the page is in front still holds: with the hive in front, a
  reply in another chat shows only its dot.
- The dot widens Chat, as the asking hand does: on the Board By lane a project name
  near the column's width drops Chat under it while the dot shows.
- Not checked: a real Windows toast leaving Notification Center when the chat is
  read. The tests use the fake sender, and the scratch hive started no toast.
