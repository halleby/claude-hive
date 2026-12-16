// Gives the 124 project icons one optical size and one centre (docs/specs/2026-12-15-project-marks-the-same-size-and-in-line.md).
// It draws each file in packages/frontend/src/icons/projects/ in the installed Chrome, large and with both tones in
// black, and reads the ink's box, its density (ink over box area) and its centre of mass from the pixels. Then:
//   - scale: the visual size, sqrt(w * h) * density^0.3, becomes 11.33 of the 16 units, with the ink's box never past
//     15.5 units;
//   - centre: the point halfway between the box's centre and the centre of mass moves to (8, 8), then the box moves
//     back inside 0.25-15.75.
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

process.on('unhandledRejection', (error) => {
  console.error(error);
  process.exit(1);
});

const icons = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'frontend', 'src', 'icons');
const folder = join(icons, 'projects');
const inkFile = join(icons, 'projectInk.json');
const check = process.argv.includes('--check');

/** The rule the mockup picked ("Tint + weight"): the visual size every icon gets, and the most its ink's box may be. */
const VISUAL_SIZE = 11.33;
const MAX_BOX = 15.5;
const EDGE = 0.25;
/** Pixels a unit when drawn: 1024px for the 16-unit box. */
const UNIT = 64;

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

/** A number with fixed decimals, and never "-0.000". */
const fixed = (value, digits) => {
  const text = value.toFixed(digits);
  return Number(text) === 0 ? (0).toFixed(digits) : text;
};

/** Both tones in black, so the measure sees the whole drawing as one ink. */
const black = (inner) => inner.replace(/var\(--icon-detail(?:,\s*currentColor)?\)/g, '#000').replace(/currentColor/g, '#000');

/** Each drawing's ink, read from its pixels in Chrome: its box, its alpha-weighted area and centre, in 16-units. */
async function measure(page, drawings) {
  return page.evaluate(
    async ({ drawings, unit }) => {
      const size = 16 * unit;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      const results = [];
      for (const inner of drawings) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="${size}" height="${size}">${inner}</svg>`;
        const image = new Image();
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        await image.decode();
        context.clearRect(0, 0, size, size);
        context.drawImage(image, 0, 0, size, size);
        const { data } = context.getImageData(0, 0, size, size);
        let [x0, y0, x1, y1, ink, sumX, sumY] = [size, size, -1, -1, 0, 0, 0];
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const alpha = data[(y * size + x) * 4 + 3];
            if (alpha === 0) continue;
            const a = alpha / 255;
            ink += a;
            sumX += a * (x + 0.5);
            sumY += a * (y + 0.5);
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
        if (ink === 0) throw new Error('A drawing has no ink');
        results.push({
          x0: x0 / unit, y0: y0 / unit, x1: (x1 + 1) / unit, y1: (y1 + 1) / unit,
          area: ink / unit ** 2, cx: sumX / ink / unit, cy: sumY / ink / unit,
        });
      }
      return results;
    },
    { drawings, unit: UNIT },
  );
}

/** The visual size of measured ink: sqrt(w * h) * density^0.3, in 16-units. */
const visual = ({ x0, y0, x1, y1, area }) => {
  const box = (x1 - x0) * (y1 - y0);
  return Math.sqrt(box) * (area / box) ** 0.3;
};

/** The fix for one icon: its scale and offset as the file writes them, and its ink's left edge after it. */
function fix(ink) {
  const { x0, y0, x1, y1, cx, cy } = ink;
  const s = Number(fixed(Math.min(VISUAL_SIZE / visual(ink), MAX_BOX / Math.max(x1 - x0, y1 - y0)), 4));
  const place = (lo, hi, mass) => {
    let t = 8 - s * ((lo + hi) / 2 + mass) / 2;
    if (s * lo + t < EDGE) t = EDGE - s * lo;
    else if (s * hi + t > 16 - EDGE) t = 16 - EDGE - s * hi;
    return Number(fixed(t, 3));
  };
  const tx = place(x0, x1, cx);
  const ty = place(y0, y1, cy);
  return { s, tx, ty, left: Number(fixed(s * x0 + tx, 3)) };
}

const transform = ({ s, tx, ty }) => `matrix(${fixed(s, 4)} 0 0 ${fixed(s, 4)} ${fixed(tx, 3)} ${fixed(ty, 3)})`;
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
