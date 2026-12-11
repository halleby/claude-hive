# Design check, 2026-12-10: what is left

The design check of every view, in all four skins, light and dark, on the desktop, at 900px and on a phone, found 186
things. The first round fixed the ten largest (`docs/changelog/2026-12-10-the-page-lines-up.md`). These 104 are left.
Nothing here is started. Pick a page, or a number.

**F** is the desktop, **M** is the phone and **B** was measured in the browser. **P1** stops you, **P2** slows you down
and **P3** is polish. Each line says what is wrong, then → a way to fix it. "rule" means one of our own docs asks for
it as it is now, so fixing it changes the rule too. Sizes and positions were measured before the first round, so they
may have moved.

## Desktop

### One frame for every page (systemic)

- **F19** · P2 · *Sessions, Chats, Roles, History.* The picked row has three looks: grey fill with dark edge, fill only, faint fill. → One selected style for lists: `--color-picked-bg` and its border.
- **F20** · P2 · *All.* Button heights in use: 20, 24, 26, 28, 32, 40. Field heights: 32, 38, 40. → 28 beside text, 32 in forms, 40 in the reply row. Remove 20, 26 and 38.
- **F21** · P3 · *Spec, Build, Home.* Chip heights: size chip 27, state badge 20 and 24. → Build `CardSize` from `ui/Chip` (20).
- **F22** · P2 · *All.* Delete and Remove have four looks: red outline (chat list, Remove project), grey text (Ideas), hover only (tiles), red menu item. → One rule: hidden or grey at rest, red only in the confirm row.

### Home

- **F24** · P2 · Project names (22/700) are louder than entry titles (17/600). The eye lands in the side column. → Drop `HomeProjectHeading` `.title` to `--text-lg`.
- **F25** · P2 · Folder and project names are both 22/700. No level between them. → Folder at 17, project at 15.
- **F30** · P2 · *a row with a wide action.* The Pause switch sits on the collapsed row and squeezes it. → rule. Show it only in the open entry.
- **F31** · P3 · Reasons stack: "Review: Already reviewed" and "Review & sign off: Already reviewed". The card page shows one. → Show one reason.
- **F32** · P3 · "What you get" label sits over a "What you get:" heading. → Drop the label when the text starts with it.
- **F33** · P2 · The spec excerpt stops mid-word: "A new", "while the de". No ellipsis. → Cut at a bullet and end with "Read the spec".
- **F34** · P3 · Button rows wrap and leave "Open the chat" or "Open the card" alone on line two. → Remove it: the title already links. One row then holds the rest.
- **F35** · P3 · Age is centred on a two-line title. → `align-self: start` on `.ago`.
- **F36** · P2 · Three controls say "All projects" and mean two things: filter and leave the folder. → Name the back link "Back to Home".
- **F37** · P2 · The back chip is lit amber with a hand, like a card that needs you. → rule. Plain link plus a count.
- **F38** · P3 · *folder rows.* "13 projects…" starts at x=132, "Nothing in progress." at x=100. → Same indent.
- **F39** · P3 · *Home open, Ship owed and Try it owed.* "Still owed" is said in the line and again in the box. → Once.

### Card page

- **F44** · P2 · *Ship; History.* Raw vitest output runs in the body font in a red box with blank lines. → Mono, first failing test on top, the rest in a fold.
- **F45** · P3 · *Build stopped, Try it.* Backticks show as text. → Render Markdown inline code there.
- **F46** · P2 · *Build stopped.* A red rail marks a "small bug". Breaks "red only for stopped". → Neutral border.
- **F49** · P3 · *Try it owed.* The rendered draft's h1 is 24/700, the biggest text on the page. → Cap headings inside `.output` at `--text-base`.
- **F51** · P3 · *Try it owed.* "Goes to" value starts at x=516 (icon first), "What" at x=494. → Icon after the text.
- **F53** · P2 · *Ideas.* The left 688px column is empty while the form sits right. → One column at reading width for a card with no chat.
- **F54** · P3 · *Ideas.* "Pause a card is on main" shows twice. → Keep the line under the form.
- **F55** · P2 · *Check and Plan working.* The wide column is nearly blank while the session works in the narrow one. → Make the live chat the wide column until there is a result.
- **F56** · P3 · *Done, Spec, Brief.* Text stops at 648px in a 990px panel; the hairline runs on to 1415. → Cap the hairline too, or let the panel end at the measure.
- **F57** · P3 · *Look-back.* Two stubs are outlined, the picked and the current. → Outline only the picked one.
- **F58** · P2 · *All chats.* Bubbles are cut flat 12px under the panel head, and the work panel is cut flat at y=224. → Move the gap inside the scroller: `padding-block` on `.log` and `.work`. Remove the 12px title margin on chat panels.
- **F59** · P3 · *All chats.* Session text stops at 85% of the column (298 of 350 in the side column), questions and notes use 100%. → `ui/ChatBubble.module.css:77`: 100% for session bubbles in the side column.

