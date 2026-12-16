# Claude Hive — Concept

Claude Hive is a kanban board for Claude Code work, in one web page on your machine. An idea goes in as two sentences. You shape it with Claude in conversation: what it is, how it looks, and the spec. Then you let go. Claude plans, builds and checks it on its own, and hands it back for you to try. When you accept it, it lands on main as one clean commit. Every repo you work in is a row on the same board.

It's a tool for one person, you, and your main work window, open all day: you chat with the sessions there, answer them, read the specs, and try and land the cards. It began as a fork of Martin's Claude Hive, which he runs as his own, and still borrows ideas and features from it, fitted to this one.

## Goals

1. **As much automation as possible, with you in the loop for what's important.**
2. **One overview** of every session, agent and repository.
3. **One window.** Everything happens in one web page. No terminals to juggle.

## Core Idea

Claude's work is cheap and runs in parallel. Your attention is the scarce thing. So the hive puts your attention where it matters most, shaping the idea and trying the result, and runs everything in between without you.

- **The board is the coordinator.** Each lane has a role and plain rules for when a card moves on. No Claude session sits in the middle passing messages between roles.
- **The card carries everything.** Each role reads the card, does its work and writes back. Nothing important lives only inside one session.

## The Board

Lanes are the columns, and projects are the rows (swimlanes). The page can also show the board by project, with the lane written on each card (see The Page).

| Lane | Who | What happens | Moves on when |
| --- | --- | --- | --- |
| **Ideas** | you | You type an idea: a title, and a text of two sentences or so. Or you make it from a project chat (see Project chat). You can edit both until it starts, and what it waits for (see Ideas that wait). | You drag it to Refine, or press Start. Or you press **Add & start** as you add it, in New idea or a chat's Make it an idea form. Neither while it waits for a card that isn't on main. |
| **Refine** | you ⇄ product owner | A chat until the idea is clear. The product owner has already read the repo and the rulebook, and opens with a draft brief: the problem, who it's for, what done looks like, the result (what the card delivers, where it goes, and each step outside the repo), and what's out of scope. | You say **Good**: on to Mockup, or skip to Spec when there's nothing to show. The product owner has sized the card and recommended one of the two, and Good lists it first. It has also said which of Plan, Check and Try it the card can leave out, and you switch each on or off here (see Size and route). |
| **Mockup** | you ⇄ designer | A clickable mockup: plain HTML pages the designer makes in the card's own folder, never inside the app, or a mockup you make yourself in Claude Design and paste as a link. You comment by pointing at the screen. A real choice can be built as versions to compare side by side. | You say **Good**, and choose whether to keep the mockup. |
| **Spec** | spec writer, then you | A full spec in the spec format, written in one go from the chats and the mockup. It includes the result, with each step outside the repo, and the technical design, worked out by reading the code. A blind review reads it. Its decisions come to you, and its fixes are applied. | You **sign off**, with **Pause before the planner** on if the card should wait, paused, in the next lane with nothing started. Sign-off refuses a spec whose result is missing or doesn't read. An amendment signs off on its own unless you take over. Until the first sign-off you can still put back a lane the route left out. |
| **Plan** | planner | The build plan the spec deliberately leaves out: the steps in order, which chunk each agent owns, the tests, and how each step is checked. | The plan is written. A card whose route leaves Plan out skips this lane: sign-off goes to Build. When the spec needs code that isn't in the worktree, the planner says the card has to wait, and the lane offers Park first (see Park). A card signed off with Pause before the planner on waits here, paused, until Resume starts the planner. |
| **Build** | developer | Brings in the latest main first, then builds to the plan. One developer per card, which hands chunks to its own subagents when the spec's Implementation strategy calls for several agents. A step outside the repo that waits for your yes is prepared on the branch and not run: the developer ends its turn. A step that needs no yes runs here. | It's built. |
| **Check** | reviewer, seeder, tester | The reviewer is read-only. It reviews the whole branch against main and compares the code with the spec (missing, different, extra). For a card with a page to open, the seeder then makes test data once per start of the card, and the tester checks each of the spec's How-to-verify bullets in a browser on the card's own app and compares the kept mockup's pages with it. The reviewer also reads back each step the developer ran in Build, from where it went; a step it doesn't find is a bug. A small bug, one not worth a trip to Build, doesn't fail the round: it goes to the developer on the card's next trip to Build, except an amendment's first Build, which starts from a fresh plan and carries none. | Everything passes, and you've answered any question the spec keeper has for you. A card whose route leaves Check out skips the review and test: Build goes on, and the spec keeper still judges any open spec issue, in Check, before the card moves on. |
| **Try it** | you | You test by hand, with the app already running and a test guide ready. A card with a step outside the repo that waits for your yes shows the prepared output, and your yes, **Run the step**, runs it. A read-only verifier then reads the result back. | You press **Accept & land on main** or **Accept**, or give feedback. A card whose route leaves Try it out goes from Check to Ship. |
| **Ship** | the hive | Lands the card on main as one commit. A card that lands with a step still owed stays here, on Home, as "Ship · still owed". | It's on main, and no step is still owed. |
| **Done** | | The card's full story, kept so you can look back, with the result's links. | |

## Where You Come In

**Refine and Mockup** are back-and-forth chats that go on until you say Good. The agent may say it thinks the card is ready, but only you move it on.

**Every Refine, Mockup and Spec turn ends saying where the card stands:** the brief, mockup or spec is **ready**, or the session is **waiting for your reply** and on what ("Waiting for your reply: per printer or all printers"). Home and the card's lane bar show it, so you can tell "done for now" from "wants an answer" without reading the chat. While a session says it's waiting, Good, Keep, Don't keep, Review, Review & sign off and Sign off ask before they go ahead, naming what it waits for; on a ready card they go ahead at once. In Spec, a writer that ends its turn waiting also stops the card signing off by itself, after Review & sign off or for an amendment: the card stays in Spec and Sign off is yours. A ready or waiting never moves a card. A turn that says neither shows Home's usual line.

**Size and route:** before the brief is first ready, the product owner sizes the card (minor, small, medium, large or complex) and recommends a route, Mockup or skip to Spec. A brief that says it's ready always has both. Good then lists the recommended route first, as the main button, with "(Recommended)" in its label, on the card page and on Home, and the brief shows the reason in one line. A minor or small card with nothing new to see normally skips Mockup. You still pick, and the hive never chooses the route for you.

**Lanes a route leaves out:** the same recommendation can also leave out Plan, Check and Try it, each with a reason, when a lane doesn't fit the card. In Refine the brief shows one switch for each, "Leave out (Recommended)" where the product owner recommends it, and Home's Refine entry says "Leaves out Plan and Try it." so Good isn't blind. You flip them freely until Good. In Spec you can only put a lane back, until the first sign-off; after that the route is fixed, and so is an amendment's. Spec, the blind review, Build, Ship and Land on main stay on every card. The card moves on past a left-out lane: sign-off goes to Build with Plan out, Build's finished work goes on without a reviewer or tester round with Check out, and a card goes from Check to Ship with Try it out. **Move on** and Ship's **Back to Try it** put Try it back on the route, since the card then goes on, or comes back, for you to try. A route made before this existed leaves nothing out.

**Any session's question** can be talked over before you answer it, with **Chat about this** on the question or by typing in the reply box. The question closes unanswered, and the session replies to what you wrote. In Refine, Mockup, Spec and project chats it then waits for you: talk as long as you like, and it asks again, reworded, once the talk has settled it. In Plan, Build and Check, and an amendment's own turn, it asks again at once, with its reply in the question. The spec keeper's questions, permissions and a question asked while a review is applied are answered as they are.

**A question belongs to the lane it was asked in.** When the card leaves that lane, the question or permission closes, and the lane's chat says "Not answered, the card left Build:" with what was asked. Answering a closed question is refused, and starts no turn. A session that asks again closes its own cut-off copies.

**Spec** is mostly reading. You press **Review** when you think the spec is ready. **Sign off** stays greyed out until a review has run, while it runs, and again if the spec has changed since the review read it. **Review & sign off** runs the same review, then signs off and moves the card to Plan by itself if the review asks you nothing. While the spec writer applies a review, after Review or Review & sign off, its question card offers **Send & sign off** beside Send: with it, the card signs off and moves to Plan by itself once the review is applied. Send, a Stop or a failure leaves Sign off to you, and so does any other question. An amendment from Try it is the exception: it signs off on its own unless you write in its chat (see Amendment). **Pause before the planner** is a switch on the card, wherever Sign off shows (on Home in an opened entry), and never greyed for want of a review. While it's on, every sign-off pauses: Sign off, Review & sign off, Send & sign off and an amendment's own. The card signs off as it would, but waits, paused, in Plan with no planner started (in Build with no developer, and the switch says "developer", when the route leaves out Plan). The switch then turns off. Resume starts it there; **Back to Spec** reopens the spec instead, with no turn started, and it needs a new review and sign-off.

**Check** asks you only when the spec keeper has a question about a spec change. It comes with the keeper's recommendation, as soon as the batch that raises it is judged. The card waits in Check with ● needs you, and the question shows on the card and on Home. Your answer moves the card, and Check's chat says where before you give it:

- **Change the code**, or an answer in your own words: Build, together with the batch's own code fixes in one trip, and Check starts again.
- Otherwise: on to Try it, or to Ship for a card that Ship sent back.

A **Keep it as built** answer, or one in your own words, first goes to the spec keeper, which writes it into the spec. The card moves once that's done.

