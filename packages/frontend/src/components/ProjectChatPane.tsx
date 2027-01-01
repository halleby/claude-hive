import { useEffect, useRef, useState } from "react";
import {
  COMMAND_WITHOUT_IMAGES, HIVE_IDEA_COMMAND, HIVE_PHASES_COMMAND, IDEA_DRAFTING, PHASES_DRAFTING, canChatAbout, commandWord, ideaDraftBlock, joinImages, splitImages, type ProjectChatSummary, type ScratchFiles,
} from "@hive/shared";
import { api } from "../api/client";
import { IdeaDraftForm } from "./IdeaDraftForm";
import { PhaseListForm } from "./PhaseListForm";
import { ChatLog, type ChatLogHandle } from "./ChatLog";
import { comesBack, rememberSent, useEscToStop, usePutBack } from "./escToStop";
import { focusAtEnd, useFocusOnArrival } from "./focusOnArrival";
import type { BoxCommands } from "./barCommands";
import type { AnswerFn } from "./PendingCard";
import type { ProjectChatLive } from "./projectChatState";
import { ImageHead, imageBox } from "./ImageTray";
import { usePhoneWidth } from "./phone";
import { useImageTray, WAIT_FOR_IMAGES } from "./useImageTray";
import { Button } from "./ui/Button";
import { Panel } from "./ui/Panel";
import { PanelHead } from "./ui/PanelHead";
import { TextBox } from "./ui/TextBox";
// The reply row is the card chat's own, so the two can't drift apart.
import chatStyles from "./Chat.module.css";
import styles from "./ProjectChatPane.module.css";

const TALK_IT_OVER = "Talk it over: the question closes unanswered";

interface Props {
  projectId: string;
  /** The project's name, for the `/` list's last words; left out until it has loaded. */
  projectName?: string | null;
  /** The open chat; undefined on the new-chat page, where the first Send makes it. */
  chatId: string | undefined;
  /** The chat's live state; null for a new chat. */
  live: ProjectChatLive | null;
  /** What the chat's scratch folder holds; null until it's known. */
  files?: ScratchFiles | null;
  /** The first Send made the chat. */
  onCreated: (chat: ProjectChatSummary) => void;
  /** The draft form added an idea or closed: fetch the chat again. */
  onChanged: () => void;
}

/**
 * The chat column: its head, with the chat's own title and, wider than a phone, Make it an idea and Make it phases,
 * which act on the whole chat; the log; the draft form while one is open; the reply row, and under it Stop while a turn
 * runs. On a phone the head is for screen readers only, and the two Make buttons stand under the reply, beside Stop.
 */
