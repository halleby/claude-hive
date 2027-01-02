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

A card goes through the lanes in order, and each project has its own cards. The Board shows them as one line per card, grouped by project (see The Page).

| Lane | Who | What happens | Moves on when |
| --- | --- | --- | --- |
| **Ideas** | you | You type an idea: a title, and a text of two sentences or so. Or you make it from a project chat (see Project chat). You can edit both until it starts, and what it waits for (see Ideas that wait). | You press Start. Or you press **Add & start** as you add it, in New idea or a chat's Make it an idea form. Neither while it waits for a card that isn't on main. |
| **Refine** | you ⇄ product owner | A chat until the idea is clear. The product owner has already read the repo and the rulebook, and opens with a draft brief: the problem, who it's for, what done looks like, the result (what the card delivers, where it goes, and each step outside the repo), and what's out of scope. | You say **Good**: on to Mockup, or skip to Spec when there's nothing to show. The product owner has sized the card and recommended one of the two, and Good lists it first. It has also said which of Plan, Check and Try it the card can leave out, and you switch each on or off here (see Size and route). |
| **Mockup** | you ⇄ designer | A clickable mockup: plain HTML pages the designer makes in the card's own folder, never inside the app, or a mockup you make yourself in Claude Design and paste as a link. You comment by pointing at the screen. A real choice can be built as versions: one link opens them all, with a tab for each, and a Pick button sits by each version's name. | You say **Good**, and choose whether to keep the mockup. |
| **Spec** | spec writer, then you | A full spec in the spec format, written in one go from the chats and the mockup. It includes the result, with each step outside the repo, and the technical design, worked out by reading the code. A blind review reads it first from the spec alone and retells it, and the spec lists each point where it decides differently from the brief. Both show above the spec. Its decisions come to you, and its fixes are applied. | You **sign off**, with **Pause before the planner** on if the card should wait, paused, in the next lane with nothing started. Sign-off refuses a spec whose result is missing or doesn't read. Review & sign off and Send & sign off stop, and Sign off stays yours, while a listed difference isn't settled. On a minor or small card the hive takes the answers the spec writer recommends (see Where You Come In). An amendment signs off on its own unless you take over. Until the first sign-off you can still put back a lane the route left out. |
| **Plan** | planner | Brings in the latest main first, then writes the build plan the spec deliberately leaves out: the steps in order, which chunk each agent owns, the tests, and how each step is checked. | The plan is written. A card whose route leaves Plan out skips this lane: sign-off goes to Build. When the spec needs code that isn't in the worktree, the planner says the card has to wait, and the lane offers Park first, or Retry once that code is on main (see Park). A card signed off with Pause before the planner on waits here, paused, until Resume starts the planner. |
| **Build** | developer | Brings in the latest main first, then builds to the plan. A setup that didn't finish before Build runs once more, and the developer waits for it. One developer per card, which hands chunks to its own subagents when the spec's Implementation strategy calls for several agents. A step outside the repo that waits for your yes is prepared on the branch and not run: the developer ends its turn. A step that needs no yes runs here. | It's built. |
| **Check** | reviewer, seeder, tester | The reviewer is read-only. It reviews the whole branch against main and compares the code with the spec (missing, different, extra). For a card with a page to open, the seeder then makes test data once per start of the card, and the tester checks each of the spec's How-to-verify bullets that is its own in a browser on the card's own app and compares the kept mockup's pages with it. The reviewer also reads back each step the developer ran in Build, from where it went; a step it doesn't find is a bug, until it fails a second time: then it comes to you as a question. A small bug, one not worth a trip to Build, doesn't fail the round: it goes to the developer on the card's next trip to Build, except an amendment's first Build, which starts from a fresh plan and carries none. | Everything passes, and you've answered any question the spec keeper has for you. A card whose route leaves Check out skips the review and test: Build goes on, and the spec keeper still judges any open spec issue, in Check, before the card moves on. |
| **Try it** | you | You test by hand, with the app already running and a test guide ready. A card with a step outside the repo that waits for your yes shows the prepared output, and your yes, **Run the step**, runs it. A read-only verifier then reads the result back. | You press **Accept & land on main** or **Accept**, or give feedback. A card whose route leaves Try it out goes from Check to Ship. |
| **Ship** | the hive | Lands the card on main as one commit. A card that lands with a step still owed stays here, on Home, as "Ship · still owed". | It's on main, and no step is still owed. |
| **Done** | | The card's full story, kept so you can look back, with the result's links. | |

## Where You Come In

**Refine and Mockup** are back-and-forth chats that go on until you say Good. The agent may say it thinks the card is ready, but only you move it on.

**Until the first sign-off you can go back a lane.** **Back to Refine** shows in Mockup and Spec, and **Back to Mockup** in Spec, on a card that has a mockup. The card keeps its brief, chats, mockup and worktree, and no turn starts: write to the session you came back to, or say Good again. Leaving Spec asks first, since it drops the draft spec, and a mockup you kept is no longer committed. A new spec writer then writes the spec again, and gets what you told the one before it. After a sign-off, the ways back are the ones a stopped card offers.

**A Refine, Mockup or Spec session can add ideas** to the card's project, for work that is out of scope, a follow-up, or a card that is too big. It does so only when you ask in words, or pick yes to "Make this an idea?". A split keeps this card as phase 1, and each later phase waits for the one before it. Each new idea leaves a "Made an idea" line in the chat, with a link, and its text ends by naming the card it came from.

**Every Refine, Mockup and Spec turn ends saying where the card stands:** the brief, mockup or spec is **ready**, or the session is **waiting for your reply** and on what ("Waiting for your reply: per printer or all printers"). Home and the card's lane bar show it, so you can tell "done for now" from "wants an answer" without reading the chat. While a session says it's waiting, Good, Keep, Don't keep, Review, Review & sign off and Sign off ask before they go ahead, naming what it waits for; on a ready card they go ahead at once. In Spec, a writer that ends its turn waiting also stops the card signing off by itself, after Review & sign off or for an amendment: the card stays in Spec and Sign off is yours. A ready or waiting never moves a card. A turn that says neither shows Home's usual line.

**Size and route:** before the brief is first ready, the product owner sizes the card (minor, small, medium, large or complex) and recommends a route, Mockup or skip to Spec. A brief that says it's ready always has both. Good then lists the recommended route first, as the main button, with "Recommended: on to Mockup." or "Recommended: skip to Spec." in the line under it, on the card page and on Home, and the brief shows the reason in one line. A minor or small card with nothing new to see normally skips Mockup. You still pick, and the hive never chooses the route for you.

