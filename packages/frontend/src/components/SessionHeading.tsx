import type { SessionFeed } from "@hive/shared";
import { Badge } from "./ui/Badge";
import { Chip } from "./ui/Chip";
import { CopyButton } from "./ui/CopyButton";
import { PanelHead } from "./ui/PanelHead";
import { kindText, lowerFirst, modelName, resumeCommand, sessionName, startedText, turnsLine } from "./sessionWords";
import styles from "./SessionHeading.module.css";

/** The session's name, state, Claude Code's title, chips, and its id and resume line, each with Copy. */
export function SessionHeading({ feed }: { feed: SessionFeed }) {
  const { session } = feed;
  const model = modelName(feed.model);
  const turns = turnsLine({ turns: session.turns, rides: [] });
  const resume = resumeCommand(feed.cwd, session.id);
  return (
    <div className={styles.head}>
      <PanelHead title={sessionName(session)} className={styles.heading}>
        {session.running ? <Badge tone="working" size="sm">Turn running</Badge> : null}
      </PanelHead>
      {session.title ? <p className={styles.title}>{session.title}</p> : null}
      <div className={styles.chips}>
        {model ? <Chip>{model}</Chip> : null}
        <Chip>{kindText(session.kind)}</Chip>
        <Chip>Started {startedText(session.startedAt)}</Chip>
        {turns ? <Chip>{turns}</Chip> : null}
      </div>
      <div className={styles.ids}>
        <span className={styles.idLabel}>Session id</span>
        <code className={styles.idValue}>{session.id}</code>
        <CopyButton text={session.id} label="session id" />
        <span className={styles.idLabel}>Resume a copy</span>
        <code className={styles.idValue} title={resume} data-unavailable={!feed.resumable || undefined}>
          {resume}
        </code>
        <CopyButton text={resume} disabled={!feed.resumable} label="resume command" />
        {!feed.resumable && feed.notResumable ? (
          <p className={styles.note}>Can&apos;t be resumed: {lowerFirst(feed.notResumable)}</p>
        ) : null}
      </div>
    </div>
  );
}
