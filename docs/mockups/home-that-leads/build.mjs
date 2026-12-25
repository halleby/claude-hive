// Writes index.html from page.html: the skins' real values out of tokens.css, and hive's own icons.
// Run from the repo root: node docs/mockups/home-that-leads/build.mjs
import { readFileSync, writeFileSync } from "node:fs";
const here = new URL("./", import.meta.url), fe = new URL("../../../packages/frontend/src/", here);
const read = (path, base = fe) => readFileSync(new URL(path, base), "utf8");
const css = read("styles/tokens.css");
const block = (start, from = 0) => { const at = css.indexOf(start, from); if (at < 0) throw new Error(start); return css.slice(css.indexOf("{", at) + 1, css.indexOf("\n}", at)).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\n\s*\n/g, "\n"); };
const one = css.indexOf("Layer 1: Instrument primitives");
const skins = [`.app {${block(":root {", one)}\n}`, `.app[data-theme="dark"] {${block(':root[data-theme="dark"] {', one)}\n}`];
for (const s of ["fluent", "swiss", "legible"]) skins.push(`.app[data-skin="${s}"] {${block(`:root[data-skin="${s}"] {`)}\n}`, `.app[data-skin="${s}"][data-theme="dark"] {${block(`:root[data-skin="${s}"][data-theme="dark"] {`)}\n}`);
const map = JSON.parse(read("icons/icons.json"));
const names = { ...Object.fromEntries(Object.entries(map.lanes).map(([k, v]) => [k, v])), hand: "hand", stop: "octagon-x", loader: "loader", pause: "pause", check: "check", x: "x", chev: "chevron-down", back: "arrow-left", next: "chevron-right", prev: "chevron-left", plus: "plus", menu: "menu", retry: "rotate-cw", good: "thumbs-up", sign: "signature", land: "git-merge", chat: "message-circle", board: "kanban" };
names.check_ = "check"; names.check = map.lanes.check;
const inner = (svg) => svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").trim();
const icons = Object.fromEntries(Object.entries(names).map(([k, f]) => [k, inner(read(`icons/svg/${f}.svg`))]));
const marks = Object.fromEntries(["printer", "wrench", "book-open"].map((f) => [f, inner(read(`icons/projects/${f}.svg`))]));
writeFileSync(new URL("index.html", here), read("page.html", here).replace("/*SKINS*/", () => skins.join("\n")).replace("/*ICONS*/", () => `const ICONS = ${JSON.stringify(icons, null, 1)};\nconst MARKS = ${JSON.stringify(marks, null, 1)};`));
