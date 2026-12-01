// The mockup's data, views and controls. Nothing here is part of the app; the cards are made-up examples.
// One page, its views switched by the address's #, so a reload keeps the view, the theme and the toggles:
//   #/home  #/board  #/card  #/sheet   with ?theme=&lane=&layout=&compact=&icons=
// It's the restyle card's mockup (restyle-hive-in-the-cockpit-s-instrument) with the line icons added.

// ---------------------------------------------------------------------------------------------------------------
// Icons: one function, asked by hive's own id, as the app's Icon component would be

/** An icon by its file name in svg/, drawn inline so it takes the text colour around it. */
function ico(file, cls = "") {
  return `<svg class="ico${cls ? ` ${cls}` : ""}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_FILES[file]}</svg>`;
}

/** An icon by hive's id: `lanes.build`, `laneActions.retry`, `cardControls.park`, `navigation.menu`, `badges.working`. */
function icon(key, cls) {
  const [group, id] = key.split(".");
  return ico(ICON_MAP[group][id], cls);
}

// The Done tone has no badge in the set; the pill takes the Done lane's icon.
const BADGE_ICON = { "needs-you": "badges.needs-you", working: "badges.working", versions: "badges.versions", stopped: "badges.stopped", done: "lanes.done" };

const LANES = [
  { id: "ideas", name: "Ideas", who: "you", withYou: true },
  { id: "refine", name: "Refine", who: "you ⇄ product owner", withYou: true },
  { id: "mockup", name: "Mockup", who: "you ⇄ designer", withYou: true },
  { id: "spec", name: "Spec", who: "spec writer, then you", withYou: true },
  { id: "plan", name: "Plan", who: "planner", withYou: false },
  { id: "build", name: "Build", who: "developer", withYou: false },
  { id: "check", name: "Check", who: "reviewer, tester", withYou: false },
  { id: "tryit", name: "Try it", who: "you", withYou: true },
  { id: "ship", name: "Ship", who: "the hive", withYou: false },
  { id: "done", name: "Done", who: "", withYou: false },
];
const LANE_NAME = Object.fromEntries(LANES.map((l) => [l.id, l.name]));
const laneIndex = (id) => LANES.findIndex((l) => l.id === id);

const PILL = {
  "needs-you": "Needs you",
  working: "Working",
  versions: "Versions to compare",
  stopped: "Stopped",
  done: "Done",
};

const PROJECTS = [
  { id: "hive", name: "claude-hive", color: "blue", path: "~/ClaudeCode/claude-hive" },
  { id: "flux", name: "flux", color: "orange", path: "~/ClaudeCode/flux", asking: true },
  { id: "atlas", name: "atlas-api", color: "green", path: "~/ClaudeCode/atlas-api" },
  { id: "notes", name: "notes-app", color: "purple", path: "~/ClaudeCode/notes-app" },
];

// [project, lane, title, state, queued]
const CARDS = [
  ["hive", "ideas", "Search Done cards by commit"],
  ["hive", "ideas", "Lane history page"],
  ["hive", "mockup", "Restyle hive in the Instrument look", "needs-you"],
  ["hive", "spec", "Archive sessions at Done", "working"],
  ["hive", "build", "Rulebook suggestions from answers", "working"],
  ["hive", "done", "Tokens page", "done"],
  ["hive", "done", "Sessions page", "done"],
  ["hive", "done", "Usage status", "done"],
  ["flux", "ideas", "Printer status in the menu bar"],
  ["flux", "refine", "Per-printer paper presets", "needs-you"],
  ["flux", "spec", "Adjustable printer font size", "needs-you"],
  ["flux", "plan", "Faster label preview", "working"],
  ["flux", "tryit", "Label templates per printer", "needs-you"],
  ["flux", "ship", "Retry failed print jobs", "working", "Queued · 2nd"],
  ["atlas", "ideas", "Audit log export"],
  ["atlas", "mockup", "Onboarding checklist", "versions"],
  ["atlas", "build", "Webhook retries", "stopped"],
  ["atlas", "check", "Rate limits per key", "working"],
  ["atlas", "done", "API keys page", "done"],
  ["notes", "spec", "Offline sync", "needs-you"],
  ["notes", "check", "Tag colors", "working"],
  ["notes", "done", "Markdown tables", "done"],
].map(([project, lane, title, state, queued], i) => ({ id: `c${i}`, project, lane, title, state: state ?? null, queued }));

