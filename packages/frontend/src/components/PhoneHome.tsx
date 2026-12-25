import { useId, useMemo, useState } from "react";
import type { NextIdea } from "@hive/shared";
import { entryKey, entryProject, useForYou } from "./forYou";
import { useCardsInProgress, type CardsInProgress, type ProgressGroup } from "./cardsInProgress";
import { FolderHead } from "./FolderHead";
import { FolderNote } from "./FolderNote";
import { FolderRow } from "./FolderRow";
import { useHomeFolder } from "./homeFolder";
import { useFoldedProjects } from "./foldedProjects";
import { EntryList, HomeGroups } from "./HomeGroups";
import { useHomeLayout } from "./homeLayout";
import { useReceipts, type Receipts } from "./homeReceipt";
import { HomeProjectHeading } from "./HomeProjectHeading";
import { MiniTile } from "./MiniTile";
import { NextIdeaLine } from "./NextIdeaLine";
import { OneAtATime } from "./OneAtATime";
import { ProjectFilter } from "./ProjectFilter";
import { blockedFix, blockedTitle } from "./settings/PhoneNotifications";
import { useAppKind } from "./phoneApp";
import { readPermission, turnOn, usePhoneSettings } from "./phonePush";
import { useStandalone } from "./phone";
import { useRemote } from "./remote";
import { RestartControl } from "./RestartControl";
import type { OpenEntries } from "./openEntries";
import { Button } from "./ui/Button";
import { Panel } from "./ui/Panel";
import styles from "./PhoneHome.module.css";

/** Where this browser remembers Home's grouping on a phone, as the Board remembers `hive.boardLayout`. */
export const HOME_BY_KEY = "hive.homeBy";

type By = "status" | "project";

// Storage can be missing or refuse: then Home opens By status, and the switch still works for the visit.
function readBy(): By {
  try {
    return localStorage.getItem(HOME_BY_KEY) === "project" ? "project" : "status";
  } catch {
    return "status";
  }
}

/** Where this browser remembers that Home's notification offer was set aside. */
export const NOTIFY_OFFER_KEY = "hive.notifyOffer";

function offerHidden(): boolean {
  try {
    return localStorage.getItem(NOTIFY_OFFER_KEY) === "hidden";
  } catch {
    return false;
  }
}

/**
 * Home's notification offer (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The phone's screens):
 * in the installed app only. It asks nothing until you press Turn on notifications.
 */
