# Architecture — Project Structure

```
claude-hive/
├── docs/
├── roles/                     # One Markdown file per role: settings at the top, instructions below
│   └── shared/                # Rules several roles share: front matter names the roles; added after each one's own text
├── scripts/                   # gen-version.mjs, build-icon-preview.mjs; pika-icons.mjs, run by hand, which writes the git-ignored icons/pika/ from Pikaicons' files; size-project-icons.mjs, run by hand, which gives the project icons one size and centre by the rule in project-icon-ink.mjs; restart-hive.mjs, the restart helper the hive copies beside hive.db and runs; hive-icons.py, run by hand with uv, which writes the hive's icon files from hive-icons/ (symbol.svg, manrope.ttf and its OFL.txt)
├── packages/
│   ├── shared/                # Types shared by backend and frontend: API bodies, SSE events, role reports;
│   │                          #   prices.ts: the API price table and the Tokens view's types and sums
│   │                          #   specChapters.ts: a spec's chapters and its What you get
│   │                          #   waits.ts: what an idea waits for, Start's reason, and the chain that waits for a card
│   │                          #   images.ts: a pasted image's marker line, `[[image:<id>]]`, what joins and splits it, and the limits
│   │                          #   files.ts: what a box's @ list asks for and gets
│   │                          #   commands.ts: a box's / list: which message is a command, the refused and hidden ones, the `/hive:` names and words
│   │                          #   sizes.ts: the card sizes, SIZE_GUIDE, the time and stats types, the past-figures words
│   │                          #   words.ts: minutesText and tokenCount, shared so the backend can word figures
│   │                          #   stats.ts: the Stats view's types and its pure sums
│   │                          #   skippedLanes.ts: the lanes a card skipped (Mockup, and the lanes its route leaves out), for the card page and the tiles
│   ├── backend/
│   │   ├── assets/            # hive-icon.png: the notification image, the hive's tile at 256 × 256, which scripts/hive-icons.py writes; windows-toast.ps1: the script every Windows toast call runs
│   │   └── src/
│   │       ├── server.ts      # Express app: REST, SSE, serves the built page
│   │       ├── routes/
│   │       ├── pagePolicy.ts  # The page's Content-Security-Policy, with the hash of its inline script
│   │       ├── board/         # Lanes, moves, round limits, loop guard; waits.ts: the Waits for pick check
│   │       ├── sessions/      # Session runner, role loading, canUseTool, transcript reader, feed builder
│   │       │                  #   userContent.ts: a message's image markers as image blocks, capped per message
│   │       │                  #   commands.ts: a folder's Claude Code commands, read without a turn and kept 60 s
│   │       ├── images/        # Pasted images: ImageStore, the files and their rows; add, claim, cloneInto, read, the sweep
│   │       ├── projects/      # folders.ts: Add project's folder completion; about.ts: the brief on a project's page, `aboutFrom()` and `readAbout()`; files.ts: a box's @ list, `ProjectFiles` (git's list of a folder or of main, kept 10 s) and `searchFiles`
│   │       ├── questions/     # Question router and manager ladder
│   │       ├── chats/         # Project chats: their turn loop, questions and drafts
│   │       ├── spec/          # Spec keeper, review gate, spec-format loading
│   │       ├── git/           # Worktrees, setup, checkpoints, ship
│   │       ├── look/          # `npm run look`: a hive on fake sessions, shot and measured in every skin
│   │       ├── preview/       # Ports, running apps, the local data set aside for the tester
│   │       ├── stats/         # The Stats page's view: what every role cost and what the check roles caught, by project and week
│   │       ├── history/       # Event log, lane diffs, archive; visits.ts: a card's lane history, built from its rows; time.ts: pure, how long a card worked and waited for you
│   │       ├── usage/         # Plan usage: usageProcess.ts: the one kept Claude Code process for the quick read (the SDK's usage request) and the full /usage read; the tips parser, the service and its timers, the limit hold; history.ts: the transcript scan and the history read; project.ts: which project a message counts under; account.ts: the signed-in account
│   │       ├── remote/        # Remote access over Meshnet: the address, the second listener, pairing, the word list
│   │       ├── notifications/ # macOS and Windows notifications: the notifier, the terminal-notifier and Windows toast senders, presence, settings, system sounds; phones.ts and webPush.ts: Web Push to paired phones
│   │       ├── rulebook/      # Project rulebooks: the file's format, the rules block and riders, the cache and Save
│   │       ├── restart/       # Restart and update: the gate that holds turns, the controller, its git checks, the startup record
│   │       ├── adb/           # The phone on adb: the watcher on adb's server socket, the line parser, where adb is, adb start-server, fixed-adb.json
│   │       ├── machine/       # The computer's CPU and memory: a sample every 5 s, the last hour in memory
│   │       ├── phoneLock/     # Which folder holds the phone, read from the Clau kit's lock
│   │       └── db/            # SQLite schema and queries
│   └── frontend/
│       ├── public/            # Served at the page's root: favicon.svg, the hive's icon on its tile; fonts/: the skins' woff2 files, a folder per family with its OFL.txt; manifest.webmanifest, sw.js, the hive-icon PNGs, hive-badge-96.png and hive-splash-1024.png for the phone app (loaded only on Meshnet); scripts/hive-icons.py writes the icons and sw.js's two inline images
│       └── src/
│           ├── styles/        # tokens.css in three layers: the primitives with Andon's values, hive's role names that point at them, then the other skins; global.css
│           ├── pages/         # Home, Board, Card, Ideas, Next, History, Sessions, Tokens, Lane, Projects, Role prompts, Usage, Stats, Settings
│           ├── icons/         # The icon sets' master copy: svg/ (61 line icons), icons.json (hive's ids for them), pika.json (the Pikaicons name for each, names only) and the git-ignored pika/ (this computer's own drawings, drawn in place of svg/'s, and pika/projects/, drawn in place of projects/'s), projects/ (124 two-tone project icons, one per id of shared PROJECT_ICONS), projectInk.json (each one's ink edge), LICENSE-ICONS, icons.ts (IconName, iconMarkup, projectIcon, projectIconChoices), iconStyle.ts (Settings' Icon style, and the set it fetches from pika/styles/), README.md
│           ├── components/
│           │   ├── ui/        # Button, icon button, icon, segmented control, badge (the status pill), panel, chip, switch, chat bubble, text box, text field (TextField, the one-line twin of TextBox; both carry noPasswordManagers.ts's ignore attributes)
│           │   └── ...        # Card tile, spec view with comments, mockup frame, version list
│           └── api/           # REST client and SSE subscription
├── .impeccable/              # config.json (design detector ignores); design.json, DESIGN.md's sidecar, which holds its hash: change both together (docs/changelog/2026-12-25-design-record-changes-as-a-pair.md)
├── PRODUCT.md                 # The product in brief, written from CONCEPT.md, which wins where they differ
├── DESIGN.md                  # The design system as built: every skin's tokens per theme, components, named rules
├── package.json               # npm workspaces
└── tsconfig.base.json
```

Runtime data lives outside the repo:

```
~/.claude-hive/
├── hive.db                    # SQLite
├── hive.db.lock               # One hive per database: a running hive holds an exclusive SQLite lock on it (db/lock.ts), which the system lets go however the process ends
├── remote-ca.json             # Remote access: the hive's own CA and its key, readable by you alone (mode 0600); made only when missing
├── remote-push.json           # Web Push: the hive's VAPID key pair, mode 0600; made only when missing, never replaced (a new key voids every phone's subscription)
├── mockup-shots/<card>/       # The picture of each mockup you said Good to, for History; deleted with the card
├── set-aside/<card>/          # The tester's copy of a card's local data while its app runs; put back at the run's end, or at startup
├── images/<id>                # Pasted images, beside the hive.db in use, each owned by a card or a project chat and deleted with it
├── chats/<chat>/              # A project chat's scratch folder, beside the hive.db in use; removed with the chat
├── archive/<card>/            # Session files and lane diffs, saved at Done
└── logs/
```

Worktrees follow Claude Code's own convention: `<repo>/.claude/worktrees/<card>`.
