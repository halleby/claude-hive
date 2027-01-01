import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { LANES, type RoleInfo, type SharedRuleInfo } from "@hive/shared";
import { api } from "../api/client";
import { ListAndItem, PageFrame, PageHead, PageNote, useTopOnPick } from "../components/PageFrame";
import { usePhoneWidth, useStackedWidth } from "../components/phone";
import { SchemaFields } from "../components/SchemaFields";
import { ButtonLink } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { Chip } from "../components/ui/Chip";
import { Markdown } from "../components/ui/Markdown";
import { Panel } from "../components/ui/Panel";
import { PanelHead } from "../components/ui/PanelHead";
import styles from "./RolePrompts.module.css";

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const displayName = (name: string) => capitalise(name.replace(/-/g, " "));
const laneName = (lane: RoleInfo["lane"]) => (lane ? (LANES.find((l) => l.id === lane)?.name ?? lane) : "Across lanes");

/** Groups roles by lane across the whole list, in the order each lane first appears, so a lane's roles sit under one heading. */
export function group(roles: RoleInfo[]): { label: string; roles: RoleInfo[] }[] {
  const groups: { label: string; roles: RoleInfo[] }[] = [];
  for (const role of roles) {
    const label = laneName(role.lane);
    const existing = groups.find((g) => g.label === label);
    if (existing) existing.roles.push(role);
    else groups.push({ label, roles: [role] });
  }
  return groups;
}

function SharedPanel({ file }: { file: SharedRuleInfo }) {
  return (
    <Panel className={styles.panel} aria-label={file.title}>
      <PanelHead title={file.title} className={styles.head}>
        <Chip>Shared</Chip>
        <span className={styles.path}>{file.path}</span>
      </PanelHead>
      <div className={styles.given}>
        <span className={styles.givenLabel}>Given to</span>
        {file.roles.map((name) => (
          <Link key={name} to={`/roles/${encodeURIComponent(name)}`} className={styles.chipLink}>
            {displayName(name)}
          </Link>
        ))}
      </div>
      <Markdown>{file.text}</Markdown>
      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Where it goes</h3>
        <p className={styles.description}>
          Added after each of these roles' own instructions, before the spec format and the project's rulebook. A role
          that rides in another session's message gets it in that message, after its instructions.
        </p>
      </section>
    </Panel>
  );
}

function RolePanel({ role, shared }: { role: RoleInfo; shared: SharedRuleInfo[] }) {
  const files = (role.shared ?? []).flatMap((id) => shared.find((f) => f.id === id) ?? []);
  const title = displayName(role.name);
  const written = !role.error && !role.planned;
  const heading = (
    <PanelHead title={title} className={styles.head}>
      {role.lane && <Chip>{laneName(role.lane)} lane</Chip>}
      {written && role.model && <Chip>{capitalise(role.model)}</Chip>}
      {written && role.effort && <Chip>{capitalise(role.effort)} effort</Chip>}
      {written && role.kind && <Chip>{capitalise(role.kind)} session</Chip>}
      {written && <span className={styles.path}>roles/{role.name}.md</span>}
    </PanelHead>
  );
  if (role.error) {
    return (
      <Panel className={styles.panel} aria-label={title}>
        {heading}
        <p className={styles.error}>{role.error}</p>
      </Panel>
    );
  }
  if (role.planned) {
    return (
      <Panel className={styles.panel} aria-label={title}>
        {heading}
        <p className={styles.note}>
          Not written yet: there's no <code className={styles.code}>roles/{role.name}.md</code>. It comes with its
          lane's slice.
        </p>
      </Panel>
    );
  }
  return (
    <Panel className={styles.panel} aria-label={title}>
      {heading}
      <Markdown>{role.instructions}</Markdown>
      {(files.length > 0 || role.extras.length > 0) && (
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Also appended</h3>
          {role.ridesIn && files.length > 0 && (
            <p className={styles.description}>
              This role rides in another session's message, so these ride in that message too, after its instructions.
            </p>
          )}
          {files.map((file) => (
            <div key={file.id} className={styles.item}>
              <div className={styles.itemHead}>
                <Link to={`/roles/shared/${encodeURIComponent(file.id)}`} className={styles.itemName}>
                  {file.title}
                </Link>
                <span className={styles.path}>{file.path}</span>
              </div>
              <p className={styles.description}>{file.summary}</p>
            </div>
          ))}
          {role.extras.map((path) => (
            <div key={path} className={styles.item}>
              <span className={styles.path}>{path}</span>
              <p className={styles.description}>Appended after the instructions, from your spec-format skill.</p>
            </div>
          ))}
        </section>
      )}
      {role.browser && (
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Browser</h3>
          <p className={styles.description}>A headless browser (Playwright), and none of your MCP servers</p>
        </section>
      )}
      {role.report && (
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Report</h3>
          <p className={styles.description}>Each turn ends with this report, checked against its schema.</p>
          <SchemaFields schema={role.report} />
        </section>
      )}
      {role.tools.length > 0 && (
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Hive tools</h3>
          {role.tools.map((tool) => (
            <div key={tool.name} className={styles.item}>
              <span className={styles.toolName}>{tool.name}</span>
              <p className={styles.description}>{tool.description}</p>
              <SchemaFields schema={tool.input} />
            </div>
          ))}
        </section>
      )}
      {role.taskTools && (
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>Task-list tools</h3>
          <p className={styles.description}>
            Claude Code&apos;s own task-list tools are switched on for these sessions. The card page shows the list as
            the developer&apos;s checklist in Build.
          </p>
        </section>
      )}
    </Panel>
  );
}

