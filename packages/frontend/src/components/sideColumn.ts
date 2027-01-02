import { useLayoutEffect, useState } from "react";

/**
 * The room a reading page needs for its side column, in rems: the reading column (`--page-reading-width`, 60), the gap
 * (1.5), the side column (`--page-side-width`, 22) and the page's two gutters (3). `pages/sideColumns.test.tsx` holds
 * it to tokens.css.
 */
export const SIDE_COLUMN_ROOM = 86.5;

/** The page's width beside the rail, in rems: `body`'s content box, which the rail's width is padded out of. */
function pageRoom(): number {
  if (typeof document === "undefined") return 0;
  const body = document.body;
  const style = getComputedStyle(body);
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const inset = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  return (body.clientWidth - inset) / rem;
}

/**
 * Whether a reading page has the room for a side column (docs/changelog/2027-01-02-command-menu-time-fold-and-side-column.md):
 * a window wide enough that the page's right third would stand empty, in whichever layout. It follows the window and
 * the rail's width as you drag it, since both change `body`'s content box. False where nothing can be measured.
 *
 * It measures again before the first paint: on a first load the rail isn't in the page while this renders, so `body`
 * has no padding yet and the first answer counts the rail's width as the page's.
 */
export function useSideColumn(): boolean {
  const [wide, setWide] = useState(() => pageRoom() >= SIDE_COLUMN_ROOM);
  useLayoutEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const update = () => setWide(pageRoom() >= SIDE_COLUMN_ROOM);
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    update();
    return () => observer.disconnect();
  }, []);
  return wide;
}