const S = {
  page: "home",
  lane: "spec",
  theme: "dark",
  layout: "lane",
  compact: false,
  menu: false,
  filter: false,
  picked: null,
  landedOpen: {},
  icons: "on",
  cardMenu: false,
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const project = (id) => PROJECTS.find((p) => p.id === id);
const cardsOf = (pid, lane) => CARDS.filter((c) => c.project === pid && (!lane || c.lane === lane));
const inProgress = (c) => c.lane !== "ideas" && c.lane !== "done";

// ---------------------------------------------------------------------------------------------------------------
// The address

function readHash() {
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  if (["home", "board", "card", "sheet"].includes(path)) S.page = path;
  const q = new URLSearchParams(query ?? "");
  for (const key of ["lane", "theme", "layout", "icons"]) if (q.get(key)) S[key] = q.get(key);
  if (q.has("compact")) S.compact = q.get("compact") === "1";
}

function go(changes) {
  Object.assign(S, changes);
  const q = new URLSearchParams({
    theme: S.theme, lane: S.lane, layout: S.layout, compact: S.compact ? "1" : "0", icons: S.icons,
  });
  const next = `#/${S.page}?${q}`;
  if (location.hash === next) render();
  else location.hash = next;
}

// ---------------------------------------------------------------------------------------------------------------
// Pieces

function pill(state, { size, markOnly, text } = {}) {
  if (!state) return "";
  const word = text ?? PILL[state];
  const mark = BADGE_ICON[state] ? icon(BADGE_ICON[state]) : "";
  if (markOnly) {
    return `<span class="pill" data-tone="${state}" data-mark-only role="img" aria-label="${esc(word)}" title="${esc(word)}">${mark}</span>`;
  }
  return `<span class="pill" data-tone="${state}"${size ? ` data-size="${size}"` : ""}>${mark}${esc(word)}</span>`;
}

function strip(lane) {
  const at = laneIndex(lane);
  return `<ol class="strip" aria-hidden="true">${LANES.map((_, i) => `<li data-s="${i < at ? "past" : i === at ? "current" : "future"}"></li>`).join("")}</ol>`;
}

function tile(c, { compact = false, showLane = false } = {}) {
  const p = project(c.project);
  let meta = "";
  if (c.lane === "ideas") {
    meta = btn("Start", { primary: true, size: "sm", act: "start" });
  } else if (c.state && c.state !== "done") {
    meta = pill(c.state, { size: compact ? undefined : "sm", markOnly: compact });
  }
  if (c.queued) meta += `<span class="queued">${esc(c.queued)}</span>`;
  const lane = showLane
    ? `<div class="tile__lane"><span class="tile__lane-name">${LANE_NAME[c.lane]}</span>${strip(c.lane)}</div>`
    : "";
  return `<a href="#" class="tile" data-open="${c.id}" data-project-color="${p.color}"${c.state ? ` data-state="${c.state}"` : ""}${compact ? " data-compact" : ""}>
    <span class="tile__title">${esc(c.title)}</span>${lane}${meta ? `<span class="tile__meta">${meta}</span>` : ""}
  </a>`;
}

const ICON = {
  // The restyle's drawn ☰, shown only with Icons: Off; with icons on, ☰ is the set's menu icon.
  menu: `<svg class="old" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/></svg>${ico("menu")}`,
  caret: `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5"/></svg>`,
  out: `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h-3v9h9v-3M9.5 2.5h4v4M13.5 2.5 7.5 8.5"/></svg>`,
};

/** A lane action's or card control's icon key, from its id: `retry`, `park`. */
const actIcon = (id) => (ICON_MAP.laneActions[id] ? `laneActions.${id}` : `cardControls.${id}`);

/** A button. `act` is a lane action's (or card control's) id: its icon goes in front of the words. */
function btn(label, { primary, compact, size, disabled, ghost, danger, pressed, act, extra = "" } = {}) {
  const name = label;
  if (act) label = `${icon(actIcon(act))}${label}`;
  const attrs = [
    'type="button" class="btn"',
    primary ? 'data-variant="primary"' : ghost ? 'data-variant="ghost"' : danger ? 'data-variant="danger"' : "",
    compact ? "data-compact" : "",
    size ? `data-size="${size}"` : "",
    disabled ? "disabled" : "",
    pressed != null ? `aria-pressed="${pressed}"` : "",
    `data-action="${esc(name)}"`,
    extra,
  ].filter(Boolean);
  return `<button ${attrs.join(" ")}>${label}</button>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Header

function menuItem(nav, name, note, { warning, fig, danger, action } = {}) {
  return `<li><a href="#" class="menu__item"${action ? ` data-action="${esc(action)}"` : " data-inert"}${warning ? " data-warning" : ""}${danger ? ' data-variant="danger"' : ""}>
    ${icon(nav)}<span class="menu__name">${name}${fig ? `<span class="menu__fig">${fig}</span>` : ""}</span>${note ? `<span class="menu__note">${note}</span>` : ""}
  </a></li>`;
}

function headerMenu(style = "") {
  return `<ul class="menu" role="menu"${style}>
    ${menuItem("navigation.projects", "Projects", "Colors, trust and removing a project")}
    ${menuItem("navigation.role-prompts", "Role prompts", "What each lane's sessions are told")}
    ${menuItem("navigation.settings", "Settings", "Theme and notifications", { warning: true })}
  </ul>`;
}

function cardMenu(style = "") {
  return `<ul class="menu" role="menu"${style}>
    ${menuItem("navigation.sessions", "Sessions", "", { fig: "6" })}
    ${menuItem("navigation.tokens", "Tokens", "", { fig: "$4.18" })}
    <li class="menu__sep" role="separator"></li>
    ${menuItem("cardControls.delete", "Delete card", "", { danger: true, action: "Delete card" })}
  </ul>`;
}

function header() {
  const waiting = 5;
  const menu = S.menu
    ? headerMenu()
    : "";
  const filter = S.filter
    ? `<div class="menu" role="dialog" aria-label="Projects" style="left:0;right:auto">
        <div class="menu__label">Projects shown</div>
        ${PROJECTS.map((p) => `<label class="menu__row" data-project-color="${p.color}"><input type="checkbox" checked /><span class="dot"></span>${esc(p.name)}</label>`).join("")}
        <div class="menu__sep"></div>
        <label class="menu__row"><input type="checkbox" checked />All projects</label>
      </div>`
    : "";
  $("topbar").innerHTML = `
    <a href="#" class="brand" data-go="board">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <polygon class="mark-accent" points="16.00,2.63 22.06,6.13 22.06,13.13 16.00,16.63 9.94,13.13 9.94,6.13" stroke-width="1.5" stroke-linejoin="round" />
        <polygon class="mark-cell" points="8.64,15.38 14.70,18.88 14.70,25.88 8.64,29.38 2.58,25.88 2.58,18.88" stroke-width="1.5" stroke-linejoin="round" />
        <polygon class="mark-cell" points="23.36,15.38 29.42,18.88 29.42,25.88 23.36,29.38 17.30,25.88 17.30,18.88" stroke-width="1.5" stroke-linejoin="round" />
      </svg>
      Claude Hive
    </a>
    <nav class="nav" aria-label="Main">
      <a href="#" class="nav__tab" data-go="home"${S.page === "home" ? ' aria-current="page"' : ""}>Home <span class="count" aria-label="${waiting} waiting">${waiting}</span></a>
      <a href="#" class="nav__tab" data-go="board"${S.page === "board" ? ' aria-current="page"' : ""}>Board</a>
    </nav>
    <div class="menu-wrap">
      <button type="button" class="btn" data-compact id="filter-toggle" aria-expanded="${S.filter}">${icon("navigation.projects-filter")}All projects ${ICON.caret}</button>
      ${filter}
    </div>
    <div class="topbar__right">
      <a href="#" class="usage" data-inert aria-label="Usage: session 34% used, week 71% used">
        ${icon("navigation.usage")}
        <span class="usage__w"><span class="usage__k">Session</span><span class="meter"><i style="width:34%"></i></span><span class="usage__v">34%</span><span class="usage__reset">2h 10m</span></span>
        <span class="usage__w" data-severity="warning"><span class="usage__k">Week</span><span class="meter"><i style="width:71%"></i></span><span class="usage__v">71%</span><span class="usage__reset">3d 4h</span></span>
      </a>
      <button type="button" class="btn" data-variant="primary" data-compact data-action="New idea">${icon("navigation.new-idea")}New idea</button>
      <div class="menu-wrap">
        <button type="button" class="icon-btn" id="menu-toggle" aria-label="Menu" aria-expanded="${S.menu}" data-warning>${ICON.menu}</button>
        ${menu}
      </div>
      <span class="ver">v0.1.0-86-gb3e8ec7</span>
    </div>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Home

function projectHeading(p) {
  const ideas = cardsOf(p.id, "ideas").length;
  return `<div class="pproj__head">
    <h3 class="pproj__name" data-project-color="${p.color}"><span class="dot"></span>${esc(p.name)}</h3>
    <a href="#" class="btn" data-size="sm" data-inert${p.asking ? ' data-asks aria-label="Chat, a question waits"' : ""}>${p.asking ? icon("badges.needs-you") : ""}Chat</a>
    <a href="#" class="btn" data-size="sm" data-inert>Ideas${ideas ? ` <span class="n">${ideas}</span>` : ""}</a>
  </div>`;
}

function progressColumn() {
  const going = CARDS.filter(inProgress);
  const sections = PROJECTS.map((p) => {
    const cards = going
      .filter((c) => c.project === p.id)
      .sort((a, b) => laneIndex(a.lane) - laneIndex(b.lane));
    const body = cards.length
      ? `<ul class="pproj__tiles">${cards.map((c) => `<li>${miniTile(c)}</li>`).join("")}</ul>`
      : `<p class="pproj__none">Nothing in progress.</p>`;
    return `<section class="pproj" aria-label="${esc(p.name)}">${projectHeading(p)}${body}</section>`;
  }).join("");
  return `<aside class="progress" aria-labelledby="progress-title">
    <div class="progress__head"><h2 class="progress__title" id="progress-title">In progress</h2><span class="progress__count">${going.length}</span></div>
    ${sections}
  </aside>`;
}

function miniTile(c) {
  const p = project(c.project);
  return `<a href="#" class="tile mini" data-open="${c.id}" data-project-color="${p.color}" data-state="${c.state}">
    <span class="tile__title">${esc(c.title)}</span>
    <span class="tile__meta"><span class="tile__lane-name">${LANE_NAME[c.lane]}</span>${strip(c.lane)}${pill(c.state, { size: "sm" })}</span>
  </a>`;
}

function entry({ pid, state = "needs-you", tag, title, ago, body = "", actions, link, open }) {
  const p = project(pid);
  return `<article class="panel railed entry" data-state="${state}">
    <div class="entry__head">
      <div class="entry__titles">
        <a href="#" class="entry__title" data-open="${open ?? ""}">${esc(title)}</a>
        <span class="entry__meta" data-project-color="${p.color}"><span class="dot"></span>${esc(p.name)}<span class="sep"></span><span>${ago}</span></span>
      </div>
      ${pill(state, { text: tag })}
    </div>
    ${body}
    <div class="entry__actions">${actions.join("")}${btn(link, { compact: true })}</div>
  </article>`;
}

function question({ inEntry = false } = {}) {
  const opt = (label, rec) => {
    const pressed = S.picked === label;
    const b = `<button type="button" class="btn" data-compact data-option="${esc(label)}" aria-pressed="${pressed}"${rec ? " data-recommended" : ""}>${esc(label)}</button>`;
    return rec ? `<span class="ask__choice">${b}<span class="chip" data-tone="accent">Recommended</span></span>` : b;
  };
  return `<fieldset class="ask railed" style="margin:0">
    <legend class="vh">A question from the spec writer</legend>
    <p class="ask__q">What font size should existing printers get?</p>
    <div class="ask__options">${opt("12 pt", true)}${opt("10 pt, as today")}${opt("Ask per printer")}</div>
    <ul class="ask__desc" style="list-style:none">
      <li><b>12 pt:</b> the size most users asked for, and what new printers get</li>
      <li><b>10 pt, as today:</b> nothing changes until someone edits a printer</li>
      <li><b>Ask per printer:</b> a one-time prompt in printer settings</li>
    </ul>
    <input class="input" placeholder="Or answer in your own words" aria-label="Or answer in your own words" />
    <div class="sendrow">${btn("Send", { compact: true, primary: !inEntry, disabled: !S.picked })}${btn("Chat about this", { compact: true, ghost: true })}</div>
  </fieldset>`;
}

function homeView() {
  const flux = project("flux");
  const entries = [
    entry({
      pid: "atlas", state: "stopped", tag: "Build · stuck", title: "Webhook retries", ago: "3 h ago", open: "c16",
      body: `<div class="errline"><span class="errline__text">The developer is blocked: the queue library has no retry hook, and the spec assumes one.</span></div>`,
      actions: [btn("Retry", { compact: true, act: "retry" }), btn("Back to Spec", { compact: true, act: "back-to-spec" })],
      link: "Open the card",
    }),
    entry({
      pid: "flux", tag: "Refine · your turn", title: "Per-printer paper presets", ago: "2 h ago", open: "c9",
      body: `<p>Reply to the product owner, or say Good.</p>`,
      actions: [btn("Good · on to Mockup", { compact: true, primary: true, act: "good" }), btn("Good · skip to Spec", { compact: true, act: "skip-mockup" }), btn("Park", { compact: true, act: "park" })],
      link: "Open the chat",
    }),
    entry({
      pid: "hive", tag: "Mockup · your turn", title: "Restyle hive in the Instrument look", ago: "1 h ago", open: "c2",
      body: `<p>Reply to the designer, or say Good.</p><p class="entry__app"><a href="#" data-inert>Open the mockup ${ICON.out}</a></p>`,
      actions: [btn("Good · keep in docs/mockups", { compact: true, primary: true, act: "keep" }), btn("Good · don't keep", { compact: true, act: "dont-keep" })],
      link: "Open the chat",
    }),
    entry({
      pid: "flux", tag: "Spec · question", title: "Adjustable printer font size", ago: "40 min ago", open: "c10",
      body: question({ inEntry: true }),
      actions: [btn("Review", { compact: true, act: "review" }), btn("Review &amp; sign off", { compact: true, act: "review-signoff" }), btn("Sign off", { compact: true, disabled: true, act: "signoff" })],
      link: "Open the card",
    }),
    entry({
      pid: "flux", tag: "Try it", title: "Label templates per printer", ago: "12 min ago", open: "c12",
      body: `<p class="entry__app">${pill("working", { size: "sm", text: "Running" })}<a href="#" class="mono" data-inert>http://127.0.0.1:5213</a></p>`,
      actions: [btn("Accept", { compact: true, primary: true, act: "accept" }), btn("Park", { compact: true, act: "park" })],
      link: "Open the card",
    }),
  ];
  void flux;
  return `<main class="home">${progressColumn()}<section class="list" aria-label="Waiting for you">${entries.join("")}</section></main>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Board

function boardView() {
  const going = CARDS.filter(inProgress);
  const waiting = going.filter((c) => c.state === "needs-you" || c.state === "stopped").length;
  const tools = `<div class="board-tools">
    <div class="view-head">
      <div>
        <h1 class="view-title">Board</h1>
        <p class="board-summary">${PROJECTS.length} projects · ${going.length} cards in progress · ${waiting} waiting for you</p>
      </div>
      <div class="seg" role="group" aria-label="Board layout">
        <button type="button" class="seg__btn" data-layout="lane" aria-pressed="${S.layout === "lane"}">By lane</button>
        <button type="button" class="seg__btn" data-layout="project" aria-pressed="${S.layout === "project"}">By project</button>
      </div>
      ${S.layout === "lane" ? `<label class="switch"><input type="checkbox" id="compact"${S.compact ? " checked" : ""} /><span class="switch__track"></span>Compact</label>` : ""}
    </div>
    <form class="add-project" onsubmit="return false">
      <label class="field">Project path<input class="input" placeholder="A repo's top folder, or an empty folder" /></label>
      ${btn("Add project", { primary: true, disabled: true })}
    </form>
  </div>`;
  return `<main class="page board-page">${tools}${S.layout === "lane" ? byLane() : byProject()}</main>`;
}

function projHeading(p, { compact } = {}) {
  return `<div class="proj">
    <div class="proj__top">
      <h2 class="proj__name" data-project-color="${p.color}"><span class="dot"></span><span>${esc(p.name)}</span></h2>
      <a href="#" class="btn" data-size="sm" data-inert${p.asking ? ' data-asks aria-label="Chat, a question waits"' : ""}>${p.asking ? icon("badges.needs-you") : ""}Chat</a>
    </div>
    <p class="proj__path"${compact ? ` title="${esc(p.path)}"` : ""}>${esc(p.path)}</p>
  </div>`;
}

function byLane() {
  const compact = S.compact;
  const bands = `<div class="board__bands">
    <div></div>
    <div class="band-cell"><span class="band" data-tone="you-plain">You</span></div>
    <div class="band-cell" data-span="3"><span class="band" data-tone="you">With you</span></div>
    <div class="band-cell" data-span="3"><span class="band">Hands off</span></div>
    <div class="band-cell"><span class="band" data-tone="you">You</span></div>
    <div class="band-cell"><span class="band">Hands off</span></div>
    <div></div>
  </div>`;
  const head = `<div class="board__head"><div class="head-cell"><span class="head-cell__lane">Projects</span></div>${LANES.map((l) =>
    `<div class="head-cell"${l.withYou ? "" : " data-hands-off"}><span class="head-cell__lane">${icon(`lanes.${l.id}`)}${l.name}</span>${l.who ? `<span class="head-cell__who">${esc(l.who)}</span>` : ""}</div>`).join("")}</div>`;
  const rows = PROJECTS.map((p) => {
    const cells = LANES.map((l) => {
      const cards = cardsOf(p.id, l.id);
      let inner;
      if (compact && l.id === "done") {
        inner = cards.length ? `<button type="button" class="btn cell__done" data-size="sm" data-action="Landed cards">${cards.length} landed</button>` : "";
      } else {
        inner = cards.map((c) => tile(c, { compact })).join("");
        if (l.id === "ideas") inner += `<input class="input" data-size="sm" placeholder="Add an idea" aria-label="Add an idea to ${esc(p.name)}" />`;
      }
      return `<div class="cell"${l.withYou ? "" : " data-hands-off"}>${inner}</div>`;
    }).join("");
    return `<div class="board__row">${projHeading(p, { compact })}${cells}</div>`;
  }).join("");
  return `<div class="board"><div class="board__grid"${compact ? " data-compact" : ""}>${bands}${head}${rows}</div></div>`;
}

function byProject() {
  const avail = Math.max(320, window.innerWidth - 48);
  const fit = Math.max(1, Math.floor((avail + 12) / (400 + 12)));
  const rows = Math.ceil(PROJECTS.length / fit);
  const n = Math.ceil(PROJECTS.length / rows);
  const panels = PROJECTS.map((p) => {
    const going = cardsOf(p.id).filter(inProgress).sort((a, b) => laneIndex(a.lane) - laneIndex(b.lane));
    const ideas = cardsOf(p.id, "ideas");
    const landed = cardsOf(p.id, "done");
    const open = S.landedOpen[p.id];
    return `<section class="ppanel" aria-label="${esc(p.name)}">
      ${projHeading(p)}
      ${going.length ? `<div class="ppanel__cards">${going.map((c) => tile(c, { showLane: true })).join("")}</div>` : ""}
      <div class="ppanel__section">
        <h3 class="ppanel__label">Ideas</h3>
        <input class="input" data-size="sm" placeholder="Add an idea" aria-label="Add an idea to ${esc(p.name)}" />
        ${ideas.length ? `<div class="ppanel__cards">${ideas.map((c) => tile(c)).join("")}</div>` : ""}
      </div>
      ${landed.length ? `<div class="ppanel__section ppanel__landed">
        <button type="button" class="btn" data-variant="ghost" data-size="sm" data-landed="${p.id}" aria-expanded="${!!open}" style="align-self:flex-start;padding:0">${landed.length} landed ${open ? "▾" : "▸"}</button>
        ${open ? `<div class="ppanel__cards">${landed.map((c) => tile(c)).join("")}</div>` : ""}
      </div>` : ""}
    </section>`;
  }).join("");
  return `<div class="panels" style="--n:${n}">${panels}</div>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Card page: "Adjustable printer font size" (flux), shown in Spec, Build or Try it

/** The lane steps: each lane's icon before its name. Past lanes are links, the current one is selected, and a skipped
 * one is struck through with "skipped" in its name for screen readers. With Icons: Off, the restyle's ✓ and – return. */
function steps(lane, { skipped = [] } = {}) {
  const at = laneIndex(lane);
  return `<ol class="steps" aria-label="Lanes">${LANES.map((l, i) => {
    const ic = icon(`lanes.${l.id}`);
    const name = `<span class="step__name">${l.name}</span>`;
    if (skipped.includes(l.id)) return `<li class="step" data-s="skipped">${ic}<span class="old" aria-hidden="true">– </span>${name}<span class="vh">, skipped</span></li>`;
    if (i < at) return `<li class="step" data-s="past"><a href="#" data-inert>${ic}<span class="step__tick old" aria-hidden="true">✓</span>${name}</a></li>`;
    if (i === at) return `<li class="step" data-s="current" aria-current="step">${ic}${name}</li>`;
    return `<li class="step" data-s="future">${ic}${name}</li>`;
  }).join("")}</ol>`;
}

function cardTop(lane, state) {
  const p = project("flux");
  return `<div class="cardtop">
    <div class="cardtop__titles">
      <span class="cardtop__project" data-project-color="${p.color}"><span class="dot"></span><span>${p.name}</span></span>
      <h1 class="cardtop__title">Adjustable printer font size</h1>
      ${pill(state)}
    </div>
    <div class="cardtop__end">
      ${steps(lane)}
      <div class="menu-wrap">
        <button type="button" class="icon-btn" id="card-menu-toggle" aria-label="Card menu" aria-expanded="${S.cardMenu}">${ICON.menu}</button>
        ${S.cardMenu ? cardMenu(' style="min-width:220px"') : ""}
      </div>
    </div>
  </div>`;
}

function msg(from, label, text) {
  return `<div class="msg"${from === "you" ? ' data-from="you"' : ""}><span class="msg__label">${label}</span><div class="bubble"${from === "you" ? ' data-from="you"' : ""}>${text}</div></div>`;
}

function specLane() {
  const chat = `<section class="panel chatpanel">
    <div class="panel__head"><h2 class="panel__title">Spec writer</h2></div>
    <div class="log">
      <p class="note"><b>Hive</b> Mockup kept in docs/mockups/printer-font-3f1a2c/. The spec writer started.</p>
      ${msg("them", "Spec writer", `I've read the brief, the mockup comments and the printer code. The spec is at <code>docs/specs/2026-11-29-adjustable-printer-font-size.md</code>.

Font size lives on each printer, as a <code>font_size</code> column on <code>printers</code>, and the field sits in printer settings, as you picked in version B.`)}
      ${msg("you", "You", "Looks right. Keep the max at 24 like I wrote on the mockup, and the field should say pt.")}
      ${msg("them", "Spec writer", `Done: the field reads "Font size (pt)", 6 to 24, and How to verify checks both ends. One decision is yours before I write the migration.`)}
      ${question()}
    </div>
    <div class="reply">
      <label class="reply__label" for="reply">Your reply</label>
      <textarea id="reply" class="input" rows="3"></textarea>
      <div class="sendrow">
        ${btn("Send", { primary: true, disabled: true })}
        ${btn("Review", { act: "review" })}${btn("Review &amp; sign off", { act: "review-signoff" })}${btn("Sign off", { disabled: true, act: "signoff" })}
      </div>
      <p class="reason">Sign off: Run the review first</p>
    </div>
  </section>`;
  const right = `<div class="rightcol" data-fixed>
    <div class="lanebar">
      <div class="lanebar__row">
        <span class="lanebar__state" data-review="none">No review yet</span>
        ${btn("Review", { compact: true, act: "review" })}${btn("Review &amp; sign off", { compact: true, act: "review-signoff" })}${btn("Sign off", { compact: true, primary: true, disabled: true, act: "signoff" })}
      </div>
      <p class="reason">Run the review first</p>
    </div>
    <section class="panel specpanel">
      <div class="panel__head"><h2 class="panel__title">Spec</h2></div>
      <div class="panel__body">
        <div class="md">
          <h1>Adjustable printer font size</h1>
          <h2>Outcome</h2>
          <ul>
            <li>Each printer has its own font size, set in printer settings, from 6 to 24 pt.</li>
            <li>Labels print at their printer's size. Verify: set 18 pt on one printer and print a test label on it and on another.</li>
            <li>A size outside 6–24 can't be saved. Verify: type 0 and 30; the field shows the limits and keeps the old value.</li>
          </ul>
          <h2>Key decisions</h2>
          <table>
            <thead><tr><th>Decision</th><th>Why</th></tr></thead>
            <tbody>
              <tr><td>Per printer, not global (new)</td><td>Printers differ: a 62 mm roll needs a smaller size than A4.</td></tr>
              <tr><td>Field in printer settings</td><td>You picked version B in Mockup.</td></tr>
            </tbody>
          </table>
          <h2>Technical design</h2>
          <p>A migration adds the column, and <code>clampFontSize</code> keeps every value in range:</p>
          <pre><code>ALTER TABLE printers ADD COLUMN font_size INTEGER NOT NULL DEFAULT 12;

export const clampFontSize = (n: number) =&gt; Math.min(24, Math.max(6, Math.round(n)));</code></pre>
          <p>The renderer in <code>src/print/labels.ts</code> takes the size from the printer it prints on, never from a global setting.</p>
          <h3>Migration</h3>
          <ol>
            <li>Add the column with the default the decision above settles.</li>
            <li>Backfill nothing: the default covers every existing row.</li>
            <li>Read it in <code>labels.ts</code> through <code>clampFontSize</code>.</li>
          </ol>
        </div>
      </div>
    </section>
  </div>`;
  return { state: "needs-you", html: chat + right };
}

/** Build's checklist: check for done, the loader for the one in progress, and the restyle's drawn ring for waiting. */
function checklist() {
  const MARK = {
    done: [ico("check"), "Done"],
    doing: [icon("badges.working"), "In progress"],
    todo: [`<span class="ico ring" aria-hidden="true"></span>`, "Waiting"],
  };
  const row = (s, text) => `<li data-s="${s}"><span class="tick old"></span>${MARK[s][0]}<span class="vh">${MARK[s][1]}: </span>${text}</li>`;
  return `<ul class="checklist">
    ${row("done", "Add font_size to printers, with the migration")}
    ${row("done", "Font size field in printer settings, 6 to 24 pt")}
    ${row("done", "Clamp before saving (Check bug 1)")}
    ${row("done", "Preview reads the printer's size (Check bug 2)")}
    ${row("doing", "Run the full suite and the type check")}
    ${row("todo", "Report to the hive")}
  </ul>`;
}

function buildLane() {
  const chat = `<section class="panel chatpanel">
    <div class="panel__head"><h2 class="panel__title">Developer</h2></div>
    <div class="log">
      <p class="note"><b>Hive</b> Merged main into hive/adjustable-printer-font-size. Check round 1 found 2 bugs; the developer was resumed with them.</p>
      ${msg("them", "Developer", "Two bugs from Check. The clamp ran after the save, so 30 was stored and shown as 24; and the label preview still read the global size. Fixing both, then the tests.")}
      <p class="tool"><b>Edit</b><span>src/printers/settings.ts</span></p>
      <p class="tool"><b>Edit</b><span>src/print/preview.ts</span></p>
      <p class="tool"><b>Bash</b><span>npm test -- printers</span></p>
      ${msg("them", "Developer", "Both fixed. 48 tests pass, including two new ones for 0 and 30. Running the full suite and the type check now.")}
      <p class="tool"><b>Bash</b><span>npm test &amp;&amp; npm run typecheck</span></p>
      <p class="activity"><span class="spark" aria-hidden="true"></span>Thinking…${btn("Stop", { compact: true, act: "stop" })}</p>
    </div>
  </section>`;
  const right = `<div class="rightcol">
    <div class="lanebar"><div class="lanebar__row"><span class="lanebar__state"></span>${btn("Stop", { compact: true, act: "stop" })}</div></div>
    <section class="panel">
      <div class="panel__head"><h2 class="panel__title">Sent back by Check</h2><span class="panel__note">Round 1 · 2 bugs</span></div>
      <div class="panel__body">
        <ul class="bugs">
          <li class="bug railed"><span>A size of 30 is saved, then shown as 24.</span><span class="bug__where">src/printers/settings.ts:88</span></li>
          <li class="bug railed"><span>The label preview uses the global size, not the printer's.</span><span class="bug__where">src/print/preview.ts:41</span></li>
        </ul>
      </div>
    </section>
    <section class="panel">
      <div class="panel__head"><h2 class="panel__title">Checklist</h2></div>
      <div class="panel__body">
        ${checklist()}
      </div>
    </section>
  </div>`;
  return { state: "working", html: chat + right };
}

function tryitLane() {
  const left = `<section class="panel chatpanel">
    <div class="panel__head"><h2 class="panel__title">Your call</h2></div>
    <div class="log" style="font-family:var(--font-ui)">
      <p class="note"><b>Hive</b> Check passed in round 2. The app is running on its own ports.</p>
      <div class="md">
        <p class="subhead">The checks covered</p>
        <ul class="lines"><li>Sizes 6 and 24 save; 0 and 30 are refused and the old value stays.</li><li>Each printer keeps its own size across a restart.</li><li>The migration on a copy of your database.</li></ul>
        <p class="subhead">Check these by hand</p>
        <ul class="lines"><li>How 18 pt looks on a real 62 mm label.</li><li>The field's wording in printer settings.</li></ul>
        <p class="subhead">Decided for you</p>
        <ul class="lines"><li>Existing printers get 12 pt (you picked it in Spec).</li><li>The field is a number box with steps of 1, not a slider.</li></ul>
      </div>
    </div>
    <div class="reply">
      <label class="reply__label" for="feedback">Your feedback</label>
      <textarea id="feedback" class="input" rows="3" placeholder="What's wrong, or what should change. The spec keeper sends it to Build or Spec."></textarea>
      <div class="sendrow">${btn("Send back", { disabled: true, act: "send-back" })}${btn("Accept", { primary: true, act: "accept" })}${btn("Park", { act: "park" })}</div>
    </div>
  </section>`;
  const right = `<div class="rightcol">
    <div class="lanebar"><div class="lanebar__row"><span class="lanebar__state"></span>${btn("Accept", { compact: true, primary: true, act: "accept" })}${btn("Park", { compact: true, act: "park" })}</div></div>
    <section class="panel">
      <div class="panel__head"><h2 class="panel__title">Try it</h2><span class="panel__note">Ports 5210–5219</span></div>
      <div class="panel__body">
        <div class="procs">
          <div class="proc">
            <span class="proc__name">web ${pill("working", { size: "sm", text: "Running" })} <a href="#" class="proc__url" data-inert>http://127.0.0.1:5213 ${ICON.out}</a></span>
            <span class="row">${btn("Stop", { size: "sm" })}${btn("Restart", { size: "sm" })}</span>
            <pre class="proc__out">  VITE v6.2.0  ready in 412 ms
  ➜  Local:   http://127.0.0.1:5213/</pre>
          </div>
          <div class="proc">
            <span class="proc__name">api ${pill("working", { size: "sm", text: "Running" })} <span class="proc__url muted">:5214</span></span>
            <span class="row">${btn("Stop", { size: "sm" })}${btn("Restart", { size: "sm" })}</span>
          </div>
        </div>
      </div>
      <div class="panel__head" style="border-top:1px solid var(--border)"><h2 class="panel__title">Test guide</h2></div>
      <div class="panel__body md">
        <ol>
          <li>Open printer settings for <b>Office A4</b> and set the font size to 18. Print a test label.</li>
          <li>Print the same label on <b>Shipping 62 mm</b>: it should still print at 12.</li>
          <li>Type 0, then 30: the field shows 6–24 and keeps 18.</li>
        </ol>
      </div>
      <details class="fold"><summary>Check<span class="panel__note">Round 2 · passed</span></summary><div class="fold__body muted">The reviewer found no bugs; the tester passed all 3 How to verify bullets.</div></details>
      <details class="fold"><summary>Build<span class="panel__note">6 files changed</span></summary><div class="fold__body muted">src/printers/settings.ts, src/print/labels.ts, src/print/preview.ts, …</div></details>
      <details class="fold"><summary>Plan<span class="panel__note">4 steps</span></summary><div class="fold__body muted">Migration, field, renderer, tests.</div></details>
    </section>
  </div>`;
  return { state: "needs-you", html: left + right };
}

function cardView() {
  const lane = { spec: specLane, build: buildLane, tryit: tryitLane }[S.lane] ?? specLane;
  const { state, html } = lane();
  return `<main class="cardmain">${cardTop(S.lane in { spec: 1, build: 1, tryit: 1 } ? S.lane : "spec", state)}<div class="cols">${html}</div></main>`;
}

// ---------------------------------------------------------------------------------------------------------------
// The component sheet (mockup only)

// Each lane's actions as LANE_ACTIONS lists them, with their labels (packages/shared/src/laneActions.ts), plus Park.
const LANE_ACTIONS = {
  ideas: ["start"],
  refine: ["good", "skip-mockup", "retry", "stop", "park"],
  mockup: ["keep", "dont-keep", "retry", "stop", "park"],
  spec: ["review", "review-signoff", "signoff", "retry", "stop", "park"],
  plan: ["retry", "back-to-spec", "stop", "park"],
  build: ["retry", "back-to-spec", "stop", "park"],
  check: ["retry", "back-to-build", "move-on", "back-to-spec", "stop", "park"],
  tryit: ["send-back", "accept", "retry", "back-to-build", "back-to-spec", "park"],
  ship: ["land", "discard-and-land", "leave-queue", "back-to-tryit", "retry", "back-to-build", "stop"],
};
const ACTION_LABEL = {
  start: "Start", good: "Good · on to Mockup", "skip-mockup": "Good · skip to Spec", keep: "Good · keep in docs/mockups",
  "dont-keep": "Good · don't keep", review: "Review", "review-signoff": "Review &amp; sign off", signoff: "Sign off",
  retry: "Retry", "back-to-spec": "Back to Spec", "back-to-build": "Back to Build", "move-on": "Move on",
  "send-back": "Send back", accept: "Accept", land: "Land on main", "discard-and-land": "Discard them and land",
  "leave-queue": "Leave the queue", "back-to-tryit": "Back to Try it", stop: "Stop", park: "Park",
};
const PRIMARY = new Set(["start", "good", "keep", "signoff", "send-back", "land"]);

/** The sheet's icon panels: every lane action as a button, the lane steps, the other places, and the whole map. */
function iconSheet() {
  const actions = Object.entries(LANE_ACTIONS).map(([lane, ids]) => `
    <span class="actions-table__lane">${icon(`lanes.${lane}`)}${LANE_NAME[lane]}</span>
    <div class="row">${ids.map((id) => btn(ACTION_LABEL[id], { compact: true, primary: PRIMARY.has(id), act: id })).join("")}</div>`).join("");
  const map = Object.entries(ICON_MAP).map(([group, ids]) => `
    <p class="subhead">${group}</p>
    <div class="iconmap">${Object.entries(ids).map(([id, file]) => `<span class="iconmap__item" title="${esc(`${group}.${id} → ${file}.svg`)}">${ico(file)}<span class="iconmap__id">${esc(id)} <span class="iconmap__file">${esc(file)}</span></span></span>`).join("")}</div>`).join("");
  const sounds = [["Basso"], ["Blow", true], ["Bottle"], ["Frog"], ["Glass"], ["Hero"]].map(([name, picked]) => `
    <div class="sound"${picked ? " data-picked" : ""}><label class="sound__name"><input type="radio" name="snd"${picked ? " checked" : ""} />${name}</label>
      <button type="button" class="icon-btn" aria-label="Play ${name}" data-action="Play ${name}"><span class="old" aria-hidden="true">▶</span>${icon("laneActions.start")}</button></div>`).join("");
  return `
      <section class="panel" style="grid-column:1/-1"><div class="panel__head"><h2 class="panel__title">Lane actions</h2><span class="panel__note">Every lane's buttons, as the lane bar, Home and error lines draw them</span></div><div class="panel__body">
        <div class="actions-table">${actions}</div>
      </div></section>
      <section class="panel" style="grid-column:1/-1"><div class="panel__head"><h2 class="panel__title">Lane steps</h2><span class="panel__note">The card page's strip: past lanes are links, the current one is selected, a skipped one is struck through</span></div><div class="panel__body">
        <div class="row"><span class="reason" style="width:150px">In Spec</span>${steps("spec")}</div>
        <div class="row"><span class="reason" style="width:150px">In Build, Mockup skipped</span>${steps("build", { skipped: ["mockup"] })}</div>
        <div class="row"><span class="reason" style="width:150px">Done</span>${steps("done")}</div>
      </div></section>
      <section class="panel"><div class="panel__head"><h2 class="panel__title">Sessions</h2><span class="panel__note">"▶ running" becomes the loader</span></div><div class="panel__body">
        <nav class="slist" aria-label="Sessions">
          <a href="#" class="slist__item" data-inert><span class="slist__top">Spec writer · Spec</span><span class="reason">29 Nov 14:02 · 9 turns</span></a>
          <a href="#" class="slist__item" data-inert><span class="slist__top">Planner · Plan</span><span class="reason">30 Nov 09:40 · 1 turn</span></a>
          <a href="#" class="slist__item" data-inert aria-current="page"><span class="slist__top">Developer · Build ${pill("working", { size: "sm", text: "Running" })}</span><span class="reason">30 Nov 09:52 · 3 turns</span></a>
        </nav>
        <div class="row"><span class="reason">The session's heading</span>${pill("working", { text: "Turn running" })}</div>
        <div class="row"><span class="reason">A Tokens row</span><span class="mono">Developer · round 2</span>${pill("working", { size: "sm", text: "Running" })}<span class="reason">Counted when the turn ends</span></div>
      </div></section>
      <section class="panel"><div class="panel__head"><h2 class="panel__title">Build's checklist</h2><span class="panel__note">✓ ▶ become check and loader; waiting keeps the drawn ring</span></div><div class="panel__body">
        ${checklist()}
      </div></section>
      <section class="panel"><div class="panel__head"><h2 class="panel__title">Settings: Sound</h2><span class="panel__note">Each sound's ▶ becomes play</span></div><div class="panel__body">
        <div class="sounds">${sounds}</div>
      </div></section>
      <section class="panel" style="grid-column:1/-1"><div class="panel__head"><h2 class="panel__title">The icon map</h2><span class="panel__note">icons.json: hive's ids to the 39 files. Hover an icon for its key.</span></div><div class="panel__body">
        ${map}
      </div></section>`;
}

function sheetView() {
  const states = ["needs-you", "working", "stopped", "versions", "done"];
  const sw = (label, v) => `<span class="swatch"><i style="--c:var(${v})"></i>${label}</span>`;
  const sample = (title, state, lane) => ({ id: "x", project: "flux", lane, title, state });
  return `<main class="page" style="display:flex;flex-direction:column;gap:var(--sp-4)">
    <div class="view-head"><h1 class="view-title">Components</h1><span class="view-note">The shared pieces in the Instrument look, with the line icons. Switch the theme and Icons below.</span></div>
    <div class="sheet">
      ${iconSheet()}
      <section class="panel"><div class="panel__head"><h2 class="panel__title">Status pills</h2></div><div class="panel__body">
        <div class="row">${states.map((s) => pill(s)).join("")}</div>
        <div class="row">${states.map((s) => pill(s, { size: "sm" })).join("")}</div>
        <div class="row">${states.map((s) => pill(s, { markOnly: true })).join("")}<span class="reason">Compact: the mark alone</span></div>
      </div></section>
      <section class="panel"><div class="panel__head"><h2 class="panel__title">Buttons</h2></div><div class="panel__body">
        <div class="row">${btn("Sign off", { primary: true, act: "signoff" })}${btn("Review", { act: "review" })}${btn("Chat about this", { ghost: true })}${btn("Delete card", { danger: true, act: "delete" })}</div>
        <div class="row">${btn("By lane", { compact: true, pressed: true })}${btn("Disabled", { compact: true, disabled: true })}${btn("Primary", { compact: true, primary: true, disabled: true })}</div>
        <div class="row">${btn(`${icon("badges.needs-you")}Chat`, { size: "sm", extra: "data-asks" })}${btn('Ideas <span class="n">3</span>', { size: "sm" })}${btn("Start", { size: "sm", primary: true, act: "start" })}<button type="button" class="icon-btn" aria-label="Menu">${ICON.menu}</button><button type="button" class="icon-btn" aria-label="Menu" data-warning>${ICON.menu}</button></div>
      </div></section>
      <section class="panel"><div class="panel__head"><h2 class="panel__title">Controls</h2></div><div class="panel__body">
        <div class="row"><div class="seg"><button type="button" class="seg__btn" aria-pressed="true">By lane</button><button type="button" class="seg__btn" aria-pressed="false">By project</button></div>
        <label class="switch"><input type="checkbox" checked /><span class="switch__track"></span>On</label><label class="switch"><input type="checkbox" /><span class="switch__track"></span>Off</label></div>
        <label class="field">Project path<input class="input" placeholder="A repo's top folder" /></label>
        <div class="row"><span class="chip">opus</span><span class="chip">:5213</span><span class="chip" data-tone="accent">Recommended</span></div>
        <div class="row"><span class="usage__k">Normal</span><span class="meter"><i style="width:34%"></i></span><span class="usage__k">Warning</span><span class="meter" data-severity="warning"><i style="width:71%"></i></span><span class="usage__k">Critical</span><span class="meter" data-severity="critical"><i style="width:92%"></i></span></div>
        <div class="row" style="flex-wrap:nowrap"><span class="usage__k">Lane strip</span>${strip("check")}</div>
        <div class="errline"><span class="errline__text">The turn failed: the session ended without a report.</span>${btn("Retry", { compact: true, act: "retry" })}${btn("Move on", { compact: true, act: "move-on" })}${btn("Back to Spec", { compact: true, act: "back-to-spec" })}</div>
      </div></section>
      <section class="panel"><div class="panel__head"><h2 class="panel__title">Card tiles</h2></div><div class="panel__body">
        <div class="ppanel__cards">
          ${tile(sample("Adjustable printer font size", "needs-you", "spec"), { showLane: true })}
          ${tile(sample("Faster label preview", "working", "build"), { showLane: true })}
          ${tile(sample("Webhook retries", "stopped", "build"), { showLane: true })}
          ${tile(sample("Onboarding checklist", "versions", "mockup"), { showLane: true })}
          ${tile(sample("Printer status in the menu bar", null, "ideas"))}
          ${tile(sample("Markdown tables", "done", "done"))}
          ${tile(sample("Retry failed print jobs", "working", "ship"), { compact: true })}
          ${tile(sample("Per-printer paper presets", "needs-you", "refine"), { compact: true })}
        </div>
      </div></section>
      <section class="panel"><div class="panel__head"><h2 class="panel__title">Menus</h2><span class="panel__note">The header's ☰ and the card's ☰</span></div><div class="panel__body" style="min-height:200px">
        <div class="row" style="align-items:flex-start">
          <div class="menu-wrap">${headerMenu(' style="position:static"')}</div>
          <div class="menu-wrap">${cardMenu(' style="position:static;min-width:200px"')}</div>
        </div>
      </div></section>
      <section class="panel"><div class="panel__head"><h2 class="panel__title">Colours</h2></div><div class="panel__body">
        <div class="swatches">${sw("plane", "--plane")}${sw("surface-1", "--surface-1")}${sw("surface-2", "--surface-2")}${sw("surface-3", "--surface-3")}${sw("ink", "--ink")}${sw("ink-2", "--ink-2")}${sw("ink-muted", "--ink-muted")}${sw("accent", "--accent")}</div>
        <div class="swatches">${sw("working", "--st-working")}${sw("needs you", "--st-needs-you")}${sw("stopped", "--st-stopped")}${sw("versions", "--st-versions")}</div>
        <div class="swatches">${["blue", "orange", "green", "purple", "pink", "teal", "amber", "slate"].map((c) => sw(c, `--color-project-${c}`)).join("")}</div>
      </div></section>
      <section class="panel"><div class="panel__head"><h2 class="panel__title">Hive's tokens, Instrument's values</h2></div><div class="panel__body">
        <table class="tokens">
          <thead><tr><th>Hive token</th><th>Instrument</th><th>Light</th><th>Dark</th></tr></thead>
          <tbody>
            <tr><td>--color-page</td><td>plane</td><td>#eef1f5</td><td>#0b0e14</td></tr>
            <tr><td>--color-surface</td><td>surface-1</td><td>#ffffff</td><td>#141922</td></tr>
            <tr><td>--color-surface-muted</td><td>surface-2</td><td>#f1f3f7</td><td>#1b212c</td></tr>
            <tr><td>--color-selected-bg</td><td>surface-3</td><td>#e4e8ee</td><td>#232b39</td></tr>
            <tr><td>--color-surface-hands-off</td><td>group wash</td><td>2.5% ink</td><td>2.2% white</td></tr>
            <tr><td>--color-text</td><td>ink</td><td>#141922</td><td>#e8ecf3</td></tr>
            <tr><td>--color-text-secondary</td><td>ink-2</td><td>#454d5d</td><td>#a7b0c0</td></tr>
            <tr><td>--color-text-muted, -subtle</td><td>ink-muted</td><td>#5f6879</td><td>#8892a5</td></tr>
            <tr><td>--color-link, -primary-bg, -accent, -focus</td><td>accent</td><td>#2364c8</td><td>#3987e5</td></tr>
            <tr><td>--color-working-*</td><td>running</td><td>#178a4e</td><td>#33c17a</td></tr>
            <tr><td>--color-needs-you-*</td><td>waiting</td><td>#a86f00</td><td>#f5b120</td></tr>
            <tr><td>--color-stopped-*</td><td>error</td><td>#d03b3b</td><td>#e2564f</td></tr>
            <tr><td>--color-versions-*</td><td>paused</td><td>#5b4cc7</td><td>#8b7bff</td></tr>
            <tr><td>--color-done-*</td><td>ended</td><td>#7a8598</td><td>#566173</td></tr>
            <tr><td>--font-ui / --font-mono</td><td>system</td><td colspan="2">Segoe UI Variable / Cascadia Mono</td></tr>
            <tr><td>--text-xs … --text-3xl</td><td>fs-1 … fs-4</td><td colspan="2">11 · 13 · 16 · 20</td></tr>
            <tr><td>--radius-sm / md / lg</td><td>r-1 … r-3</td><td colspan="2">2 · 6 · 10</td></tr>
          </tbody>
        </table>
      </div></section>
    </div>
  </main>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Render and controls

function seg(id, key, options, onPick) {
  $(id).innerHTML = options
    .map(([value, label]) => `<button type="button" data-v="${value}" aria-pressed="${S[key] === value}">${label}</button>`)
    .join("");
  $(id).onclick = (e) => {
    const b = e.target.closest("button[data-v]");
    if (b) (onPick ?? ((v) => go({ [key]: v })))(b.dataset.v);
  };
}

function render() {
  const root = document.documentElement;
  root.dataset.theme = S.theme;
  root.dataset.icons = S.icons;
  header();
  const view = { home: homeView, board: boardView, card: cardView, sheet: sheetView }[S.page] ?? homeView;
  $("view").innerHTML = view();
  seg("mock-page", "page", [["home", "Home"], ["board", "Board"], ["card", "Card"], ["sheet", "Components"]]);
  seg("mock-lane", "lane", [["spec", "Spec"], ["build", "Build"], ["tryit", "Try it"]], (v) => go({ lane: v, page: "card" }));
  seg("mock-theme", "theme", [["light", "Light"], ["dark", "Dark"]]);
  seg("mock-icons", "icons", [["on", "On"], ["off", "Off: the restyle as it is"]]);
}

let toastTimer;
function toast(text) {
  const t = $("mock-toast");
  t.textContent = text;
  t.dataset.show = "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => delete t.dataset.show, 1800);
}

document.addEventListener("click", (e) => {
  const goEl = e.target.closest("[data-go]");
  if (goEl) {
    e.preventDefault();
    go({ page: goEl.dataset.go, menu: false, filter: false });
    return;
  }
  const open = e.target.closest("[data-open]");
  if (open && !e.target.closest("button")) {
    e.preventDefault();
    go({ page: "card", menu: false });
    return;
  }
  if (e.target.closest("#menu-toggle")) {
    S.menu = !S.menu;
    S.filter = false;
    render();
    return;
  }
  if (e.target.closest("#card-menu-toggle")) {
    S.cardMenu = !S.cardMenu;
    render();
    return;
  }
  if (e.target.closest("#filter-toggle")) {
    S.filter = !S.filter;
    S.menu = false;
    render();
    return;
  }
  const layout = e.target.closest("[data-layout]");
  if (layout) {
    go({ layout: layout.dataset.layout });
    return;
  }
  const landed = e.target.closest("[data-landed]");
  if (landed) {
    S.landedOpen[landed.dataset.landed] = !S.landedOpen[landed.dataset.landed];
    render();
    return;
  }
  const option = e.target.closest("[data-option]");
  if (option) {
    S.picked = S.picked === option.dataset.option ? null : option.dataset.option;
    render();
    return;
  }
  const action = e.target.closest("[data-action]");
  if (action) {
    toast(`Mockup: "${action.textContent.trim()}" isn't wired up here.`);
    return;
  }
  const inert = e.target.closest("[data-inert], a[href='#']");
  if (inert) {
    e.preventDefault();
    if (!e.target.closest(".menu-wrap")) {
      S.menu = false;
      S.filter = false;
    }
    return;
  }
  if ((S.menu || S.filter || S.cardMenu) && !e.target.closest(".menu")) {
    S.menu = false;
    S.filter = false;
    S.cardMenu = false;
    render();
  }
});

document.addEventListener("change", (e) => {
  if (e.target.id === "compact") go({ compact: e.target.checked });
});

window.addEventListener("hashchange", () => {
  readHash();
  render();
});

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => S.page === "board" && S.layout === "project" && render(), 150);
});

readHash();
render();
