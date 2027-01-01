// The part of pika-icons.mjs a test reads (packages/frontend/src/icons/pika.test.ts).

/**
 * One Pikaicons drawing as a file for icons/pika/: a 24 × 24 svg of plain shapes in currentColor, each with a fill of
 * its own. Throws with the reason when the file holds anything else.
 */
export function clean(source: string): string;

/**
 * One of Pikaicons' duo drawings as the inside of a two-tone project icon, in its 24 units: the pale layer, marked by
 * its opacity, as the shape (currentColor) when `paleIsShape`, else as the details (--icon-detail). The pale layer is
 * drawn first. Throws when the drawing hasn't both layers, holds a clip path or a mask, or holds what `clean` refuses.
 */
export function twoTone(source: string, paleIsShape: boolean): string;

/** One layer of a duo drawing alone, in black, to measure its ink: the pale one, or the rest. */
export function layerAlone(source: string, pale: boolean): string;

/** A project icon's pick in pika.json, `name` or `name:style`. Throws for what is no name, or a style with one tone. */
export function projectPick(pick: string): { name: string; style: string; file: string; show: string };