### Board, Compact, 900

- **F61** · P2 · *Compact Projects, Ideas, card.* They match Comfortable pixel for pixel (Projects rows 49px in both). Breaks "lists tighten". → Put list row padding and panel padding on density tokens.
- **F64** · P2 · *Board.* The page is 6008 tall. Rows reach 722px because of stacked ideas, and empty projects still take 98px. → Show two ideas and "+N". Collapse an empty project to one line.
- **F66** · P2 · *Board toolbar.* Add project is always open, though used once a month. Its placeholder is cut. Projects says "Add one from the Board". → Move it to Projects.
- **F67** · P2 · *Board.* Group labels read "you", "with you", "hands off" in lowercase. Breaks sentence case. "you" shows up to three times over one lane. → Sentence case; keep the rule only.
- **F68** · P3 · *Board, project names.* Paths break mid-word. In Compact they all truncate to the same start. → Show the last folder; full path in the tooltip.
- **F71** · P3 · *Board, By project.* Panels are unequal: voids up to about 440px, and one tile takes half the width. Add an idea sits between progress and ideas. → Masonry columns; Add an idea last.
- **F72** · P2 · *900, all pages.* The header wraps to 77px (41 wide). About 456px of row one is empty. → Move the version to ☰ (F76) and it fits one row.
- **F74** · P3 · *900 Build stopped.* The error box is 423 wide while every panel is 852. → Full width.

### Header, lists and reading pages

- **F75** · P3 · *All.* The card's ☰ is at x=1400, the header's at x=1204. The card's ☰ is 2px below the title's centre. → Centre it, right edge on 1416.
- **F76** · P2 · *All, rule.* The version takes 180px in the best corner of the page, all day. → Always in ☰.
- **F77** · P3 · *Header.* Session and Week have bars, Fable has none. → All three or none.
- **F78** · P3 · *All.* Popovers open at y=39, 41 or 42. → One offset token.
- **F79** · P2 · *Settings, Usage, Roles, rule.* The "All projects" filter shows on pages it does not affect. → Show it on Home and Board only.
- **F80** · P2 · *Settings.* 3436px tall, seven panels, five of them for notifications; one is called "How". The check comes before the switch. → One Notifications panel with three folds. Switch first.
- **F81** · P3 · *Settings, Look.* Theme starts at x=456, Card state at x=583. → Two equal columns.
- **F82** · P3 · *Settings, Sound.* Sound tiles look like text fields. → Radio rows with ▶.
- **F84** · P3 · *Projects, open row.* Add a rule and Remove project stack 12px apart, same size. → Remove project on the right, after a hairline.
- **F85** · P3 · *Tokens.* The column heads repeat for each lane. Single-round lanes show the same numbers three times. → One table, one head. Merge the lane and its only round.
- **F86** · P3 · *Tokens and History.* Numbers are right-aligned on one, left on the other. → Right, mono, both.
- **F87** · P3 · *Usage.* The big stat's label sits at y=638, the other two at y=651. → Top-align.
- **F88** · P3 · *Usage.* "43% used" sets the word in mono. → Mono on the figure only.
- **F89** · P3 · *Roles.* The intro runs 1392px wide. → `max-width: var(--measure)`.
- **F90** · P3 · *Ideas page.* A "Needs you" pill shows although Card state is Lit track. Breaks the setting. → Follow the setting.
- **F91** · P3 · *Chat code blocks.* Copy takes its own row, so a one-line block is 77px. → Overlay Copy top right.

### Looks

- **F94** · P3 · *Swiss dark.* Filled white primaries and the white selected bar are brighter than the amber lamp. → Grey the primary one step.

