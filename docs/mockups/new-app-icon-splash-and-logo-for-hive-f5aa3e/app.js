// The mockup's drawing code. Tiles follow clau-appkit/scripts/brand_assets.py: Borealis' 192 grid, a superellipse
// corner reaching 29% along each edge with exponent 2.9, the primary a little lighter at the top-left
// (+0.045 lightness, +0.05 saturation) and the primary at the bottom-right (-0.01 saturation), and one white symbol
// whose frosted part runs from 50% white at its top to 88% at its bottom, as the kit's launcher SVGs draw it.

// ---------- Colour maths, as Python's colorsys does it ----------

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(rgb) {
  return "#" + rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");
}

function rgbToHls(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, l, 0];
  const d = max - min;
  const s = l <= 0.5 ? d / (max + min) : d / (2 - max - min);
  const rc = (max - r) / d;
  const gc = (max - g) / d;
  const bc = (max - b) / d;
  let h;
  if (r === max) h = bc - gc;
  else if (g === max) h = 2 + rc - bc;
  else h = 4 + gc - rc;
  return [((h / 6) % 1 + 1) % 1, l, s];
}

function hlsToRgb(h, l, s) {
  if (s === 0) return [l, l, l];
  const m2 = l <= 0.5 ? l * (1 + s) : l + s - l * s;
  const m1 = 2 * l - m2;
  const v = (hue) => {
    hue = ((hue % 1) + 1) % 1;
    if (hue < 1 / 6) return m1 + (m2 - m1) * hue * 6;
    if (hue < 0.5) return m2;
    if (hue < 2 / 3) return m1 + (m2 - m1) * (2 / 3 - hue) * 6;
    return m1;
  };
  return [v(h + 1 / 3), v(h), v(h - 1 / 3)];
}

function shifted(hex, dl, ds) {
  const [r, g, b] = hexToRgb(hex).map((c) => c / 255);
  const [h, l, s] = rgbToHls(r, g, b);
  const clamp = (x) => Math.min(1, Math.max(0, x));
  return rgbToHex(hlsToRgb(h, clamp(l + dl), clamp(s + ds)).map((c) => c * 255));
}

// ---------- The tile ----------

function superellipsePath(size = 192, extent = 0.29, n = 2.9, steps = 28) {
  const e = extent * size;
  const corners = [
    [e, e, Math.PI],
    [size - e, e, 1.5 * Math.PI],
    [size - e, size - e, 0],
    [e, size - e, 0.5 * Math.PI],
  ];
  const pts = [];
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= steps; i++) {
      const t = start + (i / steps) * (Math.PI / 2);
      const c = Math.cos(t);
      const s = Math.sin(t);
      pts.push([cx + e * Math.sign(c) * Math.abs(c) ** (2 / n), cy + e * Math.sign(s) * Math.abs(s) ** (2 / n)]);
    }
  }
  return "M" + pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L") + "Z";
}

const TILE_PATH = superellipsePath();
let uid = 0;

/** A tile in a colour, with what stands on it: an inline SVG string on the 192 grid. */
function tileSvg(hex, inner) {
  const u = "t" + ++uid;
  const tl = shifted(hex, 0.045, 0.05);
  const br = shifted(hex, 0, -0.01);
  return `<svg viewBox="0 0 192 192" class="tile" aria-hidden="true"><defs><linearGradient id="${u}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${tl}"/><stop offset="1" stop-color="${br}"/></linearGradient></defs><path d="${TILE_PATH}" fill="url(#${u})"/>${inner}</svg>`;
}

// ---------- The hive's symbols, on Borealis' 192 grid ----------

function hex(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = (-90 + 60 * i) * (Math.PI / 180);
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(" ");
}

const CELL = 'stroke="#fff" stroke-width="8" stroke-linejoin="round"';
const BOARD_CARDS = [
  [48, 54], [48, 85], [48, 116],
  [83, 54],
  [118, 54], [118, 85],
];
const card = ([x, y], grow = 0, colour = "") =>
  `<rect x="${x - grow}" y="${y - grow}" width="${26 + 2 * grow}" height="${22 + 2 * grow}" rx="${6 + grow}"${colour ? ` fill="${colour}"` : ""}/>`;