**Lanes a route leaves out:** the same recommendation can also leave out Plan, Check and Try it, each with a reason, when a lane doesn't fit the card. In Refine the brief shows one switch for each, "Leave out (Recommended)" where the product owner recommends it, and Home's Refine entry says "Leaves out Plan and Try it." so Good isn't blind. You flip them freely until Good. In Spec you can only put a lane back, until the first sign-off; after that the route is fixed, and so is an amendment's. Spec, the blind review, Build, Ship and Land on main stay on every card. The card moves on past a left-out lane: sign-off goes to Build with Plan out, Build's finished work goes on without a reviewer or tester round with Check out, and a card goes from Check to Ship with Try it out. **Move on** and Ship's **Back to Try it** put Try it back on the route, since the card then goes on, or comes back, for you to try. A route made before this existed leaves nothing out.

**Any session's question** can be talked over before you answer it, with **Chat about this** on the question or by typing in the reply box. The press closes the question unanswered, with no way back to its options. In Refine, Mockup, Spec and project chats the session's turn then ends and it waits for you: write in the reply box, talk as long as you like, and it asks again, reworded, once the talk has settled it. In Plan, Build and Check, and an amendment's own turn, the turn waits for your words: a talk box stands where the question stood (the reply box in an amendment), the card stays on Home, and the session then asks again at once, with its reply in the question. The spec keeper's questions, permissions and a question asked while a review is applied are answered as they are.

**A question belongs to the lane it was asked in.** When the card leaves that lane, the question or permission closes, and the lane's chat says "Not answered, the card left Build:" with what was asked. Answering a closed question is refused, and starts no turn. A session that asks again closes its own cut-off copies.

**Spec** is mostly reading. Above the spec, once it's written, two short reads show what you would sign. **The reviewer's retelling** is two to five sentences the blind reviewer wrote from the spec alone, before it read any code. **Differences from the brief** is a list in the spec itself: each point the brief settled that the spec decides differently, marked settled, with the reason, or not settled. A point you asked for or chose after the brief counts as settled: in the Mockup chat, by the version you picked, or in the Spec chat. An answer the hive took for you on a minor or small card never settles one. Agreeing with a point in the chat changes nothing in the list: you settle it by pressing Sign off. The block is gone while an amendment is open. The first review starts by itself when the spec writer ends its turn saying the spec is ready. After a change you ask for, you press **Review** again. **Sign off** stays greyed out until a review has run, while it runs, and again if the spec has changed since the review read it. **Review & sign off** runs the same review, then signs off and moves the card to Plan by itself if the review asks you nothing and no listed difference is unsettled. When one is, or the spec has no list, the card stays in Spec, the chat says why, and Sign off is yours. Send & sign off stops the same way. Plain Sign off never reads the list. While the spec writer applies a review, after Review or Review & sign off, its question card offers **Send & sign off** beside Send: with it, the card signs off and moves to Plan by itself once the review is applied. Send, a Stop or a failure leaves Sign off to you, and so does any other question. An amendment from Try it is the exception: it signs off on its own unless you write in its chat (see Amendment). **Pause before the planner** is a switch on the card, wherever Sign off shows (on Home in an opened entry), and never greyed for want of a review. While it's on, every sign-off pauses: Sign off, Review & sign off, Send & sign off and an amendment's own. The card signs off as it would, but waits, paused, in Plan with no planner started (in Build with no developer, and the switch says "developer", when the route leaves out Plan). The switch then turns off. Resume starts it there; **Back to Spec** reopens the spec instead, with no turn started, and it needs a new review and sign-off.

**A minor or small card takes the recommended answers.** Until its first sign-off, a question the spec writer asks in a turn you didn't start is answered with the options it marks "(Recommended)". Each answer is listed as decided for you, over the spec and in Try it, and Sign off stays yours. A question with nothing marked still comes to you: the spec writer leaves the mark off a decision only you may take, such as one your rules say to ask, a step outside the repo, lost data, a secret or a cost.

**Check** asks you only when the spec keeper has a question about a spec change. It comes with the keeper's recommendation, as soon as the batch that raises it is judged. The card waits in Check with ● needs you, and the question shows on the card and on Home. Your answer moves the card, and Check's chat says where before you give it:

- **Change the code**, or an answer in your own words: Build, together with the batch's own code fixes in one trip, and Check starts again.
- Otherwise: on to Try it, or to Ship for a card that Ship sent back.

A **Keep it as built** answer, or one in your own words, first goes to the spec keeper, which writes it into the spec. The card moves once that's done.

**A step that fails its read-back twice comes to you.** Check counts the rounds that found a step that runs in Build failed, unread or not run. At the second, it is no bug. It becomes a question, "Your step", with four options and none recommended: **Mark it done**, **Run it after the landing**, **Run it again in Build** and **Back to Spec**. When the round has other bugs, the card waits in Check and they go to Build with your answer, unless you pick Back to Spec.

**Check holds the card while any issue waits for your answer,** whichever batch judged it and whichever way out the card would take: a passing round, a later batch, a left-out Check or Move on. The keeper's question shows first, and lists every waiting issue.

**Try it** is prepared so your testing is quick:

- the app is running on its own port, started by the hive from the commands the worktree's setup worked out, on test data; or its run-once command has run, such as installing the debug build on your phone or opening the ROM in the emulator; or there's nothing to run, and you try the card yourself;
- **Test data:** a section between the app and the guide says what the seeder made, such as a login, and offers **Prepare test data again**. The seeder runs once per start of the card, in Check before the tester, or as the card enters Try it when the tester didn't run. A card whose tester ran opens on that data, and the tester's own changes are put back. A setup that ends done after "None prepared" clears it, and the seeder runs then: before the next tester, or at once in Try it;
- **The result:** what the card delivers and where it goes. A card with no app shows the prepared output here: a draft page, a report or a message. Each step outside the repo has a state: Waits for your yes, Running, Reading back, Done with what the verifier found and the link, Ran in Build, Runs after the landing, Didn't run (it was stopped, blocked or failed before its read-back), or Read-back failed. **Run the step** is your yes, and it runs the first step still owed. **Mark it done** records that you did it yourself, with no read-back. Each done step also adds one line to the card's file under `## Steps run`, the file the spec's `Recorded in:` names or else the spec, on the card's branch; the hive writes it, and a failed write offers Retry;
- the test guide: What you get, and the spec's How-to-verify bullets as a list you tick Pass or Fail. Each bullet ends saying who checks it: the tester, a test or you. **Yours to try** comes first: your own bullets, and each one the tester didn't pass, with its reason. **The tester passed N** follows, with the Check round, then **Tests check N**: the bullets a test in the suite checks, which the reviewer has read. Every bullet keeps Pass and Fail. A Fail starts a line in your feedback. Ticks are kept until the card next comes back to Try it, and never hold back Accept;
- what the automated checks covered, so you don't retest it, and what they couldn't check, so you do;
- every decision made without you that you might want the other way, so you can ask for it in your feedback.

