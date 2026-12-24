# A project chat makes files in its own scratch folder

Ask a project chat for a drawing, a page or an export, and it makes the file in a folder of its own, outside the repo.
The reply shows what its turn made, Files beside the chat lists the whole folder, and a picture there can go into an
idea. A hook now refuses a chat's file tools anywhere else, so "a chat changes nothing in the repo" no longer rests on
its instructions alone. The folder goes with the chat, and Delete says how many files that is.

## Detail
- Ports `2e4744b` of Martin's hive. **Different here:** the guard on Write, Edit and NotebookEdit, a page that opens under
  a paired phone's key, and no new dependency: an SVG is drawn by the installed Chrome or Edge, as a mockup's picture is,
  not by `@resvg/resvg-wasm`.
- **The guard doesn't hold Bash.** A command can still write anywhere the session may, so the role file's words are all
  that keeps it out of the repo.
- **A changed file is told by its size and its time.** A turn that a restart cuts off puts no files on a reply; Files
  lists them all the same.
- **Nothing limits the folder's size.** The list stops at 500 files, and the look at 2000 files and folders.
- `node_modules`, `venv`, `__pycache__` and names that start with a dot are never listed.
- **A folder Windows won't let go of** gets a `<chat>.gone` note beside it, and the next start tries again.
- **The browser's own SVG drawing goes through a canvas** in the idea form, on white, since the page's policy blocks
  `blob:` pictures.
- **Files isn't shown while the folder is empty.** Most chats make none, and an empty panel would say so on each.
- A chat's tools refuse the same idea twice by its words alone, since its pictures get new ids at every call.
- **Seen while looking at it, and fixed here:** Make it an idea's fields overlapped at its tallest, so Waits for was
  hidden behind the text on a phone; the fields now scroll above the buttons at every width. Delete's red question stands
  on the panel's ground, since on the picked row its text fell to 4.05:1 in Swiss precision's dark theme. A chat's Show
  all is a thumb tall on a phone.
- Not verified: no live Claude session has made a file yet.