const SYMBOLS = [
  {
    key: "comb",
    name: "Comb",
    tag: "Today's three cells, redrawn",
    says: "The hive's own mark in the family's grammar. The top cell, today's accent, is the frosted part.",
    frostY: [41, 151],
    frost: `<polygon points="${hex(96, 69.8, 24.5)}" ${CELL}/>`,
    solid: `<polygon points="${hex(65.75, 122.2, 24.5)}" ${CELL}/><polygon points="${hex(126.25, 122.2, 24.5)}" ${CELL}/>`,
    parts: [
      `<polygon points="${hex(96, 69.8, 31)}"/>`,
      `<polygon points="${hex(126.25, 122.2, 31)}"/>`,
      `<polygon points="${hex(65.75, 122.2, 31)}"/>`,
    ],
  },
  {
    key: "bee",
    name: "Bee",
    tag: "New",
    says: "A worker bee from above, two stripes cut in its body. The wings are the frosted part.",
    frostY: [37, 154],
    frost: `<g transform="translate(0 5)"><ellipse cx="64" cy="80" rx="29" ry="19" transform="rotate(35 64 80)"/><ellipse cx="128" cy="80" rx="29" ry="19" transform="rotate(-35 128 80)"/><g fill="#000"><ellipse cx="96" cy="112" rx="33" ry="43"/><circle cx="96" cy="62" r="21"/></g></g>`,
    solid: `<g transform="translate(0 5)"><ellipse cx="96" cy="112" rx="27" ry="37"/><g fill="#000"><rect x="60" y="104" width="72" height="9"/><rect x="60" y="124" width="72" height="9"/><circle cx="96" cy="62" r="21"/></g><circle cx="96" cy="62" r="15"/><path d="M90 49Q86 39 77 36M102 49Q106 39 115 36" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/></g>`,
    parts: [
      `<ellipse cx="64" cy="80" rx="31" ry="21" transform="translate(0 5) rotate(35 64 80)"/>`,
      `<ellipse cx="128" cy="80" rx="31" ry="21" transform="translate(0 5) rotate(-35 128 80)"/>`,
      `<ellipse cx="96" cy="117" rx="30" ry="40"/><circle cx="96" cy="67" r="19"/><rect x="70" y="34" width="52" height="22"/>`,
    ],
  },
  {
    key: "skep",
    name: "Skep",
    tag: "New",
    says: "The old woven beehive: a dome of rings with a door, on a frosted board.",
    frostY: [40, 152],
    frost: `<rect x="38" y="138" width="116" height="14" rx="7"/>`,
    solid: `<g transform="translate(0 -4)"><path d="M54 136Q46 136 46 128C46 88 64 44 96 44C128 44 146 88 146 128Q146 136 138 136Z"/><path d="M30 62Q96 68 162 62M30 82Q96 88 162 82M30 102Q96 108 162 102" fill="none" stroke="#000" stroke-width="7"/><path d="M86 137V127A10 10 0 0 1 106 127V137Z" fill="#000"/></g>`,
    parts: [
      `<rect x="30" y="134" width="132" height="22"/>`,
      `<rect x="30" y="99" width="132" height="35"/>`,
      `<rect x="30" y="79" width="132" height="20"/>`,
      `<rect x="30" y="59" width="132" height="20"/>`,
      `<rect x="30" y="30" width="132" height="29"/>`,
    ],
  },
  {
    key: "board",
    name: "Board",
    tag: "New",
    says: "What the hive is for: a kanban board, three lanes of cards. The board is the frosted part.",
    frostY: [44, 148],
    frost: `<rect x="38" y="44" width="116" height="104" rx="20"/><g fill="#000">${BOARD_CARDS.map((c) => card(c, 4)).join("")}</g>`,
    solid: BOARD_CARDS.map((c) => card(c)).join(""),
    parts: [
      `<rect x="40" y="46" width="39" height="100"/>`,
      `<rect x="79" y="46" width="35" height="100"/>`,
      `<rect x="114" y="46" width="38" height="100"/>`,
    ],
  },
];

/** The symbol alone, in one colour: white on a tile, or currentColor where tokens colour it. */
function symbolBody(sym, fill, u) {
  const [y1, y2] = sym.frostY;
  const defs =
    `<linearGradient id="${u}g" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${y1}" y2="${y2}"><stop stop-color="${fill}" stop-opacity=".5"/><stop offset="1" stop-color="${fill}" stop-opacity=".88"/></linearGradient>` +
    `<mask id="${u}f" maskUnits="userSpaceOnUse" x="0" y="0" width="192" height="192"><g fill="#fff">${sym.frost}</g></mask>` +
    `<mask id="${u}s" maskUnits="userSpaceOnUse" x="0" y="0" width="192" height="192"><g fill="#fff">${sym.solid}</g></mask>`;
  const body = `<rect width="192" height="192" fill="url(#${u}g)" mask="url(#${u}f)"/><rect width="192" height="192" fill="${fill}" mask="url(#${u}s)"/>`;
  return { defs, body };
}

