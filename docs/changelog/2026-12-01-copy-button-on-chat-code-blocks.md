# Code blocks in chats have a Copy button

A fenced code block in a chat message now has a Copy button in a slim row at its top right. It copies the block's
text exactly as written, for a snippet or command you take to another session or a terminal. It's on every place that
renders Markdown's `chat` variant: card chats, project chats, the reply being written, and the Sessions feed.

## Detail
- The button is `components/ui/CopyButton.tsx`, moved out of `SessionHeading.tsx`, which used it for the session id
  and resume command. Both say "Copied" or "Couldn't copy" for two seconds.
- Only code blocks get one. Inline `code`, the `inline` variant (questions) and the page look (specs, reports) have
  none.
- The text is read from the rendered node, without the trailing line break react-markdown adds to every code block.
  Windows' clipboard turns the `\n` the page writes into `\r\n` when read back, as it does for any text.
- Rejected the button floating over the block's top right corner: in the browser it hid the whole line of a one-line
  block, and long lines ran under it. The block's frame and fill moved to a wrapper, `.code`, whose first row holds
  the button, so it costs a short row above the code and never covers any.
- The nested `pre` needs its own `margin: 0`: `.md > *` only resets direct children, and the browser's default margin
  came back once the `pre` was wrapped.
- The button has `user-select: none`, so selecting a message by hand and copying it doesn't pick up the word "Copy".
- In the reply being written, Copy copies what has streamed so far: a block still being written comes out cut off.
- `navigator.clipboard` works on the hive page because `127.0.0.1` and `localhost` count as secure contexts.
- Checked in Chromium through Playwright on a scratch hive (backend on another port, Vite on another port proxying to
  it), with one project chat served as a fixture: three blocks got three buttons, the page wrote each snippet exactly,
  "Copied" showed, and light and dark both read well, in your bubble and the session's. No live session ran.
