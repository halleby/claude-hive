import { useCallback, useEffect, useRef, useState } from "react";
import type { ScratchFiles } from "@hive/shared";
import { api } from "../api/client";
import { onStreamOpen, subscribe } from "../api/events";

/**
 * What a project chat's scratch folder holds (docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md):
 * fetched when you open the chat, when the folder changes, and when the stream reconnects. Null until it's known.
 */
export function useChatFiles(chatId: string | undefined): ScratchFiles | null {
  const [listing, setListing] = useState<{ chatId: string; files: ScratchFiles } | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!chatId) return;
    const mine = ++latest.current;
    try {
      const files = await api.chatFiles(chatId);
      if (mine === latest.current) setListing({ chatId, files });
    } catch {
      // The list stays as it was: the replies name their own files, and the next change fetches again.
    }
  }, [chatId]);

  useEffect(() => {
    const unsubscribe = subscribe((event) => {
      if (event.type === "projectChat.files" && event.chatId === chatId) void load();
    });
    const unsubscribeOpen = onStreamOpen(() => void load());
    void load();
    return () => {
      unsubscribe();
      unsubscribeOpen();
      latest.current++;
    };
  }, [chatId, load]);

  return listing && listing.chatId === chatId ? listing.files : null;
}
