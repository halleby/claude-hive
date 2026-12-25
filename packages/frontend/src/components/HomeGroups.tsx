import { Fragment, useId } from "react";
import { entryKey, type HomeEntryOf } from "./forYou";
import { HomeEntry } from "./HomeEntry";
import { inGroups } from "./homeFront";
import { receiptPlace, type Receipt, type Receipts } from "./homeReceipt";
import type { OpenEntries } from "./openEntries";
import { Icon } from "./ui/Icon";
import entryStyles from "./ForYouEntry.module.css";
import styles from "./HomeGroups.module.css";

/** What the last press did, in the place of the card that's gone. */
export function ReceiptLine({ receipt }: { receipt: Receipt }) {
  return (
    <div className={entryStyles.receipt} role="status">
      <Icon name="laneActions.accept" size="md" />
      <span className={entryStyles.receiptWords}>
        <b className={entryStyles.receiptTitle}>{receipt.title}</b>
        {receipt.text}
      </span>
    </div>
  );
}

interface ListProps {
  entries: HomeEntryOf[];
  nowMs: number;
  openEntries: OpenEntries;
  /** Left out in the phone's By project, whose heading says it. */
  showProject?: boolean;
  /** The last press's receipt, when its card stood in this list. */
  receipt: Receipt | null;
  note: Receipts["note"];
}

/** Entries in the order they came, with the last press's line where its card was. */
export function EntryList({ entries, nowMs, openEntries, showProject, receipt, note }: ListProps) {
  const place = receipt ? receiptPlace(receipt, entries.map(entryKey)) : -1;
  return (
    <>
      {entries.map((entry, n) => (
        <Fragment key={entryKey(entry)}>
          {receipt && place === n ? <ReceiptLine receipt={receipt} /> : null}
          <HomeEntry
            entry={entry}
            nowMs={nowMs}
            openEntries={openEntries}
            showProject={showProject}
            onDone={(text) => note(entryKey(entry), text)}
          />
        </Fragment>
      ))}
      {receipt && place === entries.length ? <ReceiptLine receipt={receipt} /> : null}
    </>
  );
}

/**
 * Home's list, by how much of your time a card takes (docs/changelog/2026-12-25-home-that-leads.md): quick answers, then
 * what you read and decide, then what you try and land. An empty group isn't drawn.
 */
export function HomeGroups({
  entries, nowMs, openEntries, receipts: { receipt, note },
}: {
  entries: HomeEntryOf[];
  nowMs: number;
  openEntries: OpenEntries;
  receipts: Receipts;
}) {
  const id = useId();
  return inGroups(entries).map(({ group, name, entries: mine }) => {
    const here = receipt?.group === group ? receipt : null;
    if (mine.length === 0 && !here) return null;
    return (
      <section key={group} className={styles.group} aria-labelledby={`${id}-${group}`}>
        <h2 id={`${id}-${group}`} className={styles.title}>
          {name} {mine.length > 0 ? <span className={styles.count}>{mine.length}</span> : null}
        </h2>
        <EntryList entries={mine} nowMs={nowMs} openEntries={openEntries} receipt={here} note={note} />
      </section>
    );
  });
}
