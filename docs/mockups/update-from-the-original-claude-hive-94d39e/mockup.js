// Martin's 18 commits (upstream/main), drawn in the fork's Instrument look with the line icons. Nothing here is part of
// the app; the cards are made-up examples. One page, its views switched by the address's #, so a reload keeps them:
//   #/home #/empty #/board #/card #/history #/chat #/projects #/settings
//   with ?theme=&lane=&status=&limit=&visit=
// The base (header, tiles, Home, Board, card page) is the Line icons card's mockup, which is the restyle's with icons.

// ---------------------------------------------------------------------------------------------------------------
// Icons. The set's 39, plus the few Martin's screens need that the set lacks, drawn on the same 24 grid, stroke 2.

const line = (d) => d.map((p) => `<path d="${p}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
Object.assign(ICON_FILES, {
  history: line(["M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5", "M12 7v5l4 2"]),
  "arrow-up": line(["m5 12 7-7 7 7", "M12 19V5"]),
  "arrow-down": line(["M12 5v14", "m19 12-7 7-7-7"]),
  "arrow-left": line(["m12 19-7-7 7-7", "M19 12H5"]),
  hourglass: line(["M5 22h14", "M5 2h14", "M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22", "M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"]),
  "book-open": line(["M12 7v14", "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"]),
  link: line(["M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71", "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"]),
  "chevron-left": line(["m15 18-6-6 6-6"]),
  "chevron-right": line(["m9 18 6-6-6-6"]),
  "list-plus": line(["M11 12H3", "M16 6H3", "M16 18H3", "M18 9v6", "M21 12h-6"]),
});
Object.assign(ICON_MAP.navigation, { history: "history", rulebook: "book-open" });
Object.assign(ICON_MAP.badges, { "limit-wait": "hourglass", "waits-for": "link" });

function ico(file, cls = "") {
  return `<svg class="ico${cls ? ` ${cls}` : ""}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON_FILES[file]}</svg>`;
}
function icon(key, cls) {
  const [group, id] = key.split(".");
  return ico(ICON_MAP[group][id], cls);
}
const BADGE_ICON = { "needs-you": "badges.needs-you", working: "badges.working", versions: "badges.versions", stopped: "badges.stopped", done: "lanes.done" };

// ---------------------------------------------------------------------------------------------------------------
// Data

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
const PILL = { "needs-you": "Needs you", working: "Working", versions: "Versions to compare", stopped: "Stopped", done: "Done" };

const PROJECTS = [
  { id: "hive", name: "claude-hive", color: "blue", path: "~/ClaudeCode/claude-hive" },
  { id: "flux", name: "flux", color: "orange", path: "~/ClaudeCode/flux", asking: true },
  { id: "atlas", name: "atlas-api", color: "green", path: "~/ClaudeCode/atlas-api" },
  { id: "notes", name: "notes-app", color: "purple", path: "~/ClaudeCode/notes-app" },
];

// [project, lane, title, state, extra]
const CARDS = [
  ["hive", "ideas", "Bring in Martin's next commits", null, { waitsFor: { title: "Restyle hive in the Instrument look", lane: "build" } }],
  ["hive", "ideas", "Lane colours on the board", null, { waitsFor: { title: "Line icons across the board", lane: "done" } }],
  ["hive", "ideas", "Search Done cards by commit"],
  ["hive", "build", "Restyle hive in the Instrument look", "working"],
  ["hive", "spec", "Archive sessions at Done", "working"],
  ["hive", "done", "Line icons across the board", "done"],
  ["hive", "done", "Tokens page", "done"],
  ["flux", "ideas", "Printer status in the menu bar"],
  ["flux", "refine", "Per-printer paper presets", "needs-you"],
  ["flux", "plan", "Faster label preview", "working", { limit: true }],
  ["flux", "tryit", "Adjustable printer font size", "needs-you"],
  ["flux", "ship", "Retry failed print jobs", "working", { queued: "Queued · 2nd" }],
  ["atlas", "ideas", "Audit log export"],
  ["atlas", "mockup", "Onboarding checklist", "versions"],
  ["atlas", "build", "Webhook retries", "stopped"],
  ["atlas", "check", "Rate limits per key", "working", { limit: true }],
  ["atlas", "done", "API keys page", "done"],
  ["notes", "spec", "Offline sync", "needs-you"],
  ["notes", "check", "Tag colors", "needs-you"],
  ["notes", "done", "Markdown tables", "done"],
].map(([project, lane, title, state, extra], i) => ({ id: `c${i}`, project, lane, title, state: state ?? null, ...(extra ?? {}) }));

