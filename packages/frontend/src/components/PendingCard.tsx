import { useEffect, useRef, useState } from "react";
import { canChatAbout, COMMAND_WITHOUT_IMAGES, commandWord, joinImages, splitImages, type AnswerBody, type FileSource, type PendingItem } from "@hive/shared";
import { api } from "../api/client";
import { buildAnswers, isComplete, pickOption, typeOwnWords, type QuestionInput } from "./answers";
import type { BoxCommands } from "./barCommands";
import { ImageField } from "./ImageTray";
import { usePhoneWidth } from "./phone";
import { IssueParts, IssueWriteUp } from "./IssueParts";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { Icon } from "./ui/Icon";
import { Markdown, markdownToPlain } from "./ui/Markdown";
import { TextBox } from "./ui/TextBox";
import { useImageTray, WAIT_FOR_IMAGES } from "./useImageTray";
import styles from "./PendingCard.module.css";
import { TextField } from "./ui/TextField";

type QuestionItem = Extract<PendingItem, { kind: "question" }>;
/** What the spec keeper's question carries about the issue behind it; null on every other question. */
type Explained = NonNullable<QuestionItem["explained"]>[number] | null;
type PermissionItem = Extract<PendingItem, { kind: "permission" }>;

/**
 * One question's own-words field with the tray of its images (docs/changelog/2026-12-23-pasted-images.md):
 * it reports its words with the images' markers joined on, and whether one still uploads. Picking an option remounts it
 * empty, since an option sends no images.
 */
