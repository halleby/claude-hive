import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { useReducedMotion } from "./animation";
import type { HeadingGrip } from "./HomeProjectHeading";
import { bandKeys, dropIndex, followLive, moveInBand, REORDER_HELP, spoken, type BandOf } from "./projectReorder";

// How far the pointer moves before a press on a grip becomes a drag, so a click alone does nothing.
const DRAG_START = 4;
// How close to the column's top or bottom edge the lifted copy makes the column scroll, and how fast at the very edge.
const SCROLL_EDGE = 32;
const SCROLL_STEP = 12;

interface Move {
  id: string;
  mode: "pointer" | "keys";
  /** The shown items' keys in the order the column draws while the move is on. */
  preview: string[];
  /** The lifted copy is settling into its slot after a drop. */
  settling: boolean;
}

/** A press on a grip, and the drag it became: where it started, and the lifted copy's place. */
interface Press {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  lastY: number;
  started: boolean;
  /** The heading's place when it was pressed. */
  top: number;
  left: number;
  width: number;
  height: number;
  /** The heading's place once the column folded; the lifted copy moves from there by as much as the pointer has. */
  anchor: number | null;
}

/**
 * The column's root: its ref, and while a move is on it folds and takes Esc, as menus and dialogs do. `data-still` under
 * Reduce motion turns the slides off.
 */
export interface ReorderColumnProps {
  ref: (element: HTMLElement | null) => void;
  "data-folded": true | undefined;
  "data-dragging": true | undefined;
  "data-takes-escape": true | undefined;
  "data-still": true | undefined;
}

/**
 * What moves: a project, or a folder of projects at Home's top level. `name` is what the live region says. An item
 * moves only among the items of its `band`; items with none are one band
 * (docs/specs/2026-12-14-divider-and-toggle-in-the-projects-pane.md).
 */
export interface ReorderItem {
  key: string;
  name: string;
  band?: string;
}

export interface ProjectReorder<T extends ReorderItem> {
  /** The items in the order to draw: the move's preview while one is on. */
  items: T[];
  columnProps: ReorderColumnProps;
  helpId: string;
  help: string;
  /** What the live region says. */
  announcement: string;
  /** The grip for an item's heading; undefined while its band holds fewer than two items. */
  grip: (key: string) => HeadingGrip | undefined;
  sectionRef: (id: string) => (element: HTMLElement | null) => void;
  /** The item dragged with the pointer: its section is an empty slot, and `copy` follows the pointer. */
  slotId: string | null;
  /** The item picked up with the keys: outlined and raised in place. */
  liftedId: string | null;
  copy: T | null;
  copyRef: (element: HTMLDivElement | null) => void;
  settling: boolean;
}

/**
 * Moving a project in Home's In progress column (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Home: moving a
 * project): a drag on a heading's grip, or Space and the arrow keys on it. The move keeps its own preview order while
 * it's on, and hands it to `reorder` when it's dropped. Everything that changes per pointer move is set on the DOM
 * through refs and custom properties, so only a change of order renders. The items are keyed, so the top level moves
 * loose projects and folders alike, and a folder's view moves its projects
 * (docs/specs/2026-12-06-project-folders-on-home.md, Moving).
 *
 * `place` names where the column stands. When it changes, a drag ends as Esc would, without a word: the lifted copy was
 * measured against the old place. A move made with the keys goes on, since it measures nothing.
 */