## Phone

### P1

- **M16** · P1 · *`card-refine-ready`.* Good sits at y 255. "Lanes the card takes", which Good locks in, sits at y 2,248. The bar says only "Brief ready"; Home says "Leaves out Plan and Try it." → Put Home's leaves-out line in the bar's state line, linked to the switches.

### Card band and first screen

- **M17** · P2 · *all cards.* Three vertical alignments in one band: mark and size chip on line 1 (y 77), ☰ centred on two lines (y 91–123). The ☰ glyph ends about 10 px short of the track's edge (366). → `.top` `align-items: flex-start`; ☰ 44×44, its glyph on the right edge.
- **M18** · P2 · *all cards; worst fluent, swiss, legible and 360.* The chip and ☰ leave the title 209 of 342 px. 5 of 17 titles are cut; "Calmer empty states" (19 letters) becomes "Calmer empty…" at 101 px when queued. The full title shows only on hover. → Phone: title full width, 3 lines, no `balance`; chip and queue place on a small line under it.
- **M19** · P3 · *all cards.* ☰ is 32×32. → 44×44.
- **M20** · P2 · *all cards.* Two identical ☰ lie 77 px apart (x 360 and x 350) and open different menus. → Give the card menu a ⋯ icon.
- **M21** · P3 · *all cards (rule).* Other stubs are 24×44, icon only: ten small targets, no words on touch. → One link, "All lanes", opening a named list.
- **M30** · P2 · *all cards (systemic).* The first useful line starts at y 587 (spec), 533 (brief), 526 (try it): 62–70% of the screen is frame. → M1 takes the bar off the top, M31 the head; the chat row goes to one line. Target y < 300.
- **M31** · P3 · *spec, try it, ship, plan, done.* A 44 px panel head repeats the lane name already in the track. → No head on the focus panel at phone width.

### Lane bar and buttons

- **M26** · P3 · *`card-ship-queued`.* A greyed filled "Land on main" leads; "Leave the queue" is the live one. "Queued" shows in the title row and again under the bar. → Queued: show Leave the queue; say it once.

### Home

- **M37** · P2 · *home.* 3 entries on the first screen; entries are 129–233 px; Needs you is 2,439 px (2.9 screens). → With M33 and M34 and the tag beside the project: about 120 px, 6 on screen.
- **M38** · P2 · *home (rule: oldest first).* Questions and stuck cards, the only ones that block work, have no button, are the shortest (129 px), and here sit 7th, 11th and 13th. → Keep the order if wanted; give them an "Answer" / "See why" button.
- **M39** · P3 · *home, Projects.* Chat jumps between x 267 and x 290, depending on the Ideas count. → Fixed width for the count.
- **M40** · P3 · *home, Projects.* Chat is 40 px wide, with 12 px words in a 44 px box. → `min-width` 44 px, base text.
- **M41** · P3 · *home, Projects.* The mark's button starts at x −6, off the screen. → Drop the negative margin on a phone.
- **M42** · P3 · *home by status.* Strong full-width rules part sections; By project uses space only. → Space only.
- **M43** · P3 · *home, card, projects (systemic).* Three chevron styles: bare at the left (entries, folds), boxed 44×44 at the right (project headings), bare at the right (folders, Projects). → One: bare, right edge.
- **M44** · P2 · *(rule).* `/?folder=clau-apps` in By status shows all 13 entries and no word about the folder. → Filter it, or show the folder head saying it is ignored.
- **M45** · P3 · *legible 390; 360.* "By project" wraps to two lines; at 360 "By status" too. → Use "Status" / "Project".
- **M46** · P2 · An open question sits in three frames. Options are 282 px wide, from x 70. → Phone: no frame or ground on the question inside an entry.
- **M47** · P3 · *questions.* Question 1's topic chip is above its text; question 2's is beside it. Wrapping decides. → Always above.
- **M48** · P3 · *open entries.* "Open the card" repeats the title link, as another full button. → Drop it on a phone.

### Systemic layout

- **M53** · P2 · *all.* Inside equals outside: panels pad 16 and sit 16 apart; entries pad 12 and sit 12 apart. Nothing groups. → Pad 12, gap 20 on a phone.
- **M66** · P3 · *ship, tryit.* Lists indent 56 px ("Land on main will", "Shared with your checkout", test data); the guide's list indents 24 px. → One list indent, 20 px.

