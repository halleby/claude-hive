# The page keeps what you typed, and shows the newest answer

A look back at a finished lane no longer empties the reply box. A restart's reload also keeps an edit to a box that
starts with words, such as an idea's text or Try it's failed checks. A second quick Enter sends nothing twice. A late
answer for the card or chat you left is dropped.

## Detail
- **Kept words** are dropped when the card moved on while you looked back: they were for the lane that's over. Leaving
  the card keeps nothing, as before. Picks in a question aren't kept, only its words.
- **An idea's fields follow an edit in another tab until you type,** so Start can't save the older words over it.
- **The card's questions close with the card:** Delete, Park and Drop no longer stay open when a link takes the page to
  another card, where they would have asked about that one.
- **A failed load keeps what's on the page:** a project chat keeps its pane, and Home's In progress column its cards,
  each with the error above. Settings says when it can't load.
- **A lane change that arrives during a load** loads the card again. The new lane showed the old lane's chat before.
- **Land on main's question** reads the landing's plan again after a refusal, so Discard them and land appears.
- **Paused cards:** Run, Prepare it and Edit are greyed, as the hive refuses them. A Fail tick that didn't go through
  takes its line out of the feedback again.
- **Prices:** Opus 5.6 and Sonnet 5.6 are in the table, checked against the pricing page on 2026-12-23. Their tokens
  were counted without a price before.
- Existing tests changed with it: `Tokens.test.tsx` and `Usage.test.tsx` expect the new check date.
- **Rejected:** keeping the live lane mounted but hidden during a look back. Its Esc, its cursor and its live updates
  would go on working behind what you read.
