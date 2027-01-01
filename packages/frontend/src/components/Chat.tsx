import { useEffect, useRef, useState, type ReactNode } from "react";
import { canChatAbout, COMMAND_WITHOUT_IMAGES, commandWord, isTalking, joinImages, type CardDetail, type ChatAuthor, type ChatItem, type Lane, type LaneActionId, type LaneActionState } from "@hive/shared";
import { api } from "../api/client";
import { useCardCommands } from "./barCommands";
import { LANE_ACTION_CALLS, actionOf, laneActionsFor, useLaneActionDone } from "./laneActions";
import { ChatItems, ChatLog, isAtBottom, type ChatLogHandle } from "./ChatLog";
import { comesBack, forgetSent, rememberSent, useEscToStop, usePutBack } from "./escToStop";
import { focusAtEnd, noOpenQuestion, useFocusOnArrival } from "./focusOnArrival";
import { ImageHead, imageBox } from "./ImageTray";
import { useImageTray, WAIT_FOR_IMAGES } from "./useImageTray";
import { useStackedWidth } from "./phone";
import { Button } from "./ui/Button";
import { TextBox } from "./ui/TextBox";
import styles from "./Chat.module.css";

const LANE_AUTHOR: Partial<Record<Lane, ChatAuthor>> = {
  refine: "product-owner",
  mockup: "designer",
  spec: "spec-writer",
  plan: "planner",
  build: "developer",
  check: "reviewer",
  // Try it's only turn is the spec keeper's reading of your Send back words, written into Try it's chat.
  tryit: "spec-keeper",
};

/** Why the reply box is closed right now, or null when you can write. Plan, Build and Check have no reply box at all (see Chat). */
export function replyHint(detail: CardDetail): string | null {
  if (detail.paused) return "Resume the card to reply";
  if (detail.lane !== "spec" || !detail.spec) return null;
  if (detail.spec.review === "running") return "Wait for the review";
  if (detail.spec.review === "applying" && !detail.pending) return "The spec writer is applying the review";
  return null;
}

interface Props {
  detail: CardDetail;
  streaming: string;
  activity: string | null;
  /** The activity line is a wait: it shows still. */
  activityWait?: boolean;
  /** The five chat lanes: the log scrolls on its own between the panel's title and the footer. */
  framed?: boolean;
  /** Takes the reply form's place (Try it's feedback form). */
  footer?: ReactNode;
  /** The lane view's one list of lane actions, for Esc's Stop; read from the card when left out. */
  actions?: LaneActionState[];
  /**
   * The stacked page's chat row is closed (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Stacked): the
   * chat stays mounted and hidden, so a half-written reply is kept. The question card and a last error line are drawn
   * above the lane bar instead of in the log, and the reply box doesn't take the cursor on arrival.
   */
  collapsed?: boolean;
  /** The question card is drawn over the lane's work, not in this chat. */
  questionOutside?: boolean;
  /**
   * Chat about this was pressed on the question over the closed chat row, which opened it: a new number each press, and
   * the reply box takes the cursor.
   */
  talks?: number;
  /** The chat's root, for the chat row's `aria-controls`. */
  id?: string;
  className?: string;
}

/** What a card's chat says on a wide window while nothing has been said in it: the chat row's own words. */
export const NO_MESSAGES = "No messages yet";

/** The lanes with no reply box: their sessions work on their own, and Try it has its feedback form instead. */
const NO_REPLY: ReadonlySet<Lane> = new Set<Lane>(["plan", "build", "check", "tryit", "ship"]);

/** Whether the lane's chat has a reply box: there Chat about this puts the cursor in it, and elsewhere in a talk box. */
export function hasReplyBox(lane: Lane): boolean {
  return !NO_REPLY.has(lane);
}

/**
 * A finished lane's chat, looked back at: only what was said, with nothing to type into or press
 * (docs/specs/2026-11-27-card-lane-artifacts.md).
 */
export function PastChat({ items, lane }: { items: ChatItem[]; lane?: string }) {
  if (items.length === 0) return <p className={styles.empty}>No chat in this lane.</p>;
  return (
    <div className={styles.past}>
      <ChatItems items={items} lane={lane} />
    </div>
  );
}

export { isAtBottom };

