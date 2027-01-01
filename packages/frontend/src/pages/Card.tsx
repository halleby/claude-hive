import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { api } from "../api/client";
import {
  LANES, QUEUED_TO_LAND, briefDifferences, canDrop, canPark, stoppedBy, wayOnLine, joinImages, landQuestion, setupUnfinished, lanesBefore, pickVersionReason, routeSkip, type CardDetail, type Decision, type Lane, type LaneActionId, type LaneActionState, type SizeStats, type WaitLink,
} from "@hive/shared";
import { AmendmentBand, AmendmentView } from "../components/AmendmentView";
import { BriefPanel } from "../components/BriefPanel";
import { SpecSays } from "../components/SpecSays";
import { PutBackLine, RouteLine, RouteSwitches } from "../components/RouteSwitches";
import { BuildView } from "../components/BuildView";
import { BuildRoundView } from "../components/BuildRoundView";
import { Rounds, roundNumber } from "../components/Rounds";
import { BugList, CheckView } from "../components/CheckView";
import { ChecklistView, checklistSteps } from "../components/ChecklistView";
import { CardSize } from "../components/CardSize";
import { CardTitle } from "../components/CardTitle";
import { useImageTray } from "../components/useImageTray";
import { CardMenu } from "../components/CardMenu";
import { DeleteCard } from "../components/DeleteCard";
import { cameFromForYou, cameToTalk, homeOf, useBackToHome } from "../components/fromForYou";
import { ParkCard } from "../components/ParkCard";
import { DropCard } from "../components/DropCard";
import { DroppedPanel } from "../components/DroppedPanel";
import { PauseCard } from "../components/PauseCard";
import { LaneActionDoneProvider, actionOf, laneActionsFor, type LaneActionCalls } from "../components/laneActions";
import { LaneBar, SpecStateLine, TurnStatusLine, turnStatusText } from "../components/LaneBar";
import { ChatLine } from "../components/ChatLog";
import { ChatRow, chatRowLine, messageCount } from "../components/ChatRow";
import { BarCommands, useCardCommands } from "../components/barCommands";
import { PendingCard } from "../components/PendingCard";
import { FoldPanel } from "../components/ui/FoldPanel";
import { YourWords } from "../components/YourWords";
import { briefSummary, buildSummary, checkFound, checkSummary, planSummary } from "../components/foldSummaries";
import { queueLabel } from "../components/cardBadge";
import { Chat, hasReplyBox, PastChat } from "../components/Chat";
import { Header } from "../components/Header";
import { IdeaPanel, ideaChanged, ideaFilled, waitsForChanged } from "../components/IdeaPanel";
import { waitIds } from "../components/waitPicks";
import { IdeaView, ParkedLine } from "../components/IdeaView";
import { LaneSteps, type StubState } from "../components/LaneSteps";
import { WaitingForThisCard, WaitsForLine } from "../components/WaitsForLine";
import { KeepMockupLine } from "../components/KeepMockupLine";
import { MockupLookBack, MockupPanel } from "../components/MockupPanel";
import { skippedLanes } from "../components/skippedLanes";
import { DonePanel, READING_THE_LANDING, ShipPanel, showsTryItSkipped } from "../components/ShipPanel";
import { TestGuide, TryItPanel, WorktreeFold } from "../components/TryItPanel";
import { LiveTestGuide } from "../components/TestGuide";
import { addFailLine, failedLines, outcomeParts, removeFailLine } from "../components/outcome";
import { onlyCommandWord } from "../components/ui/commandWord";
import { TryItFeedback } from "../components/TryItFeedback";
import { dropUnsent, saveUnsent } from "../components/unsentText";
import { useShipPlan } from "../components/useShipPlan";
import { PlanView } from "../components/PlanView";
import { SpecView } from "../components/SpecView";
import { useCardLive } from "../components/useCardLive";
import { Icon } from "../components/ui/Icon";
import { Panel } from "../components/ui/Panel";
import { MarkSlot } from "../components/ui/MarkSlot";
import { ProjectMark } from "../components/ui/ProjectMark";
import type { CardLive } from "../components/cardState";
import { usePhoneWidth, useStackedWidth } from "../components/phone";
import { PauseSwitch } from "../components/PauseSwitch";
import styles from "./Card.module.css";

/** The plan, or why there's none yet: Plan's own panel, and the body of a later lane's Plan fold. */
function PlanBody({ detail }: { detail: CardDetail }) {
  return detail.plan ? (
    <PlanView plan={detail.plan} />
  ) : (
    <p className={styles.muted}>
      {detail.lane === "plan" && detail.turnRunning
        ? "The planner is writing the plan…"
        : "The plan appears here once the planner has written it."}
    </p>
  );
}

/** Whether the card has a build to show: a report, or issues or decisions from the build. */
function hasBuild(detail: CardDetail): boolean {
  return detail.build !== null || detail.issues.length > 0 || detail.decisions.length > 0;
}

/** Build folded to one row with its summary, in Check and the lanes after it; only with a build to show. */
function BuildFold({ detail, id }: { detail: CardDetail; id: string }) {
  if (!hasBuild(detail)) return null;
  return (
    <FoldPanel id={id} title="Build" summary={buildSummary(detail.build, detail.issues, detail.decisions)}>
      <BuildView build={detail.build} issues={detail.issues} decisions={detail.decisions} lane={detail.lane} />
    </FoldPanel>
  );
}

const laneName = (lane: Lane) => LANES.find((l) => l.id === lane)?.name ?? lane;

/**
 * The lanes a card can be looked back at: the ones before its own, except a lane it skipped
 * (docs/specs/2026-11-27-card-lane-artifacts.md).
 */
export function lookBackLanes(current: Lane, skipped: Lane[] = []): Lane[] {
  return lanesBefore(current).filter((lane) => !skipped.includes(lane));
}

/** Who a finished lane's chat was with, as the left panel's title. */
export const PAST_CHAT_TITLE: Partial<Record<Lane, string>> = {
  ideas: "Project chat",
  refine: "Product owner",
  mockup: "Designer",
  spec: "Spec writer",
  plan: "Planner",
  build: "Developer",
  check: "Reviewer and tester",
  tryit: "Your call",
  ship: "Landing",
};

/**
 * What the spec really says, above the spec: the reviewer's retelling and the differences from the brief. Drawn once the
 * spec is written, and not during an amendment, whose review has no retelling.
 */
function SpecSaysOf({ detail, place }: { detail: CardDetail; place: "live" | "back" }) {
  const text = detail.spec?.text ?? null;
  const differences = useMemo(() => briefDifferences(text), [text]);
  if (text === null || detail.amendment) return null;
  return <SpecSays retelling={detail.spec?.retelling ?? null} differences={differences} place={place} />;
}