export function ProjectChatPane({ projectId, projectName, chatId, live, files = null, onCreated, onChanged }: Props) {
  const phone = usePhoneWidth();
  const detail = live?.detail ?? null;
  const drafting = detail?.draft?.status === "drafting";
  const block = ideaDraftBlock({
    hasReply: detail?.chat.some((item) => item.kind === "message" && item.from === "project-chat") ?? false,
    turnRunning: detail?.turnRunning ?? false,
    asking: (detail?.pending ?? null) !== null,
    draftOpen: (detail?.draft ?? null) !== null,
    startFailed: detail?.draft?.status === "start-failed",
    draftKind: detail?.draft?.kind,
  });
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<ChatLogHandle>(null);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const tray = useImageTray({ keep: "chat-reply" });
  const commandImages = commandWord(text) !== null && tray.count > 0;
  const canSend = !drafting && (text.trim() !== "" || tray.ids.length > 0) && !tray.busy && !commandImages;
  // The images the chat's messages hold, for the draft forms' note: they go with the idea in its copy of the chat.
  const chatImages = (detail?.chat ?? []).reduce(
    (sum, item) => sum + (item.kind === "message" && item.from === "you" ? splitImages(item.text).ids.length : 0),
    0,
  );
  // One send at a time, as in a card's chat; a new chat sent twice would be two chats.
  const sending = useRef(false);
  // The pane is still on the page, for a new chat's answer that arrives after you went elsewhere.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  // You arrive at a new chat at once, and at an open chat once it has loaded.
  const arrival = chatId === undefined ? "new" : detail?.id === chatId ? chatId : null;
  useFocusOnArrival(replyRef, arrival, !drafting && (detail?.pending ?? null) === null);

  async function send() {
    const words = text.trim();
    const { ids } = tray;
    const body = joinImages(words, ids);
    if (!canSend || sending.current) return;
    sending.current = true;
    setError(null);
    try {
      if (chatId) {
        await api.sendChatMessage(chatId, { text: body });
        rememberSent(`chat:${chatId}`, body);
        setText((now) => (now.trim() === words ? "" : now));
        tray.clear(ids);
        logRef.current?.jumpToBottom();
      } else {
        const chat = await api.newProjectChat(projectId, { text: body });
        // Under the new chat's own id, before the pane moves to its address and mounts again.
        rememberSent(`chat:${chat.id}`, body);
        if (!here.current) return;
        setText("");
        tray.clear();
        onCreated(chat);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the message.");
    } finally {
      sending.current = false;
    }
  }

  /** Run a call, and say whether it succeeded. */
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setError(null);
    try {
      await action();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      return false;
    }
  }

  // The chat's two buttons, and what Claude Code reports for the checkout the chat runs in.
  const makes = block === null && chatId !== undefined;
  const commands: BoxCommands = {
    hive: [
      { name: HIVE_IDEA_COMMAND, label: "Make it an idea", enabled: makes, reason: block, press: () => void make() },
      { name: HIVE_PHASES_COMMAND, label: "Make it phases", enabled: makes, reason: block, press: () => void make("phases") },
    ],
    claude: { projectId },
    cards: { projectId },
    from: projectName ?? undefined,
  };
  function make(kind?: "phases") {
    if (!chatId) return undefined;
    return run(() => (kind ? api.draftIdea(chatId, kind) : api.draftIdea(chatId)));
  }

  // Esc presses Stop while it shows, and brings back the message the stopped reply was answering
  // (docs/specs/2026-12-01-esc-stops-a-chat-s-reply.md). Make it an idea's draft turn answers no message of yours.
  const putBack = usePutBack(replyRef, setText, tray);
  useEscToStop(replyRef, Boolean(detail?.turnRunning && chatId), async () => {
    if (!chatId || !detail) return;
    const back = drafting ? null : comesBack(`chat:${chatId}`, detail.chat);
    if ((await run(() => api.stopChat(chatId))) && back !== null) putBack(back);
  });

  // A chat asks only questions, so a permission card never comes; its answer has nowhere to go.
  const answer: AnswerFn = (itemId, body) => {
    if (!chatId) return Promise.reject(new Error("A chat asks only questions."));
    if ("answers" in body) return api.answerChat(chatId, { itemId, answers: body.answers });
    if ("chat" in body) return api.answerChat(chatId, { itemId, chat: body.chat });
    if ("talk" in body) return api.answerChat(chatId, { itemId, talk: true });
    return Promise.reject(new Error("A chat asks only questions."));
  };

  const title = detail?.title ?? "New chat";
  const makeButtons = (
    <div className={styles.make}>
      <Button compact icon="navigation.ideas" disabled={!makes} title={block ?? undefined} onClick={() => void make()}>
        Make it an idea
      </Button>
      <Button compact icon="navigation.make-phases" disabled={!makes} title={block ?? undefined} onClick={() => void make("phases")}>
        Make it phases
      </Button>
    </div>
  );
  const stop =
    detail?.turnRunning && chatId ? (
      <Button compact onClick={() => void run(() => api.stopChat(chatId))}>
        Stop
      </Button>
    ) : null;

  return (
    <Panel className={styles.panel}>
      <PanelHead
        className={styles.head}
        title={
          <span className={styles.chatTitle} title={title}>
            {title}
          </span>
        }
      >
        {phone ? null : (
          <div className={styles.headActions}>
            {/* Why the two are greyed, in words beside them: a tooltip alone says it to nobody who doesn't point. */}
            {block ? <span className={styles.why}>{block}</span> : null}
            {makeButtons}
          </div>
        )}
      </PanelHead>
      <ChatLog
        ref={logRef}
        framed
        chatId={chatId}
        items={detail?.chat ?? []}
        streaming={live?.streaming ?? ""}
        streamingFrom="project-chat"
        activity={live?.activity ?? null}
        // The draft turn is quiet: the reply box says Claude is drafting, and the log shows no thinking line for it.
        turnRunning={(detail?.turnRunning ?? false) && !drafting}
        pending={detail?.pending ?? null}
        onError={setError}
        answer={answer}
        onTalk={() => focusAtEnd(replyRef.current)}
        emptyText="Ask about the project's code, docs or history."
      />
      {/* The draft form and the reply keep the log's column: `column` measures it in the log's own reading size, and
          `columnBody` gives what stands in it the UI's size back. */}
      <div className={styles.column}>
        <div className={styles.columnBody}>
          {/* A start-failed draft is always the idea form's, whatever list it came from. */}
          {detail?.draft && chatId ? (
            detail.draft.kind === "phases" && detail.draft.status !== "start-failed" ? (
              <PhaseListForm projectId={projectId} chatId={chatId} draft={detail.draft} onChanged={onChanged} chatImages={chatImages} chatFiles={files} />
            ) : (
              <IdeaDraftForm projectId={projectId} chatId={chatId} draft={detail.draft} onChanged={onChanged} chatImages={chatImages} chatFiles={files} />
            )
          ) : null}
          <div className={styles.footer}>
            {error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : null}
            <form
              className={chatStyles.reply}
              {...imageBox(tray, drafting)}
              onSubmit={(event) => {
                event.preventDefault();
                if (canSend) void send();
              }}
            >
              <ImageHead
                tray={tray}
                disabled={drafting}
                label={
                  <label className={chatStyles.label} htmlFor="chat-reply">
                    Your message
                  </label>
                }
              />
              <TextBox
                ref={replyRef}
                id="chat-reply"
                keep={`${window.location.pathname}|chat-reply`}
                className={chatStyles.input}
                files={{ source: { projectId, from: "checkout" }, place: "above", className: chatStyles.slot }}
                commands={{ ...commands, place: "above" }}
                rows={3}
                value={text}
                placeholder={canChatAbout(detail?.pending) ? TALK_IT_OVER : undefined}
                disabled={drafting}
                onSend={() => void send()}
                canSend={canSend}
                onChange={(event) => setText(event.target.value)}
              />
              {commandImages || tray.busy ? (
                <p className={chatStyles.hint}>{commandImages ? COMMAND_WITHOUT_IMAGES : WAIT_FOR_IMAGES}</p>
              ) : null}
              {drafting ? <p className={chatStyles.hint}>{detail?.draft?.kind === "phases" ? PHASES_DRAFTING : IDEA_DRAFTING}</p> : null}
              <Button type="submit" variant="primary" className={chatStyles.send} disabled={!canSend}>
                Send
              </Button>
            </form>
            {/* Stop stands alone by the reply. A phone has no room in the head, so the two Make buttons stay here. */}
            {phone || stop ? (
              <div className={styles.actions}>
                {stop}
                {phone ? makeButtons : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </Panel>
  );
}
