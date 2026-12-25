# Home shows the next step on each card, as a list or one card at a time

Each closed card on Home has the one button that fits it, and a recommended answer can be sent from there. Opened, a
card shows what you decide first, then what helps, then one-line folds. Settings' Home picks a List in three groups or
One at a time, where you swipe on a phone and use J, K and Enter on the desktop.

## Detail
- Chosen by the owner on 2026-12-25 from the clickable mockup, `docs/mockups/home-that-leads/`: both layouts, with a
  switch, "I like both actually but for different things".
- **Changes the rule that Home's entries fill no button** (`2026-12-10-the-page-lines-up`): an open entry fills its main
  one. A closed entry still fills none, except after you pick its recommended answer.
- **A recommended answer takes two presses,** pick and send, and a second press within 400 ms is ignored. One press
  would answer a session by accident, and an answer can't be taken back.
- **Only a single question with one recommended option** has it on its front. Several questions, a multi-select, a
  question that offers Send & sign off, and one you talk over open the entry instead.
- **A stopped card's front is Retry,** and stays See why when a severe verdict recommends a way out, since that's a choice
  between several. The error itself is on the front.
- **A swipe moves between cards and never answers one.** Rejected swipe to approve: it can't be undone, and it's near the
  phone's own Back. A drag that starts within 24px of the screen's edge, or in a field, isn't a swipe.
- **Try it's guide is on Home,** read when the entry opens. The words that send a card back are still only on the card.
- **In progress moved to the right** and leaves out the cards the list already has.
- The layout is kept per browser, in `hive.homeLayout`.
- **The focus never drops to the page.** A front that opens its entry moves the focus to Details, and a pick moves it to
  Send, since each press replaces the button that was pressed.
- **While Land on main asks its question, the entry's other buttons are gone,** as before this change.
- **The column keeps the 26rem** of `2026-12-06-wider-in-progress-column`, and 20rem under 72rem. One at a time has the
  same two widths, and its card fills the rest of the 84rem. A card held to 46rem left an empty strip beside it.
- **In Try it the result folds under the guide** when nothing in it needs you. A prepared draft or a step still owed
  keeps it open above the guide.
- **A project you drag stays in view:** the lifted copy is held inside the window. What it aims for isn't, so a drag past
  the edge still reaches the first and the last place.
- **Not verified:** the swipe on a real phone. It was tried with touch events in Chrome.