/** What a finished lane produced, for the right-hand column. */
function PastArtifact({ detail, lane }: { detail: CardDetail; lane: Lane }) {
  const none = (text: string) => <p className={styles.muted}>{text}</p>;
  const history = detail.history;
  switch (lane) {
    case "ideas":
      return (
        <Panel title="Idea">
          <IdeaView title={detail.ideaTitle} text={detail.ideaText} />
        </Panel>
      );
    case "refine":
      return (
        <Panel title="Brief">
          <BriefPanel brief={detail.brief} cardTitle={detail.title} />
        </Panel>
      );
    case "mockup":
      return (
        <Panel title="Mockup">
          <MockupLookBack cardId={detail.id} mockup={detail.mockup} hasWorktree={detail.worktreePath !== null} />
        </Panel>
      );
    case "spec":
      return (
        <Panel title="Spec">
          {detail.spec?.text != null ? (
            <>
              <SpecSaysOf detail={detail} place="back" />
              <SpecView spec={detail.spec} />
            </>
          ) : (
            none(specMissing(detail, "The spec"))
          )}
        </Panel>
      );
    case "plan":
      if (history.plans.length > 0) {
        return (
          <Panel title="Plan">
            <Rounds
              rounds={history.plans.map((plan, i) => ({
                heading: `Plan ${roundNumber(history.plans.length, i)}`,
                content: <PlanView plan={plan} />,
              }))}
            />
          </Panel>
        );
      }
      return <Panel title="Plan">{detail.plan ? <PlanView plan={detail.plan} /> : none("No plan is kept.")}</Panel>;
    case "build":
      if (history.builds.length > 0) {
        return (
          <Panel title="Build">
            <Rounds
              rounds={history.builds.map((round, i) => ({
                heading: `Round ${roundNumber(history.builds.length, i)}`,
                content: <BuildRoundView round={round} files={i === 0 ? detail.build?.files : undefined} />,
              }))}
            />
          </Panel>
        );
      }
      return (
        <Panel title="Build">
          {detail.build || detail.issues.length > 0 || detail.decisions.length > 0
            ? <BuildView build={detail.build} issues={detail.issues} decisions={detail.decisions} lane={detail.lane} />
            : none("No build report is kept.")}
        </Panel>
      );
    case "check":
      if (history.checks.length > 0) {
        return (
          <Panel title="Check">
            <Rounds
              rounds={history.checks.map((record, i) => {
                const n = roundNumber(history.checks.length, i);
                return {
                  heading: `Round ${n}`,
                  content: <CheckView check={record} round={n} issues={record.issues} heading={false} />,
                };
              })}
            />
          </Panel>
        );
      }
      return <Panel title="Check">{detail.check ? <CheckView check={detail.check} /> : none("No Check round is kept.")}</Panel>;
    case "tryit":
      return (
        <Panel title="Try it">
          <div className={styles.stack}>
            <TestGuide specText={detail.spec?.text ?? null} unreadable={specMissing(detail, "The test guide")} />
            {detail.history.tryit.flatMap((round) =>
              round.kind === "amendment" ? [<AmendmentView key={round.amendment.n} amendment={round.amendment} words={false} />] : [],
            )}
          </div>
        </Panel>
      );
    case "ship":
      return <DonePanel landed={detail.landed} />;
    default:
      return null;
  }
}

/** Why the spec, or what's read from it, can't be shown: only a landed card's spec is on main, any other's should be in its worktree. */
function specMissing(detail: CardDetail, what: string): string {
  return detail.specPath && detail.landed
    ? `${what} can't be shown here: it's on main at ${detail.specPath}.`
    : `${what} can't be shown here.`;
}

/** Try it's look-back, left: what was said in the lane, then whether you accepted, and every Send back's words. */
function PastTryItTalk({ detail, chat }: { detail: CardDetail; chat: CardDetail["chat"] }) {
  const history = detail.history.tryit;
  const accepted = history[0]?.kind === "accepted";
  const feedback = history.flatMap((round) => (round.kind === "accepted" ? [] : [round]));
  const feedbackTotal = feedback.filter((round) => round.kind === "feedback").length;
  let feedbackSeen = 0;
  const rounds = feedback.map((round) =>
    round.kind === "amendment"
      ? {
          heading: `Amendment ${round.amendment.n}`,
          content: (
            <YourWords text={round.amendment.words} caption={{ who: "You", lane: "tryit" }}>
              {(words) => <p className={styles.feedbackText}>{words}</p>}
            </YourWords>
          ),
        }
      : {
          heading: `Feedback ${roundNumber(feedbackTotal, feedbackSeen++)}`,
          content: (
            <YourWords text={round.text} caption={{ who: "You", lane: "tryit" }}>
              {(words) => <p className={styles.feedbackText}>{words}</p>}
            </YourWords>
          ),
        },
  );
  return (
    <Panel title={PAST_CHAT_TITLE.tryit}>
      <div className={styles.stack}>
        <PastChat items={chat} lane="tryit" />
        {accepted ? <p>Accepted</p> : null}
        {rounds.length > 0 ? <Rounds rounds={rounds} /> : null}
        {!accepted && rounds.length === 0 ? <p className={styles.muted}>No feedback or acceptance is kept.</p> : null}
      </div>
    </Panel>
  );
}

/**
 * A finished lane, looked back at: its chat on the left and what it produced on the right. It is built only from
 * display components, never the live lane's bars and panels, so there is nothing here to press
 * (docs/specs/2026-11-27-card-lane-artifacts.md).
 */
export function PastLaneView({ detail, lane }: { detail: CardDetail; lane: Lane }) {
  const chat = detail.pastChats[lane] ?? [];
  // A typed idea never had a chat: its look-back is the idea alone, on the right, as the live Ideas view lays it out.
  // Only an idea made from a project chat has a copy to show on the left
  // (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md, The card page).
  if (lane === "ideas" && chat.length === 0) {
    return (
      <div className={styles.pastColumns}>
        <div className={styles.right}>
          <PastArtifact detail={detail} lane={lane} />
        </div>
      </div>
    );
  }
  return (
    <div className={styles.pastColumns}>
      {/* Try it's talk is your feedback, so it goes on the left with the lane's chat. */}
      {lane === "tryit" ? (
        <PastTryItTalk detail={detail} chat={chat} />
      ) : (
        <Panel title={PAST_CHAT_TITLE[lane] ?? laneName(lane)}>
          <PastChat items={chat} lane={lane} />
        </Panel>
      )}
      <PastArtifact detail={detail} lane={lane} />
    </div>
  );
}

interface ViewProps {
  live: CardLive;
  onMoved: () => void;
}

/**
 * Which layout a lane's view takes (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Two layouts): an even
 * split where you talk with the session (Ideas to Spec), and a 24rem chat column beside the lane's result where it works
 * on its own (Plan to Done).
 *
 * `even`: two equal columns. `side`: a narrow chat beside the work. `working`: one column at the reading length (the bar,
 * the chat, then the folds), for a hands-off lane whose session works and has nothing to show yet. `single`: one column
 * at the reading width, for an idea with no chat copy. A `side` lane whose chat has nothing in it is one column too
 * (`emptyChat`, `data-no-chat`).
 */
type Layout = "even" | "side" | "working" | "single";

/**
 * Whether Plan or Check has nothing to show yet while its session works: no question or permission waits, a turn runs,
 * and the lane has produced nothing. Then the page is one column: the bar, the chat, and the folds under it.
 */
export function showsWorkingLayout(detail: CardDetail): boolean {
  if (!detail.turnRunning || detail.pending !== null) return false;
  if (detail.lane === "plan") return detail.plan === null;
  if (detail.lane === "check") {
    return !detail.checkRun?.reviewer && !detail.check && detail.history.checks.length === 0;
  }
  return false;
}

