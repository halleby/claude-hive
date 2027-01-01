// How a project icon's ink is measured and placed: one optical size and one centre for every icon
// (docs/specs/2026-12-15-project-marks-the-same-size-and-in-line.md). scripts/size-project-icons.mjs uses it for the
// files of projects/, and scripts/pika-icons.mjs for this computer's own drawings of them, so a mark keeps its size
// and its place whichever set draws it.
//   - scale: the visual size, sqrt(w * h) * density^0.3, becomes 11.33 of the 16 units, with the ink's box never past
//     15.5 units;
//   - centre: the point halfway between the box's centre and the centre of mass moves to (8, 8), then the box moves
//     back inside 0.25-15.75.

/** The rule the mockup picked ("Tint + weight"): the visual size every icon gets, and the most its ink's box may be. */
export const VISUAL_SIZE = 11.33;
const MAX_BOX = 15.5;
const EDGE = 0.25;
/** Pixels a unit when drawn: 1024px for the 16-unit box. */
const UNIT = 64;

/** A number with fixed decimals, and never "-0.000". */
export const fixed = (value, digits) => {
  const text = value.toFixed(digits);
  return Number(text) === 0 ? (0).toFixed(digits) : text;
};

/**
 * Each drawing's ink, read from its pixels in Chrome: its box, its alpha-weighted area and centre, in 16-units. A
 * drawing is the inside of an `<svg viewBox="0 0 16 16">`, in any opaque paint. One with no ink measures as null when
 * `allowEmpty` is set, and throws otherwise.
 */
export async function measure(page, drawings, { allowEmpty = false } = {}) {
  return page.evaluate(
    async ({ drawings, unit, allowEmpty }) => {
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
        if (ink === 0) {
          if (!allowEmpty) throw new Error('A drawing has no ink');
          results.push(null);
          continue;
        }
        results.push({
          x0: x0 / unit, y0: y0 / unit, x1: (x1 + 1) / unit, y1: (y1 + 1) / unit,
          area: ink / unit ** 2, cx: sumX / ink / unit, cy: sumY / ink / unit,
        });
      }
      return results;
    },
    { drawings, unit: UNIT, allowEmpty },
  );
}

/** The visual size of measured ink: sqrt(w * h) * density^0.3, in 16-units. */
export const visual = ({ x0, y0, x1, y1, area }) => {
  const box = (x1 - x0) * (y1 - y0);
  return Math.sqrt(box) * (area / box) ** 0.3;
};

/** The fix for one icon: its scale and offset as the file writes them, and its ink's left edge after it. */
export function fix(ink) {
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

/** The fix as the one transform a file carries. */
export const transform = ({ s, tx, ty }) => `matrix(${fixed(s, 4)} 0 0 ${fixed(s, 4)} ${fixed(tx, 3)} ${fixed(ty, 3)})`;