export function Chat({ detail, streaming, activity, activityWait, framed, footer, actions: given, collapsed = false, questionOutside = false, talks = 0, id, className }: Props) {
  const actions = given ?? laneActionsFor(detail);
  const stop = actionOf(actions, "stop");
  const laneActionDone = useLaneActionDone();
  const replies = hasReplyBox(detail.lane);
  // An amendment's question you talk over: its turn waits, and the reply box takes your words, so no box of its own.
  const talking = isTalking(detail.pending);
  const hint = replyHint(detail);
  const closed = hint !== null;
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<ChatLogHandle>(null);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const tray = useImageTray({ keep: "reply" });
  // Words, images or both; never while an image still uploads.
  const commandImages = commandWord(text) !== null && tray.count > 0;
  const canSend = !closed && (text.trim() !== "" || tray.ids.length > 0) && !tray.busy && !commandImages;
  const shownHint = hint ?? (commandImages ? COMMAND_WITHOUT_IMAGES : tray.busy ? WAIT_FOR_IMAGES : null);
  const commands = useCardCommands(detail);
  // On a wide window the chat is a column as tall as the window with the reply box at its foot. There the hint stands in
  // the label's row, so a hint that comes and goes never moves the box, and an empty log says so, since nothing else
  // stands in the column. The stacked page and the phone keep the hint under the box.
  const wide = !useStackedWidth();
  // One send at a time: a second Enter before the hive answers would send the same words again.
  const sending = useRef(false);
  // The lane's chat mounts afresh for each lane (it's keyed by lane), so this key is the arrival. Lanes without a reply
  // box leave the ref null, and the hook does nothing there. A closed chat row uses the key up, so opening it later
  // doesn't take the cursor.
  useFocusOnArrival(replyRef, `${detail.id}/${detail.lane}`, !closed && noOpenQuestion(detail.pending) && !collapsed);

  // Opening the chat row shows the chat at its newest message. On a stacked page the window scrolls, not the log.
  const wasCollapsed = useRef(collapsed);
  useEffect(() => {
    if (wasCollapsed.current && !collapsed) {
      logRef.current?.jumpToBottom();
      endRef.current?.scrollIntoView?.({ block: "end" });
    }
    wasCollapsed.current = collapsed;
  }, [collapsed]);

  useEffect(() => {
    if (talks > 0) focusAtEnd(replyRef.current);
  }, [talks]);

  async function send() {
    const words = text.trim();
    const { ids } = tray;
    const body = joinImages(words, ids);
    if (!canSend || sending.current) return;
    sending.current = true;
    setError(null);
    try {
      await api.sendMessage(detail.id, { text: body });
      rememberSent(`card:${detail.id}`, body);
      // Words you typed, and images you added, while it was sent are kept.
      setText((now) => (now.trim() === words ? "" : now));
      tray.clear(ids);
      logRef.current?.jumpToBottom();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the message.");
    } finally {
      sending.current = false;
    }
  }

  /** Run a call; a lane action's `id` is reported once the call succeeds. Says whether it succeeded. */
  async function run(action: () => Promise<unknown>, id?: LaneActionId): Promise<boolean> {
    setError(null);
    try {
      await action();
      if (id) laneActionDone(id);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      return false;
    }
  }

  // Esc presses Stop, which the lane bar shows, and brings back the message the stopped reply was answering
  // (docs/specs/2026-12-01-esc-stops-a-chat-s-reply.md). Only in a lane with a reply form, open, and not while the card
  // waits for Claude's API: Spec's hands-off turns and the waits are left to the bar's Stop.
  const putBack = usePutBack(replyRef, setText, tray);
  useEscToStop(replyRef, replies && !footer && stop !== undefined && !closed && detail.waiting === null, async () => {
    const back = comesBack(`card:${detail.id}`, detail.chat);
    if ((await run(() => LANE_ACTION_CALLS.stop(detail.id), "stop")) && back !== null) putBack(back);
  });
  // What the box sent is forgotten once this lane's chat goes (it's keyed by lane). A card that leaves the lane and comes
  // back, by Back to Spec or a parked card started again, gets a turn that writes no chat line of its own, so the walk
  // back would pass the old replies and reach your old message.
  useEffect(() => () => forgetSent(`card:${detail.id}`), [detail.id]);

  return (
    <div
      id={id}
      className={[styles.chat, className].filter(Boolean).join(" ")}
      data-framed={framed || undefined}
      hidden={collapsed}
    >
      <ChatLog
        ref={logRef}
        framed={framed}
        items={detail.chat}
        lane={detail.lane}
        streaming={streaming}
        streamingFrom={LANE_AUTHOR[detail.lane] ?? "product-owner"}
        activity={activity}
        activityWait={activityWait}
        turnRunning={detail.turnRunning}
        files={{ cardId: detail.id }}
        commands={commands}
        pending={detail.pending}
        paused={detail.paused ? detail : null}
        onError={setError}
        waiting={detail.waiting}
        leadOutside={collapsed}
        emptyText={framed && wide ? NO_MESSAGES : undefined}
        questionOutside={questionOutside || (replies && talking)}
        onTalk={() => focusAtEnd(replyRef.current)}
      />
      <div ref={endRef} className={styles.footer}>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {footer ? (
          footer
        ) : !replies ? null : (
          <form
            className={styles.reply}
            {...imageBox(tray, closed)}
            onSubmit={(event) => {
              event.preventDefault();
              if (canSend) void send();
            }}
          >
            <ImageHead
              tray={tray}
              disabled={closed}
              label={
                <>
                  <label className={styles.label} htmlFor="reply">
                    Your reply
                  </label>
                  {wide && shownHint ? <p className={styles.labelHint}>{shownHint}</p> : null}
                </>
              }
            />
            <TextBox
              ref={replyRef}
              id="reply"
              keep={`${window.location.pathname}|reply`}
              className={styles.input}
              files={{ source: { cardId: detail.id }, place: "above", className: styles.slot }}
              commands={{ ...commands, place: "above" }}
              rows={3}
              value={text}
              placeholder={
                talking ? "Talk it over: the session waits for your words"
                  : canChatAbout(detail.pending) ? "Talk it over: the question closes unanswered" : undefined
              }
              disabled={closed}
              onSend={() => void send()}
              canSend={canSend}
              onChange={(event) => setText(event.target.value)}
            />
            {!wide && shownHint ? <p className={styles.hint}>{shownHint}</p> : null}
            {/* Send sits beside the field at its height; the lane's actions are the bar's alone. While a question waits,
                Send isn't primary: the question's own Send is the one lit action. */}
            <Button
              type="submit"
              className={styles.send}
              variant={noOpenQuestion(detail.pending) ? "primary" : undefined}
              disabled={!canSend}
            >
              Send
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
