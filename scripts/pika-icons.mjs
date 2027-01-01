// Writes packages/frontend/src/icons/pika/: the line icons this computer draws in place of svg/, from Pikaicons' stroke
// drawings (packages/frontend/src/icons/README.md, "Pikaicons on your own computer"). The folder is git-ignored and
// stays that way: most of Pikaicons is paid, and its licence keeps the files out of a public repo.
//
//   node scripts/pika-icons.mjs --from <folder>   copy from a folder of Pikaicons' stroke files, named <name>.svg;
//                                                 --from may be given more than once, and is read before pika/source/,
//                                                 which is always read and keeps a copy of each file a run used
//   node scripts/pika-icons.mjs --fetch           fetch what no folder has into pika/source/, through Pikaicons' own
//                                                 CLI; its owner runs `npx pikaicons login` once, in their own terminal
//   node scripts/pika-icons.mjs --check           say what would be written and what is missing, and write nothing
//
// pika.json says which drawing stands for which file of svg/, and which id of icons.json gets a drawing of its own,
// written as pika/<id>.svg. Each drawing is checked as icons.test.ts checks svg/,
// since ui/Icon inlines it: plain shapes in currentColor, nothing that runs or loads. An icon with no drawing keeps
// svg/'s, so a half-filled folder still draws every icon.
//
// Under `projects`, pika.json names the drawing of each project icon, in Pikaicons' duo solid style, or another
// where it says so (`atom:duo-stroke`). Those are written as pika/projects/<id>.svg, 16 × 16 and two-tone as the
// files of projects/ are: the layer with more ink is the shape, in currentColor, and the other its details, in
// --icon-detail. Each gets the one optical size and centre of scripts/project-icon-ink.mjs, measured in the installed
// Chrome, and pika/projects/ink.json holds each one's ink edge, as projectInk.json does for projects/. Under
// `keptProjects`, pika.json names the project icons that stay as projects/ draws them: their files are copied as they
// are, so the picker here still offers them.
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { fix, fixed, measure } from './project-icon-ink.mjs';

const icons = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'frontend', 'src', 'icons');
const out = join(icons, 'pika');
const cache = join(out, 'source');
const CLI = 'pikaicons@1.4.1';
const BATCH = 20;