**Check holds the card while any issue waits for your answer,** whichever batch judged it and whichever way out the card would take: a passing round, a later batch, a left-out Check or Move on. The keeper's question shows first, and lists every waiting issue.

**Try it** is prepared so your testing is quick:

- the app is running on its own port, started by the hive from the commands the worktree's setup worked out, on test data; or its run-once command has run, such as installing the debug build on your phone or opening the ROM in the emulator; or there's nothing to run, and you try the card yourself;
- **Test data:** a section between the app and the guide says what the seeder made, such as a login, and offers **Prepare test data again**. The seeder runs once per start of the card, in Check before the tester, or as the card enters Try it when the tester didn't run. A card whose tester ran opens on that data, and the tester's own changes are put back;
- **The result:** what the card delivers and where it goes. A card with no app shows the prepared output here: a draft page, a report or a message. Each step outside the repo has a state: Waits for your yes, Running, Reading back, Done with what the verifier found and the link, Ran in Build, Runs after the landing, Didn't run (it was stopped, blocked or failed before its read-back), or Read-back failed. **Run the step** is your yes, and it runs the first step still owed. **Mark it done** records that you did it yourself, with no read-back. Each done step also adds one line to the card's file under `## Steps run`, the file the spec's `Recorded in:` names or else the spec, on the card's branch; the hive writes it, and a failed write offers Retry;
- the test guide: What you get, and the spec's How-to-verify bullets as a list you tick Pass or Fail. **Yours to try** comes first: each bullet the tester didn't pass, with its reason. **The tester passed N** follows, with the Check round. Every bullet keeps Pass and Fail. A Fail starts a line in your feedback. Ticks are kept until the card next comes back to Try it, and never hold back Accept;
- what the automated checks covered, so you don't retest it, and what they couldn't check, so you do;
- every decision made without you that you might want the other way, so you can ask for it in your feedback.

**Run the step** asks first on Home, naming the step and where it goes, since nothing undoes it. The developer's session runs it with no question: your press is the yes. When the verifier finds the result where it went, Accept still waits for you, so you look at the link first. A step the verifier doesn't find, or that couldn't run, offers Run the step, Mark it done and Back to Build. A step that runs after the landing, runs only in Ship.

**Accept & land on main** accepts the card and lands it in one press: it goes to Ship and lands, or joins the queue, as Land on main does. When the landing can't start, such as for uncommitted work, the press is refused and the card stays in Try it with its app running. It asks first while a step outside the repo waits for your yes. Plain **Accept** moves the card to Ship, where it waits for Land on main.

You press **Send back** with your feedback, which is always words. The spec keeper reads it, and the hive sends the card on without asking:

| You write | Goes to |
| --- | --- |
| "It crashes when there are no printers" (a bug) | **Build**: the same developer, and the spec stays as it is |
| "The limit should be 32, not 24", "I wanted this per printer", "The slider should be a dropdown" (anything that changes the spec) | **Spec**, as an amendment |

Feedback with both goes to Spec, and its bugs travel with the amendment to the developer. Feedback never goes back to Refine or Mockup: the spec writer already holds your Refine chat and the mockup comments. If the keeper can't read your feedback, the card waits in Try it, and you send it to Build or Spec yourself.

## Lane Actions

A **lane action** is something you can do to a card in a lane: a button that moves it on, sends it back, or gets it going again. Each lane has its own:

| Lane | Lane actions |
| --- | --- |
| **Ideas** | Start |
| **Refine** | Good, Retry, Stop, Pause, Resume |
| **Mockup** | Good, Pick a version, Pause, Resume |
| **Spec** | Review, Review & sign off, Sign off, Retry, Stop, Pause, Resume |
| **Plan** | Park (on the plan's wait line only), Retry, Back to Spec, Stop, Pause, Resume |
| **Build** | Retry, Back to Spec, Stop, Pause, Resume |
| **Check** | Retry, Back to Build, Move on, Back to Spec, Stop, Pause, Resume |
| **Try it** | Run the step, Mark it done, Send back, Accept & land on main, Accept, Retry, Back to Build, Back to Spec, Stop (while the seeder or a step runs), Pause, Resume |
| **Ship** | Land on main, Discard them and land, Leave the queue, Run the step, Mark it done, Back to Try it, Retry, Back to Build, Stop, Pause, Resume |
| **Done** | none |

- **Retry, Back to Spec, Back to Build and Move on** come with an error line, when a turn failed or a card stopped, and only on the lane's newest line. **Stop** shows while a turn runs. In Try it it shows only while the seeder prepares the test data, and Send back and both Accepts wait until the seeder is done or stopped. Discard them and land shows when the card's worktree has uncommitted work.
- **Leave the queue** shows while the card waits its turn to land.
- **Accept & land on main is greyed while the feedback box has words,** with "Send your feedback, or clear it first."
- **Run the step and Mark it done** show while a step outside the repo is still owed. They act on the first one, in the spec's order, and wait while a turn, a step or its read-back runs. Before the landing, Run the step skips a step that runs after it, and it is greyed with "“…” runs after the landing. Land on main first." when only those are left. Mark it done asks first. A landed card offers only these two, Retry, Stop and Pause.
- **Move on and Back to Try it put Try it back on the route** of a card whose route left it out, since the card goes on to Try it, or returns there (see Size and route).
- **A card that waits for Claude's API offers only Stop and Pause** (see The plan's usage limit), in a lane that has Stop. A Try it card whose Send back is waiting offers only Pause until its pick runs.
- **A greyed action says why,** in the same words wherever it shows. The card page and Home write out at most one reason, the main action's first; the others show theirs when you point at them.
- **The card page and Home offer the same actions.** Home leaves out Send back, which you write on the card page, and asks before Land on main and Accept & land on main.
- **Start is greyed while the idea waits** for a card that isn't on main, with "Start waits until “…” is on main.", and the drag to Refine is refused with the same words.
- **Good in Refine needs a brief.** Until the product owner has written one, both Good buttons are greyed with "Good needs a brief: the product owner hasn't written one yet.", on the card page and on Home, and the server refuses Good with the same words.
- **Park, Delete and Drop are card controls,** not lane actions: Delete and Drop end the card from any lane, and Park sends it back to Ideas from Refine through Try it. Park sits in the card's ⋯ above Delete card. The one lane action Park has is on the planner's wait line in Plan (see Park). Chatting, answering a question and the app's own controls in Try it aren't lane actions either.
- **A paused card offers only Resume,** and Park and Delete card in its ⋯. A card a sign-off paused also offers Back to Spec, in Plan or Build.
- **Pause is greyed while the card lands on main,** with "It can't pause while it lands on main."
- **On a queued card, Pause asks first.** It takes the card out of the Land on main queue, and the cards behind it move up.

## Hands Off: What Still Reaches You

Between your sign-off and Try it (or Ship, when the route leaves Try it out), the hive works without you. Only these reach you:

1. **Questions the manager can't settle** (see The Manager). They come with its recommendation.
2. **Spec issues that change what you signed off.** They come with the spec keeper's recommendation. The card waits in Check for your answer.
3. **Severe issues.** The card stops.
4. **Loops:** an issue that comes back after the keeper settled it, a third round of code fixes from the keeper, or Check sending a card back to Build more times than the round limit.
5. **Approvals:** pushing to main, and a step outside the repo that waits for your yes.

Everything else is decided by the hive and written into the card's history as "decided for you". Try it lists these decisions. If you want one the other way, you say so in your feedback, like any other change.

**A step's turn and the verifier are hands-off,** since your press of Run the step was the yes: they ask you nothing, and a question they would ask becomes a failed step or a `blocked` report.

**The tester's turns are hands-off,** and so is Check's seeder: they ask you nothing, and a question they would ask becomes a `cant-verify` or a line in their summary. Try it's seeder never waits for the plan's limit: it ends with a plain line and Retry, and unlike setup it sets no limit hold and doesn't run again by itself when the limit lifts.

**A paused card asks nothing of you** until you resume it (see Pause).

