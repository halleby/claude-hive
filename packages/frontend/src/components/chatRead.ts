/**
 * Marks a project chat's reply read while you have the chat in view
 * (docs/changelog/2026-12-12-project-chat-unread-replies.md): the page shows the chat, its tab is visible and its window
 * has the focus, as the presence the page reports says. A reply that ends while you look is read at once, so neither
 * Chat's dot nor a notification follows; one that ends while you're away waits until you come back to it.
 */
import { useEffect } from "react";
import { api } from "../api/client";

/** In front as api/events.ts counts it for presence: visible, and its window focused. */
const inView = () => document.visibilityState === "visible" && document.hasFocus();

export function useReadWhileInView(chatId: string | undefined, unread: boolean): void {
  useEffect(() => {
    if (!chatId || !unread) return;
    let asked = false;
    const read = () => {
      if (asked || !inView()) return;
      asked = true;
      // A failed post is dropped: the next time the window comes to the front asks again.
      void api.readChat(chatId).catch(() => {
        asked = false;
      });
    };
    read();
    document.addEventListener("visibilitychange", read);
    window.addEventListener("focus", read);
    return () => {
      document.removeEventListener("visibilitychange", read);
      window.removeEventListener("focus", read);
    };
  }, [chatId, unread]);
}
