# The page runs and loads nothing but the hive's own files

The hive sends a full Content-Security-Policy with its page, on the desktop, on the phone and on the Trust page. A script
smuggled into a chat, a spec or a report can't run, and nothing on the page can send anything to another address. Before,
the policy only kept other pages from framing the hive.

## Detail
- **The pre-paint script in `index.html` runs by its hash.** The hive hashes the built page it serves, and reads it again
  when a new build replaces it, so changing the script needs no second edit. `pagePolicy.test.ts` holds the policy to the
  real script. The text is hashed with LF: a browser reads CRLF as LF, and a Windows checkout has CRLF.
- **Rejected:** a file for that script, which would delay the first paint by a request; a hash written into the code,
  which each edit of the script would break; and `'unsafe-inline'` for styles, which nothing needs, since React sets a
  table cell's alignment through the style object.
- **`data:` images only,** for the notification icons the service worker carries. A markdown image was already a link.
- **A mockup and a prepared output keep their sandbox policy.** Vite's dev server sends none: its page needs inline
  scripts for hot reload.
- **Existing test changed:** "answers its own page" in `app.test.ts` pinned the old one-line policy.
