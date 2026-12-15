// Home's project move, the parts with no DOM (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Home: moving a
// project): where a project goes, how a move follows live events, and what a screen reader hears. A key's band keeps it
// among its own kind: at Home's top level the folders and the loose projects
// (docs/specs/2026-12-14-divider-and-toggle-in-the-projects-pane.md).
import { fillSlots } from "@hive/shared";

/** A key's band; keys with the same band move among each other. */
export type BandOf = (key: string) => string | undefined;

/** `ids` with `id` taken out and put back at `index` of the result. An id that isn't there gives back `ids`. */
export function moveTo(ids: string[], id: string, index: number): string[] {
  const from = ids.indexOf(id);
  if (from === -1) return ids;
  const rest = ids.filter((other) => other !== id);
  const at = Math.max(0, Math.min(index, rest.length));
  if (at === from) return ids;
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** The keys of `preview` in `id`'s band, in their order. */
export function bandKeys(preview: string[], id: string, bandOf: BandOf): string[] {
  const band = bandOf(id);
  return preview.filter((key) => bandOf(key) === band);
}

/**
 * `preview` with `id` moved to `index` among the keys of its own band, the other bands' keys left where they are. A
 * move that changes nothing gives back `preview` itself.
 */
export function moveInBand(preview: string[], id: string, index: number, bandOf: BandOf): string[] {
  const keys = bandKeys(preview, id, bandOf);
  const moved = moveTo(keys, id, index);
  return moved === keys ? preview : fillSlots(preview, moved);
}

/**
 * Where a lifted project goes among the other headings, in their order: before the first one whose middle is below the
 * lifted copy's middle, or last when none is.
 */
export function dropIndex(liftedMid: number, others: { id: string; mid: number }[]): number {
  const index = others.findIndex((other) => other.mid > liftedMid);
  return index === -1 ? others.length : index;
}

/**
 * A move's preview after the shown projects changed: its own order kept, projects added or shown again at the end,
 * removed or hidden ones taken out. With `bandOf`, an added project goes to the end of its own band, and the bands
 * stand in `visibleIds`' order. `movedGone` says the moved project itself left, which ends the move as Esc would.
 * An unchanged preview comes back as the same array.
 */
export function followLive(
  preview: string[],
  visibleIds: string[],
  moved: string,
  bandOf?: BandOf,
): { order: string[]; movedGone: boolean } {
  const visible = new Set(visibleIds);
  const kept = preview.filter((id) => visible.has(id));
  const inPreview = new Set(kept);
  const added = visibleIds.filter((id) => !inPreview.has(id));
  const movedGone = !visible.has(moved);
  if (kept.length === preview.length && added.length === 0) return { order: preview, movedGone };
  if (!bandOf) return { order: [...kept, ...added], movedGone };
  const bands = [...new Set(visibleIds.map(bandOf))];
  const order = bands.flatMap((band) => [
    ...kept.filter((id) => bandOf(id) === band),
    ...added.filter((id) => bandOf(id) === band),
  ]);
  return { order, movedGone };
}

/** Every grip's `aria-describedby` line. */
export const REORDER_HELP =
  "Press Space to pick it up, the up and down arrows to move it, Space to drop it, and Escape to put it back.";

/** What the live region says; `position` counts from 1, among the items of the moved one's band. */
export const spoken = {
  pickedUp: (name: string, position: number, of: number) => `Picked up ${name}, position ${position} of ${of}.`,
  moved: (name: string, position: number, of: number) => `${name}, position ${position} of ${of}.`,
  dropped: (name: string, position: number, of: number) => `Dropped ${name} at position ${position} of ${of}.`,
  back: (name: string, position: number, of: number) => `${name} is back at position ${position} of ${of}.`,
};
