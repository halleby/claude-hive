import { useId, useState, type ReactNode } from "react";
import { pickVersionReason, type ForYouApp, type ForYouItem, type ForYouWhatYouGet } from "@hive/shared";
import { resultHref } from "../api/client";
import { VersionList } from "./MockupPanel";
import { openMockupHref } from "./mockupLink";
import { OpenMockupLink } from "./OpenMockupLink";
import { useRemote } from "./remote";
import { ResultWhat } from "./ResultParts";
import { Icon } from "./ui/Icon";
import { Markdown } from "./ui/Markdown";
import { YourWords } from "./YourWords";
import styles from "./ForYouEntry.module.css";

/** A Try it entry's link to the running app, or the line that says why there's none; nothing for other entries. */
export function AppLine({ app }: { app: ForYouApp | null }) {
  const { remote } = useRemote();
  if (!app) return null;
  if ("url" in app) {
    if (remote) {
      // A phone can't reach the card's app: say where it runs.
      let host = app.url;
      try {
        host = new URL(app.url).host;
      } catch {
        // Not an address: show it as it is.
      }
      return <p className={styles.appLine}>The app runs on your desktop, at {host}.</p>;
    }
    return (
      <p className={styles.app}>
        <a href={app.url} target="_blank" rel="noreferrer">
          {app.url}
        </a>
      </p>
    );
  }
  return <p className={styles.appLine}>{app.line}</p>;
}

/**
 * A Mockup entry's link to the designer's current mockup, built as the card page's Mockup panel builds it, or the line
 * that says there's none yet (docs/specs/2026-11-30-mockup-entry-on-for-you-links-to-the-moc.md).
 */
export function MockupLine({ cardId, mockup, pending }: { cardId: string; mockup: ForYouItem["mockup"]; pending: boolean }) {
  if (mockup?.current?.kind === "versions") {
    // One link to the viewer, then a Pick per version (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md).
    // A card on Home is never paused or waiting for Claude's API.
    return (
      <>
        <p className={styles.app}>
          <OpenMockupLink cardId={cardId} mockup={mockup} />
        </p>
        <VersionList cardId={cardId} mockup={mockup} pick={{ reason: pickVersionReason({ pending, turnRunning: false }) }} />
      </>
    );
  }
  if (!openMockupHref(cardId, mockup)) return <p className={styles.appLine}>No mockup yet</p>;
  return (
    <p className={styles.app}>
      <OpenMockupLink cardId={cardId} mockup={mockup} />
    </p>
  );
}

/** What What you get is called: the spec's own words, or the brief's. */
export const whatYouGetLabel = (value: ForYouWhatYouGet): string =>
  "line" in value || value.from === "spec" ? "What you get" : "What done looks like";

/**
 * What a Refine or Spec card will deliver: the spec's What you get, drawn as the Spec view draws its Outcome, or the
 * brief's What done looks like, listed as the brief does; or the muted line that says there's none yet. Nothing for
 * other entries (docs/specs/2026-12-01-what-you-get-on-home-s-refine-and-spec-e.md). `bare` is without its label, for a
 * fold that says it.
 */
export function WhatYouGet({ value, bare = false }: { value: ForYouWhatYouGet | null; bare?: boolean }) {
  if (!value) return null;
  if ("line" in value) return <p className={styles.appLine}>{value.line}</p>;
  const label = whatYouGetLabel(value);
  return (
    <section className={styles.whatYouGet} aria-label={label}>
      {bare ? null : <h4 className={styles.whatYouGetLabel}>{label}</h4>}
      {/* The page look, as SpecView: the chat variant's line breaks would cut a hard-wrapped bullet. */}
      {value.from === "spec" ? (
        <Markdown>{value.markdown}</Markdown>
      ) : (
        <ul className={styles.whatYouGetList}>
          {value.bullets.map((bullet, i) => (
            <li key={i}>{bullet}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * What the card delivers and the step still owed, with Open the draft for a prepared .html file
 * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Home).
 */
export function TheResult({ cardId, result }: { cardId: string; result: ForYouItem["result"] }) {
  if (!result) return null;
  const draft = result.prepared !== null && /.html?$/i.test(result.prepared) ? result.prepared : null;
  return (
    <section className={styles.whatYouGet} aria-label="The result">
      <h4 className={styles.whatYouGetLabel}>The result</h4>
      <ResultWhat what={result.what} goesTo={result.goesTo} />
      {result.owed ? <p className={styles.ideaText}>Still owed: “{result.owed.name}”.</p> : null}
      {draft ? (
        <p className={styles.app}>
          <a href={resultHref(cardId, draft)} target="_blank" rel="noopener">
            Open the draft ↗
          </a>
        </p>
      ) : null}
    </section>
  );
}

/** A ready idea's text: the entry is where you decide to Start it. */
export function TheIdea({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <section className={styles.whatYouGet} aria-label="The idea">
      <h4 className={styles.whatYouGetLabel}>The idea</h4>
      <YourWords text={text} caption={{ who: "You", lane: "ideas" }}>
        {(words) => <p className={styles.ideaText}>{words}</p>}
      </YourWords>
    </section>
  );
}

/** What helps now and then: one line until you open it. */
export function EntryFold({ title, summary, children }: { title: string; summary?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={styles.fold}>
      <button type="button" className={styles.foldHead} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <Icon name="controls.fold" size="md" className={styles.chevron} />
        <span className={styles.foldTitle}>{title}</span>
        {summary ? <span className={styles.foldSummary}>{summary}</span> : null}
      </button>
      <div id={id} className={styles.foldBody} hidden={!open}>
        {open ? children : null}
      </div>
    </div>
  );
}
