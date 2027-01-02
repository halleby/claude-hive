import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { FolderNote } from "../components/FolderNote";
import { Header } from "../components/Header";
import { HomeGroups } from "../components/HomeGroups";
import { useRail, useWorkbench } from "../components/deskLayout";
import { useHomeLayout } from "../components/homeLayout";
import { useReceipts } from "../components/homeReceipt";
import { InProgressColumn } from "../components/InProgressColumn";
import { useCardsInProgress } from "../components/cardsInProgress";
import { entryKey, entryProject, useForYou } from "../components/forYou";
import { useHomeFolder } from "../components/homeFolder";
import { RestartLine } from "../components/RestartLine";
import { OneAtATime } from "../components/OneAtATime";
import { PhoneHome } from "../components/PhoneHome";
import { usePhoneWidth } from "../components/phone";
import { useOpenEntries } from "../components/openEntries";
import { useNext } from "../components/next";
import type { NextIdea } from "@hive/shared";
import styles from "./ForYou.module.css";

export function ForYou() {
  const { entries, error, loaded } = useForYou();
  const { layout } = useHomeLayout();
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
  // The desktop's layout (docs/changelog/2027-01-01-three-desktop-layouts.md): in the rail the projects stand on every
  // page, so Home doesn't repeat them; Workbench is the list with the picked card open beside it.
  const rail = useRail();
  const workbench = useWorkbench();
  // Which entries are open lives here, so it outlives live updates, the switch between the phone's Home and this one,
  // and going in and out of a folder: it's fed every entry, not only the folder's.
  const ids = useMemo(() => entries.map(entryKey), [entries]);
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
    () => (shownIds ? entries.filter((entry) => shownIds.has(entryProject(entry))) : entries),
    [entries, shownIds],
  );

  // The last press's receipt, held here for the list and the one card alike.
  const receipts = useReceipts(listed);

  // Each project's first idea in Next, for its heading (docs/changelog/2026-12-12-up-next.md). Next itself has its own
  // page (docs/specs/2026-12-12-next-on-its-own-page.md).
  const next = useNext();
  const nextByProject = useMemo(() => {
    const first = new Map<string, NextIdea>();
    for (const idea of next.view?.ideas ?? []) if (!first.has(idea.projectId)) first.set(idea.projectId, idea);
    return first;
  }, [next.view]);

  if (phone) {
    return (
      <>
        <Header />
        <RestartLine />
        <PhoneHome
          nowMs={nowMs}
          openEntries={openEntries}
          board={board}
          next={nextByProject}
          receipts={receipts}
        />
      </>
    );
  }
  const errorLine = error ? (
    <p className={styles.error} role="alert">
      {error}
    </p>
  ) : null;
  const folderNote = home.folder ? (
    <FolderNote
      className={styles.folderNote}
      name={home.folder.folder.name}
      outsideEntries={home.outsideEntries}
      empty={listed.length === 0}
    />
  ) : null;
  const waiting = new Set(listed.map(entryKey));
  // Nothing waits for you, so the projects are the page (docs/changelog/2026-12-26-quiet-home-shows-the-projects.md).
  const quiet = (layout === "list" || workbench) && listed.length === 0;
  const column = rail && !quiet ? null : (
    <InProgressColumn
      board={board}
      next={nextByProject}
      waiting={waiting}
      inside={layout === "one"}
      leads={quiet ? { nowMs } : undefined}
    />
  );
  if ((layout === "one" || workbench) && !quiet) {
    // Inside a folder only its own cards count: another project's waiting card isn't in `waiting`, and isn't working.
    const working = board.groups
      .filter((group) => !shownIds || shownIds.has(group.project.id))
      .flatMap((group) => group.cards)
      .filter((card) => !waiting.has(card.id) && !card.paused).length;
    // Workbench is as tall as the window: what stands over the desk, the restart's line or a folder's note, takes its
    // height from the desk, so the card's buttons stay at the window's foot.
    const Frame = workbench ? "div" : Fragment;
    const frame = workbench ? { className: styles.bench } : {};
    return (
      <>
        <Header />
        <Frame {...frame}>
        <RestartLine />
        <main>
          <h1 className={styles.hidden}>Home</h1>
          {errorLine || folderNote ? (
            <div className={styles.over} data-page-frame="">
              {errorLine}
              {folderNote}
            </div>
          ) : null}
          <OneAtATime
            entries={listed}
            nowMs={nowMs}
            openEntries={openEntries}
            receipts={receipts}
            working={working}
            loaded={loaded}
            aside={column}
            bench={workbench}
          />
        </main>
        </Frame>
      </>
    );
  }
  return (
    <>
      <Header />
      <RestartLine />
      <main className={styles.main} data-quiet={quiet || undefined} data-rail={rail || undefined}>
        <h1 className={styles.hidden}>Home</h1>
        <div className={styles.list}>
          {errorLine}
          {folderNote}
          <HomeGroups entries={listed} nowMs={nowMs} openEntries={openEntries} receipts={receipts} />
        </div>
        {/* Not before the list has loaded: until then nobody knows which place the projects take. */}
        {loaded ? column : null}
      </main>
    </>
  );
}