function OwnWords({
  question, initial, generation, disabled, onText, onBusy,
}: {
  question: string;
  /** What the question's field held before Chat about this took its place: words, with the images' markers. */
  initial: string;
  /** Which field this is: picking an option makes a new one. Every report carries it, so the card drops a late one. */
  generation: number;
  disabled: boolean;
  onText: (text: string, generation: number) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [held] = useState(() => splitImages(initial));
  const [words, setWords] = useState(held.words);
  const tray = useImageTray({ initial: held.ids });
  const report = useRef({ onText, onBusy });
  report.current = { onText, onBusy };
  const idsKey = tray.ids.join(",");
  useEffect(() => {
    report.current.onText(joinImages(words, tray.ids), generation);
    // Only the words and the ready images change what the answer says.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words, idsKey]);
  useEffect(() => {
    report.current.onBusy(tray.busy);
  }, [tray.busy]);
  useEffect(() => () => report.current.onBusy(false), []);
  return (
    <ImageField tray={tray} disabled={disabled} hint={false}>
      <TextField
        className={styles.free}
        aria-label={`Your own words for: ${question}`}
        placeholder="Or answer in your own words"
        value={words}
        disabled={disabled}
        onChange={(event) => setWords(event.target.value)}
      />
    </ImageField>
  );
}

/** Where an answer goes. A card's questions go to For you's endpoint; a project chat sends its own. */
export type AnswerFn = (itemId: string, body: AnswerBody) => Promise<unknown>;

/** Where the card sits: in a chat, or inside a Home entry, where it drops its own lit frame and lamp. */
export type PendingPlacement = "chat" | "entry";

/**
 * The lamp in front of what waits for you, in a chat: the hand on the needs-you lamp, the one lit thing on the card page
 * while a question waits. Decorative: the question's own words say what it is. A Home entry has its own.
 */
function Lamp({ placement }: { placement: PendingPlacement }) {
  if (placement !== "chat") return null;
  return (
    <span className={styles.lamp} aria-hidden="true">
      <Icon name="badges.needs-you" />
    </span>
  );
}

interface CardProps<T> {
  item: T;
  onError: (message: string) => void;
  answer: AnswerFn;
  placement: PendingPlacement;
  /** The files Chat about this lists after @; left out, its box lists none. */
  files?: FileSource;
  /** What Chat about this lists after `/`; left out, its box lists nothing. */
  commands?: BoxCommands;
  /** The card is paused: the question stays, quiet, its options greyed, until you resume. */
  paused?: boolean;
}

/** The line under a paused card's question (docs/specs/2026-12-04-pause-a-card.md). */
export const PAUSED_QUESTION_NOTE = "The question waits until you resume the card.";

function PausedNote() {
  return <p className={styles.pausedNote}>{PAUSED_QUESTION_NOTE}</p>;
}

function QuestionCard({ item, onError, answer: sendAnswer, placement, files, commands, paused = false }: CardProps<QuestionItem>) {
  const [input, setInput] = useState<QuestionInput>({ picks: {}, free: {} });
  const [sending, setSending] = useState(false);
  const [chatting, setChatting] = useState(false);
  const [message, setMessage] = useState("");
  // Each question's own words appear afresh, empty, when you pick an option; this says which field is the live one.
  const [resets, setResets] = useState<Record<string, number>>({});
  // The same, written at once by a pick: a report the old field makes after the pick, as when an upload ends just
  // before it, is dropped rather than unpicking the option and bringing its images back.
  const generations = useRef<Record<string, number>>({});
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const messageTray = useImageTray();
  const waiting = Object.values(uploading).some(Boolean);
  // On a phone each option is a full-width button with its description in it.
  const phone = usePhoneWidth();
  const answers = buildAnswers(item.questions, input);
  const complete = isComplete(item.questions, answers) && !waiting;
  // A command leaves the question open and waits behind it, so the box gives way to the question once it's sent.
  const command = commandWord(message) !== null;
  const commandImages = command && messageTray.count > 0;
  const canSendChat =
    (message.trim() !== "" || messageTray.ids.length > 0) && !messageTray.busy && !commandImages && !sending && !paused;
  // The spec keeper's questions are the hive's own words, `1. <headline>` and plain words, so they stay plain text.
  // Every other question is a session's, written in Markdown.
  const plain = item.issueIds !== undefined;

  async function send(signoff: boolean) {
    setSending(true);
    try {
      await sendAnswer(item.id, signoff ? { answers, signoff: true } : { answers });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not send the answer.");
      setSending(false);
    }
  }

  async function sendChat() {
    const text = joinImages(message, messageTray.ids);
    if (!canSendChat) return;
    setSending(true);
    try {
      await sendAnswer(item.id, { chat: text });
      if (command) {
        setMessage("");
        setChatting(false);
        setSending(false);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not send the message.");
      setSending(false);
    }
  }

  /** One option's button. On a phone its description is in it; on a wide window it stands beside it. */
  function optionButton(q: QuestionItem["questions"][number], option: QuestionItem["questions"][number]["options"][number], e: Explained) {
    // The keeper's recommended choice, read from the item, never from the description's wording. Only the button's text
    // says so, as Claude Code writes it: the pick, and so the answer, stays the bare label.
    const recommended = e !== null && option.label === e.recommended;
    const picked = (input.picks[q.question] ?? []).includes(option.label);
    const label = recommended ? `${option.label} (Recommended)` : option.label;
    // Picked is a tint and a check, never only a border: the focus ring is the skin's own, apart from it.
    const check = picked ? <Icon name="laneActions.accept" size="md" className={styles.check} /> : null;
    return (
      <Button
        key={option.label}
        compact
        className={styles.option}
        aria-pressed={picked}
        disabled={paused}
        title={(plain ? option.description : markdownToPlain(option.description)) || undefined}
        onClick={() => {
          const next = (generations.current[q.question] ?? 0) + 1;
          generations.current[q.question] = next;
          setInput((prev) => pickOption(prev, q, option.label));
          setResets((prev) => ({ ...prev, [q.question]: next }));
        }}
      >
        {phone ? (
          <>
            <span className={styles.optionLabel}>{label}</span>
            {option.description ? (
              <span className={styles.optionDesc}>
                {plain ? option.description : markdownToPlain(option.description)}
              </span>
            ) : null}
            {check}
          </>
        ) : (
          <>
            {label}
            {check}
          </>
        )}
      </Button>
    );
  }

  return (
    <div className={styles.card} data-placement={placement} data-paused={paused || undefined}>
      {item.questions.map((q, n) => {
        const e = item.explained?.[n] ?? null;
        // An option with a description is a row, its button and then its words, so each is read once.
        const rows = q.options.some((option) => option.description);
        const legend = (
          <>
            {n === 0 && !paused ? <Lamp placement={placement} /> : null}
            <Chip>{q.header}</Chip>
            <span className={`${styles.text} ${styles.questionText}`}>
              {plain ? q.question : <Markdown variant="inline">{q.question}</Markdown>}
            </span>
          </>
        );
        // Chat about this swaps only the body, so the question you're talking about stays in view. A div, since the
        // question's Markdown may hold blocks a <p> can't.
        if (chatting) {
          return (
            <div key={q.question} className={styles.question}>
              <div className={styles.legend}>{legend}</div>
            </div>
          );
        }
        return (
          <fieldset key={q.question} className={styles.question}>
            <legend className={styles.legend}>{legend}</legend>
            {e ? (
              <>
                <IssueParts issue={e.issue} asked repeatOf={e.repeatOf ?? undefined} />
                <details className={styles.fold}>
                  <summary className={styles.summary}>Details</summary>
                  <IssueWriteUp issue={e.issue} />
                </details>
              </>
            ) : null}
            {q.multiSelect ? <p className={styles.hint}>Pick any that apply.</p> : null}
            {rows && !phone ? (
              <ul className={styles.optionRows}>
                {q.options.map((option) => (
                  <li key={option.label}>
                    {optionButton(q, option, e)}
                    {option.description ? (
                      <span className={styles.optionWords}>
                        {plain ? option.description : <Markdown variant="inline">{option.description}</Markdown>}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <div className={`${styles.options} ${styles.optionList}`}>
                {q.options.map((option) => optionButton(q, option, e))}
              </div>
            )}
            <OwnWords
              key={resets[q.question] ?? 0}
              question={q.question}
              initial={input.free[q.question] ?? ""}
              generation={resets[q.question] ?? 0}
              disabled={paused}
              onText={(text, generation) => {
                if (generation !== (generations.current[q.question] ?? 0)) return;
                setInput((prev) => typeOwnWords(prev, q, text));
              }}
              onBusy={(busy) => setUploading((prev) => ((prev[q.question] ?? false) === busy ? prev : { ...prev, [q.question]: busy }))}
            />
          </fieldset>
        );
      })}
      {paused ? <PausedNote /> : null}
      {chatting ? (
        <>
          <ImageField tray={messageTray} label="Your message" labelClassName={styles.messageLabel} htmlFor={`chat-about-${item.id}`}>
            <TextBox
              id={`chat-about-${item.id}`}
              className={styles.message}
              // The question sits in a chat log's own scroll box, which would cut a list above it off at its top edge.
              files={files && { source: files, place: "below" }}
              commands={commands && { ...commands, place: "below" }}
              rows={3}
              autoFocus
              value={message}
              onSend={() => void sendChat()}
              canSend={canSendChat}
              onChange={(event) => setMessage(event.target.value)}
            />
          </ImageField>
          {commandImages || messageTray.busy ? (
            <p className={styles.hint}>{commandImages ? COMMAND_WITHOUT_IMAGES : WAIT_FOR_IMAGES}</p>
          ) : null}
          <div className={styles.options}>
            <Button variant="primary" disabled={!canSendChat} onClick={() => void sendChat()}>
              Send
            </Button>
            <Button disabled={sending} onClick={() => setChatting(false)}>
              Back to the question
            </Button>
          </div>
        </>
      ) : (
        <div className={styles.options}>
          {waiting ? <p className={styles.hint}>{WAIT_FOR_IMAGES}</p> : null}
          {item.offersSignoff ? (
            <div className={styles.sendRow}>
              <Button
                variant="secondary"
                disabled={!complete || sending || paused}
                title="Send your answers. Once the review is applied, you press Sign off."
                onClick={() => void send(false)}
              >
                Send
              </Button>
              <Button
                variant="secondary"
                disabled={!complete || sending || paused}
                title="Send your answers. Once the review is applied, the card signs off and goes to Plan."
                onClick={() => void send(true)}
              >
                Send & sign off
              </Button>
            </div>
          ) : (
            <Button variant="primary" disabled={!complete || sending || paused} onClick={() => void send(false)}>
              Send
            </Button>
          )}
          {canChatAbout(item) ? (
            <Button disabled={sending || paused} onClick={() => setChatting(true)}>
              Chat about this
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function PermissionCard({ item, onError, answer, placement, paused = false }: CardProps<PermissionItem>) {
  const [sending, setSending] = useState(false);

  async function decide(allow: boolean) {
    setSending(true);
    try {
      await answer(item.id, { allow });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not send the answer.");
      setSending(false);
    }
  }

  return (
    <div className={styles.card} data-placement={placement} data-paused={paused || undefined}>
      <p className={`${styles.legend} ${styles.text}`}>
        {paused ? null : <Lamp placement={placement} />}
        <span>
          Allow <Chip mono>{item.toolName}</Chip>?
        </span>
      </p>
      <p className={styles.detail}>{item.detail}</p>
      <div className={styles.options}>
        <Button variant="primary" disabled={sending || paused} onClick={() => decide(true)}>
          Allow
        </Button>
        <Button disabled={sending || paused} onClick={() => decide(false)}>
          Deny
        </Button>
      </div>
      {paused ? <PausedNote /> : null}
    </div>
  );
}

export function PendingCard({
  item,
  onError,
  answer = api.answer,
  placement = "chat",
  files,
  commands,
  paused = false,
}: {
  item: PendingItem;
  onError: (message: string) => void;
  answer?: AnswerFn;
  /** `entry` inside a Home entry: the card sits on surface-2 with a hairline and no rail of its own. */
  placement?: PendingPlacement;
  /** The files Chat about this lists after @; left out, its box lists none. */
  files?: FileSource;
  /** What Chat about this lists after `/`; left out, its box lists nothing. */
  commands?: BoxCommands;
  /** The card is paused: quiet, nothing to answer until you resume. */
  paused?: boolean;
}) {
  // Keyed by id so a new item starts with fresh picks.
  return item.kind === "question" ? (
    <QuestionCard key={item.id} item={item} onError={onError} answer={answer} placement={placement} files={files} commands={commands} paused={paused} />
  ) : (
    <PermissionCard key={item.id} item={item} onError={onError} answer={answer} placement={placement} paused={paused} />
  );
}
