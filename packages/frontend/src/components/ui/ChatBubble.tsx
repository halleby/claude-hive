import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { ChatAuthor } from "@hive/shared";
import styles from "./ChatBubble.module.css";

export const AUTHOR_LABEL: Record<ChatAuthor, string> = {
  you: "You",
  "product-owner": "Product owner",
  "spec-writer": "Spec writer",
  "spec-keeper": "Spec keeper",
  designer: "Designer",
  planner: "Planner",
  developer: "Developer",
  reviewer: "Reviewer",
  tester: "Tester",
  seeder: "Seeder",
  hive: "Hive",
  "project-chat": "Claude",
  verifier: "Verifier",
};

interface Props {
  from: ChatAuthor | "error" | "wait";
  streaming?: boolean;
  /** Follows a message from the same author: the name stays for screen readers and leaves the screen. */
  continued?: boolean;
  children: ReactNode;
}

/** The hive's own note: a quiet line cut to two lines, with "Show all" when the cut hides words. */
function HiveNote({ children }: { children: ReactNode }) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);

  // Measured while clamped: the clamp cuts the note when its content is taller than its box.
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, children]);

  return (
    <p className={styles.note} data-from="hive" data-long={long || undefined} data-open={open || undefined}>
      <span className={styles.noteText} ref={textRef}>
        <span className={styles.noteLabel}>{AUTHOR_LABEL.hive}:</span> {children}
      </span>
      {long ? (
        <button type="button" className={styles.noteMore} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? "Show less" : "Show all"}
        </button>
      ) : null}
    </p>
  );
}

/** A message bubble with its author's label. The hive's own notes are a quiet line, not a bubble. */
export function ChatBubble({ from, streaming = false, continued = false, children }: Props) {
  if (from === "hive") return <HiveNote>{children}</HiveNote>;
  const session = from !== "you" && from !== "error" && from !== "wait";
  return (
    <div className={styles.row} data-from={from} data-continued={(continued && from !== "error" && from !== "wait") || undefined}>
      {from !== "error" && from !== "wait" ? (
        <span className={continued ? `${styles.label} ${styles.visuallyHidden}` : styles.label}>{AUTHOR_LABEL[from]}</span>
      ) : null}
      <div className={styles.bubble} data-from={from} data-session={session || undefined} data-streaming={streaming || undefined}>
        {children}
      </div>
    </div>
  );
}