export function useProjectReorder<T extends ReorderItem>(
  items: T[],
  reorder: (visibleIds: string[]) => void,
  place?: string,
): ProjectReorder<T> {
  const still = useReducedMotion();
  const helpId = useId();
  const [move, setMoveState] = useState<Move | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const moveRef = useRef<Move | null>(null);
  const column = useRef<HTMLElement | null>(null);
  const copyEl = useRef<HTMLDivElement | null>(null);
  const sections = useRef(new Map<string, HTMLElement>());
  const grips = useRef(new Map<string, HTMLButtonElement>());
  const press = useRef<Press | null>(null);
  // Each section's top just before a change of order or fold, for the slide (FLIP).
  const before = useRef<Map<string, number> | null>(null);
  // The grip that keeps the keyboard's focus once a move made with the keys ends.
  const keepFocus = useRef<string | null>(null);
  const frame = useRef(0);
  const settleTimer = useRef(0);
  const liftTimer = useRef(0);
  const slideTimers = useRef(new Map<HTMLElement, number>());

  const ids = useMemo(() => items.map((item) => item.key), [items]);
  const byId = useMemo(() => new Map(items.map((item) => [item.key, item])), [items]);
  const bandOf = useCallback<BandOf>((key) => byId.get(key)?.band, [byId]);
  // What the handlers read, as of the last render.
  const latest = useRef({ ids, byId, bandOf, reorder, still });
  latest.current = { ids, byId, bandOf, reorder, still };

  const setMove = useCallback((next: Move | null) => {
    moveRef.current = next;
    setMoveState(next);
  }, []);

  // The controller: every handler reads refs, so it's made once.
  const c = useMemo(() => {
    const nameOf = (id: string) => latest.current.byId.get(id)?.name ?? "";
    const bandOf: BandOf = (id) => latest.current.bandOf(id);
    // An item's place in its band, counted from 1, and the band's size, for the live region.
    const placeIn = (keys: string[], id: string): [number, number] => {
      const band = bandKeys(keys, id, bandOf);
      return [band.indexOf(id) + 1, band.length];
    };
    const headingOf = (id: string) => {
      const section = sections.current.get(id);
      return (section?.firstElementChild as HTMLElement | null) ?? section ?? null;
    };

    const slideMs = () => {
      const element = column.current;
      if (latest.current.still || !element) return 0;
      const raw = getComputedStyle(element).getPropertyValue("--reorder-slide").trim();
      const value = parseFloat(raw);
      if (!Number.isFinite(value) || value <= 0) return 0;
      return raw.endsWith("ms") ? value : raw.endsWith("s") ? value * 1000 : value;
    };

    const snapshot = () => {
      const tops = new Map<string, number>();
      for (const [id, element] of sections.current) tops.set(id, element.getBoundingClientRect().top);
      before.current = tops;
    };

    const clearSlide = (element: HTMLElement) => {
      window.clearTimeout(slideTimers.current.get(element));
      slideTimers.current.delete(element);
      element.removeAttribute("data-sliding");
      element.style.removeProperty("--slide-from");
    };

    const copyTop = (p: Press) => (p.anchor ?? p.top) + (p.lastY - p.startY);
    // Where it's drawn: never outside the window, since the folded column can stand far from the pointer. What it aims
    // for stays copyTop, so a drag past the edge still reaches the first and the last place.
    const shownTop = (p: Press) => Math.max(0, Math.min(copyTop(p), window.innerHeight - p.height));

    const placeCopy = () => {
      const p = press.current;
      const element = copyEl.current;
      if (!p || !element) return;
      element.style.setProperty("--lifted-top", `${shownTop(p)}px`);
      element.style.setProperty("--lifted-left", `${p.left}px`);
      element.style.setProperty("--lifted-width", `${p.width}px`);
    };

    // The lifted copy glides to its new top over the slide, then follows the pointer again.
    const glideCopy = (top: number, ms: number) => {
      const element = copyEl.current;
      if (!element) return;
      void element.offsetHeight;
      element.setAttribute("data-settling", "");
      element.style.setProperty("--lifted-top", `${top}px`);
      window.clearTimeout(liftTimer.current);
      liftTimer.current = window.setTimeout(() => {
        if (!moveRef.current?.settling) element.removeAttribute("data-settling");
      }, ms);
    };

    const announce = (text: string) => setAnnouncement(text);

    // Puts the dragged project where the lifted copy's middle is, among its own band's headings: above or below the
    // band, it goes to the band's end.
    const retarget = () => {
      const m = moveRef.current;
      const p = press.current;
      if (!m || m.mode !== "pointer" || m.settling || !p || p.anchor === null) return;
      const liftedMid = copyTop(p) + p.height / 2;
      const others = bandKeys(m.preview, m.id, bandOf)
        .filter((id) => id !== m.id)
        .flatMap((id) => {
          const heading = headingOf(id);
          if (!heading) return [];
          const rect = heading.getBoundingClientRect();
          return [{ id, mid: rect.top + rect.height / 2 }];
        });
      const next = moveInBand(m.preview, m.id, dropIndex(liftedMid, others), bandOf);
      if (next === m.preview) return;
      snapshot();
      setMove({ ...m, preview: next });
    };

    const tick = () => {
      frame.current = 0;
      const m = moveRef.current;
      const p = press.current;
      const element = column.current;
      if (!m || m.mode !== "pointer" || m.settling || !p || !element) return;
      if (p.anchor !== null) {
        // Beside one card at a time the column doesn't scroll itself: what holds it does (OneAtATime.tsx).
        // On a quiet Home the page does, so its edges are the window's (InProgressColumn's `leads`).
        const page = element.hasAttribute("data-leads") ? document.scrollingElement : null;
        const scroller = page ?? element.closest<HTMLElement>("[data-scrolls-column]") ?? element;
        const box = page ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
        const top = copyTop(p);
        const bottom = top + p.height;
        let step = 0;
        if (top < box.top + SCROLL_EDGE) step = -SCROLL_STEP * Math.min(1, (box.top + SCROLL_EDGE - top) / SCROLL_EDGE);
        else if (bottom > box.bottom - SCROLL_EDGE) {
          step = SCROLL_STEP * Math.min(1, (bottom - box.bottom + SCROLL_EDGE) / SCROLL_EDGE);
        }
        if (step !== 0) {
          const was = scroller.scrollTop;
          scroller.scrollTop = was + Math.round(step);
          if (scroller.scrollTop !== was) retarget();
        }
      }
      frame.current = requestAnimationFrame(tick);
    };

    const stopListening = () => {
      window.removeEventListener("pointermove", onWindowMove);
      window.removeEventListener("pointerup", onWindowUp);
      window.removeEventListener("pointercancel", onWindowCancel);
      window.removeEventListener("keydown", onWindowKey, true);
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
    };

    const end = () => {
      stopListening();
      window.clearTimeout(settleTimer.current);
      window.clearTimeout(liftTimer.current);
      press.current = null;
      if (!moveRef.current) return;
      snapshot();
      setMove(null);
    };

    const drop = (byKey: boolean) => {
      const m = moveRef.current;
      if (!m || m.settling) return;
      announce(spoken.dropped(nameOf(m.id), ...placeIn(m.preview, m.id)));
      latest.current.reorder(m.preview);
      if (m.mode === "keys") {
        if (byKey) keepFocus.current = m.id;
        end();
        return;
      }
      stopListening();
      const ms = slideMs();
      const slot = headingOf(m.id);
      if (ms > 0 && copyEl.current && slot) {
        moveRef.current = { ...m, settling: true };
        setMove(moveRef.current);
        glideCopy(slot.getBoundingClientRect().top, ms);
        settleTimer.current = window.setTimeout(end, ms);
        return;
      }
      end();
    };

    const back = (byKey: boolean) => {
      const m = moveRef.current;
      if (!m || m.settling) return;
      announce(spoken.back(nameOf(m.id), ...placeIn(latest.current.ids, m.id)));
      if (byKey) keepFocus.current = m.id;
      end();
    };

    const startDrag = (p: Press) => {
      p.started = true;
      const shown = latest.current.ids;
      snapshot();
      setMove({ id: p.id, mode: "pointer", preview: shown.slice(), settling: false });
      try {
        grips.current.get(p.id)?.setPointerCapture?.(p.pointerId);
      } catch {
        // A pointer the browser no longer tracks: the window's listeners still follow it.
      }
      window.addEventListener("keydown", onWindowKey, true);
      announce(spoken.pickedUp(nameOf(p.id), ...placeIn(shown, p.id)));
      if (!frame.current && typeof requestAnimationFrame === "function") frame.current = requestAnimationFrame(tick);
    };

    function onWindowMove(event: globalThis.PointerEvent) {
      const p = press.current;
      if (!p || event.pointerId !== p.pointerId) return;
      p.lastY = event.clientY;
      if (!p.started) {
        if (Math.hypot(event.clientX - p.startX, event.clientY - p.startY) < DRAG_START) return;
        startDrag(p);
        return;
      }
      placeCopy();
      retarget();
    }

    function onWindowUp(event: globalThis.PointerEvent) {
      const p = press.current;
      if (!p || event.pointerId !== p.pointerId) return;
      if (p.started) drop(false);
      else {
        stopListening();
        press.current = null;
      }
    }

    function onWindowCancel(event: globalThis.PointerEvent) {
      const p = press.current;
      if (!p || event.pointerId !== p.pointerId) return;
      if (p.started) back(false);
      else {
        stopListening();
        press.current = null;
      }
    }

    function onWindowKey(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      back(false);
    }

    const onPointerDown = (id: string, event: PointerEvent<HTMLButtonElement>) => {
      if (moveRef.current || press.current || event.button !== 0) return;
      const heading = headingOf(id);
      if (!heading) return;
      const rect = heading.getBoundingClientRect();
      press.current = {
        id,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastY: event.clientY,
        started: false,
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        anchor: null,
      };
      window.addEventListener("pointermove", onWindowMove);
      window.addEventListener("pointerup", onWindowUp);
      window.addEventListener("pointercancel", onWindowCancel);
    };

    const onKeyDown = (id: string, event: KeyboardEvent<HTMLButtonElement>) => {
      const m = moveRef.current;
      // A held Space or Enter repeats: only the first press picks up or drops.
      const pick = (event.key === " " || event.key === "Enter") && !event.repeat;
      if (!m) {
        if (!pick || press.current) return;
        event.preventDefault();
        const shown = latest.current.ids;
        snapshot();
        setMove({ id, mode: "keys", preview: shown.slice(), settling: false });
        announce(spoken.pickedUp(nameOf(id), ...placeIn(shown, id)));
        return;
      }
      if (m.mode !== "keys" || m.id !== id) return;
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        // The keys stop at the band's ends, as at the column's.
        const band = bandKeys(m.preview, id, bandOf);
        const at = band.indexOf(id) + (event.key === "ArrowUp" ? -1 : 1);
        if (at < 0 || at >= band.length) return;
        snapshot();
        setMove({ ...m, preview: moveInBand(m.preview, id, at, bandOf) });
        announce(spoken.moved(nameOf(id), at + 1, band.length));
      } else if (pick) {
        event.preventDefault();
        drop(true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        back(true);
      }
    };

    // Focus leaving the picked-up project's grip drops it. A grip React moves while rearranging blurs for a moment and
    // gets its focus back before this runs.
    const onBlur = (id: string, _event: FocusEvent<HTMLButtonElement>) => {
      const m = moveRef.current;
      if (!m || m.mode !== "keys" || m.id !== id) return;
      queueMicrotask(() => {
        const now = moveRef.current;
        if (!now || now.mode !== "keys" || now.id !== id) return;
        if (document.activeElement === grips.current.get(id)) return;
        drop(false);
      });
    };

    return {
      snapshot,
      clearSlide,
      slideMs,
      shownTop,
      placeCopy,
      glideCopy,
      headingOf,
      end,
      onPointerDown,
      onKeyDown,
      onBlur,
    };
  }, [setMove]);

  // Live events while a move is on: the preview keeps its order and follows projects that come and go, each at the end
  // of its band. The moved project leaving, or its band shrinking to it alone, ends the move as Esc would, without a
  // word.
  useLayoutEffect(() => {
    const m = moveRef.current;
    if (!m) return;
    const { order, movedGone } = followLive(m.preview, ids, m.id, bandOf);
    if (movedGone || bandKeys(order, m.id, bandOf).length < 2) c.end();
    else if (order !== m.preview) setMove({ ...m, preview: order });
  }, [ids, bandOf, c, setMove]);

  const stoodAt = useRef(place);
  useLayoutEffect(() => {
    if (stoodAt.current === place) return;
    stoodAt.current = place;
    if (press.current) c.end();
  }, [place, c]);

  // After a change of order or fold: where the lifted copy starts from, then each section's slide from where it stood
  // to where it stands now.
  useLayoutEffect(() => {
    const tops = before.current;
    const p = press.current;
    const lift = !!p && p.started && p.anchor === null && moveRef.current?.mode === "pointer";
    if (!tops && !lift) return;
    before.current = null;
    const now = new Map<string, number>();
    for (const [id, element] of sections.current) {
      c.clearSlide(element);
      now.set(id, element.getBoundingClientRect().top);
    }
    const ms = c.slideMs();
    if (lift && p) {
      p.anchor = c.headingOf(p.id)?.getBoundingClientRect().top ?? p.top;
      // From where the heading was pressed to its place in the folded column, by as much as the pointer has moved.
      if (ms > 0) c.glideCopy(c.shownTop(p), ms);
      else c.placeCopy();
    }
    if (!tops || ms <= 0) return;
    for (const [id, element] of sections.current) {
      const old = tops.get(id);
      const top = now.get(id);
      if (old === undefined || top === undefined || Math.abs(old - top) < 1) continue;
      element.style.setProperty("--slide-from", `${old - top}px`);
      element.setAttribute("data-sliding", "from");
      void element.offsetHeight;
      element.setAttribute("data-sliding", "to");
      slideTimers.current.set(
        element,
        window.setTimeout(() => c.clearSlide(element), ms),
      );
    }
  });

  // The keyboard's focus stays on the moved project's grip, through a rearrange and after the move ends.
  useLayoutEffect(() => {
    const m = moveRef.current;
    const id = m?.mode === "keys" ? m.id : keepFocus.current;
    keepFocus.current = null;
    if (!id) return;
    const grip = grips.current.get(id);
    const active = document.activeElement;
    if (grip && active !== grip && (active === null || active === document.body)) grip.focus({ preventScroll: true });
  });

  // Nothing outlives the column.
  useEffect(() => () => c.end(), [c]);

  const order = useMemo(
    () => (move ? move.preview.flatMap((id) => byId.get(id) ?? []) : items),
    [move, byId, items],
  );

  const sectionRefs = useRef(new Map<string, (element: HTMLElement | null) => void>());
  const sectionRef = useCallback((id: string) => {
    let ref = sectionRefs.current.get(id);
    if (!ref) {
      ref = (element) => {
        if (element) sections.current.set(id, element);
        else sections.current.delete(id);
      };
      sectionRefs.current.set(id, ref);
    }
    return ref;
  }, []);

  const gripRefs = useRef(new Map<string, (element: HTMLButtonElement | null) => void>());
  const gripRef = useCallback((id: string) => {
    let ref = gripRefs.current.get(id);
    if (!ref) {
      ref = (element) => {
        if (element) grips.current.set(id, element);
        else grips.current.delete(id);
      };
      gripRefs.current.set(id, ref);
    }
    return ref;
  }, []);

  // How many items each band holds: a grip shows only where its item has somewhere to go.
  const bandSizes = useMemo(() => {
    const sizes = new Map<string | undefined, number>();
    for (const item of items) sizes.set(item.band, (sizes.get(item.band) ?? 0) + 1);
    return sizes;
  }, [items]);

  const grip = useCallback(
    (id: string): HeadingGrip | undefined =>
      (bandSizes.get(byId.get(id)?.band) ?? 0) < 2
        ? undefined
        : {
            ref: gripRef(id),
            onPointerDown: (event) => c.onPointerDown(id, event),
            onKeyDown: (event) => c.onKeyDown(id, event),
            onBlur: (event) => c.onBlur(id, event),
            describedBy: helpId,
            lifted: move?.id === id,
          },
    [bandSizes, byId, gripRef, c, helpId, move?.id],
  );

  const columnRef = useCallback((element: HTMLElement | null) => {
    column.current = element;
  }, []);
  const copyRef = useCallback(
    (element: HTMLDivElement | null) => {
      copyEl.current = element;
      if (element) c.placeCopy();
    },
    [c],
  );

  return {
    items: order,
    columnProps: {
      ref: columnRef,
      "data-folded": move ? true : undefined,
      "data-dragging": move?.mode === "pointer" ? true : undefined,
      "data-takes-escape": move ? true : undefined,
      "data-still": still ? true : undefined,
    },
    helpId,
    help: REORDER_HELP,
    announcement,
    grip,
    sectionRef,
    slotId: move?.mode === "pointer" ? move.id : null,
    liftedId: move?.mode === "keys" ? move.id : null,
    copy: move?.mode === "pointer" ? (byId.get(move.id) ?? null) : null,
    copyRef,
    settling: move?.settling ?? false,
  };
}