/** The shapes a drawing may hold, and the attributes they may carry: nothing that runs, loads or styles. */
const ELEMENTS = new Set(['path', 'g', 'defs', 'mask', 'clipPath', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const ATTRIBUTES = new Set([
  'd', 'id', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'fill-rule',
  'clip-rule', 'clip-path', 'mask', 'maskUnits', 'opacity', 'fill-opacity', 'stroke-opacity', 'transform', 'x', 'y',
  'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'points',
]);

/** The styles a project icon may be drawn in: two layers, one of them pale. */
const PROJECT_STYLES = new Set(['duo-solid', 'duo-stroke']);
const TAG = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<>]*")*)\s*(\/?)>/g;

/**
 * A drawing's inside, checked and written out again: plain shapes, a fixed set of attributes, currentColor or none.
 * Each shape gets a fill of its own, since the page draws the inside without the outer svg and its `fill="none"`.
 * `paint(pale)` says what a layer is drawn in, or null to leave the layer's shapes out; a layer is pale where it, or
 * a group around it, carries an opacity, which is how Pikaicons marks the second tone of its duo styles. With no
 * `paint`, a drawing keeps its own paints and an opacity is kept as it is. Throws with the reason when the file holds
 * anything else.
 */
function inside(source, paint) {
  const root = /^\s*<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/.exec(source);
  if (!root) throw new Error('not one <svg>');
  if (!/\sviewBox="0 0 24 24"/.test(root[1])) throw new Error('not 24 × 24');
  // The outer svg's own paint goes with the outer svg: its fill is given to each shape below, and a stroke there
  // would be lost without a word, so the file is refused
  const rootFill = /\sfill="([^"]*)"/.exec(root[1])?.[1];
  if (rootFill !== undefined && !/^(currentColor|none)$/.test(rootFill)) throw new Error(`<svg> has fill="${rootFill}"`);
  if (/\sstroke(-[a-z]+)?="/.test(root[1])) throw new Error('<svg> has a stroke of its own, which the page would drop');
  const drawn = root[2].trim();
  if (drawn === '') throw new Error('empty');
  if (/<!|<\?|&/.test(drawn)) throw new Error('holds a comment, an entity or a declaration');
  // For each open element: whether it or one around it sets a fill (a shape inside takes that fill, as in the
  // file), whether it or one around it is pale, and whether a shape inside takes a fill or a stroke of currentColor
  // from an element that is not pale
  const open = [];
  let layers = 0;
  const body = drawn.replace(TAG, (_all, closing, name, attributes, selfClosing) => {
    if (!ELEMENTS.has(name)) throw new Error(`holds <${name}>`);
    if (closing) {
      open.pop();
      return `</${name}>`;
    }
    const around = open.at(-1) ?? { filled: false, pale: false, fill: false, stroke: false };
    const found = [...attributes.matchAll(/\s+([\w:-]+)="([^"]*)"/g)].map(([, attribute, value]) => [attribute, value]);
    const pale = around.pale || found.some(([attribute]) => attribute === 'opacity');
    const colour = paint ? paint(pale) : 'currentColor';
    let hasFill = false;
    const kept = [];
    for (const [attribute, value] of found) {
      if (!ATTRIBUTES.has(attribute)) throw new Error(`<${name}> has ${attribute}`);
      if ((attribute === 'fill' || attribute === 'stroke') && !/^(currentColor|none)$/.test(value)) {
        throw new Error(`<${name}> has ${attribute}="${value}"`);
      }
      if ((attribute === 'clip-path' || attribute === 'mask') && !/^url\(#[\w-]+\)$/.test(value)) {
        throw new Error(`<${name}> has ${attribute}="${value}"`);
      }
      if (attribute === 'fill') hasFill = true;
      // A layer's opacity is what marks it as pale: the tone it is drawn in says so from here on
      if (paint && attribute === 'opacity') continue;
      kept.push(` ${attribute}="${value === 'currentColor' && colour !== null ? colour : value}"`);
    }
    const own = new Map(found);
    const lends = (attribute) => (own.has(attribute) ? own.get(attribute) === 'currentColor' && !pale : around[attribute]);
    if (!selfClosing) open.push({ filled: hasFill || around.filled, pale, fill: lends('fill'), stroke: lends('stroke') });
    if (SHAPES.has(name)) {
      layers |= pale ? 1 : 2;
      if (colour === null) return '';
    }
    // A pale shape in a group that is not pale would take the group's paint, which is the other layer's tone: its own
    // tone is written on the shape
    if (paint && pale && SHAPES.has(name)) {
      for (const attribute of ['fill', 'stroke']) {
        if (!own.has(attribute) && around[attribute]) kept.push(` ${attribute}="${colour}"`);
      }
    }
    let fill = '';
    if (SHAPES.has(name) && !hasFill && !around.filled) {
      if (rootFill === undefined) throw new Error(`<${name}> has no fill, and neither has the <svg>`);
      fill = ` fill="${rootFill === 'currentColor' && colour !== null ? colour : rootFill}"`;
    }
    return `<${name}${kept.join('')}${fill}${selfClosing ? '/' : ''}>`;
  });
  // What the tags leave must be white space: no text, and no tag the pattern above didn't read
  if (drawn.replace(TAG, '').trim() !== '') throw new Error('holds text, or a tag that does not read');
  return { body: body.replace(/>\s+</g, '><').trim(), layers };
}

/**
 * One drawing as a file for pika/: a 24 × 24 svg of plain shapes, each with a fill of its own, since ui/Icon draws
 * the inside without the outer svg and its `fill="none"`. Throws with the reason when the file holds anything else.
 */
export function clean(source) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">${inside(source).body}</svg>\n`;
}

/** The two tones of a project icon, as the files of projects/ write them. */
const SHAPE = 'currentColor';
const DETAIL = 'var(--icon-detail, currentColor)';

/** Groups a layer's shapes left empty. */
const withoutEmptyGroups = (body) => {
  let last;
  do {
    last = body;
    body = body.replace(/<g\b[^>]*><\/g>/g, '');
  } while (body !== last);
  return body;
};

/**
 * One of Pikaicons' duo drawings as the inside of a two-tone project icon, still in its 24 units: the pale layer in
 * one tone and the rest in the other. `paleIsShape` says which: the layer with more ink is the shape, and only a
 * drawing's pixels say which that is. The pale layer is drawn first, whatever its place in the file: there it is
 * see-through, so nothing under it is hidden, and here both tones are opaque. Throws when the drawing hasn't both
 * layers, when it holds a clip path or a mask, whose place the two layers can't share, and as `clean` does.
 */
