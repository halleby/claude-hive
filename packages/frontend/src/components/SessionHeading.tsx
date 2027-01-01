import type { SessionFeed } from "@hive/shared";
import { Badge } from "./ui/Badge";
import { Chip } from "./ui/Chip";
import { CopyButton } from "./ui/CopyButton";
import { PanelHead } from "./ui/PanelHead";
import { kindText, lowerFirst, modelName, resumeCommand, sessionName, startedText, turnsLine } from "./sessionWords";
import styles from "./SessionHeading.module.css";

/**
 * The session's name, state, Claude Code's title, chips, and its id and resume line, each with Copy. A session that
 * can't be resumed has no command to copy, so its line is the reason alone: no struck-through command, no greyed Copy.
 */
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
        {feed.resumable ? (
          <>
            <code className={styles.idValue} title={resume}>
              {resume}
            </code>
            <CopyButton text={resume} label="resume command" />
          </>
        ) : (
          <p className={styles.note}>
            {feed.notResumable ? `Can't be resumed: ${lowerFirst(feed.notResumable)}` : "Can't be resumed."}
          </p>
        )}
      </div>
    </div>
  );
}
