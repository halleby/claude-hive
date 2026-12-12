import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { FolderNote } from "../components/FolderNote";
import { Header } from "../components/Header";
import { ForYouEntry } from "../components/ForYouEntry";
import { InProgressColumn } from "../components/InProgressColumn";
import { useCardsInProgress } from "../components/cardsInProgress";
import { useForYou } from "../components/forYou";
import { useHomeFolder } from "../components/homeFolder";
import { RestartLine } from "../components/RestartLine";
import { PhoneHome } from "../components/PhoneHome";
import { usePhoneWidth } from "../components/phone";
import { useOpenEntries } from "../components/openEntries";
import { useUpNext } from "../components/upNext";
import { UpNextList } from "../components/UpNextList";
import type { UpNextIdea } from "@hive/shared";
import styles from "./ForYou.module.css";

export function ForYou() {
  const { items, error } = useForYou();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // One board read for Home (docs/specs/2026-12-06-project-folders-on-home.md): the column, the list and the phone read
  // the same projects, so they agree on the folders.
  const board = useCardsInProgress();
  const home = useHomeFolder(board);
  const navigate = useNavigate();

  const phone = usePhoneWidth();
  // Which entries are open lives here, so it outlives live updates, the switch between the phone's Home and this one,
  // and going in and out of a folder: it's fed every entry, not only the folder's.
  const ids = useMemo(() => items.map((item) => item.card.id), [items]);
  const openEntries = useOpenEntries(ids);

  // An address Home can't show, for a folder that's gone or all hidden, opens all of Home, and Back doesn't return to it.
  useEffect(() => {
    if (home.unknown) void navigate("/", { replace: true });
  }, [home.unknown, navigate]);

  // Going in or out of a folder starts the page at its top.
  const folderKey = home.folder?.key ?? null;
  const shownKey = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!board.loaded) return;
    const was = shownKey.current;
    shownKey.current = folderKey;
    if (was !== undefined && was !== folderKey) window.scrollTo(0, 0);
  }, [board.loaded, folderKey]);

  const shownIds = home.shownIds;
  const listed = useMemo(
    () => (shownIds ? items.filter((item) => shownIds.has(item.card.projectId)) : items),
    [items, shownIds],
  );

  // Up next (docs/changelog/2026-12-12-up-next.md): the projects Home shows, the Projects filter and a folder both, and
  // each project's first idea for its heading. The list waits for the board: before it loads, no project is shown, and
  // the list would say no idea can start.
  const upNext = useUpNext();
  const upNextShown = useMemo(
    () => new Set(board.groups.map((group) => group.project.id).filter((id) => !shownIds || shownIds.has(id))),
    [board.groups, shownIds],
  );
  const nextByProject = useMemo(() => {
    const first = new Map<string, UpNextIdea>();
    for (const idea of upNext.view?.ideas ?? []) if (!first.has(idea.projectId)) first.set(idea.projectId, idea);
    return first;
  }, [upNext.view]);

  if (phone) {
    return (
      <>
        <Header />
        <PhoneHome nowMs={nowMs} openEntries={openEntries} board={board} />
        {board.loaded ? (
          <div className={styles.phoneUpNext}>
            <UpNextList upNext={upNext} projects={board.projects} shownIds={upNextShown} />
          </div>
        ) : null}
      </>
    );
  }
  return (
    <>
      <Header />
      <RestartLine />
      <main className={styles.main}>
        <h1 className={styles.hidden}>Home</h1>
        <InProgressColumn board={board} next={nextByProject} />
        <div className={styles.list}>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          {home.folder ? (
            <FolderNote
              className={styles.folderNote}
              name={home.folder.folder.name}
              outsideEntries={home.outsideEntries}
              empty={listed.length === 0}
            />
          ) : null}
          {listed.map((item) => (
            <ForYouEntry
              key={item.card.id}
              item={item}
              nowMs={nowMs}
              open={openEntries.isOpen(item.card.id)}
              onOpenChange={(open) => openEntries.setOpen(item.card.id, open)}
            />
          ))}
          {board.loaded ? <UpNextList upNext={upNext} projects={board.projects} shownIds={upNextShown} /> : null}
        </div>
      </main>
    </>
  );
}