function symbolSvg(sym, fill = "#fff") {
  const u = "s" + ++uid;
  const { defs, body } = symbolBody(sym, fill, u);
  return `<svg viewBox="0 0 192 192" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;
}

/** The activity line's logo: the symbol dimmed, its parts lighting up in turn, as the comb's cells do today. */
function animatedSvg(sym) {
  const u = "a" + ++uid;
  const { defs, body } = symbolBody(sym, "currentColor", u);
  const n = sym.parts.length;
  const clips = sym.parts.map((p, i) => `<clipPath id="${u}c${i}">${p}</clipPath>`).join("");
  const parts = sym.parts
    .map((_, i) => `<g class="part" clip-path="url(#${u}c${i})" style="--i:${i};--n:${n}">${body}</g>`)
    .join("");
  return `<svg viewBox="0 0 192 192" aria-hidden="true"><defs>${defs}${clips}</defs><g class="dim">${body}</g>${parts}</svg>`;
}

// ---------- The colours ----------

const COLOURS = [
  {
    key: "honey",
    name: "Honey",
    hex: "#a16207",
    note: "Your pick. No Clau app is gold. White on it holds 4.9:1.",
  },
  {
    key: "ember",
    name: "Ember",
    hex: "#c2410c",
    note: "Today's orange. Clauffee's primary is the same #c2410c.",
  },
  {
    key: "graphite",
    name: "Graphite",
    hex: "#2b2f33",
    note: "Andon's shell. No Clau app is grey, but on the splash HIVE reads as ink.",
  },
];

// ---------- The Clau apps, as they stand in the drawer (Identity.kt's primaries) ----------

const CLAU = [
  ["Clauday", "#6b4a86"],
  ["Claudoes", "#1f4f7f"],
  ["Clauffee", "#c2410c"],
  ["Claufocus", "#5a3ebc"],
  ["Clauhealth", "#0f715a"],
  ["Claulift", "#2a7524"],
  ["Claumove", "#566622"],
  ["Claupacity", "#2563eb"],
  ["Claurity", "#8a46a7"],
  ["Claushift", "#3a3f9e"],
  ["Claustats", "#771469"],
  ["Clausubs", "#ba1b60"],
  ["Clautalk", "#0069a1"],
];

const clauTile = ([name, hexColour]) =>
  tileSvg(hexColour, `<image href="clau/${name}.svg" width="192" height="192"/>`);

// ---------- State ----------

const state = { symbol: "comb", colour: "honey", ground: "light" };

function readHash() {
  const [s, c] = location.hash.slice(1).split("-");
  if (SYMBOLS.some((x) => x.key === s)) state.symbol = s;
  if (COLOURS.some((x) => x.key === c)) state.colour = c;
}

function writeHash() {
  try {
    history.replaceState(null, "", `#${state.symbol}-${state.colour}`);
  } catch {
    // A sandboxed page may refuse; the pick still shows.
  }
}

const pickedSymbol = () => SYMBOLS.find((s) => s.key === state.symbol);
const pickedColour = () => COLOURS.find((c) => c.key === state.colour);

// ---------- Rendering ----------

function renderMatrix() {
  const m = document.getElementById("matrix");
  let html = `<div class="corner"></div>`;
  for (const c of COLOURS) {
    html += `<div class="colHead"><span><i class="swatch" style="background:${c.hex}"></i>${c.name} <span class="mono">${c.hex}</span></span><small>${c.note}</small></div>`;
  }
  html += `<div class="colHead smallsHead"><span>Small sizes</span><small>Launcher, tab and status bar, in ${pickedColour().name}</small></div>`;
  SYMBOLS.forEach((sym, i) => {
    html += `<div class="rowSep"></div>`;
    html += `<div class="rowHead"><h3>${i + 1} · ${sym.name}</h3><span class="tag">${sym.tag}</span><p>${sym.says}</p></div>`;
    for (const c of COLOURS) {
      const on = sym.key === state.symbol && c.key === state.colour;
      html += `<button type="button" class="pickTile" data-symbol="${sym.key}" data-colour="${c.key}" aria-pressed="${on}" aria-label="${sym.name} on ${c.name}">${tileSvg(c.hex, symbolSvg(sym))}</button>`;
    }
    const hexC = pickedColour().hex;
    html += `<div class="smalls">
      <figure><span class="s48">${tileSvg(hexC, symbolSvg(sym))}</span>48</figure>
      <figure><span class="s32">${tileSvg(hexC, symbolSvg(sym))}</span>32</figure>
      <figure><span class="s16">${tileSvg(hexC, symbolSvg(sym))}</span>16</figure>
      <figure><span class="s24" style="color:var(--ink)">${symbolSvg(sym, "currentColor")}</span>mark</figure>
    </div>`;
  });
  m.innerHTML = html;
}

