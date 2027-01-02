import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "./animation";
import { ago } from "./ago";
import { STATE_ICON } from "./cardBadge";
import type { PaneFoot } from "./EntryShell";
import { entryKey, type HomeEntryOf } from "./forYou";
import { tagText } from "./ForYouEntry";
import { HomeEntry } from "./HomeEntry";
import { inGroups } from "./homeFront";
import type { Receipts } from "./homeReceipt";
import { ReceiptLine } from "./HomeGroups";
import type { OpenEntries } from "./openEntries";
import { usePhoneWidth } from "./phone";
import { useCardSwipe } from "./useCardSwipe";
import { Icon } from "./ui/Icon";
import styles from "./OneAtATime.module.css";

/**
 * The card to show once the list changed: the same one while it's there; when it's gone, the nearest that stood after
 * it, or else before it, so you go on where you were.
 */
export function keepPlace(was: readonly string[], now: readonly string[], current: string | null): string | null {
  if (current !== null && now.includes(current)) return current;
  const at = current === null ? -1 : was.indexOf(current);
  if (at >= 0) {
    const after = was.slice(at + 1).find((key) => now.includes(key));
    if (after) return after;
    const before = was.slice(0, at).reverse().find((key) => now.includes(key));
    if (before) return before;
  }
  return now[0] ?? null;
}

/** Enter answers this soon after a card came are the last card's: the key is still down, or pressed twice. */
const ENTER_AFTER_MS = 600;

/** What J, K and Enter mean something else in. */
const OWN_KEYS = "a, button, input, textarea, select, summary, [contenteditable], [role='menu'], [role='dialog']";

/** A card you turned away from is kept closed, so a question it was asking goes and takes no keys. */
const CLOSED: OpenEntries = { isOpen: () => false, setOpen: () => {} };

interface Props {
  /** The longest wait first; shown in the list's order, quick answers first. */
  entries: HomeEntryOf[];
  nowMs: number;
  openEntries: OpenEntries;
  receipts: Receipts;
  /** How many cards work on, for the empty pane. */
  working: number;
  /** Whether Home's list has loaded: before that nothing says "Nothing needs you". */
  loaded: boolean;
  /** Beside the phone's pager: the Projects filter. */
  tools?: ReactNode;
  /** Under the desktop's queue: the projects. */
  aside?: ReactNode;
  /** Workbench (docs/changelog/2027-01-01-three-desktop-layouts.md): the queue is a list pane and the card a sheet. */
  bench?: boolean;
}

/**
 * Home one card at a time (docs/changelog/2026-12-25-home-that-leads.md): the card fills the page, open, with its buttons
 * under your thumb, and the next one comes as you finish it. On a phone you swipe between them; on the desktop the queue
 * stands on the left, and J, K and Enter work.
 */