const S = {
  page: "home",
  lane: "spec",
  theme: "dark",
  status: "waiting",
  limit: "0",
  visit: "v8",
  layout: "lane",
  compact: false,
  animate: true,
  menu: false,
  filter: false,
  cardMenu: false,
  newIdea: false,
  waitsPick: "",
  asking: null,
  picked: {},
  rbEdit: false,
  phases: null,
  phaseWaits: "",
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const project = (id) => PROJECTS.find((p) => p.id === id);
const cardsOf = (pid, lane) => CARDS.filter((c) => c.project === pid && (!lane || c.lane === lane));
const inProgress = (c) => c.lane !== "ideas" && c.lane !== "done";
const limitHit = () => S.limit === "1";
const NEW = (what = "new") => `<span class="newmark" title="Added by Martin's commits">${what}</span>`;
const RESETS = `resets&nbsp;<span class="t">15:50</span>`;

// ---------------------------------------------------------------------------------------------------------------
// The address

const PAGES = ["home", "empty", "board", "card", "history", "chat", "projects", "settings"];

function readHash() {
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  if (PAGES.includes(path)) S.page = path;
  const q = new URLSearchParams(query ?? "");
  for (const key of ["lane", "theme", "status", "limit", "visit", "layout"]) if (q.get(key)) S[key] = q.get(key);
}

function go(changes) {
  Object.assign(S, changes);
  const q = new URLSearchParams({ theme: S.theme, lane: S.lane, status: S.status, limit: S.limit, visit: S.visit });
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
  if (markOnly) return `<span class="pill" data-tone="${state}" data-mark-only role="img" aria-label="${esc(word)}" title="${esc(word)}">${mark}</span>`;
  return `<span class="pill" data-tone="${state}"${size ? ` data-size="${size}"` : ""}>${mark}${esc(word)}</span>`;
}

function strip(lane) {
  const at = laneIndex(lane);
  return `<ol class="strip" aria-hidden="true">${LANES.map((_, i) => `<li data-s="${i < at ? "past" : i === at ? "current" : "future"}"></li>`).join("")}</ol>`;
}

const actIcon = (id) => (ICON_MAP.laneActions[id] ? `laneActions.${id}` : ICON_MAP.cardControls[id] ? `cardControls.${id}` : null);

function btn(label, { primary, compact, size, disabled, ghost, danger, pressed, act, ic, title, extra = "" } = {}) {
  const name = label.replace(/<[^>]+>/g, "");
  const key = act ? actIcon(act) : null;
  if (key) label = `${icon(key)}${label}`;
  else if (ic) label = `${ico(ic)}${label}`;
  const attrs = [
    'type="button" class="btn"',
    primary ? 'data-variant="primary"' : ghost ? 'data-variant="ghost"' : danger ? 'data-variant="danger"' : "",
    compact ? "data-compact" : "",
    size ? `data-size="${size}"` : "",
    disabled ? "disabled" : "",
    pressed != null ? `aria-pressed="${pressed}"` : "",
    title ? `title="${esc(title)}"` : "",
    `data-action="${esc(name)}"`,
    extra,
  ].filter(Boolean);
  return `<button ${attrs.join(" ")}>${label}</button>`;
}

/** "Waits for <title> [Build]", or "✓ <title> is on main", as Martin's WaitsForLine, with the line icons. */
function waitsLine(w) {
  if (w.lane === "done") {
    return `<p class="waits" data-ready>${icon("lanes.done")}<span><span class="waits__link">${esc(w.title)}</span> is on main</span></p>`;
  }
  return `<p class="waits">${icon("badges.waits-for")}<span>Waits for <span class="waits__link">${esc(w.title)}</span> <span class="chip" data-words>${icon(`lanes.${w.lane}`)}${LANE_NAME[w.lane]}</span></span></p>`;
}

/** "Waiting for the limit · resets 15:50" on a tile, mini tile and chat, while the plan's limit holds. */
const limitLine = (c) => (limitHit() && c.limit ? `<p class="waitline">${icon("badges.limit-wait")}<span>Waiting for the limit · ${RESETS}</span></p>` : "");

function tile(c, { compact = false, showLane = false } = {}) {
  const p = project(c.project);
  let meta = "";
  if (c.lane === "ideas") {
    const waits = c.waitsFor && c.waitsFor.lane !== "done";
    meta = btn("Start", { primary: true, size: "sm", act: "start", disabled: waits, title: waits ? `Start waits until “${c.waitsFor.title}” is on main.` : undefined });
  } else if (c.state && c.state !== "done") {
    meta = pill(c.state, { size: compact ? undefined : "sm", markOnly: compact });
  }
  if (c.queued) meta += `<span class="queued">${esc(c.queued)}</span>`;
  const lane = showLane ? `<div class="tile__lane"><span class="tile__lane-name">${LANE_NAME[c.lane]}</span>${strip(c.lane)}</div>` : "";
  const waits = c.lane === "ideas" && c.waitsFor && !compact ? waitsLine(c.waitsFor) : "";
  return `<a href="#" class="tile" data-open="${c.id}" data-project-color="${p.color}"${c.state ? ` data-state="${c.state}"` : ""}${compact ? " data-compact" : ""}>
    <span class="tile__title">${esc(c.title)}</span>${lane}${waits}${meta ? `<span class="tile__meta">${meta}</span>` : ""}${limitLine(c)}
  </a>`;
}

const ICON = {
  menu: ico("menu"),
  caret: `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5"/></svg>`,
  out: `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h-3v9h9v-3M9.5 2.5h4v4M13.5 2.5 7.5 8.5"/></svg>`,
};

const HIVE_CELLS = [
  "16.00,2.63 22.06,6.13 22.06,13.13 16.00,16.63 9.94,13.13 9.94,6.13",
  "8.64,15.38 14.70,18.88 14.70,25.88 8.64,29.38 2.58,25.88 2.58,18.88",
  "23.36,15.38 29.42,18.88 29.42,25.88 23.36,29.38 17.30,25.88 17.30,18.88",
];

/** The activity line: the hive's mark lighting cell by cell and a band over the words; a wait stands still. */
function activityLine(text, { stop = true } = {}) {
  if (limitHit()) {
    return `<p class="activity" data-wait>${icon("badges.limit-wait")}<span>Waiting for the limit · ${RESETS}</span></p>`;
  }
  const logo = `<svg class="activity__logo" viewBox="0 0 32 32" aria-hidden="true">${HIVE_CELLS.map((pts, i) =>
    `<polygon class="${["c-top", "c-left", "c-right"][i]}" points="${pts}" stroke-width="1.5" stroke-linejoin="round"/>`).join("")}</svg>`;
  return `<p class="activity" data-working>${logo}<span class="activity__words">${esc(text)}</span>${stop ? btn("Stop", { compact: true, act: "stop" }) : ""}</p>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Header

function menuItem(nav, name, note, { warning, fig, danger, action, goTo, isNew } = {}) {
  const target = goTo ? ` data-go="${goTo}"` : action ? ` data-action="${esc(action)}"` : " data-inert";
  return `<li><a href="#" class="menu__item"${target}${warning ? " data-warning" : ""}${danger ? ' data-variant="danger"' : ""}>
    ${icon(nav)}<span class="menu__name">${name}${fig ? `<span class="menu__fig">${fig}</span>` : ""}${isNew ? ` ${NEW()}` : ""}</span>${note ? `<span class="menu__note">${note}</span>` : ""}
  </a></li>`;
}

function headerMenu() {
  return `<ul class="menu" role="menu">
    ${menuItem("navigation.projects", "Projects", "Colors, rulebooks, trust and removing a project", { goTo: "projects" })}
    ${menuItem("navigation.role-prompts", "Role prompts", "What each lane's sessions are told")}
    ${menuItem("navigation.settings", "Settings", "Theme and notifications", { goTo: "settings" })}
  </ul>`;
}

function cardMenu() {
  return `<ul class="menu" role="menu" style="min-width:250px">
    ${menuItem("navigation.history", "History", "Every lane it's been in, with times", { goTo: "history", isNew: true })}
    ${menuItem("navigation.sessions", "Sessions", "", { fig: "9" })}
    ${menuItem("navigation.tokens", "Tokens", "", { fig: "$6.42" })}
    <li class="menu__sep" role="separator"></li>
    ${menuItem("cardControls.delete", "Delete card", "", { danger: true, action: "Delete card" })}
  </ul>`;
}

function usageMeter() {
  if (limitHit()) {
    const title = "5-hour limit hit · resets 15:50\n2 cards wait for it. Cards carry on by themselves then, or as soon as a usage read shows the limit has lifted.\nUsage is read every minute while cards wait.";
    return `<span class="limit">
      <a href="#" class="limit__line" data-inert title="${esc(title)}">${icon("navigation.usage")}<span><b>5-hour limit hit</b> · 2 cards wait · ${RESETS}</span></a>
      ${btn("Retry all", { compact: true, act: "retry", title: "Start every waiting card's turn now, for example after you switch account. A card that hits the limit again waits again." })}
    </span>`;
  }
  return `<a href="#" class="usage" data-inert aria-label="Usage: session 34% used, week 71% used">
    ${icon("navigation.usage")}
    <span class="usage__w"><span class="usage__k">Session</span><span class="meter"><i style="width:34%"></i></span><span class="usage__v">34%</span><span class="usage__reset">2h 10m</span></span>
    <span class="usage__w" data-severity="warning"><span class="usage__k">Week</span><span class="meter"><i style="width:71%"></i></span><span class="usage__v">71%</span><span class="usage__reset">3d 4h</span></span>
  </a>`;
}

function header() {
  const waiting = S.page === "empty" ? 0 : 5;
  const clear = S.page === "empty" && S.animate;
  const filter = S.filter
    ? `<div class="menu" role="dialog" aria-label="Projects" style="left:0;right:auto">
        <div class="menu__label">Projects shown</div>
        ${PROJECTS.map((p) => `<label class="menu__row" data-project-color="${p.color}"><input type="checkbox" checked /><span class="dot"></span>${esc(p.name)}</label>`).join("")}
        <div class="menu__sep"></div>
        <label class="menu__row"><input type="checkbox" checked />All projects</label>
      </div>`
    : "";
  const tb = $("topbar");
  if (clear) tb.setAttribute("data-clear", "");
  else tb.removeAttribute("data-clear");
  tb.innerHTML = `
    <a href="#" class="brand" data-go="board">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <polygon class="mark-accent" points="${HIVE_CELLS[0]}" stroke-width="1.5" stroke-linejoin="round" />
        <polygon class="mark-cell" points="${HIVE_CELLS[1]}" stroke-width="1.5" stroke-linejoin="round" />
        <polygon class="mark-cell" points="${HIVE_CELLS[2]}" stroke-width="1.5" stroke-linejoin="round" />
      </svg>
      Claude Hive
    </a>
    <nav class="nav" aria-label="Main">
      <a href="#" class="nav__tab" data-go="home"${S.page === "home" || S.page === "empty" ? ' aria-current="page"' : ""}>Home${waiting ? ` <span class="count" aria-label="${waiting} waiting">${waiting}</span>` : ""}</a>
      <a href="#" class="nav__tab" data-go="board"${S.page === "board" ? ' aria-current="page"' : ""}>Board</a>
    </nav>
    <div class="menu-wrap">
      <button type="button" class="btn" data-compact id="filter-toggle" aria-expanded="${S.filter}">${icon("navigation.projects-filter")}All projects ${ICON.caret}</button>
      ${filter}
    </div>
    <div class="topbar__right">
      ${usageMeter()}
      <div class="menu-wrap">
        <button type="button" class="btn" data-variant="primary" data-compact id="newidea-toggle" aria-expanded="${S.newIdea}">${icon("navigation.new-idea")}New idea</button>
        ${S.newIdea ? newIdeaForm() : ""}
      </div>
      <div class="menu-wrap">
        <button type="button" class="icon-btn" id="menu-toggle" aria-label="Menu" aria-expanded="${S.menu}">${ICON.menu}</button>
        ${S.menu ? headerMenu() : ""}
      </div>
      <span class="ver">v0.1.0-112-g2fa3303</span>
    </div>`;
}

// ---------------------------------------------------------------------------------------------------------------
// New idea (5c166ef Add & start, 098ec62 Waits for)

const WAIT_OPTIONS = [
  ["spec", "Archive sessions at Done"],
  ["build", "Restyle hive in the Instrument look"],
  ["done", "Line icons across the board"],
];

function waitsPicker(value, { note = true, id = "waits-pick" } = {}) {
  const groups = ["spec", "build", "done"].map((lane) => `<optgroup label="${LANE_NAME[lane]}">${WAIT_OPTIONS.filter(([l]) => l === lane)
    .map(([, t]) => `<option${value === t ? " selected" : ""}>${esc(t)}</option>`).join("")}</optgroup>`).join("");
  const picked = WAIT_OPTIONS.find(([, t]) => t === value);
  let line = "Pick a card this idea builds on, and Start waits until it's on main.";
  if (picked && picked[0] !== "done") line = `Start waits until “${picked[1]}” is on main. It's in ${LANE_NAME[picked[0]]} now.`;
  else if (picked) line = `${icon("lanes.done")} ${esc(picked[1])} is on main`;
  return `<label class="field">Waits for
      <select id="${id}"><option value=""${value ? "" : " selected"}>Nothing</option>${groups}</select>
    </label>${note ? `<p class="field__note">${line}</p>` : ""}`;
}

function newIdeaForm() {
  const pick = S.waitsPick;
  return `<form class="popover" aria-label="New idea" onsubmit="return false">
    <label class="field">Project<select><option>Choose a project</option>${PROJECTS.map((p) => `<option${p.id === "hive" ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
    <label class="field">Title<input class="input" value="Bring in Martin's next commits" /></label>
    <label class="field">Idea<textarea class="input" rows="3" placeholder="Two sentences is enough.">Martin pushes more fixes after this update. Take them in the same way, in the fork's look.</textarea></label>
    ${waitsPicker(pick)}
    <div class="form-actions">
      ${btn("Add", { compact: true, primary: true })}
      ${btn("Add &amp; start", { compact: true, act: "start", disabled: !!pick })}
      ${btn("Close", { compact: true, extra: 'data-close-newidea' })}
    </div>
    ${pick ? `<p class="field__note">Add &amp; start is greyed until then.</p>` : ""}
  </form>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Home

function projectHeading(p) {
  const ideas = cardsOf(p.id, "ideas").length;
  return `<div class="pproj__head">
    <h3 class="pproj__name" data-project-color="${p.color}"><span class="dot"></span>${esc(p.name)}</h3>
    <a href="#" class="btn" data-size="sm" data-go="chat"${p.asking ? ' data-asks aria-label="Chat, a question waits"' : ""}>${p.asking ? icon("badges.needs-you") : ""}Chat</a>
    <a href="#" class="btn" data-size="sm" data-inert>Ideas${ideas ? ` <span class="n">${ideas}</span>` : ""}</a>
  </div>`;
}

function miniTile(c) {
  const p = project(c.project);
  return `<a href="#" class="tile mini" data-open="${c.id}" data-project-color="${p.color}" data-state="${c.state}">
    <span class="tile__title">${esc(c.title)}</span>
    <span class="tile__meta"><span class="tile__lane-name">${LANE_NAME[c.lane]}</span>${strip(c.lane)}${pill(c.state, { size: "sm" })}</span>
    ${limitLine(c)}
  </a>`;
}

function progressColumn() {
  const going = CARDS.filter(inProgress);
  const sections = PROJECTS.map((p) => {
    const cards = going.filter((c) => c.project === p.id).sort((a, b) => laneIndex(a.lane) - laneIndex(b.lane));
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

/** Martin's ConfirmRow: the action's own label confirms, Cancel (or Esc) closes it. */
function confirmRow(who, action, act) {
  const what = S.status === "waiting" ? `: ${WAITING_FOR[who]}` : ".";
  return `<div class="confirm" role="group" aria-label="Confirm ${esc(action)}">
    <p class="confirm__line">${icon("badges.needs-you")}<span>The ${who} is waiting for your reply${esc(what)}</span></p>
    <div class="confirm__actions">${btn(action, { compact: true, primary: true, act, extra: "data-confirm" })}${btn("Cancel", { compact: true, extra: "data-cancel" })}</div>
  </div>`;
}

const WAITING_FOR = {
  "product owner": "whether presets follow the printer or the paper roll",
  "spec writer": "whether new printers copy their size",
};

function entry({ key, pid, state = "needs-you", tag, title, ago, body = "", actions, link, open, after = "" }) {
  const p = project(pid);
  return `<article class="panel railed entry" data-state="${state}" data-entry="${key ?? ""}">
    <div class="entry__head">
      <div class="entry__titles">
        <a href="#" class="entry__title" data-open="${open ?? ""}">${esc(title)}</a>
        <span class="entry__meta" data-project-color="${p.color}"><span class="dot"></span>${esc(p.name)}<span class="sep"></span><span>${ago}</span></span>
      </div>
      ${pill(state, { text: tag })}
    </div>
    ${body}
    <div class="entry__actions">${actions.join("")}${btn(link, { compact: true })}</div>
    ${after}
  </article>`;
}

/** A question. The spec keeper's recommended option carries " (Recommended)" in its words, with no outline or tag
 * (720153a). Typing your own words un-picks the options, and picking one empties the words (1eb0477). */
function question({ qid, who, q, options, inEntry = false, chatAbout = true }) {
  const picked = S.picked[qid] ?? null;
  const opts = options.map(([label, , rec]) => {
    const text = rec ? `${label} (Recommended)` : label;
    return `<button type="button" class="btn" data-compact data-option="${esc(label)}" data-q="${qid}" aria-pressed="${picked === label}">${esc(text)}</button>`;
  }).join("");
  return `<fieldset class="ask railed" data-qid="${qid}" style="margin:0">
    <legend class="vh">A question from the ${who}</legend>
    <p class="ask__q">${esc(q)}</p>
    <div class="ask__options">${opts}</div>
    <ul class="ask__desc" style="list-style:none">
      ${options.map(([label, desc]) => `<li><b>${esc(label)}:</b> ${esc(desc)}</li>`).join("")}
    </ul>
    <input class="input" data-own="${qid}" placeholder="Or answer in your own words" aria-label="Or answer in your own words" />
    <div class="sendrow">${btn("Send", { compact: true, primary: !inEntry, disabled: !picked, extra: `data-send="${qid}"` })}${chatAbout ? btn("Chat about this", { compact: true, ghost: true }) : ""}</div>
  </fieldset>`;
}

const KEEPER_Q = {
  qid: "keeper",
  who: "spec keeper",
  chatAbout: false,
  q: "The spec says a tag's colour comes from the project palette, and the build lets you pick any colour. Which should it be?",
  options: [
    ["Keep it as built", "the spec is changed to allow any colour, and the code stays", true],
    ["Change the code", "the developer limits the picker to the palette's eight colours"],
  ],
};

function wygSpec() {
  return `<section class="wyg" aria-label="What you get">
    <h3 class="wyg__label">What you get</h3>
    <ul>
      <li>Notes you write offline are kept on the device, and <strong>sync by themselves</strong> when the network is back.</li>
      <li>A note changed on two devices keeps both versions, side by side, until you pick one.</li>
      <li>The sync status shows in the sidebar: <code>Synced</code>, <code>Waiting for network</code> or <code>2 conflicts</code>.</li>
    </ul>
  </section>`;
}

function wygBrief() {
  return `<section class="wyg" aria-label="What done looks like">
    <h3 class="wyg__label">What done looks like</h3>
    <ul>
      <li>Each printer can hold a few paper presets: name, size and margins</li>
      <li>The print dialog offers the printer's presets, the last one used first</li>
      <li>Existing printers start with one preset made from today's settings</li>
    </ul>
  </section>`;
}

function homeView() {
  const ready = S.status === "ready";
  const refineGood = S.asking === "refine-good" && !ready ? confirmRow("product owner", "Good · on to Mockup", "good")
    : S.asking === "refine-skip" && !ready ? confirmRow("product owner", "Good · skip to Spec", "skip-mockup") : "";
  const entries = [
    entry({
      pid: "atlas", state: "stopped", tag: "Build · stuck", title: "Webhook retries", ago: "3 h ago", open: "c14",
      body: `<div class="errline"><span class="errline__text">The developer is blocked: the queue library has no retry hook, and the spec assumes one.</span></div>`,
      actions: [btn("Retry", { compact: true, act: "retry" }), btn("Back to Spec", { compact: true, act: "back-to-spec" })],
      link: "Open the card",
    }),
    entry({
      key: "refine", pid: "flux", tag: ready ? "Refine · ready" : "Refine · your turn", title: "Per-printer paper presets", ago: "2 h ago", open: "c8",
      body: `<p class="entry__line">${ready ? "Brief ready. Say Good, or reply to the product owner." : `Waiting for your reply: ${WAITING_FOR["product owner"]}`}</p>${wygBrief()}`,
      actions: [
        btn("Good · on to Mockup", { compact: true, primary: true, act: "good", extra: 'data-ask="refine-good"' }),
        btn("Good · skip to Spec", { compact: true, act: "skip-mockup", extra: 'data-ask="refine-skip"' }),
        btn("Park", { compact: true, act: "park" }),
      ],
      link: "Open the chat",
      after: refineGood,
    }),
    entry({
      pid: "notes", tag: "Check · question", title: "Tag colors", ago: "1 h ago", open: "c18",
      body: question({ ...KEEPER_Q, inEntry: true }),
      actions: [],
      link: "Open the card",
    }),
    entry({
      pid: "notes", tag: "Spec · ready", title: "Offline sync", ago: "40 min ago", open: "c17",
      body: `<p class="entry__line">Spec ready. Press Review, or reply to the spec writer.</p>${wygSpec()}`,
      actions: [btn("Review", { compact: true, act: "review" }), btn("Review &amp; sign off", { compact: true, act: "review-signoff" }), btn("Sign off", { compact: true, disabled: true, act: "signoff" })],
      link: "Open the chat",
    }),
    entry({
      pid: "hive", tag: "Ideas · ready", title: "Lane colours on the board", ago: "12 min ago", open: "c1",
      body: `<p class="entry__line">“Line icons across the board” is on main. Start it when you're ready.</p>
        <section class="wyg" aria-label="The idea"><h3 class="wyg__label">The idea</h3><p class="wyg__text">Give each lane column a faint tint of its own on the board, so you can tell Build from Check at a glance.
Only when the Line icons card is in, so the tints match the icons.</p></section>`,
      actions: [btn("Start", { compact: true, primary: true, act: "start" })],
      link: "Open the card",
    }),
  ];
  return `<main class="home">${progressColumn()}<section class="list" aria-label="Waiting for you">${entries.join("")}</section></main>`;
}

function emptyView() {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const going = CARDS.filter(inProgress);
  const sections = PROJECTS.map((p) => {
    const cards = going.filter((c) => c.project === p.id && c.state === "working").sort((a, b) => laneIndex(a.lane) - laneIndex(b.lane));
    const body = cards.length ? `<ul class="pproj__tiles">${cards.map((c) => `<li>${miniTile(c)}</li>`).join("")}</ul>` : `<p class="pproj__none">Nothing in progress.</p>`;
    return `<section class="pproj" aria-label="${esc(p.name)}">${projectHeading({ ...p, asking: false })}${body}</section>`;
  }).join("");
  return `<div class="home-wrap">
    ${S.animate ? `<div class="comb" id="comb" data-still="${still}"></div>` : ""}
    <main class="home" id="home-main">
      <aside class="progress"><div class="progress__head"><h2 class="progress__title">In progress</h2><span class="progress__count">${going.filter((c) => c.state === "working").length}</span></div>${sections}</aside>
      <section class="list" aria-label="Waiting for you"><p class="home__empty">Nothing is waiting for you. Everything is running on its own.</p></section>
    </main>
  </div>`;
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
    </div>
  </div>`;
  return `<main class="page board-page">${tools}${S.layout === "lane" ? byLane() : byProject()}</main>`;
}

function projHeading(p) {
  return `<div class="proj">
    <div class="proj__top">
      <h2 class="proj__name" data-project-color="${p.color}"><span class="dot"></span><span>${esc(p.name)}</span></h2>
      <a href="#" class="btn" data-size="sm" data-go="chat"${p.asking ? ' data-asks aria-label="Chat, a question waits"' : ""}>${p.asking ? icon("badges.needs-you") : ""}Chat</a>
    </div>
    <p class="proj__path">${esc(p.path)}</p>
  </div>`;
}

function byLane() {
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
      let inner = cardsOf(p.id, l.id).map((c) => tile(c)).join("");
      if (l.id === "ideas") inner += `<input class="input" data-size="sm" placeholder="Add an idea" aria-label="Add an idea to ${esc(p.name)}" />`;
      return `<div class="cell"${l.withYou ? "" : " data-hands-off"}>${inner}</div>`;
    }).join("");
    return `<div class="board__row">${projHeading(p)}${cells}</div>`;
  }).join("");
  return `<div class="board"><div class="board__grid">${bands}${head}${rows}</div></div>`;
}

function byProject() {
  const panels = PROJECTS.map((p) => {
    const going = cardsOf(p.id).filter(inProgress).sort((a, b) => laneIndex(a.lane) - laneIndex(b.lane));
    const ideas = cardsOf(p.id, "ideas");
    return `<section class="ppanel" aria-label="${esc(p.name)}">
      ${projHeading(p)}
      ${going.length ? `<div class="ppanel__cards">${going.map((c) => tile(c, { showLane: true })).join("")}</div>` : ""}
      <div class="ppanel__section">
        <h3 class="ppanel__label">Ideas</h3>
        <input class="input" data-size="sm" placeholder="Add an idea" aria-label="Add an idea to ${esc(p.name)}" />
        ${ideas.length ? `<div class="ppanel__cards">${ideas.map((c) => tile(c)).join("")}</div>` : ""}
      </div>
    </section>`;
  }).join("");
  return `<div class="panels" style="--n:2">${panels}</div>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Card page: "Adjustable printer font size" (flux), in Spec, Build or Check

function steps(lane) {
  const at = laneIndex(lane);
  return `<ol class="steps" aria-label="Lanes">${LANES.map((l, i) => {
    const ic = icon(`lanes.${l.id}`);
    const name = `<span class="step__name">${l.name}</span>`;
    if (i < at) return `<li class="step" data-s="past"><a href="#" data-inert>${ic}${name}</a></li>`;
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
        ${S.cardMenu ? cardMenu() : ""}
      </div>
    </div>
  </div>`;
}

function msg(from, label, text) {
  return `<div class="msg"${from === "you" ? ' data-from="you"' : ""}><span class="msg__label">${label}</span><div class="bubble"${from === "you" ? ' data-from="you"' : ""}>${text}</div></div>`;
}

function specLane() {
  const ready = S.status === "ready";
  const status = ready
    ? `<p class="lanebar__status" data-status="ready" role="status">${ico("circle-check")}Spec ready</p>`
    : `<p class="lanebar__status" data-status="waiting" role="status">${icon("badges.needs-you")}Waiting for your reply: ${esc(WAITING_FOR["spec writer"])}</p>`;
  const askable = (label, act, where) => btn(label, { compact: where === "bar", act, primary: act === "signoff" && where === "bar", disabled: act === "signoff", extra: ready ? "" : `data-ask="spec-${act}-${where}"` });
  const asked = (where) => {
    if (ready || !S.asking?.startsWith("spec-") || !S.asking.endsWith(`-${where}`)) return "";
    const act = S.asking.slice(5, -(where.length + 1));
    return confirmRow("spec writer", act === "review" ? "Review" : "Review &amp; sign off", act);
  };
  const chat = `<section class="panel chatpanel">
    <div class="panel__head"><h2 class="panel__title">Spec writer</h2></div>
    <div class="log">
      <p class="note"><b>Hive</b> Mockup kept in docs/mockups/printer-font-3f1a2c/. The spec writer started.</p>
      ${msg("them", "Spec writer", `I've read the brief, the mockup comments and the printer code. The spec is at <code>docs/specs/2026-11-29-adjustable-printer-font-size.md</code>.`)}
      ${msg("you", "You", "Looks right. Keep the max at 24 like I wrote on the mockup, and the field should say pt.")}
      ${msg("them", "Spec writer", ready
        ? `Done: the field reads "Font size (pt)", 6 to 24, and How to verify checks both ends. I think the spec is ready for the review.`
        : `Done: the field reads "Font size (pt)", 6 to 24. One thing before How to verify: should a printer you add later get 12 pt, or copy the size of the printer it's made from?`)}
    </div>
    <div class="reply">
      <label class="reply__label" for="reply">Your reply</label>
      <textarea id="reply" class="input" rows="3"></textarea>
      <div class="sendrow">
        ${btn("Send", { primary: true, disabled: true })}
        ${askable("Review", "review", "send")}${askable("Review &amp; sign off", "review-signoff", "send")}${askable("Sign off", "signoff", "send")}
      </div>
      ${asked("send")}
      <p class="reason">Sign off: Run the review first</p>
    </div>
  </section>`;
  const right = `<div class="rightcol" data-fixed>
    <div class="lanebar">
      <div class="lanebar__row">
        <div class="lanebar__states">${status}<span class="lanebar__state" data-review="none">No review yet</span></div>
        ${askable("Review", "review", "bar")}${askable("Review &amp; sign off", "review-signoff", "bar")}${askable("Sign off", "signoff", "bar")}
      </div>
      ${asked("bar")}
      <p class="reason">Run the review first</p>
    </div>
    <section class="panel specpanel">
      <div class="panel__head"><h2 class="panel__title">Spec</h2></div>
      <div class="panel__body">
        <div class="md">
          <h1>Adjustable printer font size</h1>
          <h2>Outcome</h2>
          <p><strong>What you get:</strong></p>
          <ul>
            <li>Each printer has its own font size, set in printer settings, from 6 to 24 pt.</li>
            <li>Labels print at their printer's size.</li>
            <li>A size outside 6–24 can't be saved; the field shows the limits and keeps the old value.</li>
          </ul>
          <p><strong>How to verify:</strong></p>
          <ul>
            <li>Set 18 pt on one printer and print a test label on it and on another.</li>
            <li>Type 0 and 30: the field shows the limits and keeps the old value.</li>
          </ul>
          <h2>Key decisions</h2>
          <table>
            <thead><tr><th>Decision</th><th>Why</th></tr></thead>
            <tbody>
              <tr><td>Per printer, not global (new)</td><td>Printers differ: a 62 mm roll needs a smaller size than A4.</td></tr>
              <tr><td>Field in printer settings</td><td>You picked version B in Mockup.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  </div>`;
  return { state: "needs-you", html: chat + right };
}

function checklist() {
  const MARK = { done: [ico("check"), "Done"], doing: [icon("badges.working"), "In progress"], todo: [`<span class="ico ring" aria-hidden="true"></span>`, "Waiting"] };
  const row = (s, text) => `<li data-s="${s}">${MARK[s][0]}<span class="vh">${MARK[s][1]}: </span>${text}</li>`;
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
      ${msg("them", "Developer", "Both fixed. 48 tests pass, including two new ones for 0 and 30. Running the full suite and the type check now.")}
      <p class="tool"><b>Bash</b><span>npm test &amp;&amp; npm run typecheck</span></p>
      ${activityLine("Running npm test && npm run typecheck")}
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
    <section class="panel"><div class="panel__head"><h2 class="panel__title">Checklist</h2></div><div class="panel__body">${checklist()}</div></section>
  </div>`;
  return { state: "working", html: chat + right };
}

function checkLane() {
  const chat = `<section class="panel chatpanel">
    <div class="panel__head"><h2 class="panel__title">Reviewer</h2></div>
    <div class="log">
      <p class="note"><b>Hive</b> Check round 2 started: a new reviewer and tester.</p>
      ${msg("them", "Reviewer", "Round 2: both of round 1's bugs are fixed, and I found no new ones. One difference from the spec goes to the spec keeper: the size field accepts half points (12.5), and the spec says whole points.")}
      <p class="note"><b>Hive</b> The tester passed all 3 How to verify bullets. The spec keeper judged 1 issue: it changes what you signed off, so it asks you.</p>
      ${question({ qid: "check", who: "spec keeper", chatAbout: false, q: "The size field takes half points (12.5), and the spec says whole points from 6 to 24. Which should it be?", options: [["Keep it as built", "the spec allows half points, and nothing is rebuilt", true], ["Change the code", "the developer rounds to whole points before saving"]] })}
    </div>
    <div class="reply"><p class="reason">Your answer moves the card: Keep it as built goes on to Try it once the spec says so; Change the code goes to Build.</p></div>
  </section>`;
  const right = `<div class="rightcol">
    <section class="panel">
      <div class="panel__head"><h2 class="panel__title">Check</h2><span class="panel__note">Round 2 · passed</span></div>
      <div class="panel__body md">
        <p>The reviewer found no bugs; the tester passed all 3 How to verify bullets.</p>
        <p class="subhead">Spec issues</p>
        <ul class="bugs">
          <li class="bug railed" style="--rail:var(--st-needs-you)"><span>The field takes half points; the spec says whole points.</span><span class="bug__where">Outcome · Key decisions</span></li>
        </ul>
      </div>
    </section>
    <details class="fold panel"><summary>Build<span class="panel__note">6 files changed</span></summary><div class="fold__body muted">src/printers/settings.ts, src/print/labels.ts, src/print/preview.ts, …</div></details>
  </div>`;
  return { state: "needs-you", html: chat + right };
}

function cardView() {
  const lane = { spec: specLane, build: buildLane, check: checkLane }[S.lane] ?? specLane;
  const { state, html } = lane();
  return `<main class="cardmain">${cardTop(S.lane in { spec: 1, build: 1, check: 1 } ? S.lane : "spec", state)}<div class="cols">${html}</div></main>`;
}

// ---------------------------------------------------------------------------------------------------------------
// History (017d8ba): every lane visit, oldest first, grouped by day

// [id, day, lane, nth, amendment, cause, time, state]
const VISITS = [
  ["v1", "Mon 30 Nov", "ideas", null, null, null, "08:50 – 09:12 · 22 min"],
  ["v2", "Mon 30 Nov", "refine", null, null, null, "09:12 – 10:00 · 48 min"],
  ["v3", "Mon 30 Nov", "mockup", null, null, null, "10:00 – 11:05 · 1 h 5 min"],
  ["v4", "Mon 30 Nov", "spec", "1st", null, null, "11:05 – 13:40 · 2 h 35 min"],
  ["v5", "Mon 30 Nov", "plan", "1st", null, null, "13:40 – 13:52 · 12 min"],
  ["v6", "Mon 30 Nov", "build", "1st", null, null, "13:52 – 15:10 · 1 h 18 min"],
  ["v7", "Mon 30 Nov", "check", "1st", null, null, "15:10 – 15:31 · 21 min"],
  ["v8", "Mon 30 Nov", "build", "2nd", null, "From Check: 2 bugs", "15:31 – 16:02 · 31 min"],
  ["v9", "Mon 30 Nov", "check", "2nd", null, null, "16:02 – 16:20 · 18 min"],
  ["v10", "Mon 30 Nov", "tryit", "1st", null, null, "16:20 – 17:05 · 45 min"],
  ["v11", "Mon 30 Nov", "spec", "2nd", 1, "From Try it: your feedback", "17:05 – 09:20 · 16 h 15 min"],
  ["v12", "Tue 1 Dec", "plan", "2nd", 1, null, "09:20 – 09:26 · 6 min"],
  ["v13", "Tue 1 Dec", "build", "3rd", 1, null, "09:26 – 10:14 · 48 min"],
  ["v14", "Tue 1 Dec", "check", "3rd", 1, null, "10:14 – 10:31 · 17 min"],
  ["v15", "Tue 1 Dec", "tryit", "2nd", null, null, "Since 10:31 · 2 h so far", "needs-you"],
].map(([id, day, lane, nth, amendment, cause, time, now]) => ({ id, day, lane, nth, amendment, cause, time, now }));

const VISIT_DETAIL = {
  v8: {
    chips: ["Came in <span class=mono>Mon 30 Nov 15:31</span>", "Left <span class=mono>16:02</span>", "Stayed <span class=mono>31 min</span>"],
    sessions: [["Developer · Build", "turns 3–4"]],
    tokens: "$1.12",
    chatTitle: "Developer",
    chat: `<p class="note"><b>Hive</b> Merged main into hive/adjustable-printer-font-size. Check round 1 found 2 bugs; the developer was resumed with them.</p>
      ${msg("them", "Developer", "Two bugs from Check. The clamp ran after the save, so 30 was stored and shown as 24; and the label preview still read the global size. Fixing both, then the tests.")}
      <p class="tool"><b>Edit</b><span>src/printers/settings.ts</span></p>
      <p class="tool"><b>Edit</b><span>src/print/preview.ts</span></p>
      ${msg("them", "Developer", "Both fixed. 48 tests pass, including two new ones for 0 and 30, and the type check is clean.")}`,
    sentBack: `<div class="sentback"><p class="sentback__title">${icon("laneActions.back-to-build")}Sent back from Check<span class="panel__note">Round 1 · 2 bugs</span></p>
      <ul class="bugs">
        <li class="bug railed"><span>A size of 30 is saved, then shown as 24.</span><span class="bug__where">src/printers/settings.ts:88</span></li>
        <li class="bug railed"><span>The label preview uses the global size, not the printer's.</span><span class="bug__where">src/print/preview.ts:41</span></li>
      </ul></div>`,
    artifact: `<div class="panel__head"><h2 class="panel__title">Build</h2><span class="panel__note">Round 2</span></div>
      <div class="panel__body md">
        <p>Clamped the size before saving, and made the preview read the printer's size. Two tests added for 0 and 30.</p>
        <p class="subhead">Departures from the plan</p>
        <ul class="lines"><li>None.</li></ul>
      </div>`,
  },
  v11: {
    chips: ["Came in <span class=mono>Mon 30 Nov 17:05</span>", "Left <span class=mono>Tue 1 Dec 09:20</span>", "Stayed <span class=mono>16 h 15 min</span>"],
    sessions: [["Spec writer · Spec", "turns 12–14"], ["Spec amender · Amendment 1", "turn 12"]],
    tokens: "$0.71",
    chatTitle: "Spec writer",
    chat: `${msg("them", "Spec writer", "Amendment 1: the field now goes to 32 pt, as you asked in Try it. I changed the Outcome and How to verify, and added a line to Amendments. The change is small, so I skipped the review.")}
      ${msg("you", "You", "Make sure 32 still fits on the 62 mm roll.")}
      ${msg("them", "Spec writer", "Added a How to verify bullet for 32 pt on the 62 mm roll.")}
      <p class="note"><b>Hive</b> You signed off. On to Plan.</p>`,
    sentBack: `<div class="sentback"><p class="sentback__title">${icon("laneActions.back-to-spec")}Sent back from Try it<span class="panel__note">Your feedback</span></p>
      <p style="margin:0">"The limit should be 32, not 24: our shipping labels need the bigger size."</p>
      <p class="reason" style="margin:0">The spec keeper read it as a spec change, so it opened Amendment 1.</p></div>`,
    artifact: `<div class="panel__head"><h2 class="panel__title">Spec</h2><span class="chip" data-words>The hive's copy</span></div>
      <div class="panel__body md">
        <h2>Outcome</h2>
        <ul><li>Each printer has its own font size, set in printer settings, from 6 to 32 pt.</li><li>Labels print at their printer's size.</li></ul>
        <h2>Amendments</h2>
        <ul><li>2026-11-30, Amendment 1: the limit is 32 pt, not 24 (your Try it feedback).</li></ul>
      </div>`,
  },
};

function visitName(v) {
  return `${icon(`lanes.${v.lane}`)}<span>${LANE_NAME[v.lane]}</span>${v.nth ? `<span class="visit__nth">· ${v.nth} time</span>` : ""}`;
}

function historyView() {
  const open = VISITS.find((v) => v.id === S.visit) ?? VISITS[7];
  const days = [...new Set(VISITS.map((v) => v.day))];
  const list = days.map((day) => `<p class="timeline__day">${day}</p><ol>${VISITS.filter((v) => v.day === day).map((v) => `
    <li><a href="#" class="visit" data-visit="${v.id}"${v.id === open.id ? ' aria-current="true"' : ""}${v.now ? " data-now" : ""}${v.cause ? " data-back" : ""}>
      <span class="visit__dot" aria-hidden="true"></span>
      <span class="visit__body">
        <span class="visit__top">${visitName(v)}${v.amendment ? `<span class="chip" data-words>Amendment ${v.amendment}</span>` : ""}${v.now ? pill(v.now, { size: "sm" }) : ""}</span>
        ${v.cause ? `<span class="visit__cause">${icon(v.lane === "spec" ? "laneActions.back-to-spec" : "laneActions.back-to-build")}${v.cause}</span>` : ""}
        <span class="visit__time">${v.time}</span>
      </span>
    </a></li>`).join("")}</ol>`).join("");
  const at = VISITS.indexOf(open);
  const d = VISIT_DETAIL[open.id] ?? {
    chips: [`Came in <span class=mono>${open.day} ${open.time.split(" ")[0] === "Since" ? open.time.split(" ")[1] : open.time.split(" ")[0]}</span>`, open.now ? `Here <span class=mono>2 h</span> so far` : `Left <span class=mono>${open.time.split(" – ")[1]?.split(" · ")[0] ?? ""}</span>`, open.now ? "" : `Stayed <span class=mono>${open.time.split(" · ")[1] ?? ""}</span>`].filter(Boolean),
    sessions: open.lane === "ideas" ? [] : [[`${{ refine: "Product owner", mockup: "Designer", spec: "Spec writer", plan: "Planner", build: "Developer", check: "Reviewer", tryit: "Feedback reader", ship: "Committer" }[open.lane]} · ${LANE_NAME[open.lane]}`, "turns 1–2"]],
    tokens: open.lane === "ideas" ? null : "$0.38",
    chatTitle: { ideas: "Project chat", refine: "Product owner", mockup: "Designer", spec: "Spec writer", plan: "Planner", build: "Developer", check: "Reviewer", tryit: "Your call" }[open.lane],
    chat: `<p class="note"><b>Hive</b> This visit's chat, read-only.</p>`,
    artifact: `<div class="panel__head"><h2 class="panel__title">${LANE_NAME[open.lane]}</h2></div><div class="panel__body"><p class="note">What the visit produced, read-only, as the lane strip's look-back shows it.</p></div>`,
  };
  const used = d.sessions.length || d.tokens
    ? `<p class="vopen__used"><span>Sessions</span>${d.sessions.map(([n, t]) => `<a href="#" data-inert>${icon("navigation.sessions")}${n}</a><span>${t}</span>`).join("")}<span class="sep"></span><a href="#" data-inert>${icon("navigation.tokens")}Tokens <span class="mono">${d.tokens}</span></a></p>`
    : `<p class="vopen__used">Nothing used</p>`;
  return `<main class="history">
    <div class="history__side">
      <div>
        <a href="#" class="history__back" data-go="card">${ico("arrow-left")}Adjustable printer font size</a>
        <div class="view-head" style="margin-top:var(--sp-1)"><h1 class="view-title">History</h1></div>
        <p class="history__summary">Every lane the card has been in, with when it came in and left.<br/><span class="mono">15</span> visits · since <span class="mono">Mon 30 Nov 08:50</span> · sent back <span class="mono">2</span> times · in Try it now</p>
      </div>
      <nav class="panel timeline" aria-label="Visits">${list}</nav>
    </div>
    <section class="vopen" aria-label="The open visit">
      <div class="vopen__bar">
        <div class="vopen__head">
          <h2 class="vopen__title">${visitName(open)}${open.amendment ? `<span class="chip" data-words>Amendment ${open.amendment}</span>` : ""}</h2>
          ${btn("Earlier", { compact: true, ic: "chevron-left", disabled: at === 0, extra: `data-visit="${VISITS[at - 1]?.id ?? ""}"` })}
          ${btn("Later", { compact: true, ic: "chevron-right", disabled: at === VISITS.length - 1, extra: `data-visit="${VISITS[at + 1]?.id ?? ""}"` })}
        </div>
        <div class="vopen__chips">${d.chips.map((c) => `<span class="chip" data-words>${c}</span>`).join("")}</div>
        ${used}
      </div>
      ${d.sentBack ?? ""}
      <div class="vopen__cols">
        <section class="panel chatpanel"><div class="panel__head"><h2 class="panel__title">${d.chatTitle}</h2><span class="panel__note">Read-only</span></div><div class="log">${d.chat}</div></section>
        <section class="panel">${d.artifact}</section>
      </div>
    </section>
  </main>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Project chat: Make it phases (098ec62)

const PHASES = [
  ["Suggest a rule from a forwarded answer", "When you answer a question the manager forwarded, a one-off session suggests a rule in plain words. It waits in the project's rulebook as suggested."],
  ["Accept or drop suggested rules on Projects", "The Rulebook section lists suggestions under the rules, each with Accept and Drop. Accept writes the rule into the rulebook on main."],
  ["Notify about new suggestions", "A suggested rule sends one notification, under its own switch in Settings."],
];

function phasesForm() {
  const items = S.phases;
  const n = items.length;
  return `<section class="phases" aria-label="Make it phases">
    <div class="phases__head">
      <h3 class="phases__title">Phases <span class="n">· ${n}</span> ${NEW()}</h3>
      <p class="field__note">Added as ${n} ${n === 1 ? "idea" : "ideas"} in this order, each waiting for the one before it to be on main.</p>
    </div>
    <ol class="phases__list">${items.map(([title, text], i) => `
      <li class="phase">
        <div class="phase__head">
          <span class="phase__n">Phase <span class="mono">${i + 1}</span></span>
          <button type="button" class="icon-btn" data-size="sm" aria-label="Move phase ${i + 1} up" data-move="${i}:-1"${i === 0 ? " disabled" : ""}>${ico("arrow-up")}</button>
          <button type="button" class="icon-btn" data-size="sm" aria-label="Move phase ${i + 1} down" data-move="${i}:1"${i === n - 1 ? " disabled" : ""}>${ico("arrow-down")}</button>
          ${btn("Remove", { size: "sm", ghost: true, act: "delete", disabled: n === 1, extra: `data-remove="${i}"` })}
        </div>
        <label class="field">Title<input class="input" value="${esc(title)}" aria-label="Title of phase ${i + 1}" /></label>
        <label class="field">Idea<textarea class="input" rows="2" aria-label="Idea of phase ${i + 1}">${esc(text)}</textarea></label>
        ${i === 0 ? waitsPicker(S.phaseWaits, { note: false, id: "phase-waits" }) : `<p class="waits">${icon("badges.waits-for")}<span>Waits for phase <span class="mono">${i}</span></span></p>`}
      </li>`).join("")}
    </ol>
    <div class="form-actions">
      ${btn("Add a phase", { compact: true, ic: "plus", extra: "data-add-phase" })}
      ${btn("Add", { compact: true, primary: true })}
      ${btn("Add &amp; start", { compact: true, act: "start", disabled: !!S.phaseWaits })}
      ${btn("Cancel", { compact: true })}
    </div>
    ${S.phaseWaits ? `<p class="field__note">Add &amp; start is greyed until then.</p>` : ""}
  </section>`;
}

function chatView() {
  const chats = [["Rulebook suggestions", "4 min ago", true], ["Windows install notes", "yesterday"], ["What Martin changed", "30 Nov"]];
  return `<main class="chatpage">
    <section class="panel">
      <div class="panel__head"><h2 class="panel__title">Chats</h2><span class="panel__note">claude-hive</span></div>
      <div class="panel__body" style="display:flex;flex-direction:column;gap:var(--sp-2)">
        ${btn("New chat", { compact: true, ic: "plus" })}
        <nav class="slist">${chats.map(([t, when, cur]) => `<a href="#" class="slist__item" data-inert${cur ? ' aria-current="page"' : ""}><span class="slist__top">${esc(t)}</span><span class="reason">${when}</span></a>`).join("")}</nav>
      </div>
    </section>
    <section class="panel chatpanel">
      <div class="panel__head"><h2 class="panel__title">Rulebook suggestions</h2><span class="panel__note">Reads your checkout, changes nothing</span></div>
      <div class="chatpage__scroll">
        <div class="log">
          ${msg("you", "You", "When I answer a forwarded question, I'd like the hive to turn it into a rule. How big is that?")}
          ${msg("them", "Claude", "Bigger than one card: a suggesting session, a place to accept or drop suggestions, and a notification. Each part is useful on its own, and the second needs the first on main, so they read best as three phases.")}
          ${msg("you", "You", "Make it phases.")}
        </div>
        ${phasesForm()}
      </div>
      <div class="reply">
        <label class="reply__label" for="chat-reply">Your reply</label>
        <textarea id="chat-reply" class="input" rows="2"></textarea>
        <div class="sendrow">
          ${btn("Send", { primary: true, disabled: true })}
          ${btn("Make it an idea", { ic: "lightbulb", disabled: true, title: "The phases form is open." })}
          ${btn("Make it phases", { ic: "list-plus", disabled: true, title: "The phases form is open." })}
        </div>
      </div>
    </section>
  </main>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Projects: the rulebook (d6f9749, 8904b49)

function rulebookRead() {
  return `<section class="rulebook" aria-label="Rulebook">
    <h3 class="rulebook__title">${icon("navigation.rulebook")}Rulebook ${NEW()}</h3>
    <div class="rulebook__headline">
      <span class="reason"><code>docs/hive/rulebook.md</code> on main · <span class="mono">1</span> rule · changed 2 h ago</span>
      ${btn("Edit", { compact: true, extra: "data-rb-edit" })}
    </div>
    <p class="reason" style="margin:0">Each new session reads this from main when it starts: the rules for every role, and the rules for its own role, after its role prompt. A session already running keeps the rules it started with.</p>
    <div class="rulegroup">
      <div class="rulegroup__head"><span class="rulegroup__role">Feedback reader</span><span class="chip" data-words>${icon("lanes.tryit")}Try it</span></div>
      <ul><li>Add cards in all lanes so it is easy for me to validate the solution</li></ul>
    </div>
  </section>`;
}

function rulebookEdit() {
  return `<section class="rulebook" aria-label="Rulebook">
    <h3 class="rulebook__title">${icon("navigation.rulebook")}Rulebook ${NEW()}</h3>
    <div class="rulegroup">
      <div class="rulegroup__head"><span class="rulegroup__role">Every role</span><span class="reason">Every session in claude-hive</span></div>
      <div class="rule-edit"><textarea class="input" aria-label="Rule for Every role">Run the hive's own commands through Git's sh.exe on Windows.</textarea>${btn("Remove", { compact: true, ghost: true })}</div>
      ${btn("Add a rule", { compact: true, ic: "plus" })}
    </div>
    <div class="rulegroup">
      <div class="rulegroup__head"><span class="rulegroup__role">Feedback reader</span><span class="chip" data-words>${icon("lanes.tryit")}Try it</span></div>
      <div class="rule-edit"><textarea class="input" aria-label="Rule for Feedback reader">Add cards in all lanes so it is easy for me to validate the solution</textarea>${btn("Remove", { compact: true, ghost: true })}</div>
      ${btn("Add a rule", { compact: true, ic: "plus" })}
    </div>
    <label class="addfor">Add rules for<select><option>Choose…</option><optgroup label="Refine"><option>Product owner</option></optgroup><optgroup label="Mockup"><option>Designer</option></optgroup><optgroup label="Spec"><option>Spec writer</option></optgroup><optgroup label="Build"><option>Developer</option></optgroup><optgroup label="Across lanes"><option>Manager</option></optgroup></select></label>
    <div class="form-actions">${btn("Save", { compact: true, primary: true })}${btn("Cancel", { compact: true, extra: "data-rb-edit" })}</div>
    <p class="reason" style="margin:0">Save commits only <code>docs/hive/rulebook.md</code> to main and pushes it. Uncommitted changes in your checkout are never touched.</p>
  </section>`;
}

function projectsView() {
  const colors = ["blue", "orange", "green", "purple", "pink", "teal", "amber", "slate"];
  const card = (p, rulebook) => `<section class="panel projcard" aria-label="${esc(p.name)}">
    <div class="panel__head"><h2 class="panel__title proj__name" data-project-color="${p.color}" style="display:flex;align-items:center;gap:var(--sp-2)"><span class="dot"></span>${esc(p.name)}</h2><span class="panel__note mono">${esc(p.path)}</span></div>
    <div class="panel__body">
      <div class="projcard__row"><span class="projcard__k">Color</span>${colors.map((c) => `<span class="swatch-pick" data-project-color="${c}" aria-pressed="${c === p.color}" role="button" aria-label="${c}"></span>`).join("")}</div>
      <div class="projcard__row"><span class="projcard__k">Trust</span><span class="note">The repo's CLAUDE.md loads in its sessions.</span>${btn("Check again", { size: "sm" })}</div>
      ${rulebook}
      <div class="projcard__row" style="justify-content:flex-end">${btn("Remove project", { compact: true, danger: true, act: "delete" })}</div>
    </div>
  </section>`;
  const none = `<section class="rulebook" aria-label="Rulebook">
    <h3 class="rulebook__title">${icon("navigation.rulebook")}Rulebook</h3>
    <p class="reason" style="margin:0">No rulebook yet. flux's sessions get their role prompt and the repo's CLAUDE.md, the same as every project's. Add a rule for every role, or for one role, such as the designer. Save creates <code>docs/hive/rulebook.md</code> on main.</p>
    <div>${btn("Add a rule", { compact: true, ic: "plus" })}</div>
  </section>`;
  return `<main class="pagecol">
    <div><h1 class="view-title">Projects</h1><p class="view-sub">Each project's color, rulebook, trust, and removing it.</p></div>
    ${card(PROJECTS[0], S.rbEdit ? rulebookEdit() : rulebookRead())}
    ${card(PROJECTS[1], none)}
  </main>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Settings: the Animation switch (c4101dd) and the Usage limit notification (eeaacb0)

function switchRow(label, desc, on, id = "", isNew = false) {
  return `<div class="setrow"><label class="switch"><input type="checkbox"${id ? ` id="${id}"` : ""}${on ? " checked" : ""} /><span class="switch__track"></span>${label}${isNew ? ` ${NEW()}` : ""}</label>${desc ? `<p class="setrow__desc">${desc}</p>` : ""}</div>`;
}

function settingsView() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  return `<main class="pagecol">
    <div><h1 class="view-title">Settings</h1><p class="view-sub">Kept in the hive, except Theme and Animation, which this browser keeps.</p></div>
    <section class="panel setpanel"><div class="panel__head"><h2 class="panel__title">Theme</h2></div><div class="panel__body">
      <div class="seg" role="group" aria-label="Theme" style="align-self:flex-start">
        <button type="button" class="seg__btn" data-theme-pick="light" aria-pressed="${S.theme === "light"}">Light</button>
        <button type="button" class="seg__btn" data-theme-pick="dark" aria-pressed="${S.theme === "dark"}">Dark</button>
        <button type="button" class="seg__btn" aria-pressed="false">Match system</button>
      </div>
    </div></section>
    <section class="panel setpanel"><div class="panel__head"><h2 class="panel__title">Animation</h2>${NEW()}</div><div class="panel__body">
      ${switchRow("Animate Home while nothing waits for you", "A Game of Life on a honeycomb fills the empty list. Click it to add cells.", S.animate, "animate")}
      <p class="reason" style="margin:0">${S.animate && reduced ? "macOS Reduce motion is on, so Home shows it as a still picture." : "Kept in this browser, like the theme."}</p>
    </div></section>
    <section class="panel setpanel"><div class="panel__head"><h2 class="panel__title">What to notify about</h2></div><div class="panel__body">
      ${switchRow("Questions", "", true)}
      ${switchRow("Stuck", "", true)}
      ${switchRow("Your turn in a chat", "", true)}
      ${switchRow("Ready for you", "A spec to sign off, an app to try, and now a brief, mockup or spec its session says is ready.", true)}
      ${switchRow("Project chat questions", "", true)}
      ${switchRow("Usage limit", "Once each time a turn hits the plan's 5-hour or weekly limit.", true, "", true)}
    </div></section>
  </main>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Render and controls

function seg(id, key, options, onPick) {
  $(id).innerHTML = options.map(([value, label]) => `<button type="button" data-v="${value}" aria-pressed="${S[key] === value}">${label}</button>`).join("");
  $(id).onclick = (e) => {
    const b = e.target.closest("button[data-v]");
    if (b) (onPick ?? ((v) => go({ [key]: v, asking: null })))(b.dataset.v);
  };
}

function render() {
  const root = document.documentElement;
  root.dataset.theme = S.theme;
  if (!S.phases) S.phases = PHASES.map((p) => [...p]);
  header();
  const view = { home: homeView, empty: emptyView, board: boardView, card: cardView, history: historyView, chat: chatView, projects: projectsView, settings: settingsView }[S.page] ?? homeView;
  Comb.unmount();
  $("view").innerHTML = view();
  const host = $("comb");
  if (host) Comb.mount(host, { still: host.dataset.still === "true" });
  seg("mock-page", "page", [["home", "Home"], ["empty", "Home, nothing waiting"], ["board", "Board"], ["card", "Card"], ["history", "History"], ["chat", "Project chat"], ["projects", "Projects"], ["settings", "Settings"]], (v) => go({ page: v, asking: null, menu: false, cardMenu: false, newIdea: false }));
  seg("mock-lane", "lane", [["spec", "Spec"], ["build", "Build"], ["check", "Check"]], (v) => go({ lane: v, page: "card", asking: null }));
  seg("mock-status", "status", [["waiting", "Waiting"], ["ready", "Ready"]]);
  seg("mock-limit", "limit", [["0", "Not hit"], ["1", "Hit"]]);
  seg("mock-theme", "theme", [["light", "Light"], ["dark", "Dark"]]);
}

let toastTimer;
function toast(text) {
  const t = $("mock-toast");
  t.textContent = text;
  t.dataset.show = "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => delete t.dataset.show, 2200);
}

document.addEventListener("click", (e) => {
  const t = e.target;
  if (t.closest(".mock-bar")) return;
  // Home, nothing waiting: a click on bare background wakes a cluster in the comb.
  if (S.page === "empty" && t.closest("#home-main") && !t.closest("a, button, input, select, textarea, label, .tile, h2, h3, .pproj__head")) {
    if (window.getSelection()?.isCollapsed !== false) Comb.click(e.clientX, e.clientY);
    return;
  }
  if (t.closest("#newidea-toggle")) {
    S.newIdea = !S.newIdea;
    S.menu = S.filter = false;
    render();
    return;
  }
  if (t.closest("[data-close-newidea]")) {
    S.newIdea = false;
    render();
    return;
  }
  if (t.closest(".popover")) return;
  const goEl = t.closest("[data-go]");
  if (goEl) {
    e.preventDefault();
    go({ page: goEl.dataset.go, menu: false, filter: false, cardMenu: false, newIdea: false, asking: null });
    return;
  }
  const visit = t.closest("[data-visit]");
  if (visit && visit.dataset.visit) {
    e.preventDefault();
    go({ visit: visit.dataset.visit });
    return;
  }
  const open = t.closest("[data-open]");
  if (open && !t.closest("button")) {
    e.preventDefault();
    go({ page: "card", menu: false, asking: null });
    return;
  }
  if (t.closest("#menu-toggle")) {
    S.menu = !S.menu;
    S.filter = S.newIdea = false;
    render();
    return;
  }
  if (t.closest("#card-menu-toggle")) {
    S.cardMenu = !S.cardMenu;
    render();
    return;
  }
  if (t.closest("#filter-toggle")) {
    S.filter = !S.filter;
    S.menu = S.newIdea = false;
    render();
    return;
  }
  const layout = t.closest("[data-layout]");
  if (layout) {
    go({ layout: layout.dataset.layout });
    return;
  }
  const themePick = t.closest("[data-theme-pick]");
  if (themePick) {
    go({ theme: themePick.dataset.themePick });
    return;
  }
  const option = t.closest("[data-option]");
  if (option) {
    const q = option.dataset.q;
    S.picked[q] = S.picked[q] === option.dataset.option ? null : option.dataset.option;
    const set = option.closest("fieldset");
    set.querySelectorAll("[data-option]").forEach((b) => b.setAttribute("aria-pressed", String(S.picked[q] === b.dataset.option)));
    const own = set.querySelector("[data-own]");
    if (S.picked[q] && own) own.value = "";
    set.querySelector("[data-send]").disabled = !S.picked[q];
    return;
  }
  const ask = t.closest("[data-ask]");
  if (ask && !ask.disabled) {
    S.asking = S.asking === ask.dataset.ask ? null : ask.dataset.ask;
    render();
    return;
  }
  if (t.closest("[data-cancel]")) {
    S.asking = null;
    render();
    return;
  }
  if (t.closest("[data-confirm]")) {
    S.asking = null;
    render();
    toast("Mockup: the card would move on now.");
    return;
  }
  if (t.closest("[data-rb-edit]")) {
    S.rbEdit = !S.rbEdit;
    render();
    return;
  }
  const move = t.closest("[data-move]");
  if (move) {
    const [i, d] = move.dataset.move.split(":").map(Number);
    const list = S.phases;
    [list[i], list[i + d]] = [list[i + d], list[i]];
    render();
    return;
  }
  const remove = t.closest("[data-remove]");
  if (remove && !remove.disabled) {
    S.phases.splice(Number(remove.dataset.remove), 1);
    render();
    return;
  }
  if (t.closest("[data-add-phase]")) {
    S.phases.push(["", ""]);
    render();
    return;
  }
  const action = t.closest("[data-action]");
  if (action) {
    toast(`Mockup: "${action.textContent.trim()}" isn't wired up here.`);
    return;
  }
  const inert = t.closest("[data-inert], a[href='#']");
  if (inert) {
    e.preventDefault();
    return;
  }
  if ((S.menu || S.filter || S.cardMenu || S.newIdea) && !t.closest(".menu")) {
    S.menu = S.filter = S.cardMenu = S.newIdea = false;
    render();
  }
});

// Typing your own words un-picks the options (1eb0477).
document.addEventListener("input", (e) => {
  const own = e.target.closest?.("[data-own]");
  if (!own) return;
  const set = own.closest("fieldset");
  const q = own.dataset.own;
  if (own.value.trim()) {
    S.picked[q] = null;
    set.querySelectorAll("[data-option]").forEach((b) => b.setAttribute("aria-pressed", "false"));
  }
  set.querySelector("[data-send]").disabled = !own.value.trim() && !S.picked[q];
});

document.addEventListener("change", (e) => {
  if (e.target.id === "animate") go({ animate: e.target.checked });
  if (e.target.id === "waits-pick") {
    S.waitsPick = e.target.value;
    render();
  }
  if (e.target.id === "phase-waits") {
    S.phaseWaits = e.target.value;
    render();
  }
});

// Esc closes a confirm row, as Martin's ConfirmRow does, and the popovers.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (S.asking || S.newIdea || S.menu || S.cardMenu) {
    S.asking = null;
    S.newIdea = S.menu = S.cardMenu = false;
    render();
  }
});

window.addEventListener("hashchange", () => {
  readHash();
  render();
});

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => S.page === "empty" && render(), 150);
});

readHash();
render();
