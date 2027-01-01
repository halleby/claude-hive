// Builds packages/frontend/src/icons/preview.html: every hive feature with its line icon and every project icon, on a light and a dark panel, the
// SVGs inlined so they take the panel's text colour (currentColor). Where this computer has a drawing of its own in
// pika/, that is the icon, as on the page, and svg/'s stands faded beside it. The page is git-ignored, and inlines
// pika/'s drawings: never commit it. Rebuild it after changing icons.json, svg/, pika/ or projects/. Run from the repo
// root: node scripts/build-icon-preview.mjs
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const icons = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'frontend', 'src', 'icons');
const map = JSON.parse(readFileSync(join(icons, 'icons.json'), 'utf8'));
const groups = [
  ['Lanes', 'lanes'], ['Lane actions', 'laneActions'], ['Card controls', 'cardControls'],
  ['Navigation and menus', 'navigation'], ['Card badges', 'badges'], ['Usage', 'usage'], ['List controls', 'controls']
];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// Each file's ids (the coins mask) are made unique per use, so a page can hold the same icon twice.
let use = 0;
const svg = (name, folder = 'svg') => {
  use += 1;
  return readFileSync(join(icons, folder, `${name}.svg`), 'utf8').replace(/id="([^"]+)"/g, `id="$1-${use}"`)
    .replace(/url\(#([^)]+)\)/g, `url(#$1-${use})`).replace(/ width="\d+" height="\d+"/, '');
};
const own = (name) => existsSync(join(icons, 'pika', `${name}.svg`));
// As icons.ts picks: the id's own drawing, then pika/'s drawing of its file, then svg/'s
const line = (id, name) => {
  const drawn = [id, name].find(own);
  return drawn
    ? `<div class="icon">${svg(drawn, 'pika')}</div><div class="icon repo" title="svg/${esc(name)}.svg">${svg(name)}</div>`
    : `<div class="icon">${svg(name)}</div>`;
};
const projects = readdirSync(join(icons, 'projects')).map((file) => file.replace(/\.svg$/, '')).sort();
const panel = () => groups.map(([title, group]) => `
    <h2>${esc(title)}</h2>
    <div class="grid">${Object.entries(map[group]).map(([id, icon]) => `
      <figure>${line(`${group}.${id}`, icon)}<figcaption>${esc(id)}<small>${esc(icon)}</small></figcaption></figure>`).join('')}
    </div>`).join('') + `
    <h2>Projects</h2>
    <div class="grid">${projects.map((id) => `
      <figure><div class="icon project">${svg(id, 'projects')}</div><figcaption>${esc(id)}</figcaption></figure>`).join('')}
    </div>`;

writeFileSync(join(icons, 'preview.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Claude Hive line icons</title>
<style>
  body { margin: 0; font: 13px/1.45 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; }
  .panes { display: grid; grid-template-columns: 1fr 1fr; }
  section { padding: 24px 28px; }
  .light { background: #ffffff; color: #141922; }
  .dark { background: #141922; color: #e8ecf3; }
  h1 { font-size: 16px; margin: 0 0 4px; } h1 + p { margin: 0 0 8px; opacity: .75; }
  h2 { font-size: 13px; font-weight: 600; margin: 22px 0 10px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
  figure { margin: 0; display: flex; align-items: center; gap: 10px; }
  .icon svg { width: 24px; height: 24px; display: block; }
  .repo { opacity: .4; margin-left: -4px; }
  .project { --icon-detail: color-mix(in srgb, currentColor 45%, transparent); }
  figcaption { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
  small { opacity: .6; font-family: "Cascadia Mono", ui-monospace, monospace; font-size: 11px; }
  @media (max-width: 900px) { .panes { grid-template-columns: 1fr; } }
</style></head><body><div class="panes">
  <section class="light"><h1>Claude Hive line icons</h1><p>${existsSync(join(icons, 'pika')) ? "This computer's drawings from pika/, with svg/'s faded beside each" : 'Kubai line style · outline'} · stroke 2 · currentColor · 24 px</p>${panel()}</section>
  <section class="dark"><h1>Dark</h1><p>Same files, in the text colour of a dark page.</p>${panel()}</section>
</div></body></html>
`);
console.log(`wrote ${join(icons, 'preview.html')}`);
