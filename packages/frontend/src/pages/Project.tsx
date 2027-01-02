import { useEffect, useId, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { LANES, stillWaits, type CardSummary, type NextIdea, type ProjectChatSummary } from "@hive/shared";
import { api } from "../api/client";
import { AddIdea } from "../components/AddIdea";
import { ago } from "../components/ago";
import { byLane, cardBadge, inProgress, queueLabel, STATE_ICON, stubStateOf } from "../components/cardBadge";
import { LaneSteps } from "../components/LaneSteps";
import { useNext } from "../components/next";
import { SideNextIdea, SideSuggestions } from "../components/NextList";
import { PageFrame, PageHead } from "../components/PageFrame";
import { ProjectMarkPicker } from "../components/ProjectMarkPicker";
import { TrustWarning } from "../components/TrustWarning";
import { useProjectBoard } from "../components/useProjectBoard";
import { WaitsForLine } from "../components/WaitsForLine";
import { Button, ButtonLink } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { Panel } from "../components/ui/Panel";
import { PanelHead } from "../components/ui/PanelHead";
import { UnreadDot } from "../components/ui/UnreadDot";
import styles from "./Project.module.css";

/** How many chats, and how many ideas, the page lists before it asks: a long list would push the rest out of view. */
const CHATS_SHOWN = 10;
const IDEAS_SHOWN = 8;

const toneOf = (card: CardSummary) => cardBadge(card)?.tone;
const wantsYou = (card: CardSummary) => toneOf(card) === "needs-you" || toneOf(card) === "stopped";

/** "2 need you · 1 stopped · 3 working": only what there is, so a project with nothing going says nothing. */
export function stateWords(cards: readonly CardSummary[]): string {
  const of = (tone: string) => cards.filter((card) => toneOf(card) === tone).length;
  const [needs, stopped, working, paused] = [of("needs-you"), of("stopped"), of("working"), of("paused")];
  return [
    needs ? `${needs} ${needs === 1 ? "needs" : "need"} you` : null,
    stopped ? `${stopped} stopped` : null,
    working ? `${working} working` : null,
    paused ? `${paused} paused` : null,
  ].filter(Boolean).join(" · ");
}

/**
 * A project's ideas but the one Next names, as its page lists them: in Next's order, then those Next leaves out, since
 * they wait for a card.
 */
export function otherIdeas(cards: readonly CardSummary[], ranked: readonly NextIdea[]): CardSummary[] {
  const place = new Map(ranked.map((idea, at) => [idea.cardId, at]));
  const at = (card: CardSummary) => place.get(card.id) ?? ranked.length;
  return cards.filter((card) => card.lane === "ideas" && card.id !== ranked[0]?.cardId).sort((a, b) => at(a) - at(b));
}

/**
 * A project's own page (docs/changelog/2027-01-02-project-page.md): what it is and how it stands on top, then its cards
 * in progress and its chats, with what to start next and its ideas beside them. Only what there is gets a panel. It
 * opens from the project's name, in the sidebar and wherever else a project heads a list.
 */
export function Project() {
  const { projectId = "" } = useParams();
  // Another project's page starts afresh: its brief, its open lists and what was started there are its own.
  return <ProjectPage key={projectId} projectId={projectId} />;
}

function ProjectPage({ projectId }: { projectId: string }) {
  const { project, cards, chats, loaded, error, onBoard } = useProjectBoard(projectId);
  const { view, answer } = useNext();
  const [about, setAbout] = useState<string | null>(null);
  const [started, setStarted] = useState<NextIdea | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let current = true;
    // The brief is the repo's own words: a page without it says all the rest.
    api.projectAbout(projectId).then((read) => current && setAbout(read.about), () => {});
    return () => {
      current = false;
    };
  }, [projectId]);

  if (!project) {
    return (
      <PageFrame>
        {error || loaded ? (
          <>
            <PageHead title="Project" />
            <p className={styles.error} role="alert">
              {error ?? "No such project."} <Link to="/projects">All projects</Link>
            </p>
          </>
        ) : null}
      </PageFrame>
    );
  }

  // What wants you comes first, then the furthest: the order you'd take them in.
  const going = byLane(cards.filter(inProgress)).reverse();
  const shown = [...going.filter(wantsYou), ...going.filter((card) => !wantsYou(card))];
  const [last] = cards
    .filter((card) => card.lane === "done" && !card.dropped && card.landedAt)
    .sort((a, b) => b.landedAt!.localeCompare(a.landedAt!));
  // Next hears of a start or a landing a moment after the board: an idea the board has moved on is none to start.
  const ranked = (view?.ideas ?? []).filter((idea) => cards.some((card) => card.id === idea.cardId && card.lane === "ideas"));
  const suggestions = (view?.suggestions ?? []).filter((suggestion) => suggestion.projectId === projectId);
  const ideaCount = cards.filter((card) => card.lane === "ideas").length;
  // Every card, not only those going: an idea whose cards are on main needs you too, as on Home and the Board.
  const state = stateWords(cards);

  return (
    <PageFrame>
      <PageHead
        title={project.name}
        mark={<ProjectMarkPicker className={styles.mark} project={project} />}
      >
        {about ? <p className={styles.about}>{about}</p> : null}
        {state || last ? (
          <p className={styles.state}>
            {state ? <span>{state}</span> : null}
            {last ? (
              <span className={styles.landed}>
                Last landed: <Link to={`/cards/${last.id}`}>{last.title}</Link>, {ago(last.landedAt!, nowMs)}
              </span>
            ) : null}
          </p>
        ) : null}
      </PageHead>
      <TrustWarning project={project} onBoard={onBoard} />
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {started ? (
        <p className={styles.started} role="status">
          “{started.title}” is in Refine now. <Link to={`/cards/${started.cardId}`}>Open the card</Link>
        </p>
      ) : null}
      <div className={styles.columns}>
        <div className={styles.column}>
          {shown.length > 0 ? (
            <Panel title="In progress">
              <ul className={styles.rows} data-kind="cards">
                {shown.map((card) => (
                  <CardRow key={card.id} card={card} />
                ))}
              </ul>
            </Panel>
          ) : null}
          <Chats projectId={projectId} chats={chats} nowMs={nowMs} />
        </div>
        <div className={styles.column}>
          {ranked[0] ? (
            <Panel title="Next">
              <SideNextIdea idea={ranked[0]} onStarted={setStarted} />
            </Panel>
          ) : null}
          <Panel aria-label="Ideas">
            <PanelHead title="Ideas">
              {ideaCount > 0 ? (
                <Link to={`/projects/${projectId}/ideas`} className={styles.all}>
                  {ideaCount === 1 ? "All ideas" : `All ${ideaCount} ideas`}
                </Link>
              ) : null}
            </PanelHead>
            <AddIdea project={project} />
            <Ideas ideas={otherIdeas(cards, ranked)} projectId={projectId} />
          </Panel>
          {suggestions.length > 0 ? (
            <Panel title="Suggested">
              <SideSuggestions suggestions={suggestions} answer={answer} />
            </Panel>
          ) : null}
        </div>
      </div>
    </PageFrame>
  );
}