function renderDrawer() {
  const sym = pickedSymbol();
  const col = pickedColour();
  const apps = [
    ...CLAU.slice(0, 1).map((a) => ({ name: a[0], tile: clauTile(a) })),
    { name: "Claude Hive", tile: tileSvg(col.hex, symbolSvg(sym)), hive: true },
    ...CLAU.slice(1).map((a) => ({ name: a[0], tile: clauTile(a) })),
  ];
  document.getElementById("drawer").innerHTML =
    `<div class="search"></div><div class="grid">` +
    apps.map((a) => `<div class="app"${a.hive ? " data-hive" : ""}>${a.tile}<span>${a.name}</span></div>`).join("") +
    `</div>`;
  document.getElementById("drawer").dataset.ground = state.ground;
}

function renderSplash() {
  const sym = pickedSymbol();
  const col = pickedColour();
  document.querySelectorAll(".wordmark").forEach((w) => w.style.setProperty("--word-color", col.hex));
  document.getElementById("splashTile").innerHTML = tileSvg(col.hex, symbolSvg(sym));
}

function badgeSvg(sym) {
  return symbolSvg(sym, "currentColor");
}

function renderSmallPlaces() {
  const sym = pickedSymbol();
  const col = pickedColour();
  const tile = () => tileSvg(col.hex, symbolSvg(sym));
  document.querySelectorAll("[data-fav]").forEach((el) => (el.innerHTML = tile()));
  document.querySelectorAll("[data-badge]").forEach((el) => (el.innerHTML = badgeSvg(sym)));
  document.querySelectorAll("[data-mark]").forEach((el) => (el.innerHTML = symbolSvg(sym, "currentColor")));
  document.querySelectorAll("[data-logo]").forEach((el) => (el.innerHTML = animatedSvg(sym)));
  document.getElementById("novaTile").innerHTML = tile();
  document.querySelectorAll("[data-pick-name]").forEach((el) => (el.textContent = `${sym.name} on ${col.name}`));
  renderZoom(sym, col);
}

/** The favicon and the badge as the browser rasters them: drawn at their real size, then shown four times larger. */
function renderZoom(sym, col) {
  const jobs = [
    ["zoomFav", tileSvg(col.hex, symbolSvg(sym)), 16],
    ["zoomFav32", tileSvg(col.hex, symbolSvg(sym)), 32],
    ["zoomBadge", symbolSvg(sym, "#1f1f1c"), 24],
  ];
  for (const [id, svg, px] of jobs) {
    const canvas = document.getElementById(id);
    if (!canvas) continue;
    const scale = Math.round(96 / px);
    canvas.width = px * scale;
    canvas.height = px * scale;
    const src = svg.replace("<svg ", `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" `);
    const img = new Image();
    img.onload = () => {
      const small = document.createElement("canvas");
      small.width = px;
      small.height = px;
      small.getContext("2d").drawImage(img, 0, 0, px, px);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);
  }
}

function renderSymbolPick() {
  document.getElementById("symbolPick").innerHTML = SYMBOLS.map(
    (s) =>
      `<button type="button" data-symbol-pick="${s.key}" aria-pressed="${s.key === state.symbol}">${s.name}</button>`,
  ).join("");
}

function render() {
  renderSymbolPick();
  renderMatrix();
  renderDrawer();
  renderSplash();
  renderSmallPlaces();
}

// ---------- Events ----------

document.addEventListener("click", (e) => {
  const tile = e.target.closest(".pickTile");
  if (tile) {
    state.symbol = tile.dataset.symbol;
    state.colour = tile.dataset.colour;
    writeHash();
    render();
    const again = document.querySelector(`.pickTile[data-symbol="${state.symbol}"][data-colour="${state.colour}"]`);
    if (again) again.focus();
    return;
  }
  const symbolPick = e.target.closest("[data-symbol-pick]");
  if (symbolPick) {
    state.symbol = symbolPick.dataset.symbolPick;
    writeHash();
    render();
    document.querySelector(`[data-symbol-pick="${state.symbol}"]`)?.focus();
    return;
  }
  const ground = e.target.closest("[data-ground-pick]");
  if (ground) {
    state.ground = ground.dataset.groundPick;
    document.querySelectorAll("[data-ground-pick]").forEach((b) => b.setAttribute("aria-pressed", String(b === ground)));
    renderDrawer();
  }
});

readHash();
render();