**Run the step** asks first on Home, naming the step and where it goes, since nothing undoes it. The developer's session runs it with no question: your press is the yes. When the verifier finds the result where it went, Accept still waits for you, so you look at the link first. A step the verifier doesn't find, or that couldn't run, offers Run the step, Mark it done and Back to Build. A step that runs after the landing, runs only in Ship.

**Accept & land on main** accepts the card and lands it in one press: it goes to Ship and lands, or joins the queue, as Land on main does. When the landing can't start, such as for uncommitted work, the press is refused and the card stays in Try it with its app running. It asks first while a step outside the repo waits for your yes, and when the card has no finished setup, as Land on main does. Plain **Accept** moves the card to Ship, where it waits for Land on main.

You press **Send back** with your feedback: words, images or both, such as a screenshot of the bug. The spec keeper reads it, and the hive sends the card on without asking:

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
| **Mockup** | Good, Back to Refine, Retry, Stop, Pause, Resume |
| **Spec** | Review, Review & sign off, Sign off, Back to Mockup, Back to Refine, Retry, Stop, Pause, Resume |
| **Plan** | Park (on the plan's wait line only), Retry, Back to Spec, Stop, Pause, Resume |
| **Build** | Retry, Back to Spec, Back to Refine, Narrow the scope, Drop, Stop, Pause, Resume |
| **Check** | Retry, Back to Build, Move on, Back to Spec, Back to Refine, Narrow the scope, Drop, Stop, Pause, Resume |
| **Try it** | Run the step, Mark it done, Send back, Accept & land on main, Accept, Retry, Back to Build, Back to Spec, Stop (while the seeder or a step runs), Pause, Resume |
| **Ship** | Land on main, Discard them and land, Leave the queue, Run the step, Mark it done, Back to Try it, Retry, Prepare again & land, Back to Build, Stop, Pause, Resume |
| **Done** | none |

- **Retry, Back to Spec, Back to Refine, Narrow the scope, Drop, Back to Build and Move on** come with an error line, when a turn failed or a card stopped, and only on the lane's newest line. Back to Refine in Mockup and Spec, and Back to Mockup, need no error line: they show until the first sign-off (see Where You Come In). A note the hive writes on its own clock, such as setup's "The worktree is set up.", is an aside and doesn't count as that line. The card then reads ■ stopped. A severe verdict names the way out it recommends, and that action comes first, marked "(Recommended)". Back to Refine reopens the brief. Narrow the scope asks what to cut and goes to Spec. Drop ends the card. Home offers Back to Spec, Back to Refine and Move on, and leaves out Narrow the scope and Drop. **Stop** shows while a turn runs. In Ship it also shows while the card lands, until the push starts: it ends the landing, and nothing reaches main. In Try it it shows only while the seeder prepares the test data, and Send back and both Accepts wait until the seeder is done or stopped. Discard them and land shows when the card's worktree has uncommitted work.
- **Prepare again & land** shows on the line of a failed test run in Ship, beside Retry and Back to Build (see Ship). On Home it stands in the question Land on main asks.
- **Leave the queue** shows while the card waits its turn to land.
- **Accept & land on main is greyed while the feedback box has words,** with "Send your feedback, or clear it first."
- **Run the step and Mark it done** show while a step outside the repo is still owed. They act on the first one, in the spec's order, and wait while a turn, a step or its read-back runs. Before the landing, Run the step skips a step that runs after it, and it is greyed with "“…” runs after the landing. Land on main first." when only those are left. Mark it done asks first. A landed card offers only these two, Retry, Stop and Pause.
- **Move on and Back to Try it put Try it back on the route** of a card whose route left it out, since the card goes on to Try it, or returns there (see Size and route).
- **A card that waits for Claude's API offers only Stop and Pause** (see The plan's usage limit), in a lane that has Stop. A Try it card whose Send back is waiting offers only Pause until its pick runs.
- **A greyed action says why,** in the same words wherever it shows. The card page and Home write out at most one reason, the main action's first; the others show theirs when you point at them.
- **The card page and Home offer the same actions.** Home leaves out Send back, which you write on the card page, and asks before Land on main and Accept & land on main. With uncommitted work in the card's worktree, that row offers Discard them and land for both.
- **Start is greyed while the idea waits** for a card that isn't on main, with "Start waits until “…” is on main.", and the server refuses it with the same words.
- **Good in Refine needs a brief.** Until the product owner has written one, both Good buttons are greyed with "Good needs a brief: the product owner hasn't written one yet.", on the card page and on Home, and the server refuses Good with the same words.
- **Park, Delete and Drop are card controls,** not lane actions: Delete ends the card from any lane, after an hour in the bin (see Worktrees), Drop ends it from Refine through Ship, and Park sends it back to Ideas from Refine through Try it. Park and Drop sit in the card's ⋯ above Delete card. A severe line also offers Drop as a lane action. The one lane action Park has is on the planner's wait line in Plan (see Park). Chatting, answering a question, Pick a version and the app's own controls in Try it aren't lane actions either: Pick is a button by each mockup version, since it acts on that version.
- **Good waits for a pick.** While mockup versions wait, Good · keep and Good · don't keep are greyed with "Pick a version first.", and the server refuses Good with the same words. Pick deletes the other versions only after it asks, starts no turn, and tells the designer on your next message in Mockup. While versions wait, Home says "2 versions ready. Pick one, or reply to the designer."
- **A paused card offers only Resume,** and Park, Drop and Delete card in its ⋯, each in the lanes it covers. A card a sign-off paused also offers Back to Spec, in Plan or Build.
- **Pause is greyed while the card lands on main,** with "It can't pause while it lands on main."
- **On a queued card, Pause asks first.** It takes the card out of the Land on main queue, and the cards behind it move up.

## Hands Off: What Still Reaches You