/**
 * A lane's view in four areas, in the DOM in reading order: what waits for you (only while the stacked page's chat row
 * is closed), the lane bar, the chat, then the lane's work. On a wide window the grid puts the chat in the left column
 * over both rows and the bar as its own row over the work, so Tab goes the way you read at every width.
 */
function LaneColumns({
  layout,
  noChat = false,
  commands,
  lead,
  bar,
  chat,
  workClassName = styles.work,
  children,
}: {
  layout: Layout;
  /**
   * The chat has nothing to show and nowhere to write: on a wide window its column gives way, and the lane's work is
   * one column at the reading width (Card.module.css). The chat stays in the page, so its first line brings it back.
   */
  noChat?: boolean;
  /** What the bar offers, for the `/` lists of the boxes in the columns; left out, no box here lists commands. */
  commands?: { detail: CardDetail; actions: LaneActionState[] };
  lead?: ReactNode;
  bar?: ReactNode;
  chat?: ReactNode;
  workClassName?: string;
  children: ReactNode;
}) {
  const columns = (
    <div className={styles.columns} data-layout={layout} data-no-chat={noChat ? "" : undefined}>
      {lead}
      {bar}
      {chat}
      <div className={workClassName}>{children}</div>
    </div>
  );
  return commands ? <BarCommands {...commands}>{columns}</BarCommands> : columns;
}

/**
 * The lane bar, over the lane's work (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Lane actions once):
 * every lane action on offer, Stop included at every width, shown once on the page. Not drawn while it has nothing to
 * show. While a question or permission waits, its actions go quiet, so the question is the one lit thing on the page.
 */
function LaneBarSlot({
  cardId,
  actions,
  calls,
  onMoved,
  state,
  quiet = false,
  paused = null,
  control,
  controlNote,
}: {
  cardId: string;
  actions: LaneActionState[];
  calls?: LaneActionCalls;
  onMoved: () => void;
  state?: ReactNode;
  quiet?: boolean;
  /** The card, while it's paused: the bar says since when and what waits for Resume. */
  paused?: CardDetail | null;
  /** Under the bar's buttons: Spec's pause switch. */
  control?: ReactNode;
  /** What the switch in `control` does while it's on, said on a phone where the switch is behind More. */
  controlNote?: string;
}) {
  if (actions.length === 0 && !state && !paused?.paused) return null;
  return (
    <div className={styles.bar}>
      <LaneBar
        cardId={cardId}
        actions={actions}
        calls={calls}
        onMoved={onMoved}
        state={state}
        quiet={quiet}
        paused={paused?.paused ? paused : null}
        control={control}
        controlNote={controlNote}
      />
    </div>
  );
}

/**
 * A stopped card's way on, lit (the approved mockup, docs/mockups/too-much-text-in-cards-cbe883/, Stopped): while the
 * lane's way-on line, its newest chat line past the hive's asides (`wayOnLine`), is an error, the first of its actions
 * on offer and enabled is the bar's main button, and nothing else is, now that the line has no buttons of its own. On
 * the card page only: Home keeps shared PRIMARY.
 */
function wayOnFirst(actions: LaneActionState[], detail: CardDetail): LaneActionState[] {
  const last = wayOnLine(detail.chat);
  if (last?.kind !== "error" || detail.paused) return actions;
  // A plan's wait has its main button already: Park, or Retry once the card it names is on main (shared laneActions).
  if (last.wait) return actions;
  // The keeper's recommended way out is already first and the only main button (shared laneActions).
  if (last.recommended && actions.some((action) => action.id === last.recommended)) return actions;
  const lit = actions.find((action) => action.enabled && last.actions.some((id) => id === action.id));
  if (!lit) return actions;
  return actions.map((action) => ({ ...action, primary: action === lit }));
}

/** The view's one list of lane actions, as the card page offers it: a stopped card's way on lit. */
const cardActions = (detail: CardDetail, extras?: Parameters<typeof laneActionsFor>[1]) =>
  wayOnFirst(laneActionsFor(detail, extras), detail);

/** A question or permission waits on the card: the lane's actions go quiet beside it (they keep their confirmations). */
const quietFor = (detail: CardDetail) => detail.pending !== null && !detail.paused;

/**
 * The stacked page's chat row (below 60rem): it starts closed on every visit and every lane change, and isn't stored.
 * On a wide window there's no row, and the chat is always open.
 */
function useChatRow(lane: Lane) {
  const stacked = useStackedWidth();
  // Chat about this on Home brought you here to write: the row with the reply box is open.
  const toTalk = cameToTalk(useLocation().state);
  const [openLane, setOpenLane] = useState<Lane | null>(toTalk && hasReplyBox(lane) ? lane : null);
  const [talks, setTalks] = useState(0);
  const open = openLane === lane;
  return {
    stacked,
    open: stacked && open,
    collapsed: stacked && !open,
    toggle: () => setOpenLane(open ? null : lane),
    talks,
    /** Chat about this on the question over the closed row: the row opens, and its reply box takes the cursor. */
    talk: () => {
      if (!hasReplyBox(lane)) return;
      setOpenLane(lane);
      setTalks((n) => n + 1);
    },
  };
}

type ChatRowState = ReturnType<typeof useChatRow>;

/**
 * What waits for you, above the lane bar while the stacked page's chat row is closed: the open question card, greyed
 * while the card is paused, or with no question the way-on line while it's an error or wait line: the newest chat line
 * past the hive's asides (`wayOnLine`). So the question is always first on the page. An error line behind a question
 * stays at the log's end, one tap away. Drawn here and not in the log, one place at a time
 * (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Stacked, below 60rem).
 */