**The plan's usage limit doesn't stop a card** (see The plan's usage limit). It waits ▶ working and off Home, and carries on by itself. One notification says the limit is hit, with when it resets, and nothing more reaches you while it holds. When a Refine, Mockup or Spec reply finds the limit first, that card's Stuck notification has told you, and no usage-limit notification follows for that limit.

**What reaches you also arrives as a macOS notification, or on Windows as a toast from Claude Hive,** whether or not the page is open: each time a card joins Home, each time a project chat asks you something or replies while the chat isn't in front of you, and once each time the plan's usage limit is hit. It names the project and the card or chat, says what it wants as Home words it, carries the hive's icon, and a click opens the card or the chat. One notification per wait: a card that stays waiting doesn't notify again, and a restart doesn't notify what was already waiting. Settings turns them down, and changes the sound they play and the words they say (see The Page). On Windows a toast leaves Notification Center once its card or chat stops needing you (`docs/specs/2026-12-02-notifications-on-windows.md`). A paired phone that turned notifications on gets the same waits, with the app closed, through its browser's push service; its own switches decide which kinds and projects reach it, and a silent status line sits in its shade (see The Page).

## Key Concepts

### Project

A repository, added by its top folder on the Projects page; its Project path field completes folder names as you type. An empty or new folder, or a fresh `git init` with no commits, becomes a repo with an empty first commit on `main`, and the hive asks before it creates a folder. A folder with files that isn't a repo is refused, and so is a folder inside a repo or a worktree, or on a network share. Each project is a swimlane on the board and has its own rulebook.

- **Projects have an order,** which every list of projects follows: Home, the Board in both layouts, the Projects filter, New idea and the Projects page. You change it by dragging a project's heading on Home, or with Space and the arrow keys on its grip; Esc puts it back. A folder's row on Home moves all its projects, which then sit side by side. On Home a folder moves among the folders and a project among the loose projects, and a move stores Home's order, folders first. A new project goes last, and a project the Projects filter hides keeps its place.
- **Each project has a color and an icon,** the colour picked from a palette of 28 (crimson, red, coral, orange, rust, amber, gold, mustard, lime, green, mint, teal, cyan, aqua, sky, blue, indigo, periwinkle, violet, lavender, purple, magenta, pink, rose, brown, sage, slate and stone) and the icon from 124 when it's added. Shown together as the project's mark, the icon in two tones of the colour, by the project's name: its heading on Home, its row or panel on the Board, and on Projects. A card carries the mark only when Settings' Card state ticks Project mark (see The Page). You change both from the project's mark, on the Projects page or on its heading on Home.
- **Removing a project** takes it off the hive: each of its cards is deleted as Delete card does, then its chats, then the project. Other projects' ideas stay (see Ideas that wait). The repo's folder, its main and your checkout are never touched.

### Project chat

A conversation with Claude about a project, before any idea exists. It has no card and no lane. Claude reads the project's code, docs and git history as your checkout holds them, and changes nothing in it. Ask it in words to add an idea, and it adds each one to the project's Ideas cell at once, with a "Made an idea" line that links to the card. It adds only when you ask, sets no Waits for and starts nothing. When the talk has turned into something, **Make it an idea** asks the chat for a draft title and text. You edit them and add the card to the project's Ideas cell, or add and start it at once with **Add & start**, and the chat goes on and can make more ideas. **Make it phases**, beside it, turns the phases the chat settled into a list, one idea per phase in the chat's order, without planning any of its own. You edit, reorder, add or remove phases, and **Add** makes them ideas that each wait for the one before it; **Add & start** does the same and starts the first. A chat that settled no phases says why, above a list of one empty phase. A question the chat asks you puts a ● on the project's Chat, on the Board and on the project's heading on Home, and never becomes a Home entry or counts in Home's count. A reply that ends while the chat isn't in front of you is **new**: a quiet dot after Chat, the chat's name in bold with the same dot in the chat list, and one notification under Your turn in a chat. Chat then opens that chat. The reply stays new until the chat is in front of you, or you write in it or answer it; a question's mark shows instead of the dot. Chats are kept per project and can be deleted.

### Ideas that wait

An idea can **wait for cards** that aren't on main yet, of any project: ones it builds on, such as the phase before it. You tick them under **Waits for**, a list you can search, in New idea, in a chat's Make it an idea form, and in an idea's Edit on the Ideas page and its card page; it greys a card that waits for this idea, since the two would wait for each other. Until all of them are on main, Start and the drag to Refine are refused, naming each card still missing. The idea's tile, its Ideas page entry and its card page list its cards, each with its lane or "on main", and with its project when that's another one.

- **When the last card lands,** or you take it out of the list, the idea turns ● needs you and joins Home: "“<card>” is on main. Start it when you're ready.", or "All 3 cards it waited for are on main. …", with Start, The idea's text, and one notification under Ready for you. It stays there until you Start it, delete it, or empty its Waits for. Nothing starts by itself, unless Auto mode is on (see Next).
- **Its product owner reads each earlier card** before writing the brief: its spec, also in another repo, and your Try it feedback on it.
- **The list stays after Start,** so a card's page says what it waited for, and which ideas wait for it.
- **When a card that isn't on main goes,** deleted or with its project, the ideas of other projects stay, and lose only that wait. Its own project's ideas go with it (see Worktrees).
- **A landed card with a step still owed counts as on main,** since its code is on main. Its ideas read ready.
- **What a card waits for** can't change once it has started. A Park sends the card back to Ideas, and Waits for can change again there (see Park).

### Next

**Next** suggests which idea to start next, in each project and across all of them, and suggests work your repos list that no idea covers yet. It makes no idea on its own: a suggestion becomes an idea only when you add it.

- **The ranker,** a short Claude session, puts every idea that can start in one order, each with a one-line reason. An idea can start when nothing it waits for is still off main. The ranker reads those ideas, the ideas that still wait and what each waits for, the titles of each project's cards in progress and of its last 20 landed cards, and each repo's `TODO.md`, `docs/TODO.md`, `docs/CLAUDE_TODO.md`, last ten commits on main and the Detail sections of its eight newest changelog entries. A project's next idea is its first in that order. It reads no code.
- **Suggestions come from the same ranking,** at no second session: up to three per project, each work the repo lists that no idea, card in progress or landed card covers yet. That is an open TODO item, a follow-up in `docs/CLAUDE_TODO.md`, or a gap a changelog Detail says is still open. Each has a title, two or three sentences and where it was found, such as "docs/TODO.md: Export to CSV". The ranker never makes one up.
- **Add or Decline.** **Add** makes the suggestion an idea in its project at once, with where it was found at the end of its text, and Next then ranks it with the rest. **Decline** drops it, and the ranker is told never to suggest it, or the same work in other words, again; it starts no ranking. A suggestion whose title a card of its project now has, such as an idea you typed yourself, leaves the list at once.
- **It ranks again by itself** after a change, at most once a minute: an idea added, edited, deleted, started or ready, a card that lands or goes, a project added or removed. When what it reads is the same as last time, no session starts. **Rank again** ranks at once.
- **It waits while the plan's usage limit holds** or a restart waits, and ranks once that's over. A ranking that fails keeps the last order, with a line that says why.
- **The Next page,** a tab after Board, and in ☰ on a phone, holds the ideas and suggestions in two panels, with no fold and no Show all. **Rank** lists every idea that can start, in the order to start it. An idea added since the last ranking comes last, with no number and "Not ranked yet". **Scan** lists every suggestion, each with Add and Decline. Rank again sits in the page's head, and the Projects filter narrows both panels. Home has no Next panel. Each project's heading there still names its next idea, and so does the phone's By project view. The Page describes the layout.
- **Auto mode,** a switch in Settings and on the Next page, off by default, lets Next start ideas by itself. Both show the same switch. The Next page also shows it on a paired phone. When a project has no card from Refine through Ship, a paused one included, the hive starts the project's first idea in Next, and its Refine chat says so. It never starts an idea you parked, never adds a suggestion, and starts nothing while the limit holds or a restart waits. After a start that fails, it starts nothing more in that project until you start a card there yourself, and Next says why. Refine then waits for you as on any card.

### Card

One feature, from idea to Done. It carries everything:

- the chat it came from, as a copy, when it began as a project chat;
- the cards it waits for, or waited for (see Ideas that wait);
- the brief;
- its size, and every change to it: who gave it (the product owner, or the planner after reading the code) and why;
- the mockup versions;
- the spec;
- the plan;
- the result: what it delivers, where it goes, each step outside the repo and its run;
- issues and their verdicts;
- the decisions made for you;
- the check rounds, your feedback rounds and the amendments they started;
- what each lane and round used: the tokens of every session and subagent, and what they'd cost on the API;
- every lane's history, reached from the lane strip on its page.

### Role

Each lane's instructions and model. Every session has the same full access, in Claude Code's auto mode. The instructions tell each session its role and whether it may change code, and for now nothing else enforces that:

- **Reviewer and tester** don't change the repo. The tester uses the app as a person would, and what it saves in the app is put back when its turn ends.
- **The seeder** writes only the app's data in the worktree, in `.hive-data/` or a git-ignored data file setup copied. It changes no tracked file.
- **The spec writer** edits only the spec.
- **The step runner** is the developer's own session, resumed when you press Run the step. It runs one step, changes nothing in the repo, and never asks for the yes.
- **The verifier** is read-only. It reads a step's result back from where it went, and changes nothing there.
- **Refine** doesn't change the repo at all. The brief lives on the card.

### Sessions

- **A new session for each card in each lane,** started with the role's instructions and the card.
- **One session for each project chat,** resumed on every message.
- **Conversations continue the same session.** A card sent back to Spec resumes the spec writer that wrote its spec. A card sent back to Build resumes the developer that built it.
- **Nothing runs between turns.** A kept session costs nothing.
- **A turn stopped by Claude's API runs again in the same session,** told why it stopped, once the limit lifts or after a passing failure's wait (see The plan's usage limit).

### The plan's usage limit

A hands-off turn that hits the plan's 5-hour or weekly limit doesn't fail: the card **waits**, ▶ working and off Home, with "Waiting for the limit · resets 15:50" on its tiles and in its chat. The hands-off turns are the planner's, the developer's, the reviewer's, the tester's, Check's seeder's, the blind review's, the committer's, and the spec writer's while it judges as the spec keeper, makes an amendment you haven't taken over, or applies a review. A talk lane's turn the hive starts waits the same way: the product owner's, designer's and spec writer's first turn, and Back to Spec's revision turn.

- **One limit for the whole hive.** The plan is one account, so the first limit hit holds every hands-off turn back, on every model, until it lifts. A turn that would start meanwhile waits instead of failing, and says so.
- **It lifts by itself** at the reset, or as soon as a usage read (every minute while it holds) shows it lifted, for example after you switch account. **Retry all** in the header lifts it at once. Then every waiting card carries on, the one that waited longest first: the same session's turn runs again, told why it stopped.
- **Replies aren't hands-off.** A Refine, Mockup or Spec reply to your message or answer, setup and a project chat that hit the limit end with one line and Retry: "The product owner hit the 5-hour limit. It resets at 15:50. Retry then, or after you switch account." A setup that hits the limit says it runs again by itself when the limit lifts. They set the hive's one limit hold too. A reply's limit line is its card's Stuck notification, so no usage-limit notification follows for that limit; a setup or a project chat sends none of its own, and the first card that then waits in Plan, Build or Check sends the usage-limit notification. They run again by themselves once it lifts: the same session and message, with a line saying why ("You pressed Retry all. The product owner carries on."). A message you write meanwhile starts no turn and goes in with the retry. Moving on drops the retry: Retry, Review, a lane change, or deleting the card or chat; a setup's retry lasts until Build. A paused card keeps its retries until Resume.
- **A passing API failure** (overloaded, unreachable) is tried again after 30 s, 2 min and 5 min, on top of Claude Code's own retries, before the card stops with Retry as any failure does. The committer's tries run inside the landing, and Ship never lands a card with a fallback message because of Claude's API.
- **Stop** ends a wait as if the turn had been stopped while it ran, with the role's own Retry. A talk lane's turn that never ran says "The product owner was stopped." with Retry. A reply instead of Retry to a first turn goes to the session together with that turn's own message.

### Park

**Park** sends a card back to Ideas, with its work kept, from Refine through Try it. It is a card control in ⋯, never a lane action, except on the planner's wait line.

- **What Park does.** It stops everything the card runs, aborts an unfinished merge, commits the work to the card's branch as "Parked (unfinished): <title>", and removes the worktree. The card becomes an idea again, with its title, text and Waits for. Its brief, mockup, spec, plan, size, route and ticks belong to the earlier start and are cleared.
- **A fresh start.** Start begins from the latest main on a new branch, and Refine shows only the new opening. The product owner sizes the card again. History keeps the earlier start, and Where the time went counts both.
- **Park works on a paused card** and on a card that waits for Claude's API. It is refused while the card moves, while it waits for the restart, and in Ship and Done.
- **A folder that can't be removed** doesn't stop the Park. On Windows a process can hold the folder. The card goes to Ideas, and a note says "Park couldn't remove the folder <path>. Remove it by hand once nothing uses it."
- **The planner's wait.** When the spec needs code that isn't in the worktree, Plan ends with a line saying what is missing, and offers Park first, then Retry and Back to Spec. Park from that line adds the card that brings the code to the idea's Waits for, when the planner named one. Home lists it as "Plan · waits".

### Pause

**Pause** sets a card aside where it stands. It stops the card's running turns at once, and keeps its lane, worktree, branch, sessions and any open question. **Resume** picks it up again at the same point.

- **A paused card starts nothing.** It takes no message, answer or Send back, and it leaves Home and Home's count. It sends no notification.
- **What Pause stops.** The running turns end, with no error line and no Retry. In Try it the card's app stops. In Ship a queued card leaves the Land on main queue. An open question stays open and greyed, and your answer waits until you resume.
- **What Resume does.** The stopped turn runs again in the same session, told that the person paused the card. In Try it the app starts again, unless you stopped it yourself. A card that waited for you comes back to Home as a new wait.
- **A pause lasts across a restart of the hive.** A paused card stays paused, and nothing of it starts.
- **How long a pause holds.** Resume runs the card's sessions again. Claude Code deletes session files after `cleanupPeriodDays`, which is 30 days by default. A card paused longer may find its sessions gone, and its resumed turn then fails. The hive doesn't warn about this, and it doesn't copy the files.
- **A setup still running** when you pause finishes. Pause doesn't stop it.
- **A sign-off with Pause before the planner on** is a pause too: the card signs off into Plan, or into Build when the route leaves out Plan, already paused, and nothing has started. Resume starts the planner or the developer there, as sign-off would have. Back to Spec takes it back to Spec instead, with no turn started.

### Amendment

A change to a signed-off spec, made from your Try it feedback. It's a numbered round, Amendment 1, 2 and so on, that the card carries through Spec, Plan, Build, Check and Try it, the lanes it takes (see Size and route), and each role handles just that change:

- **Spec:** the spec writer changes only what the amendment needs, and adds a line to `## Amendments`. It decides whether the change needs the blind review, and a review it asks for runs by itself.
- **Sign-off:** the amendment signs off on its own once the spec writer's turns end. Answering its questions, or chatting about them, doesn't change that. Writing in the Spec chat yourself does: from then on Sign off is yours. Pause before the planner pauses it like any sign-off, and Back to Spec from that pause makes Sign off yours too.
- **Plan:** the planner plans only what's left to build, from the spec's diff since the amendment started. When nothing is, after feedback the spec keeper reads as a spec point, the card goes straight back to Try it, with no Build and no Check, while no bug or code fix travels with it and the code hasn't changed since you sent it back. A plain question that asks for no change still waits in Try it. Otherwise the developer gets the empty plan with your feedback and fixes, and Check runs.
- **Build and Check:** the same developer builds it, together with any bugs from the same feedback. Check's reviewer and the spec keeper know what you asked for in Try it, so a change you asked for is written into the spec and never undone as a mismatch.

An amendment stays open until the card is back in Try it, and a Back to Spec on the way is part of it. Only Send back makes one: Back to Spec from a blocked plan or build outside an amendment is a full revision, with your sign-off.

### Rulebook

What the hive knows about how you want things, in short rules in plain words.

- **A project's rulebook is a file in its own repo,** `docs/hive/rulebook.md`, so everyone on the repo shares it and git keeps its history. You read and edit it in the project's row on Projects, once you open it, and **Save** commits only that file to main and pushes it, without touching your uncommitted changes. It can be edited by hand too (`docs/specs/2026-11-30-project-rulebook-with-rules-per-role.md`).
- **A rule is for every role, or for one role,** such as the designer: *"Put test data in every mockup, so each screen opens in the state I need to judge"*. Rules that decide (*"use the existing button styles"*) and rules that make the hive ask (*"always ask before adding a library"*) both work.
- **Each new session reads it from main when it starts:** the rules for every role and the rules for its own role, after its role's instructions. A session already running keeps the rules it started with. A rule wins on how the work is done, never over a role's limits: which files it may change, the report it ends with, and asking through questions.
- **Planned:** a rulebook shared by all projects, your choices becoming rules (*"flux: printer settings live in Preferences"*), and the manager's suggested rules.

## Mockups

- **A mockup is plain HTML pages,** with their CSS and scripts, in the card's own folder, `docs/mockups/<card>/`. The designer makes them, copying the app's look, and edits them in place as you comment. It never builds the mockup inside the app, and changes no app code. The hive serves the pages itself, sandboxed, and the card and its Home entry link to them.
- **Or you use Claude Design** on claude.ai yourself. The designer writes a starting prompt when you ask, and you paste the link back. No session can open it, so the designer asks for exported files or a description of the screens, and sums up the look in the chat for the spec writer.
- **Good keeps the mockup, or doesn't.** Keep commits the folder on the card's branch, so the mockup lands on main with the card, at `docs/mockups/<card>/`. A Claude Design mockup is kept as a `README.md` with its link, beside any exported files. Don't keep leaves nothing on the branch: the pages stay in the worktree for the spec writer to read, and sign-off deletes them. Until then, **Keep it after all** in Spec still commits them.
- **The approved mockup is the visual reference.** The tester opens a kept mockup's pages in its browser and compares them with the app. It takes no screenshots to compare. Each difference is a spec issue, never a failed bullet. Where the spec's words differ from the mockup, or an amendment changes the look, the words win.

## Spec Issues During the Build

The builder, reviewer and tester find mismatches between spec and code:

- the spec is silent, unclear or contradicts itself;
- what the spec asks for doesn't fit the code as it really is;
- something is missing, done differently, or added without being asked for;
- a How-to-verify check fails, or can't be carried out as written.

**Only what would change something is an issue.** Report it only if the spec keeper would change the spec or the code after reading it. Wording and naming, a gap filled the obvious way, and anything that isn't about the spec (a lint error already on main, a test that fails only in the worktree, a local environment problem) go in the report's summary, not on the card.

Each becomes an issue on the card. **The build doesn't stop for them.** The builder notes the issue, makes its best guess and keeps going. Issues from Build and Check collect on the card and are judged together, in one batch once Check passes. Only a blocking issue is judged immediately. With Check left out there is no round to pass: when spec issues are open, the card enters Check for the spec keeper's batch only, with no reviewer or tester, and moves on once it is judged. Nobody verifies the keeper's own code fixes then, and they close as fixed with a note saying so.

**The spec keeper judges.** It is the spec writer's own session, which carries on after sign-off. It holds your Refine chat, your Mockup comments, the code research and the spec's reasoning. Each batch of issues is a new turn in it: it re-reads the current code, and it remembers its earlier verdicts, so its calls stay consistent. It can't ask questions during a turn: what needs you goes into its verdict.

Each issue gets a verdict:

- **The spec is wrong:** the spec is updated, and the code stays as it is.
- **The code is wrong:** the same developer fixes it, the way it fixes Check's bugs, and Check starts again.
- **Neither changes:** nothing is edited. An example is a lint error that was already on main.

Every change the keeper makes to the spec edits the body so it reads true, and adds a dated line to an `## Amendments` section at the end of the spec. The hive commits the spec file on its own.

Each issue also gets a level:

| Level | Example | What happens |
| --- | --- | --- |
| **Minor** | The spec was silent about the order of a list | The spec keeper decides on its own. |
| **Changes what you signed off** | It touches the Outcome, a Key decision tagged (new), (diverges) or (breaking), or something you'd see | A question to you, with the spec keeper's verdict as its recommendation: keep it as built, or change the code. The card waits in Check for your answer. |
| **Severe** | The approach doesn't work in this codebase, the feature clashes with another part of the product, a security or data risk turns up, the work is far bigger than the spec assumed, or the idea itself looks flawed | **The card stops** and comes to you. It shows what was found, why it matters, the options (redesign → Spec, rethink → Refine, narrow the scope, drop it) and a recommendation. **Move on** asks the severe issue and the batch's code fixes as questions in Check, and your answers then take the card to Try it as built, or to Build. |

**A batch with mixed results:** spec fixes are made at once. If any issue needs a code fix, the card goes to Build with all of them in one message, and Check starts again. When the batch also has questions for you, the card waits in Check, and the batch's code fixes go to Build together with your answers, in one trip.

**Loop guard:** the keeper marks an issue that is the same problem as an earlier one. Any repeat comes to you as a question, whatever its verdict, since the first fix didn't take. Code fixes are also capped at two keeper fix rounds since sign-off. After that they come to you as questions.

**A blocked build:** the first time the developer reports it's blocked in a Build visit, the keeper judges the block at once. If it's about the spec, the keeper settles it and the developer carries on, or it comes to you right then, on the card in Build. A block that isn't about the spec, or a second block in the same visit, stops the card with Retry and Back to Spec.

**A keeper that fails:** a failed keeper turn offers Retry. In Check it also offers **Move on**, which takes the card to Try it with its issues marked "Not judged".

## The Manager

The manager steps in when a session in a hands-off lane asks a question. In Refine, Mockup and Spec you're already in the conversation, so questions there come straight to you.

It works down a ladder:

1. **Is it already answered** by the rulebook, the spec, or your earlier answers on this card or others? Then it answers and notes the source.
2. **Is it really about the spec?** Then it goes to the spec keeper.
3. **Is it minor and invisible to you?** Then the manager decides, and the decision is recorded under "decided for you".
4. **Otherwise it comes to you, prepared:** which card and lane it's from, what's at stake, the session's original options unchanged, and the manager's recommendation.

- **Options are never retyped.** Code passes the session's question and options through as they are. The manager only adds context and a recommendation.
- **One short-lived manager session per question,** so questions never queue and nothing grows all day.
- **It learns:** when you answer a forwarded question, it suggests a rule for the rulebook.
- **It notes what slipped through.** A question during Build usually means the spec review missed something. The manager records that in the Spec lane's history.
- **Everything it does goes into the card's history.**

## Worktrees

- **Ideas have no worktree,** and neither has a project chat. A chat runs in the project's own folder, the one session that does, and only its instructions keep it from changing anything.
- **Entering Refine creates a worktree,** at `<repo>/.claude/worktrees/<card>`, on a branch `hive/<card>` taken from the latest main.
- **Setup starts at once,** in the background while you chat. A setup session picks the local files the app needs from your checkout, such as `.env` files and local databases, and the hive copies them. It installs dependencies, and works out how to start the app and its tests on the card's own ports, marking which of the app's processes is the one you open. The app is the project's own, as you run it from your checkout, whatever the card is about: a separate tool in the repo isn't it. What the app serves is built from the worktree, never copied from your checkout.
- **Refine reads the code from this clean copy,** never from your own checkout.
- **Mockup versions get worktrees of their own.** The designer builds them one after another. When you pick one, the others are deleted.
- **The tester sets the card's local data aside.** While the tester's turn runs, the hive copies the worktree's git-ignored data (a local database, uploads) to `~/.claude-hive/set-aside/<card>/`, runs the app, and puts the data back when the turn ends. The seeder's data stays.
- **Each card has its own ports,** so its app runs beside your own copy. When the card leaves Build, Check or Try it, whatever still listens on them from its worktree is stopped.
- **Lanes commit checkpoints freely** on the card's branch. The card shows how far it is behind main, and Build starts by bringing in the latest main.
- **Parking a card** (back to Ideas) commits its work to its branch, removes the worktree and keeps the branch. Starting the card again begins fresh: a new worktree from the latest main, on a new branch `hive/<card>-2`. The old branch stays until you delete or land the card, which remove every branch the card has had. The ideas that wait for it go on waiting, since it isn't on main.
- **Dropping a card** removes the worktree and keeps the branch for a while. It takes the ideas that wait for it with it, as Delete does.
- **Deleting a card** is for test cards and dead ideas: it stops everything the card runs, removes its worktree and its branch, and erases the card and its history from the hive. Work that isn't on main is lost, and the page says so before you confirm. A card that isn't on main takes its project's ideas that wait for it with it, directly or through each other, and the question names each of them first, then other projects' ideas, which stay; a Done card, and a landed card that still owes a step, leave their ideas, which are ready.

## Ship

Clean history: one commit per card, no merge commits, no branches left behind. The one exception: a step that runs after the landing adds its own commit on main, with its line.

1. **Approve:** you press **Land on main**, or **Accept & land on main** in Try it, and the rest runs without stopping. A rule can turn this step off for a project.
2. Squash the card into one commit on top of the latest main, without touching any working folder. A short session writes the message in the repo's commit style, and the hive ends it with the spec's path and a `Hive-Card:` trailer that links back to the card.
3. Re-run the checks: the tests the worktree's setup found, run on the squash. A run that fails runs once more on the same squash. The card lands if that run passes, or if every test file that failed passed in the other run.
4. Push that commit to main. If main has moved since step 1, start again from step 1.
5. Bring your checkout's main up to date, when that's safe.
6. Remove the worktree and the branch. A card with a step still owed keeps its worktree, at the landed commit, until the step is done (see below).

- **One card ships at a time per project,** so every squash lands on the true latest main. Land on main on another card of the project meanwhile puts it in the project's queue. Queued cards land in the order you pressed, each shows ▶ working with its place ("Queued · 2nd") and isn't on Home, and **Leave the queue** takes one out before its turn. The queue survives a restart.
- **Try it skipped** shows above what Land on main will do, for a card whose route leaves Try it out. It gives the reason for leaving it out, the bullets the tester passed, the bullets nobody tried, each with the tester's reason, and Check's small bugs from the last round, since no later trip to Build carries them. Back to Try it opens the card with its app, its test data and Send back.
- **A step still owed** shows first in Ship's panel, with its prepared path and where it goes. Land on main asks first when a step that doesn't run after the landing is still owed: "Land on main with a step still owed? “…” hasn't run. The commit lands, and the card stays in Ship, on Home, until the step is done." A step that runs after the landing asks nothing. The commit lands, the card's branch goes, and the card stays in Ship, needing you, as "Ship · still owed". Run the step then runs from the landed commit. A step done after the landing writes its line to main, in its own commit. When the last owed step is done or marked done, and every line is in, the worktree goes and the card moves to Done. A line that failed to write shows an error and Retry, and holds the card in Ship.
- **Squashing first** means a conflict is met once, against the finished change, and not again in every checkpoint commit.
- **Conflicts go back to Build,** because resolving one means writing code. The card then passes through Check again (or straight on, with Check left out) and comes straight back to Ship, with no second Try it.
- **Ship never touches your uncommitted work.** Main is pushed without going through your checkout. Your checkout's main is updated only when main isn't checked out there, or it is and you have no uncommitted changes. Otherwise Ship tells you, and in a project with no remote it waits.
- **One base for the whole hive.** With a remote, worktrees, Build's merge and Ship all work from a freshly fetched `origin/main`. Ship refuses while your local main has commits origin lacks: you push them first.
- **Uncommitted work in the card's worktree doesn't land.** Land on main is refused while there is any, and offers to discard it.

## History and Done

**A card keeps every lane's history.** On the card's page, the lane strip takes you back to any lane it has finished: its chat, read-only, next to what the lane produced. A lane the route leaves out is struck through, like a skipped Mockup, once the card is past Refine, and so are those still to come. A left-out Check the card entered for the spec keeper's batch is a past lane, and History lists it; any other left-out lane has no visit and no History row.

- **Ideas:** the idea, its title and text;
- **Refine:** the chat and the brief;
- **Mockup:** the versions, your comments, and the one you picked, kept as its screenshot;
- **Spec:** the drafts, the review's findings, and your sign-off;
- **Plan:** the plan;
- **Build:** what was built, and where it departed from the plan and why;
- **Check:** each round's findings;
- **Try it:** your feedback rounds, and the amendments they started.

It also shows every judgment, manager action and "decided for you", the time spent in each lane, and the commit the card landed as.

**The card's History page lists every visit to a lane,** oldest first and grouped by day, with when the card came in, when it left and how long it stayed, so a lane it passed twice shows twice. A visit that came from a send-back says what sent it, after the Back to Build or Back to Spec icon ("From Check: 2 bugs", "From Try it: your feedback"). Each visit opens, read-only, on only its own chat and what it produced, with links to its sessions and its round on the Tokens page. The hive keeps a copy of the spec at every sign-off, so a Spec visit shows the spec as that visit left it, and a Done card keeps every version. A card from before the hive recorded visits says what wasn't recorded ("Times not recorded", "Came in before …"), and reads its early spec from the card's branch while the branch is there. A paused stretch is left out of a lane's Time, the Total and a size's expected figures (see Pause).

**A lane has a history across all cards.** For example, the Plan lane shows every plan next to what actually happened: *"planned 3 chunks, built in 5 rounds, 2 departures"*. Over time this shows which role needs better instructions.

**Done cards can be searched,** by a word or from a commit through its `Hive-Card:` trailer.

**Sessions are archived when a card reaches Done,** because Claude Code deletes old session files after a while.

## The Page

One page, with several views:

- **Home,** the page the hive opens on: everything waiting for you in the projects shown, oldest first. A Refine, Mockup or Spec card says what its session said as its turn ended: "Brief ready. Say Good, or reply to the product owner.", or "Waiting for your reply: …" in its words. Each entry offers its lane's actions (see Lane Actions), except Send back. Each entry starts collapsed, as one row: its title, track and tag, age, one line of what it wants, and its main action. That's Start, Good, Keep, Sign off, Land on main or Accept & land on main, while it's enabled. A question or a permission has **Answer** there and a stuck card **See why**, and both only open the entry. A Refine row keeps its "Leaves out …" line next to Good, and a Sign off whose Pause before the planner is on says "Pauses before the planner." A click on the row or its toggle opens it to the rest, and many can be open. They stay open while you stay on Home, and a new visit starts collapsed (`docs/specs/2026-12-04-collapsed-entries-on-home.md`). A Try it entry also links to the card's running app, or says it's starting, stopped or didn't start. A Try it card with a step outside the repo that waits for your yes shows as "Try it · your yes" with Run the step, and a landed card in Ship that still owes a step as "Ship · still owed" with Run the step. Both new kinds notify under Ready for you. A Mockup entry links to the designer's current mockup, or says there's none yet. A Refine entry shows the brief's What done looks like, and a Spec entry the spec's What you get, or says there's none yet. An idea whose cards are on main says so, as "Ideas · ready", with The idea's text and Start (see Ideas that wait). An entry's card title opens the card. A card you open from an entry takes you back to Home after any of its lane actions but Stop, so the next thing waiting is one glance away. With nothing waiting, Home has no entries. A column on its left has a heading for every project shown, in board order, folder rows first, then one hairline, then the loose projects. Each project heading has **Chat** (in the needs-you tint, with a hand in front of it, while one of the project's chats asks, or with a quiet dot after it while one has a new reply) and **Ideas** (with the project's number of ideas), and under them the project's next idea in Next. The heading's mark opens the project's colour and icon picker, as on Projects, on the desktop and on a phone. Under each heading are the project's cards in progress, in lane order, as mini tiles that open the card as from Home, each saying "Build · Working" over a slim bar, or "Nothing in progress."; the column is hidden on a narrow window. Space alone sets two projects apart. The hairline shows only while folders and loose projects both show. A chevron after Ideas folds the project's Next line and cards away under its heading, and opens them again: it points down while they show and right while they're folded. Each project's fold is kept in this browser. A grip on each heading moves its project while two folders or two loose projects show (see Project). **A folder of projects is one row** in the column: a folder on disk with 2 or more projects straight in it, inside a folder that holds a project of its own, found from the projects' paths and never stored. The row shows a folder mark, its name, "13 projects · 4 in progress" for the projects the Projects filter shows, and the lit hand while something in it needs you (a Home entry, or one of its projects' chats asking), or the quiet dot while nothing does and one of its projects' chats has a new reply. Its grip moves all its projects at once, among the folders; a lone folder row has no grip. A click on it opens **Home for that folder alone**, at `/?folder=<name>` (its full path when two folders share a name): the column starts with **Back to Home**, a plain link with how many wait outside the folder, then lists only the folder's projects, each with Chat, Ideas, its fold and its cards, and a project's grip moves it among the folder's projects. The list shows only their entries, under "Only clau-apps. 2 more wait for you in other projects. Back to Home". A card opened from Home inside a folder goes back to that folder after a lane action. An address for a folder that's gone or all hidden opens all of Home (`docs/specs/2026-12-06-project-folders-on-home.md`). **On a phone** (below 40rem, by width alone, with no toggle) Home is one list you sort by **Status** (Needs you, then Working, then the projects' headings) or by **Project** (folders, a hairline, then loose projects, as in the column; each project's Next line, entries and tiles under a heading whose chevron folds them away as in the column; a folder is its row, with no grip, and opens the same view of the folder, where By status too lists only its cards), kept in this browser, with the Projects filter beside the two; you answer, chat about a question, press lane actions and open a mockup from it as on the desktop. The phone's header keeps the hive's mark, the usage meter (see Usage), Home with its count, a + for New idea and ☰, which also holds Board, Next, Usage and the version. The Projects filter isn't in the phone's header or ☰: it sits on Home, beside Status / Project. The paired phone catches up each time it comes to the front or a notification is tapped, with a quiet "Catching up…" under the header while the hive takes more than 2 s to answer, and moves onto a new version of the hive when it next comes to the front (`docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md`).
- **Board,** in two layouts, one click apart:
  - **By lane:** lanes by projects. The lanes share the window's width, and a lane with no card narrows to its name. The lane names and the project names stay in view as you scroll. On a phone the lanes stack, with Ideas and Done folded. Ideas shows the project's two oldest ideas and every idea that needs you, with "+N" after them for the others. A project with nothing in progress and no idea that needs you is one line: its name, Chat, "2 ideas", which opens its row, and "3 landed". Done shows only the project's newest landed card, with "+N" after it for the others, which opens them as a list in the Done cell, under it, newest first. **Compact**, Settings' Density, also switched here, fits it to a smaller screen: the project names take less width, the tiles get smaller, and Done becomes a count that opens all the landed cards.
  - **By project:** a panel for each project, with no lane columns. The panels stand in columns of one width, as many as the projects and the screen allow: each, in project order, goes to the shortest column so far, so a short panel leaves no hole under it. Each card shows which lane it's in, and a project's cards stay in lane order, so a card only moves when it changes lane.

  In both, a click anywhere on a card that isn't one of its controls opens it, and each card in progress shows its state with every mark Settings' **Card state** ticks, as Home's entries do. Its journey is ten lane stubs under its title, as on the card page, the lanes behind it filled. You tick five marks in any mix. **Lit track**, the default, lights the current stub for needs you or stopped and keeps it quiet while the card works; an idea, which has no track, shows the lit hand before its title when it needs you. **Icon by title** puts one icon in the state's colour before the card's title. **Rail** draws a rail of that colour down the card's edge. **Pill** shows the icon and a sentence-case word, **Outlined** in a thin outline of that colour or **Filled**, picked beside it. **Project mark** puts the project's mark by its name. One of Lit track, Icon by title, Rail and Pill stays ticked, since Project mark says the project, not the state. Without Lit track, the track stays and only marks where the card is. Compact shows a pill's icon alone. The icons:
  - A hand: Needs you
  - A loader: Working
  - Two branches: Versions to compare
  - An octagon: Stopped
  - A pause sign: Paused
- **Next,** a page of its own, reached from the Next tab after Board, or from ☰ on a phone. Its head says when the ranking last ran, with **Rank again**, which ranks at once. Under the head is Auto mode's switch, the same one Settings shows. A paired phone shows it too. Then two panels, with no fold and no Show all. **Rank** lists every idea that can start, numbered in the order to start it. Each has its project, its title as a link to its card, its reason and **Start**. **Scan** lists every suggestion. Each has its project, its title, its text, where it was found, **Add** and **Decline**. The Projects filter narrows both panels. Home has no Next panel. Each project's heading there still says "Next: <title>", and so does the phone's By project view.
- **Ideas,** one page per project, reached from Ideas on its Home heading: the project's ideas, oldest first, each with its title, its whole text and the chat it came from. **Start** sends one to Refine and you stay on the page, with a line linking to the card, and is greyed while the idea waits for a card that isn't on main; **Edit** changes its title, text and Waits for in place; **Delete** asks first, naming the ideas that wait for it. Its **Add an idea** field opens New idea for the project. The page works whatever the Projects filter says.
- **Projects,** a filter in the header of Home and the Board, narrows the hive to the projects whose box is ticked: the Board in both layouts, Home and its count, the Next page, and New idea's project list, which still keeps a hidden project that a project's own Add an idea field chose. A tick means shown. All projects is the default, and one click away: every box is ticked, and you untick a project to hide it. A folder of projects is one row, with the folder mark, its projects indented under it, as on Home (`docs/specs/2026-12-12-folders-in-the-projects-filter.md`). Folder rows come first, as on Home. Its box shows or hides all its projects, and shows mixed while only some of them show; a click on a mixed box shows them all. **Only**, at the end of each row, shows just that project, or just that folder's projects. The box whose click would hide the last project shown is greyed, with "The last project shown can't be hidden." The filter's button names what shows: a project's or folder's name, "All but clau-apps", or "4 projects". On a phone the filter sits on Home, beside Status / Project, opens as a sheet across the width, and narrows the phone's Home, Board, Next and New idea as on the desktop. While a filter is on, the board's summary says how many projects are shown and how many cards in hidden projects wait for you. The choice is kept in this browser, as the projects you hid, so a project added later shows, also one added to a hidden folder.
- **Card:** opens on the lane the card is in. Each lane has one focus: the brief, the mockup, the spec, the plan, the developer's checklist, the Check round, or in Try it and Ship what you try and land. In Ideas, Refine, Mockup and Spec the chat and that focus share the width. An idea made without a chat is one column. In the hands-off lanes the chat is a narrow side column and the focus takes the rest; while Plan's or Check's session works and has nothing to show yet, the two swap. Earlier work, such as Check, Build and Plan in Try it, folds to one row with a summary, and the fold stays open or closed as you left it. Below 60rem the page stacks, and the chat is one closed row that opens in place. Every lane action on offer sits once, in the lane bar above the focus, or on a phone at the foot of the screen, with Pause in ⋯; Try it's Send back sits under its feedback box. In the hands-off lanes a question sits above the focus, across its width. The reply box stays in view. You comment by selecting text in the spec or clicking on the mockup. The lane strip at the top takes you back to any finished lane, read-only. The card's size shows as a chip by the title. Hovering it shows who gave the size and why, and what landed cards of that size took: the time from Refine to Done, how much of it Claude worked and how much the card waited for you, and tokens. Until a card of that size has landed, it says there is nothing to compare with yet.
- **The card's ⋯ menu,** at the end of the card page's top band, holds History, Sessions with its count, Tokens with the card's estimated dollars, Park, and Delete card. Park shows from Refine through Try it and asks first. On a phone Pause is here too. A card with no sessions yet shows History, Park (where it applies) and Delete card.
- **History:** reached from the card's ⋯ menu, it lists every lane the card has been in, a visit at a time, with its times and what sent it back, beside the picked visit's own chat and what it produced (see History and Done). It opens with **Where the time went**: for each lane the card has been in, its Time, Claude worked, Waited for you and Tokens, a Total row, and, for a sized card, an "Expected for a <size> card (n landed)" row with what landed cards of that size took. Above the table a size line lists every size the card had and who gave it. Each visit's chips say "Claude worked …" and "Waited for you …". The hive has recorded when a card waits for you only since cards were sized, so a visit from before then says "Not recorded", never 0.
- **Sessions:** reached from the card's ⋯ menu, it opens every session the card ran, oldest first, beside the picked one's whole transcript, read from Claude Code's own files: your messages and the hive's, the session's text and thinking, every tool call with its input and result, and subagents' steps under the call that started them. Turn lines say which turns were yours, which the hive's, and which were the spec keeper's in the spec writer's session. A running session's feed grows as it works. Each session shows its id and a command that opens a copy of it in your terminal, so the hive's own session is never touched.
- **Tokens:** reached from the card's ⋯ menu, it shows what the card's work used, by lane and round: each visit to a lane is its own round, and every session and subagent in it has a row with its input, cache write, cache read and output tokens and an estimated dollar figure at API list prices, from a price table in the hive's own code. It is one table, with a shaded row for each lane's total, and the card's total above it. A turn still running says "Counted when the turn ends", and a turn from before the hive counted tokens says "Not recorded", never 0. A row links to its session's feed.
- **Lane:** the lane's history across all cards.
- **Project chat:** a Chat button on each project's heading opens the chat of that project you last opened in this browser, or the one that asks while one does; with none remembered, the most recently active chat, and with no chats a new one. Beside the open chat the page lists the project's chats, with a new chat and Delete. **Make it an idea** fills a title and text for you to edit and add, or add and start with Add & start. A card made this way shows its chat in Ideas, with a link back, and the product owner reads it first in Refine.
- **Usage,** read-only: a meter in the header on every view shows the plan's session and weekly windows, colored as Claude Code colors them, and how long until each resets, then Fable's week as just "Fable 2%". While the plan's usage limit holds, the meter is one line in the critical tint instead, "5-hour limit hit · 3 cards wait · resets 15:50", with **Retry all** beside it. Clicking it opens the Usage page. Its head says "Claude Code is signed in to" the subscription and its plan, the Claude username for a personal one, never an email, with **Refresh**, which reads the plan usage at once. **Other subscriptions** lists every other one the hive has read, with its last known windows, how old the read is, and **Forget**. On a phone the header's meter is session over week; while the limit holds it's a red note that opens ☰, where the limit line, Retry all and "Signed in to" are. It shows every window `/usage` reports, when each resets, and each window's pace: a mark at the share of the window gone, and a line such as "0.56× pace · 56% by the reset", in amber when the window fills before its reset. Then comes **History**, with Today, 7 days and 30 days: bars of estimated cost with tokens as the second figure, and the top 5 projects. **Busiest hours** shows the last 30 days by weekday and hour. The history counts every Claude Code session on this PC, terminal and hive alike, read from Claude Code's own transcripts. It keeps its figures after Claude Code deletes the transcripts (`docs/specs/2026-12-03-usage-history-on-the-usage-page.md`). The page ends with what's contributing to your usage over the last 24 hours and 7 days. It's read at startup, every 5 minutes (every minute while the limit holds) and shortly after turns end, with a quick read that answers in seconds. A full `/usage` read runs at startup and every 15 minutes, for the colours and the tips. A read that fails says so and greys the last numbers, in the header too: its tooltip gives the error, their age and when it tries again. With no good read since the hive started, the header says "Usage unavailable" (`docs/specs/2026-12-12-usage-reads-that-hang.md`).
- **Phone,** in the desktop header after the usage meter: what adb lists, as "Phone · USB", "2 phones" or "No phone", in quiet ink. Below 94rem it is its icon alone (`docs/specs/2026-12-14-phone-connection-status-in-the-header.md`).
- **Projects,** behind the ☰ menu: **Add project** at the end of the title's row, under the title on a phone, then a row per project, collapsed until you open it, with which rows are open kept in this browser. A row shows the project's mark, its name, its path, "Trust warning" with a warning icon when Claude Code doesn't trust the folder, its rulebook in a word ("1 rule", "No rulebook") and a chevron that points right while the row is closed and down while it's open. The mark is a button, in a closed row and an open one alike: it opens a picker with the 28 colours and the 124 icons, and a pick saves at once. A row opens to its trust warning with Check again, its **Rulebook** (the rules by role, Edit, Add a rule, Add rules for a role, and Save, which says when the file changed on main since you pressed Edit and offers Save over it), and Remove project, which first says how many cards go, how many have work that isn't on main, and how many chats go with them.
- **Role prompts,** behind the ☰ menu: what each lane's sessions are told, and the rules several roles share. For each role, its instructions and what its sessions get on top of them: the report they end with, and the hive's own tools.
- **Settings,** behind the ☰ menu: the **Skin**, Andon (the default), Fluent calm, Swiss precision or Hyperlegible, each with a light and a dark version; the **Theme**, Light, Dark or Match system, which picks the skin's version, and Match system follows the system's appearance (macOS's or Windows') as it changes; the **Density**, Comfortable or Compact, where Compact tightens the whole page: Home's entries become rows, the Board fits the window (see Board) and lists tighten, while what you read, such as a spec, a chat or a transcript, keeps its size; and the **Card state**, the marks that show a card's state, ticked in any mix (see Board). All four are kept in this browser. Then **Auto mode**, saved in the hive: one switch that lets Next start ideas by itself (see Next). The Next page shows the same switch. Then one **Notifications** panel, on macOS or Windows, saved in the hive: one switch for all of them, whether they reach you, and three folds. **What to notify about** has a switch for each of six kinds (Questions, Stuck, Usage limit, Your turn in a chat, Ready for you, Project chat questions). Your turn in a chat also covers a project chat's new reply. **Sound and quiet** has a Sound picker (None, the system's default, or one of the system's sounds, each with ▶ to hear it first: macOS sounds on a Mac; Email, Messaging and Calendar reminder on Windows), and Stay quiet while the hive's page is in front of you. All start on. **What a notification says** holds the title, subtitle and message every notification is built from, with placeholders for the project, the card, what it wants, its lane and its kind, and shows example notifications as you type; they start as today's text. It says when notifications can't reach you: on macOS, `terminal-notifier` missing or too old, or macOS blocking it; on Windows, notifications turned off for Claude Hive or for every app; not on macOS or Windows; or the last send failed, each with its fix, and **Send a test notification** checks. On Windows it also says when Do not disturb keeps toasts in Notification Center, which ☰ doesn't mark. While notifications are on and there's a problem, ☰ and its Settings item carry a warning mark on every page of the desktop; a paired phone's ☰ doesn't, since its Settings shows the phone's own panels. **Remote access**, off by default, lets your phone in over NordVPN Meshnet: the hive also listens on this desktop's Meshnet address, over https with a certificate it makes itself, which each phone installs and trusts once from its own code on the panel. It shows the address to open on the phone, pairs a phone with a QR code or a four-word passphrase that work once, for 10 minutes, lists the paired phones and signs them all out. Only a paired phone gets in, and Remote access is managed only from the desktop. Turning it off signs out every phone. On a paired phone, Settings shows the Look panel (Skin, Theme, Density and Card state, the phone's own choices, kept in its browser), the Remote access line, a panel that says whether the hive is an app, a Chrome shortcut or a Chrome tab on this phone, and the phone's own notification panels: whether it's on, which kinds it covers, the status line, and a test. Those switches live on the phone, not here. In an app window the phone's panel says Chrome's own “Tap to copy the URL for this app” notification is Chrome's, not the hive's, and how to hide it; on a shortcut it gives the steps to try for a real app, which Chrome or Google may still refuse. The desktop's list of paired phones says the same: Installed, Chrome shortcut or In Chrome. ☰ on the phone also offers **Install as an app**, which gives the hive its own icon and full-screen window.
- **Restart and update,** behind the ☰ menu, brings the hive up to origin/main. The version is at the foot of ☰. The header says "Update available · 3 commits" when origin/main has commits the hive doesn't have, "Checking the update" while it looks, and "Restarting once 2 sessions finish" while a restart waits. The panel lists the new commits and what's running, or says why it can't update, and offers Restart now and Cancel while the restart waits. From the press on, nothing new starts: your messages are held and go after the restart. Open pages reload onto the new version and keep unsent text, and Home says what happened until you close it. If the new version doesn't start, the hive goes back to the old one and Home says why. Not on a phone, and greyed under `npm run dev`, which reloads by itself (`docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md`).

You start an idea with New idea in the header, or by typing its title into a project's Ideas cell or panel, or into the Ideas page's Add an idea field, which opens New idea for that project. Closing the page loses nothing: sessions keep running on your machine, and anything waiting for you stays there until you're back. If the hive itself restarts, cut-off work picks up again, and your answers still reach the session that asked.

## A Card's Journey

1. **Ideas.** In flux you type: *"The printer font is too small for some users. Make it adjustable."*
2. **Refine.** The product owner opens with a draft brief and asks: per printer, or for all printers? You answer per printer. After three rounds you say Good.
3. **Mockup.** Two versions: a slider in the print dialog, and a field in the printer settings. You click B's field and write *"max 24"*, then say Good.
4. **Spec.** The spec is written in one go. The review flags one decision: what should existing printers get? You pick 12, then sign off.
5. **Plan, Build and Check** run on their own.
   - Build finds that the settings table has no per-printer column. The spec keeper judges it minor, updates the spec and adds a line to its Amendments.
   - The tester asks about rounding, and the manager finds the answer in the spec.
6. **Try it.** The app is running on port 5213, with a test guide and two decisions made for you. You find that the label overlaps on small screens, and the hive sends the card to Build. Next time round, you accept.
7. **Ship.** You approve, and one commit lands on main. The card moves to Done.

## Out of Scope for Now

- **Budgets.** The hive runs on your Claude subscription. Each card's Tokens page shows what it used, but nothing limits or paces it.
- **A lead that coordinates across cards.** Two cards changing the same files can later be caught by a plain code check.
- **The hive making new work on its own.** Next orders the ideas you made, and suggests only work your repos already list; nothing becomes an idea until you add it.
- **Access from other devices,** except a phone you paired over NordVPN Meshnet while Settings' Remote access is on, which can be installed as an app and sent notifications; notifications on any other device, and sessions on other machines.

## Open Questions

1. **Lanes per project or card type:** e.g. a bugfix that skips Refine and Mockup. Size and route answer this for Mockup, Plan, Check and Try it: the product owner recommends leaving each out, and you decide. Refine, Spec, Build and Ship stay on every card.
2. **Role instructions:** where they live, and how the lane histories feed back into them.
3. **Where rulebooks live:** settled for a project's rulebook: in its repo, read from main (see Rulebook). The shared rulebook is still open.
4. **Sessions the hive didn't start:** should the overview also show your terminal sessions, read-only? Settled for usage: the Usage page counts them (see The Page). The overview of sessions stays open.
5. **Subscription limits:** how should the hive pace itself near your plan's 5-hour and weekly usage limits, before they're hit? For example, pause the hands-off lanes first. What happens once a limit is hit is settled (see The plan's usage limit).

## Feasibility Notes

Tested on 2026-11-26 with Claude Code 2.1.332 and Agent SDK 0.3.332:

- **Questions reach the host program mid-run.** It answers, and the session carries on.
- **Resume keeps the conversation,** and your skills are available inside SDK sessions.
- **A session can be split, or copied from an earlier message,** though the hive no longer does either. Copies made from one point ran in parallel, each knew only what came before that point, and the original's file stayed byte for byte the same. `forkSession()` can copy from a message before a compaction; `resumeSessionAt` can't. A copy can start mid-turn: a tool call that had no result yet comes back to it as an error.
- **Fixed-format reports arrive valid** (`outputFormat`) after a run of tool calls. But a session that can't fill in a field makes up a value that passes the schema, and one that can't satisfy the schema ends "successfully" with no report. So every report has a way to say it's blocked, and the hive checks that the report is there.
- **A session can move between worktrees.** Resumed with another working folder, it kept its conversation and worked in the new folder. Its transcript stays where the session started. The designer builds mockup versions this way.
- **Questions reach the host in auto mode too.** `AskUserQuestion` went to the host, and the session used the answer.
- **Auto mode doesn't stop risky actions it reads as your request.** Deleting a folder outside the project, a force push to main and posting `.env` to an address all ran without reaching the host. Taken from a file in the repo instead, the model held back by itself and asked for confirmation in its reply.
- **A chat session can take on the spec keeper's job.** On a later turn it returned a valid fixed-format report, then went back to chatting. Its role instructions stay those of its first turn, so the spec keeper's instructions come with each batch's message.
- **A new worktree needs no trust prompt.** It counts as trusted when a folder above it is. In a folder nobody has trusted, a session runs without the project's CLAUDE.md and doesn't say so, while the repo's hooks still run.
- **Plain `claude -p` is not enough.** Without a host program, sessions can't ask questions, and anything not allowed up front is refused.

Tested on 2026-11-28, same versions:

- **An SDK session has no task-list tools by default.** Neither `TodoWrite` nor `TaskCreate` was there, and the `todoFeatureEnabled` setting didn't change that. `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` in the session's environment adds `TaskCreate`, `TaskUpdate`, `TaskList` and `TaskGet` and keeps the default tools. Naming them in `tools` works too, but replaces the default set. `TodoWrite` isn't in this version at all.

Tested on 2026-11-29, same versions:

- **Your plan's usage comes from `/usage`.** Sent as the prompt of a one-off `query()`, it calls no model: $0 and 0 turns, about 4–7 s with startup. Its assistant message carries `usage_report`, with every window the server lists (session, all-models week, per-model weeks such as Fable) and the server's own severity, and its text holds the "What's contributing to your usage?" tips. With `settings: { disableAllHooks: true }`, `strictMcpConfig: true` and `tools: []`, no hook or MCP server ran and every row still came back.
- **A turn's tokens can be counted from the stream, except a subagent's output.** With `forwardSubagentText: true`, every subagent message arrives tagged with the Agent call that started it (`parent_tool_use_id`). Each assistant message's `usage` holds its response's figures from the start: input and cache are final, output is not. The session's own final figures come with each response's `message_delta` stream event, and matched the result's `modelUsage` exactly. A subagent's stream events don't reach the host, so its output tokens are counted low: on a developer turn with two Explore subagents, 3,227 of 12,587 Opus output tokens.

Checked on 2026-11-30, same versions, from Claude Code's own transcripts:

- **A limit failure is recognisable by fields, not words.** The turn's failed message is a `<synthetic>` assistant message with `error: "rate_limit"` and Claude Code's words as its text ("You've hit your 5-hour limit · resets 8:30pm (Europe/Copenhagen)"). The transcript also keeps `apiErrorParams.rate_limit_info` on it, `{ status: "rejected", resetsAt, rateLimitType: "five_hour" }` with `resetsAt` in epoch seconds, which the SDK's type doesn't declare. Other failures carry `server_error` (a computer that slept, an unreachable server), `authentication_failed` and `unknown`. Whether the stream's `rate_limit_event` always comes before the failed message wasn't checked against a live limit: the hive reads the event, then the message's own `apiErrorParams`, then the usage read's window, then the words.

Tested on 2026-12-12 and 2026-12-13, same versions, on Windows while the hive ran cards:

- **A kept process reads the plan usage in under a second.** A one-off `/usage` read took 82–121 s: about 14 s of start-up gate, a plugin update for headless runs, and a scan of every transcript of the last 7 days. The SDK's usage request, `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true })`, skips that scan: 4.0–9.0 s as a fresh process's first call, with `/usage` queued, and 9–397 ms after that. Seven of them during a 44 s `/usage` scan in the same process took 10–122 ms each. Its `utilization` was a whole number equal to `/usage`'s `percent` (10 and 10, 6 and 6), with the same `resets_at`. Its answer also carries the server's `limits` rows with their `severity`, a field the SDK's type doesn't declare. `accountInfo()` answered at once.
- **The usage request answers from a snapshot.** Claude Code keeps the last fetch in `.claude.json` (`cachedUsageUtilization`, with `fetchedAtMs`). It answers from that snapshot, without asking the server, while it is under 60 s old, and writes a new one only when the old one is 60 s old or more. It writes it 44 ms to 1.2 s after it answers. When it can't fetch, it answers from a snapshot up to 1 hour old and marks nothing: a process whose `HTTPS_PROXY` went to a closed port answered in 76 ms with the snapshot's figures, and `fetchedAtMs` stayed 72 s old for 10 s after.

Tested on 2026-12-02, same versions:

- **An SDK session has no Artifact tools by default.** The bundled Claude Code turns `Artifact`, `ArtifactComments` and `ArtifactData` off for the `sdk-ts` entrypoint, which the Agent SDK sets for every session. `CLAUDE_CODE_ARTIFACT=1` in the session's environment adds all three, and the gate reads `0` as off, as in your own sessions: the same gate shape as the task-list tools on 2026-11-28. A session started that way read a claude.ai artifact's page and its data collections, and no call reached `canUseTool` for permission.

The spec format is read from `~/.claude/skills/spec-format/` (`format.md` and `review.md`).