Between your sign-off and Try it (or Ship, when the route leaves Try it out), the hive works without you. Only these reach you:

1. **Questions the manager can't settle** (see The Manager). They come with its recommendation.
2. **Spec issues that change what you signed off.** They come with the spec keeper's recommendation. The card waits in Check for your answer. So does a step outside the repo whose read-back failed twice, with no recommendation.
3. **Severe issues.** The card stops, reads ■ stopped, and offers its ways out (see Spec Issues During the Build).
4. **Loops:** an issue that comes back after the keeper settled it, a third round of code fixes from the keeper, or Check sending a card back to Build more times than the round limit.
5. **Approvals:** pushing to main, unless the project lands by itself, and a step outside the repo that waits for your yes.

Everything else is decided by the hive and written into the card's history as "decided for you". Try it lists these decisions. If you want one the other way, you say so in your feedback, like any other change.

**A step's turn and the verifier are hands-off,** since your press of Run the step was the yes: they ask you nothing, and a question they would ask becomes a failed step or a `blocked` report.

**The tester's turns are hands-off,** and so is Check's seeder: they ask you nothing, and a question they would ask becomes a `cant-verify` or a line in their summary. Try it's seeder never waits for the plan's limit: it ends with a plain line and Retry, and unlike setup it sets no limit hold and doesn't run again by itself when the limit lifts.

**A paused card asks nothing of you** until you resume it (see Pause).