function Lead({ detail, onTalk }: { detail: CardDetail; onTalk: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const commands = useCardCommands(detail);
  const last = wayOnLine(detail.chat);
  const line = !detail.pending && last?.kind === "error" ? last : null;
  if (!line && !detail.pending) return null;
  return (
    <div className={styles.lead}>
      {detail.pending ? (
        <PendingCard
          item={detail.pending}
          onError={setError}
          files={{ cardId: detail.id }}
          commands={commands}
          paused={detail.paused != null}
          // The row opens once the question is closed: opening it takes this away, and a refusal's words with it.
          answer={async (id, body) => {
            await api.answer(id, body);
            if ("talk" in body) onTalk();
          }}
        />
      ) : null}
      {line ? <ChatLine item={line} /> : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The question in a hands-off lane on a wide window: over the lane's work, where it has room, not in the side column's
 * chat. The lane bar stays above it, quiet. Keyed by the question, as Lead is, so an answer's error goes with the
 * question it was about.
 */
function WideQuestion({ detail }: { detail: CardDetail }) {
  const [error, setError] = useState<string | null>(null);
  const commands = useCardCommands(detail);
  if (!detail.pending) return null;
  return (
    <div className={styles.lead}>
      <PendingCard item={detail.pending} onError={setError} files={{ cardId: detail.id }} commands={commands} paused={detail.paused != null} />
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The lane's chat in its panel. On a stacked page the panel's title gives way to the chat row, and the chat stays
 * mounted while the row is closed, so a half-written reply is kept.
 */
function LaneChat({
  live,
  title,
  actions,
  row,
  footer,
  questionOutside = false,
}: {
  live: CardLive;
  title: string;
  actions: LaneActionState[];
  row: ChatRowState;
  footer?: ReactNode;
  questionOutside?: boolean;
}) {
  const { detail } = live;
  const chatId = useId();
  return (
    <Panel
      title={row.stacked ? undefined : title}
      className={styles.chatPanel}
      data-stacked={row.stacked || undefined}
      data-open={row.open || undefined}
    >
      {row.stacked ? (
        <ChatRow
          title={title}
          open={row.open}
          onToggle={row.toggle}
          controls={chatId}
          count={messageCount(detail.chat)}
          line={chatRowLine({ items: detail.chat, turnRunning: detail.turnRunning, activity: live.activity, paused: detail.paused != null })}
        />
      ) : null}
      <Chat
        key={detail.lane}
        id={chatId}
        className={styles.chatBody}
        framed
        detail={detail}
        streaming={live.streaming}
        activity={live.activity}
        activityWait={live.activityWait}
        actions={actions}
        collapsed={row.collapsed}
        questionOutside={questionOutside}
        talks={row.talks}
        footer={footer}
      />
    </Panel>
  );
}

/**
 * Whether a lane's chat has nothing to draw and nowhere to write: no line said, no turn running or streaming, no wait,
 * no pause, and no reply box (Plan, Build, Check and Ship; Try it has its feedback form). A question that waits is
 * drawn over the lane's work there, not in the chat, so it doesn't count.
 */
export function emptyChat({ detail, streaming, activity }: CardLive): boolean {
  return (
    !hasReplyBox(detail.lane) &&
    detail.lane !== "tryit" &&
    detail.chat.length === 0 &&
    !detail.turnRunning &&
    !streaming &&
    !activity &&
    detail.waiting === null &&
    !detail.paused
  );
}

/**
 * A lane with a live chat: the lead while the stacked chat row is closed, the bar, the chat, then what the lane is
 * about. `actions` is the view's one list, for the chat's Esc; `shown` is what the bar offers, the same list but in Spec
 * before there's a spec.
 */
function ChatLane({
  live,
  onMoved,
  layout,
  chatTitle,
  actions,
  shown = actions,
  state,
  workClassName,
  calls,
  children,
}: ViewProps & {
  layout: Layout;
  chatTitle: string;
  actions: LaneActionState[];
  shown?: LaneActionState[];
  state?: ReactNode;
  workClassName?: string;
  /** The place's own calls for actions whose call needs more than the card's id: Land on main with a step owed. */
  calls?: LaneActionCalls;
  children: ReactNode;
}) {
  const { detail } = live;
  const row = useChatRow(detail.lane);
  const wide = (layout === "side" || layout === "working") && !row.stacked;
  // Spec's Pause before the planner, wherever the place's list holds Sign off: on the line under the bar's buttons, the
  // one place lane actions show (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Where it shows).
  const developer = routeSkip(detail.route).includes("plan");
  const pauseSwitch = shown.some((action) => action.id === "signoff") ? (
    <PauseSwitch compact cardId={detail.id} on={detail.pauseBeforePlanner === true} developer={developer} />
  ) : undefined;
  // On a phone the switch is behind More, so while it's on the bar's state line says what it does.
  const pauseNote = pauseSwitch && detail.pauseBeforePlanner === true ? `Pauses before the ${developer ? "developer" : "planner"}` : undefined;
  return (
    <LaneColumns
      layout={layout}
      noChat={emptyChat(live)}
      commands={{ detail, actions: shown }}
      lead={row.collapsed ? <Lead key={detail.pending?.id} detail={detail} onTalk={row.talk} /> : null}
      bar={
        <LaneBarSlot
          cardId={detail.id}
          actions={shown}
          calls={{ drop: () => api.drop(detail.id, detail.deletedWith?.goes.map((entry) => entry.id) ?? []), ...calls }}
          onMoved={onMoved}
          state={state}
          quiet={quietFor(detail)}
          paused={detail}
          control={pauseSwitch}
          controlNote={pauseNote}
        />
      }
      chat={<LaneChat live={live} title={chatTitle} actions={actions} row={row} questionOutside={wide} />}
      workClassName={workClassName}
    >
      {wide ? <WideQuestion key={detail.pending?.id} detail={detail} /> : null}
      {children}
    </LaneColumns>
  );
}

/**
 * Ideas: the idea is the lane's artifact, so it sits on the right like every lane's, under the bar with Start. The left
 * stays empty unless the idea came from a project chat: then it holds the copy of that chat. The view holds the title
 * and text, so Start can save them before it moves the card.
 */
function IdeasView({ live, onMoved }: ViewProps) {
  const { detail } = live;
  // Your own words, or null while a field shows the saved idea: it then follows an edit made in another tab, so Start
  // never saves an older idea over it (docs/changelog/2026-12-23-the-page-keeps-what-you-typed.md).
  const [ownTitle, setOwnTitle] = useState<string | null>(null);
  const [ownText, setOwnText] = useState<string | null>(null);
  const title = ownTitle ?? detail.ideaTitle;
  const text = ownText ?? detail.ideaText;
  const setTitle = (words: string) => setOwnTitle(words === detail.ideaTitle ? null : words);
  const setText = (words: string) => setOwnText(words === detail.ideaText ? null : words);
  useEffect(() => {
    setOwnTitle((own) => (own?.trim() === detail.ideaTitle ? null : own));
    setOwnText((own) => (own?.trim() === detail.ideaText ? null : own));
  }, [detail.ideaTitle, detail.ideaText]);
  const [picked, setWaitsFor] = useState<WaitLink[] | null>(null);
  // Saved, the picks are the live list again, and follow it as before you touched them.
  const saved = picked !== null && !waitsForChanged(detail, picked);
  useEffect(() => {
    if (saved) setWaitsFor(null);
  }, [saved]);
  // Until you touch the picks they are the live card's list, whose links follow the named cards' lanes: a copy taken at
  // mount would keep Start greyed after a card lands. A pick that is a saved card reads its live link too; an unsaved
  // pick is the option as it was picked.
  const waitsFor = picked === null ? detail.waitsFor : picked.map((link) => detail.waitsFor.find((saved) => saved.id === link.id) ?? link);
  // Start's greyed reason reads the pick, saved or not.
  const [imagesBusy, setImagesBusy] = useState(false);
  const actions = laneActionsFor(detail, { ideaFilled: ideaFilled(title, text), waitsFor, imagesBusy });
  const calls: LaneActionCalls = {
    // A failed save throws here, so the card doesn't move and the bar shows why.
    start: async () => {
      if (ideaChanged(detail, title, text) || waitsForChanged(detail, waitsFor)) {
        await api.updateIdea(detail.id, { title: title.trim(), text: text.trim(), waitsFor: waitIds(waitsFor) });
      }
      await api.moveCard(detail.id, { lane: "refine" });
    },
  };
  return (
    <LaneColumns
      layout={detail.chat.length > 0 ? "even" : "single"}
      bar={<LaneBarSlot cardId={detail.id} actions={actions} calls={calls} onMoved={onMoved} />}
      chat={
        detail.chat.length > 0 ? (
          <Panel title={PAST_CHAT_TITLE.ideas} className={styles.chatArea}>
            <div className={styles.stack}>
              <PastChat items={detail.chat} />
              {detail.fromChat ? (
                <Link to={`/projects/${detail.projectId}/chat/${detail.fromChat.id}`}>Open the chat</Link>
              ) : null}
            </div>
          </Panel>
        ) : null
      }
    >
      <ParkedLine cardId={detail.id} parks={detail.parks} />
      <IdeaPanel detail={detail} title={title} text={text} onTitle={setTitle}
        onText={setText}
        waitsFor={waitsFor}
        onWaitsFor={setWaitsFor}
        onChanged={onMoved}
        onBusy={setImagesBusy}
      />
    </LaneColumns>
  );
}

/**
 * The quiet lines under the title (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Where it shows):
 * what an idea in Ideas waits for, what a started card waited for, and the ideas that wait for it. An idea shows its own
 * line first, then "Waiting for this card"; a started card shows the second when ideas wait for it, else the first.
 */
function WaitsLine({ detail }: { detail: CardDetail }) {
  const { waitsFor, waitedBy, projectId } = detail;
  const waiting = detail.lane !== "done" && waitedBy.some((entry) => entry.through === null);
  if (detail.lane === "ideas") {
    // The form's own Waits for picker lists a single card, with its note under the form: the line only counts several.
    const own = waitsFor.length > 1 ? <WaitsForLine links={waitsFor} ownProjectId={projectId} place="card" /> : null;
    return (
      <>
        {own}
        {waiting ? <WaitingForThisCard chain={waitedBy} ownProjectId={projectId} /> : null}
      </>
    );
  }
  if (waiting) return <WaitingForThisCard chain={waitedBy} ownProjectId={projectId} />;
  return <WaitsForLine links={waitsFor} ownProjectId={projectId} waited />;
}

function RefineView({ live, onMoved }: ViewProps) {
  const actions = cardActions(live.detail);
  const phone = usePhoneWidth();
  const routeLine = phone && live.detail.route && !live.detail.pending ? <RouteLine route={live.detail.route} /> : null;
  const turnLine = turnStatusText(live.detail) ? <TurnStatusLine detail={live.detail} /> : null;
  return (
    <ChatLane live={live} onMoved={onMoved} layout="even" chatTitle="Product owner" actions={actions} state={turnLine || routeLine ? <>{turnLine}{routeLine}</> : undefined}>
      <Panel title="Brief" data-focus="">
        <BriefPanel brief={live.detail.brief} route={live.detail.route ?? null} cardTitle={live.detail.title}>
          <RouteSwitches cardId={live.detail.id} route={live.detail.route} onChanged={onMoved} />
        </BriefPanel>
      </Panel>
    </ChatLane>
  );
}

/** Mockup: the mockup is the focus, and the brief folds to one row under it. */
function MockupView({ live, onMoved }: ViewProps) {
  const { detail } = live;
  const actions = cardActions(detail);
  // Pick waits while the card is paused or waits for Claude's API, as every press does.
  const pick =
    detail.paused || detail.waiting
      ? null
      : { reason: pickVersionReason({ pending: detail.pending !== null, turnRunning: detail.turnRunning }) };
  return (
    <ChatLane live={live} onMoved={onMoved} layout="even" chatTitle="Designer" actions={actions} state={turnStatusText(detail) ? <TurnStatusLine detail={detail} /> : undefined}>
      <Panel title="Mockup" data-focus="" data-names-lane="">
        <MockupPanel cardId={detail.id} mockup={detail.mockup} pick={pick} />
      </Panel>
      <FoldPanel id="mockup:brief" title="Brief" summary={detail.brief ? briefSummary(detail.brief) : []}>
        <BriefPanel brief={detail.brief} cardTitle={detail.title} />
      </FoldPanel>
    </ChatLane>
  );
}

/**
 * Spec: the work area doesn't scroll. The bar, with the one state line, sits above the Spec panel, whose head stays put
 * and whose body scrolls the spec. Before the spec is written, the review means nothing yet: the bar offers only Stop,
 * Retry, Pause and Resume.
 */
function SpecLaneView({ live, onMoved }: ViewProps) {
  const { detail } = live;
  const actions = cardActions(detail);
  // A Spec card has its spec's path from the start; "a spec" here is one the spec writer has written.
  const written = detail.spec?.text != null;
  // Pause and Resume end the bar in every lane from Refine to Ship, before the spec is written too. The two back actions
  // show then as well, so a Good pressed by mistake is Stop, then Back.
  const shown = written
    ? actions
    : actions.filter((action) => ["back-to-mockup", "back-to-refine", "stop", "retry", "pause", "resume"].includes(action.id));
  return (
    <ChatLane
      live={live}
      onMoved={onMoved}
      layout="even"
      chatTitle="Spec writer"
      actions={actions}
      shown={shown}
      state={turnStatusText(detail) || written ? <SpecStateLine detail={detail} /> : undefined}
      workClassName={styles.specWork}
    >
      <Panel title="Spec" className={styles.specPanel} data-focus="" data-names-lane="">
        <div className={styles.specHead}>
          <PutBackLine cardId={detail.id} route={detail.route} signedOffBefore={detail.signedOffBefore} onChanged={onMoved} />
          <KeepMockupLine detail={detail} />
          <AmendmentBand amendment={detail.amendment} />
          <DecidedForYou decisions={detail.decisions.filter((decision) => decision.lane === "spec")} />
        </div>
        <div className={styles.specBody}>
          <SpecSaysOf detail={detail} place="live" />
          {detail.spec ? <SpecView spec={detail.spec} /> : <p className={styles.muted}>The spec writer is writing the spec…</p>}
        </div>
      </Panel>
    </ChatLane>
  );
}

/** The answers the hive took for a minor or small card, so you read them before you sign off. Nothing without one. */
export function DecidedForYou({ decisions }: { decisions: Decision[] }) {
  if (decisions.length === 0) return null;
  return (
    <section className={styles.decided} aria-label="Decided for you">
      <h3>Decided for you</h3>
      <ul>
        {decisions.map((decision) => (
          <li key={decision.id}>
            {decision.what} <span className={styles.muted}>Instead of: {decision.alternative}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlanLaneView({ live, onMoved }: ViewProps) {
  return (
    <ChatLane
      live={live} onMoved={onMoved} layout={showsWorkingLayout(live.detail) ? "working" : "side"} chatTitle="Planner"
      actions={cardActions(live.detail)}
    >
      <Panel title="Plan" data-focus="" data-names-lane="">
        <PlanBody detail={live.detail} />
      </Panel>
    </ChatLane>
  );
}

function BuildLaneView({ live, onMoved }: ViewProps) {
  const { detail } = live;
  return (
    <ChatLane live={live} onMoved={onMoved} layout="side" chatTitle="Developer" actions={cardActions(detail)}>
      {detail.feedback ? (
        <Panel title={detail.shipAfterCheck ? "Sent back from Ship" : "Sent back from Try it"}>
          <YourWords text={detail.feedback} caption={{ who: "You", lane: detail.shipAfterCheck ? "ship" : "tryit" }}>
            {(words) => <p className={styles.feedbackText}>{words}</p>}
          </YourWords>
        </Panel>
      ) : null}
      {detail.check && checkFound(detail.check) ? (
        <Panel title="Check found">
          <CheckView check={detail.check} />
        </Panel>
      ) : (detail.smallBugsSent ?? []).length > 0 ? (
        // Every trip but Check's own bugs clears Card.check, so what rides along comes from the card
        // (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, Check).
        <Panel title="Small bugs from Check">
          <BugList bugs={detail.smallBugsSent ?? []} />
        </Panel>
      ) : null}
      <Panel title="Checklist" data-focus={detail.feedback || detail.check || (detail.smallBugsSent ?? []).length > 0 ? undefined : ""}>
        {(detail.checklist && detail.checklist.length > 0) || checklistSteps(detail.result).length > 0 ? (
          <ChecklistView items={detail.checklist ?? []} result={detail.result} running={detail.turnRunning} />
        ) : (
          <p className={styles.muted}>The developer's checklist shows here once it starts one.</p>
        )}
      </Panel>
    </ChatLane>
  );
}

function CheckLaneView({ live, onMoved }: ViewProps) {
  const { detail } = live;
  return (
    <ChatLane
      live={live} onMoved={onMoved} layout={showsWorkingLayout(detail) ? "working" : "side"} chatTitle="Reviewer and tester"
      actions={cardActions(detail)}
    >
      {detail.checkRun?.reviewer ? (
        <Panel title="Check" data-focus="" data-names-lane="">
          <CheckView
            check={null}
            run={detail.checkRun}
            runState={{ working: detail.state === "working", waiting: detail.waiting, paused: detail.paused != null }}
          />
        </Panel>
      ) : detail.check ? (
        <Panel title="Check" data-focus="" data-names-lane="">
          <CheckView check={detail.check} />
        </Panel>
      ) : null}
      <div className={styles.folds}>
        <BuildFold detail={detail} id="check:build" />
      </div>
    </ChatLane>
  );
}

/**
 * Check, Build and Plan folded to one row each, under Try it's, Ship's and Done's own panel. Each shows only where its
 * panel showed before: Build with a build, issues or decisions; Plan not when the route leaves it out, and in Done only
 * with a plan.
 */
function EarlierWork({ detail, lane, bulletsInGuide = false, bulletsElsewhere }: {
  detail: CardDetail; lane: "tryit" | "ship" | "done"; bulletsInGuide?: boolean; bulletsElsewhere?: string;
}) {
  const showPlan = lane === "done" ? detail.plan !== null : !routeSkip(detail.route).includes("plan");
  return (
    <div className={styles.folds}>
      {detail.check ? (
        <FoldPanel id={`${lane}:check`} title="Check" summary={checkSummary(detail.check)}>
          <CheckView check={detail.check} bulletsInGuide={bulletsInGuide} bulletsElsewhere={bulletsElsewhere} />
        </FoldPanel>
      ) : null}
      <BuildFold detail={detail} id={`${lane}:build`} />
      {showPlan ? (
        <FoldPanel id={`${lane}:plan`} title="Plan" summary={detail.plan ? planSummary(detail.plan) : []}>
          <PlanBody detail={detail} />
        </FoldPanel>
      ) : null}
    </div>
  );
}

/**
 * Try it: your call in the side column, Try it's chat lines with your feedback form where the reply box would be; the
 * bar, the app and the test guide in the work area. Accept is the bar's main button on the card page, and Send back
 * stays with the feedback box, plain. The view holds the feedback words, so the box can move to after the Try it panel
 * on a stacked page and lose nothing.
 */
function TryItView({ live, onMoved }: ViewProps) {
  const { detail } = live;
  // The Outcome split once for each spec text: What you get, and the How to verify bullets you tick.
  const specText = detail.spec?.text ?? null;
  const parts = useMemo(() => outcomeParts(specText), [specText]);
  // The box starts with a line for each failed bullet, unless your stored Send back words wait for Edit to restore them.
  const [text, setText] = useState(() => (detail.sendBack === null ? failedLines(parts.verify, detail.ticks) : ""));
  // The box's images live here with its words, so Send back sends both.
  const tray = useImageTray({ keep: "feedback" });
  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  const phone = usePhoneWidth();
  // A Fail focuses the box with the cursor at its end, once the new line is in it.
  const [focusAsk, setFocusAsk] = useState(0);
  useEffect(() => {
    const box = boxRef.current;
    if (focusAsk === 0 || !box) return;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
    box.scrollTop = box.scrollHeight;
  }, [focusAsk]);
  const focusEnd = useCallback(() => setFocusAsk((n) => n + 1), []);
  const addLine = useCallback(
    (line: string) => {
      setText((typed) => addFailLine(typed, line));
      // On a phone the box is screens below the guide: the line goes in, the bullet says so, and you stay where you are.
      if (!phone) focusEnd();
    },
    [focusEnd, phone],
  );
  const removeLine = useCallback((line: string) => setText((typed) => removeFailLine(typed, line)), []);
  const reading = detail.turnRunning && detail.sendBack !== null;
  const owedStep = !!detail.owed && detail.owed.when !== "after";
  const untested = setupUnfinished(detail.setup);
  // A half-typed `/acc` alone is the box's list at work, not feedback: it mustn't grey the very action it looks for.
  const hasFeedback = (text.trim() !== "" && !onlyCommandWord(text)) || tray.count > 0;
  // Accept & land on main is the main button here, greyed or not, and Send back plain: on the card page only, so the
  // shared rules and Home keep theirs (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md, Accept is Try it's
  // main button). With words in the box it's greyed, and the bar's reason line says why.
  const actions = wayOnFirst(
    laneActionsFor(detail, { hasFeedback, imagesBusy: tray.busy }).map((action) =>
      action.id === "accept-land"
        ? { ...action, primary: !detail.owed || detail.owed.when === "after" }
        : action.id === "run-step"
          ? { ...action, primary: action.enabled }
          : action.id === "send-back"
            ? { ...action, primary: false }
            : action,
    ),
    detail,
  );
  const barActions = actions.filter((action) => action.id !== "send-back");
  const calls: LaneActionCalls = {
    "send-back": async () => {
      const { ids } = tray;
      await api.feedback(detail.id, joinImages(text, ids));
      // What you wrote or added while it was on its way stays.
      setText((now) => (now === text ? "" : now));
      tray.clear(ids);
    },
    // Its question, asked first in the bar's confirm row, was the yes to landing with a step still owed.
    ...(owedStep || untested
      ? {
          "accept-land": () =>
            api.accept(detail.id, { land: true, ...(owedStep ? { owed: true } : {}), ...(untested ? { untested: true } : {}) }),
        }
      : {}),
  };
  const row = useChatRow(detail.lane);
  const feedback = (
    <TryItFeedback
      detail={detail}
      text={text}
      setText={setText}
      tray={tray}
      boxRef={boxRef}
      actions={actions}
      calls={calls}
      onMoved={onMoved}
    />
  );
  return (
    <LaneColumns
      layout="side"
      commands={{ detail, actions: barActions }}
      lead={row.collapsed ? <Lead key={detail.pending?.id} detail={detail} onTalk={row.talk} /> : null}
      bar={<LaneBarSlot cardId={detail.id} actions={barActions} calls={calls} onMoved={onMoved} quiet={quietFor(detail)} paused={detail} />}
      chat={<LaneChat live={live} title={PAST_CHAT_TITLE.tryit ?? "Your call"} actions={actions} row={row} footer={row.stacked ? undefined : feedback} questionOutside={!row.stacked} />}
    >
      {row.stacked ? null : <WideQuestion key={detail.pending?.id} detail={detail} />}
      <TryItPanel
        detail={detail}
        guide={
          <LiveTestGuide
            detail={detail}
            parts={parts}
            text={text}
            addLine={addLine}
            removeLine={removeLine}
            focusEnd={focusEnd}
            reading={reading}
            onReload={onMoved}
          />
        }
      />
      {/* Stacked, the feedback box follows the Try it panel, one place at a time. */}
      {row.stacked ? <Panel>{feedback}</Panel> : null}
      <div className={styles.folds}>
        <WorktreeFold detail={detail} />
        <EarlierWork detail={detail} lane="tryit" bulletsInGuide />
      </div>
    </LaneColumns>
  );
}

/** Ship: the Landing chat in the side column; the bar and what Land on main will do in the work area. */
function ShipView({ live, onMoved }: ViewProps) {
  const { detail } = live;
  const { plan, error } = useShipPlan(detail);
  // Land on main with a step still owed that doesn't run after the landing asks first, and sends `owed`.
  const owedName = detail.owed && detail.owed.when !== "after" ? detail.owed.name : null;
  const untested = setupUnfinished(detail.setup);
  const question = landQuestion(owedName, untested);
  // A card waiting its turn to land: Leave the queue is the live button and the bar's main one, and the place is said once,
  // in the line under the bar, not again by the title or by a greyed button's reason.
  const queued = queueLabel(detail);
  const actions = cardActions(detail, { shipPlan: plan }).map((action) => {
    if (queued !== null) {
      return {
        ...action,
        primary: action.id === "leave-queue",
        // The state line says it, so the greyed buttons don't repeat it
        reason: action.reason === QUEUED_TO_LAND ? null : action.reason,
      };
    }
    // While the landing's plan is read, Ship's panel under the bar says so: the greyed button doesn't say it again.
    const told = action.reason === READING_THE_LANDING ? { ...action, reason: null } : action;
    return question !== null && (told.id === "land" || told.id === "prepare-and-land" || told.id === "discard-and-land")
      ? { ...told, confirm: question }
      : told;
  });
  const calls: LaneActionCalls | undefined =
    question !== null
      ? {
          land: () => (untested ? api.land(detail.id, false, owedName !== null, true) : api.land(detail.id, false, true)),
          "prepare-and-land": () => api.land(detail.id, false, owedName !== null, untested, true),
          "discard-and-land": () =>
            untested ? api.land(detail.id, true, owedName !== null, true) : api.land(detail.id, true, true),
        }
      : undefined;
  return (
    <ChatLane
      live={live} onMoved={onMoved} layout="side" chatTitle="Landing" actions={actions} calls={calls}
      state={queued !== null ? <p className={styles.queuedLine} role="status">{queued}. It lands when its turn comes.</p> : undefined}
    >
      <ShipPanel plan={plan} error={error} detail={detail} />
      {/* Try it skipped lists the bullets, so Check's fold doesn't list them again. */}
      <EarlierWork
        detail={detail}
        lane="ship"
        bulletsElsewhere={showsTryItSkipped(detail) ? "Each bullet's result is in Try it skipped above." : undefined}
      />
    </ChatLane>
  );
}

/** Done: the landed commit in the side column, then the spec and the folds. */
function DoneView({ detail }: { detail: CardDetail }) {
  const dropped = !!detail.dropped;
  return (
    <LaneColumns
      layout="side"
      chat={
        <div className={styles.chatArea}>
          {dropped ? <DroppedPanel detail={detail} /> : <DonePanel landed={detail.landed} result={detail.result} />}
        </div>
      }
    >
      {/* A Dropped card shows its spec, or its brief when it never got spec text. */}
      {dropped && detail.spec?.text == null ? (
        detail.brief ? (
          <Panel title="Brief" data-focus="">
            <BriefPanel brief={detail.brief} cardTitle={detail.title} />
          </Panel>
        ) : null
      ) : detail.spec ? (
        <Panel title="Spec" data-focus="">
          <SpecView spec={detail.spec} />
        </Panel>
      ) : null}
      <EarlierWork detail={detail} lane="done" />
    </LaneColumns>
  );
}

/**
 * The card's current lane. Left is where you talk, right is what the lane is about, under the lane bar
 * (docs/specs/2026-11-30-one-rule-for-the-card-page-s-two-columns.md); one focus per lane, in an even split or beside a
 * side column (docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md).
 */
export function LaneView({ live, onMoved }: ViewProps) {
  switch (live.detail.lane) {
    case "ideas":
      return <IdeasView live={live} onMoved={onMoved} />;
    case "refine":
      return <RefineView live={live} onMoved={onMoved} />;
    case "mockup":
      return <MockupView live={live} onMoved={onMoved} />;
    case "spec":
      return <SpecLaneView live={live} onMoved={onMoved} />;
    case "plan":
      return <PlanLaneView live={live} onMoved={onMoved} />;
    case "build":
      return <BuildLaneView live={live} onMoved={onMoved} />;
    case "check":
      return <CheckLaneView live={live} onMoved={onMoved} />;
    case "tryit":
      return <TryItView live={live} onMoved={onMoved} />;
    case "ship":
      return <ShipView live={live} onMoved={onMoved} />;
    case "done":
      return <DoneView detail={live.detail} />;
  }
}

/**
 * What the card's own stub on the coupon track carries: as the badge says it, none for an idea, and done for a landed
 * card.
 */
function stubState(detail: CardDetail): StubState | null {
  if (detail.lane === "ideas") return null;
  if (detail.lane === "done") return detail.dropped ? "dropped" : "done";
  if (detail.paused || detail.state === "paused") return "paused";
  if (detail.state === "working") return "working";
  // The card page doesn't wait for the server: the live way-on line decides, past the hive's asides, and an open
  // question wins over an error line.
  if (detail.pending === null && stoppedBy(wayOnLine(detail.chat))) return "stopped";
  return "needs-you";
}

/**
 * Holds the card's live lane. Looking back at a finished lane takes it off the page, so its text boxes' words are kept
 * for when you come back to the same lane; leaving the card doesn't keep them
 * (docs/changelog/2026-12-23-the-page-keeps-what-you-typed.md).
 */
function LiveLane({ cardId, lane, lookingBack, leftFrom, children }: {
  cardId: string;
  lane: Lane;
  /** The lane you look back at, as the page draws it now. */
  lookingBack: RefObject<Lane | null>;
  /** The card and lane the kept words were for; the page holds it, since this comes and goes. */
  leftFrom: RefObject<string | null>;
  children: ReactNode;
}) {
  const now = useRef(lane);
  now.current = lane;
  // Layout effects: the cleanup runs before the boxes let go of their words, and the start before they take them back.
  useLayoutEffect(() => {
    const under = `/cards/${cardId}|`;
    // The card moved on while you looked back: the words were for a lane that's over.
    if (leftFrom.current !== null && leftFrom.current !== `${cardId}/${now.current}`) dropUnsent(under);
    leftFrom.current = null;
    return () => {
      if (lookingBack.current === null) return;
      saveUnsent(under);
      leftFrom.current = `${cardId}/${now.current}`;
    };
  }, [cardId, lookingBack, leftFrom]);
  return children;
}

export function Card() {
  const { id } = useParams();
  const { live, error, reload, gone } = useCardLive(id);
  const location = useLocation();
  const phone = usePhoneWidth();
  // The question the card's ⋯ opened: Delete card's, Park's, or on a phone Pause's. The band asks one at a time, and while either call runs
  // ⋯ greys both, so the running question stays up (docs/specs/2026-12-03-park-moves-into-the-card-s-menu.md).
  const [asking, setAsking] = useState<"delete" | "park" | "drop" | "pause" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [parking, setParking] = useState(false);
  const [dropping, setDropping] = useState(false);
  const busy = deleting || parking || dropping;
  // Another card in the same page, such as one its Waits for names: an open question was about the card you left.
  const [askedFor, setAskedFor] = useState(id);
  if (askedFor !== id) {
    setAskedFor(id);
    setAsking(null);
    setDeleting(false);
    setParking(false);
    setDropping(false);
  }
  const closeDelete = useCallback(() => setAsking((now) => (now === "delete" ? null : now)), []);
  const closePause = useCallback(() => setAsking((now) => (now === "pause" ? null : now)), []);
  const closePark = useCallback(() => setAsking((now) => (now === "park" ? null : now)), []);
  const closeDrop = useCallback(() => setAsking((now) => (now === "drop" ? null : now)), []);
  const fromForYou = cameFromForYou(location.state);
  const back = useBackToHome(live?.detail.id ?? null, fromForYou, homeOf(location.state));
  // A lane action the server accepted, reported by the component that pressed it. Opened from For you, anything but
  // Stop takes you back there, once the list has caught up (docs/specs/2026-11-28-back-to-for-you-after-a-lane-action.md).
  const laneActionDone = useCallback(
    (actionId: LaneActionId) => {
      if (actionId !== "stop") back();
    },
    [back],
  );
  // What landed cards of the card's size took, read only once it has a size, and again when the size or who gave it changes.
  const [sizeStats, setSizeStats] = useState<SizeStats | null>(null);
  const sized = live?.detail.size?.size ?? null;
  const sizedBy = live?.detail.size?.by ?? null;
  useEffect(() => {
    if (sized === null) return;
    let current = true;
    api.sizes().then((stats) => { if (current) setSizeStats(stats); }, () => {});
    return () => { current = false; };
  }, [sized, sizedBy]);
  const [params] = useSearchParams();
  const asked = params.get("lane");
  const skipped = live ? skippedLanes(live.detail) : [];
  // Anything that isn't a lane the card has finished (its own lane, a later one, a skipped one, Done, a typo, or a lane
  // that stopped being past since the link was made) shows the card's current lane.
  const viewing = live ? (lookBackLanes(live.detail.lane, skipped).find((lane) => lane === asked) ?? null) : null;

  const lookingBack = useRef(viewing);
  lookingBack.current = viewing;
  const leftFrom = useRef<string | null>(null);

  // A phone keeps Pause in ⋯, so the pinned buttons are the ones that move the card (LaneBar.tsx).
  const pause = live && phone ? actionOf(laneActionsFor(live.detail), "pause") : undefined;

  return (
    <div className={styles.page}>
      <Header />
      <main className={styles.main}>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {!live && !error ? <p className={styles.loading}>Loading the card…</p> : null}
        {live ? (
          <>
            <div className={styles.top}>
              <div className={styles.titleGroup}>
                <span className={styles.project} title={live.detail.projectName}>
                  <MarkSlot size="md" className={styles.mark}>
                    <ProjectMark size="md" color={live.detail.projectColor} icon={live.detail.projectIcon} />
                  </MarkSlot>
                  <span className={styles.projectName}>{live.detail.projectName}</span>
                </span>
                <CardTitle
                  className={styles.cardTitle}
                  title={live.detail.title}
                  projectName={live.detail.projectName}
                  branch={live.detail.branch}
                  worktreePath={live.detail.worktreePath}
                />
                <CardSize className={styles.size} detail={live.detail} stats={sizeStats} />
                {/* The coupon track's stub shows the card's state and says its word, so the title carries none. The bar
                    says a queued card's place; looking back at a lane, where Ship's bar isn't drawn, the title does. */}
                {viewing && live.detail.state === "working" && queueLabel(live.detail) ? (
                  <span className={styles.queued}>{queueLabel(live.detail)}</span>
                ) : null}
              </div>
              <div className={styles.endGroup}>
                {/* ⋯ first: it sits on the title's row, above the track, so Tab reaches it in the order you see it. */}
                <CardMenu
                  cardId={live.detail.id}
                  sessionCount={live.detail.sessionCount}
                  onDelete={() => { if (!busy) setAsking("delete"); }}
                  onPark={canPark(live.detail.lane) ? () => { if (!busy) setAsking("park"); } : undefined}
                  onDrop={canDrop(live.detail.lane) && !live.detail.onMain ? () => { if (!busy) setAsking("drop"); } : undefined}
                  onPause={phone && pause ? () => { if (!busy) setAsking("pause"); } : undefined}
                  pauseReason={pause && !pause.enabled ? pause.reason : null}
                  busy={busy}
                />
                <LaneSteps
                  current={live.detail.lane}
                  viewing={viewing}
                  navigable
                  skipped={skipped}
                  linkState={location.state}
                  state={stubState(live.detail)}
                  dim={live.detail.pending !== null && !live.detail.paused}
                />
                <DeleteCard
                  key={`delete:${live.detail.id}`}
                  detail={live.detail} gone={gone} confirming={asking === "delete"} onClose={closeDelete}
                  onRefresh={() => void reload()} onBusy={setDeleting}
                />
                <ParkCard
                  key={`park:${live.detail.id}`}
                  detail={live.detail} open={asking === "park"} onClose={closePark} onBusy={setParking}
                  reload={() => reload()} onParked={back}
                />
                <DropCard
                  key={`drop:${live.detail.id}`}
                  detail={live.detail} open={asking === "drop"} onClose={closeDrop} onBusy={setDropping}
                  reload={() => reload()}
                />
                <LaneActionDoneProvider value={laneActionDone}>
                  <PauseCard detail={live.detail} asked={asking === "pause"} onClose={closePause} onMoved={() => void reload()} />
                </LaneActionDoneProvider>
              </div>
            </div>
            <WaitsLine detail={live.detail} />
            {viewing ? (
              <>
                <p className={styles.lookingBack} role="status">
                  Looking back at {laneName(viewing)}. It&apos;s finished, so nothing here can be changed.{" "}
                  <Link to={{ search: "" }} state={location.state}>
                    Back to {laneName(live.detail.lane)}
                  </Link>
                </p>
                {/* Keyed by lane: Build and Check both fold "Round N", and a fold you opened in one mustn't open in the other. */}
                <PastLaneView key={viewing} detail={live.detail} lane={viewing} />
              </>
            ) : (
              <LaneActionDoneProvider value={laneActionDone}>
                <LiveLane key={live.detail.id} cardId={live.detail.id} lane={live.detail.lane} lookingBack={lookingBack} leftFrom={leftFrom}>
                  <LaneView live={live} onMoved={() => void reload()} />
                </LiveLane>
              </LaneActionDoneProvider>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
