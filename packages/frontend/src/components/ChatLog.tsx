import { Fragment, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  type FileSource,
  LANES, planWaitWords, stillWaits, wayOnLine, type CardDetail, type CardWaiting, type ChatAuthor, type ChatItem, type PendingItem,
} from "@hive/shared";
import { apiWaitLine, limitWaitLine, pausedChatLines, restartWaitLine } from "./waitWords";
import { ActivityLine } from "./ActivityLine";
import type { BoxCommands } from "./barCommands";
import { ReplyFiles } from "./ChatFiles";
import { PendingCard, type AnswerFn } from "./PendingCard";
import { Button } from "./ui/Button";
import { ChatBubble } from "./ui/ChatBubble";
import { Markdown } from "./ui/Markdown";
import { YourWords } from "./YourWords";
import styles from "./ChatLog.module.css";

/** The log's line while a turn runs and nothing else shows (docs/specs/2026-11-28-instant-feedback-on-message.md). */
export const WORKING = "Thinking…";

/** How far short of the bottom still counts as the bottom, in pixels. */
const BOTTOM_SLACK = 8;

/** Whether a scrolling box is at its bottom, give or take a few pixels. */
export function isAtBottom(box: { scrollHeight: number; scrollTop: number; clientHeight: number }): boolean {
  return box.scrollHeight - box.scrollTop - box.clientHeight <= BOTTOM_SLACK;
}

/** An error or wait line, as the log draws it: its words only, and a wait's link to the card it comes with. */
export function ChatLine({ item }: { item: Extract<ChatItem, { kind: "error" }> }) {
  return (
    <ChatBubble from={item.wait ? "wait" : "error"}>
      {item.wait ? <WaitText message={item.message} wait={item.wait} /> : <ErrorText message={item.message} />}
    </ChatBubble>
  );
}

/** An error with this many lines after its first is a run's output, not a sentence. */
const OUTPUT_LINES_MIN = 3;

/**
 * An error line. A short one is a paragraph. One that carries a run's output (Ship's failing tests) keeps its first line
 * in the body face and sets the rest in mono, without the blank lines between them, cut to about twelve lines with
 * "Show all", as the hive's notes are. Nothing is dropped: the full text is in the element, and Show all opens it.
 */
function ErrorText({ message }: { message: string }) {
  const [first = "", ...rest] = message.split("\n");
  const output = rest.filter((line) => line.trim() !== "");
  const outputRef = useRef<HTMLPreElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  const shown = output.length >= OUTPUT_LINES_MIN;
  const text = output.join("\n");
  // Measured while clamped: the clamp cuts the output when its content is taller than its box.
  useLayoutEffect(() => {
    const el = outputRef.current;
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, text]);
  if (!shown) return <p>{message}</p>;
  return (
    <>
      <p>{first}</p>
      <pre className={styles.output} ref={outputRef} data-open={open || undefined}>
        {text}
      </pre>
      {long ? (
        <button type="button" className={styles.outputMore} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? "Show less" : "Show all"}
        </button>
      ) : null}
    </>
  );
}

/**
 * A chat's messages and error lines. A session's message and your own render as Markdown; the hive's notes stay plain,
 * and a note with a `cardId` links to that card by its first line. A message that directly follows one from the same author is a
 * continued one: its name is kept for screen readers only. A Hive note or an error line ends a run.
 */
export function ChatItems({ items, lane, chatId }: {
  items: ChatItem[];
  /** The lane the chat belongs to, for the image viewer's caption ("You · Refine · 10:41"). */
  lane?: string;
  /** The project chat the messages belong to: its replies show the files they made. */
  chatId?: string;
}) {
  return items.map((item, index) => {
    if (item.kind !== "message") return <ChatLine key={item.id} item={item} />;
    const prev = items[index - 1];
    const continued = item.from !== "hive" && prev?.kind === "message" && prev.from === item.from;
    const files =
      chatId && item.files?.length ? <ReplyFiles chatId={chatId} itemId={item.id} files={item.files} gone={item.filesGone} /> : null;
    const bubble = (
      <ChatBubble key={item.id} from={item.from} continued={continued}>
        {item.cardId ? (
          <CardNote text={item.text} cardId={item.cardId} />
        ) : item.from === "hive" ? (
          item.text
        ) : item.from === "you" ? (
          <YourWords text={item.text} caption={{ who: "You", lane, at: item.at }}>
            {(words) => <Markdown variant="chat">{words}</Markdown>}
          </YourWords>
        ) : (
          <Markdown variant="chat">{item.text}</Markdown>
        )}
        {item.from === "hive" ? null : files}
      </ChatBubble>
    );
    // A Hive note is one clamped line, so its files stand under it.
    return item.from === "hive" && files ? (
      <Fragment key={item.id}>
        {bubble}
        {files}
      </Fragment>
    ) : (
      bubble
    );
  });
}