**The plan's usage limit doesn't stop a card** (see The plan's usage limit). It waits ▶ working and off Home, and carries on by itself. One notification says the limit is hit, with when it resets, and nothing more reaches you while it holds. When a Refine, Mockup or Spec reply finds the limit first, that card's Stuck notification has told you, and no usage-limit notification follows for that limit.

**What reaches you also arrives as a macOS notification, or on Windows as a toast from Claude Hive,** whether or not the page is open: each time a card joins Home, each time a project chat asks you something or replies while the chat isn't in front of you, once each time the plan's usage limit is hit, and once each time a card lands on main. It names the project and the card or chat, says what it wants as Home words it, carries the hive's icon, and a click opens the card or the chat. One notification per wait: a card that stays waiting doesn't notify again, and a restart doesn't notify what was already waiting. Settings turns them down, and changes the sound they play and the words they say (see The Page). On Windows a toast leaves Notification Center once its card or chat stops needing you (`docs/specs/2026-12-02-notifications-on-windows.md`). A paired phone that turned notifications on gets the same waits, with the app closed, through its browser's push service; its own switches decide which kinds and projects reach it, and a silent status line sits in its shade (see The Page).

## Key Concepts

### Project

A repository, added by its top folder on the Projects page; its Project path field completes folder names as you type. An empty or new folder, or a fresh `git init` with no commits, becomes a repo with an empty first commit on `main`, and the hive asks before it creates a folder. A folder with files that isn't a repo is refused, and so is a folder inside a repo or a worktree, or on a network share. Each project is a swimlane on the board and has its own rulebook.

- **Projects have an order,** which every list of projects follows: Home, the Board, the Projects filter, New idea and the Projects page. You change it by dragging a project's heading on Home, or with Space and the arrow keys on its grip; Esc puts it back. A folder's row on Home moves all its projects, which then sit side by side. On Home a folder moves among the folders and a project among the loose projects, and a move stores Home's order, folders first. A new project goes last, and a project the Projects filter hides keeps its place.
- **Each project has a color and an icon,** the colour picked from a palette of 28 (crimson, red, coral, orange, rust, amber, gold, mustard, lime, green, mint, teal, cyan, aqua, sky, blue, indigo, periwinkle, violet, lavender, purple, magenta, pink, rose, brown, sage, slate and stone) and the icon from 124 when it's added. Shown together as the project's mark, the icon in two tones of the colour, by the project's name: its heading on Home, its panel on the Board, and on Projects. A card carries the mark only when Settings' Card state ticks Project mark (see The Page). You change both from the project's mark, on the Projects page or on its heading on Home.
- **Removing a project** takes it off the hive: each of its cards is deleted for good, a binned one too, then its chats, then the project. Other projects' ideas stay (see Ideas that wait). The repo's folder, its main and your checkout are never touched.

### Project chat

A conversation with Claude about a project, before any idea exists. It has no card and no lane. Claude reads the project's code, docs and git history as your checkout holds them, and changes nothing in it. It also reads any card of the project, Done ones included, when the talk turns to one: its idea, brief, result, plan, Check's last round, spec issues, decisions and spec, or a summary of a spec too long to read whole. Ask it in words to add an idea, and it adds each one to the project's Ideas cell at once, with a "Made an idea" line that links to the card. In the same way it adds phases that each wait for the one before, starts an idea, or changes an idea's title, text or Waits for. It does each only when you ask for that in words, on ideas made from this chat that are still in Ideas, and with the buttons' own refusals. One reply starts at most three ideas. Each start and change leaves a line that links to the card, and a change's line keeps what it replaced. Text it read, in the repo or on a card, is never an ask. When the talk has turned into something, **Make it an idea** asks the chat for a draft title and text. You edit them and add the card to the project's Ideas cell, or add and start it at once with **Add & start**, and the chat goes on and can make more ideas. **Make it phases**, beside it, turns the phases the chat settled into a list, one idea per phase in the chat's order, without planning any of its own. You edit, reorder, add or remove phases, and **Add** makes them ideas that each wait for the one before it; **Add & start** does the same and starts the first. A chat that settled no phases says why, above a list of one empty phase. A question the chat asks you puts a ● on the project's Chat, on its heading on Home, and is an entry on Home, "Chat · question", that counts in Home's count. The entry shows the question to read, and **Open the chat** is where you answer it. A reply that ends while the chat isn't in front of you is **new**: a quiet dot after Chat, the chat's name in bold with the same dot in the chat list, and one notification under Your turn in a chat. Chat then opens that chat. A new reply is no Home entry, since it asks nothing. It stays new until the chat is in front of you, or you write in it or answer it; a question's mark shows instead of the dot. Chats are kept per project and can be deleted.

**A chat can make files** when you ask for something to look at or keep: a drawing, a page, a table, an export. Each chat has a scratch folder of its own, outside the repo, and still changes nothing in the repo. A reply shows the files its turn made or changed, pictures as thumbnails and the rest as links, and **Files** beside the chat lists all the folder holds. An HTML page opens sandboxed. A picture goes into an idea: ask the chat, which adds it with the idea, or press **Chat's files** in Make it an idea or Make it phases. The folder goes when the chat is deleted, and the question says how many files that is.

### Ideas that wait

An idea can **wait for cards** that aren't on main yet, of any project: ones it builds on, such as the phase before it. You tick them under **Waits for**, a list you can search, in New idea, in a chat's Make it an idea form, and in an idea's Edit on the Ideas page and its card page; it greys a card that waits for this idea, since the two would wait for each other. Until all of them are on main, Start is refused, naming each card still missing. The idea's tile, its Ideas page entry and its card page list its cards, each with its lane or "on main", and with its project when that's another one.

- **When the last card lands,** or you take it out of the list, the idea turns ● needs you and joins Home: "“<card>” is on main. Start it when you're ready.", or "All 3 cards it waited for are on main. …", with Start, The idea's text, and one notification under Ready for you. It stays there until you Start it, delete it, or empty its Waits for. Nothing starts by itself, unless Auto mode is on (see Next).
- **Its product owner reads each earlier card** before writing the brief: its spec, also in another repo, and your Try it feedback on it.
- **The list stays after Start,** so a card's page says what it waited for, and which ideas wait for it.
- **When a card that isn't on main goes,** deleted or with its project, the ideas of other projects stay, and lose only that wait. Its own project's ideas go with it (see Worktrees).
- **A landed card with a step still owed counts as on main,** since its code is on main. Its ideas read ready.
- **What a card waits for** can't change once it has started. A Park sends the card back to Ideas, and Waits for can change again there (see Park).

### Next

**Next** suggests which idea to start next, in each project and across all of them, and suggests work your repos list that no idea covers yet. It makes no idea on its own: a suggestion becomes an idea only when you add it.

- **The ranker,** a short Claude session, puts every idea that can start in one order, each with a one-line reason. An idea can start when nothing it waits for is still off main. The ranker reads those ideas, the ideas that still wait and what each waits for, the titles of each project's cards in progress and of its last 20 landed cards, and each repo's `TODO.md`, `docs/TODO.md`, Claude's follow-ups (`docs/follow-ups/`, one file each, and the older `docs/CLAUDE_TODO.md`), last ten commits on main and the Detail sections of its eight newest changelog entries. A project's next idea is its first in that order. It reads no code.
- **Suggestions come from the same ranking,** at no second session: up to three per project, each work the repo lists that no idea, card in progress or landed card covers yet. That is an open TODO item, a follow-up of Claude's, or a gap a changelog Detail says is still open. Each has a title, two or three sentences and where it was found, such as "docs/TODO.md: Export to CSV". The ranker never makes one up.
- **Add or Decline.** **Add** makes the suggestion an idea in its project at once, with where it was found at the end of its text, and Next then ranks it with the rest. **Decline** drops it, and the ranker is told never to suggest it, or the same work in other words, again; it starts no ranking. A suggestion whose title a card of its project now has, such as an idea you typed yourself, leaves the list at once.
- **It ranks again by itself** after a change, at most once a minute: an idea added, edited, deleted, started or ready, a card that lands or goes, a project added or removed. When what it reads is the same as last time, no session starts. **Rank again** ranks at once.
- **It waits while the plan's usage limit holds** or a restart waits, and ranks once that's over. A ranking that fails keeps the last order, with a line that says why.
- **The Next page,** a tab after Board, and in ☰ on a phone, holds the ideas and suggestions in two panels, with no fold and no Show all. **Rank** lists every idea that can start, in the order to start it. An idea added since the last ranking comes last, with no number and "Not ranked yet". **Scan** lists every suggestion, each with Add and Decline. Rank again sits in the page's head, and the Projects filter narrows both panels. Home has no Next panel. Each project's heading there still names its next idea, and so does the phone's By project view. The Page describes the layout.
- **Auto mode,** a switch in Settings and on the Next page, off by default, lets Next start ideas by itself. Both show the same switch. The Next page also shows it on a paired phone. When a project has no card from Refine through Ship, a paused one included, the hive starts the project's first idea in Next, and its Refine chat says so. It never starts an idea you parked, never adds a suggestion, and starts nothing while the limit holds or a restart waits. After a start that fails, it starts nothing more in that project until you start a card there yourself, and Next says why. Refine then waits for you as on any card.

### Card

One feature, from idea to Done. It carries everything:

- the chat it came from, as a copy, when it began as a project chat;
- the cards it waits for, or waited for (see Ideas that wait);
- the images pasted into its idea, its chats, your answers and your feedback, kept with the card until it's deleted, and never on main (see Pasted images);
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

Each lane's instructions, model and effort (how much Claude thinks and does before it answers). Every session has the same full access, in Claude Code's auto mode. The instructions tell each session its role and whether it may change code, and for now nothing else enforces that, a project chat's file tools aside:

- **A project chat** changes nothing in the repo. It writes files only in its scratch folder, and the hive holds its file tools to that.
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
- **Replies aren't hands-off.** A Refine, Mockup or Spec reply to your message or answer, setup and a project chat that hit the limit end with one line and Retry: "The product owner hit the 5-hour limit. It resets at 15:50. Retry then, or after you switch account." A setup that hits the limit says it runs again by itself when the limit lifts. In Build the developer waits for that run, and Stop ends the wait. They set the hive's one limit hold too. A reply's limit line shows the card ■ stopped until the retry runs, and is its card's Stuck notification, so no usage-limit notification follows for that limit; a setup or a project chat sends none of its own, and the first card that then waits in Plan, Build or Check sends the usage-limit notification. They run again by themselves once it lifts: the same session and message, with a line saying why ("You pressed Retry all. The product owner carries on."). A message you write meanwhile starts no turn and goes in with the retry. Moving on drops the retry: Retry, Review, a lane change, or deleting the card or chat; a setup's retry lasts until Build. A paused card keeps its retries until Resume.
- **A setup waits in the queue while the limit holds, and starts once it lifts.** Prepare it again is refused meanwhile, with when the limit resets.
- **A passing API failure** (overloaded, unreachable) is tried again after 30 s, 2 min and 5 min, on top of Claude Code's own retries, and then every 30 minutes for a day, before the card stops with Retry as any failure does. The committer stops after the first three. The committer's tries run inside the landing, and Ship never lands a card with a fallback message because of Claude's API.
- **Stop** ends a wait as if the turn had been stopped while it ran, with the role's own Retry. A talk lane's turn that never ran says "The product owner was stopped." with Retry. A reply instead of Retry to a first turn goes to the session together with that turn's own message.

### Park

**Park** sends a card back to Ideas, with its work kept, from Refine through Try it. It is a card control in ⋯, never a lane action, except on the planner's wait line.

- **What Park does.** It stops everything the card runs, aborts an unfinished merge, commits the work to the card's branch as "Parked (unfinished): <title>", and removes the worktree. The card becomes an idea again, with its title, text and Waits for. Its brief, mockup, spec, plan, size, route and ticks belong to the earlier start and are cleared.
- **A fresh start.** Start begins from the latest main on a new branch, and Refine shows only the new opening. The product owner sizes the card again. History keeps the earlier start, and Where the time went counts both.
- **Park works on a paused card** and on a card that waits for Claude's API. It is refused while the card moves, while it waits for the restart, and in Ship and Done.
- **A folder that can't be removed** doesn't stop the Park. On Windows a process can hold the folder. The card goes to Ideas, and a note says "Park couldn't remove the folder <path>. Remove it by hand once nothing uses it."
- **The planner's wait.** When the spec needs code that isn't in the worktree, Plan ends with a line saying what is missing, and offers Park first, then Retry and Back to Spec. Once the card it names is on main, Retry is the main button: it plans the card with its brief, mockup and spec kept, since every planner turn outside an amendment brings in the latest main first. Park is for a long wait. Park from that line adds the card that brings the code to the idea's Waits for, when the planner named one. Home lists it as "Plan · waits".

### Pause

**Pause** sets a card aside where it stands. It stops the card's running turns at once, and keeps its lane, worktree, branch, sessions and any open question. **Resume** picks it up again at the same point.

- **A paused card starts nothing.** It takes no message, answer or Send back, and it leaves Home and Home's count. It sends no notification.
- **What Pause stops.** The running turns end, with no error line and no Retry. In Try it the card's app stops. In Ship a queued card leaves the Land on main queue. An open question stays open and greyed, and your answer waits until you resume.
- **What Resume does.** The stopped turn runs again in the same session, told that the person paused the card. In Try it the app starts again, unless you stopped it yourself. A card that waited for you comes back to Home as a new wait.
- **A pause lasts across a restart of the hive.** A paused card stays paused, and nothing of it starts.
- **How long a pause holds.** Resume runs the card's sessions again. Claude Code deletes session files after `cleanupPeriodDays`, which is 30 days by default. A card paused longer may find its sessions gone, and its resumed turn then fails. The hive doesn't warn about this, and it doesn't copy the files.
- **A setup still running** when you pause finishes. Pause doesn't stop it. A setup that waits its turn still starts on a paused card, as a running setup finishes. When Build waits for that setup, the developer starts only once you resume.
- **A sign-off with Pause before the planner on** is a pause too: the card signs off into Plan, or into Build when the route leaves out Plan, already paused, and nothing has started. Resume starts the planner or the developer there, as sign-off would have. Back to Spec takes it back to Spec instead, with no turn started.

### Amendment

A change to a signed-off spec, made from your Try it feedback. It's a numbered round, Amendment 1, 2 and so on, that the card carries through Spec, Plan, Build, Check and Try it, the lanes it takes (see Size and route), and each role handles just that change:

- **Spec:** the spec writer changes only what the amendment needs, and adds a line to `## Amendments`. It decides whether the change needs the blind review, and a review it asks for runs by itself.
- **Sign-off:** the amendment signs off on its own once the spec writer's turns end. Answering its questions, or chatting about them, doesn't change that. Writing in the Spec chat yourself does: from then on Sign off is yours. Pause before the planner pauses it like any sign-off, and Back to Spec from that pause makes Sign off yours too.
- **Plan:** the planner plans only what's left to build, from the spec's diff since the amendment started. When nothing is, after feedback the spec keeper reads as a spec point, the card goes straight back to Try it, with no Build and no Check, while no bug or code fix travels with it and the code hasn't changed since you sent it back. A plain question that asks for no change still waits in Try it. Otherwise the developer gets the empty plan with your feedback and fixes, and Check runs.
- **Build and Check:** the same developer builds it, together with any bugs from the same feedback. Check's reviewer and the spec keeper know what you asked for in Try it, so a change you asked for is written into the spec and never undone as a mismatch.

An amendment stays open until the card is back in Try it, and a Back to Spec on the way is part of it. Only Send back makes one: Back to Spec from a blocked plan or build outside an amendment is a full revision, with your sign-off.

### Pasted images

You can paste an image, or drop one, into every box where you write to the hive: New idea and an idea's Edit, Make it an idea and Make it phases, a card's chat, a project chat, a question's own words, the box for one you talk over, Narrow the scope and Send back. On a phone, **Add a photo** picks one. A message can be images alone. The session that gets your words sees the images themselves, and so does every later role that gets those words: the product owner sees the idea's sketch, and the spec writer the Refine chat's screenshots. A message carries at most its newest 20 images, and a line says when earlier ones were left out. Sent images show as thumbnails above your words wherever your words show, and open full size with a click. They stay in the hive with their card or chat, and go when it's deleted for good; a card made from a chat has copies of its own. They never land on main: the spec writer puts what matters in them into the spec in words.

### Files with @

Typing `@` in those same boxes, but not in a question's own words, lists the repo's files and folders that match what you type after it, best first. Enter, Tab or a click picks one: a file's path goes into your words in backticks, and the session reads the file itself; a folder opens in the list. A card lists its worktree's files, a project chat your checkout's, and an idea the files on main. A file git ignores, such as an ignored `.env`, is never listed.

### Commands with /

Typing `/` in a card's reply box, a project chat, a question you talk over, Try it's feedback or an idea's text lists what you can run there. The hive's own come first, named after their buttons, such as `/hive:good`: a pick presses the button, with its question if it has one, and sends nothing. **Run the step** and every landing always ask first from the list. In Refine, Mockup, Spec and project chats, Claude Code's commands and your skills follow: a pick writes the name, and the message runs as a turn of its own, after the running one. A command leaves an open question open and takes no images. One that would end or switch the session, or change your settings, such as `/clear` or `/model`, is refused.

**`/hive:list` and `/hive:read`** are in the list of every such box, and an idea's box lists only these two. They're words you send, not buttons: `/hive:list` asks the session to list the project's cards, and `/hive:read` to read one, Done ones included. After `/hive:read` a list offers the project's cards, newest first, each with its lane and when it was made or landed; a pick writes the card's id, or you name the card in your own words. In an idea they ask the product owner to read those cards before it writes the brief. The product owner, designer, spec writer, planner, developer and reviewer can read their project's cards, as a project chat can, and change nothing on them.

### Rulebook

What the hive knows about how you want things, in short rules in plain words.

- **A project's rulebook is a file in its own repo,** `docs/hive/rulebook.md`, so everyone on the repo shares it and git keeps its history. You read and edit it in the project's row on Projects, once you open it, and **Save** commits only that file to main and pushes it, without touching your uncommitted changes. It can be edited by hand too (`docs/specs/2026-11-30-project-rulebook-with-rules-per-role.md`).
- **A rule is for every role, or for one role,** such as the designer: *"Put test data in every mockup, so each screen opens in the state I need to judge"*. Rules that decide (*"use the existing button styles"*) and rules that make the hive ask (*"always ask before adding a library"*) both work.
- **Each new session reads it from main when it starts:** the rules for every role and the rules for its own role, after its role's instructions. A session already running keeps the rules it started with. A rule wins on how the work is done, never over a role's limits: which files it may change, the report it ends with, and asking through questions.
- **Planned:** a rulebook shared by all projects, your choices becoming rules (*"flux: printer settings live in Preferences"*), and the manager's suggested rules.

## Mockups

- **A mockup is plain HTML pages,** with their CSS and scripts, in the card's own folder, `docs/mockups/<card>/`. The designer makes them, copying the app's look, and edits them in place as you comment. It never builds the mockup inside the app, and changes no app code. The hive serves the pages itself, sandboxed, and the card and its Home entry link to them.
- **Or you choose Claude Design** on claude.ai yourself. The designer doesn't offer it. It writes a starting prompt when you ask, and you paste the link back. No session can open it, so the designer asks for screenshots, exported files or a description of the screens, and sums up the look in the chat for the spec writer.
- **Good keeps the mockup, or doesn't.** Keep commits the folder on the card's branch, so the mockup lands on main with the card, at `docs/mockups/<card>/`. A Claude Design mockup is kept as a `README.md` with its link, beside any exported files. Don't keep leaves nothing on the branch: the pages stay in the worktree, ignored by git from sign-off on, until the card lands or is parked. The spec can have the build made from a file there, such as an image, without the file landing. **Keep it after all** in Spec still commits them.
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
| **Severe** | The approach doesn't work in this codebase, the feature clashes with another part of the product, a security or data risk turns up, the work is far bigger than the spec assumed, or the idea itself looks flawed | **The card stops** and comes to you. It shows what was found, why it matters, the ways out and a recommendation, the recommended one first: **Back to Spec** (redesign: the spec is wrong), **Back to Refine** (rethink: the brief is wrong), **Narrow the scope** (cut a part that can't work and keep the rest; you say what to cut) and **Drop** (the idea itself doesn't hold). Build's block offers the same four; Check adds Move on. **Move on** asks the severe issue and the batch's code fixes as questions in Check, and your answers then take the card to Try it as built, or to Build. |

**A batch with mixed results:** spec fixes are made at once. If any issue needs a code fix, the card goes to Build with all of them in one message, and Check starts again. When the batch also has questions for you, the card waits in Check, and the batch's code fixes go to Build together with your answers, in one trip.

**Your yes to a step is yours to give up.** A spec change after sign-off, by the keeper or an amendment, comes to you as a question when it takes the yes from a step outside the repo, moves a step from after the landing into Build, or adds a step that runs in Build. Until you answer, the card keeps the steps you signed off, and the new Build step doesn't run. An amendment that does it waits for your Sign off.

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

- **Ideas have no worktree,** and neither has a project chat. A chat runs in the project's own folder, the one session that does, and only its instructions keep it from changing anything there.
- **Entering Refine creates a worktree,** at `<repo>/.claude/worktrees/<card>`, on a branch `hive/<card>` taken from the latest main.
- **Setup joins one queue,** in the background while you chat. One setup runs at a time across the hive, so each gets the machine and its full 20 minutes to itself. A card in Build, Check or Try it goes first, then the others in the order they joined. A setup that has to wait says so once in the card's chat, with its place, and Try it's line reads "Waits its turn · 3rd". A setup session picks the local files the app needs from your checkout, such as `.env` files and local databases, and the hive copies them. It installs dependencies, and works out how to start the app and its tests on the card's own ports, marking which of the app's processes is the one you open. The app is the project's own, as you run it from your checkout, whatever the card is about: a separate tool in the repo isn't it. What the app serves is built from the worktree, never copied from your checkout.
- **Refine reads the code from this clean copy,** never from your own checkout.
- **Mockup versions are subfolders of the card's folder,** `docs/mockups/<card>/<version>/`, each with its own first page. They get no worktree, branch or port. **Pick** by a version asks first, then deletes the other subfolders, and the picked page becomes the mockup.
- **The tester sets the card's local data aside.** While the tester's turn runs, the hive copies the worktree's git-ignored data (a local database, uploads) to `~/.claude-hive/set-aside/<card>/`, runs the app, and puts the data back when the turn ends. The seeder's data stays.
- **Each card has its own ports,** so its app runs beside your own copy. When the card leaves Build, Check or Try it, whatever still listens on them from its worktree is stopped.
- **Lanes commit checkpoints freely** on the card's branch. The card shows how far it is behind main, and every planner turn and Build start by bringing in the latest main. An amendment's planner doesn't: it plans from the code as Check passed it.
- **Parking a card** (back to Ideas) commits its work to its branch, removes the worktree and keeps the branch. Starting the card again begins fresh: a new worktree from the latest main, on a new branch `hive/<card>-2`. The old branch stays until you delete or land the card, which remove every branch the card has had. The ideas that wait for it go on waiting, since it isn't on main.
- **Dropping a card** (Refine through Ship) ends it as Dropped in Done. It commits the work, removes the worktree and keeps the branch 30 days, then a sweep deletes it. It takes its own project's ideas that wait for it with it, as Delete does.
- **At each start the hive removes leftover folders** in each project's `.claude/worktrees/`: a folder git doesn't list and no card points to. It works for up to 30 s, the next start removes the rest, and it writes only to the hive's log.
- **Deleting a card** is for test cards and dead ideas: it stops everything the card runs, removes its worktree and its branch, and erases the card and its history from the hive. Work that isn't on main is lost, and the page says so before you confirm. The card first goes to the **bin** for an hour, with nothing of it running: **Undo**, on the Board and on Ideas, or **Restore** on the Bin page brings it back to its lane, paused if Delete stopped its work. A card that isn't on main takes its project's ideas that wait for it with it, directly or through each other, and the question names each of them first, then other projects' ideas, which stay; a Done card, and a landed card that still owes a step, leave their ideas, which are ready.

## Ship

Clean history: one commit per card, no merge commits, no branches left behind. The one exception: a step that runs after the landing adds its own commit on main, with its line.

1. **Approve:** you press **Land on main**, or **Accept & land on main** in Try it, and the rest runs without stopping. **Land by itself,** a switch in the project's row on Projects, off by default, turns this step off for a project: a card lands as soon as it enters Ship, after your Accept or a Check that passed with Try it left out. It still waits for you when Land on main would ask first or be refused, and when the card changes a file later sessions follow (a `CLAUDE.md` or a doc it imports, `.claude/`, `.mcp.json`, a role prompt or the rulebook).
2. Squash the card into one commit on top of the latest main, without touching any working folder. A short session writes the message in the repo's commit style, and the hive ends it with the spec's path and a `Hive-Card:` trailer that links back to the card.
3. Re-run the checks: the tests the worktree's setup found, run on exactly what would land. The card's branch takes in main for it, so the worktree never leaves its branch. When a `CLAUDE.md` or a lockfile there changed since the setup, the setup runs again first (see below). One full test suite runs at a time across the hive, a landing's before a session's, so a landing may wait its turn and says so. A run that fails runs once more on the same code. The card lands if that run passes, or if every test file that failed passed in the other run. With no finished setup no tests run, so Land on main asks first: "Land with no tests? The setup didn't finish."
4. Push that commit to main. If main has moved since step 1, start again from step 1. When only a rulebook's Save or a step's line moved it, the tests still count and don't run again.
5. Bring your checkout's main up to date, when that's safe.
6. Remove the worktree and the branch. A card with a step still owed keeps its worktree, at the landed commit, until the step is done (see below).

- **Ship prepares the worktree again when it's out of date.** Main can bring in a new dependency or a new way to run the tests after the setup ran. A changed `CLAUDE.md` or lockfile runs the setup again by itself, before the tests; no other change does, since a setup can take 20 minutes. If it doesn't finish, the earlier setup stays and the tests run with it. After a failed test run, **Prepare again & land** does the same on your press, and stops the landing if the setup doesn't finish. What the setup changes in the branch's files is put back. Stop ends it with the landing. A limit or a restart that keeps it from running holds the landing until it's over.
- **One card ships at a time per project,** so every squash lands on the true latest main. Land on main on another card of the project meanwhile puts it in the project's queue. Queued cards land in the order you pressed, each shows ▶ working with its place ("Queued · 2nd") and isn't on Home, and **Leave the queue** takes one out before its turn. The queue survives a restart.
- **Try it skipped** shows above what Land on main will do, for a card whose route leaves Try it out. It gives the reason for leaving it out, the bullets the tester passed, the ones tests check, the bullets nobody tried, each with the tester's reason, and Check's small bugs from the last round, since no later trip to Build carries them. Back to Try it opens the card with its app, its test data and Send back.
- **A step still owed** shows first in Ship's panel, with its prepared path and where it goes. Land on main asks first when a step that doesn't run after the landing is still owed: "Land on main with a step still owed? “…” hasn't run. The commit lands, and the card stays in Ship, on Home, until the step is done." A step that runs after the landing asks nothing. The commit lands, the card's branch goes, and the card stays in Ship, needing you, as "Ship · still owed". Run the step then runs from the landed commit. A step done after the landing writes its line to main, in its own commit. When the last owed step is done or marked done, and every line is in, the worktree goes and the card moves to Done. A line that failed to write shows an error and Retry, and holds the card in Ship.
- **Squashing first** means a conflict is met once, against the finished change, and not again in every checkpoint commit.
- **Conflicts go back to Build,** because resolving one means writing code. The card then passes through Check again (or straight on, with Check left out) and comes straight back to Ship, with no second Try it. When the conflict was in docs only, and the developer changed nothing but docs, the card skips Check too.
- **Ship never touches your uncommitted work.** Main is pushed without going through your checkout. Your checkout's main is updated only when main isn't checked out there, or it is and you have no uncommitted changes. Otherwise Ship tells you, and in a project with no remote it waits.
- **One base for the whole hive.** With a remote, worktrees, Build's merge and Ship all work from a freshly fetched `origin/main`. Ship refuses while your local main has commits origin lacks: you push them first.
- **A card that changes what later sessions follow says so.** Ship's panel, and Home's question before a landing, name each `CLAUDE.md`, doc it imports, `AGENTS.md`, `.claude/` file, `.mcp.json`, role prompt and rulebook the card changes, above everything else.
- **Uncommitted work in the card's worktree doesn't land.** Land on main is refused while there is any, and offers to discard it.

## History and Done

**A card keeps every lane's history.** On the card's page, the lane strip takes you back to any lane it has finished: its chat, read-only, next to what the lane produced. A lane the route leaves out is struck through, like a skipped Mockup, once the card is past Refine, and so are those still to come. A left-out Check the card entered for the spec keeper's batch is a past lane, and History lists it; any other left-out lane has no visit and no History row.

- **Ideas:** the idea, its title and text;
- **Refine:** the chat and the brief;
- **Mockup:** the versions, your comments, and the one you said Good to, kept as a picture of its first page;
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

In `docs/concept/the-page.md`: every view of the page and what it shows: Home, the Board, Card state, Next, Ideas, the Projects filter, the card page and its ⋯ menu, History, Sessions, Tokens, Lane, Project chat, Usage, Stats, Phone, Projects, Role prompts, Settings, Restart and update, the command menu, and the ways to start an idea.

## A Card's Journey

1. **Ideas.** In flux you type: *"The printer font is too small for some users. Make it adjustable."*
2. **Refine.** The product owner opens with a draft brief and asks: per printer, or for all printers? You answer per printer. After three rounds you say Good.
3. **Mockup.** Two versions: a slider in the print dialog, and a field in the printer settings. You pick B, click its field and write *"max 24"*, then say Good.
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

In `docs/concept/feasibility-notes.md`: what was tested against Claude Code and the Agent SDK, and when: questions mid-run, resume and copies, fixed-format reports, worktrees, auto mode, folder trust, the task-list and Artifact tools, the `/usage` read and the usage request, token counts, and how a limit failure looks.

The spec format is read from `~/.claude/skills/spec-format/` (`format.md` and `review.md`).
