// The phone mockup's data, screens and presses. Nothing here is part of the app.
// Screens: Home, a project's Ideas, and the pairing page an unpaired phone gets. The viewer (index.html) sets the
// screen, theme and variants through postMessage; opened on its own, the address's # does: #screen=ideas&theme=dark.

const LANES = ["ideas", "refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship", "done"];
const LANE_NAME = {
  ideas: "Ideas", refine: "Refine", mockup: "Mockup", spec: "Spec", plan: "Plan", build: "Build", check: "Check",
  tryit: "Try it", ship: "Ship", done: "Done",
};
const VERSION = "v0.1.0-97-gb3e8ec7";
const PASSPHRASE = "maple river quiet falcon";

const PROJECTS = [
  { id: "hive", name: "claude-hive", color: "blue", chatAsks: false },
  { id: "flux", name: "flux", color: "orange", chatAsks: true },
  { id: "atlas", name: "atlas", color: "green", chatAsks: false },
];

const state = {
  screen: "home", // home | ideas | pair
  project: "hive", // the Ideas page's project
  theme: "light",
  homeBy: "status", // Home on a phone: by status or by project, kept in this browser
  pair: "passphrase", // passphrase | link-ok | link-used | signed-out
  remote: true, // opened over Meshnet: a Try it entry can't link to the desktop's localhost
  menu: false,
  newIdea: null, // { projectId, title, text }
  shown: new Set(PROJECTS.map((p) => p.id)),
  picks: {}, // entry id → option label
  free: {}, // entry id → typed answer
  chatting: null, // entry id
  message: "",
  landing: null, // entry id with Land on main's confirm row open
  ideaMode: null, // { id, mode: edit | delete, title, text }
  started: null, // the idea last started on the Ideas page
  pairError: false,
  seq: 100,

  // Home's entries, oldest first, as Home sorts them.
  entries: [
    {
      id: "e1", project: "atlas", title: "Export the map as PNG", lane: "check", kind: "question", tag: "Check · question",
      minutes: 26 * 60,
      pending: {
        header: "Export menu",
        question: "1. The export button is in the map's toolbar, not in the File menu",
        options: [
          { label: "Keep it as built", description: "The spec keeper writes the toolbar button into the spec." },
          { label: "Change the code", description: "The developer moves Export to the File menu, and Check runs again." },
        ],
        keeper: {
          spec: "Export map… sits in the File menu, under Print.",
          built: "A button with a download icon at the right end of the map's toolbar. The File menu has no Export.",
          advice: "Keep it as built: the toolbar is where the map's other actions are, and the File menu has only Print.",
          recommended: "Keep it as built",
        },
        chatAbout: false,
      },
      sentTo: "Sent to the spec keeper. The card moves on when it has written your answer into the spec.",
    },
    {
      id: "e2", project: "flux", title: "Label templates per printer", lane: "build", kind: "stuck", tag: "Build · stuck",
      minutes: 5 * 60 + 10,
      text: "The developer is blocked: the printers table has no column for a template, and the spec says not to change the schema.",
      actions: [
        { label: "Retry", toast: "Retrying: the developer is resumed." },
        { label: "Back to Spec", toast: "Back to Spec, with the developer's reason." },
      ],
      link: "Open the card",
    },
    {
      id: "e3", project: "hive", title: "Pause hands-off lanes near the limit", lane: "spec", kind: "question",
      tag: "Spec · question", minutes: 2 * 60 + 5,
      pending: {
        header: "Which lanes",
        question: "When the week's usage passes **90%**, which lanes should wait?",
        options: [
          { label: "Plan, Build and Check", description: "Every hands-off lane waits until the week resets. Chats still answer." },
          { label: "Only Build", description: "Plan and Check keep going: they use far less than a build." },
          { label: "None, only warn", description: "Nothing waits. Home shows a warning line instead." },
        ],
        offersSignoff: true,
        chatAbout: true,
      },
      sentTo: "Sent to the spec writer.",
    },
    {
      id: "e4", project: "flux", title: "Adjustable printer font size", lane: "mockup", kind: "your-turn",
      tag: "Mockup · your turn", minutes: 48, text: "Reply to the designer, or say Good.", mockup: true,
      actions: [
        { label: "Good · keep in docs/mockups", primary: true, toast: "On to Spec. The mockup is kept in docs/mockups." },
        { label: "Good · don't keep", toast: "On to Spec, without keeping the mockup." },
      ],
      link: "Open the chat",
    },
    {
      id: "e5", project: "hive", title: "Archive sessions at Done", lane: "tryit", kind: "try-it", tag: "Try it",
      minutes: 31, text: "Ready to test.", app: { port: 5213 },
      actions: [{ label: "Accept", toast: "Accepted. On to Ship." }],
      link: "Open the card",
    },
    {
      id: "e6", project: "hive", title: "Search Done cards by commit", lane: "ship", kind: "land", tag: "Ship · land on main",
      minutes: 7, text: "Ready to land on main.",
      actions: [
        { label: "Land on main", primary: true, land: true },
        { label: "Back to Try it", toast: "Back to Try it." },
      ],
      link: "Open the card",
    },
  ],

  // Cards in progress (Refine through Ship), for the In progress column.
  cards: [
    { id: "c1", project: "hive", title: "Pause hands-off lanes near the limit", lane: "spec", waiting: true },
    { id: "c2", project: "hive", title: "Usage warning in the header", lane: "build", waiting: false },
    { id: "c3", project: "hive", title: "Archive sessions at Done", lane: "tryit", waiting: true },
    { id: "c4", project: "hive", title: "Search Done cards by commit", lane: "ship", waiting: true },
    { id: "c5", project: "flux", title: "Adjustable printer font size", lane: "mockup", waiting: true },
    { id: "c6", project: "flux", title: "Label templates per printer", lane: "build", waiting: true },
    { id: "c7", project: "atlas", title: "Dark map tiles", lane: "plan", waiting: false },
    { id: "c8", project: "atlas", title: "Export the map as PNG", lane: "check", waiting: true },
  ],

  // Ideas, oldest first.
  ideas: [
    {
      id: "i1", project: "hive", title: "Search the hive from the header", chat: "Finding old cards",
      text: "One search field in the header that finds cards by title, spec text or commit. Today I scroll the Done column.",
    },
    {
      id: "i2", project: "hive", title: "Lane history page", chat: null,
      text: "Show each lane's history across all cards, every plan next to what was built. Start with the Plan lane.",
    },
    {
      id: "i3", project: "hive", title: "Suggest rules from my answers", chat: "Rulebook ideas",
      text: "When I answer a question the manager forwarded, suggest a rule from my answer.\nI accept or drop it in the rulebook view.",
    },
    {
      id: "i4", project: "flux", title: "Printer status in the menu bar", chat: null,
      text: "Show each printer's status in the menu bar, with paper and ink levels. A click opens its queue.",
    },
    {
      id: "i5", project: "atlas", title: "Export the route as GPX", chat: null,
      text: "Save the planned route as a GPX file, so a bike computer can follow it.",
    },
    {
      id: "i6", project: "atlas", title: "Offline map areas", chat: "Travel mode",
      text: "Pick an area and keep its tiles on the phone, for trips without a signal.",
    },
  ],
};

