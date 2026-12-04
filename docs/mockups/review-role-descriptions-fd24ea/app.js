// The Role prompts page, as the mockup draws it. Today's roles come from today.js (GET /api/roles on 2026-12-03);
// the proposed texts and the shared rules from proposed.js.

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const S = { texts: "proposed", theme: "light", menu: false };

const LANE_NAME = {
  ideas: "Ideas", refine: "Refine", mockup: "Mockup", spec: "Spec", plan: "Plan", build: "Build", check: "Check",
  tryit: "Try it", ship: "Ship",
};
// Roles that ride in another session's message, at its top, rather than starting a session of their own.
const RIDERS = ["spec-keeper", "feedback-reader", "spec-amender", "idea-draft", "phases-draft"];

const capitalise = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const displayName = (name) => capitalise(name.replace(/-/g, " "));
const laneName = (lane) => (lane ? LANE_NAME[lane] ?? lane : "Across lanes");

// ---------------------------------------------------------------------------------------------------------------
// A small Markdown reader: paragraphs, nested lists, **bold** and `code`. Enough for the role files.

function inline(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function listHtml(items) {
  let html = "<ul>";
  let i = 0;
  while (i < items.length) {
    const item = items[i];
    const children = [];
    let j = i + 1;
    while (j < items.length && items[j].level > item.level) children.push(items[j++]);
    html += `<li>${inline(item.text)}${children.length ? listHtml(children) : ""}</li>`;
    i = j;
  }
  return html + "</ul>";
}

function markdown(text) {
  const out = [];
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split("\n");
    const para = [];
    const items = [];
    for (const line of lines) {
      const m = line.match(/^(\s*)- (.*)$/);
      if (m) items.push({ level: Math.floor(m[1].length / 2), text: m[2] });
      else if (items.length) items[items.length - 1].text += " " + line.trim();
      else para.push(line.trim());
    }
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    if (items.length) out.push(listHtml(items));
  }
  return `<div class="rp-md">${out.join("")}</div>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Report and tool fields, as SchemaFields draws them

const WORDS = { string: "text", number: "number", integer: "whole number", boolean: "yes/no" };
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

function childProps(schema) {
  if (isObj(schema.properties)) return schema.properties;
  if (isObj(schema.items)) return childProps(schema.items);
  return null;
}

function typeWords(schema) {
  if (Array.isArray(schema.enum)) return `one of ${schema.enum.map(String).join(", ")}`;
  const t = schema.type;
  const types = Array.isArray(t) ? t : typeof t === "string" ? [t] : [];
  if (!types.length) return "any";
  return types
    .map((one) => {
      if (one === "array") {
        const items = isObj(schema.items) ? schema.items : null;
        if (items && isObj(items.properties)) return types.length === 1 ? "list of" : "list";
        return items ? `list of ${typeWords(items)}` : "list";
      }
      return WORDS[one] ?? one;
    })
    .join(" or ");
}

function fields(schema) {
  const props = isObj(schema.properties) ? schema.properties : null;
  if (!props) return "";
  return `<ul class="rp-fields">${Object.entries(props)
    .map(([name, value]) => {
      const f = isObj(value) ? value : {};
      const nested = childProps(f);
      return `<li><span class="rp-fieldName">${esc(name)}</span> <span class="rp-fieldType">${esc(typeWords(f))}</span>${
        f.description ? `<p class="rp-desc">${esc(f.description)}</p>` : ""
      }${nested ? fields({ properties: nested }) : ""}</li>`;
    })
    .join("")}</ul>`;
}

// ---------------------------------------------------------------------------------------------------------------
// The data the page shows, today or proposed

function roles() {
  return window.ROLES_TODAY.map((r) =>
    r.planned || S.texts === "today" ? r : { ...r, instructions: window.PROPOSED.text(r.name) },
  );
}

const sharedOn = () => S.texts === "proposed";
const sharedFor = (name) => (sharedOn() ? window.PROPOSED.shared.filter((b) => b.roles.includes(name)) : []);

function groups(list) {
  const out = [];
  for (const role of list) {
    const label = laneName(role.lane);
    const last = out[out.length - 1];
    if (last && last.label === label) last.roles.push(role);
    else out.push({ label, roles: [role] });
  }
  return out;
}

function selection() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  if (h.startsWith("shared/") && sharedOn()) {
    const b = window.PROPOSED.shared.find((x) => x.id === h.slice(7));
    if (b) return { shared: b };
  }
  const name = h.startsWith("roles/") ? h.slice(6) : "developer";
  return { role: roles().find((r) => r.name === name) ?? roles().find((r) => r.name === "developer") };
}

// ---------------------------------------------------------------------------------------------------------------
// Pieces

const chip = (text) => `<span class="rp-chip">${esc(text)}</span>`;

function list(sel) {
  const entry = (href, name, meta, current, planned) =>
    `<a href="${href}" class="rp-entry"${current ? ' aria-current="page"' : ""}${planned ? " data-planned" : ""}>
      <span class="rp-entryName">${esc(name)}</span>${meta ? `<span class="rp-entryMeta">${esc(meta)}</span>` : ""}
    </a>`;
  let html = "";
  if (sharedOn()) {
    html += `<div class="rp-group" data-shared><span class="rp-groupLabel">Shared by several roles</span>${window.PROPOSED.shared
      .map((b) =>
        entry(
          `#/shared/${b.id}`,
          b.title,
          b.roles.length === 15 ? "All 15 roles" : `${b.roles.length} roles`,
          sel.shared === b,
        ),
      )
      .join("")}</div>`;
  }
  html += groups(roles())
    .map(
      (g) =>
        `<div class="rp-group"><span class="rp-groupLabel">${esc(g.label)}</span>${g.roles
          .map((r) =>
            entry(`#/roles/${r.name}`, displayName(r.name), r.planned ? "Not written yet" : "", sel.role?.name === r.name, r.planned),
          )
          .join("")}</div>`,
    )
    .join("");
  return `<nav aria-label="Roles" class="rp-list">${html}</nav>`;
}

function sharedPanel(b) {
  const given = b.roles
    .map((name) => `<a class="rp-chip rp-chipLink" href="#/roles/${name}">${esc(displayName(name))}</a>`)
    .join("");
  return `<section class="rp-panel" aria-label="${esc(b.title)}">
    <div class="rp-head">
      <h2 class="rp-roleName">${esc(b.title)}</h2>
      ${chip("Shared")}
      <span class="rp-path">${esc(b.path)}</span>
    </div>
    <div class="rp-given"><span class="rp-givenLabel">Given to</span>${given}</div>
    ${markdown(b.text)}
    <section class="rp-section">
      <h3 class="rp-sectionTitle">Where it goes</h3>
      <p class="rp-desc">Added after each of these roles' own instructions, before the spec format and the project's
      rulebook. A role that rides in another session's message gets it in that message, after its instructions.</p>
    </section>
  </section>`;
}

function rolePanel(r) {
  const title = displayName(r.name);
  const written = !r.error && !r.planned;
  const head = `<div class="rp-head">
      <h2 class="rp-roleName">${esc(title)}</h2>
      ${r.lane ? chip(`${laneName(r.lane)} lane`) : ""}
      ${written && r.model ? chip(capitalise(r.model)) : ""}
      ${written && r.kind ? chip(`${capitalise(r.kind)} session`) : ""}
      ${written ? `<span class="rp-path">roles/${esc(r.name)}.md</span>` : ""}
    </div>`;
  if (r.planned) {
    return `<section class="rp-panel" aria-label="${esc(title)}">${head}
      <p class="rp-note">Not written yet: there's no <code class="rp-code">roles/${esc(r.name)}.md</code>. It comes with
      its lane's slice.</p></section>`;
  }

  const blocks = sharedFor(r.name);
  const rider = RIDERS.includes(r.name);

  const appendedShared =
    blocks.length
      ? blocks
          .map(
            (b) => `<div class="rp-item">
              <div class="rp-itemHead"><a class="rp-itemName" href="#/shared/${b.id}">${esc(b.title)}</a>
              <span class="rp-path">${esc(b.path)}</span></div>
              <p class="rp-desc">${esc(b.gist)}</p></div>`,
          )
          .join("")
      : "";
  const appendedFormat = r.extras
    .map(
      (p) => `<div class="rp-item"><span class="rp-path">${esc(p)}</span>
        <p class="rp-desc">Appended after the instructions, from your spec-format skill.</p></div>`,
    )
    .join("");
  const appended =
    appendedShared || appendedFormat
      ? `<section class="rp-section">
          <h3 class="rp-sectionTitle">Also appended</h3>
          ${appendedShared && rider ? `<p class="rp-desc">This role rides in another session's message, so these ride in that message too, after its instructions.</p>` : ""}
          ${appendedShared}${appendedFormat}
        </section>`
      : "";

  const report = r.report
    ? `<section class="rp-section"><h3 class="rp-sectionTitle">Report</h3>
        <p class="rp-desc">Each turn ends with this report, checked against its schema.</p>${fields(r.report)}</section>`
    : "";
  const tools = r.tools.length
    ? `<section class="rp-section"><h3 class="rp-sectionTitle">Hive tools</h3>${r.tools
        .map(
          (t) => `<div class="rp-item"><span class="rp-toolName">${esc(t.name)}</span>
            <p class="rp-desc">${esc(t.description)}</p>${fields(t.input)}</div>`,
        )
        .join("")}</section>`
    : "";
  const taskTools = r.taskTools
    ? `<section class="rp-section"><h3 class="rp-sectionTitle">Task-list tools</h3>
        <p class="rp-desc">Claude Code's own task-list tools are switched on for these sessions. The card page shows the
        list as the developer's checklist in Build.</p></section>`
    : "";

  return `<section class="rp-panel" aria-label="${esc(title)}">${head}${markdown(r.instructions)}${appended}${report}${tools}${taskTools}</section>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Header, as the app draws it

const ICON_MENU = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/></svg>`;
const ICON_CARET = `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5"/></svg>`;

