# Pasted images in ideas and chats

You can paste or drop an image into every box where you write to the hive, and pick one with Add a photo on the paired
phone. The session that gets your words sees the image itself, and so does every later role that gets those words. An
image lives beside `hive.db`, owned by its card or chat, goes when that is deleted, and never lands on main.

## Detail
- Ports `a079965` of Martin's hive. Your words carry each image as a `[[image:<uuid>]]` line, so every path that
  carries words carries their images, with no new field. Only `SdkRunner` turns a marker into the image. The marker
  takes only a uuid, so `[[image:../hive.db]]` stays words.
- **Left out of the port:** the iPhone's wording, the docked reply row, and the card's own colours for the viewer. The
  viewer stands on the page's own ground, with ordinary buttons.
- **Different here:** the way in is at the end of the label row, so the reply row still holds the box and Send only.
  Add a photo shows on a coarse pointer or at phone width, not on `hover: none`: some Android phones say they can hover.
- **Added here:** Narrow the scope's box takes images too; ready images survive a restart's reload and a look at an earlier lane, as the words do
  (`the-page-keeps-what-you-typed`); an image added while a message is being sent stays; a file dropped beside a box no
  longer opens in the page's place; Drop deletes the images of the ideas it takes along; an image is served with a
  sandbox CSP.
- **Security:** the paired-phone guard runs before a body is read. Only `POST /api/images` takes 6 MB, the rest stay at
  1 MB. PNG, JPEG, GIF and WebP go in, told by their first bytes, never by a name or a type the client gives, so SVG and
  HTML don't. Files are named by uuids the server makes, and an id without a row answers 404 before the disk is read.
- **A message reads only the images it sends.** Martin's version read the file behind every marker before it applied
  the caps of 20 images and 12 MiB, so one small message naming an image thousands of times could fill the memory.
  The runner now walks the markers from the last, by size, and reads each kept file once. The store refuses a text with
  more than 50 markers.
- **An answer's images follow it.** A question's result can only be text, so it says "(with 2 images, in my next
  message)" and the images go in as a message to the running turn. That message isn't in `lastMessage`: a Retry or a
  restart between the two loses the answer's images, though its words arrive.
- **In the bin** a card keeps its images, but `GET /api/images/:id` answers 404 for them, as the card's own routes do.
  They go with the card for good, not at Delete.
- **A project chat's tools read an image as "(image)":** `list_cards`, `read_card` and the words `edit_idea` replaced.
  The chat can't see the idea's images there, so an `edit_idea` keeps them; only an idea's Edit takes one out.
- **An image shows in the box once it's uploaded,** and as an empty frame until then. The page's policy
  (`page-content-security-policy`) shows no `blob:` picture, and it stays that strict.
- **An image an idea's Edit drops stays with the card** until the card is deleted, since the idea's chats and copies may
  hold it too. The Sessions page shows an image as `[image]`.
- **Paste rule:** the clipboard's image goes in unless plain text and HTML stand beside it, as in a spreadsheet's or
  Word's copy; then the text pastes.
- **What verification didn't cover:** no real session read an image here, since no test calls Claude; Martin's entry
  records that check. The photo picker wasn't tried on a real Android phone. HEIC goes in only where the browser can
  read it, which Chrome can't; it then says to send a PNG or a JPEG.
- **Existing test changed:** `TryItFeedback.test.tsx`'s harness passes the new `tray`, as the Try it view does. No
  assertion changed.
