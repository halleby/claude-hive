// Builds ../signature-moves.html from signature-moves.template.html, inlining the hive's line icons as an SVG sprite.
// Usage: node build_signature.mjs <repo>/packages/frontend/src/icons/svg
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const iconDir = process.argv[2];
if (!iconDir) throw new Error("Pass the icons' svg folder: node build_signature.mjs <repo>/packages/frontend/src/icons/svg");
const names = ["hand", "loader", "octagon-x", "git-compare", "thumbs-up", "pause", "check", "message-square-reply", "rotate-cw", "skip-forward"];
const symbols = names.map((n) => {
  const svg = readFileSync(join(iconDir, `${n}.svg`), "utf8");
  const inner = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  return `<symbol id="i-${n}" viewBox="0 0 24 24">${inner}</symbol>`;
});
const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${symbols.join("")}</svg>`;
const html = readFileSync(join(here, process.argv[3] || "signature-moves.template.html"), "utf8").replace("<!--SPRITE-->", sprite);
writeFileSync(join(here, "..", process.argv[4] || "signature-moves.html"), html);
console.log(`${process.argv[4] || "signature-moves.html"} written with ${symbols.length} icons`);
