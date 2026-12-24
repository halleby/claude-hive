import { useCallback, useEffect, useRef, useState } from "react";
import type { HiveEvent, ProjectChatDetail } from "@hive/shared";
import { api } from "../api/client";
import { onStreamOpen, subscribe } from "../api/events";
import { applyProjectChatEvent, type ProjectChatLive } from "./projectChatState";
import { useRemote } from "./remote";

/**
 * A project chat page's live state, built like `useCardLive`: it subscribes before it fetches and holds whatever
 * arrives meanwhile, then applies it on top of the fetched chat. It refetches when the stream (re)connects and when the
 * chat changes (its state, its draft, its ideas). A refetch keeps the text being written, its hold and the activity
 * line, which the server never stores; only the first load starts them empty. A refetch after a gap (a stream open that
 * isn't the page's first) starts the text empty and held, since the deltas the gap lost would show the block from its
 * middle, and starts the activity line empty, as the card's does, since an idle chat's end may be among what the gap
 * lost. In the paired phone app the page's first load holds too while the chat has a turn running. The hold ends with
 * a message that isn't yours or an idle chat (see `ProjectChatLive.held`;
 * docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md).
 */
export function useProjectChatLive(id: string | undefined) {
  const [live, setLive] = useState<ProjectChatLive | null>(null);
  /** The chat was deleted, here or elsewhere. */
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const liveRef = useRef<ProjectChatLive | null>(null);
  const bufferRef = useRef<HiveEvent[] | null>(null);
  const latestLoad = useRef(0);
  /** An after-gap load is in flight, or failed: a load that replaces it starts empty and held too. */
  const gapPending = useRef(false);
  /** The phone app's first load is in flight, or failed: a load that replaces it holds while a turn runs. */
  const firstPending = useRef(false);
  const { remote } = useRemote();
  const remoteRef = useRef(remote);
  remoteRef.current = remote;

  const load = useCallback(async (options?: { afterGap?: boolean; phoneFirst?: boolean }) => {
    if (!id) return;
    if (options?.afterGap === true) gapPending.current = true;
    if (options?.phoneFirst === true) firstPending.current = true;
    const mine = ++latestLoad.current;
    const buffer: HiveEvent[] = [];
    bufferRef.current = buffer;
    try {
      const detail: ProjectChatDetail = await api.projectChat(id);
      if (mine !== latestLoad.current) return;
      const before = liveRef.current;
      const gap = gapPending.current;
      const firstHold = firstPending.current && detail.turnRunning;
      const base: ProjectChatLive = {
        detail,
        streaming: gap || firstHold ? "" : before?.streaming ?? "",
        activity: gap ? null : before?.activity ?? null,
      };
      let next: ProjectChatLive = gap || firstHold || before?.held === true ? { ...base, held: true } : base;
      for (const event of buffer) next = applyProjectChatEvent(next, event);
      bufferRef.current = null;
      gapPending.current = false;
      firstPending.current = false;
      liveRef.current = next;
      setLive(next);
      setError(null);
      // The chat changed meanwhile: what an update doesn't carry is only in a fetch.
      if (buffer.some((event) =>
        (event.type === "projectChat.updated" && event.chat.id === id) || (event.type === "projectChat.files" && event.chatId === id))) void load();
    } catch (err) {
      if (mine !== latestLoad.current) return;
      bufferRef.current = null;
      setError(err instanceof Error ? err.message : "Could not load the chat.");
    }
  }, [id]);

  useEffect(() => {
    liveRef.current = null;
    setLive(null);
    setError(null);
    setGone(false);
    gapPending.current = false;
    firstPending.current = false;
    const unsubscribe = subscribe((event) => {
      // Checked before buffering, as in useCardLive: a delete during a load mustn't be dropped with the buffer.
      if (event.type === "projectChat.deleted" && event.chatId === id) {
        setGone(true);
        return;
      }
      if (bufferRef.current) {
        bufferRef.current.push(event);
        return;
      }
      const prev = liveRef.current;
      if (!prev) return;
      const next = applyProjectChatEvent(prev, event);
      liveRef.current = next;
      setLive(next);
      if (event.type === "projectChat.updated" && event.chat.id === prev.detail.id) void load();
      // Its folder changed: which of its replies' files are gone is in a fetch.
      if (event.type === "projectChat.files" && event.chatId === prev.detail.id) void load();
    });
    // Whatever happened while the stream was down (a hive restart, a slow connect) is in the chat itself.
    // The page's first open on the phone app holds too while a turn runs; the desktop's streams on as before.
    const unsubscribeOpen = onStreamOpen((open) => {
      const first = open?.first === true;
      void load({ afterGap: !first, phoneFirst: first && remoteRef.current });
    });
    void load();
    return () => {
      unsubscribe();
      unsubscribeOpen();
      latestLoad.current++;
      bufferRef.current = null;
    };
  }, [id, load]);

  return { live, error, reload: load, gone };
}