/** How a session's instructions are put together: the page's longer note, in its own paragraphs. */
function HowPutTogether() {
  return (
    <>
      <PageNote>
        Rules several roles share are written once, in <code className={styles.code}>roles/shared/</code>, and added
        after each role's own text. A session already running keeps the text it started with. Each project's rulebook,
        edited on Projects, is added after these instructions.
      </PageNote>
      <PageNote>
        Added to the end of Claude Code's own system prompt. Your CLAUDE.md and settings still apply. What the card
        needs comes in the session's first message.
      </PageNote>
    </>
  );
}

/**
 * What each lane's sessions are told: the list on the left, the open role on the right. On a stacked page /roles is the
 * list and a role's own address the role, so a tap always changes what's on screen. Beside the role, the list stays in
 * view and scrolls on its own, with the open role's row in sight. The head has the way back to Settings, which is where
 * the page is reached from, and one line on what the page holds: the rest of the note opens from a line under it.
 */
export function RolePrompts() {
  const { name, shared: sharedId } = useParams();
  const stacked = useStackedWidth();
  const phone = usePhoneWidth();
  const picked = name !== undefined || sharedId !== undefined;
  useTopOnPick(sharedId === undefined ? name : `shared/${sharedId}`, stacked);
  const [roles, setRoles] = useState<RoleInfo[] | null>(null);
  const [shared, setShared] = useState<SharedRuleInfo[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    api
      .roles()
      .then((response) => {
        if (!current) return;
        setRoles(response.roles);
        setShared(response.shared ?? []);
      })
      .catch((err) => {
        if (current) setError(err instanceof Error ? err.message : "Could not load the roles.");
      });
    return () => {
      current = false;
    };
  }, []);

  const selectedShared = sharedId === undefined ? undefined : shared.find((f) => f.id === sharedId);
  const selected =
    roles && sharedId === undefined
      ? name === undefined
        ? stacked
          ? undefined
          : roles[0]
        : roles.find((r) => r.name === name)
      : undefined;
  const showsList = !stacked || !picked;
  const showsItem = !stacked || picked;

  // The open role's row comes into view inside the list alone, as History's open visit does: `scrollIntoView` would
  // scroll the window as well.
  const listRef = useRef<HTMLElement>(null);
  const openKey = selectedShared ? `shared/${selectedShared.id}` : selected?.name;
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('[aria-current="page"]')?.getBoundingClientRect();
    if (!list || !row) return;
    const box = list.getBoundingClientRect();
    if (row.top < box.top) list.scrollTop -= box.top - row.top;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
  }, [openKey]);

  return (
    <PageFrame>
      <PageHead
        title="Role prompts"
        actions={
          showsList ? null : (
            <ButtonLink icon="navigation.back" to="/roles">
              All roles
            </ButtonLink>
          )
        }
      >
        <Link className={styles.back} to="/settings">
          <Icon name="navigation.back" className={styles.backIcon} />
          Settings
        </Link>
        {showsList ? (
          <>
            <PageNote>
              What each lane's sessions are told when they start, read from <code className={styles.code}>roles/</code>{" "}
              as it is now.
            </PageNote>
            {/* A phone keeps the whole note open, as before. Wider, it is one line that opens, so the list starts
                near the title. */}
            {phone ? (
              <HowPutTogether />
            ) : (
              <details className={styles.more}>
                <summary className={styles.moreSummary}>How the instructions are put together</summary>
                <div className={styles.moreBody}>
                  <HowPutTogether />
                </div>
              </details>
            )}
          </>
        ) : null}
      </PageHead>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {roles && (
        <ListAndItem>
          {showsList ? (
            <nav ref={listRef} aria-label="Roles" className={styles.list}>
              {shared.length > 0 && (
                <div className={`${styles.group} ${styles.sharedGroup}`}>
                  <span className={styles.groupLabel}>Shared by several roles</span>
                  {shared.map((file) => (
                    <Link
                      key={file.id}
                      to={`/roles/shared/${encodeURIComponent(file.id)}`}
                      className={styles.entry}
                      aria-current={selectedShared === file ? "page" : undefined}
                    >
                      <span className={styles.entryName}>{file.title}</span>
                      <span className={styles.entryMeta}>{file.roles.length} roles</span>
                    </Link>
                  ))}
                </div>
              )}
              {group(roles).map((g) => (
                <div key={g.label} className={styles.group}>
                  <span className={styles.groupLabel}>{g.label}</span>
                  {g.roles.map((role) => (
                    <Link
                      key={role.name}
                      to={`/roles/${encodeURIComponent(role.name)}`}
                      className={styles.entry}
                      aria-current={selected === role ? "page" : undefined}
                      data-planned={role.planned || undefined}
                    >
                      <span className={styles.entryName}>{displayName(role.name)}</span>
                      {(role.error || role.planned) && (
                        <span className={styles.entryMeta}>{role.error ?? "Not written yet"}</span>
                      )}
                    </Link>
                  ))}
                </div>
              ))}
            </nav>
          ) : null}
          {!showsItem ? null : selectedShared ? (
            <SharedPanel file={selectedShared} />
          ) : selected ? (
            <RolePanel role={selected} shared={shared} />
          ) : (
            <Panel className={styles.panel}>
              <p className={styles.note}>
                {sharedId !== undefined
                  ? `There's no shared file called ${sharedId}.`
                  : name === undefined
                    ? "There are no roles yet."
                    : `There's no role called ${name}.`}
              </p>
            </Panel>
          )}
        </ListAndItem>
      )}
    </PageFrame>
  );
}