export function twoTone(source, paleIsShape) {
  if (/<(defs|clipPath|mask)\b/.test(source)) throw new Error('holds a clip path or a mask, which a two-tone drawing can\'t keep');
  const first = inside(source, (pale) => (pale ? (paleIsShape ? SHAPE : DETAIL) : null));
  const second = inside(source, (pale) => (pale ? null : paleIsShape ? DETAIL : SHAPE));
  if (first.layers !== 3) throw new Error('not two layers: a duo drawing has a pale one, marked by its opacity, and another');
  return withoutEmptyGroups(first.body + second.body);
}

/** One layer of a duo drawing alone, in black, to measure its ink: the pale one, or the rest. */
export function layerAlone(source, pale) {
  return withoutEmptyGroups(inside(source, (isPale) => (isPale === pale ? '#000' : null)).body);
}

/** A project icon's pick in pika.json, `name` or `name:style`, as its name, its style and the file that holds it. */
export function projectPick(pick) {
  const [name, style = 'duo-solid', ...rest] = pick.split(':');
  if (rest.length || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) throw new Error(`pika.json: ${pick} is not a name`);
  if (!PROJECT_STYLES.has(style)) throw new Error(`pika.json: ${pick} names a style that has no two tones`);
  return { name, style, file: `${name}-${style}`, show: `${name}:${style}` };
}

