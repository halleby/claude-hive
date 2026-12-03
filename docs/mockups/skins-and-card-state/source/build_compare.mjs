// Builds compare.html: the card treatments side by side, and the Swiss heading fonts side by side.
// Reuses hive-directions.html's head, styles and icon sprite; writes only beside itself.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const built = readFileSync(join(here, "hive-directions.html"), "utf8");
const head = built.slice(0, built.indexOf('<div class="jam"')).replace(/<body[^>]*>/, "<body>")
  .replace("<title>Claude Hive · four directions (sketch)</title>", "<title>Claude Hive · cards and Swiss headings</title>");

const icon = (n) => `<svg class="i-s"><use href="#i-${n}"/></svg>`;
const st = (n) => `<svg class="st i-s"><use href="#i-${n}"/></svg>`;
const pill = (cls, n, word) => `<span class="pill ${cls}">${icon(n)}${word}</span>`;

const entries = `
<div class="entries">
  <article class="entry">
    <div class="where"><span class="dot flux"></span>flux · ${icon("message-square-text")}Refine ${pill("needs", "hand", "Needs you")}</div>
    <div class="title">${st("hand")}Adjustable printer font</div>
    <div class="says">Waiting for your reply: per printer, or all printers?</div>
    <div class="acts"><button class="btn">${icon("thumbs-up")}Good</button><button class="btn ghost">${icon("pause")}Park</button></div>
  </article>
  <article class="entry stopped">
    <div class="where"><span class="dot hive"></span>hive · ${icon("search-check")}Check ${pill("stopped", "octagon-x", "Stopped")}</div>
    <div class="title">${st("octagon-x")}Archive sessions at Done</div>
    <div class="says">The reviewer failed 4 times in 8 min: Claude's API is overloaded.</div>
    <div class="acts"><button class="btn">${icon("rotate-cw")}Retry</button><button class="btn ghost">${icon("skip-forward")}Move on</button></div>
  </article>
</div>`;

const tile = (state, n, word, title, project) =>
  `<div class="tile ${state}"><div class="t">${st(n)}${title}</div><div class="m"><span><span class="dot ${project}"></span> <span>${project}</span></span>${pill(state, n, word)}</div></div>`;
const tiles = `
<div class="tiles">
  ${tile("needs", "hand", "Needs you", "Export the board as CSV", "flux")}
  ${tile("working", "loader", "Working", "Queue for Land on main", "hive")}
  ${tile("versions", "git-compare", "Versions", "Usage page by model", "hive")}
  ${tile("stopped", "octagon-x", "Stopped", "Archive sessions at Done", "hive")}
</div>`;

const treatments = [
  ["today", "Pill, rail and dot", "Rail, project dot and a filled pill: three signals, the look before skins."],
  ["rail", "Rail and icon", "The rail carries the state; a bare icon names it."],
  ["outline", "Outlined pill", "No rail; the state as a thin outlined pill."],
  ["icon", "Icon by title (default)", "One coloured icon before the title; nothing else."],
];
const cards = treatments.map(([key, name, line]) => `
  <div class="col" data-dir="fluent" data-theme="light" data-density="comfortable" data-signals="${key}">
    <h3 class="col-name">${name}</h3><p class="col-line">${line}</p>
    <div class="app pad">${entries}<div class="board-mini">${tiles}</div></div>
  </div>`).join("");

const fonts = [
  ["jetbrains", "JetBrains Mono 800", "Today's mono, heavier."],
  ["martian", "Martian Mono 700", "Wide and heavy; the most character."],
  ["geist", "Geist Mono 800 (chosen)", "Clean and modern."],
  ["plexmono", "IBM Plex Mono 700", "Plex's own mono; matches the Plex Sans text."],
];
const heads = fonts.map(([key, name, line]) => `
  <div class="col" data-dir="swiss" data-theme="dark" data-density="comfortable" data-signals="rail" data-head="${key}">
    <h3 class="col-name">${name}</h3><p class="col-line">${line}</p>
    <div class="app pad">
      <div class="brand">${icon("hexes")}Claude Hive</div>
      <div class="col-h"><h2>Waiting for you</h2><span>oldest first</span></div>
      <div class="spec">
        <h3>Adjustable printer font</h3>
        <h4>What done looks like</h4>
        <p>Each printer has its own size, from 8 to 24 pt, set in its settings. Existing printers start at <span class="fig">12 pt</span>.</p>
        <h4>Out of scope</h4>
        <p>Fonts other than the label font, and a per-user size.</p>
      </div>
    </div>
  </div>`).join("");

const page = `${head}
<style>
  .cmp { padding: 16px; max-width: 1600px; margin: 0 auto; }
  .cmp h2.sec { font: 600 20px/1.2 system-ui, sans-serif; margin: 8px 0 2px; }
  .cmp p.sec { margin: 0 0 12px; color: #444; }
  .row4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; align-items: start; margin-bottom: 28px; }
  .col-name { margin: 0; font: 600 15px/1.3 system-ui, sans-serif; color: #111; }
  .col-line { margin: 2px 0 8px; color: #555; font-size: 12.5px; }
  .app.pad { padding: 12px; display: grid; gap: 12px; }
  .board-mini { background: var(--surface-2); border-radius: var(--r-card); padding: 8px; }
  .app .brand { font-size: 17px; }
</style>
<div class="cmp">
  <h2 class="sec">How cards show their state</h2>
  <p class="sec">Fluent calm, Light. The same two Home entries and four board tiles in each column.</p>
  <div class="row4">${cards}</div>
  <h2 class="sec">Swiss headings</h2>
  <p class="sec">Swiss precision, Dark. Headings in each mono; the text stays IBM Plex Sans.</p>
  <div class="row4">${heads}</div>
</div>
</body>
</html>
`;
writeFileSync(join(here, "compare.html"), page);
console.log("compare.html written");
