# Product

<!-- impeccable:product-schema 1 -->

This is impeccable's record of the product, written from `docs/CONCEPT.md`. CONCEPT.md is the source of truth for
what the hive does: a product fact goes there first, and this file changes with it. Where the two disagree,
CONCEPT.md wins.

## Platform

web

## Users

One person: the hive's owner, a developer fluent in Claude Code who runs several pieces of Claude work at once across
their own repos. Nobody else uses this copy. It's a fork of Martin's Claude Hive, which he runs as his own; the two
share nothing but ideas and features borrowed across.

The hive is the owner's main work window, open all day. It's where they chat with the sessions, answer their
questions, read briefs, specs and transcripts, try the finished cards and land them.

## Product Purpose

Claude Hive is a kanban board for Claude Code work, in one web page on the owner's machine. An idea goes in as two
sentences and is shaped with Claude in conversation: the brief, the mockup, the spec. An idea can also come out of a
project chat, which adds it when asked. Then Claude plans, builds and checks it on its own and hands it back to try.
Accepted, it lands on main as one commit. Every repo is a row on the same board.

Success is the owner's attention spent only on shaping an idea and trying the result, with everything in between
running without them, and nothing important lost or hidden on the way.

## Positioning

Claude's work is cheap and runs in parallel; the owner's attention is the scarce thing. The hive is built around
that. The board coordinates by plain rules, with no Claude session in the middle passing messages. Each lane has a
role, and the card carries everything, so nothing important lives only inside a session. Between sign-off and Try it (the lanes a card takes),
only the five kinds of thing in CONCEPT.md's Hands Off reach the owner; everything else is decided and written down as
"decided for you".

## Operating Context

- Runs locally on the owner's machine, Windows or macOS, bound to 127.0.0.1, on their own Claude subscription. The
  owner picks a skin, Light or Dark, a density and the desktop's layout in Settings, per browser.
- Long stretches of reading and writing: chats in Refine, Mockup, Spec and project chats, specs that run to many
  screens, whole session transcripts, test guides.
- Many cards at once across several projects, in the lanes Ideas, Refine, Mockup, Spec, Plan, Build, Check, Try it,
  Ship and Done. A card in progress is Working, Needs you, Stopped or Paused.
- Away from the page, notifications (macOS notifications, Windows toasts) bring the owner back. Away from the desk, a
  phone paired over NordVPN Meshnet shows Home, where they answer and press lane actions.
- Features borrowed from Martin's hive arrive as upstream merges and are fitted to this hive's look and voice.

## Capabilities and Constraints

- Views: Home (everything waiting for you, as a list in three groups or one card at a time, each entry with its one main button and closed until a click opens it; a folder of projects is one row
  that opens Home for that folder alone, and the folder rows come first, then a hairline, then the loose projects;
  a phone shows folder cards over one panel of projects), Board (an overview: one line per card, grouped by project), Next (the ideas to start next, in an order
  Claude ranks, which Auto mode can start by itself, and work the repos list that no idea covers yet, which becomes an
  idea only when the owner adds it), the card page (the chat beside what the lane produces), Ideas, project chats, History, Sessions, Tokens, Usage (the plan's
  windows and their pace, the last known usage of every subscription, and a history of every Claude Code session on
  this PC), Stats (what every role costs, and what the check roles catch), Projects with their colour, icon and rulebook, Role
  prompts and Settings. CONCEPT.md's The Page describes each.
- The UI's own words, defined in CONCEPT.md: card, lane, lane action, project chat, brief, mockup, spec, sign-off,
  amendment, spec keeper, Try it, Send back, Land on main, decided for you, needs you.
- Every box where the owner writes to the hive takes pasted and dropped images, and photos on the paired phone. The session that gets the words sees them. They stay in the hive, never in a repo.
- Local only: never reachable from the network except by a paired phone, and nothing on the page loads from the
  network.
- The repo is public: anything bundled, such as a font, an icon or an image, must be licensed for redistribution.
- The look changes through tokens, never component by component: raw values live only in
  `packages/frontend/src/styles/tokens.css`, and `styles/rules.test.ts` enforces DESIGN-PRINCIPLES.md's styling rules.
