// The mockup's page: a bar with one tab per version over that version's page, in a frame of its own
// (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md, The viewer page). It stands outside PageFrame
// and the header: the bar is the header's shell, and the frame fills the rest of the window.
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { useParams, useSearchParams } from "react-router";
import { mockupPageHref } from "../api/client";
import { setOutOfFront } from "../api/events";
import { HiveMark } from "../components/HiveMark";
import { lastVersion, rememberVersion } from "../components/lastVersion";
import { versionLinks } from "../components/mockupLink";
import { useCardLive } from "../components/useCardLive";
import { Button } from "../components/ui/Button";
import { ProjectMark } from "../components/ui/ProjectMark";
import { Segmented } from "../components/ui/Segmented";
import styles from "./MockupView.module.css";

/** What a frame may do: run the mockup's scripts, forms, popups and dialogs, in an opaque origin with no top navigation. */
const SANDBOX = "allow-scripts allow-forms allow-popups allow-modals";

/** A version's frame is kept by its folder and page: a version whose page changes gets a new frame. */
function frameKey(version: { folder: string; href: string }): string {
  return `${version.folder}\n${version.href}`;
}

export function MockupView() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const { live, error, gone } = useCardLive(id);
  const detail = live?.detail ?? null;
  const mockup = detail?.mockup ?? null;
  const current = mockup?.current ?? null;
  const versions = versionLinks(id, mockup);
  const asked = params.get("version");

  // The shown version: the address's, then the one this browser showed last, then the first, whichever is still a
  // version.
  const remembered = lastVersion(id);
  const shown =
    versions.find((v) => v.folder === asked) ?? versions.find((v) => v.folder === remembered) ?? versions[0] ?? null;
  const shownKey = shown ? frameKey(shown) : null;

  // The frames opened so far, in the order they first showed. The shown one is open from this render on; a version
  // that left the list takes its frame with it. The order never changes, since moving a frame would reload it.
  const [opened, setOpened] = useState<string[]>([]);
  const openKeys = shownKey === null || opened.includes(shownKey) ? opened : [...opened, shownKey];
  useEffect(() => {
    if (shownKey !== null) setOpened((prev) => (prev.includes(shownKey) ? prev : [...prev, shownKey]));
  }, [shownKey]);

  // The address and this browser's memory follow the shown version, with no history entry; a page drops `version`.
  const shownFolder = shown?.folder ?? null;
  const isPage = current?.kind === "pages";
  useEffect(() => {
    if (shownFolder !== null) {
      rememberVersion(id, shownFolder);
      if (asked !== shownFolder) {
        setParams((prev) => {
          const next = new URLSearchParams(prev);
          next.set("version", shownFolder);
          return next;
        }, { replace: true });
      }
    } else if (isPage && asked !== null) {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete("version");
        return next;
      }, { replace: true });
    }
  }, [id, shownFolder, isPage, asked, setParams]);

  // This tab never counts as the hive's page in front, so notifications still arrive while you compare versions.
  useEffect(() => {
    setOutOfFront(true);
    return () => setOutOfFront(false);
  }, []);

  const title = detail?.title ?? null;
  const shownName = shown?.name ?? null;
  useEffect(() => {
    if (title === null) document.title = "Claude Hive";
    else document.title = shownName !== null ? `${shownName} · ${title} · Claude Hive` : `${title} · Claude Hive`;
  }, [title, shownName]);

  const baseId = useId();
  const tabId = (index: number) => `${baseId}-tab-${index}`;
  const frameId = (index: number) => `${baseId}-frame-${index}`;
  const shownIndex = shown ? versions.indexOf(shown) : -1;

  // The selected tab scrolls into view when the tabs don't fit the width.
  const shownTab = shownIndex >= 0 ? tabId(shownIndex) : null;
  useEffect(() => {
    if (shownTab !== null) document.getElementById(shownTab)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [shownTab]);

  function select(folder: string) {
    rememberVersion(id, folder);
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("version", folder);
      return next;
    }, { replace: true });
  }

  // The ARIA tab pattern: ← and → go round the ends, Home and End go to the first and the last, and the focus follows.
  function onTabKey(event: KeyboardEvent<HTMLDivElement>) {
    if (versions.length === 0 || shownIndex < 0) return;
    const last = versions.length - 1;
    const to =
      event.key === "ArrowRight" ? (shownIndex === last ? 0 : shownIndex + 1)
      : event.key === "ArrowLeft" ? (shownIndex === 0 ? last : shownIndex - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (to === null) return;
    event.preventDefault();
    select(versions[to]!.folder);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[to]?.focus();
  }

  if (gone) return <p className={styles.line}>This card is gone.</p>;
  if (!live) return error ? <p className={styles.line}>{error}</p> : null;
  if (!mockup || !current) return <p className={styles.line}>This card has no mockup yet.</p>;
  if (current.kind === "link") {
    return (
      <p className={styles.line}>
        This mockup is a Claude Design link:{" "}
        <a href={current.url} target="_blank" rel="noopener">
          {current.url}
        </a>
      </p>
    );
  }
  if (current.kind === "pages") {
    // After a pick, or for a single page: the page alone, as its own link opens it, with no bar.
    return (
      <iframe
        className={styles.alone}
        src={mockupPageHref(id, mockup, current.page)}
        title={mockup.picked?.name ?? detail!.title}
        sandbox={SANDBOX}
      />
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.bar} data-shell>
        <span className={styles.hive} role="img" aria-label="Claude Hive" title="Claude Hive">
          <HiveMark />
        </span>
        <Segmented role="tablist" label="Versions" className={styles.tabs} onKeyDown={onTabKey}>
          {versions.map((v, index) => {
            const selected = v === shown;
            return (
              <Button
                key={v.folder}
                compact
                className={styles.tab}
                role="tab"
                id={tabId(index)}
                aria-selected={selected}
                aria-controls={frameId(index)}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(v.folder)}
              >
                {v.name}
              </Button>
            );
          })}
        </Segmented>
        <span className={styles.card}>
          <ProjectMark color={detail!.projectColor} icon={detail!.projectIcon} size="sm" />
          <span className={styles.cardText}>
            <span className={styles.project}>{detail!.projectName} · </span>
            {detail!.title}
          </span>
        </span>
      </header>
      <main className={styles.frames}>
        {openKeys.map((key) => {
          const index = versions.findIndex((v) => frameKey(v) === key);
          const version = versions[index];
          if (!version) return null;
          return (
            <iframe
              key={key}
              className={styles.frame}
              id={frameId(index)}
              role="tabpanel"
              aria-labelledby={tabId(index)}
              title={version.name}
              src={version.href}
              sandbox={SANDBOX}
              hidden={key !== shownKey}
            />
          );
        })}
      </main>
    </div>
  );
}