export function OneAtATime({ entries, nowMs, openEntries, receipts, working, loaded, tools, aside, bench = false }: Props) {
  const phone = usePhoneWidth();
  const still = useReducedMotion();
  const groups = useMemo(() => inGroups(entries).filter((group) => group.entries.length > 0), [entries]);
  const ordered = useMemo(() => groups.flatMap((group) => group.entries), [groups]);
  const groupId = useId();
  const keys = useMemo(() => ordered.map(entryKey), [ordered]);

  const [picked, setPicked] = useState<string | null>(null);
  const was = useRef<readonly string[]>(keys);
  const current = keepPlace(was.current, keys, picked);
  // Which way the card comes in: from the right for the next, from the left for the one before.
  const [from, setFrom] = useState<"next" | "back" | null>(null);
  useEffect(() => {
    was.current = keys;
    if (picked !== current) {
      setPicked(current);
      if (picked !== null) setFrom("next");
    }
  }, [keys, current, picked]);

  const at = current === null ? -1 : keys.indexOf(current);
  const { note } = receipts;
  // The receipt goes once you move on: it's about the card before this one.
  const [seen, setSeen] = useState<unknown>(null);
  const receipt = receipts.receipt !== null && receipts.receipt !== seen ? receipts.receipt : null;

  // The cards you've been on stay mounted, hidden, so words typed into one are there when you come back to it. In the
  // order you came to them, so none moves in the page while you write.
  const visited = useRef(new Set<string>());
  if (current !== null) visited.current.add(current);
  useEffect(() => {
    for (const key of visited.current) if (!keys.includes(key)) visited.current.delete(key);
  }, [keys]);

  // You turned to the card yourself, so it may take the focus from where you pressed.
  const turned = useRef(false);
  const go = useCallback(
    (key: string, way: "next" | "back") => {
      turned.current = key !== current;
      setPicked(key);
      setFrom(way);
      setSeen(receipts.receipt);
    },
    [receipts.receipt, current],
  );
  const step = useCallback(
    (by: -1 | 1) => {
      if (keys.length < 2) return;
      const now = current === null ? 0 : keys.indexOf(current);
      go(keys[(now + by + keys.length) % keys.length]!, by === 1 ? "next" : "back");
    },
    [keys, current, go],
  );

  // A new card starts at its top, and takes the focus, so the keys and a screen reader go on from it. One that comes by
  // itself never takes it from somewhere else you are, such as New idea or the Projects filter.
  const pane = useRef<HTMLDivElement>(null);
  const shownKey = useRef<string | null>(null);
  const shownAt = useRef(0);
  useLayoutEffect(() => {
    const before = shownKey.current;
    if (before === current) return;
    const mine = turned.current;
    turned.current = false;
    shownKey.current = current;
    shownAt.current = Date.now();
    if (before === null || current === null) return;
    const focused = document.activeElement;
    if (!mine && focused !== null && focused !== document.body && !pane.current?.contains(focused)) return;
    window.scrollTo(0, 0);
    // Workbench's sheet scrolls on its own, so the window's top isn't the card's.
    if (pane.current) pane.current.scrollTop = 0;
    pane.current?.querySelector<HTMLElement>("[data-entry-title]")?.focus({ preventScroll: true });
  }, [current]);

  useEffect(() => {
    if (phone) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest(OWN_KEYS)) return;
      // A menu, a dialog or a question of its own is open: the keys are its. One left open on a hidden card isn't.
      if (Array.from(document.querySelectorAll("[data-takes-escape]")).some((open) => !open.closest("[hidden]"))) return;
      if (event.key === "j" || event.key === "k") {
        event.preventDefault();
        step(event.key === "j" ? 1 : -1);
      } else if (event.key === "Enter" && !event.repeat && Date.now() - shownAt.current > ENTER_AFTER_MS) {
        const main = pane.current?.querySelector<HTMLElement>("[data-current] [data-main]");
        // A question has nothing to send until you pick: the keyboard goes to its first option.
        if (main) main.click();
        else pane.current?.querySelector<HTMLElement>("[data-current] [aria-pressed]")?.focus();
        event.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phone, step]);

  useCardSwipe(pane, step, phone && keys.length > 1);

  const queued = (other: HomeEntryOf, n: number, skip: string | null) => {
    const key = keys[n]!;
    if (key === skip) return null;
    const chat = other.kind === "chat";
    const stopped = !chat && other.item.card.state === "stopped";
    return (
      <li key={key}>
        <button
          type="button"
          className={styles.queued}
          data-state={stopped ? "stopped" : "needs-you"}
          aria-current={key === current || undefined}
          onClick={() => go(key, n < at ? "back" : "next")}
        >
          <span className={styles.lamp}>
            <Icon name={STATE_ICON[stopped ? "stopped" : "needs-you"]!} size="md" />
          </span>
          <span className={styles.queuedTitle}>{chat ? other.chat.chat.title : other.item.card.title}</span>
          <span className={styles.queuedWhere}>
            {chat ? other.chat.projectName : other.item.projectName} · {chat ? "Chat · question" : tagText(other.item)} ·{" "}
            {ago(chat ? other.chat.since : other.item.since, nowMs)}
          </span>
        </button>
      </li>
    );
  };
  const queue = (skip: string | null) => <ul className={styles.queue}>{ordered.map((other, n) => queued(other, n, skip))}</ul>;
  // Workbench's list keeps Home's groups, each under a small label. A label is no heading: the pane's title is the
  // list's one, and the groups only part it.
  const grouped = groups.map(({ group, name, entries: mine }) => (
    <Fragment key={group}>
      <p id={`${groupId}-${group}`} className={styles.queueGroup}>
        {name}
      </p>
      <ul className={styles.queue} aria-labelledby={`${groupId}-${group}`}>
        {mine.map((other) => queued(other, keys.indexOf(entryKey(other)), null))}
      </ul>
    </Fragment>
  ));

  const foot: PaneFoot = {
    ruler: bench,
    onLater: keys.length > 1 ? () => step(1) : null,
    keys: phone ? null : (
      <>
        <kbd>J</kbd> <kbd>K</kbd> next, previous · <kbd>Enter</kbd> does it
      </>
    ),
  };
  const card = (
    <div ref={pane} className={styles.pane} data-still={still || undefined}>
      {receipt ? <ReceiptLine receipt={receipt} /> : null}
      {[...visited.current].map((key) => {
        const mounted = ordered[keys.indexOf(key)];
        if (!mounted) return null;
        const here = key === current;
        return (
          <div key={key} className={styles.card} data-from={from ?? undefined} data-current={here || undefined} hidden={!here}>
            <HomeEntry
              entry={mounted}
              nowMs={nowMs}
              openEntries={here ? openEntries : CLOSED}
              onDone={(text) => note(key, text)}
              pane={here ? foot : undefined}
            />
          </div>
        );
      })}
      {current === null && loaded ? (
        <div className={styles.empty}>
          <h2 className={styles.emptyTitle}>Nothing needs you</h2>
          <p>
            {working === 0
              ? "Nothing is working right now."
              : `${working} ${working === 1 ? "card is" : "cards are"} working. The next one that needs you opens here.`}
          </p>
        </div>
      ) : null}
    </div>
  );

  if (phone) {
    return (
      <section className={styles.phone} aria-label="Needs you">
        <h2 className={styles.hidden}>Needs you</h2>
        <div className={styles.pager}>
          <button type="button" className={styles.turn} aria-label="Previous card" disabled={keys.length < 2} onClick={() => step(-1)}>
            <Icon name="controls.earlier" />
          </button>
          <span className={styles.place}>{keys.length > 0 ? `${at + 1} of ${keys.length}` : "0"}</span>
          <button type="button" className={styles.turn} aria-label="Next card" disabled={keys.length < 2} onClick={() => step(1)}>
            <Icon name="controls.later" />
          </button>
          <span className={styles.tools}>{tools}</span>
        </div>
        {card}
        {keys.length > 1 ? (
          <div className={styles.then}>
            <h2 className={styles.thenTitle}>Then</h2>
            {queue(current)}
          </div>
        ) : null}
      </section>
    );
  }
  return (
    <div className={styles.desk} data-page-frame="" data-bench={bench || undefined}>
      <div className={styles.side} data-scrolls-column>
        <nav aria-label="Needs you">
          <h2 className={styles.sideTitle}>
            Needs you <span className={styles.count}>{keys.length}</span>
          </h2>
          {bench ? grouped : queue(null)}
        </nav>
        {aside}
      </div>
      {card}
    </div>
  );
}