function header() {
  const menu = S.menu
    ? `<ul class="menu" role="menu">
        <li><a href="#" class="menu__item" data-inert><span class="menu__name">Projects</span><span class="menu__note">Colors, trust, rulebooks and removing a project</span></a></li>
        <li><a href="#/roles/developer" class="menu__item"><span class="menu__name">Role prompts</span><span class="menu__note">What each lane's sessions are told</span></a></li>
        <li><a href="#" class="menu__item" data-inert><span class="menu__name">Settings</span><span class="menu__note">Theme and notifications</span></a></li>
      </ul>`
    : "";
  $("topbar").innerHTML = `
    <a href="#" class="brand" data-inert>
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <polygon class="mark-accent" points="16.00,2.63 22.06,6.13 22.06,13.13 16.00,16.63 9.94,13.13 9.94,6.13" stroke-width="1.5" stroke-linejoin="round" />
        <polygon class="mark-cell" points="8.64,15.38 14.70,18.88 14.70,25.88 8.64,29.38 2.58,25.88 2.58,18.88" stroke-width="1.5" stroke-linejoin="round" />
        <polygon class="mark-cell" points="23.36,15.38 29.42,18.88 29.42,25.88 23.36,29.38 17.30,25.88 17.30,18.88" stroke-width="1.5" stroke-linejoin="round" />
      </svg>
      Claude Hive
    </a>
    <nav class="nav" aria-label="Main">
      <a href="#" class="nav__tab" data-inert>Home <span class="count" aria-label="3 waiting">3</span></a>
      <a href="#" class="nav__tab" data-inert>Board</a>
    </nav>
    <button type="button" class="btn" data-compact data-inert>All projects ${ICON_CARET}</button>
    <div class="topbar__right">
      <a href="#" class="usage" data-inert aria-label="Usage: session 34% used, week 41% used">
        <span class="usage__w"><span class="usage__k">Session</span><span class="meter"><i style="width:34%"></i></span><span class="usage__v">34%</span><span class="usage__reset">2h 10m</span></span>
        <span class="usage__w"><span class="usage__k">Week</span><span class="meter"><i style="width:41%"></i></span><span class="usage__v">41%</span><span class="usage__reset">3d 4h</span></span>
      </a>
      <button type="button" class="btn" data-variant="primary" data-compact data-inert>New idea</button>
      <div class="menu-wrap">
        <button type="button" class="icon-btn" id="menu-toggle" aria-label="Menu" aria-expanded="${S.menu}">${ICON_MENU}</button>
        ${menu}
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------------------------------------------
// The page

function render() {
  document.documentElement.dataset.theme = S.theme;
  header();
  const sel = selection();
  const subtitle = sharedOn()
    ? `What each lane's sessions are told when they start, read from <code class="rp-code">roles/</code> as it is now.
       Rules that several roles share are written once, in <code class="rp-code">roles/shared/</code>, and added after
       each role's own text. A session already running keeps the text it started with. Each project's rulebook, edited
       on Projects, is added last.`
    : `What each lane's sessions are told when they start, read from <code class="rp-code">roles/</code> as it is now.
       A session already running keeps the text it started with. Each project's rulebook, edited on Projects, is added
       after these instructions.`;
  $("view").innerHTML = `<main class="rp-main">
    <div>
      <h1 class="rp-title">Role prompts</h1>
      <p class="rp-subtitle">${subtitle}</p>
      <p class="rp-subtitle">Added to the end of Claude Code's own system prompt. Your CLAUDE.md and settings still
      apply. What the card needs comes in the session's first message.</p>
    </div>
    <div class="rp-layout">
      ${list(sel)}
      ${sel.shared ? sharedPanel(sel.shared) : rolePanel(sel.role)}
    </div>
  </main>`;
  mockBar();
}

function seg(id, key, options, disabled) {
  $(id).innerHTML = options
    .map(
      ([value, label]) =>
        `<button type="button" data-key="${key}" data-value="${value}" aria-pressed="${S[key] === value}"${disabled ? " disabled" : ""}>${label}</button>`,
    )
    .join("");
}

function mockBar() {
  seg("mock-texts", "texts", [["proposed", "Proposed"], ["today", "Today"]]);
  seg("mock-theme", "theme", [["light", "Light"], ["dark", "Dark"]]);
}

function toast(text) {
  const t = $("mock-toast");
  t.textContent = text;
  t.dataset.show = "";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => delete t.dataset.show, 2200);
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-key]");
  if (b && !b.disabled) {
    S[b.dataset.key] = b.dataset.value;
    if (b.dataset.key === "texts") {
      if (location.hash.startsWith("#/shared/") && S.texts === "today") {
        location.hash = "#/roles/developer";
      }
    }
    render();
    return;
  }
  if (e.target.closest("#menu-toggle")) {
    S.menu = !S.menu;
    render();
    return;
  }
  if (e.target.closest("[data-inert]")) {
    e.preventDefault();
    toast("Not part of this mockup: only Role prompts is.");
    return;
  }
  if (S.menu && !e.target.closest(".menu")) {
    S.menu = false;
    render();
  }
});

window.addEventListener("hashchange", () => {
  S.menu = false;
  render();
  window.scrollTo(0, 0);
});

render();
