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
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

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

/**
 * One drawing as a file for pika/: a 24 × 24 svg of plain shapes, each with a fill of its own, since ui/Icon draws
 * the inside without the outer svg and its `fill="none"`. Throws with the reason when the file holds anything else.
 */
export function clean(source) {
  const root = /^\s*<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/.exec(source);
  if (!root) throw new Error('not one <svg>');
  if (!/\sviewBox="0 0 24 24"/.test(root[1])) throw new Error('not 24 × 24');
  // The outer svg's own paint goes with the outer svg: its fill is given to each shape below, and a stroke there
  // would be lost without a word, so the file is refused
  const rootFill = /\sfill="([^"]*)"/.exec(root[1])?.[1];
  if (rootFill !== undefined && !/^(currentColor|none)$/.test(rootFill)) throw new Error(`<svg> has fill="${rootFill}"`);
  if (/\sstroke(-[a-z]+)?="/.test(root[1])) throw new Error('<svg> has a stroke of its own, which the page would drop');
  const inside = root[2].trim();
  if (inside === '') throw new Error('empty');
  if (/<!|<\?|&/.test(inside)) throw new Error('holds a comment, an entity or a declaration');
  const tag = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<>]*")*)\s*(\/?)>/g;
  // For each open element, whether it or one around it sets a fill: a shape inside takes that fill, as in the file
  const filled = [];
  const body = inside.replace(tag, (_all, closing, name, attributes, selfClosing) => {
    if (!ELEMENTS.has(name)) throw new Error(`holds <${name}>`);
    if (closing) {
      filled.pop();
      return `</${name}>`;
    }
    let hasFill = false;
    const kept = [...attributes.matchAll(/\s+([\w:-]+)="([^"]*)"/g)].map(([, attribute, value]) => {
      if (!ATTRIBUTES.has(attribute)) throw new Error(`<${name}> has ${attribute}`);
      if ((attribute === 'fill' || attribute === 'stroke') && !/^(currentColor|none)$/.test(value)) {
        throw new Error(`<${name}> has ${attribute}="${value}"`);
      }
      if ((attribute === 'clip-path' || attribute === 'mask') && !/^url\(#[\w-]+\)$/.test(value)) {
        throw new Error(`<${name}> has ${attribute}="${value}"`);
      }
      if (attribute === 'fill') hasFill = true;
      return ` ${attribute}="${value}"`;
    });
    const around = filled.at(-1) ?? false;
    if (!selfClosing) filled.push(hasFill || around);
    let fill = '';
    if (SHAPES.has(name) && !hasFill && !around) {
      if (rootFill === undefined) throw new Error(`<${name}> has no fill, and neither has the <svg>`);
      fill = ` fill="${rootFill}"`;
    }
    return `<${name}${kept.join('')}${fill}${selfClosing ? '/' : ''}>`;
  });
  // What the tags leave must be white space: no text, and no tag the pattern above didn't read
  if (inside.replace(tag, '').trim() !== '') throw new Error('holds text, or a tag that does not read');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">${body.replace(/>\s+</g, '><')}</svg>\n`;
}

/** Pikaicons' CLI, which holds the owner's sign-in: this script never sees the key. */
function pikaicons(names) {
  // One command line, since npx is a .cmd on Windows and needs a shell. Each name is letters, digits and hyphens:
  // main() refuses a pika.json that holds anything else
  let answer;
  try {
    answer = execSync(`npx -y ${CLI} show ${names.map((name) => `${name}:stroke`).join(' ')} --json`, {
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

function main() {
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
  // A folder you name is read before pika/source/, so a newer file of yours wins over the copy kept there
  const given = values.from.map((folder) => resolve(folder));
  for (const folder of given) if (!existsSync(folder)) throw new Error(`No folder ${folder}`);
  const folders = [...new Set([...given, cache])];
  const find = (name) => folders.map((folder) => join(folder, `${name}.svg`)).find((path) => existsSync(path));

  const wanted = [...new Set(Object.values(map))];
  const absent = wanted.filter((name) => !find(name));
  if (values.fetch && !values.check && absent.length) {
    mkdirSync(cache, { recursive: true });
    for (let i = 0; i < absent.length; i += BATCH) {
      const batch = absent.slice(i, i + BATCH);
      const answer = pikaicons(batch);
      if (answer.error) {
        throw new Error(`Pikaicons stopped after ${i} of ${absent.length}: ${answer.error.code}: ${answer.error.message} ${answer.error.hint ?? ''}`);
      }
      for (const icon of answer.icons ?? []) {
        if (batch.includes(icon.name) && icon.variant === 'stroke') {
          writeFileSync(join(cache, `${icon.name}.svg`), `${icon.svg.trim()}\n`);
        }
      }
      console.log(`fetched ${Math.min(i + BATCH, absent.length)} of ${absent.length}`);
    }
  }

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
        // Kept in pika/source/, as a fetched file is: a later run without --from still finds it, and doesn't
        // remove its drawing as one whose file is gone
        if (dirname(path) !== cache) {
          try {
            mkdirSync(cache, { recursive: true });
            copyFileSync(path, join(cache, `${name}.svg`));
          } catch (error) {
            // The drawing is written all the same: only a later run without --from would miss its file
            console.log(`couldn't keep ${name}.svg in ${cache}: ${error.message}`);
          }
        }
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
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