// ── Helpers ──────────────────────────────────────────────────────────────────

const app = document.getElementById("app");
const toastEl = document.getElementById("toast");
let toastTimer = 0;

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** The bold of a session's Markdown, which is all the sample questions use. */
function md(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function project(id) {
  return PROJECTS.find((p) => p.id === id);
}

function ago(minutes) {
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

function toast(text) {
  toastEl.textContent = text;
  toastEl.setAttribute("data-show", "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.removeAttribute("data-show"), 2600);
}

function waitingEntries() {
  return state.entries.filter((e) => state.shown.has(e.project));
}

const MARK = `<svg class="hive-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
  <polygon class="hive-mark-accent" points="16.00,2.63 22.06,6.13 22.06,13.13 16.00,16.63 9.94,13.13 9.94,6.13" stroke-width="1.5" stroke-linejoin="round" />
  <polygon class="hive-mark-cell" points="8.64,15.38 14.70,18.88 14.70,25.88 8.64,29.38 2.58,25.88 2.58,18.88" stroke-width="1.5" stroke-linejoin="round" />
  <polygon class="hive-mark-cell" points="23.36,15.38 29.42,18.88 29.42,25.88 23.36,29.38 17.30,25.88 17.30,18.88" stroke-width="1.5" stroke-linejoin="round" />
</svg>`;

const BURGER = `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"
  stroke-linecap="round" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" /></svg>`;

// ── Header ───────────────────────────────────────────────────────────────────

function renderHeader() {
  const count = waitingEntries().length;
  const all = state.shown.size === PROJECTS.length;
  const filterLabel = all ? "All projects" : `${state.shown.size} of ${PROJECTS.length} projects`;
  return `
  <header class="header">
    <a href="#" class="header-name" data-act="home" aria-label="Claude Hive, Home">${MARK}<span class="header-name-text">Claude Hive</span></a>
    <nav aria-label="Main" class="header-nav">
      <a href="#" class="header-link" data-act="home" ${state.screen === "home" ? 'aria-current="page"' : ""}
        ${count ? `aria-label="Home, ${count} waiting"` : ""}>Home${count ? ` <span class="header-pill">${count}</span>` : ""}</a>
      <a href="#" class="header-link header-board" data-act="elsewhere" data-what="The Board">Board</a>
    </nav>
    <button type="button" class="button header-filter" data-act="elsewhere" data-what="The Projects filter">
      <span>${filterLabel}</span><span aria-hidden="true">▾</span>
    </button>
    <span class="header-version">${VERSION}</span>
    <a href="#" class="meter" data-act="elsewhere" data-what="The Usage page" aria-label="Usage: session 34% used, week 61% used">
      ${meterWindows()}
    </a>
    <div class="newidea-wrap">
      <button type="button" class="button" data-variant="primary" data-act="newidea" aria-expanded="${!!state.newIdea}">New idea</button>
      ${state.newIdea ? renderNewIdea() : ""}
    </div>
    <div class="menu-wrap">
      <button type="button" class="header-menu" data-act="menu" aria-label="More" aria-expanded="${state.menu}">${BURGER}</button>
      ${state.menu ? renderMenu(filterLabel) : ""}
    </div>
  </header>
  ${state.menu || state.newIdea ? '<div class="scrim" data-act="close-sheets"></div>' : ""}`;
}

function meterWindows() {
  return `
    <span class="meter-window"><span class="meter-label">Session</span><span class="meter-bar"><i class="w34"></i></span><span class="meter-percent">34%</span><span class="meter-reset">· 2 h 10 min</span></span>
    <span class="meter-window"><span class="meter-label">Week</span><span class="meter-bar"><i class="w61"></i></span><span class="meter-percent">61%</span><span class="meter-reset">· 3 d</span></span>`;
}

function renderMenu(filterLabel) {
  const all = state.shown.size === PROJECTS.length;
  return `
  <div class="menu-panel" role="region" aria-label="More">
    <div class="menu-phone">
      <a href="#" class="menu-item" data-act="elsewhere" data-what="The Board">
        <span class="menu-item-name">Board</span>
        <span class="menu-item-note">Every card, by lane or by project</span>
      </a>
      <a href="#" class="menu-usage" data-act="elsewhere" data-what="The Usage page" aria-label="Usage: session 34% used, week 61% used">
        <span class="menu-item-name">Usage</span>
        ${meterWindows()}
      </a>
      <div class="menu-section" role="group" aria-label="Projects shown">
        <p class="menu-section-title">Projects shown · ${filterLabel}</p>
        <label class="menu-check"><input type="checkbox" data-act="filter-all" ${all ? "checked" : ""} /> All projects</label>
        ${PROJECTS.map((p) => `
          <label class="menu-check" data-project-color="${p.color}">
            <input type="checkbox" data-act="filter" data-project="${p.id}" ${state.shown.has(p.id) ? "checked" : ""} />
            <span class="dot"></span>${esc(p.name)}
          </label>`).join("")}
      </div>
    </div>
    <div class="menu-desktop">
      <a href="#" class="menu-item" data-act="elsewhere" data-what="Projects">
        <span class="menu-item-name">Projects</span><span class="menu-item-note">Colors, trust and removing a project</span>
      </a>
      <a href="#" class="menu-item" data-act="elsewhere" data-what="Role prompts">
        <span class="menu-item-name">Role prompts</span><span class="menu-item-note">What each lane's sessions are told</span>
      </a>
      <a href="#" class="menu-item" data-act="elsewhere" data-what="Settings">
        <span class="menu-item-name">Settings</span><span class="menu-item-note">Theme, notifications and remote access</span>
      </a>
    </div>
    <p class="menu-version menu-phone">${VERSION}</p>
  </div>`;
}

function renderNewIdea() {
  const n = state.newIdea;
  const shown = PROJECTS.filter((p) => state.shown.has(p.id) || p.id === n.projectId);
  return `
  <form class="newidea-form" aria-label="New idea" data-form="newidea">
    <label class="field">Project
      <select class="control" data-field="ni-project">
        ${shown.length > 1 ? `<option value="">Choose a project</option>` : ""}
        ${shown.map((p) => `<option value="${p.id}" ${p.id === n.projectId ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
      </select>
    </label>
    <label class="field">Title
      <input type="text" class="control" data-field="ni-title" value="${esc(n.title)}" />
    </label>
    <label class="field">Idea
      <textarea class="control" data-field="ni-text" rows="3" placeholder="Two sentences is enough.">${esc(n.text)}</textarea>
    </label>
    <div class="row-actions">
      <button type="submit" class="button" data-variant="primary" data-compact data-role="add" ${canAdd() ? "" : "disabled"}>Add</button>
      <button type="button" class="button" data-compact data-act="close-sheets">Cancel</button>
    </div>
  </form>`;
}

function canAdd() {
  const n = state.newIdea;
  return !!n && n.projectId !== "" && n.title.trim() !== "" && n.text.trim() !== "";
}

// ── Home ─────────────────────────────────────────────────────────────────────

const phoneQuery = window.matchMedia("(max-width: 40rem)");

function renderHome() {
  return phoneQuery.matches ? renderPhoneHome() : renderDesktopHome();
}

/** Home on a desktop: today's In progress column beside the waiting list. */
function renderDesktopHome() {
  const entries = waitingEntries();
  const list = entries.length
    ? entries.map((e) => renderEntry(e, false)).join("")
    : `<p class="home-empty">Nothing is waiting for you. Everything is running on its own.</p>`;
  return `
  <main class="home">
    ${renderProgress()}
    <div class="home-list">${list}</div>
  </main>`;
}

/**
 * Home on a phone (NEW): one list, with By status / By project at the top. By status puts what needs you first, as
 * answerable entries, then the cards that are working, then each project's Chat and Ideas. By project groups the same
 * entries and cards under each project's heading.
 */
function renderPhoneHome() {
  const by = state.homeBy;
  return `
  <main class="home-phone" data-by="${by}">
    <div class="home-by" role="group" aria-label="Sort Home">
      <button type="button" class="button" aria-pressed="${by === "status"}" data-act="by" data-by="status">By status</button>
      <button type="button" class="button" aria-pressed="${by === "project"}" data-act="by" data-by="project">By project</button>
    </div>
    ${by === "status" ? renderByStatus() : renderByProject()}
  </main>`;
}

function workingCards() {
  return state.cards.filter((c) => !c.waiting && state.shown.has(c.project));
}

function renderByStatus() {
  const entries = waitingEntries();
  const working = workingCards();
  return `
    <section class="home-section" aria-labelledby="needs-you">
      <h2 class="home-section-title" id="needs-you">Needs you${entries.length ? ` <span class="progress-count">${entries.length}</span>` : ""}</h2>
      ${entries.length
        ? entries.map((e) => renderEntry(e, true)).join("")
        : `<p class="home-empty">Nothing is waiting for you. Everything is running on its own.</p>`}
    </section>
    <section class="home-section" aria-labelledby="working">
      <h2 class="home-section-title" id="working">Working${working.length ? ` <span class="progress-count">${working.length}</span>` : ""}</h2>
      ${working.length
        ? `<ul class="tiles">${working.map((c) => `<li>${renderMini(c, project(c.project), true)}</li>`).join("")}</ul>`
        : `<p class="progress-none">Nothing is working right now.</p>`}
    </section>
    <section class="home-section" aria-labelledby="projects">
      <h2 class="home-section-title" id="projects">Projects</h2>
      ${shownProjects().map((p) => renderHeading(p)).join("")}
    </section>`;
}

function renderByProject() {
  return shownProjects().map((p) => {
    const entries = waitingEntries().filter((e) => e.project === p.id);
    const working = workingCards().filter((c) => c.project === p.id);
    return `
    <section class="home-section" aria-label="${esc(p.name)}">
      ${renderHeading(p)}
      ${entries.map((e) => renderEntry(e, true)).join("")}
      ${working.length ? `<ul class="tiles">${working.map((c) => `<li>${renderMini(c, p, true)}</li>`).join("")}</ul>` : ""}
      ${entries.length + working.length === 0 ? `<p class="progress-none">Nothing in progress.</p>` : ""}
    </section>`;
  }).join("");
}

function shownProjects() {
  return PROJECTS.filter((p) => state.shown.has(p.id));
}

function progressCount() {
  return state.cards.filter((c) => state.shown.has(c.project)).length;
}

function renderGroups() {
  return shownProjects().map((p) => {
    const cards = state.cards.filter((c) => c.project === p.id);
    return `
    <section class="progress-project" aria-label="${esc(p.name)}">
      ${renderHeading(p)}
      ${cards.length === 0 ? `<p class="progress-none">Nothing in progress.</p>` : `
      <ul class="tiles">${cards.map((c) => `<li>${renderMini(c, p)}</li>`).join("")}</ul>`}
    </section>`;
  }).join("");
}

/** A project's heading: its dot and name, then Chat and Ideas. */
function renderHeading(p) {
  const ideas = state.ideas.filter((i) => i.project === p.id).length;
  return `
      <div class="php">
        <h3 class="php-name" data-project-color="${p.color}"><span class="dot"></span><span>${esc(p.name)}</span></h3>
        <a href="#" class="php-link" data-act="elsewhere" data-what="${esc(p.name)}'s chats" ${p.chatAsks ? 'data-asks title="A chat is asking you"' : ""}>Chat${p.chatAsks ? '<span aria-hidden="true"> ●</span>' : ""}</a>
        <a href="#" class="php-link" data-act="ideas" data-project="${p.id}" ${ideas ? `aria-label="Ideas, ${ideas}"` : ""}>Ideas${ideas ? `<span class="php-count">${ideas}</span>` : ""}</a>
      </div>`;
}

function renderProgress() {
  const count = progressCount();
  return `
  <aside class="progress" aria-label="In progress">
    <div class="progress-heading">
      <h2 class="progress-title">In progress</h2>${count ? `<span class="progress-count">${count}</span>` : ""}
    </div>
    ${renderGroups()}
  </aside>`;
}

/** A mini tile; on a phone it also names its project, small, above the title. */
function renderMini(card, p, phone) {
  const at = LANES.indexOf(card.lane);
  const segs = LANES.map((_, i) => `<li class="segment" data-status="${i < at ? "past" : i === at ? "current" : "future"}"></li>`).join("");
  const badge = card.waiting
    ? `<span class="badge" data-tone="needs-you">● needs you</span>`
    : `<span class="badge" data-tone="working">▶ working</span>`;
  return `
  <a href="#" class="mini" data-project-color="${p.color}" data-act="card" data-title="${esc(card.title)}">
    ${phone ? `<span class="card-project"><span class="dot"></span>${esc(p.name)}</span>` : ""}
    <span class="mini-title">${esc(card.title)}</span>
    <span class="mini-meta"><span class="mini-lane">${LANE_NAME[card.lane]}</span><ul class="strip" aria-hidden="true">${segs}</ul>${badge}</span>
  </a>`;
}

/** A Home entry; on a phone its project is a small mark in the top line, and the title gets a line of its own. */
function renderEntry(e, phone) {
  const p = project(e.project);
  const asked = e.kind === "question";
  return `
  <article class="entry" data-project-color="${p.color}" data-entry="${e.id}">
    <div class="entry-top">
      <span class="entry-tag">${esc(e.tag)}</span>
      ${phone ? `<span class="card-project"><span class="dot"></span>${esc(p.name)}</span>` : ""}
      <span class="entry-title">${phone ? "" : `${esc(p.name)} · `}<a href="#" data-act="card" data-title="${esc(e.title)}">${esc(e.title)}</a></span>
      <span class="entry-ago">${ago(e.minutes)}</span>
    </div>
    ${asked ? renderQuestion(e) : `<p class="entry-text">${esc(e.text)}</p>`}
    ${e.app ? renderApp(e.app) : ""}
    ${e.mockup ? `<p class="entry-app"><a href="#" data-act="mockup">Open the mockup ↗</a></p>` : ""}
    ${asked ? "" : state.landing === e.id ? renderLand(e) : renderActions(e)}
  </article>`;
}

function renderApp(a) {
  if (!state.remote) {
    return `<p class="entry-app"><a href="#" data-act="elsewhere" data-what="The card's app">http://localhost:${a.port}</a></p>`;
  }
  // Over Meshnet the phone can't open the desktop's localhost, so the link becomes a line.
  return `<p class="entry-app-line">The app runs on your desktop, at <code>localhost:${a.port}</code>.</p>`;
}

function renderActions(e) {
  return `
    <div class="entry-actions">
      ${e.actions.map((a, i) => `
        <button type="button" class="button" data-compact data-variant="${a.primary ? "primary" : "secondary"}"
          data-act="action" data-entry="${e.id}" data-i="${i}">${esc(a.label)}</button>`).join("")}
      <a href="#" class="entry-link" data-secondary data-act="card" data-title="${esc(e.title)}">${esc(e.link)}</a>
    </div>`;
}

function renderLand(e) {
  return `
    <div class="land" role="group" aria-label="Land ${esc(e.title)} on main">
      <p class="land-heading">Land <em>${esc(e.title)}</em> on main?</p>
      <p class="land-muted">One commit on top of origin/main, from 12 checkpoints. The tests run on it before the push.</p>
      <div class="row-actions">
        <button type="button" class="button" data-variant="primary" data-compact data-act="land" data-entry="${e.id}">Land on main</button>
        <button type="button" class="button" data-compact data-act="land-cancel">Cancel</button>
      </div>
    </div>`;
}

function renderQuestion(e) {
  const q = e.pending;
  const chatting = state.chatting === e.id;
  const legend = `<span class="chip">${esc(q.header)}</span><span class="pending-text">${q.keeper ? esc(q.question) : md(q.question)}</span>`;
  if (chatting) {
    return `
    <div class="pending">
      <div class="pending-question"><div class="pending-legend">${legend}</div></div>
      <label class="pending-label" for="chat-${e.id}">Your message</label>
      <textarea id="chat-${e.id}" class="pending-message" rows="3" data-field="chat" data-entry="${e.id}">${esc(state.message)}</textarea>
      <div class="pending-options pending-send">
        <button type="button" class="button" data-variant="primary" data-act="chat-send" data-entry="${e.id}" ${state.message.trim() ? "" : "disabled"}>Send</button>
        <button type="button" class="button" data-act="chat-back">Back to the question</button>
      </div>
    </div>`;
  }
  const picked = state.picks[e.id];
  const complete = !!picked || !!(state.free[e.id] || "").trim();
  const keeper = q.keeper
    ? `
      <div class="parts">
        <div class="part"><p class="part-label">What the spec says</p><p>${esc(q.keeper.spec)}</p></div>
        <div class="part"><p class="part-label">What was built</p><p>${esc(q.keeper.built)}</p></div>
        <div class="part"><p class="part-label">The spec keeper recommends</p><p>${esc(q.keeper.advice)}</p></div>
      </div>
      <details class="fold"><summary>Details</summary>
        <div class="parts"><p class="land-muted">Reported in Check</p><p><strong>Export</strong></p>
        <p>The spec puts Export map… in the File menu. The build added a toolbar button instead.</p></div>
      </details>`
    : "";
  const options = q.options.map((o) => {
    const recommended = q.keeper && o.label === q.keeper.recommended;
    const button = `
      <button type="button" class="button${recommended ? " pending-recommended" : ""}" data-compact
        aria-pressed="${picked === o.label}" title="${esc(o.description)}"
        data-act="pick" data-entry="${e.id}" data-option="${esc(o.label)}">
        <span class="option-label">${esc(o.label)}</span><span class="option-desc">${md(o.description)}</span>
      </button>`;
    return recommended ? `<span class="pending-choice">${button}<span class="badge">Recommended</span></span>` : button;
  }).join("");
  const send = q.offersSignoff
    ? `<button type="button" class="button" data-act="send" data-entry="${e.id}" ${complete ? "" : "disabled"}
         title="Send your answers. Once the review is applied, you press Sign off.">Send</button>
       <button type="button" class="button" data-act="send" data-signoff data-entry="${e.id}" ${complete ? "" : "disabled"}
         title="Send your answers. Once the review is applied, the card signs off and goes to Plan.">Send &amp; sign off</button>`
    : `<button type="button" class="button" data-variant="primary" data-act="send" data-entry="${e.id}" ${complete ? "" : "disabled"}>Send</button>`;
  return `
    <div class="pending">
      <fieldset class="pending-question">
        <legend class="pending-legend">${legend}</legend>
        ${keeper}
        <div class="pending-options">${options}</div>
        <ul class="pending-descriptions">
          ${q.options.map((o) => `<li><strong>${esc(o.label)}:</strong> ${md(o.description)}</li>`).join("")}
        </ul>
        <input class="pending-free" type="text" placeholder="Or answer in your own words"
          aria-label="Your own words for: ${esc(q.question)}" data-field="free" data-entry="${e.id}" value="${esc(state.free[e.id] || "")}" />
      </fieldset>
      <div class="pending-options pending-send">
        ${send}
        ${q.chatAbout ? `<button type="button" class="button" data-act="chat-open" data-entry="${e.id}">Chat about this</button>` : ""}
      </div>
    </div>`;
}

// ── Ideas ────────────────────────────────────────────────────────────────────

function renderIdeas() {
  const p = project(state.project);
  const ideas = state.ideas.filter((i) => i.project === p.id);
  return `
  <main class="ideas">
    <div class="ideas-head">
      <p class="ideas-project" data-project-color="${p.color}"><span class="dot"></span>${esc(p.name)}</p>
      <div class="ideas-title-line"><h1 class="ideas-title">Ideas</h1>${ideas.length ? `<span class="ideas-count">${ideas.length}</span>` : ""}</div>
    </div>
    <form data-form="addidea">
      <input class="add-idea" type="text" placeholder="Add an idea" aria-label="Add an idea to ${esc(p.name)}" data-field="addidea" />
    </form>
    ${state.started && state.started.project === p.id ? `
      <p class="ideas-started" role="status">“${esc(state.started.title)}” is in Refine now. <a href="#" data-act="card" data-title="${esc(state.started.title)}">Open the card</a></p>` : ""}
    ${ideas.length === 0 ? `<p class="home-empty">No ideas yet.</p>` : `
    <ul class="ideas-list">${ideas.map((i) => renderIdea(i, p)).join("")}</ul>`}
  </main>`;
}

function renderIdea(idea, p) {
  const mode = state.ideaMode && state.ideaMode.id === idea.id ? state.ideaMode : null;
  if (mode && mode.mode === "edit") {
    const can = mode.title.trim() && mode.text.trim() && (mode.title !== idea.title || mode.text !== idea.text);
    return `
    <li class="idea" data-project-color="${p.color}">
      <form class="newidea-form-inline" data-form="edit" data-idea="${idea.id}" aria-label="Edit this idea">
        <div class="ideas-list">
          <label class="field">Title<input type="text" class="control" data-field="edit-title" value="${esc(mode.title)}" /></label>
          <label class="field">Idea<textarea class="control" rows="4" data-field="edit-text">${esc(mode.text)}</textarea></label>
          <div class="row-actions idea-actions">
            <button type="submit" class="button" data-variant="primary" data-compact data-role="save" ${can ? "" : "disabled"}>Save</button>
            <button type="button" class="button" data-compact data-act="idea-view">Cancel</button>
          </div>
        </div>
      </form>
    </li>`;
  }
  return `
  <li class="idea" data-project-color="${p.color}">
    <a href="#" class="idea-title" data-act="card" data-title="${esc(idea.title)}">${esc(idea.title)}</a>
    <p class="idea-text">${esc(idea.text)}</p>
    ${idea.chat ? `<p class="idea-from">From the chat <a href="#" data-act="elsewhere" data-what="The chat">${esc(idea.chat)}</a></p>` : ""}
    ${mode && mode.mode === "delete" ? `
      <div class="idea-confirm" role="group" aria-label="Delete this idea">
        <p class="idea-question">Delete this idea?</p>
        <div class="row-actions">
          <button type="button" class="button" data-variant="primary" data-compact data-act="idea-delete" data-idea="${idea.id}">Delete</button>
          <button type="button" class="button" data-compact data-act="idea-view">Cancel</button>
        </div>
      </div>` : `
      <div class="idea-actions">
        <button type="button" class="button" data-variant="primary" data-compact data-act="idea-start" data-idea="${idea.id}">Start</button>
        <button type="button" class="button" data-compact data-act="idea-edit" data-idea="${idea.id}">Edit</button>
        <button type="button" class="idea-delete" data-act="idea-ask-delete" data-idea="${idea.id}">Delete</button>
      </div>`}
  </li>`;
}

// ── Pairing ──────────────────────────────────────────────────────────────────

function renderPair() {
  const brand = `<p class="pair-brand">${MARK}<span>Claude Hive</span></p>`;
  if (state.pair === "link-ok") {
    return `
    <main class="pair">
      ${brand}
      <section class="pair-panel panel">
        <h1 class="pair-title">This phone is paired</h1>
        <p class="pair-ok" role="status">✓ Paired with the hive on your desktop.</p>
        <p class="pair-text">It stays signed in until you press Sign out all phones, or turn Remote access off, in Settings on your desktop.</p>
        <button type="button" class="button" data-variant="primary" data-act="home">Go to Home</button>
      </section>
    </main>`;
  }
  const lead = {
    passphrase: `<p class="pair-text">This phone isn't paired with the hive yet. On your desktop, open Settings, and press <strong>Pair a phone</strong> under Remote access. Then scan its code with this phone, or type its passphrase here.</p>`,
    "link-used": `<p class="pair-error" role="alert">This pairing link has been used, or it's more than 10 minutes old.</p>
      <p class="pair-text">Press <strong>Pair a phone</strong> in Settings on your desktop for a new one, or type the passphrase it shows here.</p>`,
    "signed-out": `<p class="pair-error" role="alert">This phone was signed out on your desktop.</p>
      <p class="pair-text">Pair it again to get back in: press <strong>Pair a phone</strong> in Settings on your desktop, then scan its code or type its passphrase here.</p>`,
  }[state.pair];
  return `
  <main class="pair">
    ${brand}
    <form class="pair-panel panel" data-form="pair" aria-label="Pair this phone">
      <h1 class="pair-title">Pair this phone</h1>
      ${lead}
      <label class="field">Passphrase
        <input type="text" class="control pair-input" data-field="passphrase" autocomplete="off" autocapitalize="none"
          spellcheck="false" placeholder="four words" />
      </label>
      ${state.pairError ? `<p class="pair-error" role="alert">That passphrase doesn't match, or it's more than 10 minutes old. Press Pair a phone on your desktop for a new one.</p>` : ""}
      <button type="submit" class="button" data-variant="primary">Pair</button>
      <p class="pair-note">A passphrase works once, for 10 minutes. Hint for the mockup: <code>${PASSPHRASE}</code></p>
    </form>
  </main>`;
}

// ── Render and events ────────────────────────────────────────────────────────

function render() {
  document.documentElement.setAttribute("data-theme", state.theme);
  if (state.screen === "pair") {
    app.innerHTML = renderPair();
  } else {
    app.innerHTML = renderHeader() + (state.screen === "ideas" ? renderIdeas() : renderHome());
  }
}

function go(screen, extra) {
  Object.assign(state, { screen, menu: false, newIdea: null, landing: null, ideaMode: null }, extra || {});
  if (screen !== "ideas") state.started = null;
  render();
  window.scrollTo(0, 0);
  try {
    parent.postMessage({ type: "screen", screen: state.screen }, "*");
  } catch (_) {
    /* opened on its own */
  }
}

/** An answered or pressed entry leaves Home, and its mini tile turns ▶ working. */
function removeEntry(id) {
  const gone = state.entries.find((e) => e.id === id);
  state.entries = state.entries.filter((e) => e.id !== id);
  const card = gone && state.cards.find((c) => c.title === gone.title);
  if (card) card.waiting = false;
}

document.addEventListener("click", (event) => {
  const el = event.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  // Checkboxes keep their own click; everything else is a mockup link or button.
  if (act !== "filter" && act !== "filter-all") event.preventDefault();
  const id = el.dataset.entry;
  const entry = state.entries.find((e) => e.id === id);

  switch (act) {
    case "home":
      go("home");
      break;
    case "ideas":
      go("ideas", { project: el.dataset.project });
      break;
    case "elsewhere":
      state.menu = false;
      render();
      toast(`${el.dataset.what} opens as today: it isn't laid out for a phone.`);
      break;
    case "card":
      toast(`Opens “${el.dataset.title}” on its card page, which isn't laid out for a phone.`);
      break;
    case "mockup":
      toast("Opens the designer's mockup in a new tab.");
      break;
    case "by":
      state.homeBy = el.dataset.by;
      render();
      break;
    case "menu":
      state.menu = !state.menu;
      state.newIdea = null;
      render();
      break;
    case "newidea":
      state.menu = false;
      state.newIdea = state.newIdea ? null : { projectId: shownProjects().length === 1 ? shownProjects()[0].id : "", title: "", text: "" };
      render();
      if (state.newIdea) focusNewIdea();
      break;
    case "close-sheets":
      state.menu = false;
      state.newIdea = null;
      render();
      break;
    case "filter":
      if (el.checked) state.shown.add(el.dataset.project);
      else state.shown.delete(el.dataset.project);
      if (state.shown.size === 0) state.shown = new Set(PROJECTS.map((p) => p.id));
      render();
      break;
    case "filter-all":
      state.shown = new Set(PROJECTS.map((p) => p.id));
      render();
      break;
    case "pick":
      state.picks[id] = state.picks[id] === el.dataset.option ? undefined : el.dataset.option;
      render();
      break;
    case "send": {
      const signoff = el.hasAttribute("data-signoff");
      removeEntry(id);
      render();
      toast(signoff ? "Sent. Once the review is applied, the card signs off and goes to Plan." : entry.sentTo);
      break;
    }
    case "chat-open":
      state.chatting = id;
      state.message = "";
      render();
      document.getElementById(`chat-${id}`)?.focus();
      break;
    case "chat-back":
      state.chatting = null;
      render();
      break;
    case "chat-send":
      removeEntry(id);
      state.chatting = null;
      render();
      toast("Sent. The question closes, and the spec writer replies in the card's Spec chat.");
      break;
    case "action": {
      const action = entry.actions[Number(el.dataset.i)];
      if (action.land) {
        state.landing = id;
        render();
        break;
      }
      removeEntry(id);
      render();
      toast(action.toast);
      break;
    }
    case "land":
      removeEntry(id);
      state.landing = null;
      render();
      toast("Landing on main: the card shows ▶ working until it's on main.");
      break;
    case "land-cancel":
      state.landing = null;
      render();
      break;
    case "idea-start": {
      const idea = state.ideas.find((i) => i.id === el.dataset.idea);
      state.ideas = state.ideas.filter((i) => i !== idea);
      state.cards.push({ id: `c${state.seq++}`, project: idea.project, title: idea.title, lane: "refine", waiting: false });
      state.started = idea;
      state.ideaMode = null;
      render();
      break;
    }
    case "idea-edit": {
      const idea = state.ideas.find((i) => i.id === el.dataset.idea);
      state.ideaMode = { id: idea.id, mode: "edit", title: idea.title, text: idea.text };
      render();
      break;
    }
    case "idea-ask-delete":
      state.ideaMode = { id: el.dataset.idea, mode: "delete" };
      render();
      break;
    case "idea-delete":
      state.ideas = state.ideas.filter((i) => i.id !== el.dataset.idea);
      state.ideaMode = null;
      render();
      toast("Idea deleted.");
      break;
    case "idea-view":
      state.ideaMode = null;
      render();
      break;
  }
});

function focusNewIdea() {
  const n = state.newIdea;
  const sel = n.projectId === "" ? '[data-field="ni-project"]' : n.title ? '[data-field="ni-text"]' : '[data-field="ni-title"]';
  app.querySelector(sel)?.focus();
}

// Typing updates the state and the buttons it greys, without a render, so the field keeps its focus.
document.addEventListener("input", (event) => {
  const el = event.target;
  const field = el.dataset.field;
  if (!field) return;
  if (field.startsWith("ni-")) {
    const key = { "ni-project": "projectId", "ni-title": "title", "ni-text": "text" }[field];
    state.newIdea[key] = el.value;
    app.querySelector('[data-role="add"]').disabled = !canAdd();
  } else if (field === "free") {
    state.free[el.dataset.entry] = el.value;
    const complete = !!state.picks[el.dataset.entry] || !!el.value.trim();
    el.closest(".pending").querySelectorAll('[data-act="send"]').forEach((b) => (b.disabled = !complete));
  } else if (field === "chat") {
    state.message = el.value;
    el.closest(".pending").querySelector('[data-act="chat-send"]').disabled = !el.value.trim();
  } else if (field === "edit-title" || field === "edit-text") {
    const m = state.ideaMode;
    m[field === "edit-title" ? "title" : "text"] = el.value;
    const idea = state.ideas.find((i) => i.id === m.id);
    const can = m.title.trim() && m.text.trim() && (m.title !== idea.title || m.text !== idea.text);
    el.closest("form").querySelector('[data-role="save"]').disabled = !can;
  }
});

// Enter in a text box presses its button; Shift+Enter is a new line (DESIGN-PRINCIPLES.md, Keys).
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && (state.menu || state.newIdea)) {
    state.menu = false;
    state.newIdea = null;
    render();
    return;
  }
  const el = event.target;
  if (event.key !== "Enter" || event.shiftKey || el.tagName !== "TEXTAREA" || event.isComposing) return;
  event.preventDefault();
  const button = el.dataset.field === "chat"
    ? el.closest(".pending").querySelector('[data-act="chat-send"]')
    : el.closest("form")?.querySelector('[type="submit"]');
  if (button && !button.disabled) button.click();
});

