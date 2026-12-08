/* The calmer card page, drawn for every lane and state from the sample card below. Plain script, no build. */
(function () {
  "use strict";

  // ---------- Settings, from the address ----------
  const params = new URLSearchParams(location.search);
  const LANES = [
    { id: "ideas", name: "Ideas", icon: "lightbulb" },
    { id: "refine", name: "Refine", icon: "message-square-text" },
    { id: "mockup", name: "Mockup", icon: "layout-template" },
    { id: "spec", name: "Spec", icon: "file-text" },
    { id: "plan", name: "Plan", icon: "list-ordered" },
    { id: "build", name: "Build", icon: "hammer" },
    { id: "check", name: "Check", icon: "search-check" },
    { id: "tryit", name: "Try it", icon: "mouse-pointer-click" },
    { id: "ship", name: "Ship", icon: "rocket" },
    { id: "done", name: "Done", icon: "circle-check" },
  ];
  const STATES = {
    refine: ["ready", "working", "question", "stopped", "paused"],
    mockup: ["ready", "working", "question", "stopped", "paused"],
    spec: ["ready", "working", "question", "stopped", "paused"],
    plan: ["working", "question", "stopped", "paused"],
    build: ["working", "question", "stopped", "paused"],
    check: ["working", "question", "stopped", "paused"],
    tryit: ["ready", "working", "stopped", "paused"],
    ship: ["ready", "working", "stopped", "paused"],
    done: ["done"],
  };
  const STATE_NAMES = {
    ready: "Ready for you",
    working: "Working",
    question: "Question open",
    stopped: "Stopped",
    paused: "Paused",
    done: "Landed",
  };
  const S = {
    lane: params.get("lane") in STATES ? params.get("lane") : "build",
    state: params.get("state") || "",
    skin: ["andon", "fluent", "swiss", "legible"].includes(params.get("skin")) ? params.get("skin") : "andon",
    theme: params.get("theme") === "dark" ? "dark" : "light",
    actions: params.get("actions") === "twice" ? "twice" : "once",
    width: params.get("width") === "phone" ? "phone" : "desktop",
    embed: params.get("embed") === "1",
  };
  if (!STATES[S.lane].includes(S.state)) S.state = STATES[S.lane][0];

  const SKINS = [
    ["andon", "Andon"],
    ["fluent", "Fluent calm"],
    ["swiss", "Swiss precision"],
    ["legible", "Hyperlegible"],
  ];

  // ---------- Small helpers ----------
  const ic = (name, size) =>
    `<svg class="icon"${size ? ` data-size="${size}"` : ""} viewBox="0 0 24 24" aria-hidden="true">${window.ICONS[name] || ""}</svg>`;
  const CELLS = [
    "16.00,2.63 22.06,6.13 22.06,13.13 16.00,16.63 9.94,13.13 9.94,6.13",
    "8.64,15.38 14.70,18.88 14.70,25.88 8.64,29.38 2.58,25.88 2.58,18.88",
    "23.36,15.38 29.42,18.88 29.42,25.88 23.36,29.38 17.30,25.88 17.30,18.88",
  ];
  const hiveLogo = (cls) =>
    `<svg class="${cls}" viewBox="0 0 32 32" aria-hidden="true">${CELLS.map(
      (p, i) => `<polygon class="${i === 0 ? "accent" : "cell"}" points="${p}" stroke-width="1.5" stroke-linejoin="round"/>`,
    ).join("")}</svg>`;
  const laneOf = (id) => LANES.find((l) => l.id === id);
  const md = (text) =>
    text
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  const paras = (blocks) =>
    blocks
      .map((b) =>
        Array.isArray(b) ? `<ul>${b.map((li) => `<li>${md(li)}</li>`).join("")}</ul>` : `<p>${md(b)}</p>`,
      )
      .join("");
  let folds = {};
  try {
    folds = JSON.parse(localStorage.getItem("mk.folds") || "{}") || {};
  } catch (e) {
    folds = {};
  }
  const saveFolds = () => {
    try {
      localStorage.setItem("mk.folds", JSON.stringify(folds));
    } catch (e) {
      /* a private window: folds still open and close for this visit */
    }
  };

  // ---------- The sample card ----------
  const CARD = {
    project: "claude-hive",
    color: "orange",
    title: "Calmer card page: one focus per lane",
    size: "Medium",
  };

  const ROLE = {
    refine: "Product owner",
    mockup: "Designer",
    spec: "Spec writer",
    plan: "Planner",
    build: "Developer",
    check: "Reviewer and tester",
    tryit: "Your call",
    ship: "Landing",
    done: "Done",
  };
  const ROLE_LOWER = {
    refine: "the product owner",
    mockup: "the designer",
    spec: "the spec writer",
    plan: "the planner",
    build: "the developer",
    check: "the reviewer",
    tryit: "the seeder",
    ship: "the committer",
  };

  const SETUP_NOTE =
    "The worktree is set up. Copied: packages/shared/src/version.ts. Left out: .impeccable/hook.cache.json, packages/frontend/.impeccable.cache.json, packages/frontend/dist-prev/ and 7 more. Shared with your checkout: the hive's Claude Code sessions, notifications and phone settings are machine-wide; a second hive started here shares those with your own hive. The app's data: .hive-data/.";

  // Each chat: { from: role name | "you" | "hive", text: [blocks] | string, long? }
  const CHATS = {
    refine: [
      { from: "Product owner", text: ["I've read the card page (`packages/frontend/src/pages/Card.tsx`) and its impeccable direction file. Next I'll write the first brief and ask what changes it most."] },
      { from: "hive", text: SETUP_NOTE, long: true },
      { from: "you", text: ["Refine, Mockup and Spec, Build and Check", "Narrow column (Recommended)", "Fold it (Recommended)"] },
      { from: "Product owner", text: ["The brief is ready, and I recommend it goes on to Mockup."] },
      { from: "Product owner", text: [[
        "**What I added:** your three answers. Refine, Mockup, Spec, Build and Check come first. In Plan, Build, Check and Ship the chat becomes a narrow side column, and earlier work becomes closed rows with a one-line summary.",
        "**One call I made without asking:** Done gets the same closed rows for Check, Build and Plan. Say if you want Done left as it is.",
        "**Size:** medium. It is frontend only, with no new stored data, but it changes every lane's view and two design docs.",
      ]] },
    ],
    mockup: [
      { from: "Designer", text: ["I've read the card page and its CSS, and copied the app's tokens and fonts into the mockup's folder."] },
      { from: "hive", text: "The designer named the mockup: docs/mockups/too-much-text-in-cards-cbe883/index.html." },
      { from: "Designer", text: ["The first mockup is up: one page, with a switch for each lane and state at the top. **What changed** at the top right lists each lane's focus and what went quieter."] },
      { from: "you", text: ["Make the chat narrower in Build. It still feels like half the page."] },
      { from: "Designer", text: ["Done: the side column is 24rem now, about a quarter of a 1440px window. Reload the tab to see it."] },
    ],
    spec: [
      { from: "Spec writer", text: ["The spec is written in one go from the Refine chat and the mockup: `docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md`."] },
      { from: "Spec writer", text: ["Two calls I made without asking: Check folds its Build panel too, as the mockup shows, and a fold you open stays open in this browser, per card and lane."] },
      { from: "hive", text: "The review read the spec: 1 decision, 3 fixes." },
      { from: "Spec writer", text: ["I applied the three fixes: How to verify now names the 60rem stack, the folds' summaries say where each figure comes from, and `FoldPanel` is named in Key decisions."] },
    ],
    plan: [
      { from: "hive", text: "Signed off. The planner starts." },
      { from: "Planner", text: ["I've read the spec, `Card.tsx` and `Card.module.css`. Writing the plan: 5 steps, 2 chunks."] },
      { from: "Planner", text: ["`Chat` draws every message with its label today, so grouping the labels is its own step, with its own test."] },
      { from: "Planner", text: ["The plan is written."] },
    ],
    build: [
      { from: "hive", text: "origin/main was already in." },
      { from: "Developer", text: ["Starting with `FoldPanel` and its test."] },
      { from: "Developer", text: ["`FoldPanel` passes. Now the side column in `Card.module.css`."] },
      { from: "Developer", text: ["The columns rule takes `data-layout=\"side\"`. Checking Build and Check at 1440 and 900 wide."] },
      { from: "Developer", text: ["Both stack below 60rem, the result first. Grouping the chat's speaker labels next: a run from one speaker shows its name once."] },
    ],
    check: [
      { from: "hive", text: "Round 2. The reviewer starts." },
      { from: "Reviewer", text: ["The branch matches the spec. Two small bugs, neither worth a trip to Build: a fold's summary cuts \"bullets\" at 900px, and the side column's scrollbar shows on an empty chat."] },
      { from: "hive", text: "The seeder made the test data: 3 cards, one each in Build, Check and Try it." },
      { from: "Tester", text: ["Checking the 6 bullets in the browser on port 5213."] },
    ],
    tryit: [
      { from: "hive", text: "Check passed in round 2. The app runs on port 5213 with the seeder's test data." },
      { from: "hive", text: "The tester passed 5 of the 6 bullets. One is yours to try: the look in all four skins." },
    ],
    ship: [
      { from: "hive", text: "You accepted the card." },
      { from: "hive", text: "Ship read what landing will do. Press Land on main when you're ready." },
    ],
  };

  const QUESTIONS = {
    refine: {
      text: "Which lanes feel most cluttered today?",
      desc: [["Refine, Mockup and Spec", "the talk lanes, where you read the brief or spec"], ["Build and Check", "the chat takes half the page"], ["Try it, Ship and Done", "earlier work stacks under the lane's panel"]],
      options: ["Refine, Mockup and Spec", "Build and Check", "Try it, Ship and Done"],
    },
    mockup: {
      text: "Where should the lane's actions sit while the columns are side by side?",
      desc: [["Once, in the lane bar", "the Send row offers only Send"], ["Twice", "in the bar and next to Send, as today"]],
      options: ["Once, in the lane bar (Recommended)", "Twice, in the bar and next to Send"],
    },
    spec: {
      text: "Should a fold you open stay open the next time you open the card?",
      desc: [["Yes, in this browser", "kept per card and lane in localStorage"], ["No", "every fold starts closed"]],
      options: ["Yes, in this browser (Recommended)", "No, start closed every time"],
    },
    plan: {
      text: "The spec names Done's side column, but not its width. Same 24rem as Build?",
      desc: [["24rem", "one width for every side column"], ["As wide as the commit line needs", "narrower on most cards"]],
      options: ["24rem (Recommended)", "As wide as it needs"],
    },
    build: {
      text: "A run of hive notes: group them under one Hive label too, or keep each on its own line?",
      desc: [["Group them", "like a session's run"], ["One line each", "as today"]],
      options: ["Group them (Recommended)", "One line each"],
    },
    check: {
      text: "The fold's summary cuts at 900px. Wrap it to a second line, or cut it with an ellipsis?",
      desc: [["Wrap", "the whole summary always shows"], ["Ellipsis", "one line, the rest in the open panel"]],
      options: ["Wrap (Recommended)", "Ellipsis"],
    },
  };

  const ERRORS = {
    refine: { text: "The product owner failed: Claude's API is overloaded.", actions: ["Retry"] },
    mockup: { text: "The designer failed: Claude's API is overloaded.", actions: ["Retry"] },
    spec: { text: "The spec writer failed: Claude's API is overloaded.", actions: ["Retry"] },
    plan: { text: "The planner is blocked: the spec names `FoldPanel` but not where its open state is kept.", actions: ["Retry", "Back to Spec"] },
    build: { text: "The developer is blocked: `Chat` draws Stop beside the activity line, and the side column has no room for it on a 900px window.", actions: ["Retry", "Back to Spec"] },
    check: { text: "The reviewer failed 4 times in 8 min: Claude's API is overloaded.", actions: ["Retry", "Move on"] },
    tryit: { text: "The spec keeper couldn't read your feedback.", actions: ["Retry", "Back to Build", "Back to Spec"] },
    ship: { text: "Landing didn't finish: the tests failed twice on the squash. `src/pages/Card.test.tsx` failed both runs.", actions: ["Retry", "Back to Build"] },
  };

  const ACTIVITY = {
    refine: "Writing the brief…",
    mockup: "Editing index.html…",
    spec: "Writing the spec…",
    plan: "Thinking…",
    build: "Running npm test in packages/frontend…",
    check: "Reading the branch's diff…",
    tryit: "Preparing test data…",
    ship: "Landing on main: running the tests on the squash…",
  };

  // ---------- Lane actions ----------
  // Each action: [label, icon, primary?]. The state decides which are greyed and why.
  function laneActions(lane, state) {
    const pause = ["Pause", "pause"];
    const resume = ["Resume", "play", true];
    const stop = ["Stop", "stop"];
    if (state === "paused") return { list: [resume], reason: "" };
    const role = ROLE_LOWER[lane];
    let list = [];
    let reason = "";
    switch (lane) {
      case "refine":
        list = [["Good · on to Mockup (Recommended)", "thumbs-up", true], ["Good · skip to Spec", "thumbs-up"], pause];
        break;
      case "mockup":
        list = [["Good · keep in docs/mockups", "thumbs-up", true], ["Good · don't keep", "thumbs-up"], pause];
        break;
      case "spec":
        list = [["Review", "file-search"], ["Review & sign off", "signature"], ["Sign off", "signature", true], ["Sign off & pause", "pause"], pause];
        break;
      case "tryit":
        list = [["Send back", "message-square-reply"], ["Accept", "check", true], pause];
        break;
      case "ship":
        list = [["Land on main", "git-merge", true], ["Back to Try it", "undo-2"], pause];
        break;
      default:
        list = [pause];
    }
    if (state === "working") {
      if (lane === "ship") return { list: list.map((a) => [...a.slice(0, 2), false, true]), reason: "Landing…" };
      list = [stop, ...list.map((a) => (a[0] === "Pause" ? a : [a[0], a[1], false, true]))];
      reason = list.length > 2 ? `Wait for ${role} to finish` : "";
    }
    if (state === "question") {
      list = list.map((a) => [a[0], a[1], false, a[0] !== "Pause" && lane !== "plan" && lane !== "build" && lane !== "check"]);
      if (["plan", "build", "check"].includes(lane)) list = [stop, ...list];
      reason = ["plan", "build", "check"].includes(lane) ? "" : `Answer ${role} first`;
    }
    if (state === "stopped") {
      const extra = (ERRORS[lane]?.actions || []).map((name, i) => [
        name,
        name === "Retry" ? "rotate-cw" : name === "Move on" ? "skip-forward" : "undo-2",
        i === 0,
      ]);
      list = [...extra, ...list.filter((a) => a[0] === "Pause" || ["refine", "mockup", "spec"].includes(lane)).map((a) => [a[0], a[1], false, a[0] !== "Pause"])];
      reason = ["refine", "mockup", "spec"].includes(lane) ? `Retry ${role} first` : "";
    }
    if (lane === "tryit" && state === "ready") reason = "";
    return { list, reason };
  }

  const button = ([label, icon, primary, disabled], opts = {}) =>
    `<button class="button" type="button" data-action="${label}"${opts.compact ? " data-compact" : ""}${primary && !opts.quiet ? ' data-variant="primary"' : ""}${disabled ? " disabled" : ""}>${icon ? ic(icon, "sm") : ""}<span>${label}</span></button>`;

  // ---------- The lane bar ----------
  function stateLine(lane, state) {
    if (state === "paused") {
      return `<p class="state" data-paused>${ic("pause", "md")}<span>Paused since <span class="mono">14:02</span>. ${
        ["refine", "mockup", "spec"].includes(lane) ? "Your reply waits for Resume." : `${cap(ROLE_LOWER[lane] || "the turn")}'s turn waits for Resume.`
      }</span></p>`;
    }
    if (lane === "refine" && state === "ready") return `<p class="state" data-turn="ready">${ic("circle-check", "md")}<span>Brief ready</span></p>`;
    if (lane === "mockup" && state === "ready") return `<p class="state" data-turn="ready">${ic("circle-check", "md")}<span>Mockup ready</span></p>`;
    if (lane === "spec") {
      // NEW: the turn status and the review state share one line
      if (state === "ready") return `<p class="state" data-turn="ready">${ic("circle-check", "md")}<span>Spec ready <span class="sep">·</span> Reviewed</span></p>`;
      if (state === "question") return `<p class="state"><span>Applying the review <span class="sep">·</span> 1 decision for you</span></p>`;
      if (state === "working") return `<p class="state"><span>Spec writer working <span class="sep">·</span> No review yet</span></p>`;
      return `<p class="state"><span>No review yet</span></p>`;
    }
    if (lane === "ship" && state === "working") return `<p class="state">${ic("loader", "md")}<span>Landing on main</span></p>`;
    return "";
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function laneBar(lane, state) {
    const all = laneActions(lane, state);
    const reason = all.reason;
    // NEW, Actions once: Send back is the feedback box's own button, as Send is the reply's, so the bar leaves it out
    const list = lane === "tryit" && S.actions === "once" ? all.list.filter((a) => a[0] !== "Send back") : all.list;
    const quiet = state === "question";
    const line = stateLine(lane, state);
    return `<div class="laneBarSlot"><div class="bar">
      <div class="barRow">${line}<div class="barButtons">${list.map((a) => button(a, { compact: true, quiet })).join("")}</div></div>
      ${reason ? `<p class="reason">${reason}</p>` : ""}
    </div></div>`;
  }

  // ---------- The chat ----------
  function message(m, prev) {
    if (m.from === "hive") {
      const text = typeof m.text === "string" ? m.text : m.text.join(" ");
      return `<div class="note"${m.long ? " data-long" : ""}><div class="noteText"><b>Hive:</b> ${md(text)}</div>${
        m.long ? `<button class="noteMore" type="button" data-note-more>Show all</button>` : ""
      }</div>`;
    }
    const you = m.from === "you";
    // NEW: the speaker shows once for a run of their messages
    const cont = prev && prev.from === m.from;
    const label = you ? "You" : m.from;
    return `<div class="row" data-from="${you ? "you" : "session"}"${cont ? " data-cont" : ""}>${
      cont ? "" : `<span class="label">${label}</span>`
    }<div class="bubble" data-from="${you ? "you" : "session"}">${
      you ? m.text.map((t) => md(t)).join("<br>") : paras(m.text)
    }</div></div>`;
  }

  function questionCard(lane, state, paused) {
    const q = QUESTIONS[lane];
    if (!q) return "";
    return `<div class="pending" data-needs${paused ? " data-paused" : ""}>
      <div class="qlegend"><span class="lamp">${ic("hand", "sm")}</span><span class="qtext">${q.text}</span></div>
      <div class="qdesc">${q.desc.map(([a, b]) => `<span><strong>${a}</strong>: ${b}</span>`).join("")}</div>
      <div class="qoptions">${q.options.map((o) => `<button class="button" type="button" data-compact${paused ? " disabled" : ""}>${o}</button>`).join("")}</div>
      <div class="qfoot"><button class="button" type="button" data-variant="ghost" data-compact${paused ? " disabled" : ""}>Chat about this</button><button class="button" type="button" data-compact disabled>Send</button></div>
    </div>`;
  }

  function errorLine(lane) {
    const e = ERRORS[lane];
    return `<div class="row" data-from="session" data-needs><div class="bubble" data-from="error"><p>${md(e.text)}</p><div class="errorActions">${e.actions
      .map((name, i) => button([name, name === "Retry" ? "rotate-cw" : name === "Move on" ? "skip-forward" : "undo-2", false], { compact: true }))
      .join("")}</div></div></div>`;
  }

  function activityLine(lane, withStop) {
    return `<div class="activity">${hiveLogo("logo")}<span class="grow">${ACTIVITY[lane]}</span>${
      withStop ? `<span class="activityStop">${button(["Stop", "stop"], { compact: true })}</span>` : ""
    }</div>`;
  }

  function chatLog(lane, state, { reply }) {
    let items = CHATS[lane] || [];
    // A question that waits: the run up to it, then the lit card
    if (state === "question" && lane === "refine") items = items.slice(0, 2);
    let html = "";
    items.forEach((m, i) => (html += message(m, items[i - 1])));
    if (state === "question" || (state === "paused" && QUESTIONS[lane] && lane !== "tryit" && lane !== "ship")) {
      if (state === "question") html += questionCard(lane, state, false);
    }
    if (state === "stopped") html += errorLine(lane);
    if (state === "working") html += activityLine(lane, !reply);
    return `<div class="log">${html}</div>`;
  }

  function replyRow(lane, state) {
    const { list, reason } = laneActions(lane, state);
    const row = list.filter((a) => a[0] !== "Stop" && a[0] !== "Pause");
    const working = state === "working";
    const paused = state === "paused";
    const question = state === "question";
    const placeholder = paused ? "Resume the card to reply" : question ? "Answer the question, or write to talk it over" : "Your reply";
    return `<div class="reply">
      <label class="label" for="reply">Your reply</label>
      <textarea id="reply" class="input" rows="1" placeholder="${placeholder}"${paused ? " disabled" : ""}></textarea>
      ${button(["Send", "", !question && !working && !paused, true], {})}
      ${working ? `<span class="stop">${button(["Stop", "stop"], {})}</span>` : ""}
      ${row.length ? `<div class="sendRowEnd"><div class="barButtons">${row.map((a) => button(a, { quiet: question })).join("")}</div></div>` : ""}
      ${reason ? `<p class="reason sendRowNote">${reason}</p>` : ""}
    </div>`.replace('<button class="button" type="button"', '<button class="button send" type="button"');
  }

  function chatPanel(lane, state, { reply = true, title = ROLE[lane], footer = "" } = {}) {
    return `<section class="panel chatPanel">
      <button class="foldHead chatToggle" type="button" data-chat-toggle aria-expanded="false">${ic("chevron-right", "md").replace('class="icon"', 'class="icon foldChevron"')}<span class="foldTitle">${title}</span><span class="foldSummary">${chatSummary(lane, state)}</span></button>
      <h2 class="ptitle">${title}</h2><div class="chat">${chatLog(lane, state, { reply })}${reply ? replyRow(lane, state) : ""}${footer}</div></section>`;
  }

  // NEW, stacked: what the closed chat row says: how many messages, then what the session is doing or said last
  function chatSummary(lane, state) {
    const items = CHATS[lane] || [];
    const count = `<span class="num">${items.length}</span> messages`;
    if (state === "working") return `${count} · ${ACTIVITY[lane]}`;
    if (state === "paused") return `${count} · Paused`;
    const last = [...items].reverse().find((m) => m.from !== "you" && m.from !== "hive") || items[items.length - 1];
    if (!last) return "No messages yet";
    const first = Array.isArray(last.text) ? (Array.isArray(last.text[0]) ? last.text[0][0] : last.text[0]) : last.text;
    return `${count} · ${md(first).replace(/<[^>]+>/g, "")}`;
  }

  // NEW, stacked: a question or an error line waits above the closed chat, never folded away
  function stackNeeds(lane, state) {
    if (state === "question" && QUESTIONS[lane]) return `<div class="stackNeeds">${questionCard(lane, state, false)}</div>`;
    if (state === "stopped" && ERRORS[lane]) return `<div class="stackNeeds">${errorLine(lane)}</div>`;
    return "";
  }

  // ---------- Panels ----------
  const panel = (title, body, cls = "") => `<section class="panel ${cls}"><h2 class="ptitle">${title}</h2>${body}</section>`;

  // NEW: a fold, one closed row with its summary. A click opens the panel in place.
  function fold(key, title, summary, body) {
    const open = !!folds[key];
    return `<section class="fold"${open ? " data-open" : ""} data-fold="${key}">
      <button class="foldHead" type="button" aria-expanded="${open}">${ic("chevron-right", "md").replace('class="icon"', 'class="icon foldChevron"')}<span class="foldTitle">${title}</span><span class="foldSummary">${summary}</span></button>
      <div class="foldBody">${body}</div>
    </section>`;
  }

  const BRIEF = `<div class="doc">
    <h1>${CARD.title}</h1>
    <h3>Problem</h3>
    <p>The card page gives every lane the same two even halves: a chat on the left, and the lane's work on the right. The person can't see at a glance what to look at, most of all in Refine, Mockup, Spec, Build and Check. In hands-off lanes the chat takes half the page, though the person rarely types there, and Try it, Ship and Done stack Check, Build and Plan under their own panel.</p>
    <h3>Who it's for</h3>
    <p>The hive's owner, who opens a card many times a day to read its state, decide and press the lane's action.</p>
    <h3>What done looks like</h3>
    <ul>
      <li>An impeccable critique of the card page in every lane and state (working, needs you, question open, stopped, paused), starting with Refine, Mockup, Spec, Build and Check. It names the one focus per lane.</li>
      <li>Refine, Mockup and Spec keep the even split. The brief, mockup or spec, and an open question, lead; the clutter the critique finds around them goes quieter.</li>
      <li>Plan, Build, Check and Ship: the session's chat takes a narrow side column, and the lane's result gets most of the width. Below 60rem the columns stack as today.</li>
      <li>Try it, Ship and Done: Check, Build and Plan each fold to one closed row with a one-line summary, such as 'Check: passed, 2 small bugs'. A click opens it.</li>
      <li>Nothing is removed: every part stays reachable and does what it does today.</li>
      <li>The Card page table in docs/DESIGN-PRINCIPLES.md and the impeccable surface file say the new rule per lane. It holds in all four skins, Light and Dark, and at phone width.</li>
    </ul>
    <h3>Out of scope</h3>
    <ul>
      <li>Board tiles, Home entries and the phone's Home list.</li>
      <li>The History, Sessions and Tokens pages, and the look-back views of finished lanes.</li>
      <li>What the sessions write: the chat's words, the brief, the spec and the reports stay as they are.</li>
      <li>New stored data on the hive: a fold remembered per browser lives in localStorage.</li>
    </ul>
  </div>`;

  const ROUTE = `<div class="route">
    <div class="routeHead">Route</div>
    <p class="routeLine"><strong>Recommended: Mockup.</strong> Every lane's view changes, so there is a look to agree on first.</p>
    <div class="switchRow"><span>Plan</span><span class="switch"><i></i>Take it</span><span class="why">Several files and an order to build them in.</span></div>
    <div class="switchRow"><span>Check</span><span class="switch"><i></i>Take it</span><span class="why">The tester checks each lane in a browser.</span></div>
    <div class="switchRow"><span>Try it</span><span class="switch"><i></i>Take it</span><span class="why">You judge the look yourself.</span></div>
  </div>`;

  const SPEC = `<div class="doc">
    <h1>${CARD.title}</h1>
    <p>Each lane's card page now has one focus. Refine, Mockup and Spec keep the even split, with their lane's actions once, in the lane bar. Plan, Build, Check and Ship give the session's chat a 24rem side column. Earlier work folds to one row with a summary, in Check, Try it, Ship and Done.</p>
    <h2>Outcome</h2>
    <p><strong>What you get:</strong></p>
    <ul>
      <li>In Plan, Build, Check and Ship, the chat is a 24rem column on the left, and the lane's result takes the rest. A session's messages sit under its name once per run, with no box.</li>
      <li>Check, Build and Plan fold to one row each under Try it's, Ship's and Done's panel, and Build under Check's: "Check: passed in round 2 · 2 small bugs". A click opens the panel, and this browser keeps it open.</li>
      <li>Every lane action shows once, in the lane bar, at every width. The chat keeps only Send; an error line keeps its words.</li>
      <li>Stacked, below 60rem: a question that waits leads, then the lane bar, then the chat as one closed row, then the lane's work.</li>
      <li>A long Hive note shows two lines and Show all.</li>
    </ul>
    <p><strong>How to verify:</strong></p>
    <ul>
      <li>Open a Build card at 1440 wide: the developer's chat is 24rem, and the checklist takes the rest.</li>
      <li>Open a Try it card: Check, Build and Plan are closed rows. Open Check, reload: it's still open.</li>
      <li>Open a Spec card: Review, Review &amp; sign off and Sign off show once, in the bar, at 1440 and at 390 wide.</li>
      <li>On a phone, open a card with a question: the question is first, the chat is one closed row, and a tap opens it.</li>
      <li>At 900 wide every lane stacks, the result first in Plan, Build, Check and Ship.</li>
      <li>Check every lane in the four skins, Light and Dark.</li>
    </ul>
    <h2>Key decisions</h2>
    <ul>
      <li><strong>One <code>FoldPanel</code></strong> (new) in <code>components/ui/</code>, with the panel's head as its button.</li>
      <li><strong>Labels once per run</strong> (diverges): <code>Chat</code> draws a speaker's name only when the speaker changes.</li>
      <li><strong>Actions once</strong> (diverges, <code>2026-11-30-card-page-two-columns</code>): the lane bar is the one place for lane actions, Stop and Retry included.</li>
    </ul>
  </div>`;

  const PLAN = `<div class="section"><h3 class="sectionHead">Steps</h3><ol class="list">${[
    "Add <code>FoldPanel</code> in <code>components/ui/</code>, its open state in localStorage, with a test.",
    "Give <code>.columns</code> a <code>data-layout=\"side\"</code> rule for Plan, Build, Check, Ship and Done.",
    "Group the chat's speaker labels in <code>Chat</code>, and cut long Hive notes to two lines.",
    "Fold Check, Build and Plan in <code>EarlierWork</code>, with their one-line summaries.",
    "Show the lane's actions once above 60rem, and update DESIGN-PRINCIPLES.md and the surface file.",
  ].map((s, i) => `<li class="item"><span class="tick mono">${i + 1}.</span><span>${s}</span></li>`).join("")}</ol></div>
  <div class="section"><h3 class="sectionHead">Chunks</h3><ul class="list">
    <li class="item"><span class="tick">${ic("hammer", "sm")}</span><span><strong>Layout</strong> (Opus): steps 1, 2 and 4. <span class="files">Card.tsx, Card.module.css, ui/FoldPanel.tsx</span></span></li>
    <li class="item"><span class="tick">${ic("hammer", "sm")}</span><span><strong>Chat and docs</strong> (Sonnet): steps 3 and 5. <span class="files">Chat.tsx, ChatBubble.module.css, DESIGN-PRINCIPLES.md</span></span></li>
  </ul></div>
  <div class="section"><h3 class="sectionHead">Tests</h3><ul class="list">${[
    "FoldPanel opens and closes, and keeps its state across a reload.",
    "Card page: Build draws the side layout; Spec draws Sign off once above 60rem.",
    "Chat: three messages from one speaker show one label.",
    "styles/rules.test.ts and skins.test.ts stay green.",
  ].map((t) => `<li class="item"><span class="tick">${ic("check", "sm")}</span><span>${t}</span></li>`).join("")}</ul></div>`;

  const CHECKLIST = [
    ["done", "Add FoldPanel with its open state in localStorage"],
    ["done", "Test FoldPanel"],
    ["done", "Side column rule in Card.module.css"],
    ["running", "Group the chat's speaker labels"],
    ["pending", "Fold Check, Build and Plan in EarlierWork"],
    ["pending", "Actions once above 60rem"],
    ["pending", "Update DESIGN-PRINCIPLES.md and the surface file"],
    ["pending", "Run the frontend suite and typecheck"],
  ];
  const checklist = () =>
    `<ul class="list">${CHECKLIST.map(
      ([s, t]) =>
        `<li class="item" data-status="${s}"><span class="tick">${
          s === "done" ? ic("check", "sm") : s === "running" ? ic("loader", "sm") : '<span class="ring"></span>'
        }</span><span>${t}</span></li>`,
    ).join("")}</ul>`;

  const BULLETS = [
    ["pass", "Open a Build card at 1440 wide: the developer's chat is 24rem, and the checklist takes the rest.", "Measured 384px; the checklist 944px."],
    ["pass", "Open a Try it card: Check, Build and Plan are closed rows. Open Check, reload: it's still open.", "Opened Check, reloaded: open."],
    ["pass", "Open a Spec card: Review, Review & sign off and Sign off show once, in the bar.", "One of each at 1440 and at 390."],
    ["pass", "At 900 wide every lane stacks, the result first in Plan, Build, Check and Ship.", "All nine lanes checked."],
    ["cant", "Check every lane in the four skins, Light and Dark.", "Settings' Look panel isn't reachable from the test data."],
    ["pass", "A long Hive note shows two lines and Show all.", "Setup's note in Refine."],
  ];
  const resultTag = (r) =>
    `<span class="result" data-r="${r}">${r === "pass" ? ic("check", "sm") + "Pass" : r === "fail" ? "Fail" : "Can't verify"}</span>`;

  const CHECK = `<div class="section"><h3 class="sectionHead">Reviewer</h3>
      <p>The branch matches the spec. Two small bugs, neither worth a trip to Build.</p></div>
    <div class="section"><h3 class="sectionHead">Tester</h3><ul class="list">${BULLETS.map(
      ([r, t, e]) => `<li class="item">${resultTag(r)}<span class="bulletText">${t}<br><span class="evidence">${e}</span></span></li>`,
    ).join("")}</ul></div>
    <div class="section"><h3 class="sectionHead">Small bugs</h3><ul class="list">
      <li class="item"><span class="tick">${ic("hand", "sm")}</span><span>The fold's summary cuts "bullets" at 900 wide. <span class="files">components/ui/FoldPanel.module.css</span></span></li>
      <li class="item"><span class="tick">${ic("hand", "sm")}</span><span>The side column's scrollbar shows on an empty chat. <span class="files">pages/Card.module.css</span></span></li>
    </ul></div>`;

  const BUILD = `<div class="section"><h3 class="sectionHead">What was built</h3>
      <p>The side layout for Plan, Build, Check, Ship and Done; <code>FoldPanel</code> for earlier work; grouped speaker labels; Hive notes cut to two lines; the lane's actions once above 60rem; both design docs.</p></div>
    <div class="section"><h3 class="sectionHead">Files changed</h3><ul class="list files">${[
      "packages/frontend/src/pages/Card.tsx",
      "packages/frontend/src/pages/Card.module.css",
      "packages/frontend/src/components/ui/FoldPanel.tsx",
      "packages/frontend/src/components/ui/FoldPanel.module.css",
      "packages/frontend/src/components/Chat.tsx",
      "packages/frontend/src/components/ChatBubble.module.css",
      "packages/frontend/src/components/LaneBar.tsx",
      "docs/DESIGN-PRINCIPLES.md",
      "packages/frontend/.impeccable/surfaces/src-pages-card-tsx.md",
    ].map((f) => `<li>${f}</li>`).join("")}</ul></div>
    <div class="section"><h3 class="sectionHead">Departures from the plan</h3><ul class="list"><li class="item"><span>Step 3 also groups Hive notes under one label: the planner's question, answered by the manager from the spec.</span></li></ul></div>
    <div class="section"><h3 class="sectionHead">Decided without you</h3><ul class="list">
      <li class="item"><span>The fold's chevron points right while closed and down while open, as Home's project folds do.</span></li>
      <li class="item"><span>A fold's summary wraps to a second line below 40rem.</span></li>
    </ul></div>`;

  const SUMMARY = {
    check: `Passed in round <span class="num">2</span> · the tester passed <span class="num">5</span> of <span class="num">6</span> · <span class="num">2</span> small bugs`,
    build: `<span class="num">9</span> files changed · <span class="num">1</span> departure from the plan · <span class="num">2</span> decisions made without you`,
    plan: `<span class="num">5</span> steps in <span class="num">2</span> chunks · <span class="num">4</span> tests`,
    brief: `What done looks like: <span class="num">6</span> points · Out of scope: <span class="num">4</span>`,
    spec: `What you get: <span class="num">4</span> points · How to verify: <span class="num">5</span>`,
  };

  const earlierWork = (keys) =>
    `<div class="folds">${keys
      .map((k) =>
        k === "check"
          ? fold(`${S.lane}:check`, "Check", SUMMARY.check, CHECK)
          : k === "build"
            ? fold(`${S.lane}:build`, "Build", SUMMARY.build, BUILD)
            : fold(`${S.lane}:plan`, "Plan", SUMMARY.plan, PLAN),
      )
      .join("")}</div>`;

  // ---------- Lane views ----------
  function talkLane(lane, state, right, cls = "rightStack") {
    return `<div class="columns">
      ${chatPanel(lane, state)}
      <div class="${cls}">${laneBar(lane, state)}${stackNeeds(lane, state)}${right}</div>
    </div>`;
  }

  function sideLane(lane, state, right) {
    return `<div class="columns" data-layout="side">
      ${chatPanel(lane, state, { reply: false })}
      <div class="rightStack">${laneBar(lane, state)}${stackNeeds(lane, state)}${right}</div>
    </div>`;
  }

  function view() {
    const { lane, state } = S;
    switch (lane) {
      case "refine":
        return talkLane(lane, state, panel("Brief", BRIEF + ROUTE));
      case "mockup":
        return talkLane(
          lane,
          state,
          panel(
            "Mockup",
            `<div class="mockupOpen">
              <a class="button" data-variant="primary" href="#" onclick="return false">Open the mockup</a>
              <span class="mockupPath">docs/mockups/too-much-text-in-cards-cbe883/index.html</span>
              <p class="hint">Reload the tab after the designer's changes.</p>
            </div>`,
          ) + `<div class="folds">${fold("mockup:brief", "Brief", SUMMARY.brief, BRIEF)}</div>`,
        );
      case "spec":
        return talkLane(
          lane,
          state,
          `<section class="panel specPanel"><h2 class="ptitle">Spec</h2>
            <p class="headLine">${ic("link", "sm")}<span>The mockup is kept in <code>docs/mockups/too-much-text-in-cards-cbe883/</code>.</span></p>
            <div class="specBody">${SPEC}</div></section>`,
          "specColumn",
        );
      case "plan":
        return sideLane(lane, state, panel("Plan", state === "working" ? `<p class="muted">The planner is writing the plan…</p>` : PLAN));
      case "build":
        return sideLane(lane, state, panel("Checklist", checklist()));
      case "check":
        return sideLane(lane, state, panel("Check", CHECK) + earlierWork(["build"]));
      case "tryit":
        return tryItView(state);
      case "ship":
        return sideLane(lane, state, panel("Ship", shipBody(state)) + earlierWork(["check", "build", "plan"]));
      case "done":
        return `<div class="columns" data-layout="side">
          ${panel("Done", `<dl class="kv"><dt>Landed as</dt><dd><code>7f3e2a1</code></dd><dt>Pushed</dt><dd>to origin/main</dd><dt>Your checkout's main</dt><dd>up to date</dd><dt>Landed</dt><dd class="mono">7 Dec, 16:40</dd></dl>`)}
          <div class="rightStack">${panel("Spec", SPEC)}${earlierWork(["check", "build", "plan"])}</div>
        </div>`;
    }
    return "";
  }

  function shipBody(state) {
    return `<p class="sectionHead">Land on main will:</p><ol class="list">${[
      "Squash the card's <span class=\"mono\">14</span> commits into one, on top of the latest origin/main.",
      "Have the committer write the message, ending with the spec's path and a Hive-Card line.",
      "Run <code>npm test</code> on the squash, and once more if it fails.",
      "Push the commit to origin/main, and bring your checkout's main up to date.",
      "Remove the worktree and the branch <code>hive/too-much-text-in-cards-cbe883</code>.",
    ].map((s, i) => `<li class="item"><span class="tick mono">${i + 1}.</span><span>${s}</span></li>`).join("")}</ol>`;
  }

  function tryItView(state) {
    const lane = "tryit";
    const working = state === "working";
    const paused = state === "paused";
    const feedback = `<div class="feedback">
      <label class="label" for="fb">Your feedback</label>
      <textarea id="fb" placeholder="What should change? A Fail ticked in the guide starts a line here."${paused ? " disabled" : ""}></textarea>
      <div class="feedbackRow">${laneActions(lane, state)
        .list.filter((a) => a[0] !== "Pause" && a[0] !== "Stop" && (S.actions === "twice" || a[0] === "Send back"))
        .map((a) => button(a))
        .join("")}</div>
    </div>`;
    const app = working
      ? `<div class="appRow"><span class="appState">${ic("loader", "sm")}Preparing test data…</span></div><p class="hint">The app starts once the seeder is done.</p>`
      : paused
        ? `<div class="appRow"><span class="appState">${ic("pause", "sm")}Stopped</span></div><p class="hint">Resume the card to start its app.</p>`
        : `<div class="appRow"><span class="appState">${ic("check", "sm")}Running</span><a href="#" onclick="return false" class="mono">http://127.0.0.1:5213</a>${button(["Restart", "rotate-cw"], { compact: true })}${button(["Stop", "stop"], { compact: true })}</div>`;
    const guide = `<div class="section"><h3 class="sectionHead">Test data</h3><ul class="list">
        <li class="item"><span>3 cards in claude-hive: one each in Build, Check and Try it, with long chats.</span></li>
        <li class="item"><span>Every card has a Check round with 2 small bugs.</span></li>
      </ul>${button(["Prepare test data again", "rotate-cw"], { compact: true })}</div>
      <div class="section"><h3 class="sectionHead">Test guide</h3><p><strong>What you get:</strong> each lane's card page has one focus. Plan, Build, Check, Try it and Ship give the chat a 24rem side column; earlier work folds to one row; the talk lanes show their actions once.</p></div>
      <div class="section"><h3 class="sectionHead">Yours to try</h3><ul class="list">
        ${BULLETS.filter((b) => b[0] !== "pass").map(([r, t, e]) => `<li class="item"><span class="bulletText">${t}<br><span class="evidence">The tester: ${e}</span></span><span class="tickPair">${button(["Pass"], { compact: true })}${button(["Fail"], { compact: true })}</span></li>`).join("")}
      </ul></div>
      <div class="section"><h3 class="sectionHead">The tester passed <span class="mono">5</span></h3><ul class="list">
        ${BULLETS.filter((b) => b[0] === "pass").map(([r, t]) => `<li class="item">${resultTag("pass")}<span class="bulletText">${t}</span><span class="tickPair">${button(["Pass"], { compact: true })}${button(["Fail"], { compact: true })}</span></li>`).join("")}
      </ul></div>`;
    return `<div class="columns" data-layout="side">
      ${chatPanel(lane, state, { reply: false, footer: feedback })}
      <div class="rightStack">${laneBar(lane, state)}${stackNeeds(lane, state)}
        ${panel("Try it", `<div class="section"><h3 class="sectionHead">The app</h3>${app}</div>${working || paused ? "" : guide}`)}
        <section class="panel stackFeedback">${feedback.replace(/id="fb"/, 'id="fb2"').replace(/for="fb"/, 'for="fb2"')}</section>
        ${earlierWork(["check", "build", "plan"])}
      </div>
    </div>`;
  }

  // ---------- The page ----------
  function stubState() {
    if (S.lane === "done") return "done";
    if (S.state === "paused") return "paused";
    if (S.state === "working") return "working";
    return "needs-you";
  }

  function track() {
    const current = LANES.findIndex((l) => l.id === S.lane);
    const st = stubState();
    return `<ol class="steps"${S.state === "question" ? " data-dim" : ""}>${LANES.map((l, i) => {
      const status = i < current ? "past" : i === current ? "current" : "future";
      let mark = "";
      if (status === "current") {
        mark = st === "working" ? ic("loader", "sm") : st === "paused" ? ic("pause", "sm") : st === "needs-you" ? ic("hand", "sm") : "";
      }
      return `<li class="step" data-status="${status}"${status === "current" && st !== "done" ? ` data-state="${st}"` : ""} title="${l.name}">${ic(l.icon, "sm")}<span class="sname">${l.name}</span>${
        mark ? mark.replace('class="icon"', 'class="icon mark"') : ""
      }</li>`;
    }).join("")}</ol>`;
  }

  function header() {
    return `<header class="header" data-shell>
      <span class="hname">${hiveLogo("hmark")}Claude Hive</span>
      <nav class="hnav"><span class="hlink">Home <span class="hcount">1</span></span><span class="hlink">Board</span><span class="hlink">${ic("filter", "sm")}All projects</span></nav>
      <div class="hright">
        <span class="hmeter">${ic("gauge", "sm")}Session <span class="hbar"><i style="width:42%"></i></span><b>42%</b></span>
        <span class="hmeter">Week <span class="hbar"><i style="width:14%"></i></span><b>14%</b></span>
        <span class="button" data-compact data-variant="primary">${ic("plus", "sm")}New idea</span>
        <span class="iconButton">${ic("menu")}</span>
        <span class="hversion">v0.1.0-138-gdddf0c2</span>
      </div>
    </header>`;
  }

  function page() {
    return `<div class="page">${header()}
      <main class="main">
        <div class="top">
          <div class="titleGroup">
            <span class="project" data-project-color="${CARD.color}"><span class="pmark">${ic("code", "sm")}</span><span class="pname">${CARD.project}</span></span>
            <h1 class="cardTitle">${CARD.title}</h1>
            <span class="chip">${CARD.size}</span>
          </div>
          <span class="iconButton" title="Card menu">${ic("menu")}</span>
          ${track()}
        </div>
        ${view()}
      </main>
    </div>`;
  }

  // ---------- What changed, per lane ----------
  const NOTES = {
    refine: {
      focus: "The brief. While a question waits, the question.",
      changed: [
        "The lane's actions show once, in the lane bar, at every width (Actions: Twice shows today's copies after Send, beside the activity line and on the error line).",
        "The route moves from a boxed band at the brief's top to its end, under a hairline: you read the brief, then pick the route, then press Good.",
        "A run of messages from one speaker names the speaker once.",
        "A long Hive note, such as setup's, shows two lines and Show all.",
      ],
    },
    mockup: {
      focus: "The mockup: Open the mockup is the panel's main button.",
      changed: [
        "The brief folds to one row under the mockup, with a summary. A click opens it.",
        "Actions once, in the lane bar. Speaker named once per run.",
      ],
    },
    spec: {
      focus: "The spec. While a question waits, the question.",
      changed: [
        "The bar's two state lines (Spec ready, the review state) share one line.",
        "Review, Review & sign off, Sign off and Sign off & pause show once, in the bar, with one reason line instead of two.",
        "The spec's head lines (Keep it after all, Put back, the amendment) are plain lines, not boxed bands.",
      ],
    },
    plan: {
      focus: "The plan.",
      changed: [
        "The planner's chat is a 24rem side column; the plan takes the rest.",
        "In the side column a session's messages have no box: its name, then its words.",
        "Stacked below 60rem, the plan comes first and the chat under it.",
      ],
    },
    build: {
      focus: "The checklist, under what sent the card back, when something did.",
      changed: [
        "The developer's chat is a 24rem side column; Stop stays beside its activity line.",
        "Messages without boxes, the developer named once per run.",
        "Stacked below 60rem, the checklist comes first and the chat under it (agreed in Mockup; today the chat comes first).",
      ],
    },
    check: {
      focus: "The Check round: the reviewer's part, the tester's bullets, the small bugs.",
      changed: [
        "Side column for the reviewer's and tester's lines.",
        "Build folds to one row under the round (agreed in Mockup; the brief named only Try it, Ship and Done).",
      ],
    },
    tryit: {
      focus: "The app and the test guide. Your feedback box on the left.",
      changed: [
        "Check, Build and Plan fold to one row each, with a summary. Each opens in place, and this browser keeps it open.",
        "Your call (Try it's lines and the feedback box) takes the 24rem side column, so the test guide's bullets and their Pass and Fail get the width (agreed in Mockup; the brief left Try it's columns open).",
        "Actions once: Send back stays with the feedback box, as Send stays with the reply; Accept and Pause sit in the bar.",
      ],
    },
    ship: {
      focus: "What Land on main will do, and Land on main.",
      changed: [
        "The Landing chat is a 24rem side column.",
        "Check, Build and Plan fold to rows under the Ship panel.",
      ],
    },
    done: {
      focus: "The spec, the record of what landed.",
      changed: [
        "The landed commit moves to the 24rem side column (agreed in Mockup; today it takes half the page for four lines).",
        "Check, Build and Plan fold to rows under the spec.",
      ],
    },
  };

  function notes() {
    const n = NOTES[S.lane];
    return `<aside class="mk-notes" id="mk-notes" hidden>
      <h2>${laneOf(S.lane).name}: what changed</h2>
      <p class="focus">Focus: ${n.focus}</p>
      <ul>${n.changed.map((c) => `<li>${c}</li>`).join("")}</ul>
      <h3>Every lane</h3>
      <ul>
        <li>Each lane action shows once, in the lane bar: the lane's moves, Pause, Stop and Retry too. The chat keeps only Send, and Try it's feedback box only Send back. An error line keeps its words; its buttons are the bar's.</li>
        <li>Stacked (below 60rem, a phone included): the lane bar, then a question or an error line that waits for you, then the chat as one closed row, then the lane's work. The chat row says how many messages there are and what the session is doing or said last. A tap opens it. It starts closed on every visit.</li>
        <li>Nothing is removed: each part is still on the page, or one click away in a fold.</li>
        <li>The one lit thing stays: the stub's lamp, or the question card while one waits.</li>
      </ul>
    </aside>`;
  }

  // ---------- Controls ----------
  function seg(name, current, options) {
    return `<span class="mk-seg" role="group" aria-label="${name}">${options
      .map(([v, label]) => `<button type="button" data-set="${name}" data-value="${v}" aria-pressed="${v === current}">${label}</button>`)
      .join("")}</span>`;
  }

  function controls() {
    return `<div class="mk-controls">
      <span class="mk-tag">Mockup</span>
      <span class="mk-group"><span>Lane</span>${seg("lane", S.lane, LANES.filter((l) => l.id !== "ideas").map((l) => [l.id, l.name]))}</span>
      <span class="mk-group"><span>State</span>${seg("state", S.state, STATES[S.lane].map((s) => [s, STATE_NAMES[s]]))}</span>
      <span class="mk-group"><span>Actions</span>${seg("actions", S.actions, [["once", "Once"], ["twice", "Twice (today)"]])}</span>
      <span class="mk-group"><span>Skin</span>${seg("skin", S.skin, SKINS)}</span>
      <span class="mk-group">${seg("theme", S.theme, [["light", "Light"], ["dark", "Dark"]])}</span>
      <span class="mk-group">${seg("width", S.width, [["desktop", "Desktop"], ["phone", "Phone"]])}</span>
      <button type="button" class="mk-notesButton" data-notes>What changed</button>
    </div>`;
  }

  function query(extra) {
    const p = new URLSearchParams({ lane: S.lane, state: S.state, skin: S.skin, theme: S.theme, actions: S.actions, width: S.width, ...extra });
    return "?" + p.toString();
  }

  function render() {
    const root = document.documentElement;
    root.dataset.theme = S.theme;
    root.dataset.skin = S.skin;
    root.dataset.mkActions = S.actions;
    root.dataset.mkState = S.state;
    const el = document.getElementById("root");
    if (S.embed) {
      el.innerHTML = page();
      scrollLogs();
      return;
    }
    document.body.classList.add("mk-has-controls");
    if (S.width === "phone") {
      el.innerHTML = controls() + notes() + `<div class="mk-phone"><iframe title="The card page at phone width" src="index.html${query({ embed: "1", width: "desktop" })}"></iframe></div>`;
    } else {
      el.innerHTML = controls() + notes() + page();
    }
    history.replaceState(null, "", query({}));
    scrollLogs();
  }

  // A chat opens at its newest message, as the app's does
  function scrollLogs() {
    document.querySelectorAll(".log").forEach((log) => (log.scrollTop = log.scrollHeight));
  }

  document.addEventListener("click", (event) => {
    const t = event.target.closest("[data-set], [data-notes], [data-chat-toggle], .foldHead, [data-note-more], .step[data-status='past']");
    if (!t) return;
    if (t.matches("[data-chat-toggle]")) {
      const p = t.closest(".chatPanel");
      const open = !p.hasAttribute("data-open");
      p.toggleAttribute("data-open", open);
      t.setAttribute("aria-expanded", String(open));
      if (open) scrollLogs();
    } else if (t.matches("[data-set]")) {
      S[t.dataset.set] = t.dataset.value;
      if (!STATES[S.lane].includes(S.state)) S.state = STATES[S.lane][0];
      const notesOpen = !document.getElementById("mk-notes")?.hidden;
      render();
      if (notesOpen) document.getElementById("mk-notes").hidden = false;
    } else if (t.matches("[data-notes]")) {
      const n = document.getElementById("mk-notes");
      n.hidden = !n.hidden;
    } else if (t.matches(".foldHead")) {
      const f = t.closest(".fold");
      const open = !f.hasAttribute("data-open");
      f.toggleAttribute("data-open", open);
      t.setAttribute("aria-expanded", String(open));
      folds[f.dataset.fold] = open;
      saveFolds();
    } else if (t.matches("[data-note-more]")) {
      const n = t.closest(".note");
      const open = !n.hasAttribute("data-open");
      n.toggleAttribute("data-open", open);
      t.textContent = open ? "Show less" : "Show all";
    }
  });

  render();
})();