### Try it and other lanes

- **M55** · P2 · *`card-tryit-owed`.* The draft preview's heading is 24 px, over the card's 22 and the panel's 17. → Cap headings inside previews at 17 px.
- **M62** · P2 · *tryit, build-stopped.* Raw Markdown shows: `**demo**` and backticks in test data, tester reasons and bugs. → Render with `Markdown`.
- **M64** · P2 · *plan-wait, build-stopped.* The lead line is a chat bubble, 291 of 342 px, so its right edge misses every panel's. → `.lead` children at full width.
- **M65** · P3 · *try it, ship, done, check.* Chat row: summary under the title. Folds: beside it, starting at x 124, 115, 111. → Stack both on a phone.
- **M86** · P3 · *build-working.* To-do text starts 2 px left of done text (61 vs 63). → One icon box width.
- **M87** · P3 · *build-stopped.* A small bug carries a red rail; its path chip breaks mid-word ("Lan / eActionButtons"). → Neutral rail; break at slashes.
- **M88** · P3 · *`card-done`.* Commit chip and message run on as one sentence. → Message on its own line.
- **M92** · P3 · *plan-wait.* "…worktree. the kit's new settings store." starts in lower case. → "Missing: …".

### Chat

- **M56** · P2 · *chat, refine, mockup, spec (rule).* Reply text is about 236 px of 390, through gutter, panel and bubble: about 32 letters a line. → Phone: the side column's no-box look.
- **M57** · P3 · *chat.* Code shows 210 of 561 px, under a 44 px Copy row of its own. → Wrap code; small Copy in the corner.

### Header, sheets, other pages

- **M67** · P2 · Five left edges: 13, 22, 25, 29, 45. Board has no icon; the other items do. → One icon column, one text column.
- **M68** · P3 · About 250 px of usage, already in the header, comes before Projects and Settings. → One line, linking to Usage.
- **M69** · P2 · "Add & start" wraps to 2 lines at 390, 3 in legible at 360. → Add and Add & start in one row; Cancel as ✕ on top.
- **M70** · P3 · *Andon light (rule).* A light page opens a dark form the size of most of the screen. → Keep the shell to the bar.
- **M71** · P2 · *every page, all looks.* The + is a solid 44 px block, as loud as the lane's main button. → Ghost +, as ☰.
- **M72** · P2 · *every page.* The meter takes 145–153 of 390 px. At 360 it is cut mid-figure in all skins (needs 137–154, gets 115–123); in legible at 390 too. → Phone: two bars and percent; drop the countdowns.
- **M73** · P3 · *every page but Home and Ideas.* The header insets 8, content 24. Mark and ☰ line up with nothing. → With M49.
- **M74** · P3 · Day labels are 1 px apart: "Fri 4Sat 5Sun 6". → Weekday letters.
- **M75** · P3 · Chips wrap the percent to a second line. → Label above chips.
- **M77** · P3 · All 20 paths cut to the same the same start. → Cut at the start.
- **M79** · P3 · *(narrow desktop window).* Sound tiles are uneven; the play button touches its tile's edge. → One column.
- **M81** · P3 · *ideas, new idea, card-ideas, board.* One-line fields are 32–38 px high. → 44 px on a phone.
- **M82** · P3 · *board.* The add-project form (a 220 px field, its button wrapped under) pushes projects to y 351. → Move it to Projects on a phone.
- **M89** · P2 · The resume command wraps into about 13 lines in a 108 px column; the box is 312 px. → Stack label, command, Copy; cut to 2 lines.

## Measured in the browser

- **B1** · P2 · *New idea and question fields, all skins.* The edge of a field holds 2.85:1 to 2.97:1 on its ground, under our own 3:1. → Darken `--color-border-strong` a step there.
- **B2** · P2 · *Menus and pickers.* A popover stays open when Tab moves out of it. → Close it when focus leaves.
- **B3** · P3 · *Role prompts' intro, Usage and Settings notes.* Reading lines run 88 to 130 characters, against the 72 of `--measure`. → Cap them.
- **B4** · P3 · *Spec on the card page.* The page has two h1s: the card's title and the spec's. → Start the spec's headings at h2.
