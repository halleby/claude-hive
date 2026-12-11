import { startWaitReason, waitsLeft, type WaitLink } from "@hive/shared";

/** Whether two lists name the same cards, whatever their order. */
export function sameWaits(a: readonly { id: string }[], b: readonly { id: string }[]): boolean {
  return a.length === b.length && a.every((link) => b.some((other) => other.id === link.id));
}

/** The ids a body's `waitsFor` carries. */
export const waitIds = (links: readonly { id: string }[]): string[] => links.map((link) => link.id);

/** Start's greyed reason for picks that may not be saved yet: every card still missing, or null when nothing holds it. */
export function pickedStartReason(links: readonly WaitLink[]): string | null {
  const left = waitsLeft(links);
  return left.length > 0 ? startWaitReason(left.map((link) => link.title!)) : null;
}
