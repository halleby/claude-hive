import { useState } from "react";
import type { MockupInfo } from "@hive/shared";
import { api, mockupHref, mockupShotHref } from "../api/client";
import { ConfirmRow } from "./ConfirmRow";
import { Button } from "./ui/Button";
import { OPEN_MOCKUP, openMockupHref, versionLinks } from "./mockupLink";
import { OpenMockupLink } from "./OpenMockupLink";
import { useStackedWidth } from "./phone";
import styles from "./MockupPanel.module.css";

export const LINK_WITHOUT_FILES_HINT =
  "The hive can't open this link. Give the designer a path to exported screens, or the spec goes by the chat alone.";

/** A look-back's link, which opens what is left of the mockup in a new tab. */
function OpenLink({ href }: { href: string }) {
  return (
    <a className={styles.open} href={href} target="_blank" rel="noopener">
      {OPEN_MOCKUP}
    </a>
  );
}

/**
 * Pick's state: null draws no Pick button (the card is paused or waits for Claude's API); a reason greys it with the
 * reason as its title; `{ reason: null }` lets it be pressed.
 */
export type PickProp = { reason: string | null } | null;

/** "You picked “B · Field” of 2 versions.", or null before a pick. */
export function pickedLine(mockup: MockupInfo | null): string | null {
  const picked = mockup?.picked;
  if (!picked) return null;
  return `You picked “${picked.name}” of ${picked.others.length + 1} versions.`;
}

/** The question Pick asks: the picked name, then every other name. */
export function pickQuestion(name: string, others: string[]): string {
  return `Pick “${name}”? The hive deletes the other versions: ${others.map((n) => `“${n}”`).join(", ")}.`;
}

function VersionRow({
  cardId,
  name,
  folder,
  others,
  pick,
}: {
  cardId: string;
  name: string;
  folder: string;
  others: string[];
  pick: PickProp;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await api.pickVersion(cardId, folder);
      setAsking(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not pick the version.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={styles.version}>
      <div className={styles.versionHead}>
        <span className={styles.versionName}>{name}</span>
        {pick && !asking ? (
          <Button compact disabled={pick.reason !== null} title={pick.reason ?? undefined} onClick={() => setAsking(true)}>
            Pick
          </Button>
        ) : null}
      </div>
      {pick && asking ? (
        <ConfirmRow
          action={{ label: "Pick", confirm: pickQuestion(name, others) }}
          busy={busy}
          onConfirm={() => void confirm()}
          onCancel={() => {
            setAsking(false);
            setError(null);
          }}
        />
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </li>
  );
}

/**
 * The versions the designer made, each by its name: Pick keeps one and deletes the rest. Open the mockup ↗ opens them
 * all in the viewer, one tab per version (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md).
 */
export function VersionList({ cardId, mockup, pick }: { cardId: string; mockup: MockupInfo | null; pick: PickProp }) {
  const links = versionLinks(cardId, mockup);
  return (
    <ul className={styles.versions}>
      {links.map((v) => (
        <VersionRow
          key={v.folder}
          cardId={cardId}
          name={v.name}
          folder={v.folder}
          others={links.filter((o) => o.folder !== v.folder).map((o) => o.name)}
          pick={pick}
        />
      ))}
    </ul>
  );
}

/** The Mockup lane's panel: a link to the designer's current mockup, which opens in its own tab. */
export function MockupPanel({ cardId, mockup, pick = null }: { cardId: string; mockup: MockupInfo | null; pick?: PickProp }) {
  const current = mockup?.current ?? null;
  // On a wide window the link is a button, since opening the mockup is the lane's own step. It is the one filled
  // button while versions wait for a pick you can make now: both Goods are greyed then, so nothing else leads. With a
  // single mockup Good leads, in the bar, and this stays plain. The stacked page and the phone keep the link.
  const stacked = useStackedWidth();
  const open = (leads: boolean) =>
    stacked ? (
      <OpenMockupLink cardId={cardId} mockup={mockup} className={styles.open} />
    ) : (
      <OpenMockupLink cardId={cardId} mockup={mockup} className={styles.openButton} button={leads ? "primary" : "secondary"} />
    );
  if (current?.kind === "versions") {
    return (
      <div className={styles.panel}>
        {open(pick !== null && pick.reason === null)}
        <p className={styles.note}>
          Its bar switches between the {current.versions.length} versions. Reload the tab after the designer&apos;s changes.
        </p>
        <VersionList cardId={cardId} mockup={mockup} pick={pick} />
      </div>
    );
  }
  const href = openMockupHref(cardId, mockup);
  const picked = pickedLine(mockup);
  if (!mockup || !current || !href) {
    return <p className={styles.empty}>The designer&apos;s mockup shows here once it has one.</p>;
  }
  if (current.kind === "link") {
    return (
      <div className={styles.panel}>
        {open(false)}
        <code className={styles.path}>{current.url}</code>
        {mockup.files.length === 0 ? <p className={styles.hint}>{LINK_WITHOUT_FILES_HINT}</p> : null}
      </div>
    );
  }
  return (
    <div className={styles.panel}>
      {open(false)}
      <code className={styles.path}>{current.page}</code>
      {picked ? <p className={styles.note}>{picked}</p> : null}
      <p className={styles.note}>Reload the tab after the designer&apos;s changes.</p>
    </div>
  );
}

/** A finished Mockup lane's panel: what became of the mockup. Display only, nothing to press. */
export function MockupLookBack({
  cardId,
  mockup,
  hasWorktree,
}: {
  cardId: string;
  mockup: MockupInfo | null;
  hasWorktree: boolean;
}) {
  const current = mockup?.current ?? null;
  if (!mockup || !current) return <p className={styles.empty}>No mockup was made.</p>;
  if (current.kind === "link") {
    return (
      <div className={styles.panel}>
        <a className={styles.open} href={current.url} target="_blank" rel="noopener">
          {current.url}
        </a>
      </div>
    );
  }
  const picked = pickedLine(mockup);
  const shot = mockup.shot ? (
    <a className={styles.shot} href={mockupShotHref(cardId, mockup.shot)} target="_blank" rel="noopener">
      <img src={mockupShotHref(cardId, mockup.shot)} alt="The mockup, as it was at Good" loading="lazy" />
    </a>
  ) : null;
  const canOpen = hasWorktree && mockup.files.length > 0;
  const href = openMockupHref(cardId, mockup);
  const files = canOpen ? (
    <ul className={styles.files}>
      {mockup.files.map((file) => (
        <li key={file}>
          <a href={mockupHref(cardId, file)} target="_blank" rel="noopener">
            {file}
          </a>
        </li>
      ))}
    </ul>
  ) : null;
  if (mockup.kept) {
    return (
      <div className={styles.panel}>
        {picked ? <p>{picked}</p> : null}
        <p>{hasWorktree ? `Kept in ${mockup.folder}/` : `Kept: on main at ${mockup.folder}/.`}</p>
        {files}
        {shot}
      </div>
    );
  }
  // Not kept: its pages stay in the worktree until the card lands or is parked, so the mockup can still be opened.
  return (
    <div className={styles.panel}>
      {picked ? <p>{picked}</p> : null}
      <p>{canOpen ? "Not kept." : "Not kept. Its pages are gone."}</p>
      {canOpen && href ? <OpenLink href={href} /> : null}
      {shot}
    </div>
  );
}
