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

/** Pikaicons' five styles, and the file that holds a name's drawing in each: `<name>` is the stroke style. */
export const STYLES: readonly string[];
export function styleFile(name: string, style: string): string;

/** A line icon's inside in any style, as ui/Icon inlines it: a second tone keeps Pikaicons' own opacity. */
export function lineBody(source: string): string;

/**
 * A project icon's inside in one style, in its 24 units: one tone in stroke and solid, the layer with more ink as the
 * shape in the duo styles (`paleIsShape`), and the outline as the shape in contrast.
 */
export function projectBody(source: string, style: string, paleIsShape: boolean): string;
