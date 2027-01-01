import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import { canChatAbout, isTalking, joinImages, type AnswerBody, type FileSource, type PendingItem } from "@hive/shared";
import { api } from "../api/client";
import { buildAnswers, isComplete, pickOption, typeOwnWords, type QuestionInput } from "./answers";
import type { BoxCommands } from "./barCommands";
import { ImageField } from "./ImageTray";
import { usePhoneWidth } from "./phone";
import { IssueParts, IssueWriteUp } from "./IssueParts";
import { Lamp } from "./PendingLamp";
import { TalkBox } from "./TalkBox";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { Icon } from "./ui/Icon";
import { Markdown, markdownToPlain } from "./ui/Markdown";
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
  question, generation, disabled, onText, onBusy,
}: {
  question: string;
  /** Which field this is: picking an option makes a new one. Every report carries it, so the card drops a late one. */
  generation: number;
  disabled: boolean;
  onText: (text: string, generation: number) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [words, setWords] = useState("");
  const tray = useImageTray();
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

interface CardProps<T> {
  item: T;
  onError: (message: string) => void;
  answer: AnswerFn;
  placement: PendingPlacement;
  /** The card is paused: the question stays, quiet, its options greyed, until you resume. */
  paused?: boolean;
}

/**
 * What a Home entry holds for its question (docs/changelog/2026-12-25-home-that-leads.md): the picks and words, so its
 * closed front shows and sends the same answer, and where Send and Chat about this stand when they're pinned under a
 * thumb. `into` is null until that place is drawn.
 */
export interface HeldAnswer {
  input: QuestionInput;
  setInput: Dispatch<SetStateAction<QuestionInput>>;
  /** Whether a picture of the answer still uploads. */
  onBusy: (busy: boolean) => void;
  into?: HTMLElement | null;
}

export const NO_ANSWER: QuestionInput = { picks: {}, free: {} };

/** The line under a paused card's question (docs/specs/2026-12-04-pause-a-card.md). */
export const PAUSED_QUESTION_NOTE = "The question waits until you resume the card.";

function PausedNote() {
  return <p className={styles.pausedNote}>{PAUSED_QUESTION_NOTE}</p>;
}

function QuestionCard({
  item, onError, answer: sendAnswer, placement, paused = false, onTalk, held,
}: CardProps<QuestionItem> & { onTalk?: () => void; held?: HeldAnswer }) {
  const own = useState<QuestionInput>(NO_ANSWER);
  const [input, setInput] = held ? [held.input, held.setInput] : own;
  const [sending, setSending] = useState(false);
  // Each question's own words appear afresh, empty, when you pick an option; this says which field is the live one.
  const [resets, setResets] = useState<Record<string, number>>({});
  // The same, written at once by a pick: a report the old field makes after the pick, as when an upload ends just
  // before it, is dropped rather than unpicking the option and bringing its images back.
  const generations = useRef<Record<string, number>>({});
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const waiting = Object.values(uploading).some(Boolean);
  const tellBusy = held?.onBusy;
  useEffect(() => tellBusy?.(waiting), [tellBusy, waiting]);
  // On a phone each option is a full-width button with its description in it.
  const phone = usePhoneWidth();
  const answers = buildAnswers(item.questions, input);
  const complete = isComplete(item.questions, answers) && !waiting;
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

  /** Chat about this: the press closes the question. The cursor goes first, inside the press, so a phone's keyboard rises. */
  async function talk() {
    onTalk?.();
    setSending(true);
    try {
      await sendAnswer(item.id, { talk: true });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not close the question.");
      setSending(false);
    }
  }

  /**
   * One option's button. On a phone its description is in it. Wider, the option is a row as wide as the card, and the
   * button's own hit area covers the whole row (PendingCard.module.css), so the row is the target while the button's
   * name stays its label and a link in the description stays a link.
   */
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
        compact={phone}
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
            <span className={styles.optionName}>{label}</span>
            {check}
          </>
        )}
      </Button>
    );
  }

  const chatAbout = canChatAbout(item) ? (
    <Button
      disabled={sending || paused}
      title="Closes the question unanswered, so you can talk it over."
      onClick={() => void talk()}
    >
      Chat about this
    </Button>
  ) : null;
  // At the foot of Workbench's sheet the buttons stand at the row's right end, so Send, the main one, comes last there.
  // Under the options, and at a phone's foot, Send leads as it did.
  const chatFirst = !phone && !!held?.into;
  const sendRow = (
    <div className={styles.options}>
      {waiting ? <p className={styles.hint}>{WAIT_FOR_IMAGES}</p> : null}
      {chatFirst ? chatAbout : null}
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
      {chatFirst ? null : chatAbout}
    </div>
  );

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
      {held?.into === undefined ? sendRow : held.into ? createPortal(sendRow, held.into) : null}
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
  onTalk,
  held,
}: {
  item: PendingItem;
  onError: (message: string) => void;
  answer?: AnswerFn;
  /** `entry` inside a Home entry: the card sits on surface-2 with a hairline and no rail of its own. */
  placement?: PendingPlacement;
  /** The files the talk box lists after @; left out, it lists none. */
  files?: FileSource;
  /** What the talk box lists after `/`; left out, it lists nothing. */
  commands?: BoxCommands;
  /** The card is paused: quiet, nothing to answer until you resume. */
  paused?: boolean;
  /** Chat about this: puts the cursor in the chat's own reply box, where it has one. */
  onTalk?: () => void;
  /** The answer a Home entry holds, for its closed front too; left out, the question keeps its own. */
  held?: HeldAnswer;
}) {
  if (item.kind === "question" && isTalking(item)) {
    return <TalkBox key={item.id} item={item} onError={onError} answer={answer} placement={placement} files={files} commands={commands} paused={paused} />;
  }
  // Keyed by id so a new item starts with fresh picks.
  return item.kind === "question" ? (
    <QuestionCard key={item.id} item={item} onError={onError} answer={answer} placement={placement} paused={paused} onTalk={onTalk} held={held} />
  ) : (
    <PermissionCard key={item.id} item={item} onError={onError} answer={answer} placement={placement} paused={paused} />
  );
}
