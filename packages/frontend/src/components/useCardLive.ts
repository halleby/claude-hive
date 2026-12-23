import { useCallback, useEffect, useRef, useState } from "react";
import type { CardDetail, HiveEvent } from "@hive/shared";
import { api } from "../api/client";
import { onStreamOpen, subscribe } from "../api/events";
import { applyCardEvent, type CardLive } from "./cardState";
import { useRemote } from "./remote";

/**
 * The card page's live state. It subscribes to the event stream before it fetches the card and holds whatever
 * arrives meanwhile, then applies it on top of the fetched card (chat items the fetch already has are skipped by
 * id). It refetches when the stream (re)connects and when the card changes lane, because the chat and the panels
 * belong to the lane. A refetch after a gap (a stream open that isn't the page's first) starts the text being written
 * empty and held: the deltas the gap lost would show the block from its middle, so deltas are dropped until the block
 * lands (see `CardLive.held`). In the paired phone app the page's first load holds too while the card has a turn
 * running, since a fresh start after a tap or a discarded page met the block from its middle as well
 * (docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md). Any other load keeps a hold that is on.
 */
export function useCardLive(id: string | undefined) {
  const [live, setLive] = useState<CardLive | null>(null);
  /** The card was deleted, here or elsewhere. */
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const liveRef = useRef<CardLive | null>(null);
  const bufferRef = useRef<HiveEvent[] | null>(null);
  const latestLoad = useRef(0);
  /** Set with `gone`: a card deleted together with its waiting ideas gets their card.deleted too, and mustn't refetch. */
  const goneRef = useRef(false);
  /** An after-gap load is in flight, or failed: a load that replaces it holds too. */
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
      const detail: CardDetail = await api.card(id);
      if (mine !== latestLoad.current) return;
      const hold =
        gapPending.current || (firstPending.current && detail.turnRunning) || liveRef.current?.held === true;
      let next: CardLive = hold
        ? { detail, streaming: "", activity: null, activityWait: false, held: true }
        : { detail, streaming: "", activity: null, activityWait: false };
      for (const event of buffer) next = applyCardEvent(next, event);
      bufferRef.current = null;
      gapPending.current = false;
      firstPending.current = false;
      liveRef.current = next;
      setLive(next);
      setError(null);
      // A lane change that arrived meanwhile: the chat and the panels of the new lane are only in a fetch.
      if (next.detail.lane !== detail.lane) void load();
    } catch (err) {
      if (mine !== latestLoad.current) return;
      bufferRef.current = null;
      setError(err instanceof Error ? err.message : "Could not load the card.");
    }
  }, [id]);

  useEffect(() => {
    liveRef.current = null;
    setLive(null);
    setError(null);
    setGone(false);
    goneRef.current = false;
    gapPending.current = false;
    firstPending.current = false;
    const unsubscribe = subscribe((event) => {
      if (goneRef.current) return;
      // Checked before buffering: a delete during a load would otherwise be dropped with the buffer, or replayed onto a
      // card that no longer exists.
      if (event.type === "card.deleted" && event.cardId === id) {
        goneRef.current = true;
        setGone(true);
        return;
      }
      // A card that waits for this one: its chain (waitedBy) may have changed, which only a fetch tells. So may an idea
      // that now waits for this card, or for an idea in its chain: it joins the chain, and Delete must name it. Only an
      // idea can be in a chain, so a started card that once waited for this one doesn't refetch on every update.
      const concerned = (cardId: string | undefined) =>
        !!cardId && !!liveRef.current?.detail.waitedBy?.some((entry) => entry.id === cardId);
      const joins = (card: Extract<HiveEvent, { type: "card.updated" }>["card"]) =>
        card.lane === "ideas" && card.waitsFor.some((link) => link.id === id || concerned(link.id));
      if (
        (event.type === "card.deleted" && concerned(event.cardId)) ||
        (event.type === "card.updated" && event.card.id !== id && (concerned(event.card.id) || joins(event.card)))
      ) {
        void load();
        return;
      }
      if (bufferRef.current) {
        bufferRef.current.push(event);
        return;
      }
      const prev = liveRef.current;
      if (!prev) return;
      const next = applyCardEvent(prev, event);
      liveRef.current = next;
      setLive(next);
      if (event.type === "card.updated" && event.card.id === prev.detail.id && event.card.lane !== prev.detail.lane) {
        void load();
      }
      // No event carries the amendment's takenOver, and it turns true with a hive note in the chat (you wrote, or the
      // writer ended waiting): load again, but only on an amendment's own Spec visit, not taken over and not signed off
      // (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, What stays).
      const amendment = prev.detail.amendment;
      if (
        event.type === "chat.message" && event.cardId === prev.detail.id &&
        event.item.kind === "message" && event.item.from === "hive" &&
        prev.detail.lane === "spec" && amendment && !amendment.takenOver && amendment.signedOff === null
      ) {
        void load();
      }
    });
    // Whatever happened while the stream was down (a hive restart, a slow connect) is in the card itself.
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
