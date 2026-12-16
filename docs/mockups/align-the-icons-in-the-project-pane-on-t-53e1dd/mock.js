/* The mockup's script: the control bar, the project mark in each method, and the parts of Home's column. */
(function () {
  "use strict";

  /* The line icons the column uses, copied from packages/frontend/src/icons/svg/ */
  const LINE = {
    folder:
      '<path d="M3 7.7C3 6.585 3 5.879 3.439 5.439C3.879 5 4.585 5 5.7 5L7.923 5C8.45 5 8.825 5 9.123 5.151C9.422 5.302 9.643 5.605 9.955 6.03L10.915 7.338C11.115 7.611 11.257 7.806 11.449 7.903C11.641 8 11.882 8 12.221 8L16.5 8C18.357 8 19.536 8 20.268 8.732C21 9.464 21 10.643 21 12.5L21 13.6C21 15.829 21 17.243 20.121 18.121C19.243 19 17.829 19 15.6 19L8.4 19C6.171 19 4.757 19 3.879 18.121C3 17.243 3 15.829 3 13.6Z"/><path d="M7.4 12L16.6 12"/>',
    hand: '<path d="M8 12.757V6.5A1.5 1.5 0 0 1 11 6.5V5.5A1.5 1.5 0 0 1 14 5.5V6.5A1.5 1.5 0 0 1 17 6.5V8.5A1.5 1.5 0 0 1 20 8.5V14A6 6 0 0 1 14 20H11L4.438 13.438A1.5 1.5 0 0 1 6.559 11.317Z"/><path d="M11 6.5L11 12M14 6.5L14 12M17 8.5L17 12"/>',
    down: '<path d="M6 9.5L12 15.5L18 9.5"/>',
    right: '<path d="M9.5 18L15.5 12L9.5 6"/>',
  };

  function line(name, size) {
    return `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="lineicon" data-size="${size || "base"}">${LINE[name]}</svg>`;
  }

  const ICONS = Object.fromEntries(window.HIVE_ICONS.map((icon) => [icon.id, icon]));
  let uid = 0;

  /* The state every page shares, kept in this browser when it can be */
  const KEY = "hive-mock-marks";
  const state = Object.assign({ skin: "andon", theme: "light", guides: true }, read(), { edge: "flush" });
  function read() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "{}");
    } catch {
      return {};
    }
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* a sandboxed page may have no storage; the controls still work for this visit */
    }
  }

  /**
   * A project's mark, drawn as ProjectMark draws it, in one of three methods:
   * today, as the files are; a, same box; b, same weight. With edge "flush", the ink's left edge moves to the box's
   * left edge (a and b only).
   */
  function mark(iconId, color, size, method, edge) {
    const icon = ICONS[iconId];
    const u = `u${++uid}-`;
    let inner = icon.svg.replaceAll("{u}", u);
    const t = method === "a" || method === "b" ? icon[method] : null;
    if (t) {
      inner = `<g transform="translate(${t.tx} ${t.ty}) scale(${t.s})">${inner}</g>`;
      if (edge === "flush") inner = `<g transform="translate(${-t.x0} 0)">${inner}</g>`;
    }
    const today = icon.today;
    const title =
      `${icon.id} · ink covers ${Math.round(today.cov * 100)}% of the box` +
      (t ? ` · scaled ${t.s.toFixed(2)}×` : "");
    return `<span class="mark" data-project-color="${color}" data-size="${size}" title="${title}"><svg viewBox="0 0 16 16" aria-hidden="true">${inner}</svg></span>`;
  }

  /* The mark in its slot: the slot holds the mark's width in the row. In A and B it is a zero-height box on the name's
     baseline, and the mark hangs from it, its centre on the name's centre. */
  function slot(iconId, color, size, method, edge) {
    return `<span class="slot" data-size="${size}">${mark(iconId, color, size, method, edge)}</span>`;
  }

  /* The projects on the owner's Home, in its order, with their real colours and icons */
  const PROJECTS = [
    { name: "claude-hive", color: "rust", icon: "beehive", ideas: 9, next: "Spec's bar names the right blocker while a question waits", tiles: [["Project marks the same size and in line with their names", "Mockup", 2], ["Hive mark in the phone's status bar", "Spec", 3, [2, 4]]] },
    { name: "villa-ultima", color: "green", icon: "home" },
    { name: "elicitor", color: "purple", icon: "coffee", ideas: 2, tiles: [["Maria's last answers into the plugin, and close the page", "Build", 5, [2]]] },
    { name: "glitterfest", color: "mint", icon: "party-popper" },
    { name: "gotm-builder", color: "mint", icon: "flame" },
    { name: "hallebrews-plugin", color: "gold", icon: "flask" },
    { name: "hallebrews.beer", color: "gold", icon: "beer" },
    { name: "remarkable-sketcher", color: "sage", icon: "file-text" },
  ];

  /* The clau-apps folder's projects, for the phone's list and the filter */
  const FOLDER = [
    ["clau-appkit", "sky", "cube"],
    ["clauday", "blue", "smile"],
    ["claudoes", "blue", "list-checks"],
    ["clauffee", "blue", "coffee"],
    ["claufocus", "blue", "timer"],
    ["clauhealth", "blue", "heart-pulse"],
    ["claulift", "blue", "dumbbell"],
    ["claumove", "blue", "person-standing"],
  ];

  function strip(current, skipped, slim) {
    let html = `<span class="${slim ? "slim" : "strip"}" aria-hidden="true">`;
    for (let i = 0; i < 10; i++) {
      const s = (skipped || []).includes(i) ? "skipped" : i < current ? "past" : i === current ? "current" : "future";
      html += `<i data-s="${s}"></i>`;
    }
    return html + "</span>";
  }

  function tile([title, lane, current, skipped], phone) {
    return `<li class="tile"><span class="ttitle">${title}</span><span class="lane">${lane}</span>${strip(current, skipped, phone)}</li>`;
  }

  function folderRow() {
    return `<div class="folder">
      <span class="fslot"><span class="fmark">${line("folder")}</span></span>
      <span class="fname">clau-apps</span>
      <span class="lamp">${line("hand")}</span>
      <span class="open">${line("right")}</span>
      <span class="counts">14 projects · 10 in progress</span>
    </div>`;
  }

  function heading(p, method, edge, size) {
    return `<div class="heading">
      <div class="htitle" data-size="${size === "row" ? "row" : "heading"}">${slot(p.icon, p.color, size === "row" ? "sm" : "lg", method, edge)}<h3><span class="cline"></span>${p.name}</h3></div>
      <span class="actions"><span class="btn">Chat</span><span class="btn">Ideas${p.ideas ? `<span class="count">${p.ideas}</span>` : ""}</span>${size === "row" ? "" : `<span class="btn fold">${line("down", "md")}</span>`}</span>
    </div>`;
  }

  function column(method, edge, opts) {
    const phone = opts && opts.phone;
    let html = `<div class="column">`;
    if (!phone) html += `<div class="colhead"><span class="title">In progress</span><span class="count">15</span></div>`;
    html += folderRow();
    for (const p of PROJECTS) {
      html += `<section class="project">${heading(p, method, edge)}`;
      if (p.next) html += `<span class="next">Next: ${p.next}</span>`;
      html += p.tiles ? `<ul class="tiles">${p.tiles.map((t) => tile(t, phone)).join("")}</ul>` : `<span class="none">Nothing in progress.</span>`;
      html += `</section>`;
    }
    html += `</div>`;
    return html;
  }

  /* The card page's band (md) and the Projects filter (sm), in the same method */
  function elsewhere(method, edge) {
    const band = (p) => `<div class="band">${slot(p.icon, p.color, "md", method, edge)}<span><span class="cline"></span>${p.name}</span></div>`;
    const row = (p) => `<div class="filterrow"><span class="box"></span>${slot(p.icon, p.color, "sm", method, edge)}<span><span class="cline"></span>${p.name}</span></div>`;
    const some = [PROJECTS[0], PROJECTS[3], PROJECTS[4], PROJECTS[7]];
    return `<div class="elsewhere">
      <div><h4>The card page's band, 20px</h4><div class="filterlist">${some.map(band).join("")}</div></div>
      <div><h4>The Projects filter, 16px</h4><div class="filterlist">${some.map(row).join("")}</div></div>
    </div>`;
  }

  /* ---------- The control bar ---------- */

  function seg(name, options, value) {
    return `<span class="seg" role="group" aria-label="${name}">${options
      .map(([v, label]) => `<button type="button" data-ctl="${name}" data-v="${v}" aria-pressed="${v === value}">${label}</button>`)
      .join("")}</span>`;
  }

  function bar(page, extra) {
    const pages = [
      ["index.html", "Home column"],
      ["icons.html", "Every icon"],
      ["phone.html", "Phone"],
      ["critique.html", "Critique"],
    ];
    return `<div class="mockbar">
      <span class="tag">Mockup</span>
      <nav>${pages.map(([href, label]) => `<a href="${href}"${href === page ? ' aria-current="page"' : ""}>${label}</a>`).join("")}</nav>
      <label>Skin <select data-ctl="skin">
        ${[["andon", "Andon"], ["fluent", "Fluent calm"], ["swiss", "Swiss precision"], ["legible", "Hyperlegible"]]
          .map(([v, l]) => `<option value="${v}"${v === state.skin ? " selected" : ""}>${l}</option>`)
          .join("")}
      </select></label>
      ${seg("theme", [["light", "Light"], ["dark", "Dark"]], state.theme)}
      <label>Guides ${seg("guides", [[true, "On"], [false, "Off"]], state.guides)}</label>
      ${extra || ""}
    </div>`;
  }

  function applyRoot() {
    const root = document.documentElement;
    if (state.skin === "andon") root.removeAttribute("data-skin");
    else root.dataset.skin = state.skin;
    root.dataset.theme = state.theme;
    if (state.guides) root.dataset.guides = "";
    else root.removeAttribute("data-guides");
  }

  function header() {
    return `<header class="header" data-shell>
      <span class="brand">Claude Hive</span>
      <span class="navitem" aria-current="page">Home <span class="mono">9</span></span>
      <span class="navitem">Board</span>
      <span class="navitem">Next</span>
    </header>`;
  }

  /**
   * Starts a page: draws the bar and calls render() on every change.
   * extra: more controls as [name, options, value] for seg().
   */
  function start(page, render, extras) {
    const mount = document.getElementById("bar");
    function draw() {
      applyRoot();
      const extra = (extras || []).map(([name, options]) => `<label>${options.label} ${seg(name, options.values, state[name])}</label>`).join("");
      mount.innerHTML = bar(page, extra);
      render(state);
    }
    mount.addEventListener("change", (e) => {
      if (e.target.dataset.ctl === "skin") {
        state.skin = e.target.value;
        save();
        draw();
      }
    });
    mount.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-ctl]");
      if (!b) return;
      const name = b.dataset.ctl;
      const raw = b.dataset.v;
      state[name] = raw === "true" ? true : raw === "false" ? false : raw;
      save();
      draw();
    });
    for (const [name, options] of extras || []) if (!(name in state)) state[name] = options.initial;
    draw();
  }

  window.Mock = { mark, slot, column, elsewhere, header, heading, folderRow, tile, strip, start, state, PROJECTS, FOLDER, ICONS, line };
})();