/** A note about a card: its first line is the link, and what a chat's edit replaced follows as plain text to copy back. */
function CardNote({ text, cardId }: { text: string; cardId: string }) {
  const cut = text.indexOf("\n");
  if (cut === -1) return <Link to={`/cards/${cardId}`}>{text}</Link>;
  return (
    <>
      <Link to={`/cards/${cardId}`}>{text.slice(0, cut)}</Link>
      <span className={styles.replaced}>{text.slice(cut)}</span>
    </>
  );
}

/**
 * A plan's wait: the lead, what's missing, the card it comes with (a link) and the advice, in the words `planWaitWords`
 * gives (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The wait line).
 */
function WaitText({ message, wait }: { message: string; wait: NonNullable<Extract<ChatItem, { kind: "error" }>["wait"]> }) {
  const card = wait.card;
  if (!card || card.title === null) return <p role="status">{message}</p>;
  const words = planWaitWords({ missing: wait.missing, title: card.title, landed: !stillWaits(card) });
  const lane = card.lane ? (LANES.find((l) => l.id === card.lane)?.name ?? card.lane) : null;
  return (
    <p role="status">
      <strong>{words.lead}</strong> {words.missing} It comes with <Link to={`/cards/${card.id}`}>“{card.title}”</Link>
      {lane ? ` (${lane})` : null}. {words.advice}
    </p>
  );
}

interface Props {
  items: ChatItem[];
  /** Text of the block being written. */
  streaming: string;
  /** Who the streaming bubble is from. */
  streamingFrom: ChatAuthor;
  activity: string | null;
  /** The activity line is a wait (the committer's retry), not work: it shows still. */
  activityWait?: boolean;
  turnRunning: boolean;
  /** The card waits for the plan's limit or to try a failed turn again: its line sits where "Thinking…" does. */
  waiting?: CardWaiting;
  pending: PendingItem | null;
  /**
   * The card is paused: its Hive lines are drawn from this after the stored chat, a question stays quiet, and the
   * activity line shows nothing and doesn't move (docs/specs/2026-12-04-pause-a-card.md).
   */
  paused?: Pick<CardDetail, "paused" | "lane" | "appStopped"> | null;
  /** A question's answer failed to send. */
  onError: (message: string) => void;
  /** Where a pending item's answer goes; the card's own endpoint when left out. */
  answer?: AnswerFn;
  /** The files a waiting question's Chat about this box lists after @: the card's, or the project chat's. */
  files?: FileSource;
  /** What that box lists after `/`; left out, it lists nothing. */
  commands?: BoxCommands;
  /** Chat about this, pressed: puts the cursor in the chat's reply box. */
  onTalk?: () => void;
  /**
   * The page draws what waits for you above the lane bar, so the log leaves it out
   * (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Stacked): the question card while one waits, else
   * the way-on error or wait line (`wayOnLine`). With a question waiting, the error line stays at the log's end.
   */
  leadOutside?: boolean;
  /** The question card alone is drawn outside the log: over the lane's work, in a lane whose chat is a side column. */
  questionOutside?: boolean;
  /** Framed: the log scrolls on its own inside the panel, and its box keeps a floor. */
  framed?: boolean;
  /** What the log says while it has nothing in it. */
  emptyText?: string;
  /** The lane the chat belongs to, for the image viewer's caption. */
  lane?: string;
  /** The project chat it shows, whose replies carry files. */
  chatId?: string;
}

export interface ChatLogHandle {
  /** Follow the bottom again, as after you send a message. */
  jumpToBottom: () => void;
}

/** Now in ms, ticking each second while `active`, for a countdown. */
function useSecondClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

/**
 * A chat's log: its bubbles, the streaming one, the activity line and a waiting question. It follows the bottom while
 * you're there, and flags what arrived while you were scrolled up.
 */