/** Pikaicons' CLI, which holds the owner's sign-in: this script never sees the key. */
function pikaicons(shows) {
  // One command line, since npx is a .cmd on Windows and needs a shell. Each is `name:style`, the name letters,
  // digits and hyphens and the style one of Pikaicons' own: main() refuses a pika.json that holds anything else
  let answer;
  try {
    answer = execSync(`npx -y ${CLI} show ${shows.join(' ')} --json`, {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    answer = error.stdout || error.stderr || String(error);
  }
  try {
    return JSON.parse(answer);
  } catch {
    throw new Error(`pikaicons show: ${String(answer).slice(0, 300)}`);
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      from: { type: 'string', multiple: true, default: [] },
      fetch: { type: 'boolean', default: false },
      check: { type: 'boolean', default: false },
    },
  });
  const picks = JSON.parse(readFileSync(join(icons, 'pika.json'), 'utf8'));
  const groups = JSON.parse(readFileSync(join(icons, 'icons.json'), 'utf8'));
  const files = readdirSync(join(icons, 'svg')).map((file) => file.replace(/\.svg$/, ''));
  for (const file of Object.keys(picks.icons)) {
    if (!files.includes(file)) throw new Error(`pika.json names ${file}, which is no file in svg/`);
  }
  for (const id of Object.keys(picks.ids ?? {})) {
    const dot = id.indexOf('.');
    if (typeof groups[id.slice(0, dot)]?.[id.slice(dot + 1)] !== 'string') throw new Error(`pika.json names ${id}, which is no id in icons.json`);
  }
  // What pika/ holds: <file>.svg for a file of svg/, <id>.svg for an id's own drawing
  const map = { ...picks.icons, ...(picks.ids ?? {}) };
  for (const name of Object.values(map)) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) throw new Error(`pika.json: ${name} is not a name`);
  }
  // And pika/projects/<id>.svg for a project icon, by the id of its file in projects/
  const projectIds = readdirSync(join(icons, 'projects')).map((file) => file.replace(/\.svg$/, ''));
  const projectMap = Object.entries(picks.projects ?? {}).map(([id, pick]) => {
    if (!projectIds.includes(id)) throw new Error(`pika.json names the project icon ${id}, which is no file in projects/`);
    return { id, ...projectPick(pick) };
  });
  // The project icons that stay as the repo draws them, copied so this computer's set still holds them
  const kept = picks.keptProjects ?? [];
  for (const id of kept) {
    if (!projectIds.includes(id)) throw new Error(`pika.json keeps the project icon ${id}, which is no file in projects/`);
    if (projectMap.some((pick) => pick.id === id)) throw new Error(`pika.json both keeps the project icon ${id} and names a drawing for it`);
  }
  // A folder you name is read before pika/source/, so a newer file of yours wins over the copy kept there
  const given = values.from.map((folder) => resolve(folder));
  for (const folder of given) if (!existsSync(folder)) throw new Error(`No folder ${folder}`);
  const folders = [...new Set([...given, cache])];
  const find = (name) => folders.map((folder) => join(folder, `${name}.svg`)).find((path) => existsSync(path));

  // Each drawing wanted, by the file that holds it: <name>.svg in the stroke style, <name>-<style>.svg in another
  const wanted = new Map([
    ...Object.values(map).map((name) => [name, `${name}:stroke`]),
    ...projectMap.map(({ file, show }) => [file, show]),
  ]);
  const absent = [...wanted].filter(([file]) => !find(file));
  if (values.fetch && !values.check && absent.length) {
    mkdirSync(cache, { recursive: true });
    for (let i = 0; i < absent.length; i += BATCH) {
      const batch = new Map(absent.slice(i, i + BATCH).map(([file, show]) => [show, file]));
      const answer = pikaicons([...batch.keys()]);
      if (answer.error) {
        throw new Error(`Pikaicons stopped after ${i} of ${absent.length}: ${answer.error.code}: ${answer.error.message} ${answer.error.hint ?? ''}`);
      }
      for (const icon of answer.icons ?? []) {
        const file = batch.get(`${icon.name}:${icon.variant}`);
        if (file) writeFileSync(join(cache, `${file}.svg`), `${icon.svg.trim()}\n`);
      }
      console.log(`fetched ${Math.min(i + BATCH, absent.length)} of ${absent.length}`);
    }
  }

  /** Kept in pika/source/, as a fetched file is: a later run without --from still finds it, and doesn't remove its
      drawing as one whose file is gone. */
  const keep = (path, file) => {
    if (dirname(path) === cache) return;
    try {
      mkdirSync(cache, { recursive: true });
      copyFileSync(path, join(cache, `${file}.svg`));
    } catch (error) {
      // The drawing is written all the same: only a later run without --from would miss its file
      console.log(`couldn't keep ${file}.svg in ${cache}: ${error.message}`);
    }
  };

  const written = [];
  const missing = [];
  const refused = [];
  for (const [file, name] of Object.entries(map)) {
    const path = find(name);
    if (!path) {
      missing.push(`${file} (${name})`);
      continue;
    }
    try {
      const drawing = clean(readFileSync(path, 'utf8'));
      if (!values.check) {
        mkdirSync(out, { recursive: true });
        writeFileSync(join(out, `${file}.svg`), drawing);
        keep(path, name);
      }
      written.push(file);
    } catch (error) {
      refused.push(`${file} (${name}): ${error.message}`);
    }
  }
  // A file pika.json no longer names, or whose drawing is gone, would go on being drawn
  const stale = existsSync(out)
    ? readdirSync(out).filter((entry) => entry.endsWith('.svg') && !written.includes(entry.replace(/\.svg$/, '')))
    : [];
  if (!values.check) for (const entry of stale) rmSync(join(out, entry));

  const unmapped = files.filter((file) => !(file in map));
  console.log(`${values.check ? 'would write' : 'wrote'} ${written.length} of ${Object.keys(map).length} drawings ${values.check ? 'to' : 'in'} ${out}, for the ${files.length} files of svg/`);
  if (stale.length) console.log(`${values.check ? 'would remove' : 'removed'}: ${stale.join(', ')}`);
  if (missing.length) console.log(`no drawing found, so svg/'s is drawn: ${missing.join(', ')}`);
  if (unmapped.length) console.log(`not in pika.json, so svg/'s is drawn: ${unmapped.join(', ')}`);
  if (refused.length) {
    console.log(`refused, so svg/'s is drawn:\n  ${refused.join('\n  ')}`);
    process.exitCode = 1;
  }

  await projects({ projectMap, kept, projectIds, find, keep, check: values.check });
}

/**
 * Writes pika/projects/: each project icon pika.json names, two-tone and at the one size and centre every project icon
 * has, and ink.json, each one's ink edge. The drawings are measured in the installed Chrome, as
 * scripts/size-project-icons.mjs measures the files of projects/. `--check` measures nothing.
 */