- The page is skinnable: Settings picks one of six skins (one is the default), Light or Dark, Comfortable or Compact
  (Compact tightens lists; what the owner reads keeps its size), one of three desktop layouts (Top bar, Rail or
  Workbench), and which marks show a card's state. Ctrl+K opens a command menu that jumps to a card, a project or a page. Every
  skin shares one structure and differs only in token values. CONCEPT.md's Settings names them, and DESIGN.md records
  them.
- Before the owner signs off a spec, two short reads sit above it: the blind reviewer's retelling of the spec, written from the spec alone, and the spec's list of points where it decides differently from the brief, each settled or not. A difference the owner hasn't settled stops Review & sign off and Send & sign off from signing off by themselves. Sign off stays the owner's.
- Pause and Resume: the owner sets any card from Refine to Ship aside, where it stands, and picks it up at the same point; a paused card starts nothing and leaves Home. With Pause before the planner on, any sign-off holds the card, paused, before its planner or developer starts.
- Check tests a card with a page to open in a browser, on test data a seeder made, so the card reaches Try it already tested. Try it opens on that data, and its test guide lists first what the tester didn't pass. A card whose route leaves Try it out shows what nobody tried in Ship.
- Every brief and spec names the card's result: what it delivers, where it goes, and each step outside the repo (a publish, a message, a report, a deploy). A step that waits for the owner's yes stops the card, not a session: Build prepares the output, and in Try it the owner's **Run the step** runs it and a read-only verifier reads the result back. A step that fails its read-back in Check twice comes to the owner as a question. A card that lands with a step still owed stays in Ship, on Home, until the step is done or the owner marks it done. The hive records each done step's result as a line in the repo.
- Until the first sign-off the owner can go back a lane: from Mockup to Refine, and from Spec to Mockup or Refine. The brief, the chats, the mockup and the worktree stay; leaving Spec drops the draft spec.
- A Refine, Mockup or Spec session adds ideas to the project when the owner asks, or says yes to "Make this an idea?". A split keeps the card as phase 1.
- Park: the owner sends a card from Refine through Try it back to Ideas, its work kept on its branch. Start begins fresh on a new branch. The planner can also say a card has to wait for code that isn't in its worktree, and offers Park.
- Ship runs the tests the worktree's setup found on the squash. A setup gets 20 minutes, and one that didn't finish before Build runs once more there. A card with no finished setup lands only after the owner says yes to "Land with no tests? The setup didn't finish."
- Stopped cards have a way out: a severe verdict, a failed turn or Check's round limit shows the card Stopped. A severe verdict offers Back to Spec, Back to Refine, Narrow the scope and Drop, the recommended one first. Drop ends a card from Refine through Ship as Dropped in Done, its branch kept 30 days.

## Brand Commitments

- **The line icon set** in `packages/frontend/src/icons/` (MIT, `LICENSE-ICONS`) stays. Icons stand in front of words,
  and a new icon joins that set.
- **The plain-words voice** stays: sentence-case labels, and short plain sentences that speak to "you" ("Needs you",
  "Waiting for your reply: …"). A greyed action says why, in the same words wherever it shows.
- **Not binding:** the name "Claude Hive", the hive mark, and matching claude-code-cockpit. A redesign may change any of
  them.

## Evidence on Hand

- The owner's own board, in `~/.claude-hive/hive.db`: real projects, cards, chats, specs and transcripts to judge a
  design against. A scratch database (`HIVE_DB=…`) starts empty.
- Approved mockups and their history in `docs/mockups/`, every spec in `docs/specs/`, every change in
  `docs/changelog/`.
- No committed visual-regression screenshots.

## Product Principles

1. **Attention goes where it matters.** What needs the owner is unmistakable; what's working stays quiet.
2. **One window.** Everything happens in one page, with no terminals to juggle.
3. **Every state says itself.** A card says where it stands, a session says whether it's ready or waiting and for
   what, and a greyed action says why.
4. **The card carries the whole story.** Every lane's history stays readable, so nothing important lives only in a
   session.
5. **Hands off means hands off.** Between sign-off and Try it, in the lanes a card takes, only what CONCEPT.md lists reaches the owner.

## Accessibility & Inclusion

WCAG 2.2 AA in every skin, Light and Dark, Comfortable and Compact: text at 4.5:1, and targets of at least 24px (44px at phone width). Motion follows
the system's reduced-motion setting, with a still form for anything that moves. Chats work from the keyboard: Enter
sends, Shift+Enter breaks a line, Esc stops a reply. DESIGN-PRINCIPLES.md holds the detail.