document.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  const kind = form.dataset.form;
  if (kind === "newidea") {
    if (!canAdd()) return;
    const n = state.newIdea;
    state.ideas.push({ id: `i${state.seq++}`, project: n.projectId, title: n.title.trim(), text: n.text.trim(), chat: null });
    state.newIdea = null;
    render();
    toast(`Added to ${project(n.projectId).name}'s ideas.`);
  } else if (kind === "addidea") {
    const input = form.querySelector("input");
    state.menu = false;
    state.newIdea = { projectId: state.project, title: input.value.trim(), text: "" };
    render();
    focusNewIdea();
  } else if (kind === "edit") {
    const m = state.ideaMode;
    const idea = state.ideas.find((i) => i.id === m.id);
    idea.title = m.title.trim();
    idea.text = m.text.trim();
    state.ideaMode = null;
    render();
  } else if (kind === "pair") {
    const typed = form.querySelector("input").value.trim().toLowerCase().replace(/[\s-]+/g, " ");
    if (typed === PASSPHRASE) {
      state.pair = "link-ok";
      state.pairError = false;
    } else {
      state.pairError = true;
    }
    render();
  }
});

// The frame's width crosses 40rem: Home swaps between its two layouts.
phoneQuery.addEventListener("change", render);

// The viewer's controls.
window.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type !== "set") return;
  const { screen, ...rest } = data;
  Object.assign(state, rest);
  if (rest.pair) state.pairError = false;
  if (screen && screen !== state.screen) go(screen);
  else render();
});

// Opened on its own: #screen=ideas&theme=dark&homeBy=project&pair=link-used
(function fromHash() {
  const params = new URLSearchParams(location.hash.slice(1));
  for (const key of ["screen", "theme", "homeBy", "pair", "project"]) {
    if (params.get(key)) state[key] = params.get(key);
  }
  if (params.get("remote") === "false") state.remote = false;
})();

render();
