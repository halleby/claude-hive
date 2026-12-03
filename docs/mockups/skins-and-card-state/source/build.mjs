// Inlines the hive's line icons as an SVG sprite into the sketch. Reads the repo's icon files; writes only beside itself.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const iconDir = process.argv[2];
const names = ["hand", "loader", "octagon-x", "git-compare", "thumbs-up", "pause", "check", "message-square-reply", "rotate-cw",
  "skip-forward", "message-square-text", "file-text", "hammer", "search-check", "mouse-pointer-click", "plus", "menu",
  "message-circle", "layout-template"];
const symbols = names.map((n) => {
  const svg = readFileSync(join(iconDir, `${n}.svg`), "utf8");
  const inner = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  return `<symbol id="i-${n}" viewBox="0 0 24 24">${inner}</symbol>`;
});
// The header mark for the sketch only: three hex cells, a stand-in, since the hive mark isn't binding.
symbols.push(`<symbol id="i-hexes" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M8 3.5l3.5 2v4L8 11.5l-3.5-2v-4z"/><path d="M16 3.5l3.5 2v4L16 11.5l-3.5-2v-4z"/><path d="M12 11l3.5 2v4L12 19l-3.5-2v-4z"/></g></symbol>`);
const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${symbols.join("")}</svg>`;
const html = readFileSync(join(here, "template.html"), "utf8").replace("<!--SPRITE-->", sprite);
writeFileSync(join(here, "hive-directions.html"), html);
console.log(`hive-directions.html written with ${symbols.length} icons`);
