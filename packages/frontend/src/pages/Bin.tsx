import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { BinEntry, CardSummary, ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { emptyQuestion, forGoodQuestion, laneWords, minutesLeft, restoredPaused } from "../components/binText";
import { useSideColumn } from "../components/sideColumn";
import { PageFrame, PageHead, PageNote } from "../components/PageFrame";
import { clockTime } from "../components/usageTime";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { MarkSlot } from "../components/ui/MarkSlot";
import { ProjectMark } from "../components/ui/ProjectMark";
import styles from "./Bin.module.css";

const ALL = "all";

/**
 * The bin (docs/changelog/2026-12-24-deleted-cards-go-to-a-bin.md): the cards deleted in the last hour, the newest first,
 * each with Restore and Delete for good. It lists every project's, whatever the Projects filter says.
 */
export function Bin() {
  const [entries, setEntries] = useState<BinEntry[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  /** The card whose question is open, or `all` for Empty the bin's. */
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ at: string; message: string } | null>(null);
  const [left, setLeft] = useState<string[]>([]);
  const [restored, setRestored] = useState<CardSummary | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** The card, or `all`, whose button or question had the focus when it went: the focus goes back near it. */
  const refocus = useRef<string | null>(null);
  // A load that a newer one overtook is dropped, whichever way it ends.
  const counter = useRef(0);

  const load = useCallback(async () => {
    const mine = ++counter.current;
    try {
      const [bin, board] = await Promise.all([api.bin(), api.board()]);
      if (mine !== counter.current) return;
      setEntries(bin);
      setProjects(board.projects);
      setNow(Date.now());
      setError(null);
    } catch (err) {
      if (mine !== counter.current) return;
      setError(err instanceof Error ? err.message : "Could not load the bin.");
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  // Whatever changed while the stream was down.
  useStreamOpen(() => void load());
  useHiveEvents((event) => {
    if (event.type === "bin.updated" || event.type === "project.updated" || event.type === "project.deleted") void load();
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // The button that asked is back, or the card is gone and the title takes the focus. Never from where you went meanwhile.
  useEffect(() => {
    const at = refocus.current;
    if (at === null || busy !== null || asking !== null) return;
    refocus.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const button = [...document.querySelectorAll<HTMLElement>("[data-asks]")].find((el) => el.dataset.asks === at);
    (button ?? title.current)?.focus();
  }, [asking, busy, entries]);

  const cancel = useCallback((at: string) => {
    refocus.current = at;
    setAsking(null);
  }, []);

  // Escape closes the question with nothing done.
  useEffect(() => {
    if (!asking || busy) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel(asking);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [asking, busy, cancel]);

  /** One call at a time: its error shows where you pressed, and the list is read again either way. */
  async function run(at: string, call: () => Promise<void>) {
    refocus.current = at;
    setBusy(at);
    setFailure(null);
    setRestored(null);
    setLeft([]);
    try {
      await call();
      setAsking(null);
    } catch (err) {
      setFailure({ at, message: err instanceof Error ? err.message : "That didn't work. Try again." });
    } finally {
      setBusy(null);
      void load();
    }
  }
  const drop = (id: string) => setEntries((prev) => prev.filter((entry) => entry.card.id !== id));
  const restore = (id: string) =>
    run(id, async () => {
      setRestored((await api.restoreFromBin(id)).card);
      drop(id);
    });
  const forGood = (id: string) =>
    run(id, async () => {
      setLeft((await api.deleteFromBin(id)).left);
      drop(id);
    });
  const empty = () =>
    run(ALL, async () => {
      setLeft((await api.emptyBin()).left);
      setEntries([]);
    });

  function ask(at: string) {
    setFailure(null);
    setAsking(at);
  }

  const failed = (at: string) =>
    failure?.at === at ? (
      <p className={styles.error} role="alert">
        {failure.message}
      </p>
    ) : null;

  const question = (at: string, words: string, button: string, press: () => void) => (
    <Question key={at} words={words} button={button} busy={busy !== null} deleting={busy === at} onPress={press} onCancel={() => cancel(at)} />
  );

  const side = useSideColumn();
  return (
    <PageFrame width="reading">
      <PageHead
        title="Bin"
        titleRef={title}
        meta={entries.length > 0 ? <span className={styles.count}>{entries.length}</span> : null}
        actions={
          entries.length > 0 ? (
            <Button data-asks={ALL} disabled={busy !== null || asking === ALL} onClick={() => ask(ALL)}>
              Empty the bin
            </Button>
          ) : null
        }
      >
        <Link className={styles.back} to="/settings">
          <Icon name="navigation.back" className={styles.backIcon} />
          Settings
        </Link>
        <PageNote>A card you delete stays here for an hour. Then it goes for good, with its worktree, branches and history.</PageNote>
      </PageHead>
      {asking === ALL && entries.length > 0 ? question(ALL, emptyQuestion(entries), "Empty the bin", () => void empty()) : null}
      {failed(ALL)}
      {restored ? (
        <p className={styles.status} role="status">
          “{restored.title}” is back in {laneWords(restored.lane)}
          {restored.paused ? ", paused" : ""}. <Link to={`/cards/${restored.id}`}>Open the card</Link>
        </p>
      ) : null}
      {left.length > 0 ? (
        <div className={styles.status} role="status">
          <p>Deleted. Left behind, to clean up by hand:</p>
          <ul className={styles.names}>
            {left.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : loaded && entries.length === 0 ? (
        <p className={styles.empty}>The bin is empty.</p>
      ) : (
        // In a window with the room the cards stand two to a row, across the page's side column too: the bin has no
        // second panel to put there.
        <ul className={styles.list} data-both-columns={side || undefined}>
          {entries.map((entry) => {
            const { id, title, lane } = entry.card;
            const project = projects.find((p) => p.id === entry.card.projectId);
            const paused = restoredPaused(entry);
            return (
              <li key={id} className={styles.entry}>
                {project ? (
                  <p className={styles.project}>
                    <MarkSlot size="sm">
                      <ProjectMark size="sm" color={project.color} icon={project.icon} />
                    </MarkSlot>
                    {project.name}
                  </p>
                ) : null}
                <h2 className={styles.title}>{title}</h2>
                <p className={styles.line}>
                  Was in {laneWords(lane)} · deleted at <span className={styles.figure}>{clockTime(entry.binnedAt)}</span> · goes for good
                  in <span className={styles.figure}>{minutesLeft(entry.goesAt, now)}</span> min, at{" "}
                  <span className={styles.figure}>{clockTime(entry.goesAt)}</span>
                </p>
                {paused ? <p className={`${styles.line} ${styles.consequence}`}>{paused}</p> : null}
                {entry.ideas.length > 0 ? (
                  <div className={styles.line}>
                    <p>{entry.ideas.length === 1 ? "The idea that waits for it is here too:" : "The ideas that wait for it are here too:"}</p>
                    <ul className={styles.names}>
                      {entry.ideas.map((idea) => (
                        <li key={idea.id}>{idea.title}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {asking === id ? (
                  question(id, forGoodQuestion(entry), "Delete for good", () => void forGood(id))
                ) : (
                  <div className={styles.actions}>
                    <Button compact disabled={busy !== null} onClick={() => void restore(id)}>
                      {busy === id ? "Restoring…" : "Restore"}
                    </Button>
                    <Button compact data-asks={id} className={styles.forGood} disabled={busy !== null} onClick={() => ask(id)}>
                      Delete for good
                    </Button>
                  </div>
                )}
                {failed(id)}
              </li>
            );
          })}
        </ul>
      )}
    </PageFrame>
  );
}

/** What Delete for good and Empty the bin ask. It takes the focus as it opens, so a second Enter deletes nothing. */
function Question({ words, button, busy, deleting, onPress, onCancel }: {
  words: string;
  button: string;
  busy: boolean;
  deleting: boolean;
  onPress: () => void;
  onCancel: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <div ref={box} className={styles.confirm} role="group" aria-label={button} tabIndex={-1} data-takes-escape>
      <p className={styles.question}>{words}</p>
      <div className={styles.actions}>
        <Button compact variant="danger" disabled={busy} onClick={onPress}>
          {deleting ? "Deleting…" : button}
        </Button>
        <Button compact disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
