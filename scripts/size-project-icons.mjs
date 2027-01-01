// Gives the 124 project icons one optical size and one centre (docs/specs/2026-12-15-project-marks-the-same-size-and-in-line.md).
// It draws each file in packages/frontend/src/icons/projects/ in the installed Chrome, large and with both tones in
// black, and reads the ink's box, its density (ink over box area) and its centre of mass from the pixels. The rule for
// the scale and the centre is in scripts/project-icon-ink.mjs.
// It writes the fix as one <g transform="matrix(s 0 0 s tx ty)"> around everything in the file, <defs> included, and
// owns that one wrapper: it removes it before it measures, so a second run writes the same files. It also writes
// packages/frontend/src/icons/projectInk.json, each id's ink left edge after the fix, which ui/ProjectMark reads.
//
// Run from the repo root after changing or adding a project icon: node scripts/size-project-icons.mjs
// --check writes nothing, lists each icon's visual size at 24px, and exits 1 when a file or the table differs.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { fix, fixed, measure, transform, visual } from './project-icon-ink.mjs';

process.on('unhandledRejection', (error) => {
  console.error(error);
  process.exit(1);
});

const icons = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'frontend', 'src', 'icons');
const folder = join(icons, 'projects');
const inkFile = join(icons, 'projectInk.json');
const check = process.argv.includes('--check');

const ROOT = /^(<svg[^>]*>)([\s\S]*)(<\/svg>)([\s\S]*)$/;
const WRAPPER = /^<g transform="matrix\([-\d. ]+\)">([\s\S]*)<\/g>$/;

/** A file's parts: its root tag, what it draws without the script's wrapper, and what follows </svg>, kept as it is. */
function parts(source, file) {
  const root = ROOT.exec(source);
  if (!root) throw new Error(`${file}: no <svg> root`);
  const [, open, inner, close, tail] = root;
  const wrapped = WRAPPER.exec(inner);
  return { open, inner: wrapped ? wrapped[1] : inner, close, tail };
}

/** Both tones in black, so the measure sees the whole drawing as one ink. */
const black = (inner) => inner.replace(/var\(--icon-detail(?:,\s*currentColor)?\)/g, '#000').replace(/currentColor/g, '#000');

const sameText = (a, b) => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n');

// In id order, so the table lists "chart-line" before "chart-line-up".
const files = readdirSync(folder)
  .filter((file) => file.endsWith('.svg'))
  .map((file) => file.replace(/\.svg$/, ''))
  .sort()
  .map((id) => `${id}.svg`);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  const sources = files.map((file) => readFileSync(join(folder, file), 'utf8'));
  const split = files.map((file, i) => parts(sources[i], file));
  const measured = await measure(page, split.map(({ inner }) => black(inner)));
  const table = {};
  const stale = [];
  const rows = [];
  for (const [i, file] of files.entries()) {
    const id = file.replace(/\.svg$/, '');
    const fixedIcon = fix(measured[i]);
    table[id] = fixedIcon.left;
    const { open, inner, close, tail } = split[i];
    const written = `${open}<g transform="${transform(fixedIcon)}">${inner}</g>${close}${tail}`;
    if (!sameText(written, sources[i])) {
      stale.push(file);
      if (!check) writeFileSync(join(folder, file), written);
    }
    rows.push({ id, fixedIcon });
  }
  const json = `${JSON.stringify(table, null, 2)}\n`;
  let current = '';
  try {
    current = readFileSync(inkFile, 'utf8');
  } catch {
    // No table yet: a run writes it, and --check reports it.
  }
  if (!sameText(json, current)) {
    stale.push('projectInk.json');
    if (!check) writeFileSync(inkFile, json);
  }

  if (check) {
    // The files as they stand, measured again: the size each one shows at 24px.
    const now = await measure(page, sources.map((source) => black(ROOT.exec(source)[2])));
    const sizes = now.map((ink) => (visual(ink) * 24) / 16);
    for (const [i, { id, fixedIcon }] of rows.entries()) {
      console.log(`${id.padEnd(20)} ${sizes[i].toFixed(2)}px  scale ${fixed(fixedIcon.s, 4)}  ink starts at ${fixed(fixedIcon.left, 3)}`);
    }
    console.log(`${rows.length} icons, ${Math.min(...sizes).toFixed(2)}-${Math.max(...sizes).toFixed(2)}px at 24px.`);
    if (stale.length) {
      console.log(`Out of date, run node scripts/size-project-icons.mjs: ${stale.join(', ')}`);
      process.exitCode = 1;
    }
  } else {
    console.log(`${rows.length} icons measured. ${stale.length ? `Wrote ${stale.join(', ')}.` : 'Nothing changed.'}`);
  }
} finally {
  await browser.close();
}