async function projects({ projectMap, kept, projectIds, find, keep, check }) {
  const folder = join(out, 'projects');
  const inkFile = join(folder, 'ink.json');
  const found = [];
  const missing = [];
  const refused = [];
  for (const pick of projectMap) {
    const path = find(pick.file);
    if (!path) {
      missing.push(`${pick.id} (${pick.show})`);
      continue;
    }
    try {
      const source = readFileSync(path, 'utf8');
      // Read both ways round before Chrome starts, so a file the page couldn't inline is refused here
      twoTone(source, true);
      found.push({ ...pick, path, source });
    } catch (error) {
      refused.push(`${pick.id} (${pick.show}): ${error.message}`);
    }
  }

  const written = [];
  // With no drawing to write, a kept icon isn't copied either: a folder of the kept ones alone would be this
  // computer's whole set, and its picker would offer nothing else
  if (!check && found.length) {
    // The drawings are 24 units and the page's box 16: measured as the page draws them
    const SCALE = 16 / 24;
    const in16 = (body) => `<g transform="scale(${SCALE})">${body}</g>`;
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
      const page = await browser.newPage();
      // The layer with more ink is the shape
      const alone = await measure(page, found.flatMap(({ source }) => [in16(layerAlone(source, true)), in16(layerAlone(source, false))]), { allowEmpty: true });
      const bodies = found.map(({ source }, i) => twoTone(source, (alone[2 * i]?.area ?? 0) > (alone[2 * i + 1]?.area ?? 0)));
      const black = (body) => body.replaceAll(DETAIL, '#000').replaceAll(SHAPE, '#000');
      const inks = await measure(page, bodies.map((body) => in16(black(body))));
      mkdirSync(folder, { recursive: true });
      const table = {};
      // A kept icon is the repo's own file, with the edge projectInk.json has for it
      const repoInk = JSON.parse(readFileSync(join(icons, 'projectInk.json'), 'utf8'));
      for (const id of kept) {
        copyFileSync(join(icons, 'projects', `${id}.svg`), join(folder, `${id}.svg`));
        table[id] = repoInk[id] ?? 0;
        written.push(id);
      }
      for (const [i, pick] of found.entries()) {
        const placed = fix(inks[i]);
        const matrix = `matrix(${fixed(placed.s * SCALE, 4)} 0 0 ${fixed(placed.s * SCALE, 4)} ${fixed(placed.tx, 3)} ${fixed(placed.ty, 3)})`;
        writeFileSync(
          join(folder, `${pick.id}.svg`),
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16"><g transform="${matrix}">${bodies[i]}</g></svg>\n`,
        );
        table[pick.id] = placed.left;
        keep(pick.path, pick.file);
        written.push(pick.id);
      }
      writeFileSync(inkFile, `${JSON.stringify(Object.fromEntries(Object.entries(table).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)}\n`);
    } finally {
      await browser.close();
    }
  }
  // A drawing pika.json no longer names, or whose file is gone, would go on being drawn
  const names = check ? (found.length ? [...kept, ...found.map(({ id }) => id)] : []) : written;
  const stale = existsSync(folder)
    ? readdirSync(folder).filter((entry) => entry.endsWith('.svg') && !names.includes(entry.replace(/\.svg$/, '')))
    : [];
  if (!check) {
    for (const entry of stale) rmSync(join(folder, entry));
    if (!written.length && existsSync(inkFile)) rmSync(inkFile);
  }

  const unmapped = projectIds.filter((id) => !kept.includes(id) && !projectMap.some((pick) => pick.id === id));
  console.log(`${check ? 'would write' : 'wrote'} ${names.length} of ${projectMap.length + kept.length} project icons ${check ? 'to' : 'in'} ${folder}, for the ${projectIds.length} files of projects/`);
  if (stale.length) console.log(`${check ? 'would remove' : 'removed'}: ${stale.join(', ')}`);
  if (missing.length) console.log(`no drawing found, so it is left out: ${missing.join(', ')}`);
  if (unmapped.length) console.log(`not in pika.json, so the picker here leaves them out: ${unmapped.join(', ')}`);
  if (refused.length) {
    console.log(`refused, so it is left out:\n  ${refused.join('\n  ')}`);
    process.exitCode = 1;
  }
}

/** Whether node was started on this file. Node names it by its real path, so the path typed is resolved the same way:
    through a junction or a link, or with a drive letter in another case, the two would differ and nothing would run. */
function startedHere() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (startedHere()) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