export const ChatLog = forwardRef<ChatLogHandle, Props>(function ChatLog(
  { items, streaming, streamingFrom, activity, activityWait, turnRunning, waiting = null, pending, paused = null, onError, answer, files, commands, onTalk, leadOutside = false, questionOutside = false, framed, emptyText, lane, chatId },
  ref,
) {
  const now = useSecondClock(waiting?.kind === "api");
  // A wait's line wins, a tool's line comes next; otherwise a running turn with no text streaming and no question
  // waiting is thinking.
  const waitLine = waiting?.kind === "api" ? apiWaitLine(waiting.at, now) : (limitWaitLine(waiting ?? undefined) ?? restartWaitLine(waiting));
  const pausedLines = paused ? pausedChatLines({ ...paused, pending }) : [];
  // Paused whatever the lines say: a sign-off's pause draws none of its own.
  const isPaused = !!paused?.paused;
  const line = isPaused ? null : waitLine ?? activity ?? (turnRunning && !streaming && !pending ? WORKING : null);
  const last = items[items.length - 1];
  // The lead is the way-on line, past the hive's asides, as the page's Lead reads it
  // (docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md): an aside after it stays in the log.
  const lead = wayOnLine(items);
  const shown = leadOutside && !pending && lead?.kind === "error" ? items.filter((item) => item !== lead) : items;
  const drawnPending = leadOutside || questionOutside ? null : pending;
  const [unseen, setUnseen] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);
  // Whether the log was at its bottom before the latest content arrived; kept by the scroll listener.
  const followRef = useRef(true);
  const seenRef = useRef<{ chat: number; streaming: string; pending: string | undefined } | null>(null);

  function toBottom() {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }

  /**
   * The newest thing in the log, from its start: the bottom, or a waiting question that is taller than the log at its
   * top, so you read what it asks before its options. From there the log stops following: you scroll the question on.
   */
  function toNewest() {
    const log = logRef.current;
    const question = questionRef.current;
    const over = log && question ? question.offsetHeight - log.clientHeight : 0;
    if (!log || over <= 0) return toBottom();
    log.scrollTop = log.scrollHeight - log.clientHeight - over;
    followRef.current = false;
  }

  // After a render that changed what the log shows: follow it from the bottom, or flag what arrived while scrolled up.
  useLayoutEffect(() => {
    const pendingId = drawnPending?.id;
    const before = seenRef.current;
    seenRef.current = { chat: shown.length, streaming, pending: pendingId };
    if (before === null || followRef.current) {
      followRef.current = true;
      // Only a question that just came starts at its top: one you've scrolled through keeps you at its options.
      if (pendingId !== undefined && pendingId !== before?.pending) toNewest();
      else toBottom();
      return;
    }
    const added =
      shown.length > before.chat ||
      (streaming !== "" && streaming !== before.streaming) ||
      (pendingId !== undefined && pendingId !== before.pending);
    if (added) setUnseen(true);
  }, [shown.length, streaming, drawnPending?.id, line, pausedLines.length]);

  // The log's own box changes size when the window does, or when something below it grows (a hint, Stop, an error
  // line, a taller reply box, a project chat's draft form). Keep the log at its bottom here if it was there before the
  // change: a shrink can fire a scroll event first, which finds the log short of its bottom by the shrink and stops
  // following, so judge by where it was before the box got smaller.
  useEffect(() => {
    const log = logRef.current;
    if (!log || typeof ResizeObserver === "undefined") return;
    let height = log.clientHeight;
    const observer = new ResizeObserver(() => {
      const shrunk = Math.max(0, height - log.clientHeight);
      height = log.clientHeight;
      if (followRef.current || log.scrollHeight - log.scrollTop - log.clientHeight - shrunk <= BOTTOM_SLACK) {
        followRef.current = true;
        toBottom();
      }
    });
    observer.observe(log);
    return () => observer.disconnect();
  }, []);

  function onLogScroll() {
    const log = logRef.current;
    if (!log) return;
    followRef.current = isAtBottom(log);
    if (followRef.current) setUnseen(false);
  }

  function jumpToBottom() {
    followRef.current = true;
    setUnseen(false);
    toNewest();
  }

  useImperativeHandle(ref, () => ({ jumpToBottom }));

  const empty = shown.length === 0 && !streaming && !line && !drawnPending && !isPaused;
  const activityLine = line ? (
    <ActivityLine
      text={line}
      working={waitLine === null && !(activity && activityWait) && !pending}
      wait={waitLine !== null || Boolean(activity && activityWait)}
    />
  ) : null;
  // The streaming bubble follows the run rule against the last item, so the name doesn't flicker as the block lands.
  const streamingContinued = streamingFrom !== "hive" && last?.kind === "message" && last.from === streamingFrom;

  return (
    <div className={styles.logBox} data-framed={framed || undefined}>
      <div className={styles.log} role="log" aria-live="polite" ref={logRef} onScroll={onLogScroll}>
        <ChatItems items={shown} lane={lane} chatId={chatId} />
        {streaming ? (
          <ChatBubble from={streamingFrom} streaming continued={streamingContinued}>
            {streamingFrom === "hive" ? streaming : <Markdown variant="chat">{streaming}</Markdown>}
          </ChatBubble>
        ) : null}
        {/* A wait's line stands still, and so does a tool's line left above a question or permission that waits for
            you, as the Sessions feed's line does while its session asks. */}
        {activityLine}
        {pausedLines.map((text) => (
          <ChatBubble key={text} from="hive">
            {text}
          </ChatBubble>
        ))}
        {drawnPending ? (
          <div ref={questionRef}>
            <PendingCard item={drawnPending} onError={onError} answer={answer} files={files} commands={commands} paused={isPaused} onTalk={onTalk} />
          </div>
        ) : null}
        {empty && emptyText ? <p className={styles.empty}>{emptyText}</p> : null}
      </div>
      {unseen ? (
        <Button compact className={styles.newMessages} onClick={jumpToBottom}>
          ↓ New messages
        </Button>
      ) : null}
    </div>
  );
});