/** A card on its way, as a line of the Board: its title, its track, and its lane with the state in words. One link. */
function CardRow({ card }: { card: CardSummary }) {
  const badge = cardBadge(card);
  const lane = LANES.find((one) => one.id === card.lane)?.name ?? card.lane;
  const queued = queueLabel(card);
  const words = `${lane} · ${queued ?? badge?.label}`;
  return (
    <li>
      <Link to={`/cards/${card.id}`} className={styles.row} data-state={badge?.tone}>
        <span className={styles.title} title={card.title}>
          {card.title}
        </span>
        <span className={styles.track}>
          <LaneSteps current={card.lane} compact slim state={stubStateOf(card)} hint={queued} skipped={card.skipped ?? []} />
        </span>
        <span className={styles.end}>{words}</span>
      </Link>
    </li>
  );
}

/** The project's chats, newest first: each opens, and New chat starts one. */
function Chats({ projectId, chats, nowMs }: { projectId: string; chats: ProjectChatSummary[]; nowMs: number }) {
  return (
    <Panel aria-label="Chats">
      <PanelHead title="Chats">
        <ButtonLink compact icon="controls.add" to={`/projects/${projectId}/chat`}>
          New chat
        </ButtonLink>
      </PanelHead>
      {chats.length === 0 ? (
        <p className={styles.note}>Ask about the code, or talk a plan through before you make it an idea.</p>
      ) : (
        <Shortened limit={CHATS_SHOWN} kind="chats">
          {chats.map((chat) => (
            <li key={chat.id}>
              <Link to={`/projects/${projectId}/chat/${chat.id}`} className={styles.row}>
                <span className={styles.title} title={chat.title} data-unread={chat.unread || undefined}>
                  {chat.title}
                </span>
                {chat.unread && chat.state !== "asking" ? <UnreadDot label="A new reply" /> : null}
                {chat.state === "asking" ? (
                  <span className={styles.end} data-asks="">
                    <Icon name="badges.needs-you" size="md" />A question waits
                  </span>
                ) : (
                  <span className={styles.end}>{chat.state === "working" ? "Working" : ago(chat.updatedAt, nowMs)}</span>
                )}
              </Link>
            </li>
          ))}
        </Shortened>
      )}
    </Panel>
  );
}

/** The ideas Next doesn't name, each with what it waits for. Edit, Start and Delete are on the Ideas page. */
function Ideas({ ideas, projectId }: { ideas: CardSummary[]; projectId: string }) {
  if (ideas.length === 0) return null;
  return (
    <Shortened limit={IDEAS_SHOWN} kind="ideas">
      {ideas.map((card) => {
        const badge = cardBadge(card);
        const stateIcon = badge ? STATE_ICON[badge.tone] : undefined;
        return (
          <li key={card.id} className={styles.idea}>
            <span className={styles.ideaHead}>
              {badge && stateIcon ? (
                <span className={styles.stateIcon} data-state={badge.tone} role="img" aria-label={badge.label} title={badge.label}>
                  <Icon name={stateIcon} size="md" />
                </span>
              ) : null}
              <Link to={`/cards/${card.id}`} className={styles.ideaTitle}>
                {card.title}
              </Link>
            </span>
            {card.waitsFor.some(stillWaits) ? <WaitsForLine links={card.waitsFor} ownProjectId={projectId} /> : null}
          </li>
        );
      })}
    </Shortened>
  );
}

/** A list that shows its first `limit` rows, and the rest on a press. */
function Shortened({ limit, kind, children }: {
  limit: number;
  kind: "chats" | "ideas";
  children: ReactNode[];
}) {
  const id = useId();
  const [all, setAll] = useState(false);
  const cut = !all && children.length > limit;
  return (
    <>
      <ul id={id} className={styles.rows} data-kind={kind}>
        {cut ? children.slice(0, limit) : children}
      </ul>
      {cut ? (
        <Button compact variant="ghost" className={styles.more} aria-controls={id} onClick={() => setAll(true)}>
          Show {children.length - limit} more
        </Button>
      ) : null}
    </>
  );
}
