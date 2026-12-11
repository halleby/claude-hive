// The small pieces a wait is drawn with (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Where it
// shows): a card's project when it isn't the idea's own, and where the card is. The picker and the lists share them.
import { LANES, stillWaits, type WaitLink, type WaitProject } from "@hive/shared";
import { Chip } from "./ui/Chip";
import { Icon } from "./ui/Icon";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./WaitParts.module.css";

export const laneName = (lane: string) => LANES.find((l) => l.id === lane)?.name ?? lane;

/** The project of a card from another project, before its title; nothing for the idea's own. `quiet`: in muted ink. */
export function WaitFrom({ project, ownProjectId, quiet = false }: {
  project: WaitProject | null | undefined;
  ownProjectId: string | null;
  quiet?: boolean;
}) {
  if (!project || project.id === ownProjectId) return null;
  return (
    <>
      <span className={styles.project} data-quiet={quiet || undefined}>
        <ProjectMark color={project.color} icon={project.icon} size="sm" />
        {project.name}
      </span>
      {" · "}
    </>
  );
}

/** The card's lane as a chip, or "on main" with the done circle once it landed, a deleted card too. */
export function WaitWhere({ link }: { link: WaitLink }) {
  return stillWaits(link) ? (
    <Chip>{laneName(link.lane!)}</Chip>
  ) : (
    <span className={styles.main}>
      <Icon name="lanes.done" size="sm" className={styles.done} /> on main
    </span>
  );
}