function NotifyOffer() {
  const { settings, set } = usePhoneSettings();
  const kind = useAppKind();
  const [permission, setPermission] = useState(readPermission);
  const [hidden, setHidden] = useState(offerHidden);
  const [allowed, setAllowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (allowed) {
    return (
      <p className={styles.allowed} role="status">
        ✓ Notifications are on for this phone.
      </p>
    );
  }
  if (!settings) return null;
  if (permission === "denied") {
    // Once the kind is known, so the warning never names the wrong settings path first
    // (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md, The blocked hint).
    if (!kind) return null;
    return (
      <Panel title={blockedTitle(kind)} tone="warning" className={styles.offer}>
        <p className={styles.offerText}>{blockedFix(kind, window.location.origin)}</p>
      </Panel>
    );
  }
  const wanted = permission === "default" || (permission === "granted" && !settings.subscribed);
  if (!wanted || hidden) return null;

  async function press() {
    setBusy(true);
    setError(null);
    try {
      const result = await turnOn(settings!.publicKey);
      setPermission(readPermission());
      if (result.kind === "on") {
        set(result.settings);
        setAllowed(true);
      } else if (result.kind === "failed") setError(result.message);
    } finally {
      setBusy(false);
    }
  }

  function notNow() {
    setHidden(true);
    try {
      localStorage.setItem(NOTIFY_OFFER_KEY, "hidden");
    } catch {
      // Hidden for this visit only.
    }
  }

  return (
    <Panel title="Notifications on this phone" className={styles.offer}>
      <p className={styles.offerText}>Get a notification when a card needs you, even with the app closed.</p>
      <div className={styles.offerActions}>
        <Button variant="primary" disabled={busy} onClick={() => void press()}>
          Turn on notifications
        </Button>
        <Button variant="ghost" disabled={busy} onClick={notNow}>
          Not now
        </Button>
      </div>
      {error ? (
        <p className={styles.offerError} role="alert">
          {error}
        </p>
      ) : null}
    </Panel>
  );
}

/**
 * Home on a phone (docs/specs/2026-12-01-mobile-view-over-meshnet.md, The page at phone width): one list, By status or
 * By project, built from the same data as the desktop's column and list. It uses no secure-context API. The Projects
 * filter sits beside By status / By project, and By project's headings fold a project's cards away
 * (docs/changelog/2026-12-06-home-folds-projects-and-the-phone-filters-from-home.md). By project names each project's
 * next idea under its heading, inside a folder too; Next itself has its own page
 * (docs/specs/2026-12-12-next-on-its-own-page.md).
 */
export function PhoneHome(props: PhoneHomeProps) {
  return props.board ? <Phone {...props} board={props.board} /> : <OwnBoard {...props} />;
}

interface PhoneHomeProps {
  nowMs?: number;
  /** Home's open entries, held by the page so they outlive this list's By status / By project switch. */
  openEntries: OpenEntries;
  /** The board Home reads; without one the list reads its own. */
  board?: CardsInProgress;
  /** Each project's first idea in Next, for its By project heading (docs/specs/2026-12-12-next-on-its-own-page.md). */
  next?: ReadonlyMap<string, NextIdea>;
  /** The last press's receipt, held by the page; without it the list holds its own. */
  receipts?: Receipts;
}

function OwnBoard(props: PhoneHomeProps) {
  return <Phone {...props} board={useCardsInProgress()} />;
}

const inProgressOf = (groups: ProgressGroup[]) => groups.reduce((sum, group) => sum + group.cards.length, 0);

function Phone({
  nowMs = Date.now(),
  openEntries,
  board,
  next,
  receipts: given,
}: PhoneHomeProps & { board: CardsInProgress }) {
  const { entries: allEntries, error, loaded } = useForYou();
  const { layout } = useHomeLayout();
  const { groups: allGroups, loaded: boardLoaded } = board;
  const home = useHomeFolder(board);
  // Inside a folder By status lists only that folder's cards and projects, as the desktop's list does.
  const inFolder = home.shownIds;
  const waiting = useMemo(
    () => (inFolder ? allEntries.filter((entry) => inFolder.has(entryProject(entry))) : allEntries),
    [allEntries, inFolder],
  );
  const groups = useMemo(
    () => (inFolder ? allGroups.filter((group) => inFolder.has(group.project.id)) : allGroups),
    [allGroups, inFolder],
  );
  const own = useReceipts(waiting);
  const receipts = given ?? own;
  const [by, setBy] = useState<By>(readBy);
  const folds = useFoldedProjects();
  const id = useId();
  const { remote } = useRemote();
  const standalone = useStandalone();

  function choose(sort: By) {
    setBy(sort);
    try {
      localStorage.setItem(HOME_BY_KEY, sort);
    } catch {
      // Remembered for this visit only.
    }
  }

  // A card with a Home entry shows as that entry, so its tile would only repeat it.
  const waitingIds = useMemo(() => new Set(waiting.map(entryKey)), [waiting]);
  const quiet = useMemo(
    () =>
      groups.flatMap(({ project, cards }) =>
        cards.filter((card) => !waitingIds.has(card.id)).map((card) => ({ card, project })),
      ),
    [groups, waitingIds],
  );
  // A paused card has its own section after Working, and Working no longer lists it.
  const working = useMemo(() => quiet.filter(({ card }) => !card.paused), [quiet]);
  const paused = useMemo(() => quiet.filter(({ card }) => card.paused), [quiet]);

  const projectSection = ({ project, cards, ideas, chats }: ProgressGroup) => {
    const entries = waiting.filter((entry) => entryProject(entry) === project.id);
    const tiles = cards.filter((card) => !waitingIds.has(card.id));
    const cardsId = `${id}-cards-${project.id}`;
    return (
      <section key={project.id} className={styles.section} aria-label={project.name}>
        <HomeProjectHeading
          project={project}
          chats={chats}
          ideas={ideas}
          fold={{ folded: folds.isFolded(project.id), onToggle: () => folds.toggle(project.id), controls: cardsId }}
        />
        <div id={cardsId} className={styles.foldable} hidden={folds.isFolded(project.id)}>
          {next?.get(project.id) ? <NextIdeaLine idea={next.get(project.id)!} /> : null}
          <EntryList
            entries={entries}
            nowMs={nowMs}
            openEntries={openEntries}
            showProject={false}
            receipt={receipts.receipt?.projectId === project.id ? receipts.receipt : null}
            note={receipts.note}
          />
          {tiles.length > 0 ? (
            <ul className={styles.tiles}>
              {tiles.map((card) => (
                <li key={card.id}>
                  <MiniTile card={card} mark={project} projectName={project.name} showProject={false} />
                </li>
              ))}
            </ul>
          ) : null}
          {entries.length + tiles.length === 0 ? <p className={styles.none}>Nothing in progress.</p> : null}
        </div>
      </section>
    );
  };

  const groupOf = new Map(groups.map((group) => [group.project.id, group]));
  const projectsIn = (ids: string[]) => ids.flatMap((projectId) => groupOf.get(projectId) ?? []);
  const byProject = home.folder ? (
    <>
      <FolderHead
        name={home.folder.folder.name}
        projects={home.folder.shownIds.length}
        inProgress={inProgressOf(projectsIn(home.folder.shownIds))}
        outside={home.outside}
      />
      {projectsIn(home.folder.shownIds).map(projectSection)}
    </>
  ) : (
    // The folder rows first, then one hairline, then the loose projects
    // (docs/specs/2026-12-14-divider-and-toggle-in-the-projects-pane.md).
    home.shown.flatMap((unit, index) => {
      if (unit.kind === "project") {
        const group = groupOf.get(unit.key);
        if (!group) return [];
        return home.shown[index - 1]?.kind === "folder"
          ? [<hr key="divider" className={styles.divider} />, projectSection(group)]
          : [projectSection(group)];
      }
      const inside = projectsIn(unit.shownIds);
      return (
        <section key={unit.key} className={styles.section} aria-label={unit.folder.name}>
          <FolderRow
            name={unit.folder.name}
            address={unit.folder.address}
            folderKey={unit.key}
            projects={inside.length}
            inProgress={inProgressOf(inside)}
            needsYou={home.needsYouIn(unit.shownIds)}
            replied={home.repliedIn(unit.shownIds)}
          />
        </section>
      );
    })
  );

  // One card at a time (Settings' Home): the card first, then what works on and the projects. By project is the list's.
  const one = layout === "one";
  return (
    <main className={styles.home} data-by={by} data-layout={layout}>
      <h1 className={styles.hidden}>Home</h1>
      <RestartControl place="home" />
      {remote && standalone ? <NotifyOffer /> : null}
      {one ? null : (
        <div className={styles.controls}>
          <div className={styles.by} role="group" aria-label="Sort Home">
            {/* Short words so both fit one line at 360px; the names stay whole for screen readers. */}
            <Button aria-label="By status" aria-pressed={by === "status"} onClick={() => choose("status")}>
              Status
            </Button>
            <Button aria-label="By project" aria-pressed={by === "project"} onClick={() => choose("project")}>
              Project
            </Button>
          </div>
          <ProjectFilter />
        </div>
      )}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {one || by === "status" ? (
        <>
          {home.folder ? (
            <FolderNote
              name={home.folder.folder.name}
              outsideEntries={home.outsideEntries}
              empty={waiting.length === 0}
            />
          ) : null}
          {one ? (
            <OneAtATime
              entries={waiting}
              nowMs={nowMs}
              openEntries={openEntries}
              receipts={receipts}
              working={working.length}
              loaded={loaded}
              tools={<ProjectFilter />}
            />
          ) : (
            <HomeGroups entries={waiting} nowMs={nowMs} openEntries={openEntries} receipts={receipts} />
          )}
          <section className={styles.section} aria-labelledby="phone-working">
            <h2 className={styles.sectionTitle} id="phone-working">
              Working{" "}
              {working.length > 0 ? <span className={styles.count}>{working.length}</span> : null}
            </h2>
            {working.length > 0 ? (
              <ul className={styles.tiles}>
                {working.map(({ card, project }) => (
                  <li key={card.id}>
                    <MiniTile card={card} mark={project} projectName={project.name} />
                  </li>
                ))}
              </ul>
            ) : boardLoaded ? (
              <p className={styles.none}>Nothing is working right now.</p>
            ) : null}
          </section>
          {paused.length > 0 ? (
            <section className={styles.section} aria-labelledby="phone-paused">
              <h2 className={styles.sectionTitle} id="phone-paused">
                Paused <span className={styles.count}>{paused.length}</span>
              </h2>
              <ul className={styles.tiles}>
                {paused.map(({ card, project }) => (
                  <li key={card.id}>
                    <MiniTile card={card} mark={project} projectName={project.name} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className={styles.section} aria-labelledby="phone-projects">
            <h2 className={styles.sectionTitle} id="phone-projects">
              Projects
            </h2>
            {groups.map(({ project, ideas, chats }) => (
              <HomeProjectHeading key={project.id} project={project} chats={chats} ideas={ideas} size="row" />
            ))}
          </section>
        </>
      ) : (
        byProject
      )}
    </main>
  );
}
