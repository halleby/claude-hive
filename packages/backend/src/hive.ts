// The hive's orchestration: projects, cards and their moves, and every session's turns, from Ideas through Refine,
// Spec, Plan, Build, Check and Try it, with each card's worktree setup (docs/specs/2026-11-26-board-refine-chat.md,
// docs/specs/2026-11-26-spec-lane-review-gate.md, docs/specs/2026-11-26-build-lane-developer.md,
// docs/specs/2026-11-27-check-lane-reviewer.md, docs/specs/2026-11-27-worktree-setup-and-try-it.md,
// docs/specs/2026-11-28-try-it-send-back.md).
// Plain code decides; Claude sessions only do the work (packages/backend/CLAUDE.md, Rules).
import { randomUUID } from "node:crypto";
import {
  appendFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import type {
  BinCardResult, BinEntry, RestoreResult,
  SessionFeed, SessionSummary, RideRole, TranscriptState, CardTokens, CardVisits,
  AmendmentInfo, AnswerBody, BoardResponse, Brief, Bug, CardDetail, CardHistory, CardSummary, CardWaiting, ChatAuthor, ChatItem, CheckRound, ErrorAction,
  AcceptBody, ExplainedIssue, FeedbackBody, FileChange, FileMatches, FileSource, ForYouChat, ForYouItem, ForYouResponse, GoodBody, IdeaDraft, IssueAnswer, IssueJudgment, IssueStatus, Landed, LandBody, Lane,
  LaneActionInput, LaneErrorAction, MockupInfo, MockupRef, MockupVersion, PendingItem, Plan, ProjectAbout, ProjectColor, ProjectIcon, ProjectIdeas, ProjectRemoval, ProjectsResponse,
  ProjectSummary, Question, ReviewBody, RoleInfo, RolesResponse, SendBackPoint, SharedRuleInfo, SetupReport, ShipPlan, SpecInfo, SpecIssue, SpecRetelling, TickMark, TryItRound,
  NewPhasesBody, PhasesResponse, StatsView, TurnStatus, UpdateIdeaBody, UpdateProjectBody, WaitLink, WaitOptions,
  RestartHeld, RestartRunning, CardSize, CardSizeInfo, SizeChange, SizeStats, CardRoute, RouteSkip, SkipLane, BuildReport,
  SeedRun, TesterRound, BriefResult, CardResult, CardResultView, ForYouResult, OwedStep, ResultOutput, ResultStep, StepRecord, StepRun,
  ScratchFiles, StepWhen, WayOut, ClaudeCommand, CommandList, CommandSource, ReadableCards,
} from "@hive/shared";
import {
  CARD_PORTS, FILE_MATCH_LIMIT, LANES, START_OR_CLOSE, canChatAbout, isTalk, isTalking, lanesBefore, limitWords, ordinal, resetWords, skippedLanes,
  imageMarker, imagesAsWords, joinImages, splitImages, hasImages, COMMAND_WITHOUT_IMAGES, commandWord, isHiveWord, refusedCommand, takeFollowUp, HIVE_LIST_COMMAND,
  HIVE_READ_COMMAND, wordCommandsIn,
  deletedWith, startWaitReason, waitingChain, waitProject, waitsLeft, waitsOver, BIN_MS, CARD_SIZES, SIZE_BY_NAME, SIZE_GUIDE, SKIP_LANES, SKIP_LANE_NAME, cardTotals,
  leavesOutLine, pastFiguresText, pastSizesLines, routeSkip, PAUSE_WHILE_LANDING, planWaitMessage, planWaitWords,
  howToVerify, whatYouGet, PROJECT_ICONS, fillSlots, NO_BRIEF, resultOf, goesToPath, nextStep, owedSteps,
  runsAfterLandingReason, landOwedQuestion, LAND_UNTESTED_QUESTION, setupUnfinished, UNCOMMITTED_IN_TRY_IT, STEP_FLAG, TALK_SESSION, PICK_FIRST, versionCount, stoppedBy,
  DROP_KEEP_DAYS, openDifferences,
} from "@hive/shared";
import {
  CHECK_ROUNDS, afterBlocking, canMove, fateOf, laneAfter, laneAfterBuild, laneAfterCheck, laneAfterCheckPasses, laneAfterOwed,
  laneAfterJudging, laneAfterAnswers, laneAfterEmptyPlan, laneAfterLanding, laneAfterPlan, laneAfterSendBack, roundBugs, seederPlan, testerPlan,
  type IssueFate,
} from "./board/moves";
import {
  entryApp, entryOnce, entrySays, entryWhatYouGet, forYouActions, openStart, questionLine, waitsForYou, whatItWants,
} from "./board/forYou";
import { LOOP, chainCards, parkWaitTarget, waitLink, waitLinks, waitPickRefusal } from "./board/waits";
import { setupOrder, setupPlaces } from "./board/setupQueue";
import {
  acceptedResult, buildStepsLines, failingBuildSteps, owedCount, owedOf, readBackSteps, resultView, stepAsks, stepBugs, STEP_ASK_AFTER,
  STEP_WHERE, type StepAskKind,
} from "./board/steps";
import { CardReads, laneName } from "./cards/reads";
import { SpecSummaries } from "./cards/specSummary";
import type { ChatTools } from "./chats";
import { replacedLines, type ReplacedIdea } from "./chats/replaced";
import { chatSummary } from "./chats/summary";
import {
  HiveDb, projectSummary, testerOf, SETUP_RETRY_LANES, SETUP_ROLE, type AmendmentRow, type CardPause,
  type CardRow, type ChatRow,
  type CardWait, type HeldTurnRow, type KeeperJudging,
  type MockupState,
  type PendingRow, type ProjectRow, type QuestionsClosed, type SessionRow, type TurnOrigin, type TurnRow, type VisitRow,
} from "./db";
import { isProjectColor, isProjectIcon, nextProjectColor, nextProjectIcon } from "./db/projectColor";
import type { EventHub } from "./events";
import { classifyFolder, type FolderClass } from "./projects/folders";
import { readAbout } from "./projects/about";
import { prepareFiles, ProjectFiles, searchFiles } from "./projects/files";
import { applyChecklistChange } from "./sessions/checklist";
import { describeHiveTool, type HiveToolName } from "./sessions/hiveTools";
import { buildFeed, newestModel } from "./sessions/feed";
import { SessionPulse } from "./sessions/pulse";
import { tokensView } from "./sessions/tokensView";
import { statsView } from "./stats/statsView";
import { HISTORY_EVENTS, specReadsNeeded, visitHistory, type ParkEvent } from "./history/visits";
import { cardTime, expectedFigures, visitTimes, type CardFigures, type TimeInput } from "./history/time";
import { PLANNED_ROLES, type RoleEntry } from "./sessions/roles";
import type {
  AddPhasesInput, ApiError, CardIdeaInput, ChecklistChange, EditIdeaInput, Effort, HiveTools,
  Role, RunningTurn, SessionRunner, SizeCardInput, ToolDecision, TranscriptReader,
  TrustProbe, TurnOutcome, TurnUsage,
} from "./sessions/types";
import { ImageStore } from "./images/store";
import { readSpec, reviewState, sameSpecText, SpecWatch, specPathFor } from "./spec";
import { reviewNote } from "./spec/reviewNote";
import { MARKED_DONE_SAID, recordLine, verifierSaid } from "./spec/record";
import {
  AMENDMENT_SCHEMA, CHECK_SCHEMA, COMMIT_SCHEMA, DEVELOPER_SCHEMA, findingsMessage, IDEA_DRAFT_SCHEMA, KEEPER_SCHEMA, PHASES_DRAFT_SCHEMA,
  isEmptyCommand, withoutSignoffLine,
  parseAmendmentReport, parseCheckReport, parseCommitReport, parseDeveloperReport, parseKeeperReport, parsePlanReport,
  parseReviewReport, parseSendBackReport, parseSetupReport, PLAN_SCHEMA, REVIEW_SCHEMA, SEND_BACK_SCHEMA, SETUP_SCHEMA,
  SEEDER_SCHEMA, TESTER_SCHEMA, joinBullets, parseSeederReport, parseTesterReport, testersBullets, type SendBackReading, unverified,
  STEP_SCHEMA, VERIFY_SCHEMA, parseStepReport, parseVerifyReport, RANK_SCHEMA, SPEC_SUMMARY_SCHEMA, type ReportedStep,
} from "./spec/reports";
import type {
  BranchRecord, CopyOutcome, LocalFileList, MainBase, MainRecord, MergeResult, PushResult, RepoAt, SquashResult,
} from "./git";
import { isDocFile } from "./git/instructions";
import { MainWrites } from "./git/mainWrites";
import { TestQueue } from "./preview/testQueue";
import {
  fakeApps, openableUrl, portFromUrl, slowStart, stoppedRun, type AppEntry, type AppRunner, type FailedRun,
  type OnceChange, type OnceEntry, type RunResult,
} from "./preview/apps";
import { failureExcerpt } from "./preview/failureExcerpt";
import { cardPorts, fakePorts, type PortService } from "./preview/ports";
import { putBack, removeHeld, retryHeld, setAside } from "./preview/localData";
import type { MockupCamera } from "./preview/mockupShot";
import { BROWSER_REFUSED, BROWSER_TOOLS, browserServer } from "./sessions/sdkRunner";
import type { LandedNotice, LimitNotice } from "./notifications";
import { LimitHold, realSchedule, type Hold, type LiftReason, type Schedule } from "./usage/limitHold";
import { normalizeRule, riderRules, rulesBlock } from "./rulebook/format";
import type { Rulebooks } from "./rulebook";
import type { RestartGate } from "./restart/gate";
import { isWithin, type PhoneLock } from "./phoneLock";
import { LANDED_COUNT, type NextBoard } from "./next/rank";

/** The git service's API (packages/backend/src/git). */
export interface GitService {
  repoAt(dir: string): Promise<RepoAt | null>;
  initEmptyRepo(dir: string): Promise<void>;
  hasBranch(root: string, branch: string): Promise<boolean>;
  ensureWorktreesExcluded(root: string): Promise<void>;
  createCardWorktree(root: string, slug: string, base?: string): Promise<{ worktreePath: string; branch: string }>;
  commitFile(worktree: string, path: string, message: string, opts?: { noVerify?: boolean }): Promise<boolean>;
  /** Takes a path's staged changes out of the index; the files stay as they are. */
  untrack(worktree: string, path: string, message: string): Promise<void>;
  mergeMain(worktree: string, base?: string): Promise<MergeResult>;
  mergeInProgress(worktree: string): Promise<boolean>;
  abortMerge(worktree: string): Promise<void>;
  commitAll(worktree: string, message: string, local?: readonly string[]): Promise<boolean>;
  changedFiles(worktree: string, base?: string, head?: string): Promise<FileChange[]>;
  instructionTest(root: string, commits: readonly string[]): Promise<(path: string) => boolean>;
  listLocalFiles(root: string): Promise<LocalFileList>;
  /** Makes the worktree's `.hive-data/`, git-ignored by its own `.gitignore`; keeps what's there. Its absolute path. */
  ensureDataFolder(worktree: string): Promise<string>;
  /** A fingerprint of every CLAUDE.md and lockfile tracked in the worktree; null when git can't list them. */
  setupInputs(worktree: string): Promise<string | null>;
  copyLocalFiles(root: string, worktree: string, paths: string[]): Promise<CopyOutcome[]>;
  mainBase(root: string, origin?: boolean): Promise<MainBase>;
  /** The base as last fetched, never fetching: for the removal preview's count. */
  knownBase(root: string): Promise<"origin/main" | "main">;
  /** The files git doesn't ignore in a folder; a folder's path ends in "/". Never throws. */
  listFiles(dir: string): Promise<{ path: string; folder: boolean }[]>;
  /** The files committed at a ref of the repo at `root`. Never throws. */
  listTreeFiles(root: string, ref: string): Promise<{ path: string; folder: boolean }[]>;
  hasOrigin(root: string): Promise<boolean>;
  squashTree(root: string, baseRef: string, branch: string): Promise<SquashResult>;
  commitTree(root: string, tree: string, parent: string, message: string): Promise<string>;
  diffStat(root: string, base: string, tree: string): Promise<string>;
  recentMessages(root: string, baseRef: string, count?: number): Promise<string[]>;
  pushMain(root: string, commit: string): Promise<PushResult>;
  unpushedCount(root: string, origin?: boolean): Promise<number>;
  mainCheckout(root: string): Promise<{ path: string; dirty: boolean } | null>;
  isOn(root: string, commit: string, ref: string): Promise<boolean>;
  moveLocalMain(root: string, commit: string): Promise<string>;
  commitsSince(root: string, from: string, to: string): Promise<string[]>;
  worktreeStatus(worktree: string): Promise<string[]>;
  discardChanges(worktree: string): Promise<void>;
  /** Puts the worktree back on the branch at the commit; true when it had moved. */
  restoreBranch(worktree: string, branch: string, commit: string): Promise<boolean>;
  switchWorktree(worktree: string, target: { commit: string } | { branch: string }): Promise<void>;
  putOnBranch(worktree: string, branch: string, squash?: string | null): Promise<void>;
  fileAt(root: string, commit: string, path: string): Promise<string>;
  fileBefore(root: string, branch: string, path: string, before: string): Promise<{ commit: string; at: string; text: string } | null>;
  headCommit(worktree: string): Promise<string>;
  /** The object a revision names (`HEAD:<path>`, `HEAD^{tree}`), or null when it names none. */
  objectAt(worktree: string, rev: string): Promise<string | null>;
  diffFile(worktree: string, commit: string, path: string): Promise<string>;
  changedSince(worktree: string, commit: string, except: string): Promise<string[]>;
  /** The files the branch's own commits changed since a commit, leaving out what a merge brought in by itself. */
  changedByHand(worktree: string, commit: string, base: string, branch: string): Promise<string[] | null>;
  removeCardWorktree(root: string, worktree: string, branch: string): Promise<void>;
  removeWorktree(root: string, worktree: string): Promise<void>;
  /** The folders in `<root>/.claude/worktrees/` that neither git's worktree list nor a `keep` path holds. */
  leftoverWorktreeFolders(root: string, keep: string[]): Promise<string[]>;
  pruneWorktrees(root: string): Promise<void>;
  deleteBranch(root: string, branch: string): Promise<void>;
  cardSlug(title: string, id: string): string;
  /** A done step's line as a checkpoint commit on the card's branch (`git/record.ts`). */
  recordOnBranch(worktree: string, path: string, line: string, title: string, message: string): Promise<BranchRecord>;
  /** A done step's line as one more commit on main, after the landing (`git/record.ts`). */
  recordOnMain(root: string, path: string, line: string, title: string, message: string): Promise<MainRecord>;
}

/** A card id the page chose (`NewCardBody.id`): a UUID, as the hive's own are. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An error whose message is meant for the page, with the HTTP status to send it with. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** A request's `waitsFor`: card ids, each of them once, or undefined when it was left out. Anything else gets 400. */
export function waitIds(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((id) => typeof id !== "string")) {
    throw new HttpError(400, "waitsFor must be a list of card ids.");
  }
  return [...new Set(value as string[])];
}

const RELATIVE_PATH = "Give a full path, starting with / or ~.";
const NETWORK_PATH = "A project can't be on a network share. Give a folder on this computer.";

/**
 * How long Ship lets the setup's tests run on a squash, per run. Beside two other cards' full suites, the hive's own
 * `npm test` passes but takes 1733 to 1767 s on Windows, so 20 minutes failed landings that would have passed. 60
 * minutes is about 2× the worst loaded run (docs/changelog/2026-12-19-backend-tests-beside-two-suites.md).
 */
const LANDING_TEST_LIMIT_MS = 60 * 60_000;

/** How long a landing stands as a notifier's wait: after it, its toast leaves Notification Center. */
const LANDED_NOTICE_MS = 12 * 60 * 60_000;

/** One run_tests call's wait: under five minutes, so the session's prompt cache never goes cold between two calls. */
const TESTS_WAIT_MS = 4.5 * 60_000;

/** A suite a session asked for with run_tests. */
interface SuiteOfSession {
  abort: AbortController;
  waiting: boolean;
  done: Promise<RunResult>;
}

/** The line a landing that Stop ended writes, with Retry and Back to Build (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md). */
const LANDING_STOPPED = "Landing was stopped. Nothing reached main.";

/** `addable` is false for a bare repo or a common git dir named in place of a checkout: adding it would be refused. */
const insideRepo = (path: string, repo: string, addable = true) =>
  addable
    ? `${path} is inside the git repo ${repo}. Add ${repo} itself, or pick a folder outside it.`
    : `${path} is inside the git repo ${repo}. Pick a folder outside it.`;

/** What the page is told for a folder that can't be a project (docs/specs/2026-11-28-folder-autocomplete-and-git-init-when-ad.md). */
function refusal(where: Extract<FolderClass, { kind: "file" | "worktree" | "inside-repo" | "git-data" | "has-files" }>): string {
  switch (where.kind) {
    case "file":
      return `${where.path} is a file, not a folder.`;
    case "worktree":
      return where.addable
        ? `${where.path} is a worktree of the git repo ${where.repo}. Add ${where.repo} itself.`
        : `${where.path} is a worktree of the git repo ${where.repo}.`;
    case "inside-repo":
      return insideRepo(where.path, where.repo);
    case "git-data":
      return `${where.path} is inside git's own data, not a work tree.`;
    case "has-files":
      return `${where.path} isn't a git repo and has files in it. The hive runs git init only in an empty folder: commit it as a repo yourself, or pick an empty folder.`;
  }
}

/** Runs a step that only touches the disk and git, and sends its failure to the page as a 400 with the OS's or git's reason. */
async function failingAs400<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, (error as Error).message);
  }
}

export interface HiveDeps {
  db: HiveDb;
  hub: EventHub;
  git: GitService;
  /** Each project's one place in line for a write to main, shared with the rulebook's Save. Its own without it. */
  mainWrites?: MainWrites;
  /** The one place in line for full test suites. Its own without it. */
  testQueue?: TestQueue;
  /** How long one run_tests call waits before it says where the run stands. 4.5 minutes unless a test says otherwise. */
  testsWaitMs?: number;
  runner: SessionRunner;
  probe: TrustProbe;
  /** Loads a role by name, e.g. "product-owner". */
  role: (name: string) => Role;
  /** Every file in roles/, read now, for the Role prompts page. server.ts passes the real one; without it, there are none. */
  listRoles?: () => RoleEntry[];
  /**
   * The files in roles/shared/, read now, for the Role prompts page (docs/specs/2026-12-03-review-the-role-instructions.md).
   * server.ts passes the real one; without it, the page gets no shared list.
   */
  listShared?: () => SharedRuleInfo[];
  /** The folder with the spec format's `format.md` and `review.md` (~/.claude/skills/spec-format). */
  specFormatDir: string;
  /** Today's date as YYYY-MM-DD, for spec file names. */
  today?: () => string;
  /** Each card's ports. server.ts passes the real one; without it, blocks are handed out without checking the machine. */
  ports?: PortService;
  /**
   * How long a setup or a seeder turn may run before it's stopped. Twenty minutes for a setup and ten for the seeder,
   * unless a test says otherwise.
   */
  setupLimitMs?: number;
  /** Runs the card's app in Try it. server.ts passes the real one; without it, every app runs at once on paper. */
  apps?: AppRunner;
  /**
   * The project chats (chats/index.ts): told when a card is made from one so the chat gets its note, told how its
   * Add & start went so the chat's form follows, and asked to delete a removed project's chats, which stops their turns
   * and tells the page.
   */
  chats?: {
    ideaMade(chatId: string, title: string, cardId: string, started?: boolean): void;
    /** The card entered Refine: a chat form waiting to start it closes (docs/specs/2026-11-30-add-start-in-new-idea.md). */
    ideaStarted(chatId: string, cardId: string): void;
    /** Add & start's start failed: the chat form waiting on the card says why. */
    ideaStartFailed(chatId: string, cardId: string, reason: string): void;
    /** Make it phases added phase `n` of `of`: the chat gets a note, which links to the card. */
    phaseMade(chatId: string, n: number, of: number, title: string, cardId: string, started: boolean): void;
    delete(chatId: string): void;
    /** What the chat's scratch folder holds, for the count of what a removed project takes with it. */
    files?(chatId: string): ScratchFiles;
    /** Whether the chat is on its way out: Home lists nothing of it. */
    isDeleting(chatId: string): boolean;
    /** The chat started or changed one of its ideas: it gets a note, which links to the card. */
    ideaNote(chatId: string, said: string, title: string, cardId: string, replaced?: ReplacedIdea): void;
  };
  log?: (message: string) => void;
  /** The folder `~` means when adding a project. The user's home unless a test says otherwise. */
  home?: string;
  /** Reads the card's Claude Code transcripts for its Sessions page. server.ts passes the real one; without it, none is found. */
  transcripts?: TranscriptReader;
  /** The shortest gap between two `session.updated` events for one session while it works. A second unless a test says otherwise. */
  sessionUpdateMs?: number;
  /**
   * How long `session.updated` waits after a message, so Claude Code has written it to the transcript file before the
   * page reads it. Half a second unless a test says otherwise.
   */
  sessionSettleMs?: number;
  /**
   * The limit hold (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md): server.ts passes the one the usage
   * service shares; without it, the hive keeps its own on the same database.
   */
  limit?: LimitHold;
  /** Runs `fn` after `ms`, for an API failure's retries; returns its cancel. setTimeout unless a test says otherwise. */
  timer?: Schedule;
  /**
   * Each project's rulebook, as last read from its base (docs/specs/2026-11-30-project-rulebook-with-rules-per-role.md):
   * server.ts passes the real one; without it, no project has a rulebook and every session gets what it got before.
   */
  rulebooks?: Pick<Rulebooks, "get" | "refresh" | "forget">;
  /**
   * The restart's gate (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md): while it's up, every turn
   * that would start is held, and the work in flight is counted. Without it, nothing is ever held.
   */
  gate?: RestartGate;
  /**
   * Who holds the phone (docs/changelog/2026-12-25-the-card-that-holds-the-phone.md): server.ts passes the real one;
   * without it, no card ever does.
   */
  phoneLock?: PhoneLock;
  /**
   * The hive's data folder, beside hive.db: the tester's set-aside copies of a card's local data live in its
   * `set-aside/<card>/` (docs/specs/2026-12-02-tester-in-check-for-web-apps.md). server.ts passes it; without it, a
   * temporary folder is made on first use, so tests never touch ~/.claude-hive.
   */
  dataDir?: string;
  /** Takes the picture History keeps of a mockup you said Good to. Without it, none is taken. */
  camera?: MockupCamera;
  /** The hive's own address, for the mockup links in the tester's message. server.ts passes it. */
  hiveUrl?: string;
  /**
   * Pasted images (docs/changelog/2026-12-23-pasted-images.md): server.ts passes the one the runner and the chats share;
   * without it, a store in the hive's data folder is made on first use.
   */
  images?: ImageStore;
  /**
   * Claude Code's command list for a folder, read without a turn (docs/changelog/2026-12-23-command-list-with-slash.md):
   * server.ts passes `SdkCommandLists`; without it, every folder has none.
   */
  commands?: { list(dir: string): Promise<ClaudeCommand[]> };
  /**
   * How long Park waits for the turns it stopped to end before it commits the checkpoint anyway. Thirty seconds unless a
   * test says otherwise (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md, Open questions).
   */
  parkWaitMs?: number;
  /** How long Pause waits for the turns it stopped to end before it answers. Thirty seconds unless a test says otherwise. */
  pauseWaitMs?: number;
  /** How long a deleted card stays in the bin: an hour (`BIN_MS`) unless a test says otherwise. */
  binMs?: number;
  /** Park's retries of a held worktree removal: 10 tries over 5 s unless a test says otherwise. */
  parkRemoveRetry?: { tries: number; overMs: number };
}

/** Why held turns carry on: the hive restarted, you cancelled the restart, or the update's checks failed. */
export type HeldWhy = "restart" | "cancel" | "failed";

const HELD_LEAD: Record<HeldWhy, string> = {
  restart: "The hive restarted",
  cancel: "The restart was cancelled",
  failed: "The update didn't pass its checks",
};

/** The role whose session a lane talks to. */
const LANE_ROLE: Partial<Record<Lane, string>> = {
  refine: "product-owner",
  mockup: "designer",
  spec: "spec-writer",
  plan: "planner",
  build: "developer",
  check: "reviewer",
};
/** The blind spec reviewer of the review gate; Check's reviewer is LANE_ROLE.check. */
const SPEC_REVIEWER = "spec-reviewer";
/** The worktree's setup session: in the background, its sessions are filed under Refine, where the worktree is made. */
const SETUP = SETUP_ROLE;
/** The one-off session that writes a landing's commit message, in Ship. */
const COMMITTER = "committer";
/**
 * Check's tester: a new session each round, after the reviewer, that checks the spec's How-to-verify bullets in a
 * headless browser on the card's app (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
 */
const TESTER = "tester";
/**
 * The seeder: puts test data in the card's app once per start, before Check's tester or as the card first enters Try
 * it (docs/specs/2026-12-03-test-data-for-try-it.md, docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md).
 */
const SEEDER = "seeder";
/**
 * The spec keeper: not a session of its own, but turns in the spec writer's session after sign-off. Its role file only
 * holds the instructions sent at the top of each keeper message (docs/specs/2026-11-28-spec-keeper.md, Key decisions).
 */
const SPEC_KEEPER = "spec-keeper";
/**
 * Two more sets of instructions that ride in the spec writer's session, as the keeper's do
 * (docs/specs/2026-11-28-try-it-send-back.md): the feedback reader reads your Send back and says where each point goes;
 * the spec amender makes an amendment and says whether it needs the blind review.
 */
const FEEDBACK_READER = "feedback-reader";
const SPEC_AMENDER = "spec-amender";
/**
 * Run the step: a turn in the developer's own session after your yes, with the step runner's text at the top of its
 * message; and the verifier, a new read-only one-off session for each read-back, in the card's lane
 * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Lane actions, turns and roles).
 */
const STEP_RUNNER = "step-runner";
const VERIFIER = "verifier";
/** How the verifier's error line starts: Retry on it starts a new verifier. */
const VERIFIER_LINE = "The verifier couldn't read it back";
/**
 * How the line starts when a done step's line couldn't go into the repo: Retry on it writes the stored line again
 * (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md, A record that fails).
 */
const RECORD_LINE = "The hive couldn't record";
const CHAT_LANES: Lane[] = ["refine", "mockup", "spec"];

/**
 * What Back to Spec from a plan's wait asks of the spec writer, with or without an amendment open
 * (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, Back to Spec and Retry).
 */
const WAIT_ASK =
  "The person sent the card back to Spec instead of parking it. Change the spec so this card no longer needs that code, " +
  "and say briefly what you changed. Don't only restate that it has to wait.";

/** The options of a spec keeper question in Try it, and on a blocked build; the keeper's choice goes first. */
const KEEP_AS_BUILT = "Keep it as built";
const CHANGE_THE_CODE = "Change the code";
const CHANGE_THE_SPEC = "Change the spec";
const KEEP_THE_SPEC = "Keep the spec";
/**
 * A spec keeper change that took a yes away from a step comes to you as a spec issue in this section, through the
 * keeper's question path (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
 */
const RESULT_WHERE = "The result";
const KEEP_THE_YES = "Keep the yes (Recommended)";
const DROP_THE_YES = "Drop the yes";
/**
 * The other two spec changes to a step that come to you the same way: one that ran after the landing now runs in Build,
 * or a new one does (docs/changelog/2026-12-23-new-build-steps-ask-you.md).
 */
const KEEP_AFTER_LANDING = "Keep it after the landing (Recommended)";
const WAIT_FOR_MY_YES = "Wait for my yes (Recommended)";
const LET_IT_RUN_IN_BUILD = "Let it run in Build";
/** The issue's words for each kind, by the step's name; the question and the keeper's answers turn read the kind back. */
const STEP_ASK_WORDS: Record<StepAskKind, (name: string) => string> = {
  "yes-dropped": (name) => `The spec keeper changed “${name}” so it no longer waits for your yes.`,
  "into-build": (name) => `The spec keeper changed “${name}” to run in Build, before the landing you signed off.`,
  "new-in-build": (name) => `The spec keeper added “${name}”, a step outside the repo that runs in Build without your yes.`,
};
/** The kind an issue in `RESULT_WHERE` was raised for, from its words. */
const stepAskKind = (problem: string): StepAskKind =>
  problem.endsWith("before the landing you signed off.") ? "into-build"
    : problem.endsWith("runs in Build without your yes.") ? "new-in-build" : "yes-dropped";
/** Each kind's two answers, the safe one first, and what the keeper writes back for it. */
const STEP_ASK_ANSWERS: Record<StepAskKind, { keep: string; keepSays: string; drop: string; write: string }> = {
  "yes-dropped": {
    keep: KEEP_THE_YES,
    keepSays: "The spec keeper puts “Waits for your yes.” back on the step. It runs only when you press Run the step.",
    drop: DROP_THE_YES,
    write: "The person chose to keep the yes: put the flag line `Waits for your yes.` back on this step in the spec's " +
      "`## The result`.",
  },
  "into-build": {
    keep: KEEP_AFTER_LANDING,
    keepSays: "The spec keeper puts “Runs after the landing.” back on the step. It runs in Ship, when you press Run the step.",
    drop: LET_IT_RUN_IN_BUILD,
    write: "The person chose to keep this step after the landing: put the flag line `Runs after the landing.` back on it " +
      "in the spec's `## The result`.",
  },
  "new-in-build": {
    keep: WAIT_FOR_MY_YES,
    keepSays: "The spec keeper changes the step to “Waits for your yes.”. It runs only when you press Run the step.",
    drop: LET_IT_RUN_IN_BUILD,
    write: "The person wants to say yes to this step first: change its flag line to `Waits for your yes.` in the spec's " +
      "`## The result`.",
  },
};
/** What accepting a step's change does, from the spec as it reads now: your yes covers this and nothing later. */
const stepAcceptSays = (now: ResultStep | null): string =>
  now === null ? "The step goes: the card no longer does it."
    : now.when === "build" ? "The developer runs the step in Build, before the landing, with no press of yours."
    : now.when === "after" ? "The step no longer waits for your yes. It runs after the landing, when you press Run the step."
    : "The step waits for your yes.";
/**
 * A `build` step that failed in a second Check round comes to you as a spec issue whose `where` starts with
 * `STEP_WHERE`, through the keeper's question path, with these four options and none recommended
 * (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The question).
 */
const MARK_IT_DONE = "Mark it done";
const RUN_AFTER_LANDING = "Run it after the landing";
const RUN_AGAIN_IN_BUILD = "Run it again in Build";
const BACK_TO_SPEC_ANSWER = "Back to Spec";
/** The start of a step issue's `problem`; what the reviewer found follows it. */
const STEP_ASK_PROBLEM = "It failed in Check twice: ";

/** What a role's sessions get beyond its file. */
export interface RoleTurn {
  /** Files from the spec format's folder, appended after the role's instructions. */
  specFormat?: string[];
  /** The fixed-format report each turn must end with (`outputFormat`). */
  report?: Record<string, unknown>;
  /** The hive's own tools its sessions are offered. */
  tools?: HiveToolName[];
  /**
   * Claude Code's own task-list tools (`TaskCreate`, `TaskUpdate`, …), which an SDK session doesn't get unless they're
   * switched on (docs/specs/2026-11-28-build-lane-checklist.md).
   */
  taskTools?: boolean;
  /**
   * The role whose session carries this one's text, at the top of its message, rather than a session of its own
   * (docs/specs/2026-12-03-review-the-role-instructions.md). The Role prompts page says so.
   */
  ridesIn?: string;
  /**
   * A headless browser of its own, the `browser` MCP server (Playwright), and none of your MCP servers
   * (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, The browser).
   */
  browser?: boolean;
}

/** What reads the project's cards (cards/reads.ts), in a project chat and in the sessions of six card roles. */
const CARD_READS = ["list_cards", "read_card"] as const;

/**
 * Whether a card's turn is offered add_idea and add_phases: a talk lane's own session, in that lane, and neither the spec
 * keeper's turn nor an amendment's (docs/changelog/2026-12-31-card-sessions-add-ideas.md).
 */
export const ideasOffered = (card: Pick<CardRow, "lane" | "judging" | "amendment">, session: Pick<SessionRow, "lane">): boolean =>
  (card.lane === "refine" || card.lane === "mockup" || card.lane === "spec") && session.lane === card.lane &&
  !card.judging && !card.amendment;

/** The last line the hive puts on an idea a card's session added, so the idea's product owner reads that card. */
export const originLine = (card: Pick<CardRow, "id" | "title">): string =>
  `Came up while shaping “${card.title}”: /hive:read ${card.id}.`;

/** An idea's stored text without the origin line, to compare with what a session asks for. */
export const withoutOriginLine = (text: string): string =>
  text.trim().replace(/\n*Came up while shaping “[^\n]*”: \/hive:read \S+\.$/, "").trim();

/**
 * The one table of what each role gets beyond its file. turnOptions(), startTurn(), the committer's turn and the Role
 * prompts page all read it, so the page can't drift from what sessions get
 * (docs/specs/2026-11-27-role-prompts-page.md, Key decisions).
 */
export const ROLE_TURNS: Record<string, RoleTurn> = {
  // The six roles your words reach list and read the project's cards; the spec keeper, feedback reader and amender get
  // both through the spec writer's session (docs/changelog/2026-12-24-hive-list-and-hive-read.md).
  // The three talk roles also add ideas, in a card's variant of the tools, on the turns ideasOffered allows
  // (docs/changelog/2026-12-31-card-sessions-add-ideas.md).
  "product-owner": { tools: ["write_brief", "size_card", "set_status", ...CARD_READS, "add_idea", "add_phases"] },
  designer: { tools: ["set_mockup", "set_status", ...CARD_READS, "add_idea", "add_phases"] },
  setup: { report: SETUP_SCHEMA, tools: ["copy_local_files"] },
  "spec-writer": { specFormat: ["format.md"], tools: ["set_status", ...CARD_READS, "add_idea", "add_phases"] },
  "spec-keeper": { report: KEEPER_SCHEMA, ridesIn: "spec-writer" },
  "feedback-reader": { report: SEND_BACK_SCHEMA, ridesIn: "spec-writer" },
  "spec-amender": { report: AMENDMENT_SCHEMA, ridesIn: "spec-writer" },
  "spec-reviewer": { report: REVIEW_SCHEMA },
  planner: { specFormat: ["format.md"], report: PLAN_SCHEMA, tools: [...CARD_READS] },
  developer: { report: DEVELOPER_SCHEMA, taskTools: true, tools: ["run_tests", ...CARD_READS] },
  // Run the step: a turn in the developer's session after your yes, and the read-only verifier that reads it back
  // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Lane actions, turns and roles).
  "step-runner": { report: STEP_SCHEMA, ridesIn: "developer" },
  verifier: { report: VERIFY_SCHEMA },
  reviewer: { report: CHECK_SCHEMA, tools: ["run_tests", ...CARD_READS] },
  tester: { report: TESTER_SCHEMA, browser: true },
  seeder: { report: SEEDER_SCHEMA },
  committer: { report: COMMIT_SCHEMA },
  // A project chat's own tool, which ProjectChats binds to the chat on every turn, draft turns too
  // (docs/specs/2026-12-08-project-chat-adds-ideas-when-you-ask.md). Card sessions never run as project-chat.
  "project-chat": { tools: [...CARD_READS, "add_idea", "add_phases", "start_idea", "edit_idea"] },
  // Ride in a project chat's session, at the top of each draft message (chats/index.ts).
  "idea-draft": { report: IDEA_DRAFT_SCHEMA, ridesIn: "project-chat" },
  "phases-draft": { report: PHASES_DRAFT_SCHEMA, ridesIn: "project-chat" },
  // Next's one-off ranker, with no card and no lane (next/index.ts, docs/changelog/2026-12-12-up-next.md).
  ranker: { report: RANK_SCHEMA },
  // read_card's one-off summary of a long spec (cards/specSummary.ts).
  "spec-summarizer": { report: SPEC_SUMMARY_SCHEMA },
};

const AUTHOR: Record<string, ChatAuthor> = {
  "product-owner": "product-owner",
  designer: "designer",
  "spec-writer": "spec-writer",
  planner: "planner",
  developer: "developer",
  reviewer: "reviewer",
  tester: "tester",
  seeder: "seeder",
  verifier: "verifier",
};

/**
 * The card's size in one line, "The card is small, by the product owner: <reason>", for the planner, the designer, the
 * spec writer, the developer and the reviewer; null on a card with no size, which gets no line
 * (docs/specs/2026-12-03-review-the-role-instructions.md, Messages and report schemas).
 */
function sizeLine(card: Pick<CardRow, "size">): string | null {
  return card.size ? `The card is ${card.size.size}, by ${SIZE_BY_NAME[card.size.by]}: ${card.size.reason}` : null;
}

/** The size line and a blank line after it, or nothing on a card with no size. */
const sizeLines = (card: Pick<CardRow, "size">): string[] => {
  const line = sizeLine(card);
  return line ? [line, ""] : [];
};

/**
 * The product owner's first message. A card made from a project chat carries its copy of that chat in Ideas, and the
 * product owner reads it first (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md, Into Refine).
 */
function refineFirstMessage(
  projectName: string, title: string, idea: string, chat: ChatItem[] = [], earlier: EarlierCard[] = [],
  pastSizes: string = pastSizesLines({ sizes: [] }),
): string {
  const lines = chat
    .filter((c): c is Extract<ChatItem, { kind: "message" }> => c.kind === "message" && c.from !== "hive")
    .map((c) => `${c.from === "you" ? "you" : "claude"}: ${c.text}`);
  const fromChat = lines.length
    ? [
        "Before it was a card, this idea came out of a chat with the project. Read it first, and don't ask again what it " +
          "already settles. The chat may cover other ideas too: this card is only the title and idea above, and the " +
          "rest is background.",
        "",
        lines.join("\n\n"),
        "",
      ]
    : [];
  const words = wordCommandsIn(idea);
  const readFirst = [
    ...(words.has(HIVE_LIST_COMMAND)
      ? [
          "The idea's text has /hive:list in it: the person asks you to list the project's cards with list_cards. Do " +
            "that before you write the brief.",
          "",
        ]
      : []),
    ...(words.has(HIVE_READ_COMMAND)
      ? [
          "The idea's text has /hive:read in it: the person asks you to read each card named after a /hive:read with " +
            "read_card, by its id or, when it's named in words, after finding it with list_cards. Do that before you " +
            "write the brief.",
          "",
        ]
      : []),
  ];
  return [
    `A new idea for the project ${projectName}:`,
    "",
    `Title: ${title}`,
    "",
    `The idea: ${idea}`,
    "",
    ...readFirst,
    ...fromChat,
    ...earlier.flatMap(earlierParagraph),
    ...sizeParagraph(pastSizes),
    "Read what the idea touches in the repo, then open with a draft brief through write_brief, and ask what you need " +
      "to know with AskUserQuestion.",
  ].join("\n");
}

/**
 * The size guide and what past cards of each size took, for the product owner's first message
 * (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, The five sizes).
 */
function sizeParagraph(pastSizes: string): string[] {
  return [
    "Before your first set_status ready, size the card and recommend its route with size_card. The sizes:",
    "",
    SIZE_GUIDE,
    "",
    "What past cards of each size took, from Refine to Done (the time, and the tokens):",
    "",
    pastSizes,
    "",
  ];
}

/** A card an idea waited for, as the product owner reads it: its title, its spec's path and your Try it feedback. */
export interface EarlierCard {
  title: string;
  specPath: string | null;
  /** Your Try it feedback on it, oldest first; empty when you accepted it without any. */
  feedback: string[];
  /** For a card of another project: that project, and the commit the card landed as there, when the hive stored it. */
  elsewhere?: { project: string; path: string; commit: string | null };
}

/**
 * Where the product owner reads an earlier card's spec. Another project's isn't in its worktree: the landed commit has
 * it whatever state that repo's checkout is in, and without a stored landing the file's full path has to do
 * (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, The product owner's first message).
 */
function earlierSpec({ specPath, elsewhere }: EarlierCard): string {
  if (!elsewhere) return specPath ? ` Its spec is at ${specPath} in your worktree, which was branched from that main.` : "";
  const read = !specPath ? ""
    : elsewhere.commit
      ? ` Read its spec with \`git -C "${elsewhere.path}" show ${elsewhere.commit}:${specPath}\`.`
      : ` Its spec is at ${join(elsewhere.path, specPath)}.`;
  return `${read} That's another repo: don't change anything in it.`;
}

/**
 * What the product owner reads of a card the idea waited for, now on main: one paragraph for each
 * (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, The product owner reads the earlier card).
 */
function earlierParagraph(earlier: EarlierCard): string[] {
  const main = earlier.elsewhere
    ? `, a card of the project ${earlier.elsewhere.project}, which is now on main there.`
    : ", which is now on main.";
  return [
    `This idea waited for “${earlier.title}”${main}${earlierSpec(earlier)} What the person said trying it in Try it, ` +
      "oldest first:",
    earlier.feedback.length ? list(earlier.feedback) : "(You accepted it without feedback.)",
    "Read them before you write the brief: what the person learned trying it may change this idea.",
    "",
  ];
}

const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "- (none)");

/** How long a set_status `waitingFor` may be: it's one line on Home and in the lane bar. */
export const STATUS_WORDS_MAX = 120;

/** How long a mockup version's name may be: one row of the version list on the card page and Home. */
const MOCKUP_VERSION_NAME_MAX = 60;

/** A mockup version's subfolder name: safe as the pick route's `:v` (docs/specs/2026-12-16-mockup-versions-to-compare-side-by-side.md). */
const MOCKUP_VERSION_FOLDER = /^[a-z0-9][a-z0-9-]*$/;

/** How long a size's or a route's reason may be: one line, on the chip's hover card and at the top of the brief. */
export const SIZE_REASON_MAX = 160;

/** What every developer message says on a card whose route leaves out Plan. */
export const NO_PLAN = "The card's route leaves out Plan, so there's no plan: build from the spec and its " +
  "Implementation strategy, and write the tests the change needs.";

/**
 * size_card's `skip`, checked: each lane once, the last entry winning, in board order, each reason cut to one line.
 * A refusal's words when an entry names no known lane or has an empty reason. Missing reads as none.
 */
function recommendedSkip(raw: unknown): RouteSkip[] | string {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return "Not recorded: skip must be a list of lanes, each with a reason.";
  const reasons = new Map<SkipLane, string>();
  for (const entry of raw as { lane?: unknown; reason?: unknown }[]) {
    const lane = entry?.lane as SkipLane;
    if (!SKIP_LANES.includes(lane)) return "Not recorded: a lane in skip must be plan, check or tryit.";
    const reason = typeof entry.reason === "string" ? oneLine(entry.reason, SIZE_REASON_MAX) : "";
    if (!reason) return `Not recorded: give a reason for leaving out ${SKIP_LANE_NAME[lane]}, in one line.`;
    reasons.set(lane, reason);
  }
  return SKIP_LANES.filter((lane) => reasons.has(lane)).map((lane) => ({ lane, reason: reasons.get(lane)! }));
}

/**
 * The route size_card stores (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Sizing in Refine). The
 * first time, the card leaves out what's recommended. Later, only a lane whose recommendation changed follows it, and
 * only when you haven't flipped its switch yourself. A route stored before Amendment 1 counts as a first time.
 */
export function routeAfterSizing(
  previous: CardRoute | null, next: { route: "mockup" | "spec"; reason: string; recommended: RouteSkip[] },
): CardRoute {
  const lanes = next.recommended.map((r) => r.lane);
  // A route with no recommendation but switches you set yourself (one stored before Amendment 1, then changed in
  // Refine) keeps them: only the lanes you never touched follow the new recommendation.
  const flipped = previous?.flipped ?? [];
  if (!previous?.recommended && flipped.length === 0) return { ...next, skip: lanes, flipped: [] };
  const before = (previous?.recommended ?? []).map((r) => r.lane);
  const current = routeSkip(previous);
  const skip = SKIP_LANES.filter((lane) =>
    before.includes(lane) !== lanes.includes(lane) && !flipped.includes(lane) ? lanes.includes(lane) : current.includes(lane));
  return { ...next, skip, flipped };
}

/** Text on one line, cut to `max` characters with an ellipsis; empty when there's nothing but space. */
export function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  // By code point, so an emoji at the cut isn't split into half a surrogate pair.
  const chars = Array.from(flat);
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : flat;
}

function briefText(brief: Brief | null): string {
  if (!brief) return "(The product owner wrote no brief.)";
  return [
    `Title: ${brief.title}`,
    `Problem: ${brief.problem}`,
    `Who it's for: ${brief.whoItsFor}`,
    "What done looks like:",
    list(brief.whatDoneLooksLike),
    "Out of scope:",
    list(brief.outOfScope),
    "Open points:",
    list(brief.openPoints),
    ...briefResultLines(brief.result ?? null),
  ].join("\n");
}

/** What each `when` says in the brief and in Build's list, as BriefPanel shows it. */
const WHEN_WORDS: Record<StepWhen, string> = {
  yes: "Waits for your yes",
  build: "Runs in Build",
  after: "Runs after the landing",
};

/** The brief's result, for later roles; nothing for a brief stored before it. */
function briefResultLines(result: BriefResult | null): string[] {
  if (!result) return [];
  const steps = result.steps.length === 0
    ? ["- none"]
    : result.steps.map((s, i) => `${i + 1}. ${s.name} (${WHEN_WORDS[s.when]})`);
  return ["The result:", `- What: ${result.what}`, `- Goes to: ${result.goesTo}`, "Steps outside the repo:", ...steps];
}

/** The plan as text, for the developer's message. */
function planText(plan: Plan | null): string {
  if (!plan) return "(The card has no plan.)";
  const steps = plan.steps.length === 0
    // An amendment's empty plan, which reaches the developer only for your feedback or held fixes.
    ? ["(None: nothing in the amended spec is left to build.)"]
    : plan.steps.map((s, i) =>
      [`${i + 1}. ${s.title} [chunk: ${s.chunk}]`, s.detail ? `   ${s.detail}` : "", `   Checked by: ${s.check}`]
        .filter(Boolean)
        .join("\n"));
  const chunks = plan.chunks.map((c) => `- ${c.name} (${c.model}): ${c.owns.join(", ") || "(no files listed)"}`);
  return ["Steps:", ...steps, "", "Chunks:", ...chunks, "", "Tests:", list(plan.tests)].join("\n");
}

/** Bugs as a list, for the developer's and the next reviewer's messages. */
const bugList = (bugs: Bug[]) => list(bugs.map((b) => `${b.where}: ${b.problem}`));

/**
 * Check's small bugs riding along on a trip back to Build, for the developer's message
 * (docs/changelog/2026-12-05-check-tester-test-data-and-park.md); nothing when there are none.
 */
function smallBugsLines(round: number, small: Bug[]): string[] {
  if (small.length === 0) return [];
  return [
    "",
    `Check round ${round}'s reviewer also noted these small bugs. They didn't send the card back on their own; ` +
      "fix them on this trip too:",
    bugList(small),
  ];
}
const issueList = (issues: SpecIssue[]) => list(issues.map((i) => `${i.where}: ${i.problem}`));

/** Said wherever `keeperFixList` reaches the developer, so a keeper's fix or the option you picked is followed. */
const FOLLOW_THE_FIX = "Where an issue gives the keeper's fix or the option the person picked, make that change and no other.";

/**
 * Spec issues going to the developer as code changes, and to Check's next reviewer to verify: what's wrong, what was
 * built, why, and what to change. That's your own words; otherwise a `code-wrong` verdict's recommendation, and for
 * a Change the code answer, the option's text as you read it. Without them, an issue where the spec contradicts itself
 * could be fixed the other way round from what you picked (docs/changelog/2026-12-01-change-the-code-says-which-change.md).
 */
function keeperFixList(issues: SpecIssue[]): string {
  return issues.map((i) => {
    const j = i.judgment;
    const picked = i.answer?.choice === "change" && !i.answer.words ? j?.plain?.codeChanges.trim() : undefined;
    // A step that failed in Check twice was never the keeper's to judge: Run it again in Build asks for one more run
    // (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, Your answers).
    if (i.where.startsWith(STEP_WHERE)) {
      return [
        `- ${i.where}: ${i.problem}`,
        `  Built: ${i.guess}`,
        i.answer?.words ? `  The person said: ${i.answer.words}` : "  The person asks you to run this step again.",
      ].join("\n");
    }
    // A step you let run in Build: the numbered list of steps says what to do with it.
    if (i.where === RESULT_WHERE) return `- ${i.where}: ${i.problem}\n  The person said yes to that. Do what the list of steps says for it.`;
    return [
      `- ${i.where}: ${i.problem}`,
      `  Built: ${i.guess}`,
      ...(j ? [`  The spec keeper: ${j.reason}`] : []),
      // A spec-wrong verdict's recommendation keeps the code, so only a code-wrong one is a fix; your words win over it.
      // A severe one's is a way out (redesign, rethink, narrow, drop), not a change to make in the code.
      ...(j?.verdict === "code-wrong" && j.level !== "severe" && j.recommendation.trim() && !i.answer?.words
        ? [`  The spec keeper's fix: ${j.recommendation}`] : []),
      ...(i.answer?.words ? [`  The person said: ${i.answer.words}`]
        : i.answer?.choice === "change"
          ? [`  The person chose to change the code.${picked ? ` The option they picked said: "${picked}"` : ""}`]
          : []),
    ].join("\n");
  }).join("\n");
}

const portRange = (first: number) => `${first}–${first + CARD_PORTS - 1}`;

/**
 * The card's ports and how to run things in its worktree, for the developer's and the reviewer's messages: the ports
 * always, so nothing runs on the project's defaults beside the person's own copy, and the setup's commands once done.
 */
function runningText(card: CardRow): string | null {
  if (card.port === null) return null;
  const lines = [
    `Running things in this worktree: use only the card's ports, ${portRange(card.port)}, so nothing clashes with the ` +
      "person's own copy of the app.",
  ];
  const s = card.setup;
  if (s?.status === "done") {
    for (const c of s.start) lines.push(`- Start ${c.what}: \`${c.command}\`${c.url ? ` (${openableUrl(c.url)})` : ""}`);
    if (s.test) lines.push(`- Tests: ${s.test}`);
    if (!isEmptyCommand(s.test)) lines.push("- The whole suite: call the run_tests tool, and run only single test files yourself.");
    if (s.shared.length) lines.push(`- Still shared with the person's checkout: ${s.shared.join("; ")}`);
  }
  return lines.join("\n");
}

const withRunning = (card: CardRow, parts: string[]) => {
  const running = runningText(card);
  return running ? [...parts, "", running] : parts;
};

const noSetup = (): SetupReport => ({
  status: "running", reason: null, copied: [], leftOut: [], installed: "", start: [], test: "", shared: [], notes: "",
});

/**
 * How long a worktree setup may run before the hive stops it, and how long the seeder may: they had one limit until
 * docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md. `HiveDeps.setupLimitMs` overrides both in tests.
 */
const SETUP_LIMIT_MS = 20 * 60_000;
const SEEDER_LIMIT_MS = 10 * 60_000;

/** A setup's limit, in the words its failed line says. */
const SETUP_RAN_OUT = `It ran longer than ${SETUP_LIMIT_MS / 60_000} minutes and was stopped.`;

/**
 * The lanes before Build: a setup that failed in one of them, or before `SetupReport.endedIn` was stored, runs once
 * more as the card enters Build (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md).
 */
const SETUP_AGAIN_FROM: readonly Lane[] = ["refine", "mockup", "spec", "plan"];
const setupFailedBeforeBuild = (setup: SetupReport | null): boolean =>
  setup?.status === "failed" && (setup.endedIn == null || SETUP_AGAIN_FROM.includes(setup.endedIn));

/**
 * The setup's start entries as the hive will run them, each checked: its port is one of the card's, its folder is
 * inside the worktree, and no two share a port. A setup made before entries had a port gives it through its URL
 * (docs/specs/2026-11-27-try-it-runs-the-app.md, The setup's report).
 */
function appEntries(card: CardRow): AppEntry[] {
  const worktree = card.worktreePath!;
  const seen = new Set<number>();
  return (card.setup?.start ?? []).map((s): AppEntry => {
    const dir = s.dir ?? ".";
    const port = s.port ?? portFromUrl(s.url);
    const entry: AppEntry = { what: s.what, command: s.command, dir, port, url: openableUrl(s.url) };
    const folder = resolve(worktree, dir);
    if (port === null) return { ...entry, refused: "It has no port. Prepare it again." };
    if (card.port === null || port < card.port || port >= card.port + CARD_PORTS) {
      return { ...entry, refused: `Its port ${port} is outside the card's ports. Prepare it again.` };
    }
    if (folder !== worktree && !folder.startsWith(worktree + sep)) {
      return { ...entry, refused: "Its folder is outside the worktree. Prepare it again." };
    }
    if (seen.has(port)) return { ...entry, refused: `Another process already uses port ${port}. Prepare it again.` };
    seen.add(port);
    return entry;
  });
}

/**
 * The setup's command that runs once, as the hive will run it: its folder is checked as a server's is
 * (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md, The run-once command). Null when it has none.
 */
function onceEntry(card: CardRow): OnceEntry | null {
  const once = card.setup?.once;
  if (!once || !card.worktreePath) return null;
  // Resolved too, so a worktree path stored with forward slashes compares like for like on Windows.
  const worktree = resolve(card.worktreePath);
  const entry: OnceEntry = { what: once.what, command: once.command, dir: once.dir };
  const folder = resolve(worktree, once.dir);
  if (folder !== worktree && !folder.startsWith(worktree + sep)) {
    return { ...entry, refused: "Its folder is outside the worktree. Prepare it again." };
  }
  return entry;
}

/**
 * What a `✗` line in your Try it feedback means, for whoever reads your words: the developer here, and the feedback
 * reader in its role (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md, The feedback box).
 */
export const FAIL_LINE = "A line starting with `✗ <n>.` quotes How to verify bullet n of the spec, which the person " +
  "marked failed. Their own words follow the dash. With none, the check failed as written, which is a bug, not a " +
  "spec change.";

/** How many ticks a card keeps: a tick past these is refused. */
const MAX_TICKS = 199;

/** A path as the listing and the copy tool give it, without a folder's trailing slash, for comparing. */
const bare = (path: string) => path.replace(/\/+$/, "");

const human = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : bytes < 1024 ** 3
    ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(1)} GB`;

/** Up to three names, then "and N more". */
function some(names: string[]): string {
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

/** What bringing in the base (`main`, or a fetched `origin/main`) did, as the hive's note in Build's chat. */
export function mergeNote(merge: MergeResult, base = "main"): string {
  const name = base === "main" ? "Main" : base;
  switch (merge.kind) {
    case "clean":
      return merge.commits === 0 ? `${name} was already in.` : `Brought in ${base}: ${count(merge.commits, "new commit", "new commits")}.`;
    case "conflict":
      return `Bringing in ${base} stopped on conflicts in ${merge.files.join(", ") || "some files"}. The developer resolves them first.`;
    case "failed":
      return `Bringing in ${base} failed: ${sentence(merge.reason)} The developer was told to bring it in itself.`;
  }
}

/** Why Park, Drop or Stop waits while the planner or the developer is being started: main comes in first. */
function bringingInMain(lane: Lane, what: "Park" | "Drop" | "Stop"): string {
  return lane === "plan"
    ? `The planner is bringing in main first. ${what} once it runs.`
    : `Build is bringing in main. ${what} once the developer runs.`;
}

/** The opening of the planner's paragraph on bringing in main, which Retry replaces (`withoutMainLine`). */
const MAIN_LINE = "Before this turn, the hive";
const MAY_LACK = "Read the worktree as it is: it may lack code that's on main, and Build brings that in.";

/**
 * What bringing in the base before a planner turn did, for Plan's chat
 * (docs/changelog/2026-12-23-planner-brings-in-the-latest-main.md). A conflict was aborted, so the branch is as it was.
 */
export function planMergeNote(merge: MergeResult, base = "main"): string {
  switch (merge.kind) {
    case "clean":
      return mergeNote(merge, base);
    case "conflict":
      return `Bringing in ${base} stopped on conflicts in ${merge.files.join(", ") || "some files"}, so the branch stays as ` +
        `it was. The planner reads it so, and Build brings in ${base}.`;
    case "failed":
      return `Bringing in ${base} failed: ${sentence(merge.reason)} The planner reads the branch as it was, and Build brings in ${base}.`;
  }
}

/** The same, for the planner: the paragraph its message opens with. */
function planMainLine(merge: MergeResult, base = "main"): string {
  switch (merge.kind) {
    case "clean":
      return merge.commits === 0
        ? `${MAIN_LINE} brought in ${base}: it was already in this branch, so this worktree holds the latest main.`
        : `${MAIN_LINE} merged ${count(merge.commits, "new commit", "new commits")} from ${base} into this branch, so ` +
          "this worktree holds the latest main. Code read before this turn may have changed.";
    case "conflict":
      return `${MAIN_LINE} couldn't bring in ${base}: the merge stopped on conflicts in ${merge.files.join(", ") || "some files"}, ` +
        `so it left the branch as it was. ${MAY_LACK}`;
    case "failed":
      // One paragraph: git's reason can hold blank lines, and Retry's `withoutMainLine` cuts at the first one.
      return `${MAIN_LINE} couldn't bring in ${base}: ${sentence(merge.reason.replace(/\s*\n\s*/g, " "))} ${MAY_LACK}`;
  }
}

/** A planner message without the paragraph on bringing in main it opened with, for Retry to put this time's in. */
export function withoutMainLine(message: string): string {
  if (!message.startsWith(MAIN_LINE)) return message;
  const end = message.indexOf("\n\n");
  return end === -1 ? message : message.slice(end + 2);
}

/** The heading of the planner's list of the project's cards that aren't on main, and its words when there's none. */
const CARD_LIST_HEAD = "## The project's cards that aren't on main yet";
const NO_CARD_LIST = "## The project's cards\n\nNo other card of this project is under way.";

/**
 * A planner message with the card list it ended with swapped for `list`, read afresh, so a Retry after the card a plan
 * waited for has landed doesn't still list it as under way. A message with no list is left as it is.
 */
export function withFreshCardList(message: string, list: string): string {
  if (message.endsWith(`\n\n${NO_CARD_LIST}`)) return `${message.slice(0, -NO_CARD_LIST.length)}${list}`;
  const at = message.lastIndexOf(`\n\n${CARD_LIST_HEAD}\n`);
  return at === -1 ? message : `${message.slice(0, at + 2)}${list}`;
}

/** What bringing in the base did, and what to do about it, for the developer. */
function mergeInstruction(merge: MergeResult, base = "main"): string {
  switch (merge.kind) {
    case "clean":
      return merge.commits === 0
        ? `${base} was already in this branch.`
        : `the hive merged ${count(merge.commits, "new commit", "new commits")} from ${base} into this branch.`;
    case "conflict":
      return `the merge of ${base} stopped on conflicts in ${merge.files.join(", ") || "some files"}. Resolve them and ` +
        "commit the merge first.";
    case "failed":
      return `git merge ${base} failed: ${sentence(merge.reason)} Merge ${base} into this branch yourself first.`;
  }
}

/** A one-off turn's `extraInstructions` for the project's rules, or nothing when no rule applies. */
const rulesOption = (rules: string | null): { extraInstructions?: string } => (rules ? { extraInstructions: rules } : {});

/**
 * What the product owner or the designer reads at the top of its next turn, once you sent the card back to it before
 * sign-off (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md).
 */
function backNote(from: Lane, to: "refine" | "mockup", unkept: boolean): string {
  return [
    `Before this message, the hive sent the card back here from ${laneName(from)}, since the person wants to change ` +
      `${to === "refine" ? "the brief" : "the mockup"}.`,
    ...(from === "spec" ? ["The spec writer's draft is dropped."] : []),
    ...(to === "mockup" && unkept ? ["The mockup's Keep is undone: its pages are where you left them, and aren't committed."] : []),
    `${to === "refine" ? "The brief stands" : "The mockup stands"} as it was until you change it.`,
  ].join(" ");
}

/** What a role's turns need beyond the basics. A background turn leaves the card's state and the chat alone. */
interface TurnOptions {
  extraInstructions?: string;
  outputFormat?: Record<string, unknown>;
  persist?: boolean;
  background?: boolean;
  taskTools?: boolean;
  /** Who started the turn, for its turn row: `you` for your message or answer, else the hive (the default). */
  origin?: TurnOrigin;
  /**
   * A turn the hive runs again in its session: cut off by a restart and resumed at startup, or stopped by Pause and run
   * again by Resume (docs/specs/2026-12-04-pause-a-card.md). Its turn row's label says so.
   */
  resumed?: "restart" | "pause";
  /** A riding turn's own role's effort, over the session's role's (docs/changelog/2026-12-31-effort-per-role.md). */
  effort?: Effort;
}

/** How long Pause waits for a stopped turn's end before it answers anyway; the turn's end still goes the paused way. */
const PAUSE_WAIT_MS = 30_000;

/** The turn label of each spec keeper turn kind (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md). */
const KEEPER_TURN_LABEL: Record<Exclude<KeeperJudging["kind"], "send-back">, string> = {
  batch: "Spec keeper · batch",
  "as-built": "Spec keeper · as built",
  blocking: "Spec keeper · blocked build",
  answers: "Spec keeper · your answers",
};

/** The roles whose turns ride in another role's session, by the start of their turn label. */
const RIDES: { who: RideRole; label: string }[] = [
  { who: "spec keeper", label: "Spec keeper" },
  { who: "spec amender", label: "Spec amender" },
  { who: "feedback reader", label: "Feedback reader" },
  { who: "step runner", label: "Step" },
];

/** A hive without a transcript reader finds none: every written session reads as gone. */
const NO_TRANSCRIPTS: TranscriptReader = { info: async () => null, messages: async () => [] };

/** What a turn whose runner never started used. */
const NO_USAGE: TurnUsage = { own: {}, subagents: [] };

/** How a turn ended, as its turn row keeps it. */
function turnOutcomeLine(outcome: TurnOutcome, stopped: boolean, reports: boolean, paused = false): string {
  if (paused) return "paused";
  if (stopped || (outcome.kind === "ok" && outcome.interrupted)) return "stopped";
  if (outcome.kind === "error") return `failed: ${outcome.message}`;
  if (!reports) return "ended";
  if (outcome.report === undefined || outcome.report === null) return "no report";
  const status = (outcome.report as { status?: unknown }).status;
  return typeof status === "string" ? `report: ${status}` : "report";
}

/** Hands-off roles whose turn cut off by a restart is resumed once, and what they're told. */
const RESUMED: Record<string, { who: string; message: string }> = {
  planner: { who: "planner", message: "Finish the build plan and report it." },
  // Not "build to the plan": a developer may have been fixing the bugs Check found.
  developer: { who: "developer", message: "Carry on with what you were doing, then end with your report." },
  reviewer: { who: "reviewer", message: "Finish the review and report." },
  // Resumed through runTesterTurn, outside recoverAfterRestart's loop, since the app starts first.
  tester: { who: "tester", message: "Finish checking the bullets, then report." },
  seeder: { who: "seeder", message: "Finish putting the app's data in the state the bullets start from, then end with your report." },
  setup: { who: "setup", message: "Finish setting up the worktree and report." },
};

/**
 * A passing API failure is tried again three times, after these waits, on top of Claude Code's own retries
 * (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md, The wait).
 */
export const API_RETRY_MS = [30_000, 120_000, 300_000] as const;

/**
 * After those three, a hands-off turn is tried every 30 minutes for a day, so an outage at night costs no night
 * (docs/changelog/2026-12-23-an-api-outage-costs-no-night.md). The committer's tries keep to the three: a landing holds
 * its project's lock.
 */
export const API_LONG_RETRY_MS = 30 * 60_000;
export const API_LONG_RETRY_FOR_MS = 24 * 60 * 60_000;

/** Each role in a chat line: "The reviewer hit the 5-hour limit." */
const ROLE_WORDS: Record<string, string> = {
  "product-owner": "product owner", designer: "designer", "spec-writer": "spec writer", planner: "planner",
  developer: "developer", reviewer: "reviewer", [TESTER]: "tester", [SEEDER]: "seeder", [SPEC_REVIEWER]: "spec reviewer",
  [SETUP]: "setup", [COMMITTER]: "committer",
};

/**
 * A message a UserPromptSubmit hook blocked, in a chat line: "A UserPromptSubmit hook blocked the message to the
 * tester, so the tester never started: Sonar detected secrets in prompt."
 * (docs/changelog/2026-12-10-upstream-through-013e445.md)
 */
function hookBlockedLine(who: string, reason: string): string {
  return `A UserPromptSubmit hook blocked the message to the ${who}, so the ${who} never started: ${sentence(reason)}`;
}

/** A passing failure in words: what happened, and how it reads when it happens again. */
function passingWords(error: string): { cause: string; still: string } {
  if (error === "overloaded") return { cause: "Claude's API is overloaded", still: "Still overloaded" };
  if (error === "rate_limit") return { cause: "Claude's API is rate limiting", still: "Still rate limited" };
  return { cause: "Claude's API can't be reached", still: "Still unreachable" };
}

/** A wait in words: "30 s", "2 min". */
const delayWords = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`);

/** When a limit resets, in a sentence: "at 15:50" today, "on Sat 6 Dec at 03:00" on another day. */
export function resetWhen(resetsAt: string): string {
  const words = resetWords(resetsAt);
  const day = words.match(/^(.*) (\d\d:\d\d)$/);
  return day ? `on ${day[1]} at ${day[2]}` : `at ${words}`;
}

/** The limit's reset in a sentence's tail: "at 15:50, or as soon as the limit lifts". */
export function whenItLifts(hold: Hold | null): string {
  return `${hold?.resetsAt ? `${resetWhen(hold.resetsAt)}, or ` : ""}as soon as the limit lifts`;
}

/** Why the limit hold lifted, as the carry-on line opens: "The 5-hour limit has reset." */
export function liftWhy(reason: LiftReason, lifted: Hold | null): string {
  const name = lifted ? limitWords(lifted.type) : "usage limit";
  return reason === "retry-all" ? "You pressed Retry all."
    : reason === "read" ? `Usage shows the ${name} has lifted.`
    : `The ${name} has reset.`;
}

/**
 * The line after a message kept for a pending retry: it goes in with the retry once the limit lifts
 * (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Retry when the limit lifts).
 */
export function heldMessageLine(hold: Hold | null): string {
  return `The ${limitWords(hold?.type)} holds, so this is sent ${whenItLifts(hold)}. Retry all sends it now.`;
}

/**
 * A message that starts with one of the hive's actions, `/hive:good`, which the page presses itself: none reaches a
 * session (docs/changelog/2026-12-23-command-list-with-slash.md). Null for any other message, one of the hive's
 * words included.
 */
export function hiveWordRefusal(text: string): string | null {
  const word = commandWord(text);
  return word !== null && isHiveWord(word) ? `/${word} is one of the hive's actions: pick it from the list / opens.` : null;
}

/**
 * Why a command typed out can't reach the session, before anything is written: `/hive:`, a refused command, or a
 * command with images. `who` is the session in words ("the product owner", "this chat"); `keeps` what keeps it. Null
 * when the message may go on to the place's own checks.
 */
export function commandRefusal(text: string, who: string, keeps: string): string | null {
  const hiveWord = hiveWordRefusal(text);
  if (hiveWord) return hiveWord;
  const word = commandWord(text);
  if (word === null) return null;
  const refused = refusedCommand(word);
  if (refused) return `/${word} ${refused.why.replaceAll("{who}", who).replaceAll("{keeps}", keeps)}`;
  return hasImages(text) ? COMMAND_WITHOUT_IMAGES : null;
}

/** A command while a retry waits for the plan's limit: it can't be appended to the held message. */
export function commandHeldLine(hold: Hold, who: string, word: string): string {
  return `The ${limitWords(hold.type)} holds, and ${who} carries on when it lifts. Run /${word} after that.`;
}

/** A command while the restart's gate is up: a held message is joined by the words after it, and a command can't be. */
export function commandAtRestart(word: string): string {
  return `The hive is about to restart. Run /${word} after that.`;
}

/**
 * Whether a message joins the one already held for the restart, as words do. A command runs on its own, so neither it
 * nor what follows it is ever joined to another message.
 */
export function joinsHeld(held: string, message: string): boolean {
  return commandWord(held) === null && commandWord(message) === null;
}

/** One thing the lift runs: a waiting card's carry-on or a pending retry, ordered by when it began to wait. */
interface RetryEntry {
  at: string;
  what: string;
  run: () => void;
}

/** A question waiting for an answer that a live turn is blocked on. */
interface Waiter {
  resolve(answer: AnswerBody): void;
  /**
   * Ends the wait unanswered, as an abort does: the card left the lane the question was asked in
   * (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, Closing on a lane change).
   */
  withdraw(): void;
}

/**
 * Check holds the card while an issue waits for your answer, whichever way out it would take
 * (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, Check holds the card while an issue waits).
 */
const KEEPER_QUESTION_WAITS = "The spec keeper's question waits here. Your answers move the card on.";

const localDate = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD in local time

/** An amendment as the page shows it. */
function amendmentInfo(a: AmendmentRow): AmendmentInfo {
  return {
    n: a.n, words: a.words, points: a.points, summary: a.summary, signedOff: a.signedOff, reviewed: a.reviewed,
    takenOver: a.takenOver,
  };
}

/** The spec keeper's reading of your Send back, as a one-paragraph chat note: its reason, then each point with its kind. */
function readingNote(reason: string, points: SendBackPoint[]): string {
  const point = (p: SendBackPoint) =>
    `${p.kind === "spec" ? "Spec change" : "Bug"}: ${p.what.trim().replace(/[.!?]$/, "")} (${p.why.trim().replace(/[.!?]$/, "")}).`;
  return [`The spec keeper read your feedback: ${sentence(reason)}`, ...points.map(point)].join(" ");
}

/**
 * A turn Park stopped that ended while Park still ran: kept, so a Park whose git step fails can end it as Stop would
 * (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md, Park, step by step).
 */
interface ParkedEnd {
  session: SessionRow;
  keeper: boolean;
  outcome: TurnOutcome;
  withdrew: boolean;
}

/** How long Park waits for the turns it stopped to end before it goes on without them. */
const PARK_WAIT_MS = 30_000;

/** How often the branch sweep runs after its first run at startup (docs/specs/2026-12-16-way-out-for-stopped-cards.md). */
const SWEEP_EVERY_MS = 6 * 60 * 60_000;

/**
 * How long the worktree sweep at a start may run before it starts no new folder. Restart and update rolls an update
 * back when `/api/health` doesn't answer in 90 s (`scripts/restart-hive.mjs`, `healthMs`), and the sweep runs before
 * the hive listens (docs/specs/2026-12-20-landed-cards-leave-no-worktree-folder-on.md, The sweep).
 */
export const WORKTREE_SWEEP_LIMIT_MS = 30_000;
const DAY_MS = 24 * 60 * 60_000;

/** The lane statuses of an issue nobody has settled yet: Back to Spec settles them, and Park parks them. */
const UNSETTLED: IssueStatus[] = ["open", "judged", "severe", "waiting", "held"];

/** What the tester is told when its app was started again and its data put back, after a wait, a pause or a restart. */
const RESTARTED_APP =
  "The hive started the app again and put the worktree's local data back as the build left it, so anything you saved " +
  "in the app before is gone: check from the start of each bullet you hadn't finished.";

/** Accept and Send back while the seeder prepares the test data: the same words as their greyed buttons. */
const SEEDER_WORKS = "The seeder is preparing the test data. Wait for it, or Stop it to try the app as it is.";
/** The app's Start and Restart while the seeder works. */
const APP_AFTER_SEEDER = "The app starts once the seeder is done.";

/**
 * What the tester is told about the test data, worded by case so a later round never trusts a state it may not be in
 * (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md, What the tester is told): made for this round,
 * didn't finish, prepared earlier, none, or nothing for a card with no seed.
 */
export function testDataBlock(seed: SeedRun | null, seeded: boolean): string[] {
  if (!seed || seed.state === "running") return [];
  const made = seed.made.length ? [list(seed.made)] : [];
  const summary = seed.summary?.trim() ? [seed.summary.trim()] : [];
  if (seed.state === "ready" && seeded) {
    return [
      "",
      "The test data: before your round, the seeder put the app's data in the state the bullets start from. Start from " +
        "it, and use the logins it lists.",
      ...made,
      ...summary,
    ];
  }
  if (seed.state === "ready") {
    return [
      "",
      "Test data was prepared earlier. It may have changed since, in Try it or by the developer, and the bullets may " +
        "have too, so check the state before you rely on it.",
      ...made,
      ...summary,
    ];
  }
  if (seed.state === "didnt-finish") {
    return ["", "The seeder didn't finish the test data. What it made:", list(seed.made), ...(seed.reason ? [seed.reason] : [])];
  }
  return ["", `No test data was prepared: ${seed.reason ?? "no reason was given."}`];
}

/**
 * The tester's run: from the first line of beginTesterRun to the last of endTesterRun, turn or no turn, the card's app
 * runs for the tester and its local data is set aside (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
 */
interface TesterRun {
  /** Stop, a deletion, a Park or the run's end: a set-aside under way stops between entries, and the app's wait ends. */
  abort: AbortController;
  /** The browser's output folder, outside the worktree, removed when the run ends. */
  output: string;
  /** The set-aside has started, so the run's end puts the data back. */
  setAside: boolean;
}

/** Ends a run's begin once it's stopped. */
function stopIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new Error("The tester was stopped.");
}

/** `promise`, or nothing as soon as `signal` aborts. */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T | void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onAbort = () => resolve();
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => (signal.removeEventListener("abort", onAbort), resolve(value)),
      (error: unknown) => (signal.removeEventListener("abort", onAbort), reject(error)),
    );
  });
}

/** A round's bugs from the tester, after the reviewer's count: ", 1 from the tester". */
function fromTesterWords(fromTester: number, all: number): string {
  if (fromTester === 0) return "";
  if (fromTester === all) return all === 1 ? ", from the tester" : ", all from the tester";
  return `, ${fromTester} from the tester`;
}

/** What a round's tester passed, as the round's note ends: " The tester passed 4 bullets and couldn't verify 1." */
function testerPassedWords(tester: TesterRound | null): string {
  if (tester?.outcome !== "checked") return "";
  const passed = tester.bullets.filter((b) => b.result === "pass").length;
  const unsure = tester.bullets.filter((b) => b.result === "cant-verify").length;
  if (tester.bullets.length === 0) return tester.mockup ? " The tester compared the kept mockup." : "";
  if (unsure === 0) return ` The tester passed ${count(passed, "bullet", "bullets")}.`;
  if (passed === 0) return ` The tester couldn't verify ${count(unsure, "bullet", "bullets")}.`;
  return ` The tester passed ${count(passed, "bullet", "bullets")} and couldn't verify ${unsure}.`;
}

export class Hive {
  private turns = new Map<string, RunningTurn>(); // session id → running turn
  private waiters = new Map<string, Waiter>(); // pending item id → live turn waiting on it
  private stopping = new Set<string>(); // session ids being stopped by you
  // session id → resolves once its turn has ended the paused way: Pause stopped it, with the role's handlers off
  // (docs/specs/2026-12-04-pause-a-card.md, Pause)
  private pausing = new Map<string, () => void>();
  private withdrawn = new Set<string>(); // session ids whose turn had a question withdrawn
  private aborted = new Set<string>(); // pending item ids whose canUseTool call was aborted, until their turn ends
  private followUps = new Map<string, string[]>(); // session id → messages that missed a turn already ending
  private moving = new Set<string>(); // card ids with a move in flight
  private landsAfterMove = new Set<string>(); // cards whose move into Ship is ending, on a project that lands by itself
  private starting = new Set<string>(); // card ids whose developer is being started (bringing in main)
  private handingOff = new Set<string>(); // card ids the hive is moving on by itself (an auto sign-off): not idle
  private reviews = new Map<string, { sessionId: string; hash: string }>(); // card id → running review and H0
  private setupTimers = new Map<string, ReturnType<typeof setTimeout>>(); // setup session id → its time limit
  private timedOut = new Set<string>(); // setup session ids stopped by their time limit
  private appTimers = new Map<string, ReturnType<typeof setTimeout>>(); // card id → a pending app.updated for output
  private readonly mainWrites: MainWrites;
  private readonly testQueue: TestQueue;
  /** The suite each session asked for with run_tests, until its result is handed over or the turn ends. */
  private suiteRuns = new Map<string, SuiteOfSession>();
  private landingProjects = new Map<string, string>(); // project id → the card landing on its main, one at a time
  // card id → its running landing's controller, and the landing's end, which Stop aborts and awaits
  // (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md). A landing a restart cut off has none.
  private landingRuns = new Map<string, { abort: AbortController; done: Promise<void> }>();
  // card ids whose landing's push has started: Stop is no longer offered, from the push's start until it says main
  // moved, or else to the landing's end
  private landingPushes = new Set<string>();
  private pressing = new Set<string>(); // card ids whose Land on main press is still running its checks
  /** card id → what its landing waits on: the end of the setup it ran again, with why it didn't finish, or null */
  private landingSetups = new Map<string, (failed: string | null) => void>();
  private portQueue: Promise<unknown> = Promise.resolve(); // port blocks are handed out one card at a time
  private binTimers = new Map<string, ReturnType<typeof setTimeout>>(); // card id → the end of its hour in the bin
  private setupStopped = new Set<string>(); // card ids whose setup you stopped in Build before its turn started
  // The hive's one setup queue (docs/specs/2026-12-18-worktree-setups-take-turns.md).
  private setupsRunning = new Set<string>(); // card ids whose setup holds the slot: started by the pump, or a setup turn
  private setupRun = new Map<string, object>(); // card id → the token of the run the pump started, until it's released
  private setupRunTimers = new Map<string, ReturnType<typeof setTimeout>>(); // card id → its run's 20 minutes
  private setupFailedRun = new Map<string, string[]>(); // card id → the failed run-once's lines for its waiting setup
  private setupPlacesSent = new Map<string, number>(); // card id → the place its page last heard
  private recovering = false; // recoverAfterRestart runs: the pump starts nothing until it ends
  private deleting = new Set<string>(); // card ids being deleted: late callbacks for them stand down
  private deletingTurns = new Map<string, Set<string>>(); // card id → its interrupted turns that haven't ended yet
  private removingProjects = new Set<string>(); // project ids being removed: gone to every request about them
  private readonly ports: PortService;
  private readonly apps: AppRunner;
  private lastSpec = new Map<string, string>(); // card id → the spec.updated last sent, to send only changes
  private landedSpecs = new Map<string, string>(); // card id → its spec at the landed commit, which never changes
  // card id → History's Spec entries read from git, by entry id: a branch's past doesn't change.
  private historySpecs = new Map<string, Map<string, { commit: string; at: string; text: string }>>();
  // card id → a Done card's own figures for GET /api/sizes, or null when it doesn't count: a Done card's rows never change.
  private sizeFigures = new Map<string, CardFigures | null>();
  private watch = new SpecWatch();
  /** `session.updated`, at most once a second per working session (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md). */
  private readonly pulse: SessionPulse;
  /** The plan's usage limit, while it holds (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md). */
  private readonly hold: LimitHold;
  private readonly schedule: Schedule;
  private apiTimers = new Map<string, () => void>(); // card id → the cancel of its API wait's timer
  // Turns ended by kill() as the hive exits to restart: their end runs nothing, so they stay marked running.
  private killed = new Set<RunningTurn>();
  private landingEnded: ((root: string) => void) | null = null;
  // Landings that waited for the limit press Land on main one after another, so they queue in the order they waited.
  private landingCarryOn: Promise<void> = Promise.resolve();
  // Check's tester (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
  private testerRuns = new Map<string, TesterRun>(); // card id → the tester's run under way
  private putBacks = new Map<string, Promise<void>>(); // card id → its local data being put back
  // card id → its tester's run beginning, from the starter until its turn starts: Pause is refused, and Park waits for it
  private testerBegins = new Map<string, Promise<unknown>>();
  // card id → its tester's run ending, from endTesterRun's start to its end: a second end waits for the first
  private testerEnding = new Map<string, Promise<void>>();
  private testerWaitsForSetup = new Set<string>(); // card ids whose tester waits for a setup that's still running
  private testerStopWaits = new Set<string>(); // card ids whose waiting tester you stopped: the setup's end stops it
  private appFailures = new Map<string, TesterRound["app"]>(); // card id → the processes that didn't come up for the tester
  private tempDataDir: string | null = null; // the data folder a hive without `dataDir` made
  private projectFiles: ProjectFiles; // the @ list's files, kept a few seconds
  private ownImages: ImageStore | null = null; // the image store a hive without `images` made
  // Park (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md)
  private parking = new Set<string>(); // card ids being parked: the hive's own starters stand down for them
  private branchSweep: ReturnType<typeof setInterval> | null = null; // the Dropped cards' branch sweep, every 6 hours
  private parkedSessions = new Set<string>(); // session ids Park stopped: their late writes and their end stand down
  private parkEnds = new Map<string, ParkedEnd>(); // session id → how its stopped turn ended, while Park still runs
  private parkWaiters = new Map<string, () => void>(); // session id → Park's wait for its stopped turn, while Park runs
  private setupStoodDown = new Set<string>(); // card ids whose setup, still listing files, stood down for a Park
  private pauseBusy = new Set<string>(); // card ids whose Pause or Resume runs: Park waits for it
  // The seeder (docs/specs/2026-12-03-test-data-for-try-it.md).
  private seederWaitsForSetup = new Set<string>(); // card ids that entered Try it while their setup still ran
  private seederStopped = new Set<string>(); // card ids whose seeder you stopped before its turn started
  private seederSwept = new Map<string, Promise<void>>(); // card id → the sweep its seeder's start waits for
  private seederStarting = new Map<string, Promise<void>>(); // card id → its seeder's start, until its turn starts or it stands down

  /** The project's cards as text, for a session's tools. */
  private readonly cardReads: CardReads;

  constructor(private deps: HiveDeps) {
    this.projectFiles = new ProjectFiles(deps.git);
    this.mainWrites = deps.mainWrites ?? new MainWrites();
    this.testQueue = deps.testQueue ?? new TestQueue();
    this.ports = deps.ports ?? fakePorts();
    this.apps = deps.apps ?? fakeApps();
    this.pulse = new SessionPulse(
      (cardId, sessionId) => deps.hub.emit({ type: "session.updated", cardId, sessionId }),
      deps.sessionUpdateMs ?? 1000,
      deps.sessionSettleMs ?? 500,
    );
    this.schedule = deps.timer ?? realSchedule;
    this.hold = deps.limit ?? new LimitHold({ db: deps.db, timer: this.schedule });
    const summaries = new SpecSummaries({
      runner: deps.runner, role: deps.role, limit: this.hold, gate: deps.gate, timer: this.schedule, cwd: () => this.dataDir(),
    });
    this.cardReads = new CardReads({
      db: deps.db, isDeleting: (id) => this.deleting.has(id), waitLinks: (card) => this.waitLinks(card),
      waitedBy: (id) => this.waitedOn(id).waitedBy, state: (card) => this.summaryOf(card).state,
      landedSpec: (card) => this.landedSpecText(card), droppedSpec: (card) => this.droppedSpec(card)?.text ?? null,
      summarize: (card, text) => summaries.summarize(card.id, text),
    });
    this.hold.onLift((reason, lifted) => this.carryOnAll(reason, lifted));
    // A hold that names a later limit, or fills in its reset, changes what every waiting card's tile says. A lift
    // doesn't: the cards carry on at once, and each says so itself.
    let shown = "";
    this.hold.onChange(() => {
      const hold = this.hold.standing();
      const now = hold ? `${hold.type}@${hold.resetsAt}` : "";
      if (now === shown) return;
      shown = now;
      if (!hold) return;
      for (const card of this.db.listCards()) {
        if (card.waiting?.kind === "limit" && !this.deleting.has(card.id)) this.emitCard(card.id);
      }
    });
    // The card that had the phone, and the one that has it now, follow at once.
    let phoneWith: string[] = [];
    deps.phoneLock?.onChange(() => {
      const now = this.db.listCards().filter((card) => this.holdsPhone(card)).map((card) => card.id);
      for (const id of new Set([...phoneWith, ...now])) {
        const card = this.db.getCard(id);
        if (card && !this.deleting.has(id)) this.deps.hub.emit({ type: "card.updated", card: this.summaryOf(card) });
      }
      phoneWith = now;
    });
    deps.db.onQuestionsClosed = this.questionsClosed;
    deps.db.onLaneChanged = this.laneChanged;
  }

  /** A card changed lane: a card that waits for its setup may move ahead, or back, in the queue. */
  private laneChanged = (card: CardRow): void => {
    if (card.setupTicket !== null) this.sendSetupPlaces();
  };

  /**
   * The card left the lane where these items were asked, and `HiveDb` closed them, inside the move's transaction: one
   * line in that lane's chat, in Park's shape, says what wasn't answered; a live turn waiting on one stops waiting; and
   * the page gets the question the card has now (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md,
   * Closing on a lane change). Park withdraws its items before its move, so it finds nothing here.
   */
  private questionsClosed: QuestionsClosed = (cardId, lane, closed, at) => {
    try {
      const asked = closed.flatMap((p) =>
        p.item.kind === "question" ? p.item.questions.map((q) => q.question) : [`Permission: ${p.item.toolName}`]);
      const text = [`Not answered, the card left ${laneName(lane)}:`, ...asked].join("\n");
      this.db.addEvent(cardId, "chat", { from: "hive", text, lane }, randomUUID(), at);
      for (const p of closed) {
        const waiter = this.waiters.get(p.id);
        if (!waiter) continue;
        this.waiters.delete(p.id);
        waiter.withdraw();
      }
      this.deps.hub.emit({ type: "pending.updated", cardId, pending: this.db.openPendingFor(cardId)?.item ?? null });
    } catch (error) {
      // The move stands either way: a failed note must not roll it back.
      this.log(`Closing the questions card ${cardId} left in ${lane} with failed: ${String(error)}`);
    }
  };

  private get db() {
    return this.deps.db;
  }

  private get home(): string {
    return this.deps.home ?? homedir();
  }

  private log(message: string) {
    (this.deps.log ?? console.error)(message);
  }

  /** Stops watching spec folders. */
  close(): void {
    // Tests build a second hive on the same database: only this hive's hook goes.
    if (this.db.onQuestionsClosed === this.questionsClosed) this.db.onQuestionsClosed = undefined;
    if (this.db.onLaneChanged === this.laneChanged) this.db.onLaneChanged = undefined;
    this.watch.closeAll();
    for (const timer of [...this.appTimers.values(), ...this.setupTimers.values(), ...this.setupRunTimers.values(), ...this.binTimers.values()]) {
      clearTimeout(timer);
    }
    for (const cancel of this.apiTimers.values()) cancel();
    this.apiTimers.clear();
    this.hold.stop();
    this.pulse.close();
    if (this.branchSweep) clearInterval(this.branchSweep);
    this.branchSweep = null;
    for (const run of this.testerRuns.values()) {
      run.abort.abort();
      rmSync(run.output, { recursive: true, force: true });
    }
    if (this.tempDataDir) rmSync(this.tempDataDir, { recursive: true, force: true });
  }

  // ---------- reads ----------

  board(): BoardResponse {
    return {
      projects: this.db.listProjects().map(projectSummary),
      cards: (() => {
        const cards = this.db.listCards();
        const projects = this.db.listProjects();
        const places = queuePlaces(cards);
        const byId = new Map(cards.map((card) => [card.id, card]));
        const held = new Set(this.db.listHeld().flatMap((row) => (row.cardId ? [row.cardId] : [])));
        const parks = this.db.parkCounts();
        const done = this.db.doneTimes();
        // Every stopped card in one query, never a chat read per card (docs/specs/2026-12-16-way-out-for-stopped-cards.md).
        const stopped = this.db.stoppedCards();
        return cards.map((card) => ({ ...withHeld(
          cardSummary(
            card, places.get(card.id) ?? null, this.hold.standing(), waitLinks(card, (id) => byId.get(id), () => projects),
            this.visitedForSkip(card), parks.get(card.id) ?? 0, done.get(card.id) ?? null, stopped.has(card.id),
          ),
          held.has(card.id)), holdsPhone: this.holdsPhone(card) }));
      })(),
      chats: this.db.listChats().map(chatSummary),
    };
  }

  card(id: string): CardDetail {
    const card = this.requireCard(id);
    const project = this.db.getProject(card.projectId)!;
    return {
      ...this.summaryOf(card),
      projectName: project.name,
      projectColor: project.color,
      projectIcon: project.icon,
      ideaTitle: card.ideaTitle,
      ideaText: card.ideaText,
      branch: card.branch,
      worktreePath: card.worktreePath,
      brief: card.brief,
      mockup: this.mockupInfo(card),
      spec: card.dropped ? this.droppedSpec(card) : card.specPath ? (this.landedSpec(card) ?? this.refreshSpec(card.id)) : null,
      specPath: card.specPath,
      plan: card.plan,
      build: card.build,
      check: card.check,
      checkRun: card.checkRun,
      smallBugsSent: card.smallBugsSent,
      seed: this.seedDetail(card),
      setup: card.setup,
      setupPlace: card.setupTicket === null ? null : (setupPlaces(this.db.listCards()).get(card.id) ?? null),
      port: card.port,
      feedback: card.feedback,
      shipAfterCheck: card.shipAfterCheck,
      sendBack: card.sendBack,
      amendment: this.openAmendment(card) ? amendmentInfo(this.openAmendment(card)!) : null,
      checklist: card.checklist,
      apps: card.lane === "tryit" ? this.apps.status(card.id) : [],
      appStopped: card.appStopped,
      once: card.lane === "tryit" ? this.apps.onceStatus(card.id) : null,
      ticks: card.ticks,
      landed: card.landed,
      issues: this.db.issuesFor(card.id),
      decisions: this.db.decisionsFor(card.id),
      chat: this.resolveWaits(card, this.db.chatFor(card.id, card.lane)),
      pastChats: this.resolveChats(card, this.pastChats(card.id, card.lane)),
      history: this.history(card.id),
      pending: this.db.openPendingFor(card.id)?.item ?? null,
      turnRunning: this.anyTurnRunning(card.id),
      fromChat: this.fromChat(card),
      sessionCount: this.db.sessionsFor(id).length,
      ...this.waitedOn(card.id),
      result: this.resultViewOf(card),
      sizes: this.sizesOf(card.id),
      // Every Park, for the Ideas view's line and Delete's question (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md).
      parks: this.db.eventsOf(card.id, ["park"], { all: true }).map((e) => ({
        lane: e.data.lane, branch: String(e.data.branch ?? ""), at: e.at,
      })),
      visited: this.visitedLanes(card.id),
      signedOffBefore: this.signedOffBefore(card.id),
    };
  }

  /** The ideas that wait for a card, and what Delete card does to them. A card being deleted is already gone. */
  private waitedOn(cardId: string): Pick<CardDetail, "waitedBy" | "deletedWith"> {
    const cards = chainCards(this.db.listCards().filter((c) => !this.deleting.has(c.id)));
    const projects = this.db.listProjects();
    return { waitedBy: waitingChain(cardId, cards, projects), deletedWith: deletedWith(cardId, cards, projects) };
  }

  /** The lanes the card has a recorded visit to, in board order: a keeper-only Check is one, a left-out lane isn't. */
  private visitedLanes(cardId: string): Lane[] {
    // The current start's: a parked card's earlier visits don't count (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md).
    const since = this.db.getCard(cardId)?.parkedAt ?? "";
    const lanes = new Set(this.db.visitsFor(cardId).filter((v) => v.enteredAt > since).map((v) => v.lane));
    return LANES.map((l) => l.id).filter((lane) => lanes.has(lane));
  }

  /** The card has been signed off at least once: every sign-off keeps a copy of the spec as a `spec` event. */
  private signedOffBefore(cardId: string): boolean {
    return this.db.eventsOf(cardId, ["spec"]).length > 0;
  }

  /**
   * PATCH /api/cards/:id/route (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Lanes a route leaves
   * out): the lanes the route leaves out, as your switches set them in Refine, or Put back in Spec until the first
   * sign-off, which can only take lanes out of the list. Every lane you changed in Refine joins `flipped`, so a later
   * recommendation leaves it as you set it. Refused in every other lane, and in Spec once the card was signed off.
   */
  setRoute(cardId: string, body: unknown): CardSummary {
    const card = this.requireCard(cardId);
    this.refuseWhilePaused(card);
    if (this.moving.has(cardId)) throw new HttpError(409, "This card is moving. Try again in a moment.");
    const raw = (body as { skip?: unknown } | null | undefined)?.skip;
    if (!Array.isArray(raw) || !raw.every((lane) => SKIP_LANES.includes(lane as SkipLane))) {
      throw new HttpError(400, "skip must list only plan, check and tryit.");
    }
    if (!card.route) throw new HttpError(409, "The card has no route yet: the product owner hasn't sized it.");
    const skip = SKIP_LANES.filter((lane) => raw.includes(lane));
    const current = routeSkip(card.route);
    if (card.lane === "spec" && !this.signedOffBefore(cardId)) {
      if (skip.some((lane) => !current.includes(lane))) throw new HttpError(409, "In Spec a lane can only be put back.");
    } else if (card.lane !== "refine" || this.signedOffBefore(cardId)) {
      // Back in Refine after Back to Refine, the route stays as signed off
      // (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Open questions).
      throw new HttpError(409, card.lane === "spec" || card.lane === "refine"
        ? "The spec has been signed off, so the route can't change now."
        : "The route can change only in Refine, and in Spec until sign-off.");
    }
    const changed = SKIP_LANES.filter((lane) => current.includes(lane) !== skip.includes(lane));
    const flipped = SKIP_LANES.filter((lane) => (card.route!.flipped ?? []).includes(lane) || changed.includes(lane));
    this.db.updateCard(cardId, { route: { ...card.route, skip, flipped } });
    this.emitCard(cardId);
    return this.summary(cardId);
  }

  // ---------- sizes and time (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md) ----------

  /**
   * Every size the card has had, oldest first, from its `size` events. The card page reads the current start's; History
   * reads every start's (`all`), so the old size stays there after a Park.
   */
  private sizesOf(cardId: string, { all = false }: { all?: boolean } = {}): SizeChange[] {
    return this.db.eventsOf(cardId, ["size"], all ? { all: true } : undefined).map((e) => ({
      size: e.data.size as CardSize, by: e.data.by === "planner" ? "planner" : "product-owner", reason: String(e.data.reason ?? ""), at: e.at,
    }));
  }

  /** What `history/time.ts` reads for a card, now. */
  private timeInput(cardId: string, visits = this.db.visitsFor(cardId), turns = this.db.turnsForCard(cardId)): TimeInput {
    return {
      visits, turns, spans: this.db.spansFor(cardId), paused: this.db.pausedSpansFor(cardId),
      needsYouSince: this.db.needsYouSince(), now: Date.now(),
    };
  }

  /**
   * GET /api/sizes: what landed cards of each size took, across every project. A Done card counts under its final size
   * when it has one and all of its time was recorded; its figures are kept in memory once worked out, and dropped when
   * the card is deleted.
   */
  sizeStats(): SizeStats {
    const figures: CardFigures[] = [];
    for (const card of this.db.listCards()) {
      // A Dropped card didn't land, so it adds no expected figures.
      if (card.lane !== "done" || card.dropped || !card.size || this.deleting.has(card.id)) continue;
      let own = this.sizeFigures.get(card.id);
      if (own === undefined) {
        own = this.figuresOf(card);
        this.sizeFigures.set(card.id, own);
      }
      if (own) figures.push(own);
    }
    return { sizes: expectedFigures(figures) };
  }

  /** A Done card's own figures: its time from Refine to Done and its tokens as the Tokens page adds them up. */
  private figuresOf(card: CardRow): CardFigures | null {
    if (!card.size) return null;
    const time = cardTime(this.timeInput(card.id));
    if (time.worked === null || time.waited === null) return null;
    const tokens = cardTotals(this.cardTokens(card.id)).tokens;
    return { size: card.size.size, stayed: time.stayed, worked: time.worked, waited: time.waited, tokens };
  }

  // ---------- sessions (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md) ----------

  /** Every session the card ran, oldest first, as its Sessions page lists them. Reads only each transcript's title. */
  async sessionList(cardId: string): Promise<SessionSummary[]> {
    this.requireCard(cardId);
    return Promise.all(this.db.sessionsFor(cardId).map(async (session) => {
      const reader = this.deps.transcripts ?? NO_TRANSCRIPTS;
      const info = session.cwd ? await reader.info(session.id, session.cwd) : null;
      // Claude Code gives no title for a file it can't summarise: the file may still be there.
      const found = info !== null || (!!session.cwd && (await reader.messages(session.id, session.cwd)).length > 0);
      return this.sessionSummary(session, this.db.turnsFor(session.id), info?.title ?? null, found);
    }));
  }

  /**
   * What the card's sessions and subagents used, by lane and round
   * (docs/specs/2026-11-29-tokens-page-per-card-tokens-agents-and-d.md, The Tokens view).
   */
  cardTokens(cardId: string): CardTokens {
    this.requireCard(cardId);
    return tokensView({
      visits: this.db.visitsFor(cardId),
      sessions: this.db.sessionsFor(cardId),
      turns: this.db.turnsForCard(cardId),
      // Every start's, as History and Sessions read them (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md).
      amendments: this.db.amendmentsFor(cardId, { all: true }),
    });
  }

  /**
   * What every role cost, and what the check roles caught, one cell per project and week, across every card and every
   * start of it (docs/changelog/2026-12-23-stats-page.md). Worked out on every call: no table, no cache, no event.
   */
  stats(): StatsView {
    return statsView({
      projects: this.db.listProjects(),
      sessions: this.db.statsSessions(),
      turns: this.db.statsTurns(),
      events: this.db.statsEvents(["check", "feedback"]),
      issues: this.db.statsIssues(),
      amendments: this.db.statsAmendments(),
      notes: this.db.statsReviewNotes(),
      now: new Date(),
    });
  }

  /**
   * The card's lane history: every visit with its times, what sent it back and what it produced
   * (docs/specs/2026-12-01-a-card-s-lane-history-with-times.md). A Spec entry with no copy is read from the card's
   * branch while it's there; a read that found the spec is kept, and one that failed is tried again next time.
   */
  async cardVisits(cardId: string): Promise<CardVisits> {
    const card = this.requireCard(cardId);
    // Every start's rows: History lists a parked card's earlier start too (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md).
    const all = { all: true };
    const input = {
      card: {
        lane: card.lane, ideaTitle: card.ideaTitle, ideaText: card.ideaText, brief: card.brief, specPath: card.specPath,
        branch: card.branch, landed: card.landed, buildFiles: card.build?.files ?? null,
      },
      mockup: this.mockupInfo(card),
      hasWorktree: card.worktreePath !== null,
      visits: this.db.visitsFor(cardId),
      sessions: this.db.sessionsFor(cardId),
      turns: this.db.turnsForCard(cardId),
      amendments: this.db.amendmentsFor(cardId, all).map((a) => ({ id: a.id, ...amendmentInfo(a) })),
      issues: this.db.issuesFor(cardId, all),
      chats: this.resolveChats(card, this.db.chatsByLane(cardId, LANES.map((l) => l.id), all)),
      events: this.db.eventsOf(cardId, HISTORY_EVENTS, all),
      parks: this.db.eventsOf(cardId, ["park"], all) as ParkEvent[],
    };
    // A landed card's branches went when it landed, its Parks' too, so a Spec it kept no copy of is gone, even one git
    // read before it landed. Before that, an earlier start's spec is read from the branch its Park kept, and the current
    // start's from the card's own; a card with no branch has no past of its own to read.
    const root = this.db.getProject(card.projectId)?.path;
    if (card.landed || !root) {
      this.historySpecs.delete(cardId);
      return this.withTime(cardId, visitHistory(input), input);
    }
    const kept = this.historySpecs.get(cardId) ?? new Map<string, { commit: string; at: string; text: string }>();
    const needed = specReadsNeeded(input).filter((r) => !kept.has(r.entryId) && r.branch !== null);
    const found = new Map<string, boolean>();
    for (const { entryId, before, branch, path } of needed) {
      if (!found.has(branch!)) found.set(branch!, await this.deps.git.hasBranch(root, branch!).catch(() => false));
      if (!found.get(branch!)) continue;
      try {
        const read = await this.deps.git.fileBefore(root, branch!, path, before);
        if (read) kept.set(entryId, read);
      } catch (error) {
        this.log(`Can't read the spec of card ${cardId} before ${before}: ${(error as Error).message}`);
      }
    }
    // The card may have been deleted while git ran: keep nothing for it then.
    if (kept.size > 0 && this.db.getCard(cardId)) this.historySpecs.set(cardId, kept);
    else this.historySpecs.delete(cardId);
    return this.withTime(cardId, visitHistory(input, kept), input);
  }

  /**
   * History's Where the time went: each visit's split into Claude working and waiting for you, the card's totals and
   * every size it had (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, On History).
   */
  private withTime(cardId: string, history: CardVisits, rows: { visits: VisitRow[]; turns: TurnRow[] }): CardVisits {
    const input = this.timeInput(cardId, rows.visits, rows.turns);
    const times = visitTimes(input);
    return {
      ...history,
      // A visit the card was paused in carries its stay less those hours; any other reads its whole window.
      visits: history.visits.map((v) => {
        const t = times.get(v.id);
        if (!t) return { ...v, time: null };
        const { worked, waited, stayed, paused } = t;
        return { ...v, time: paused > 0 ? { worked, waited, stayed } : { worked, waited } };
      }),
      time: cardTime(input),
      sizes: this.sizesOf(cardId, { all: true }),
    };
  }

  /** One session's whole feed, read from its transcript now. A session of another card is no session of this one. */
  async sessionFeed(cardId: string, sessionId: string): Promise<SessionFeed> {
    this.requireCard(cardId);
    const session = this.db.getSession(sessionId);
    if (!session || session.cardId !== cardId) throw new HttpError(404, "No such session on this card.");
    const reader = this.deps.transcripts ?? NO_TRANSCRIPTS;
    const [info, messages] = session.cwd
      ? await Promise.all([reader.info(session.id, session.cwd), reader.messages(session.id, session.cwd)])
      : [null, []];
    const turns = this.db.turnsFor(session.id);
    const summary = this.sessionSummary(session, turns, info?.title ?? null, info !== null || messages.length > 0);
    const notResumable = summary.transcript === "gone" ? "The transcript is gone."
      : summary.transcript === "never-written" ? "The transcript was never written."
        : !session.cwd || !existsSync(session.cwd)
          ? "The worktree is gone, and Claude Code files a session under the folder it ran in."
          : null;
    return {
      session: summary,
      cwd: session.cwd,
      model: newestModel(messages.filter((m) => !m.parent_tool_use_id)),
      resumable: notResumable === null,
      notResumable,
      entries: summary.transcript === "there"
        ? buildFeed(messages, turns, { running: session.turnRunning, cwd: session.cwd, yours: this.yourChatTexts(cardId) })
        : [],
    };
  }

  /** Everything you wrote in the card's chat, in any lane: the feed credits you only with these (buildFeed's `yours`). */
  private yourChatTexts(cardId: string): string[] {
    return this.db.eventsOf(cardId, ["chat"], { all: true }).filter((e) => e.data?.from === "you").map((e) => String(e.data.text ?? ""));
  }

  /**
   * A session as the list shows it. Its transcript is there when the reader finds it; a running session whose first
   * turn hasn't written anything yet is there too, with nothing in it so far. Otherwise it was never written, when its
   * first turn never created it, or else it's gone.
   */
  private sessionSummary(session: SessionRow, turns: TurnRow[], title: string | null, found: boolean): SessionSummary {
    const transcript: TranscriptState = found || session.turnRunning ? "there" : session.existsYet ? "gone" : "never-written";
    // Any open question or permission of its own, the keeper's on the spec writer's session included.
    const asking = this.db.openPendingForSession(session.id).length > 0;
    return {
      id: session.id, asking, role: session.role, lane: session.lane, label: session.label, kind: session.kind,
      startedAt: session.startedAt, running: session.turnRunning, title, transcript,
      turns: turns.length ? turns.length : null,
      rides: RIDES
        .map(({ who, label }) => ({ who, count: turns.filter((t) => t.label?.startsWith(label)).length }))
        .filter((r) => r.count > 0),
    };
  }

  /** The project chat the card was made from, while it exists. */
  private fromChat(card: CardRow): CardDetail["fromChat"] {
    const chat = card.chatId ? this.db.getChat(card.chatId) : undefined;
    return chat ? { id: chat.id, title: chat.title } : null;
  }

  /**
   * Every role, as the Role prompts page shows it: each file in roles/ read now, with what ROLE_TURNS adds, and the
   * roles still to be written (docs/specs/2026-11-27-role-prompts-page.md, Backend).
   */
  roles(): RolesResponse {
    const knownLane = (lane: string | undefined): Lane | null =>
      LANES.some((l) => l.id === lane) ? (lane as Lane) : null;
    const empty = { model: null, kind: null, instructions: "", extras: [], report: null, tools: [], taskTools: false };
    const entries = this.deps.listRoles?.() ?? [];
    const roles: RoleInfo[] = entries.map((entry): RoleInfo => {
      if ("error" in entry) return { name: entry.name, lane: null, ...empty, error: entry.error };
      const { role } = entry;
      const turn = ROLE_TURNS[entry.name] ?? {};
      return {
        name: entry.name,
        lane: knownLane(role.lane),
        model: role.model,
        ...(role.effort ? { effort: role.effort } : {}),
        kind: role.kind,
        // The role's own text; the shared files it gets are listed by id, and the page shows them on their own.
        instructions: role.own ?? role.instructions,
        ...(role.shared?.length ? { shared: role.shared } : {}),
        ...(turn.ridesIn ? { ridesIn: turn.ridesIn } : {}),
        extras: (turn.specFormat ?? []).map((file) => join(this.deps.specFormatDir, file)),
        report: turn.report ?? null,
        tools: (turn.tools ?? []).map((name) => describeHiveTool(name, entry.name === "project-chat" ? undefined : "card")),
        taskTools: turn.taskTools ?? false,
        ...(turn.browser ? { browser: true } : {}),
      };
    });
    for (const planned of PLANNED_ROLES) {
      if (!entries.some((entry) => entry.name === planned.name)) {
        roles.push({ name: planned.name, lane: planned.lane, ...empty, planned: true });
      }
    }
    // Lanes in board order; within a lane its own role first, then by name; roles with no lane last, by name.
    const laneIndex = (lane: Lane | null) => (lane ? LANES.findIndex((l) => l.id === lane) : LANES.length);
    const ownFirst = (role: RoleInfo) => (role.lane && LANE_ROLE[role.lane] === role.name ? 0 : 1);
    roles.sort((a, b) =>
      laneIndex(a.lane) - laneIndex(b.lane) || ownFirst(a) - ownFirst(b) || a.name.localeCompare(b.name));
    return this.deps.listShared ? { roles, shared: this.deps.listShared() } : { roles };
  }

  /**
   * The card for its page. A landed card's worktree is gone, so its spec is first read from the commit it landed as
   * (docs/specs/2026-11-27-later-lane-artifacts.md, A landed card's spec).
   */
  async cardForPage(id: string): Promise<CardDetail> {
    await this.readLandedSpec(id);
    return this.card(id);
  }

  /**
   * Reads a landed card's spec from its landed commit, once. A failed read isn't kept, so the next fetch tries again;
   * it answers why it failed, or null.
   */
  private async readLandedSpec(cardId: string): Promise<string | null> {
    const card = this.requireCard(cardId);
    if (!card.landed || card.worktreePath || !card.specPath || this.landedSpecs.has(cardId)) return null;
    const root = this.db.getProject(card.projectId)?.path;
    if (!root) return null;
    try {
      this.landedSpecs.set(cardId, await this.deps.git.fileAt(root, card.landed.commit, card.specPath));
      return null;
    } catch (error) {
      this.log(`Can't read the landed spec of card ${cardId}: ${(error as Error).message}`);
      return (error as Error).message;
    }
  }

  /**
   * A landed card's spec for read_card. A card that landed with a step still owed keeps its worktree, at the landed
   * commit, so its spec is the file there.
   */
  private async landedSpecText(card: CardRow): Promise<{ text: string } | { error: string }> {
    const error = await this.readLandedSpec(card.id);
    const text = card.worktreePath ? readSpec(card.worktreePath, card.specPath!).text : this.landedSpecs.get(card.id) ?? null;
    return text === null ? { error: error ?? "the file isn't there." } : { text };
  }

  /** A landed card's spec as read from its landed commit: reviewed and signed off before it landed. */
  /** A Dropped card's spec: the copy Drop stored as its newest `spec` event, or null when it had no text then. */
  private droppedSpec(card: CardRow): SpecInfo | null {
    const copy = this.db.eventsOf(card.id, ["spec"]).at(-1);
    if (!copy || typeof copy.data?.text !== "string") return null;
    return {
      path: String(copy.data.path ?? card.specPath ?? ""), text: copy.data.text, review: "fresh", signoffAfterReview: false,
      signoffAfterAnswers: false, retelling: this.retellingOf(card, copy.data.text),
    };
  }

  private landedSpec(card: CardRow): SpecInfo | null {
    const text = card.landed && !card.worktreePath && card.specPath ? this.landedSpecs.get(card.id) : undefined;
    return text === undefined
      ? null
      : {
          path: card.specPath!, text, review: "fresh", signoffAfterReview: false, signoffAfterAnswers: false,
          retelling: this.retellingOf(card, text),
        };
  }

  /**
   * The card's stored retelling for a spec text read without its file's hash, such as a landed or dropped copy:
   * `current` while the text is the one the reviewer read, compared as LF and as CRLF.
   */
  private retellingOf(card: CardRow, text: string): SpecRetelling | null {
    return card.retelling ? { text: card.retelling.text, current: sameSpecText(text, card.retelling.hash) } : null;
  }

  /**
   * What the later lanes produced, newest round first, from the event rows written as each round finished
   * (docs/specs/2026-11-27-later-lane-artifacts.md, Where it comes from).
   */
  private history(cardId: string): CardHistory {
    const rows = this.db.eventsOf(cardId, ["plan", "build", "check", "feedback", "accept"]);
    const newestFirst = (type: string) => rows.filter((r) => r.type === type).map((r) => r.data).reverse();
    // Feedback that started an amendment shows as that amendment's round (docs/specs/2026-11-28-try-it-send-back.md).
    const amendments = new Map(this.db.amendmentsFor(cardId).map((a) => [a.id, a]));
    const feedback: TryItRound[] = newestFirst("feedback").map((d): TryItRound => {
      const amendment = typeof d.amendment === "string" ? amendments.get(d.amendment) : undefined;
      return amendment ? { kind: "amendment", amendment: amendmentInfo(amendment) } : { kind: "feedback", text: String(d.text) };
    });
    // One acceptance, on top, and only while it's the last word: one that Back to Try it undid isn't shown.
    const lastTryIt = rows.filter((r) => r.type === "feedback" || r.type === "accept").at(-1);
    return {
      plans: newestFirst("plan"),
      builds: newestFirst("build").map((d) => ({
        summary: d.summary, departures: d.departures ?? [], issues: d.issues ?? [], decisions: d.decisions ?? [],
      })),
      checks: newestFirst("check").map((d) => ({
        round: d.round, summary: d.summary, bugs: d.bugs ?? [], smallBugs: d.smallBugs ?? [], issues: d.issues ?? [],
        tester: testerOf(d.tester),
      })),
      tryit: lastTryIt?.type === "accept" ? [{ kind: "accepted" }, ...feedback] : feedback,
    };
  }

  /** The chat of every lane before the current one that has any (docs/specs/2026-11-27-card-lane-artifacts.md). */
  private pastChats(cardId: string, current: Lane): Partial<Record<Lane, ChatItem[]>> {
    return this.db.chatsByLane(cardId, lanesBefore(current));
  }

  // ---------- projects ----------

  /**
   * Add the folder at `path` as a project, or say why not (docs/specs/2026-11-28-folder-autocomplete-and-git-init-when-ad.md,
   * revising docs/changelog/2026-11-26-projects-always-git.md): a repo's top folder is added as it is; an empty folder, or
   * a top with no commits and no files, gets an empty first commit on main. A missing folder answers `{ missing }`
   * until `create` says to make it. Anything inside a repo, and a non-repo folder with files, is refused.
   */
  async addProject(path: unknown, create = false): Promise<{ missing: string } | null> {
    if (typeof path !== "string") throw new HttpError(400, RELATIVE_PATH);
    const where = await failingAs400(() => classifyFolder(path, this.home, this.deps.git));
    switch (where.kind) {
      case "relative":
        throw new HttpError(400, RELATIVE_PATH);
      case "network":
        throw new HttpError(400, NETWORK_PATH);
      case "file":
      case "worktree":
      case "inside-repo":
      case "git-data":
      case "has-files":
        throw new HttpError(400, refusal(where));
      case "repo-top":
        this.refuseKnown(where.path);
        if (where.empty) await failingAs400(() => this.deps.git.initEmptyRepo(where.path));
        else if (!(await this.deps.git.hasBranch(where.path, "main"))) {
          throw new HttpError(400, `${where.path} has no main branch. Cards start from main.`);
        }
        this.insertProject(where.path);
        return null;
      case "empty":
        this.refuseKnown(where.path);
        await failingAs400(() => this.deps.git.initEmptyRepo(where.path));
        this.insertProject(where.path);
        return null;
      case "missing": {
        const { parent, missing } = where;
        if (parent.kind === "worktree") throw new HttpError(400, insideRepo(missing, parent.repo, parent.addable));
        if (parent.kind === "inside-repo") throw new HttpError(400, insideRepo(missing, parent.repo));
        if (parent.kind === "repo-top") throw new HttpError(400, insideRepo(missing, parent.path));
        if (parent.kind === "git-data") throw new HttpError(400, refusal({ kind: "git-data", path: missing }));
        if (parent.kind === "file") throw new HttpError(400, refusal(parent));
        // A project whose folder was removed: the missing path is in the stored form (real parent plus the tail).
        this.refuseKnown(missing);
        if (!create) return { missing };
        const real = await failingAs400(async () => {
          mkdirSync(missing, { recursive: true });
          await this.deps.git.initEmptyRepo(missing);
          return realpathSync(missing);
        });
        this.refuseKnown(real);
        this.insertProject(real);
        return null;
      }
    }
  }

  private refuseKnown(root: string): void {
    if (this.db.getProjectByPath(root)) throw new HttpError(409, `${root} is already a project.`);
  }

  private insertProject(root: string): void {
    // Picked after the git awaits, just before the insert, so two adds in a row see each other's colors.
    const color = nextProjectColor(this.db.listProjects().map((p) => p.color));
    const icon = nextProjectIcon(this.db.listProjects().map((p) => p.icon));
    const project = { id: randomUUID(), name: basename(root), path: root, trustWarning: false, color, icon, notify: true };
    this.db.insertProject(project);
    this.deps.hub.emit({ type: "project.updated", project: projectSummary(project) });
    void this.checkTrust(project.id); // the row warns once the probe is back; adding doesn't wait for it
    void this.deps.rulebooks?.refresh(project.id);
  }

  /** The project's rulebook as last read, or null: what its sessions' rules come from. */
  private rulebookOf(projectId: string) {
    return this.deps.rulebooks?.get(projectId) ?? null;
  }

  /** A rider role's own rules, then a blank line, to follow its instructions at the top of a message; nothing without. */
  private riderLines(projectId: string, role: string): string[] {
    const rules = riderRules(this.rulebookOf(projectId), role);
    return rules ? [rules, ""] : [];
  }

  /** Run the trust probe and set the project's warning (spec: the trust probe). */
  async checkTrust(projectId: string): Promise<void> {
    const project = this.db.getProject(projectId);
    if (!project || this.removingProjects.has(projectId)) throw new HttpError(404, "No such project.");
    const hasClaudeMd = ["CLAUDE.md", join(".claude", "CLAUDE.md")].some((f) => existsSync(join(project.path, f)));
    let warning = false;
    if (hasClaudeMd) {
      try {
        warning = !(await this.deps.probe.loadsProjectClaudeMd(project.path));
      } catch (error) {
        this.log(`Trust probe failed for ${project.path}: ${(error as Error).message}`);
        return; // can't tell; leave the warning as it was
      }
    }
    // The probe takes a while: a project removed meanwhile stays gone, and one recolored keeps its new color.
    const now = this.db.getProject(projectId);
    if (!now || this.removingProjects.has(projectId)) return;
    this.db.setTrustWarning(project.id, warning);
    this.deps.hub.emit({ type: "project.updated", project: projectSummary({ ...now, trustWarning: warning }) });
  }

  /** Every project, in board order (GET /api/projects). */
  projects(): ProjectsResponse {
    return { projects: this.db.listProjects().map(projectSummary) };
  }

  /**
   * Reorders the projects (PUT /api/projects/order): `shown` is the order of the ones the page shows, fitted into the
   * places they hold so a hidden project keeps its own (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md).
   */
  reorderProjects(shown: unknown): ProjectsResponse {
    if (!Array.isArray(shown) || shown.some((id) => typeof id !== "string") || new Set(shown).size !== shown.length) {
      throw new HttpError(400, "projectIds must be a list of distinct project ids.");
    }
    const stored = this.db.listProjects().map((p) => p.id);
    const next = fillSlots(stored, shown as string[]);
    if (next.some((id, i) => id !== stored[i])) {
      this.db.setProjectOrder(next);
      this.deps.hub.emit({ type: "projects.reordered", projectIds: next });
    }
    return this.projects();
  }

  /** A project being removed counts as gone at the public entry points (the routes ask before calling in). */
  isRemoving(projectId: string): boolean {
    return this.removingProjects.has(projectId);
  }

  /**
   * Changes a project (PATCH /api/projects/:id): its color, to any palette key, one another project uses included, its
   * notification switch, or both. The switch is still stored but no notifier reads it: every project notifies
   * (docs/changelog/2026-12-05-no-projects-filter-on-the-phone-and-every-project-notifies.md). Everything is checked
   * before anything is saved, and one `project.updated` follows.
   */
  updateProject(projectId: string, body: UpdateProjectBody): ProjectSummary {
    const project = this.db.getProject(projectId);
    if (!project || this.removingProjects.has(projectId)) throw new HttpError(404, "No such project.");
    const patch = (body ?? {}) as Record<string, unknown>;
    const hasColor = patch.color !== undefined;
    const hasIcon = patch.icon !== undefined;
    const hasNotify = patch.notify !== undefined;
    const hasLand = patch.landByItself !== undefined;
    if (!hasColor && !hasIcon && !hasNotify && !hasLand) throw new HttpError(400, "Send a color, an icon or a switch.");
    if (hasLand && typeof patch.landByItself !== "boolean") throw new HttpError(400, "landByItself must be true or false.");
    if (hasColor && !isProjectColor(patch.color)) throw new HttpError(400, "Pick one of the palette's colors.");
    if (hasIcon && !isProjectIcon(patch.icon)) throw new HttpError(400, "Pick one of the project icons.");
    if (hasNotify && typeof patch.notify !== "boolean") throw new HttpError(400, "notify must be true or false.");
    let next = project;
    if (hasColor) {
      const color = patch.color as ProjectColor;
      this.db.setProjectColor(projectId, color);
      next = { ...next, color };
    }
    if (hasIcon) {
      const icon = patch.icon as ProjectIcon;
      this.db.setProjectIcon(projectId, icon);
      next = { ...next, icon };
    }
    if (hasNotify) {
      const notify = patch.notify as boolean;
      this.db.setProjectNotify(projectId, notify);
      next = { ...next, notify };
    }
    if (hasLand) {
      const landByItself = patch.landByItself as boolean;
      this.db.setProjectLandByItself(projectId, landByItself);
      next = { ...next, landByItself };
    }
    const summary = projectSummary(next);
    this.deps.hub.emit({ type: "project.updated", project: summary });
    return summary;
  }

  /**
   * The files an @ list searches (docs/changelog/2026-12-23-file-list-with-at.md): a card's worktree
   * while it has one, else its project's main (an idea, a parked or a landed card); a project's checkout or its main.
   * A git that can't answer gives an empty list, never an error.
   */
  async filesFor(source: FileSource, query: string): Promise<FileMatches> {
    let projectId: string;
    let from: FileMatches["from"];
    let worktree: string | null = null;
    if ("cardId" in source) {
      const card = this.db.getCard(source.cardId);
      if (!card || this.deleting.has(card.id)) throw new HttpError(404, "No such card.");
      projectId = card.projectId;
      worktree = card.worktreePath || null;
      from = worktree ? "worktree" : "base";
    } else {
      projectId = source.projectId;
      from = source.from;
    }
    const project = this.db.getProject(projectId);
    if (!project || this.removingProjects.has(projectId)) throw new HttpError(404, "No such project.");
    const dir = worktree ?? (from === "checkout" ? project.path : null);
    const list = await (dir ? this.projectFiles.worktree(dir) : this.projectFiles.base(project.path)).catch(() => prepareFiles([]));
    return { ...searchFiles(list, query, FILE_MATCH_LIMIT), from, projectName: project.name };
  }

  /**
   * The commands a `/` list offers (docs/changelog/2026-12-23-command-list-with-slash.md): Claude Code's own for a card's
   * worktree, none while it has no worktree, or for a project's checkout, where its chats run.
   */
  async commandsFor(source: CommandSource): Promise<CommandList> {
    const card = "cardId" in source ? this.db.getCard(source.cardId) : null;
    if ("cardId" in source && (!card || this.deleting.has(card.id))) throw new HttpError(404, "No such card.");
    const projectId = "cardId" in source ? card!.projectId : source.projectId;
    const project = this.db.getProject(projectId);
    // A project being removed is gone to its cards' lists too: no read starts in a worktree about to go.
    if (!project || this.removingProjects.has(projectId)) throw new HttpError(404, "No such project.");
    const dir = !card ? project.path : this.hasWorktree(card) ? card.worktreePath! : null;
    return { commands: dir && this.deps.commands ? await this.deps.commands.list(dir) : [] };
  }

  /**
   * The cards a box offers after `/hive:read` (GET /api/cards/:id/readable-cards and /api/projects/:id/readable-cards):
   * what list_cards lists for the project, without the card that asks, newest first by when it landed or was dropped,
   * else by when it was made.
   */
  readableCards(source: CommandSource): ReadableCards {
    const asking = "cardId" in source ? this.db.getCard(source.cardId) : null;
    if ("cardId" in source && (!asking || this.deleting.has(asking.id))) throw new HttpError(404, "No such card.");
    const projectId = "cardId" in source ? asking!.projectId : source.projectId;
    if (!this.db.getProject(projectId) || this.removingProjects.has(projectId)) throw new HttpError(404, "No such project.");
    const cards = this.cardReads.projectCards(projectId)
      .filter((card) => card.id !== asking?.id)
      .map((card) => ({ id: card.id, title: card.title, lane: card.lane, at: this.cardReads.endedAt(card) ?? card.createdAt }));
    // The sort is stable, so equal times keep the board's order.
    return { cards: cards.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)) };
  }

  /**
   * What removing the project would delete (GET /api/projects/:id/removal): its cards, and how many of them have work
   * that isn't on main. Nothing fetches, so the confirm opens at once; the count is a warning, not a promise.
   */
  async projectRemoval(projectId: string): Promise<ProjectRemoval> {
    const project = this.db.getProject(projectId);
    if (!project || this.removingProjects.has(projectId)) throw new HttpError(404, "No such project.");
    const cards = this.db.listCards({ binned: true }).filter((card) => card.projectId === projectId);
    let base: string | null;
    try {
      base = await this.deps.git.knownBase(project.path);
    } catch {
      base = null; // every card with a branch then counts: git can't answer for it
    }
    let unlanded = 0;
    for (const card of cards) if (await this.hasUnlandedWork(project.path, card, base)) unlanded++;
    const chats = this.db.listChats(projectId);
    const chatFiles = chats.reduce((sum, chat) => {
      const { files, more } = this.deps.chats?.files?.(chat.id) ?? { files: [], more: 0 };
      return sum + files.length + more;
    }, 0);
    return { cards: cards.length, unlanded, chats: chats.length, ...(chatFiles > 0 ? { chatFiles } : {}) };
  }

  /**
   * The project's Ideas page (GET /api/projects/:id/ideas): its cards in Ideas in the Board's order, oldest first, each
   * with its whole text and the chat it came from while that chat exists. A card being deleted is left out, as Home
   * leaves it out (docs/specs/2026-11-30-chat-and-ideas-on-home-s-project-heading.md, The route).
   */
  projectIdeas(projectId: string): ProjectIdeas {
    const project = this.db.getProject(projectId);
    if (!project || this.removingProjects.has(projectId)) throw new HttpError(404, "No such project.");
    const cards = this.db.listCards().filter((card) => !this.deleting.has(card.id));
    const chain = chainCards(cards);
    const projects = this.db.listProjects();
    const ideas = cards
      .filter((card) => card.projectId === projectId && card.lane === "ideas")
      .map((card) => ({
        card: this.summaryOf(card), text: card.ideaText, fromChat: this.fromChat(card),
        deletedWith: deletedWith(card.id, chain, projects),
      }));
    return { project: projectSummary(project), ideas };
  }

  /** What the project is, from its checkout's concept or README (GET /api/projects/:id/about), read now. */
  async projectAbout(projectId: string): Promise<ProjectAbout> {
    const project = this.db.getProject(projectId);
    if (!project || this.removingProjects.has(projectId)) throw new HttpError(404, "No such project.");
    return { about: await readAbout(project.path) };
  }

  /**
   * A card's branch tip isn't on the base, or its worktree has uncommitted changes. Ideas and Done cards never count,
   * decided by lane: an idea has no branch yet, and a landed card's row still names the branch it had. A card git
   * can't answer for counts.
   */
  private async hasUnlandedWork(root: string, card: CardRow, base: string | null): Promise<boolean> {
    // A Dropped card's work is on its kept branches until the sweep deletes them
    // (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Readers that take Done as on main).
    if (card.dropped) return card.dropped.branchesGone === null;
    // A card that landed with a step still owed has its work on main, and no branch.
    if (card.lane === "done" || card.landed !== null) return false;
    // A branch an earlier start was parked on counts too (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md).
    const old = this.parkedBranches(card.id).filter((b) => b !== card.branch);
    const current = card.lane !== "ideas" && card.branch ? card.branch : null;
    if (!current && old.length === 0) return false;
    if (!base) return true;
    try {
      for (const branch of old) {
        if ((await this.deps.git.hasBranch(root, branch)) && !(await this.deps.git.isOn(root, branch, base))) return true;
      }
      if (!current) return false;
      if (!(await this.deps.git.isOn(root, current, base))) return true;
      if (!card.worktreePath || !existsSync(card.worktreePath)) return false;
      return (await this.deps.git.worktreeStatus(card.worktreePath)).length > 0;
    } catch {
      return true;
    }
  }

  /**
   * Removes the project from the hive: each of its cards is deleted as Delete card does, one after another, then its
   * project chats, then the project row. The repo's folder, its main and your checkout stay as they are. Refused while a
   * card of the project lands, moves or is being deleted
   * (docs/specs/2026-11-28-project-colors-on-a-new-projects-page.md, Removing).
   */
  async removeProject(projectId: string): Promise<{ left: string[] }> {
    const project = this.db.getProject(projectId);
    if (!project || this.removingProjects.has(projectId)) throw new HttpError(404, "No such project.");
    // Its cards in the bin go for good with it.
    const cards = this.db.listCards({ binned: true }).filter((card) => card.projectId === projectId);
    // Every refusal is checked before anything changes, and the marks below are set in the same tick.
    if (this.landingProjects.has(projectId)) {
      throw new HttpError(409, "A card of this project is landing on main. Wait for it to finish.");
    }
    if (cards.some((card) => this.moving.has(card.id))) {
      throw new HttpError(409, "A card of this project is moving. Try again in a moment.");
    }
    if (cards.some((card) => this.pressing.has(card.id))) {
      throw new HttpError(409, "Land on main is still checking a card of this project. Try again in a moment.");
    }
    if (cards.some((card) => this.deleting.has(card.id))) {
      throw new HttpError(409, "A card of this project is being deleted. Try again in a moment.");
    }
    this.removingProjects.add(projectId);
    const endWork = this.inFlight();
    try {
      return await this.removeProjectNow(projectId, cards);
    } finally {
      endWork();
    }
  }

  private async removeProjectNow(projectId: string, cards: CardRow[]): Promise<{ left: string[] }> {
    // Every card is marked as going, and every running turn of every card is interrupted now, not when the loop below
    // reaches its card: a later card's sessions would otherwise keep writing in a worktree that's about to go.
    for (const card of cards) this.markDeleting(card.id);

    const left: string[] = [];
    let deleted = 0;
    try {
      for (const { id } of cards) {
        const card = this.db.getCard(id, { binned: true });
        if (card) {
          const result = await this.deleteCardNow(card);
          left.push(...result.left.map((line) => `${card.title}: ${line}`));
        }
        deleted++;
      }
      // The project's chats go too, once its cards have: their rows reference the project.
      for (const chat of this.db.listChats(projectId)) {
        if (this.deps.chats) this.deps.chats.delete(chat.id);
        else this.images.unlink(this.db.deleteChat(chat.id));
      }
      this.db.deleteProject(projectId);
    } catch (error) {
      this.restoreAfterFailedRemoval(projectId, cards.slice(deleted).map((card) => card.id));
      throw error;
    }
    this.deps.rulebooks?.forget(projectId);
    this.mainWrites.forget(projectId);
    this.removingProjects.delete(projectId);
    this.deps.hub.emit({ type: "project.deleted", projectId });
    if (cards.some((card) => card.binned)) this.emitBin();
    return { left };
  }

  /**
   * A removal stopped by an unexpected error: the cards already deleted stay deleted, and the project and the rest are
   * unmarked. A remaining card whose turn was interrupted, or whose background start stood down, stored no report and
   * no chat: it's put back the way a cut-off turn is, with its session not running and a line with Retry. A turn still
   * running keeps its `stopping` entry, so its end reads as a Stop.
   */
  private restoreAfterFailedRemoval(projectId: string, remaining: string[]): void {
    this.removingProjects.delete(projectId);
    for (const cardId of remaining) {
      this.deleting.delete(cardId);
      this.deletingTurns.delete(cardId);
      const card = this.db.getCard(cardId);
      if (!card) continue;
      let cutOff = false;
      for (const session of this.db.sessionsFor(cardId)) {
        if (!session.turnRunning || this.turns.has(session.id)) continue;
        this.db.updateSession(session.id, { turnRunning: false });
        cutOff = true;
      }
      if (this.anyTurnRunning(cardId) || (!cutOff && card.state !== "working")) continue;
      this.addError(cardId, card.lane, "The last turn was cut off when removing the project failed. Retry carries on.",
        ["retry"]);
      this.setState(cardId, "needs-you");
      this.deps.hub.emit({ type: "turn.ended", cardId });
    }
  }

  // ---------- cards and moves ----------

  /**
   * A new idea. Made from a project chat (`chatId`), the card gets a copy of the chat's messages so far, from you and
   * from Claude, as its Ideas chat, and the chat's draft form closes
   * (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md, Into the card).
   */
  createCard(
    projectId: string, title: string, text: string, chatId?: string | null, cardId?: string, waitsFor: string[] = [],
  ): CardSummary {
    const { id, fromChat } = this.insertIdea(projectId, title, text, chatId, cardId, () => null, waitsFor);
    this.emitCard(id);
    // Each card it waits for gets the idea in its waitedBy.
    for (const waited of waitsFor) this.emitCard(waited);
    if (fromChat !== null) this.deps.chats?.ideaMade(fromChat, title.trim(), id);
    return this.summary(id);
  }

  /**
   * Add & start: adds the idea as createCard does, then makes Start's move to Refine
   * (docs/specs/2026-11-30-add-start-in-new-idea.md). The add is quiet: no `card.updated` and no chat note until the
   * move has ended, so the idea doesn't flash into Ideas while its worktree is made. A chat's draft waits on the card
   * from the insert on, as `start-failed` with no reason yet. A failed start still answers with the card, in Ideas
   * with its `moveError`, so the page keeps its id for Start.
   */
  async createAndStart(
    projectId: string, title: string, text: string, chatId?: string | null, cardId?: string, waitsFor: string[] = [],
  ): Promise<CardSummary> {
    // An idea that waits can't start, so nothing is added (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md).
    if (waitsFor.length > 0) this.refuseStartWithWaits(projectId, waitsFor);
    const { id, fromChat } = this.insertIdea(projectId, title, text, chatId, cardId, (cardId) => ({
      status: "start-failed", kind: "idea", title: title.trim(), text: text.trim(), reason: "", cardId, phases: [],
    }));
    // In the same tick as the insert, so nothing can move or delete the card in between: moveCard marks it moving
    // before its first await.
    const move = this.moveCard(id, "refine");
    try {
      await move;
    } catch (error) {
      // enterRefine stores git's and the role file's reasons itself; anything else still shows on the idea.
      const card = this.db.getCard(id);
      if (card && card.lane === "ideas" && !card.moveError) {
        this.db.updateCard(id, { moveError: (error as Error)?.message || String(error) });
        this.emitCard(id);
      }
    }
    const card = this.requireCard(id);
    const started = card.lane !== "ideas";
    if (fromChat !== null) {
      if (!started) this.deps.chats?.ideaStartFailed(fromChat, id, card.moveError ?? "");
      this.deps.chats?.ideaMade(fromChat, title.trim(), id, started);
    }
    return this.summary(id);
  }

  /**
   * createCard's checks and insert, for both kinds of add. A card made from a chat copies the chat's messages, and
   * the chat's draft becomes what `draft` returns for the new card's id (null closes the form), without telling the
   * page: the caller does that. `cardId` is an id the page chose, so it can look the card up after a lost answer; a
   * card that already has it was added by an earlier request, and nothing is added again.
   */
  private insertIdea(
    projectId: string, title: string, text: string, chatId: string | null | undefined, cardId: string | undefined,
    draft: (cardId: string) => IdeaDraft | null, waitsFor: string[] = [],
  ): { id: string; fromChat: string | null } {
    const fromChat = this.checkIdeaAdd(projectId, title, text, chatId, cardId, waitsFor);
    const id = cardId ?? randomUUID();
    this.db.transaction(() => {
      this.writeIdea(id, projectId, title, text, fromChat, waitsFor);
      if (fromChat !== null) this.db.updateChat(fromChat, { draft: draft(id) });
    });
    return { id, fromChat };
  }

  /**
   * The chat's own add_idea: one idea in the chat's project, with the chat's copy and its "Made an idea" note, as
   * createCard gives it. It leaves the chat's draft form alone, open or waiting on an Add & start, since those rules
   * are the form's own (docs/specs/2026-12-08-project-chat-adds-ideas-when-you-ask.md, The hive's side).
   */
  addIdeaFromChat(chatId: string, title: string, text: string, waits: string[] = []): CardSummary {
    const chat = this.db.getChat(chatId);
    if (!chat) throw new HttpError(404, "No such chat.");
    const projectId = chat.projectId;
    const waitsFor = waitIds(waits) ?? [];
    this.checkIdeaAdd(projectId, title, text, chatId, undefined, waitsFor, true);
    this.refuseRepeat(chatId, [{ title, text }]);
    const id = randomUUID();
    this.db.transaction(() => this.writeIdea(id, projectId, title, text, chatId, waitsFor));
    this.emitCard(id);
    for (const waited of waitsFor) this.emitCard(waited);
    this.deps.chats?.ideaMade(chatId, title.trim(), id);
    return this.summary(id);
  }

  // ---------- a project chat's other tools (docs/changelog/2026-12-23-project-chat-starts-and-edits-ideas.md) ----------

  /**
   * What a project chat's tools beside add_idea do. The two that read, list_cards and read_card, are CardReads'. The
   * others each go the button's own way, so every check and refusal is the page's. A refusal is thrown: ProjectChats
   * answers it in text.
   */
  chatTools(chatId: string): ChatTools {
    return {
      listCards: async () => this.cardReads.cardList(this.requireChat(chatId).projectId, { chatId }),
      readCard: async ({ card }) => this.cardReads.readCardText(this.requireChat(chatId).projectId, card),
      addPhases: (input) => this.addPhasesFromChat(chatId, input),
      startIdea: ({ card }) => this.startIdeaFromChat(chatId, card),
      editIdea: async (input) => this.editIdeaFromChat(chatId, input),
    };
  }

  private requireChat(chatId: string): ChatRow {
    const chat = this.db.getChat(chatId);
    if (!chat) throw new HttpError(404, "No such chat.");
    return chat;
  }

  /**
   * A message can reach a chat twice, sent again when the plan's limit lifts or after Esc, when its tools have acted on
   * it already. So a chat's own add refuses an idea with the title and text of one it made, whatever lane that card is
   * in now, and adds nothing of the call.
   */
  private refuseRepeat(chatId: string, ideas: readonly { title: string; text: string }[]): void {
    // Its pictures are stored anew by every call, so the words alone say whether it's the same idea.
    const words = (text: string) => splitImages(text).words;
    const made = this.db.cardsFromChat(chatId).filter((card) => !card.dropped && !this.deleting.has(card.id));
    for (const idea of ideas) {
      if (!made.some((card) => card.ideaTitle === idea.title.trim() && words(card.ideaText) === words(idea.text))) continue;
      throw new HttpError(409, ideas.length > 1 ? `“${idea.title.trim()}” was already added.` : "That idea was already added.");
    }
  }

  private async addPhasesFromChat(chatId: string, input: AddPhasesInput): Promise<string> {
    const waitsFor = waitIds(input.waitsFor) ?? [];
    const { cards } = await this.createPhases(chatId, { phases: input.phases, waitsFor }, "tool");
    return [
      `Added ${cards.length === 1 ? "1 phase" : `${cards.length} phases`} to the Ideas lane, each waiting for the one before it:`,
      ...cards.map((card, i) => `${i + 1}. “${card.title}”, id ${card.id}`),
    ].join("\n");
  }

  /** The idea a chat's start or edit names: it's there, it came from this chat, and it's still in Ideas. */
  private ideaOfChat(chatId: string, cardId: string): CardRow {
    const card = this.db.getCard(cardId);
    if (!card || this.deleting.has(card.id) || card.projectId !== this.requireChat(chatId).projectId) {
      throw new HttpError(404, "There's no such card in this project.");
    }
    if (card.chatId !== chatId) throw new HttpError(409, `“${card.title}” didn't come from this chat.`);
    if (card.lane !== "ideas") throw new HttpError(409, `“${card.title}” has started already: it's in ${laneName(card.lane)}.`);
    return card;
  }

  /** start_idea: Start's own move to Refine, with its refusals, after the card's copy of the chat has caught up. */
  private async startIdeaFromChat(chatId: string, cardId: string): Promise<string> {
    const card = this.ideaOfChat(chatId, cardId);
    this.catchUpChatCopy(card.id, chatId);
    const started = await this.moveCard(card.id, "refine");
    this.deps.chats?.ideaNote(chatId, "Started an idea", started.title, card.id);
    // The plan's limit or a restart holds the product owner's first turn, as it does after a pressed Start.
    const waits = started.waiting || this.deps.gate?.up ? " Its first turn waits for now, and starts by itself." : "";
    return `Started “${started.title}”: it's in ${laneName(started.lane)}.${waits}`;
  }

  /** edit_idea: an idea's Edit. A field left out keeps its value, and the chat's note keeps what the edit replaced. */
  private editIdeaFromChat(chatId: string, input: EditIdeaInput): string {
    const card = this.ideaOfChat(chatId, input.card);
    const title = (input.title ?? card.ideaTitle).trim();
    // The chat reads the idea's images as "(image)", so its new words keep them: only the Ideas page takes one out.
    const { ids } = splitImages(card.ideaText);
    const words = ids.length ? input.text?.replace(/(?:\s*\(image\))+\s*$/, "") : input.text;
    const text = words === undefined ? card.ideaText : joinImages(words, ids);
    const waitsFor = waitIds(input.waitsFor) ?? card.waitsFor;
    const waitsChanged = waitsFor.length !== card.waitsFor.length || waitsFor.some((id) => !card.waitsFor.includes(id));
    const replaced: ReplacedIdea = {
      ...(title !== card.ideaTitle ? { title: card.ideaTitle } : {}),
      ...(text !== card.ideaText ? { text: card.ideaText } : {}),
      ...(waitsChanged ? { waitedFor: this.waitLinks(card).map((link) => link.title ?? "a card that's gone") } : {}),
    };
    if (Object.keys(replaced).length === 0) throw new HttpError(409, "That changes nothing.");
    const changed = this.updateIdea(card.id, { title, text, waitsFor });
    this.catchUpChatCopy(card.id, chatId);
    this.deps.chats?.ideaNote(chatId, "Changed an idea", changed.title, card.id, replaced);
    return [`Changed “${changed.title}”. What it replaced, to put back if the person asks:`, ...replacedLines(replaced)].join("\n");
  }

  /**
   * The chat's messages since the card's copy was made join the copy, so the product owner reads the talk up to the
   * start or the edit you asked for. Each copy keeps its original's time, so the copy's newest time says where it
   * stopped; a fast turn can write two messages in one millisecond, so those of that time are counted.
   */
  private catchUpChatCopy(cardId: string, chatId: string): void {
    const said = (items: ChatItem[]) =>
      items.filter((item) => item.kind === "message" && (item.from === "you" || item.from === "project-chat"));
    const copied = said(this.db.chatFor(cardId, "ideas"));
    const newest = copied.at(-1)?.at ?? "";
    let skip = copied.filter((item) => item.at === newest).length;
    const added: ChatItem[] = [];
    this.db.transaction(() => {
      for (const item of said(this.db.chatItems(chatId))) {
        if (item.kind !== "message" || item.at < newest || (item.at === newest && skip-- > 0)) continue;
        // The copy's images are the card's own, as writeIdea makes them: deleting the chat leaves them whole.
        const text = this.images.cloneInto(item.text, { kind: "card", id: cardId });
        const copy: ChatItem = { kind: "message", id: randomUUID(), at: item.at, from: item.from, text };
        this.db.addEvent(cardId, "chat", { from: copy.from, text: copy.text, lane: "ideas" }, copy.id, copy.at);
        added.push(copy);
      }
    });
    for (const item of added) this.deps.hub.emit({ type: "chat.message", cardId, item });
  }

  /**
   * The checks of an add, in their order. Returns the chat the idea comes from, or null. Nothing is written.
   * `skipFormWait` lets the chat's own add_idea past a form that waits on an Add & start.
   */
  private checkIdeaAdd(
    projectId: string, title: string, text: string, chatId: string | null | undefined, cardId: string | undefined,
    waitsFor: readonly string[], skipFormWait = false,
  ): string | null {
    if (!this.db.getProject(projectId) || this.removingProjects.has(projectId)) throw new HttpError(404, "No such project.");
    if (typeof title !== "string" || !title.trim()) throw new HttpError(400, "Give the idea a title first.");
    if (typeof text !== "string" || !text.trim()) throw new HttpError(400, "Type an idea first.");
    this.checkWaitPicks(waitsFor, null);
    if (cardId !== undefined && cardId !== null) {
      if (typeof cardId !== "string" || !UUID.test(cardId)) throw new HttpError(400, "id must be a UUID.");
      if (this.db.getCard(cardId)) throw new HttpError(409, "That idea was already added.");
    }
    const fromChat = chatId === undefined || chatId === null ? null : typeof chatId === "string" ? chatId : "";
    if (fromChat !== null) {
      const chat = this.db.getChat(fromChat);
      if (!chat) throw new HttpError(404, "No such chat.");
      if (chat.projectId !== projectId) throw new HttpError(409, "That chat is about another project.");
      // The chat's form waits on a card Add & start added: a second add would add the idea twice and orphan it.
      if (!skipFormWait && chat.draft?.status === "start-failed") throw new HttpError(409, START_OR_CLOSE);
    }
    return fromChat;
  }

  /** One idea's rows, inside the caller's transaction: the card, and for one from a chat, the copy of its messages. */
  private writeIdea(
    id: string, projectId: string, title: string, text: string, fromChat: string | null, waitsFor: string[],
  ): void {
    // The idea's own images are the new card's; a refusal rolls the add back (docs/changelog/2026-12-23-pasted-images.md).
    this.claimImages(id, text);
    this.db.insertCard({
      id, projectId, title: title.trim(), ideaTitle: title.trim(), ideaText: text.trim(), lane: "ideas",
      state: "needs-you", branch: null, worktreePath: null, brief: null, moveError: null,
      specPath: null, reviewedSpecHash: null, reviewApplying: false, plan: null, build: null, check: null,
      setup: null, port: null, feedback: null, appStopped: false, landing: null, landed: null, shipAfterCheck: false,
      chatId: fromChat, waitsFor,
    });
    if (fromChat === null) return;
    // Messages only, never the hive's notes or error lines; each copy keeps its time and gets an id of its own. Its
    // images are cloned for the card, so deleting the chat leaves the card's copy whole.
    for (const item of this.db.chatItems(fromChat)) {
      if (item.kind !== "message" || (item.from !== "you" && item.from !== "project-chat")) continue;
      const text = this.images.cloneInto(item.text, { kind: "card", id });
      this.db.addEvent(id, "chat", { from: item.from, text, lane: "ideas" }, randomUUID(), item.at);
    }
  }

  /**
   * Make it phases: every phase of the chat's list added as an idea in one transaction, phase n + 1 waiting for phase
   * n and phase 1 for `waitsFor`'s cards, and the chat's draft closed in the same transaction. With `start`, the draft becomes
   * the idea form's `start-failed` on phase 1 instead, and Start's move on phase 1 runs quietly, as createAndStart
   * runs it (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Make it phases, Adding). Added `by` the
   * chat's own add_phases, which never starts one, they leave the chat's draft form as it is.
   */
  async createPhases(chatId: string, body: NewPhasesBody, by: "form" | "tool" = "form"): Promise<PhasesResponse> {
    const phases = body?.phases;
    if (!Array.isArray(phases) || phases.length === 0) throw new HttpError(400, "Add at least one phase first.");
    const chat = this.db.getChat(chatId);
    if (!chat) throw new HttpError(404, "No such chat.");
    const projectId = chat.projectId;
    const waitsFor = body.waitsFor ?? [];
    const start = body.start === true;
    // A phase that waits can't start, so nothing is added.
    if (start && waitsFor.length > 0) this.refuseStartWithWaits(projectId, waitsFor);
    phases.forEach((phase, i) => {
      this.checkIdeaAdd(projectId, phase?.title, phase?.text, chatId, undefined, i === 0 ? waitsFor : [], by === "tool");
    });
    if (by === "tool") this.refuseRepeat(chatId, phases);
    const ids = phases.map(() => randomUUID());
    this.db.transaction(() => {
      phases.forEach((phase, i) => {
        this.writeIdea(ids[i]!, projectId, phase.title, phase.text, chatId, i === 0 ? waitsFor : [ids[i - 1]!]);
      });
      if (by === "tool") return;
      const first = phases[0]!;
      this.db.updateChat(chatId, {
        draft: start
          ? { status: "start-failed", kind: "idea", title: first.title.trim(), text: first.text.trim(), reason: "", cardId: ids[0]!, phases: [] }
          : null,
      });
    });
    // Phase 1's add is quiet when it starts: moveCard emits it. The others, and the cards phase 1 waits for, are told now.
    for (let i = start ? 1 : 0; i < ids.length; i++) this.emitCard(ids[i]!);
    for (const waited of waitsFor) this.emitCard(waited);
    let started = false;
    if (start) {
      // In the same tick as the insert, as createAndStart does it: moveCard marks the card moving before its first await.
      const move = this.moveCard(ids[0]!, "refine");
      try {
        await move;
      } catch (error) {
        const card = this.db.getCard(ids[0]!);
        if (card && card.lane === "ideas" && !card.moveError) {
          this.db.updateCard(ids[0]!, { moveError: (error as Error)?.message || String(error) });
          this.emitCard(ids[0]!);
        }
      }
      started = this.requireCard(ids[0]!).lane !== "ideas";
      if (!started) this.deps.chats?.ideaStartFailed(chatId, ids[0]!, this.requireCard(ids[0]!).moveError ?? "");
    }
    phases.forEach((phase, i) => {
      this.deps.chats?.phaseMade(chatId, i + 1, phases.length, phase.title.trim(), ids[i]!, i === 0 && started);
    });
    return { cards: ids.map((id) => this.summary(id)) };
  }

  /**
   * Edits an idea's title, text and what it waits for, until Start. `waitsFor` left out keeps the list, and a list
   * replaces it, an empty one clearing it. Each added card is checked as an add checks it; one already in the list is
   * never refused, so a ready idea saves as it is (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md,
   * Choosing the cards). An edit that takes out the last card not on main makes the idea ready, as a landing does.
   */
  updateIdea(id: string, body: UpdateIdeaBody): CardSummary {
    const card = this.db.getCard(id);
    if (!card) throw new HttpError(404, "No such card.");
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!title) throw new HttpError(400, "Give the idea a title first.");
    if (!text) throw new HttpError(400, "Type an idea first.");
    const waitsFor = waitIds(body?.waitsFor);
    this.refuseWhileGoing(id);
    if (card.lane !== "ideas") throw new HttpError(409, "The idea can only be edited while the card is in Ideas.");
    if (this.moving.has(id)) throw new HttpError(409, "This card is moving. Try again in a moment.");
    const before = card.waitsFor;
    const after = waitsFor ?? before;
    const added = after.filter((pick) => !before.includes(pick));
    const removed = before.filter((pick) => !after.includes(pick));
    this.checkWaitPicks(added, id, after.length);
    const wasReady = waitsOver(this.waitLinks(card));
    this.db.transaction(() => {
      // An image the edit drops stays with the card until it's deleted.
      this.claimImages(id, text);
      this.db.updateCard(id, { ideaTitle: title, ideaText: text, title, waitsFor: after });
      if (!wasReady) this.restartReady([id]);
    });
    this.emitCard(id);
    // Both ends of each changed link: a removed card loses the idea from its waitedBy, an added one gains it.
    this.emitOtherEnds([...removed, ...added]);
    return this.summary(id);
  }

  /**
   * Refuses a pick with 409 and its words (board/waits.ts), or returns. `ideaId` is null for a new idea. `asked` is how
   * many cards the request lists: with two or more, the words start with the refused card's title, while it has one.
   */
  private checkWaitPicks(picks: readonly string[], ideaId: string | null, asked = picks.length): void {
    if (picks.length === 0) return;
    const cards = this.db.listCards();
    for (const pick of picks) {
      const refusal = waitPickRefusal(pick, { ideaId, cards, deleting: this.deleting });
      if (!refusal) continue;
      const title = asked > 1 ? cards.find((card) => card.id === pick)?.title : undefined;
      throw new HttpError(409, title === undefined ? refusal : `“${title}”: ${refusal}`);
    }
  }

  /**
   * Add & start with a Waits for: a pick's own refusal, or Start's, since an idea that waits can't start. Thrown before
   * anything is added.
   */
  private refuseStartWithWaits(projectId: string, waitsFor: string[]): never {
    this.checkWaitPicks(waitsFor, null);
    throw new HttpError(409, startWaitReason(this.waitLinks({ projectId, waitsFor }).map((link) => link.title!)));
  }

  /**
   * The board as Next reads it (docs/changelog/2026-12-12-up-next.md): every project in board order, with its ideas
   * that can start (oldest first, each with whether it was ever parked), the ideas that still wait and the titles of
   * what they wait for, the titles of its cards from Refine through Ship, and of its newest landed cards
   * (docs/changelog/2026-12-12-next-suggests-missing-work.md). Cards being deleted and projects being removed are left out.
   */
  nextBoard(): NextBoard {
    const cards = this.db.listCards().filter((card) => !this.deleting.has(card.id));
    const parks = this.db.parkCounts();
    const projects = this.db.listProjects().filter((project) => !this.removingProjects.has(project.id));
    return {
      projects: projects.map((project) => {
        const own = cards.filter((card) => card.projectId === project.id);
        const ready: NextBoard["projects"][number]["ready"] = [];
        const waiting: NextBoard["projects"][number]["waiting"] = [];
        for (const card of own.filter((c) => c.lane === "ideas")) {
          const left = waitsLeft(this.waitLinks(card));
          if (left.length === 0) {
            ready.push({ id: card.id, title: card.title, text: imagesAsWords(card.ideaText), parked: (parks.get(card.id) ?? 0) > 0 });
          } else {
            waiting.push({ title: card.title, waitsFor: left.map((link) => link.title!) });
          }
        }
        const inProgress = own.filter((card) => card.lane !== "ideas" && card.lane !== "done").map((card) => card.title);
        const landed = this.db.landedTitles(project.id, LANDED_COUNT);
        return { id: project.id, name: project.name, path: project.path, ready, waiting, inProgress, landed };
      }),
    };
  }

  /**
   * Next's Auto mode starts an idea (docs/changelog/2026-12-12-up-next.md): Start's own move to Refine, refused as
   * Start is, with a note in the card's Refine chat that says who started it.
   */
  async startFromNext(cardId: string): Promise<void> {
    const card = this.requireCard(cardId);
    if (card.lane !== "ideas") return;
    const left = waitsLeft(this.waitLinks(card));
    if (left.length > 0) throw new HttpError(409, startWaitReason(left.map((link) => link.title!)));
    // A Start you pressed meanwhile holds the project: its card is still in Ideas while its worktree is made.
    const busy = this.db.listCards().some((other) => other.projectId === card.projectId && other.id !== card.id
      && ((other.lane !== "ideas" && other.lane !== "done") || this.moving.has(other.id)));
    if (busy) return;
    await this.moveCard(cardId, "refine");
    this.addNote(cardId, "refine", "Next's Auto mode started this idea: its project had no card in progress.");
  }

  /** The cards a card waits for, as the page sees them, in the order it lists them. */
  private waitLinks(card: Pick<CardRow, "waitsFor" | "projectId">): WaitLink[] {
    return waitLinks(card, (id) => this.db.getCard(id), () => this.db.listProjects());
  }

  /**
   * Restarts the wait of each of these ideas that is ready now. The caller names only ideas that weren't before the
   * change it just made, and calls this inside that change's transaction: Home then sorts them by when they became
   * ready, and the Notifier sees one new wait (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md).
   */
  private restartReady(ids: readonly string[]): void {
    this.db.restartWaiting(ids.filter((id) => {
      const card = this.db.getCard(id);
      return card?.lane === "ideas" && !this.deleting.has(id) && waitsOver(this.waitLinks(card));
    }));
  }

  /** Sends each of these cards that is still there, once: the other ends of waits that changed. */
  private emitOtherEnds(ids: readonly string[]): void {
    for (const id of new Set(ids)) if (this.db.getCard(id) && !this.deleting.has(id)) this.emitCard(id);
  }

  /**
   * The cards an idea may wait for (GET /api/projects/:id/wait-options?for=): every project's cards not in Done and not
   * being deleted, the idea's own project first and the rest in Home's order; in board lane order and oldest first
   * within a project and lane; without the idea itself. Each is flagged `loop` when picking it would make the ideas
   * wait for each other, by the same check the add and the edit refuse with. The idea's saved cards stay in the list
   * even once they're on main, so its picker can show them.
   */
  waitOptions(projectId: string, forId?: string): WaitOptions {
    if (!this.db.getProject(projectId) || this.removingProjects.has(projectId)) throw new HttpError(404, "No such project.");
    const cards = this.db.listCards();
    const idea = forId ? cards.find((card) => card.id === forId && card.projectId === projectId) : undefined;
    if (forId && (!idea || this.deleting.has(forId))) throw new HttpError(404, "No such card.");
    const saved = new Set(idea?.waitsFor);
    const projects = new Map(this.db.listProjects().map((p, i) => [p.id, { project: waitProject(p), place: p.id === projectId ? -1 : i }]));
    const order = new Map(LANES.map((lane, i) => [lane.id, i]));
    const options = cards
      .filter((card) => card.id !== forId && !this.deleting.has(card.id))
      // A card that landed with a step still owed is on main, as a card in Done is.
      .filter((card) => (card.lane !== "done" && card.landed === null) || saved.has(card.id))
      // Stable, so oldest first within a lane, as listCards returns them.
      .sort((a, b) => projects.get(a.projectId)!.place - projects.get(b.projectId)!.place || order.get(a.lane)! - order.get(b.lane)!)
      .map((card) => ({
        id: card.id, title: card.title, lane: card.lane, project: projects.get(card.projectId)!.project,
        loop: idea !== undefined
          && waitPickRefusal(card.id, { ideaId: idea.id, cards, deleting: this.deleting }) === LOOP,
        ...(card.landed ? { landed: true } : {}),
      }));
    return { options };
  }

  /**
   * Every card waiting for you, the one waiting longest first, each with what it wants
   * (docs/specs/2026-11-27-for-you.md), and every project chat that asks you something
   * (docs/changelog/2026-12-23-waiting-chats-on-home.md). A card or chat being deleted is already gone.
   */
  forYou(): ForYouResponse {
    const projects = new Map(this.db.listProjects().map((p) => [p.id, p]));
    const items = this.db
      .listCards()
      .map((card) => ({ card, links: this.waitLinks(card) }))
      .filter(({ card, links }) => waitsForYou(card, links) && !this.deleting.has(card.id))
      .map(({ card, links }): ForYouItem => {
        const pending = this.db.openPendingFor(card.id)?.item ?? null;
        const lastChat = this.resolveWait(card, this.db.lastChatItem(card.id, card.lane) ?? null);
        const spec = card.lane === "spec" ? this.refreshSpec(card.id) : null;
        const owed = card.lane === "tryit" || card.lane === "ship"
          ? owedOf(card.result, card.stepRuns, this.checkLeftOut(card), card.landed !== null)
          : null;
        const says = entrySays(card.lane, spec, card.lane === "spec" && !!this.openAmendment(card));
        const { kind, text } = whatItWants({
          lane: card.lane, pending, lastChat: lastChat ?? undefined, review: spec?.review ?? null,
          turnStatus: card.turnStatus, waitsFor: links, owed, landedCommit: card.landed?.commit ?? null,
          versions: card.lane === "mockup" ? versionCount(card.mockup) : undefined, says,
        });
        // The Ship plan is never read here: it needs git on every reload, and the confirm row reads it instead.
        const input: LaneActionInput = {
          lane: card.lane,
          turnRunning: this.anyTurnRunning(card.id),
          pending: pending !== null,
          lastChat,
          spec: spec ? { review: spec.review, hasText: spec.text !== null } : null,
          landing: this.landingProjects.get(card.projectId) === card.id,
          pushing: this.landingPushes.has(card.id),
          shipPlan: null,
          queuePlace: this.summaryOf(card).queuePlace,
          hasFeedback: false,
          sendBack: card.sendBack !== null,
          mockup: this.mockupInfo(card),
          signedOff: this.signedOffBefore(card.id),
          waiting: this.isWaiting(card),
          turnStatus: card.turnStatus,
          waitsFor: links,
          route: card.route?.route ?? null,
          branch: card.branch,
          seeding: card.lane === "tryit" && card.seed?.state === "running",
          hasBrief: !!card.brief,
          step: owed ? { ...owed, landed: card.landed !== null } : null,
          landed: card.landed !== null,
        };
        return {
          card: this.summaryOf(card),
          projectName: projects.get(card.projectId)?.name ?? "",
          projectColor: projects.get(card.projectId)?.color ?? "blue",
          projectIcon: projects.get(card.projectId)?.icon ?? PROJECT_ICONS[0].id,
          since: card.waitingSince,
          kind,
          text,
          pending: kind === "question" || kind === "permission" ? pending : null,
          actions: forYouActions(kind, input, card.result?.goesTo ?? null),
          app: card.lane === "tryit" ? entryApp(card, this.apps.status(card.id)) : null,
          once: card.lane === "tryit" ? entryOnce(card, this.apps.onceStatus(card.id)) : null,
          mockup: card.lane === "mockup" ? input.mockup ?? null : null,
          whatYouGet: entryWhatYouGet(card.lane, card.brief, spec),
          idea: card.lane === "ideas" ? card.ideaText : null,
          result: (card.lane === "tryit" || card.lane === "ship") ? this.forYouResult(card, owed) : null,
          says,
        };
      });
    // listCards is oldest card first, and the sort is stable, so equal times keep that order.
    items.sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0));
    return { items, chats: this.waitingChats(projects) };
  }

  /** Every project chat with an open question, the longest wait first: Home's entries and the notifier's waits alike. */
  private waitingChats(projects: ReadonlyMap<string, ProjectRow>): ForYouChat[] {
    return this.db
      .listChats()
      .flatMap((chat): ForYouChat[] => {
        const project = projects.get(chat.projectId);
        if (!project || chat.pending?.kind !== "question" || this.deps.chats?.isDeleting(chat.id)) return [];
        return [{
          chat: { id: chat.id, projectId: chat.projectId, title: chat.title },
          projectName: project.name,
          projectColor: project.color,
          projectIcon: project.icon,
          since: chat.pendingSince ?? chat.updatedAt,
          text: questionLine(chat.pending.questions),
          pending: chat.pending,
        }];
      })
      .sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0));
  }

  async moveCard(id: string, lane: Lane): Promise<CardSummary> {
    const card = this.requireCard(id);
    this.refuseWhileGoing(id);
    this.refuseWhilePaused(card);
    if (!canMove(card.lane, lane)) throw new HttpError(409, `A card can't move from ${card.lane} to ${lane} yet.`);
    // Start, the drag and Add & start all come here: an idea that waits stays in Ideas, with no moveError and no
    // worktree (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Key decisions).
    const left = card.lane === "ideas" ? waitsLeft(this.waitLinks(card)) : [];
    if (left.length > 0) throw new HttpError(409, startWaitReason(left.map((link) => link.title!)));
    return this.oneMoveAtATime(id, () => this.enterRefine(card, lane));
  }

  /** A second move while the first is still running would trip over what the first just made. */
  private async oneMoveAtATime<T>(id: string, move: () => Promise<T>): Promise<T> {
    if (this.moving.has(id)) throw new HttpError(409, "This card is already moving.");
    this.moving.add(id);
    const endWork = this.inFlight();
    try {
      return await move();
    } finally {
      this.moving.delete(id);
      if (this.landsAfterMove.delete(id)) this.landSoon(id);
      endWork();
    }
  }

  private async enterRefine(card: CardRow, lane: Lane): Promise<CardSummary> {
    const id = card.id;
    const project = this.db.getProject(card.projectId)!;

    // The role loads first, so a broken role file leaves the card in Ideas, with no worktree or branch behind it.
    let role: Role;
    try {
      role = this.deps.role(LANE_ROLE.refine!);
    } catch (error) {
      this.db.updateCard(id, { moveError: (error as Error).message });
      this.emitCard(id);
      throw new HttpError(500, (error as Error).message);
    }
    // The lane changes only once the worktree exists; a git failure leaves the card in Ideas.
    let worktree: { worktreePath: string; branch: string };
    // A copy an earlier start's tester kept aside belongs to that start's worktree: a new start never gets it.
    await this.removeQuietly(this.setAsideFolder(id));
    try {
      await this.deps.git.ensureWorktreesExcluded(project.path);
      // The hive's one base: a fetched origin/main, or main without a remote (docs/specs/2026-11-27-ship-lane.md).
      const base = await this.deps.git.mainBase(project.path);
      worktree = await this.deps.git.createCardWorktree(project.path, await this.startSlug(project.path, card), base.ref);
    } catch (error) {
      this.db.updateCard(id, { moveError: (error as Error).message });
      this.emitCard(id);
      throw new HttpError(409, (error as Error).message);
    }
    this.db.updateCard(id, { lane, branch: worktree.branch, worktreePath: worktree.worktreePath, moveError: null });
    // A chat form waiting to start this card closes, whoever started it (docs/specs/2026-11-30-add-start-in-new-idea.md).
    if (card.chatId) this.deps.chats?.ideaStarted(card.chatId, id);

    const sessionId = randomUUID();
    this.db.insertSession({ id: sessionId, cardId: id, lane, role: LANE_ROLE.refine!, kind: role.kind });
    this.startTurn(id, sessionId,
      refineFirstMessage(project.name, card.ideaTitle, card.ideaText, this.db.chatFor(id, "ideas"), this.earlierCards(card),
        pastSizesLines(this.sizeStats())));
    // The worktree is set up in the background while you chat (docs/specs/2026-11-27-worktree-setup-and-try-it.md).
    void this.startSetup(id).catch((error: unknown) => this.log(`Setting up card ${id} failed: ${String(error)}`));
    return this.summary(id);
  }

  /**
   * Good: Refine → Mockup, or straight to Spec with `skipMockup`; Mockup → Spec, keeping the mockup or not
   * (docs/specs/2026-11-28-mockup-lane-and-designer-role.md, Into Mockup and Out of Mockup).
   */
  async good(cardId: string, body: GoodBody = {}): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    this.refuseWhilePaused(card);
    // A talk card can wait for Claude's API now: Good is refused then, as the other moves are.
    this.refuseWhileWaiting(card);
    if (card.lane === "mockup") return this.leaveMockup(cardId, body ?? {});
    if (body?.skipMockup !== undefined && typeof body.skipMockup !== "boolean") {
      throw new HttpError(400, "skipMockup must be true or false.");
    }
    const to = laneAfter(card.lane, body?.skipMockup ? "skip-mockup" : "good");
    if (!to) throw new HttpError(409, "Good moves a card on from Refine or Mockup.");
    // The page's greyed reason in the same words (shared laneActions' busyReason): a waiting question first.
    if (this.db.openPendingFor(cardId)) throw new HttpError(409, "Answer the product owner first.");
    if (this.anyTurnRunning(cardId)) throw new HttpError(409, "Wait for the product owner to finish.");
    // Refine moves on only with a brief, in the page's words (docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md).
    if (card.lane === "refine" && !card.brief) throw new HttpError(409, NO_BRIEF);
    if (to === "spec") {
      const spec = this.prepareSpec();
      return this.oneMoveAtATime(cardId, async () => {
        // A mockup from before Back to Refine that you now skip: not kept, as Good · don't keep leaves it
        // (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md).
        const mockup = this.requireCard(cardId).mockup;
        if (mockup && mockup.kept === null) this.db.updateCard(cardId, { mockup: { ...mockup, kept: false } });
        this.enterSpec(cardId, spec);
        this.emitMockup(cardId);
        return this.summary(cardId);
      });
    }
    // Load the designer's role before anything changes, so a missing or broken file leaves the card in Refine.
    let role: Role;
    try {
      role = this.deps.role(LANE_ROLE.mockup!);
    } catch (error) {
      throw new HttpError(500, `The designer's role can't be loaded: ${(error as Error).message}`);
    }
    return this.oneMoveAtATime(cardId, async () => {
      const worktree = card.worktreePath!;
      // Back from Refine: the card keeps its mockup, and its designer revises it
      // (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Back to Refine;
      // docs/changelog/2026-12-31-back-a-lane-before-sign-off.md).
      const designer = card.mockup ? this.db.getSessionFor(cardId, "mockup", LANE_ROLE.mockup!) : undefined;
      if (designer && card.mockup) {
        try {
          mkdirSync(join(worktree, card.mockup.folder), { recursive: true });
        } catch (error) {
          throw new HttpError(409, `The mockup folder couldn't be made: ${(error as Error).message}`);
        }
        this.db.updateCard(cardId, { lane: to });
        this.emitMockup(cardId);
        // A designer whose first turn never ran has read nothing yet.
        this.startTurn(cardId, designer.id,
          !designer.existsYet ? this.designerFirstMessage(cardId)
            : this.signedOffBefore(cardId) ? this.designerRevisionMessage(cardId)
              : this.designerAgainMessage(cardId));
        return this.summary(cardId);
      }
      // The folder is named after the worktree, the same slug as the branch hive/<card>. Git can't see it while it's
      // empty, so making it early leaves nothing on the branch.
      const folder = `docs/mockups/${basename(worktree)}`;
      try {
        mkdirSync(join(worktree, folder), { recursive: true });
      } catch (error) {
        throw new HttpError(409, `The mockup folder couldn't be made: ${(error as Error).message}`);
      }
      this.db.updateCard(cardId, { lane: to, mockup: { folder, current: null, kept: null } });
      const sessionId = randomUUID();
      this.db.insertSession({ id: sessionId, cardId, lane: to, role: LANE_ROLE.mockup!, kind: role.kind });
      this.emitMockup(cardId);
      this.startTurn(cardId, sessionId, this.designerFirstMessage(cardId));
      return this.summary(cardId);
    });
  }

  /** Mockup → Spec: Keep commits the mockup's folder on the card's branch; Don't keep leaves it in the worktree. */
  private async leaveMockup(cardId: string, body: GoodBody): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    if (laneAfter(card.lane, "good") !== "spec") throw new HttpError(409, "Good moves a card on from Mockup to Spec.");
    if (typeof body.keep !== "boolean") throw new HttpError(400, "Say whether to keep the mockup: keep must be true or false.");
    // The page's greyed reason in the same words (shared laneActions' busyReason): a waiting question first.
    if (this.db.openPendingFor(cardId)) throw new HttpError(409, "Answer the designer first.");
    if (this.anyTurnRunning(cardId)) throw new HttpError(409, "Wait for the designer to finish.");
    // Versions wait for Pick a version, keep or not, in the page's words (docs/specs/2026-12-16-mockup-versions-to-compare-side-by-side.md).
    if (card.mockup?.current?.kind === "versions") throw new HttpError(409, PICK_FIRST);
    const keep = body.keep;
    if (keep) this.refuseUnkeepable(card);
    const spec = this.prepareSpec();
    return this.oneMoveAtATime(cardId, async () => {
      const now = this.requireCard(cardId);
      if (now.mockup?.current?.kind === "versions") throw new HttpError(409, PICK_FIRST);
      if (keep) await this.commitMockup(now);
      this.db.updateCard(cardId, { mockup: { ...now.mockup!, kept: keep, shot: null } });
      this.enterSpec(cardId, spec);
      this.emitMockup(cardId);
      void this.photographMockup(cardId);
      return this.summary(cardId);
    });
  }

  /**
   * The picture of the pages you said Good to, taken beside the spec writer's first turn, so the card's history shows
   * them once the pages are gone (docs/changelog/2026-12-23-the-picked-mockup-keeps-its-picture.md). A picture that
   * can't be taken is only logged. Each has an id of its own: a parked start's keeps showing in its history.
   */
  private async photographMockup(cardId: string): Promise<void> {
    const mockup = this.db.getCard(cardId)?.mockup;
    if (!this.deps.camera || mockup?.current?.kind !== "pages") return;
    const prefix = `${mockup.folder}/`;
    const page = mockup.current.page.startsWith(prefix) ? mockup.current.page.slice(prefix.length) : mockup.current.page;
    try {
      const picture = await this.deps.camera.take(page, (path) => {
        try {
          const { root, file } = this.mockupFile(cardId, path);
          return join(root, file);
        } catch {
          return null;
        }
      });
      const now = this.db.getCard(cardId)?.mockup;
      // Deleted, parked or back in Mockup meanwhile: the picture has no mockup to stand by.
      if (this.gone(cardId) || !now || now.folder !== mockup.folder || now.kept === null) return;
      const shot = randomUUID();
      mkdirSync(this.shotFolder(cardId), { recursive: true });
      writeFileSync(join(this.shotFolder(cardId), `${shot}.png`), picture);
      this.db.updateCard(cardId, { mockup: { ...now, shot } });
      this.emitMockup(cardId);
    } catch (error) {
      this.log(`Taking the picture of card ${cardId}'s mockup failed: ${String(error)}`);
    }
  }

  /** Where a card's mockup pictures are kept, until the card is deleted: `<data dir>/mockup-shots/<card>/`. */
  private shotFolder(cardId: string): string {
    return join(this.dataDir(), "mockup-shots", cardId);
  }

  /** A mockup picture to serve, by its id: 404 for no card, an id that isn't one, or a missing file. */
  mockupShot(cardId: string, shot: string): { root: string; file: string } {
    const root = this.shotFolder(cardId);
    if (!this.db.getCard(cardId) || !/^[0-9a-f-]{36}$/.test(shot) || !existsSync(join(root, `${shot}.png`))) {
      throw new HttpError(404, "No such picture.");
    }
    return { root, file: `${shot}.png` };
  }

  /**
   * Keep, at Good or after all in Spec, needs a named mockup, and an HTML one needs pages in its folder. A link needs
   * no files: Keep writes its README. Versions never picked from reach Spec by Back to Refine, then Good · skip to Spec:
   * keeping them would land them all.
   */
  private refuseUnkeepable(card: CardRow): void {
    const mockup = card.mockup;
    if (!mockup?.current) throw new HttpError(409, "There's no mockup to keep: the designer hasn't named one.");
    if (mockup.current.kind === "versions") throw new HttpError(409, "There's no mockup to keep: no version was picked.");
    if (mockup.current.kind === "pages" && this.mockupFiles(card).length === 0) {
      throw new HttpError(409, `There's nothing to keep: ${mockup.folder}/ is empty.`);
    }
  }

  /**
   * Keep it after all: Keep, done later. It commits a mockup you didn't keep while the card is in Spec, and refuses
   * what Keep refuses. It touches only the mockup's folder, so it neither waits for the spec writer nor starts a turn.
   */
  async keepMockup(cardId: string): Promise<void> {
    this.refuseWhilePaused(this.requireCard(cardId));
    const check = (card: CardRow) => {
      if (card.lane !== "spec") throw new HttpError(409, "Keep it after all works while the card is in Spec.");
      if (!card.mockup || card.mockup.kept === null) throw new HttpError(409, "This card has no mockup to keep.");
      if (card.mockup.kept) throw new HttpError(409, "The mockup is already kept.");
      this.refuseUnkeepable(card);
    };
    check(this.requireCard(cardId));
    await this.oneMoveAtATime(cardId, async () => {
      const card = this.requireCard(cardId);
      check(card);
      await this.commitMockup(card);
      this.db.updateCard(cardId, { mockup: { ...card.mockup!, kept: true } });
      this.emitMockup(cardId);
      this.addNote(cardId, "spec", `The mockup is kept after all, at ${card.mockup!.folder}/.`);
    });
  }

  /**
   * Pick a version (docs/specs/2026-12-16-mockup-versions-to-compare-side-by-side.md, Pick): deletes the other versions'
   * subfolders, makes the picked version's page the mockup, and records the pick, so the designer's next message and the
   * spec writer hear of it. It starts no turn, like Keep it after all. `v` is the version's subfolder name.
   */
  async pickVersion(cardId: string, v: string): Promise<void> {
    const check = (card: CardRow): MockupVersion => {
      this.refuseWhilePaused(card);
      this.refuseWhileWaiting(card);
      if (card.lane !== "mockup") throw new HttpError(409, "Pick a version works while the card is in Mockup.");
      // The page's greyed reason in the same words (shared pickVersionReason): a waiting question first.
      if (this.db.openPendingFor(cardId)) throw new HttpError(409, "Answer the designer first.");
      if (this.anyTurnRunning(cardId)) throw new HttpError(409, "Wait for the designer to finish.");
      const current = card.mockup?.current;
      const picked = current?.kind === "versions" ? current.versions.find((version) => version.folder === v) : undefined;
      if (!picked) throw new HttpError(409, `There's no version “${v}” to pick.`);
      return picked;
    };
    check(this.requireCard(cardId));
    await this.oneMoveAtATime(cardId, async () => {
      const card = this.requireCard(cardId);
      const picked = check(card);
      const mockup = card.mockup!;
      const versions = mockup.current?.kind === "versions" ? mockup.current.versions : [];
      const others = versions.filter((version) => version.folder !== picked.folder);
      try {
        // The folder as it really is, inside the worktree, so a symlink in its path can't aim the delete elsewhere. A
        // version's own subfolder name is checked at set_mockup, and rm removes a link there, not what it points at.
        const worktree = realpathSync(card.worktreePath!);
        const root = realpathSync(join(worktree, mockup.folder));
        if (!root.startsWith(worktree + sep)) throw new Error(`${mockup.folder}/ isn't inside the card's worktree`);
        for (const other of others) rmSync(join(root, other.folder), { recursive: true, force: true });
      } catch (error) {
        // Nothing is stored, so Pick again retries the delete.
        throw new HttpError(409, `The other versions couldn't be deleted: ${(error as Error).message}.`);
      }
      const otherNames = others.map((other) => other.name);
      this.db.updateCard(cardId, {
        mockup: { ...mockup, current: { kind: "pages", page: picked.page }, picked: { name: picked.name, others: otherNames, told: false } },
      });
      this.emitMockup(cardId);
      this.addNote(cardId, "mockup",
        `You picked “${picked.name}”. The other versions are deleted: ${otherNames.map((name) => `“${name}”`).join(", ")}.`);
    });
  }

  /**
   * Commits the mockup's folder alone as `Mockup: <title>`. A Claude Design link gets a README.md with its link
   * first, in a folder made again if it's gone. What an earlier sign-off put in the folder's `.gitignore` goes first,
   * or git would refuse to add it. A git error refuses the move.
   */
  private async commitMockup(card: CardRow): Promise<void> {
    const { folder, current } = card.mockup!;
    const worktree = card.worktreePath!;
    try {
      if (existsSync(join(worktree, folder))) unignoreMockup(mockupRoot(worktree, folder));
      if (current?.kind === "link") writeMockupReadme(join(worktree, folder), card.title, current.url);
      await this.deps.git.commitFile(worktree, folder, `Mockup: ${card.title}`);
    } catch (error) {
      throw new HttpError(409, `The mockup couldn't be committed: ${(error as Error).message}`);
    }
  }

  /**
   * What entering Spec needs, checked before anything moves: the spec format (format.md for the writer, review.md for
   * the review gate later) and the spec writer's role.
   */
  private prepareSpec(): { options: TurnOptions; role: Role } {
    const options = this.turnOptions(LANE_ROLE.spec!); // reads format.md: a missing one refuses here, before the move
    this.formatFile("review.md"); // the review gate needs it later; refuse now rather than in the middle of Spec
    return { options, role: this.deps.role(LANE_ROLE.spec!) };
  }

  /** Into Spec: the spec writer's session and its first turn, and the watch on the spec. Run inside oneMoveAtATime. */
  private enterSpec(cardId: string, { options, role }: { options: TurnOptions; role: Role }): void {
    const card = this.requireCard(cardId);
    // Back from Refine: the same spec writer revises the same spec (docs/specs/2026-12-16-way-out-for-stopped-cards.md,
    // Spec resumes its writer).
    const writer = card.specPath ? this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!) : undefined;
    if (writer && card.specPath) {
      this.db.updateCard(cardId, { lane: "spec", reviewedSpecHash: null, reviewApplying: false, signoffAfterReview: false });
      this.watchSpec(cardId);
      this.startTurn(cardId, writer.id, this.specRevisionMessage(cardId, card.specPath), options);
      return;
    }
    const specPath = specPathFor(card.worktreePath!, card.brief?.title || card.title, (this.deps.today ?? localDate)());
    this.db.updateCard(cardId, { lane: "spec", specPath, reviewedSpecHash: null, reviewApplying: false, signoffAfterReview: false });
    const sessionId = randomUUID();
    this.db.insertSession({ id: sessionId, cardId, lane: "spec", role: LANE_ROLE.spec!, kind: role.kind });
    this.watchSpec(cardId);
    this.startTurn(cardId, sessionId, this.specFirstMessage(cardId, specPath), options);
  }

  /**
   * Spec → Plan, only while the spec on disk is the text the last finished review produced, or, during an amendment,
   * the text its spec writer vouched for when it skipped the review. `auto` is an amendment signing off on its own
   * (docs/specs/2026-11-28-try-it-send-back.md). Spec → Build when the card's route leaves out Plan: everything the
   * planner's done report does but store a plan (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md).
   * Every sign-off, yours or the hive's own, reads the card's Pause before the planner at the move: with it on, every
   * check and step is as now, but the card arrives paused with `CardPause.signoff` and nothing starts; Resume starts the
   * lane's role (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Pause before the planner).
   */
  async signoff(cardId: string, opts: { auto?: boolean } = {}): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    const to = laneAfter(card.lane, "signoff", routeSkip(card.route));
    if (!to || !card.specPath) throw new HttpError(409, "Sign off moves a card on from Spec.");
    if (this.anyTurnRunning(cardId)) throw new HttpError(409, "Wait for the running turn to finish.");
    this.refuseWhileWaiting(card);
    if (card.reviewApplying) throw new HttpError(409, "The review wasn't finished. Retry it first.");
    const amendment = this.openAmendment(card);
    const { hash, text: signedText } = readSpec(card.worktreePath!, card.specPath);
    const reviewed = !!card.reviewedSpecHash && hash === card.reviewedSpecHash;
    const skipped = !!amendment?.skippedHash && hash === amendment.skippedHash;
    if (!reviewed && !skipped) {
      if (!card.reviewedSpecHash && !amendment?.skippedHash) throw new HttpError(409, "Run the review first.");
      this.refreshSpec(cardId);
      throw new HttpError(409, "The spec changed since the review. Review it again first.");
    }
    // Every sign-off stores the spec's `## The result`, and refuses a spec whose section is missing or doesn't read
    // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, The result, in the brief and the spec).
    const signedResult = resultOf(signedText);
    if ("error" in signedResult) throw new HttpError(409, signedResult.error);
    return this.oneMoveAtATime(cardId, async () => {
      try {
        await this.deps.git.commitFile(card.worktreePath!, card.specPath!,
          amendment ? `Spec: ${card.title}, amendment ${amendment.n}` : `Spec: ${card.title}`);
      } catch (error) {
        throw new HttpError(409, (error as Error).message);
      }
      // A mockup you didn't keep was never committed. It stays in the worktree for the build to read, and git ignores it
      // from now on, before Build's checkpoint (`git add -A`) could commit it. A Keep that git or a hook refused left it
      // staged, and one from an earlier visit to Mockup left it committed: `.gitignore` touches neither, so git lets go
      // of it first. A failure refuses sign-off
      // (docs/changelog/2026-12-23-unkept-mockup-stays-for-the-build.md). The spec commit above finds nothing to do on
      // the next try.
      const mockup = this.requireCard(cardId).mockup;
      if (mockup?.kept === false && existsSync(join(card.worktreePath!, mockup.folder))) {
        try {
          const folder = mockupRoot(card.worktreePath!, mockup.folder);
          await this.deps.git.untrack(card.worktreePath!, mockup.folder, `Mockup not kept: ${card.title}`);
          ignoreMockup(folder);
        } catch (error) {
          throw new HttpError(409,
            `The mockup you didn't keep couldn't be kept out of git in ${mockup.folder}/: ${(error as Error).message}`);
        }
      }
      // An amendment's planner plans only what's left, from the spec's diff since the amendment started. With Plan left
      // out, the developer reads that diff itself as it starts. It's read whatever the switch says, since the switch is
      // read only at the move; a pause drops it, and Resume reads it again.
      let diff: string | null = null;
      if (amendment && to === "plan") {
        try {
          diff = await this.deps.git.diffFile(card.worktreePath!, amendment.base, card.specPath!);
        } catch (error) {
          throw new HttpError(409, `The amendment's changes couldn't be read: ${(error as Error).message}`);
        }
      }
      this.watch.unwatch(cardId);
      // The hive's copy of the spec as this Spec visit leaves it, written with the move, so a Done card keeps every
      // version it signed off (docs/specs/2026-12-01-a-card-s-lane-history-with-times.md, The spec of a Spec visit).
      const { text, hash: copyHash } = readSpec(card.worktreePath!, card.specPath!);
      // Outside an amendment the copy keeps the reviewer's retelling as it stood, current or not; an amendment's copy
      // leaves the key out (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md, History).
      const stored = this.requireCard(cardId).retelling;
      const retold = amendment
        ? {}
        : { retelling: stored ? { text: stored.text, current: copyHash === stored.hash } : null };
      // Keeper fix rounds count from sign-off (docs/specs/2026-11-28-spec-keeper.md, After the batch).
      // The move ends a Review & sign off request in the same update (docs/specs/2026-11-29-review-sign-off.md).
      // Straight to Build, Check's rounds start over, as a new plan starts them.
      // Pause before the planner is read here, after the last await and in the same synchronous step as the move: a flip
      // while the spec committed still counts, and one after the move is refused, since the card has left Spec. The pause
      // is written in the move itself, so its paused span opens on the new lane's visit, and the lane change turns the
      // switch off.
      const pause: CardPause | null = this.requireCard(cardId).pauseBeforePlanner
        ? { since: new Date().toISOString(), turn: null, stopped: null, leftQueue: false, signoff: true }
        : null;
      // The result as committed: the text read just now, or the one the checks read when this one doesn't parse.
      const committed = resultOf(text);
      const result = "error" in committed ? signedResult : committed;
      this.db.transaction(() => {
        this.db.updateCard(cardId, {
          lane: to, keeperRounds: 0, signoffAfterReview: false, ...(to === "build" ? { check: null } : {}),
          ...(pause ? { paused: pause } : {}), result,
        });
        if (text !== null) this.db.addEvent(cardId, "spec", { path: card.specPath!, text, ...retold }, randomUUID());
      });
      this.emitResult(cardId);
      if (amendment) {
        this.db.updateAmendment(amendment.id, {
          step: to === "build" ? "build" : "plan", signedOff: opts.auto ? "auto" : "you", reviewed,
        });
        if (opts.auto) {
          this.addNote(cardId, "spec", `Amendment ${amendment.n} signed off on its own, ` +
            (reviewed ? "reviewed." : `review skipped: ${sentence(amendment.reason ?? "the spec writer saw no need")}`));
        }
      } else if (opts.auto) {
        // Outside an amendment, only a Review & sign off request signs off by itself: set by Review & sign off, or by
        // your Send & sign off answer, read from the card as it was before the move
        // (docs/specs/2026-11-29-send-sign-off-on-the-review-s-questions.md, The sign-off note and the Review bar).
        this.addNote(cardId, "spec", card.signoffAfterAnswers
          ? "Signed off by itself after your answers."
          : "Signed off by itself: the review asked you nothing.");
      }
      if (to === "build") this.addNote(cardId, "build", "The card's route leaves out Plan, so the developer builds from the spec.");
      if (pause) {
        // It names the switch, since a sign-off you didn't press can pause too.
        const role = to === "build" ? "developer" : "planner";
        this.addNote(cardId, to,
          `Signed off and paused: Pause before the ${role} was on. The ${role} starts when you press Resume.`);
        this.emitCard(cardId);
      } else if (to === "build") {
        this.emitCard(cardId);
        void this.startDeveloper(cardId)
          .catch((error: unknown) => this.log(`Starting the developer of card ${cardId} failed: ${String(error)}`));
      } else {
        // The move ends once main is in and the planner's turn has started, so nothing moves the card meanwhile.
        await this.startPlanner(cardId, amendment && diff !== null ? { amendment, diff } : null);
      }
      return this.summary(cardId);
    });
  }

  /**
   * Sign off from the page. It takes no options: a page left open from before Pause before the planner still sends
   * Sign off & pause's `{ pause }`, and signing off on it could start the planner, the opposite of what was pressed
   * (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Pause before the planner).
   */
  async signoffFromPage(cardId: string, body: unknown = {}): Promise<CardSummary> {
    if (body !== null && typeof body === "object" && "pause" in body) {
      throw new HttpError(400, "Reload the page: pausing is now the Pause before the planner switch.");
    }
    return this.signoff(cardId);
  }

  /**
   * Pause before the planner, set in Spec (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md). Nothing but
   * the lane refuses it: not a running turn, a review, an open question, a pause or a wait for Claude's API. It doesn't
   * take oneMoveAtATime: sign-off reads the switch at its move, so a flip during a sign-off counts until the move, and
   * is refused after it.
   */
  setPauseBeforePlanner(cardId: string, on: unknown): CardSummary {
    const card = this.requireCard(cardId);
    if (typeof on !== "boolean") throw new HttpError(400, "on must be true or false.");
    if (card.lane !== "spec") throw new HttpError(409, "Pause before the planner is set in Spec.");
    this.db.updateCard(cardId, { pauseBeforePlanner: on });
    this.emitCard(cardId);
    return this.summary(cardId);
  }

  /**
   * A blocked plan or build goes back to the spec writer with its reason; a new review and sign-off follow. A build's
   * partial work is committed first, after aborting an unfinished merge of main, which the next Build merges again.
   */
  async backToSpec(cardId: string): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    const from = card.lane;
    const to = laneAfter(from, "back-to-spec");
    if (!to) throw new HttpError(409, "Only a card in Plan, Build or Check can go back to Spec.");
    // A card a sign-off paused goes back with no turn started; any other paused card is refused below.
    if (card.paused?.signoff && (from === "plan" || from === "build")) return this.backToSpecFromPause(card);
    this.refuseWhileWaiting(card);
    // A Send back whose pick failed: your stored words go to Spec, as an amendment.
    if (from === "tryit") {
      this.requireOffered(cardId, "tryit", "back-to-spec");
      return this.feedback(cardId, { text: card.sendBack?.text ?? "", lane: "spec" });
    }
    const who = from === "build" ? "developer" : from === "check" ? "spec keeper" : "planner";
    if (this.anyTurnRunning(cardId)) throw new HttpError(409, `Wait for the ${who} to finish.`);
    const last = this.db.lastChatItem(cardId, from);
    if (!last || last.kind !== "error" || !last.actions.includes("back-to-spec")) {
      throw new HttpError(409, from === "check"
        ? "Only a card the spec keeper stopped goes back to Spec from Check."
        : `Only a blocked ${from === "build" ? "build" : "plan"} goes back to Spec.`);
    }
    const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!);
    if (!writer) throw new HttpError(409, "This card has no spec writer to go back to.");
    // The keeper stopped the card on a severe issue: its own finding goes back to it, as the spec writer.
    const severe = this.db.issuesFor(cardId).some((i) => i.status === "severe");
    this.checkedOptions(LANE_ROLE.spec!);
    return this.oneMoveAtATime(cardId, async () => {
      await this.stopForRevision(card);
      // A plan that had to wait: the spec writer changes the spec so the card no longer needs that code
      // (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, Back to Spec and Retry).
      const opening = last.wait
        ? ["The planner found that the spec builds on code that isn't in this card's worktree. What it reported:", "",
          last.message, "", `${WAIT_ASK} It needs a new review and sign-off.`]
        : severe
        ? [`As the spec keeper, you stopped the card on a severe issue:`, "", last.message, "",
          "The person sent the card back to Spec. Revise the spec with them, then say briefly what you changed. It " +
            "needs a new review and sign-off."]
        : [`The ${who} couldn't ${from === "build" ? "build" : "plan"} from the signed-off spec. What it reported:`, "",
          last.message, "",
          "Revise the spec to resolve this, then say briefly what you changed. It needs a new review and sign-off."];
      this.reopenSpec(cardId, from, opening, { reason: last.message, ...(last.wait ? { wait: true as const } : {}) });
      return this.summary(cardId);
    });
  }

  /**
   * The spec reopens on a move back to Spec from Plan, Build or Check, once the lane's own work is stopped: the shared
   * settle step (`settleForRevision`) settles every unsettled issue, withdraws an open keeper question, clears the review
   * and drops Check's held bugs. Then the spec writer starts with `opening`, or, during an amendment, the
   * amendment's turn with `amend`: an open amendment stays open, since this trip back to Spec is part of it
   * (docs/specs/2026-11-28-try-it-send-back.md).
   */
  private reopenSpec(
    cardId: string, from: Lane, opening: string[],
    amend: { reason: string; wait?: true; opening?: (amendment: AmendmentRow) => string[] },
  ): void {
    const card = this.requireCard(cardId);
    const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!)!;
    const amendment = this.openAmendment(card);
    // Stored Try it feedback goes with it: the developer's reason carries it to the spec writer, and after the new
    // sign-off the developer must get the new plan. During an amendment your words stay for the developer, who gets
    // them with the amendment's plan.
    const settled = this.settleForRevision(cardId, "spec", amendment ? {} : { feedback: null, keeperFixes: null });
    this.watchSpec(cardId);
    if (amendment) {
      this.db.updateAmendment(amendment.id, { summary: null, review: null, reason: null, skippedHash: null, signedOff: null, reviewed: false });
      this.addNote(cardId, "spec", `Back to Spec, still Amendment ${amendment.n}.`);
      this.startAmendment(cardId, this.db.getAmendment(amendment.id)!, {
        kind: "stopped", from, reason: amend.reason, settled, ...(amend.wait ? { wait: true as const } : {}),
        ...(amend.opening ? { opening: amend.opening(amendment) } : {}),
      });
      return;
    }
    const closing = settled.length
      ? ["", "These spec issues were still open on the card. They're closed now; settle in the spec what needs it:",
        issueList(settled)]
      : [];
    this.startTurn(cardId, writer.id, [...opening, ...closing].join("\n"), this.turnOptions(LANE_ROLE.spec!));
  }

  /**
   * Your Back to Spec on a step's question in Check: the card goes back to Spec with the step's problem, as Back to
   * Spec from Check after a severe verdict does. It needs a new review and sign-off, and the round's held bugs don't
   * travel (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, Your answers).
   */
  private async stepBackToSpec(cardId: string, issue: SpecIssue): Promise<void> {
    await this.oneMoveAtATime(cardId, async () => {
      const card = this.requireCard(cardId);
      if (card.lane !== "check") return;
      await this.stopCardServers(cardId, "check");
      if (this.gone(cardId)) return;
      const step = this.stepOfIssue(card, issue);
      const run = step ? card.stepRuns[step.key] : undefined;
      if (step && run?.checkFails) this.setRuns(cardId, { [step.key]: withoutFails(run) }, "you");
      const name = issue.where.slice(STEP_WHERE.length);
      const found = issue.problem.startsWith(STEP_ASK_PROBLEM) ? issue.problem.slice(STEP_ASK_PROBLEM.length) : issue.problem;
      const said = run?.ran ? `The developer said: ${sentence(run.ran)}` : "The developer's report doesn't say it ran.";
      const problem = `“${name}” failed in Check twice. The reviewer found: ${sentence(found)} ${said}`;
      const ask = "Revise the spec with them so the step can reach its place, or so it no longer has to run in Build, " +
        "then say briefly what you changed. It needs a new review and sign-off.";
      this.addNote(cardId, "check", `You sent the card back to Spec over “${name}”.`);
      this.reopenSpec(cardId, "check",
        ["A step outside the repo failed in Check twice, and the person sent the card back to Spec:", "", problem, "", ask],
        {
          reason: problem,
          opening: (amendment) => [
            `Amendment ${amendment.n} to the spec at ${card.specPath} couldn't go on: a step outside the repo failed in ` +
              "Check twice, and the person sent the card back to Spec:",
            "",
            problem,
            "",
            `${ask} The amendment began with this feedback from Try it: ${amendment.words}`,
          ],
        });
    });
  }

  /**
   * The leave step Back to Spec, Back to Refine and Narrow the scope share (docs/specs/2026-12-16-way-out-for-stopped-cards.md,
   * Key decisions): `stopForRevision` stops the card's servers and commits a build's partial work, after aborting an
   * unfinished merge; `settleForRevision` settles the issues, withdraws the keeper's open question, resets the review
   * and moves the card. Back to Spec runs the two halves apart, with `reopenSpec` between them. Returns the issues it
   * settled. Run inside oneMoveAtATime.
   */
  private async leaveForRevision(
    card: CardRow, to: Lane, patch: Partial<CardRow>, hooks: { before?: () => void; after?: () => void } = {},
  ): Promise<SpecIssue[]> {
    await this.stopForRevision(card);
    return this.settleForRevision(card.id, to, patch, hooks);
  }

  /** The leave step's first half: stop the lane's servers, and in Build abort an unfinished merge and commit the work. */
  private async stopForRevision(card: CardRow): Promise<void> {
    const cardId = card.id;
    const from = card.lane;
    if (from === "check") await this.stopCardServers(cardId, "check");
    if (from === "build") {
      const worktree = card.worktreePath!;
      try {
        await this.stopCardServers(cardId, "build");
        if (await this.deps.git.mergeInProgress(worktree)) await this.deps.git.abortMerge(worktree);
        await this.deps.git.commitAll(worktree, `Build (unfinished): ${card.title}`, card.setup?.copied);
      } catch (error) {
        throw new HttpError(409, `The build's partial work couldn't be committed: ${(error as Error).message}`);
      }
    }
  }

  /**
   * The leave step's second half, in one transaction: every issue not yet settled is settled, so the spec writer gets
   * them and none is judged or asked after the new sign-off (docs/specs/2026-11-28-spec-keeper.md, After the batch);
   * an open keeper question is withdrawn; the review is cleared; and Check's held bugs don't travel
   * (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md). The card moves to `to` with `patch`; `before`
   * runs first inside the transaction, and `after` last. Returns the issues it settled.
   */
  private settleForRevision(
    cardId: string, to: Lane, patch: Partial<CardRow>, hooks: { before?: () => void; after?: () => void } = {},
  ): SpecIssue[] {
    const card = this.requireCard(cardId);
    const settled = this.db.issuesFor(cardId).filter((i) => UNSETTLED.includes(i.status));
    const open = this.db.openPendingFor(cardId);
    const question = open?.item.kind === "question" && open.item.issueIds ? open : null;
    let check = card.check;
    if (check?.held) {
      const { held: _dropped, ...rest } = check;
      check = rest;
    }
    this.db.transaction(() => {
      hooks.before?.();
      this.db.setIssueStatus(settled.map((i) => i.id), "settled");
      if (question) this.db.setPendingAnswer(question.id, { withdrawn: true });
      this.db.updateCard(cardId, {
        lane: to, reviewedSpecHash: null, reviewApplying: false, signoffAfterReview: false, shipAfterCheck: false,
        judging: null, check, ...patch,
      });
      hooks.after?.();
    });
    if (question) this.deps.hub.emit({ type: "pending.updated", cardId, pending: null });
    return settled;
  }

  /**
   * The checks Back to Refine and Narrow the scope share: Build or Check, not paused or waiting, nothing running, and
   * the lane's newest line offers the action. Returns that line.
   */
  private requireWayOut(card: CardRow, action: "back-to-refine" | "narrow", refusal: string): Extract<ChatItem, { kind: "error" }> {
    const to = laneAfter(card.lane, action);
    if (!to) throw new HttpError(409, refusal);
    this.refuseWhileWaiting(card);
    this.requireOffered(card.id, card.lane, action);
    return this.db.lastChatItem(card.id, card.lane) as Extract<ChatItem, { kind: "error" }>;
  }

  /**
   * An open amendment stays open on Back to Refine and Narrow the scope, and is taken over: you're back in the
   * conversation, so Sign off is yours (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Open questions).
   */
  private takeOverAmendment(amendment: AmendmentRow | null): void {
    if (!amendment) return;
    this.db.updateAmendment(amendment.id, {
      step: "spec", summary: null, review: null, reason: null, skippedHash: null, signedOff: null, reviewed: false,
      takenOver: true,
    });
  }

  /**
   * Back to Refine, a way out of a severe verdict in Build or Check (docs/specs/2026-12-16-way-out-for-stopped-cards.md,
   * Back to Refine): the brief is wrong. The card goes to Refine with its worktree, branch, spec, mockup, setup, route
   * and size, and the same product owner reopens the brief with the finding. After Good the same spec writer revises
   * the spec, which needs a new review and sign-off.
   */
  async backToRefine(cardId: string): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    // Before sign-off, a card in Mockup or Spec goes back a lane with nothing severe behind it.
    if (card.lane === "mockup" || card.lane === "spec") {
      if (!this.signedOffBefore(cardId)) return this.goBack(cardId, "refine");
      throw new HttpError(409, "Only a card in Build or Check can go back to Refine.");
    }
    const last = this.requireWayOut(card, "back-to-refine", "Only a card in Build or Check can go back to Refine.");
    const owner = this.db.getSessionFor(cardId, "refine", LANE_ROLE.refine!);
    if (!owner) throw new HttpError(409, "This card has no product owner to go back to.");
    const amendment = this.openAmendment(card);
    const options = this.checkedOptions(LANE_ROLE.refine!);
    return this.oneMoveAtATime(cardId, async () => {
      const settled = await this.leaveForRevision(card, "refine", {
        state: "needs-you", ...(amendment ? {} : { feedback: null, keeperFixes: null }),
      }, { after: () => this.takeOverAmendment(amendment) });
      this.addNote(cardId, "refine",
        "Back to Refine on a severe issue. The product owner reopens the brief with you. The spec stays, and the spec " +
          "writer revises it after Good.");
      const message = [
        "The spec keeper stopped this card on a severe issue, after it was built from its spec. The person sent it back " +
          "to Refine to rethink the brief. The finding:",
        "",
        last.message,
        ...(settled.length
          ? ["", "These spec issues were still open on the card. They're closed now:", issueList(settled)]
          : []),
        "",
        `The spec stays at ${card.specPath}, and the spec writer revises it after Good. The worktree and its code stay ` +
          "too. Revise the brief with the person: say what you'd change and why, and ask what you need to know.",
      ].join("\n");
      this.startTurn(cardId, owner.id, message, options);
      return this.summary(cardId);
    });
  }

  /**
   * Back to Refine from Mockup or Spec, and Back to Mockup from Spec, before the card's first sign-off
   * (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md). The card keeps its brief, chats, mockup and worktree, and
   * no turn starts: you write to the session it comes back to, or say Good again. Leaving Spec drops the draft spec and
   * undoes Keep, git first, so a git failure leaves the card in Spec and a second press finishes.
   */
  async goBack(cardId: string, to: "refine" | "mockup"): Promise<CardSummary> {
    const check = (): CardRow => {
      const card = this.requireCard(cardId);
      if ((card.lane !== "mockup" && card.lane !== "spec") || laneAfter(card.lane, to === "refine" ? "back-to-refine" : "back-to-mockup") !== to) {
        throw new HttpError(409, to === "refine" ? "Only a card in Mockup or Spec can go back to Refine." : "Only a card in Spec can go back to Mockup.");
      }
      this.refuseWhileWaiting(card);
      if (this.signedOffBefore(cardId)) {
        throw new HttpError(409, "Only a card that hasn't been signed off goes back to Refine or Mockup.");
      }
      if (to === "mockup" && !card.mockup) {
        throw new HttpError(409, "This card skipped Mockup. Go back to Refine and say Good · on to Mockup.");
      }
      // The page's greyed reasons (shared laneActions' goBackReason): a waiting question, the review, then a running turn.
      const who = card.lane === "spec" ? "spec writer" : "designer";
      if (this.db.openPendingFor(cardId)) throw new HttpError(409, `Answer the ${who} first.`);
      if (card.lane === "spec" && (this.reviews.has(cardId) || card.reviewApplying)) {
        throw new HttpError(409, "Wait for the review to finish.");
      }
      if (this.anyTurnRunning(cardId)) throw new HttpError(409, `Wait for the ${who} to finish.`);
      return card;
    };
    check();
    return this.oneMoveAtATime(cardId, async () => {
      const card = check();
      const fromSpec = card.lane === "spec";
      const kept = card.mockup?.kept === true;
      const session = this.db.getSessionFor(cardId, to, LANE_ROLE[to]!);
      if (!session) throw new HttpError(409, `This card has no ${TALK_SESSION[to]} to go back to.`);
      const writer = fromSpec ? this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!) : undefined;
      if (fromSpec) await this.dropDraftSpec(card);
      this.db.transaction(() => {
        // Each a line of its own, not an aside: an error line above it is behind the card now.
        this.addNote(cardId, card.lane, `You sent the card back to ${laneName(to)}.${fromSpec ? " The draft spec is dropped." : ""}`);
        // The answers the hive took for the dropped spec go with it: the next spec writer asks again.
        if (writer) this.db.dropDecisions(writer.id);
        this.db.updateCard(cardId, {
          lane: to, state: "needs-you", turnStatus: null, moveError: null,
          ...(card.mockup ? { mockup: { ...card.mockup, kept: null, shot: null } } : {}),
          ...(fromSpec
            ? {
              specPath: null, reviewedSpecHash: null, reviewApplying: false, signoffAfterReview: false,
              signoffAfterAnswers: false, retelling: null,
            }
            : {}),
        });
        // After the move, which clears every earlier one.
        this.db.updateSession(session.id, { backNote: backNote(card.lane, to, kept) });
        this.addNote(cardId, to, `Back from ${laneName(card.lane)}.${fromSpec ? " The draft spec is dropped." : ""} ` +
          `Write to the ${TALK_SESSION[to]}, or say Good again.`);
      });
      this.lastSpec.delete(cardId);
      this.emitCard(cardId);
      this.emitMockup(cardId);
      return this.summary(cardId);
    });
  }

  /**
   * Git's part of leaving Spec before sign-off: Keep's commit is taken back with the pages left in the worktree, and the
   * draft spec goes, out of git too when a sign-off that failed had committed it. Each step is safe to run again.
   */
  private async dropDraftSpec(card: CardRow): Promise<void> {
    const worktree = card.worktreePath!;
    try {
      if (card.mockup?.kept) await this.deps.git.untrack(worktree, card.mockup.folder, `Mockup taken back: ${card.title}`);
      if (card.specPath) {
        await this.deps.git.untrack(worktree, card.specPath, `Spec draft dropped: ${card.title}`);
        this.watch.unwatch(card.id);
        rmSync(join(worktree, card.specPath), { force: true });
      }
    } catch (error) {
      this.watchSpec(card.id);
      throw new HttpError(409, `The draft spec couldn't be dropped: ${sentence((error as Error).message)} Try again.`);
    }
  }

  /**
   * Narrow the scope, a way out of a severe verdict in Build or Check (docs/specs/2026-12-16-way-out-for-stopped-cards.md,
   * Narrow the scope): Back to Spec with your words in it. The words go into the Spec chat as yours, and the spec writer
   * cuts the spec to them; it needs a new review and sign-off.
   */
  async narrow(cardId: string, body: unknown): Promise<CardSummary> {
    const raw = (body as { text?: unknown } | null | undefined)?.text;
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text) throw new HttpError(400, "Say what to cut.");
    const card = this.requireCard(cardId);
    const from = card.lane;
    const last = this.requireWayOut(card, "narrow", "Only a card in Build or Check can narrow its scope.");
    const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!);
    if (!writer) throw new HttpError(409, "This card has no spec writer to go back to.");
    const amendment = this.openAmendment(card);
    const options = this.checkedOptions(LANE_ROLE.spec!);
    this.claimImages(cardId, text);
    return this.oneMoveAtATime(cardId, async () => {
      // History reads what you cut from the leaving lane's `narrow` event (docs/architecture/data-model.md).
      const settled = await this.leaveForRevision(card, "spec", amendment ? {} : { feedback: null, keeperFixes: null }, {
        before: () => this.db.addEvent(cardId, "narrow", { text, lane: from }, randomUUID()),
        after: () => this.takeOverAmendment(amendment),
      });
      this.watchSpec(cardId);
      this.addChat(cardId, "spec", "you", text);
      const message = [
        "As the spec keeper, you stopped the card on a severe issue:",
        "",
        last.message,
        "",
        "The person chose to narrow the scope. What to cut, in their words:",
        "",
        text,
        "",
        `Cut the spec at ${card.specPath} to that, and keep the rest. Then say briefly what you changed. It needs a new ` +
          "review and sign-off.",
        ...(settled.length
          ? ["", "These spec issues were still open on the card. They're closed now; settle in the spec what needs it:",
            issueList(settled)]
          : []),
      ].join("\n");
      this.startTurn(cardId, writer.id, message, options);
      return this.summary(cardId);
    });
  }

  /**
   * Back to Spec on a card a sign-off paused in Plan or Build: the spec reopens with no turn started, for you to tell
   * the spec writer what to change, and it needs a new review and sign-off. An open amendment stays open, at step
   * `spec`, with no amendment turn (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Back to Spec).
   * You pulled the card back to change it, so the amendment is taken over and Sign off is yours: it won't sign off on
   * its own after a fresh review (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md).
   */
  private async backToSpecFromPause(card: CardRow): Promise<CardSummary> {
    const cardId = card.id;
    const from = card.lane;
    if (this.starting.has(cardId)) throw new HttpError(409, "The card is moving. Try again in a moment.");
    if (this.db.heldForCard(cardId).length > 0) {
      throw new HttpError(409, "The card waits for the restart. Try again after the restart.");
    }
    if (!this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!)) {
      throw new HttpError(409, "This card has no spec writer to go back to.");
    }
    const amendment = this.openAmendment(card);
    return this.oneMoveAtATime(cardId, async () => {
      if (from === "build") {
        const worktree = card.worktreePath!;
        try {
          await this.stopCardServers(cardId, "build");
          if (await this.deps.git.mergeInProgress(worktree)) await this.deps.git.abortMerge(worktree);
          await this.deps.git.commitAll(worktree, `Build (unfinished): ${card.title}`, card.setup?.copied);
        } catch (error) {
          throw new HttpError(409, `The build's partial work couldn't be committed: ${(error as Error).message}`);
        }
      }
      const unsettled: IssueStatus[] = ["open", "judged", "severe", "waiting", "held"];
      const settled = this.db.issuesFor(cardId).filter((i) => unsettled.includes(i.status));
      const open = this.db.openPendingFor(cardId);
      const question = open?.item.kind === "question" && open.item.issueIds ? open : null;
      // A turn a setup's end held while paused is dropped with the pause, and its message with it.
      const held = this.requireCard(cardId).paused?.turn?.sessionId ?? null;
      this.db.transaction(() => {
        this.db.setIssueStatus(settled.map((i) => i.id), "settled");
        if (question) this.db.setPendingAnswer(question.id, { withdrawn: true });
        if (held) this.db.updateSession(held, { lastMessage: null });
        this.db.updateCard(cardId, {
          paused: null, lane: "spec", state: "needs-you", reviewedSpecHash: null, reviewApplying: false,
          signoffAfterReview: false, shipAfterCheck: false, judging: null,
          ...(amendment ? {} : { feedback: null, keeperFixes: null }),
        });
        if (amendment) {
          this.db.updateAmendment(amendment.id, {
            step: "spec", summary: null, review: null, reason: null, skippedHash: null, signedOff: null, reviewed: false,
            takenOver: true,
          });
        }
      });
      if (question) this.deps.hub.emit({ type: "pending.updated", cardId, pending: null });
      this.watchSpec(cardId);
      this.addNote(cardId, "spec", "Back to Spec. Tell the spec writer what to change. The spec needs a new review and sign-off.");
      this.settle(cardId);
      this.emitCard(cardId);
      return this.summary(cardId);
    });
  }

  /** One more round for a card that Check stopped: back to the same developer with the last round's bugs. */
  async backToBuild(cardId: string): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    const to = laneAfter(card.lane, "back-to-build");
    if (!to) throw new HttpError(409, "Only a card in Check or Ship can go back to Build.");
    this.refuseWhileWaiting(card);
    // A done step's line going into the repo, in Try it or Ship: the card mustn't move under it.
    if ((card.lane === "tryit" || card.lane === "ship") && this.handingOff.has(cardId)) {
      throw new HttpError(409, "Wait for the running turn to finish.");
    }
    // A Send back whose pick failed: your stored words go to Build (docs/specs/2026-11-28-try-it-send-back.md).
    if (card.lane === "tryit") {
      this.requireOffered(cardId, "tryit", "back-to-build");
      // A step that failed: its line's reason is the Build feedback
      // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Try it shows the result).
      const last = this.db.lastChatItem(cardId, "tryit");
      const text = card.sendBack?.text ?? (last?.kind === "error" ? last.message : "");
      return this.feedback(cardId, { text, lane: "build" });
    }
    this.requireOffered(cardId, card.lane, "back-to-build");
    if (card.lane === "ship") {
      // A Retry's landing runs with the old error line still last until its first note: it mustn't be pulled from under it.
      if (this.landingProjects.get(card.projectId) === cardId) throw new HttpError(409, "The card is landing.");
      this.refuseWhilePressing(cardId);
      // The tests failed on the squash: their output goes to the developer, and after Check the card returns to Ship.
      const last = this.db.lastChatItem(cardId, "ship");
      return this.oneMoveAtATime(cardId, async () => {
        this.shipToBuild(cardId, last?.kind === "error" ? last.message : "Landing on main stopped.");
        return this.summary(cardId);
      });
    }
    return this.oneMoveAtATime(cardId, async () => {
      const developer = this.db.getSessionFor(cardId, "build", LANE_ROLE.build!);
      this.db.transaction(() => {
        this.db.updateCard(cardId, { lane: to, build: null });
        if (developer) this.db.updateSession(developer.id, { lastMessage: null });
      });
      this.emitCard(cardId);
      void this.startDeveloper(cardId)
        .catch((error: unknown) => this.log(`Starting the developer of card ${cardId} failed: ${String(error)}`));
      return this.summary(cardId);
    });
  }

  /**
   * Retry in a Check the card's route leaves out, and the startup sweep's way on there: the spec keeper's batch for the
   * open spec issues, never a reviewer; with none open, on to the lane after Check
   * (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, The moves).
   */
  private async keeperOnlyCheck(cardId: string): Promise<void> {
    const issues = this.db.issuesFor(cardId);
    const open = issues.filter((i) => i.status === "open");
    if (open.length > 0) return this.startKeeper(cardId, "batch", open);
    // An issue that waits for you is asked here, and your answers move the card on
    // (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, Check holds the card while an issue waits).
    if (issues.some((i) => i.status === "waiting")) {
      this.addNote(cardId, "check", KEEPER_QUESTION_WAITS);
      return this.askWaitingIssues(cardId);
    }
    await this.oneMoveAtATime(cardId, async () => {
      const card = this.requireCard(cardId);
      await this.afterLeftOutCheck(cardId, "check", laneAfterCheckPasses(card.shipAfterCheck, routeSkip(card.route)));
      return this.summary(cardId);
    });
  }

  /** Try it as built, for a card that Check stopped or couldn't review. */
  async moveOn(cardId: string): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    const to = laneAfter(card.lane, "move-on");
    if (!to) throw new HttpError(409, "Only a card in Check can move on to Try it.");
    this.refuseWhileWaiting(card);
    this.requireOffered(cardId, card.lane, "move-on");
    return this.oneMoveAtATime(cardId, async () => {
      // Past a seeder that didn't finish before the tester: on to the tester without the seed, not to Try it. It finds
      // the seed set and runs, and the round lands and routes as usual
      // (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md, The seeder's turn in Check).
      if (isSeederLine(card.seed, this.db.lastChatItem(cardId, "check") ?? null)) {
        this.addNote(cardId, "check", "You moved on without the test data. The tester runs on the data as the seeder left it.");
        void this.handOff(cardId, () => this.startTester(cardId));
        return this.summary(cardId);
      }
      // Past a tester that didn't finish, the round lands first as it stands: every bullet is yours to try, and its
      // issues are open with the rest (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, Check's way on).
      if (card.checkRun?.reviewer) {
        const last = this.db.lastChatItem(cardId, "check");
        const reason = last?.kind === "error" ? last.message : "The tester didn't finish.";
        const bullets = card.checkRun.bullets ?? this.bulletsOf(card);
        this.addNote(cardId, "check",
          `Round ${card.checkRun.round} lands as it stands: the tester didn't finish, so its bullets are yours to try.`);
        this.landRound(cardId, {
          outcome: "didnt-finish", reason, summary: "", mockup: null, app: [], shared: [], issues: [],
          bullets: unverified(bullets, reason),
        }, { move: false });
      }
      const issues = this.db.issuesFor(cardId);
      const open = issues.filter((i) => i.status === "open");
      // Move on means Try it as built, so a card Ship sent back goes to Try it after its questions, not back to Ship
      // (docs/specs/2026-11-28-keeper-questions-in-check.md), and a route that left out Try it gets it back
      // (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md).
      const back: Partial<CardRow> = { ...(card.shipAfterCheck ? { shipAfterCheck: false } : {}), ...this.tryItBack(card) };
      if (Object.keys(back).length > 0) this.db.updateCard(cardId, back);
      // An issue that waits for you holds the card in Check on every way out: its question is asked here, and your
      // answers move the card on (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md).
      const waits = issues.some((i) => i.status === "waiting");
      const askHere = () => {
        this.addNote(cardId, "check", KEEPER_QUESTION_WAITS);
        this.askWaitingIssues(cardId);
        return this.summary(cardId);
      };
      // Past a keeper turn that failed: the issues it was judging stay open, shown as not judged.
      if (card.judging) {
        this.db.updateCard(cardId, { judging: null });
        this.addNote(cardId, "check", waits
          ? "You moved on past the spec keeper. Its issues aren't judged."
          : "You moved the card on to Try it past the spec keeper. Its issues aren't judged.");
        if (waits) return askHere();
      } else if (issues.some((i) => i.status === "severe")) {
        // After a severe verdict, the batch is taken as built: the severe issue and its code fixes are asked here, and
        // your answers move the card on.
        this.db.setIssueStatus(issues.filter((i) => i.status === "severe" || i.status === "judged").map((i) => i.id), "waiting");
        this.emitIssues(cardId);
        this.addNote(cardId, "check",
          "You moved the card on as built. The spec keeper's questions wait here for your answers, then the card goes " +
            "back to Build if you ask for a code change, otherwise on to Try it.");
        this.askWaitingIssues(cardId);
        return this.summary(cardId);
      } else if (open.length > 0) {
        // The batch is judged first, as built: every code fix becomes a question.
        this.addNote(cardId, "check", "You moved the card on to Try it as built.");
        this.startKeeper(cardId, "as-built", open);
        return this.summary(cardId);
      } else if (waits) {
        return askHere();
      } else {
        this.addNote(cardId, "check", "You moved the card on to Try it as built.");
      }
      await this.moveToTryIt(cardId, "check");
      return this.summary(cardId);
    });
  }

  /**
   * The card moves on to Try it: whatever listens on its ports goes, and its app starts. The spec keeper's questions
   * were asked in Check (docs/specs/2026-11-28-keeper-questions-in-check.md). `also` lands with the lane change.
   * The lane changes before the ports are swept, as Check's passing round does, so a restart can't find the card
   * still in Check with its answers given or its keeper turn marked unfinished.
   */
  private async moveToTryIt(cardId: string, from: Lane, also: Partial<CardRow> = {}, note?: string): Promise<void> {
    // The amendment's trip ends here: it's no longer open (docs/specs/2026-11-28-try-it-send-back.md).
    this.db.updateCard(cardId, { lane: "tryit", shipAfterCheck: false, amendment: null, ...also });
    this.emitCard(cardId);
    // In Try it now, so the note reaches the page live (addChat emits only for the card's lane).
    if (note) this.addNote(cardId, "tryit", note);
    if (from === "check") this.tryItNote(cardId);
    // The seeder prepares the test data first when no seed was made this start, then the app starts
    // (docs/specs/2026-12-03-test-data-for-try-it.md, When the seeder runs).
    await this.openTryIt(cardId, () => this.stopCardServers(cardId, from));
  }

  /** A button on an error line counts only while nothing runs and that line is still the lane's last. */
  private requireOffered(cardId: string, lane: Lane, action: ErrorAction): void {
    if (this.anyTurnRunning(cardId)) throw new HttpError(409, "Wait for the running turn to finish.");
    const last = this.db.lastChatItem(cardId, lane);
    if (!last || last.kind !== "error" || !last.actions.includes(action)) {
      throw new HttpError(409, "That isn't on offer for this card any more.");
    }
  }

  // ---------- deleting a card ----------

  /** A card being deleted counts as gone at the public entry points (the routes ask before calling in). */
  isDeleting(cardId: string): boolean {
    return this.deleting.has(cardId);
  }

  /**
   * Background work for the card stands down: it's being deleted, or already is. The mark alone isn't enough, since
   * it lifts when the delete ends while a start awaiting git may still be on its way.
   */
  private gone(cardId: string): boolean {
    return this.deleting.has(cardId) || this.parking.has(cardId) || !this.db.getCard(cardId);
  }

  /**
   * Deletes a card for good at once, without the bin: everything it runs is stopped, its worktree and branch are removed,
   * and every row and bit of memory about it goes. The page deletes through `binCard`. Refused only while it lands on main or a move is in flight. A git step that fails is
   * listed in `left`, and the card is deleted anyway (docs/specs/2026-11-27-delete-a-card.md).
   */
  async deleteCard(cardId: string, also: readonly string[] = []): Promise<{ left: string[] }> {
    if (this.deleting.has(cardId)) throw new HttpError(404, "No such card.");
    const card = this.requireCard(cardId); // read once; the steps below work from this row
    if (this.landingProjects.get(card.projectId) === cardId) throw new HttpError(409, "Wait for the landing to finish.");
    if (this.moving.has(cardId)) throw new HttpError(409, "This card is moving. Try again in a moment.");
    this.refuseWhilePressing(cardId);
    // Its own project's ideas that wait for it go too, and only the ones the question named: a chain that changed since
    // is refused, so Delete never removes an idea you weren't shown
    // (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Delete). Another project's ideas stay and lose
    // no work, so the question may be out of date about those (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md).
    const chain = this.goesWith(cardId, also);
    // In the same tick as the card's own mark, so Home and the Ideas page drop them at once. Ideas run nothing.
    for (const id of chain) this.deleting.add(id);
    const endWork = this.inFlight();
    try {
      return await this.deleteCardNow(card, chain);
    } catch (error) {
      // The card and its ideas are still there: without this, they'd stay hidden until the hive restarts.
      for (const id of [cardId, ...chain]) this.deleting.delete(id);
      this.deletingTurns.delete(cardId);
      if (this.db.getCard(cardId)) {
        this.settle(cardId);
        this.emitCard(cardId);
      }
      throw error;
    } finally {
      endWork();
    }
  }

  /** The ideas Delete takes with a card, refused unless the question named exactly those. */
  private goesWith(cardId: string, also: readonly string[]): string[] {
    const chain = deletedWith(cardId, chainCards(this.db.listCards().filter((c) => !this.deleting.has(c.id)))).goes.map((e) => e.id);
    const named = new Set(also);
    if (named.size !== chain.length || chain.some((id) => !named.has(id))) {
      throw new HttpError(409, "The ideas that wait for this card changed. Look again before you delete.");
    }
    if (chain.some((id) => this.moving.has(id))) throw new HttpError(409, "An idea that waits for it is moving. Try again in a moment.");
    return chain;
  }

  // ---------- the bin (docs/changelog/2026-12-24-deleted-cards-go-to-a-bin.md) ----------

  /** Whether the card is in the bin: the card routes say so instead of "No such card." */
  inBin(cardId: string): boolean {
    return !!this.db.getCard(cardId, { binned: true })?.binned;
  }

  /**
   * Delete card: the card goes to the bin for an hour, with its project's ideas that wait for it. Pause stops its work,
   * so nothing of it runs there and Restore can carry on where it stopped; its worktree, branches, ports and rows stay.
   * Refused while the card lands or moves, as Pause is.
   */
  async binCard(cardId: string, also: readonly string[] = []): Promise<BinCardResult> {
    if (this.deleting.has(cardId)) throw new HttpError(404, "No such card.");
    const card = this.requireCard(cardId);
    if (this.landingProjects.get(card.projectId) === cardId) throw new HttpError(409, "Wait for the landing to finish.");
    if (this.moving.has(cardId) || this.pauseBusy.has(cardId)) throw new HttpError(409, "This card is moving. Try again in a moment.");
    this.refuseWhilePressing(cardId);
    const named = this.goesWith(cardId, also);
    const endWork = this.inFlight();
    this.pauseBusy.add(cardId);
    try {
      const runs = card.lane !== "ideas" && card.lane !== "done";
      if (runs && !card.paused) await this.pauseNow(cardId, card, "Delete");
      if (runs) await this.endSetupForBin(cardId);
      this.watch.unwatch(cardId);

      // From here in one step. An idea that started while the work stopped is no longer one that waits, and stays.
      const now = this.requireCard(cardId);
      const { goes, stays } = deletedWith(cardId, chainCards(this.db.listCards().filter((c) => !this.deleting.has(c.id))));
      const ideas = goes.map((e) => e.id).filter((id) => named.includes(id));
      const waited = [cardId, ...ideas].flatMap((id) => this.db.getCard(id)?.waitsFor ?? []);
      const at = new Date().toISOString();
      const freed = this.db.transaction(() => {
        // A card on main frees no one: its ideas are ready already, and their list keeps it.
        const onMain = now.landed !== null || now.lane === "done";
        const loses = onMain ? [] : [...stays, ...goes.filter((e) => !ideas.includes(e.id))].map((e) => e.id);
        const freed = loses.filter((id) => {
          const idea = this.db.getCard(id);
          if (!idea?.waitsFor.includes(cardId)) return false;
          this.db.updateCard(id, { waitsFor: idea.waitsFor.filter((w) => w !== cardId) });
          return true;
        });
        const pause = now.paused;
        const carriesOn = !!pause && (card.paused !== null || pause.turn !== null || pause.signoff === true || pause.developerStarts === true);
        this.db.setBinned(cardId, ideas, { at, staysPaused: carriesOn, freed });
        this.restartReady(freed);
        return freed;
      });
      for (const id of [cardId, ...ideas]) this.deps.hub.emit({ type: "card.deleted", cardId: id });
      this.emitOtherEnds([...freed, ...waited]);
      this.armBin(cardId, at);
      this.emitBin();
      return { entry: this.binEntry(this.db.getCard(cardId, { binned: true })!) };
    } finally {
      this.pauseBusy.delete(cardId);
      endWork();
    }
  }

  /** A setup Pause leaves to finish, or one that waits its turn, ends here: nothing of the card runs in the bin. */
  private async endSetupForBin(cardId: string): Promise<void> {
    if (this.db.getCard(cardId)?.setup?.status !== "running") return;
    const session = this.db.getSessionFor(cardId, "refine", SETUP);
    if (session && this.turns.has(session.id)) {
      const mark = (id: string) => {
        this.parkedSessions.add(id);
        this.stopping.add(id);
        return new Promise<void>((resolve) => this.parkWaiters.set(id, resolve));
      };
      await this.stopAndWait([session], mark, this.deps.pauseWaitMs ?? PAUSE_WAIT_MS);
      this.parkWaiters.delete(session.id);
      if (this.parkEnds.delete(session.id)) {
        this.parkedSessions.delete(session.id);
        this.stopping.delete(session.id);
        this.timedOut.delete(session.id);
      }
      clearTimeout(this.setupTimers.get(session.id));
      this.setupTimers.delete(session.id);
    }
    if (this.db.getCard(cardId)?.setup?.status === "running") {
      this.endSetup(cardId, { reason: "The card was deleted before it finished." }, { continueBuild: false });
    }
  }

  /** The bin's cards, the newest first. */
  bin(): BinEntry[] {
    const binned = this.db.listCards({ binned: true }).filter((card) => card.binned);
    return binned.filter((card) => card.binned!.with === null)
      .map((card) => this.binEntry(card, binned))
      .sort((a, b) => b.binnedAt.localeCompare(a.binnedAt));
  }

  private binEntry(card: CardRow, all: CardRow[] = this.db.listCards({ binned: true })): BinEntry {
    const stamp = card.binned!;
    return {
      card: {
        id: card.id, projectId: card.projectId, title: card.title, lane: card.lane,
        onMain: card.landed !== null || (card.lane === "done" && !card.dropped),
      },
      binnedAt: stamp.at,
      goesAt: new Date(Date.parse(stamp.at) + (this.deps.binMs ?? BIN_MS)).toISOString(),
      stopped: card.paused?.stopped ?? null,
      paused: stamp.staysPaused,
      branches: [...new Set([...(card.branch && card.landed === null ? [card.branch] : []), ...this.parkedBranches(card.id)])],
      ideas: all.filter((c) => c.binned?.with === card.id).map((c) => ({ id: c.id, title: c.title })),
    };
  }

  private emitBin(): void {
    const count = this.db.listCards({ binned: true }).filter((card) => card.binned?.with === null).length;
    this.deps.hub.emit({ type: "bin.updated", count });
  }

  /** The card's hour: at its end it goes for good. One that ran out while the hive was down goes at once. */
  private armBin(cardId: string, at: string): void {
    clearTimeout(this.binTimers.get(cardId));
    const timer = setTimeout(() => {
      this.deleteForGood(cardId)
        .then(({ left }) => left.forEach((line) => this.log(`A card's hour in the bin was up. Left behind: ${line}`)))
        .catch((error: unknown) => {
          if (this.inBin(cardId)) this.log(`Deleting card ${cardId} after its hour failed; the next start tries again: ${String(error)}`);
        });
    }, Math.max(0, Date.parse(at) + (this.deps.binMs ?? BIN_MS) - Date.now()));
    timer.unref?.();
    this.binTimers.set(cardId, timer);
  }

  /** The entry a Restore or a Delete for good is about, with the ideas that went with it. */
  private requireBinned(cardId: string): { card: CardRow; ideas: string[] } {
    const all = this.db.listCards({ binned: true });
    const card = all.find((c) => c.id === cardId && c.binned?.with === null);
    if (!card || this.deleting.has(cardId)) throw new HttpError(404, "It isn't in the bin any more.");
    return { card, ideas: all.filter((c) => c.binned?.with === cardId).map((c) => c.id) };
  }

  /**
   * Restore, or Undo: the card is back in its lane with the ideas that went with it. Nothing starts by itself: a card
   * whose work Delete stopped comes back paused, and Resume carries on. One that waited for you waits for you again.
   */
  restore(cardId: string): RestoreResult {
    const { card, ideas } = this.requireBinned(cardId);
    const stamp = card.binned!;
    const blocker = card.waitsFor.map((id) => this.db.getCard(id, { binned: true })).find((c) => c?.binned && c.lane !== "done" && c.landed === null);
    if (blocker) throw new HttpError(409, `Restore “${blocker.title}” first: this idea waits for it.`);
    // Delete waits 30 s at most for a turn to end: one that still runs would collide with what goes on after this.
    if (this.anyTurnRunning(cardId) || this.testerRuns.has(cardId) || this.testerEnding.has(cardId) || this.putBacks.has(cardId)) {
      throw new HttpError(409, "The card is still stopping. Restore it in a moment.");
    }
    clearTimeout(this.binTimers.get(cardId));
    this.binTimers.delete(cardId);
    const again = this.db.transaction(() => {
      this.db.setBinned(cardId, ideas, null);
      // The ideas of other projects wait for it again, unless they started meanwhile or the two would wait for each other.
      // One in the bin itself does too: it comes back waiting.
      const cards = this.db.listCards({ binned: true });
      return stamp.freed.filter((id) => {
        const idea = this.db.getCard(id, { binned: true });
        if (idea?.lane !== "ideas" || idea.waitsFor.includes(cardId)) return false;
        if (waitPickRefusal(cardId, { ideaId: id, cards, deleting: this.deleting })) return false;
        this.db.updateCard(id, { waitsFor: [...idea.waitsFor, cardId] });
        return true;
      });
    });
    if (card.lane === "spec" && card.specPath) this.watchSpec(cardId);
    if (card.paused && !stamp.staysPaused) this.resumeNow(cardId, this.requireCard(cardId), card.paused);
    else if (card.paused) this.addNote(cardId, card.lane, "You took the card out of the bin. It's paused: Resume carries on.");
    for (const id of [cardId, ...ideas]) this.emitCard(id);
    this.emitOtherEnds([...again, ...[cardId, ...ideas].flatMap((id) => this.db.getCard(id)?.waitsFor ?? [])]);
    this.emitBin();
    return { card: this.summary(cardId) };
  }

  /** Delete for good, and the end of the hour: what Delete did before there was a bin. */
  async deleteForGood(cardId: string): Promise<{ left: string[] }> {
    const { card, ideas } = this.requireBinned(cardId);
    for (const id of [cardId, ...ideas]) this.deleting.add(id);
    const endWork = this.inFlight();
    try {
      return await this.deleteCardNow(card, ideas);
    } catch (error) {
      for (const id of [cardId, ...ideas]) this.deleting.delete(id);
      this.deletingTurns.delete(cardId);
      throw error;
    } finally {
      endWork();
      this.emitBin();
    }
  }

  /** Empty the bin: each card for good, one after the other. */
  async emptyBin(): Promise<{ left: string[] }> {
    const left: string[] = [];
    for (const { card } of this.bin()) {
      if (this.deleting.has(card.id)) continue;
      left.push(...(await this.deleteForGood(card.id)).left.map((line) => `${card.title}: ${line}`));
    }
    return { left };
  }

  /**
   * Marks the card as going and interrupts every running turn of every session of it, not waiting for them: the mark
   * stays until the last of them has ended, so even a late one stands down. A turn already interrupted for it isn't
   * interrupted again.
   */
  private markDeleting(cardId: string): void {
    this.deleting.add(cardId);
    this.cancelApiWait(cardId);
    const interrupted = this.deletingTurns.get(cardId) ?? new Set<string>();
    for (const session of this.db.sessionsFor(cardId)) {
      const turn = this.turns.get(session.id);
      if (!turn || interrupted.has(session.id)) continue;
      interrupted.add(session.id);
      this.stopping.add(session.id);
      void turn.interrupt().catch(() => undefined);
    }
    if (interrupted.size) this.deletingTurns.set(cardId, interrupted);
  }

  /**
   * Delete card's steps, after its refusals: shared by Delete card and a project's removal. `chain` is the ideas that
   * wait for the card, already marked deleting: their rows go in the card's transaction, since they have no worktree,
   * branch or app of their own to clear.
   */
  private async deleteCardNow(card: CardRow, chain: readonly string[] = []): Promise<{ left: string[] }> {
    const cardId = card.id;
    const root = this.db.getProject(card.projectId)?.path;
    const sessions = this.db.sessionsFor(cardId);
    this.markDeleting(cardId);
    // Out of the queue before any await, so the cards behind it move up at once.
    clearTimeout(this.binTimers.get(cardId));
    this.binTimers.delete(cardId);
    if (this.db.getCard(cardId)?.queueTicket != null) {
      this.db.updateCard(cardId, { queueTicket: null });
      this.renumber(card.projectId);
    }

    // The tester's run: a set-aside under way stops, a put back under way finishes, and the copy goes without being put
    // back, since the worktree goes too (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
    this.testerRuns.get(cardId)?.abort.abort();
    await this.testerEnding.get(cardId);
    await this.putBacks.get(cardId)?.catch(() => undefined);
    await this.apps.clear(cardId).catch((error: unknown) => this.log(`Stopping the app of card ${cardId} failed: ${String(error)}`));
    if (card.port !== null && card.worktreePath) {
      await this.ports.stopListeners(cardPorts(card.port), card.worktreePath)
        .catch((error: unknown) => this.log(`Clearing the ports of card ${cardId} failed: ${String(error)}`));
    }
    await this.removeQuietly(this.setAsideFolder(cardId));
    await this.removeQuietly(this.shotFolder(cardId));
    this.watch.unwatch(cardId);

    const left: string[] = [];
    if (root && card.worktreePath) {
      try {
        if (existsSync(card.worktreePath)) await this.deps.git.removeWorktree(root, card.worktreePath);
        else await this.deps.git.pruneWorktrees(root);
      } catch (error) {
        left.push(`The worktree ${card.worktreePath}: ${sentence((error as Error).message)}`);
      }
    }
    if (root && card.branch && (await this.deps.git.hasBranch(root, card.branch).catch(() => false))) {
      try {
        await this.deps.git.deleteBranch(root, card.branch);
      } catch (error) {
        left.push(`The branch ${card.branch}: ${sentence((error as Error).message)}`);
      }
    }
    // Every branch an earlier start was parked on goes too, the card's own and those of the ideas in its waiting chain,
    // which go with it: once their rows are gone, nothing in the hive could find those branches again
    // (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md, Delete and removal).
    // A Dropped card's `drop` event keeps the branches of the ideas that went with it: Delete removes them too.
    const parkedBranches = [...new Set([...[cardId, ...chain].flatMap((id) => this.parkedBranches(id)), ...this.dropIdeaBranches(cardId)])];
    for (const branch of parkedBranches) {
      if (!root || branch === card.branch || !(await this.deps.git.hasBranch(root, branch).catch(() => false))) continue;
      try {
        await this.deps.git.deleteBranch(root, branch);
      } catch (error) {
        left.push(`The branch ${branch}: ${sentence((error as Error).message)}`);
      }
    }

    // What the deleted cards waited for, whose waitedBy loses them; and the cards that lose a wait, of which an idea
    // that waits for nothing more is ready from now.
    const waited = [cardId, ...chain].flatMap((id) => this.db.getCard(id, { binned: true })?.waitsFor ?? []);
    const images = this.imagesOf([cardId, ...chain]);
    const freed = this.db.transaction(() => {
      const changed = this.db.deleteCards([cardId, ...chain]);
      this.restartReady(changed);
      return changed;
    });
    this.images.unlink(images);
    this.pulse.dropCard(cardId);
    for (const id of [cardId, ...chain]) {
      this.reviews.delete(id);
      this.lastSpec.delete(id);
      this.landedSpecs.delete(id);
      this.historySpecs.delete(id);
      this.sizeFigures.delete(id);
      this.moving.delete(id);
      this.starting.delete(id);
      this.setupStopped.delete(id);
      for (const set of [this.testerWaitsForSetup, this.testerStopWaits, this.seederWaitsForSetup, this.seederStopped]) set.delete(id);
      this.appFailures.delete(id);
      // A run whose turn was interrupted ends without its turn's end, which stands down for a deleted card.
      const run = this.testerRuns.get(id);
      if (run) {
        rmSync(run.output, { recursive: true, force: true });
        this.testerRuns.delete(id);
      }
      clearTimeout(this.appTimers.get(id));
      this.appTimers.delete(id);
    }
    const interrupted = this.deletingTurns.get(cardId);
    for (const session of sessions) {
      if (interrupted?.has(session.id)) continue; // its turn end clears its own
      this.followUps.delete(session.id);
      this.withdrawn.delete(session.id);
      this.stopping.delete(session.id);
      clearTimeout(this.setupTimers.get(session.id));
      this.setupTimers.delete(session.id);
      this.timedOut.delete(session.id);
    }
    for (const [itemId] of [...this.waiters]) {
      if (!this.db.getPending(itemId)) this.waiters.delete(itemId);
    }
    // The row took its ticket with it: the card's place in the setup queue goes quietly, and the next setup starts.
    for (const id of [cardId, ...chain]) this.setupPlacesSent.delete(id);
    this.releaseSetup(cardId);
    if (!this.deletingTurns.has(cardId)) this.deleting.delete(cardId);
    for (const id of chain) this.deleting.delete(id);
    for (const id of [cardId, ...chain]) this.deps.hub.emit({ type: "card.deleted", cardId: id });
    this.emitOtherEnds([...freed, ...waited]);
    // A card that waited for the limit no longer counts in the header.
    if (card.waiting?.kind === "limit") this.hold.countChanged();
    return { left };
  }

  /** An interrupted turn of a deleted card has ended: its bookkeeping goes, and the last one lifts the mark. */
  private standDown(cardId: string, sessionId: string): void {
    this.followUps.delete(sessionId);
    this.withdrawn.delete(sessionId);
    this.stopping.delete(sessionId);
    clearTimeout(this.setupTimers.get(sessionId));
    this.setupTimers.delete(sessionId);
    this.timedOut.delete(sessionId);
    const left = this.deletingTurns.get(cardId);
    left?.delete(sessionId);
    if (!left || left.size === 0) {
      this.deletingTurns.delete(cardId);
      if (!this.db.getCard(cardId)) this.deleting.delete(cardId);
    }
  }

  // ---------- Park (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md) ----------

  /**
   * Interrupts each session's running turn after `mark` has set up its end's wait, and waits for every end, `waitMs` at
   * most. Pause and Park share it: Pause marks `pausing`, Park marks `parkedSessions` and `parkWaiters`.
   */
  private async stopAndWait(sessions: SessionRow[], mark: (sessionId: string) => Promise<void>, waitMs: number): Promise<void> {
    const ends = sessions.map((s) => mark(s.id));
    // All at once, and inside the wait below: one interrupt that hangs must not hold up the rest.
    for (const session of sessions) void this.turns.get(session.id)?.interrupt().catch(() => undefined);
    if (ends.length === 0) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.all(ends),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, waitMs);
        timer.unref?.();
      }),
    ]);
    clearTimeout(timer);
  }

  /**
   * The slug a start's worktree and branch take: the card's own for a first start, and for a card parked n times that
   * slug plus `-<n+1>`, or the next number whose branch and folder are both free, so an old branch is never reused or
   * overwritten (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md, Starting again).
   */
  private async startSlug(root: string, card: CardRow): Promise<string> {
    const slug = this.deps.git.cardSlug(card.title, card.id);
    const parks = this.db.eventsOf(card.id, ["park"], { all: true }).length;
    if (parks === 0) return slug;
    for (let n = parks + 1; ; n++) {
      const next = `${slug}-${n}`;
      const taken = existsSync(join(root, ".claude", "worktrees", next)) || (await this.deps.git.hasBranch(root, `hive/${next}`));
      if (!taken) return next;
    }
  }

  /** Every branch a card's Parks kept, oldest first and each once: Delete and landing remove them too. */
  private parkedBranches(cardId: string): string[] {
    const branches = this.db.eventsOf(cardId, ["park"], { all: true })
      .map((e) => e.data?.branch)
      .filter((b): b is string => typeof b === "string" && b.length > 0);
    return [...new Set(branches)];
  }

  /**
   * Park: the card goes back to Ideas from Refine through Try it, whatever it's doing, a paused card and one that waits
   * for the limit included. Everything running on it stops, an unfinished merge is aborted, the work is committed to
   * the card's branch as a checkpoint, the worktree is removed and the branch kept. Then one transaction closes what's
   * open and resets the card to its idea, stamping `parkedAt`, which cuts every earlier row out of the current start.
   */
  async park(cardId: string): Promise<CardSummary> {
    if (this.deleting.has(cardId)) throw new HttpError(404, "No such card.");
    const card = this.requireCard(cardId);
    if (!laneAfter(card.lane, "park")) throw new HttpError(409, "Park sends a card back to Ideas from Refine through Try it.");
    if (this.starting.has(cardId)) throw new HttpError(409, bringingInMain(card.lane, "Park"));
    if (this.pauseBusy.has(cardId)) throw new HttpError(409, "The card is pausing or resuming. Park it in a moment.");
    if (this.db.heldForCard(cardId).length > 0) {
      throw new HttpError(409, "The card waits for the restart. Park it after the restart.");
    }
    return this.oneMoveAtATime(cardId, () => this.parkNow(cardId));
  }

  private async parkNow(cardId: string): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    const lane = card.lane;
    // What the park event keeps, read before anything stops: the mockup's files while the worktree is still there.
    const parked = { lane, branch: card.branch, specPath: card.specPath, mockup: this.mockupInfo(card) };
    // A plan's wait that names a card sets the idea's Waits for: only in Plan, with the wait as the lane's newest line
    // and no turn running (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, Park). Read before anything
    // stops, as the page's question read it; the card itself is checked again in the transaction.
    const waitLine = lane === "plan" && !this.anyTurnRunning(cardId) ? this.db.lastChatItem(cardId, "plan") : undefined;
    const named = waitLine?.kind === "error" ? waitLine.wait?.card?.id ?? null : null;
    return this.windDown(card, { name: "Park", verb: "Parked" }, ({ removalFailed, worktree }) => {
      // 4. One transaction, every row at one time at or before the stamp, so all of them belong to the earlier start.
      const at = new Date().toISOString();
      const kept = card.branch ?? "its branch";
      let closed: PendingRow[] = [];
      let added: string | null = null;
      this.db.transaction(() => {
        const target = named === null ? null : parkWaitTarget(named, {
          ideaId: cardId, projectId: card.projectId, cards: this.db.listCards(), deleting: this.deleting,
        });
        const note = target === null
          ? `Parked. The work is kept on ${kept}.`
          : target.lane === "done"
            ? `Parked. “${target.title}” is on main, so it's ready to Start. The work is kept on ${kept}.`
            : `Parked. It waits for “${target.title}”. The work is kept on ${kept}.`;
        closed = this.db.withdrawOpenPending(cardId);
        const questions = closed.flatMap((p) => (p.item.kind === "question" ? p.item.questions : []));
        // History shows what was asked and never answered: nothing else records it once the question closes.
        if (questions.length) {
          const text = ["Not answered, the card was parked:", ...questions.map((q) => q.question)].join("\n");
          this.db.addEvent(cardId, "chat", { from: "hive", text, lane }, randomUUID(), at);
        }
        this.db.addEvent(cardId, "chat", { from: "hive", text: note, lane }, randomUUID(), at);
        this.db.addEvent(cardId, "park", parked, randomUUID(), at);
        this.db.setIssueStatus(this.db.issuesFor(cardId).filter((i) => UNSETTLED.includes(i.status)).map((i) => i.id), "parked");
        this.db.updateCard(cardId, {
          lane: "ideas", state: "needs-you", title: card.ideaTitle, parkedAt: at, setupTicket: null,
          branch: null, worktreePath: null, brief: null, mockup: null, port: null, setup: null, specPath: null,
          reviewedSpecHash: null, plan: null, build: null, check: null, judging: null, keeperFixes: null, checklist: null,
          feedback: null, sendBack: null, amendment: null, waiting: null, moveError: null,
          reviewApplying: false, signoffAfterReview: false, signoffAfterAnswers: false, blockJudged: false,
          appStopped: false, shipAfterCheck: false, keeperRounds: 0, seed: null,
          // The fork's own per-start fields: a fresh start is sized again, and History keeps the old size.
          paused: null, size: null, route: null, ticks: {}, onceActive: false, turnStatus: null, checkRun: null,
          smallBugsSent: [],
          // The result and its runs belong to the earlier start's spec (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
          result: null, stepRuns: {},
          // So does the reviewer's retelling (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md).
          retelling: null,
          // It joins the cards the idea waited for before Start: those are on main, and the product owner reads them
          // again on the new start (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Open questions).
          ...(target ? { waitsFor: [...new Set([...card.waitsFor, target.id])] } : {}),
        });
        added = target?.id ?? null;
      });

      if (removalFailed && worktree) {
        this.addNote(cardId, "ideas", `Park couldn't remove the folder ${worktree}. Remove it by hand once nothing uses it.`);
      }
      return {
        closed,
        done: () => {
          this.emitCard(cardId);
          // The card it now waits for gains it in its waited-by list, as an edit of Waits for sends both ends.
          if (added !== null) this.emitOtherEnds([added]);
          this.deps.hub.emit({ type: "pending.updated", cardId, pending: null });
          this.deps.hub.emit({ type: "turn.ended", cardId });
          if (card.waiting?.kind === "limit") this.hold.countChanged();
          return this.summary(cardId);
        },
      };
    });
  }

  /**
   * The wind-down Park and Drop share (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Drop): 1. stop every running
   * turn, the tester's run and a wait; 2. the app, the ports, the spec watch and setup's timer; 3. abort an unfinished
   * merge, commit the work as "<verb> (unfinished): <title>" and remove the worktree, tried again while a process holds
   * the folder. A checkpoint that fails ends the card as Stop would (`parkFailed`), with the move's name. Then `settle`
   * runs the move's own transaction, and 5. the card's memory goes; `done` sends what the page needs and gives the result.
   */
  private async windDown<T>(
    card: CardRow, words: { name: "Park" | "Drop"; verb: "Parked" | "Dropped" },
    settle: (down: { removalFailed: string | null; worktree: string | null }) => { closed: PendingRow[]; done: () => T },
  ): Promise<T> {
    const cardId = card.id;
    const lane = card.lane;
    const root = this.db.getProject(card.projectId)!.path;
    this.parking.add(cardId);
    const marked: string[] = [];
    // A tester's run that hasn't reached its turn yet stands down with no turn end of its own, so a Park that fails
    // must end it as Stop does (`parkFailed`).
    const testerRunning = this.testerRuns.has(cardId) || this.testerBegins.has(cardId);
    try {
      // 1. Stop: a limit or API wait, then every running turn of every session of the card, each session marked. A
      // paused card's paused turn isn't running, so it's dropped with the pause below; a setup Pause left to finish is
      // stopped as on any card.
      this.cancelApiWait(cardId);
      // Check's tester waiting for the setup is stopped as Stop stops it.
      if (lane === "check" && this.testerWaitsForSetup.has(cardId)) this.testerStopWaits.add(cardId);
      const running = this.db.sessionsFor(cardId).filter((s) => this.turns.has(s.id));
      const mark = (sessionId: string) => {
        this.parkedSessions.add(sessionId);
        this.stopping.add(sessionId);
        marked.push(sessionId);
        return new Promise<void>((resolve) => this.parkWaiters.set(sessionId, resolve));
      };
      // The tester's run beginning, before its turn, stops too.
      this.testerRuns.get(cardId)?.abort.abort();
      // The checkpoint must hold what the stopped turns wrote, so Park waits for them, but not for ever.
      await this.stopAndWait(running, mark, this.deps.parkWaitMs ?? PARK_WAIT_MS);
      // A tester's run still beginning stops at its next step; Park waits for it, so no run is left up behind it. A
      // seeder's start stands down the same way, so a Park that fails can end its seed (`parkFailed`).
      await this.testerBegins.get(cardId);
      await this.seederStarting.get(cardId);
      // A tester's run with no turn ends without a put back, and one ending already finishes first. Its copy stays
      // until the worktree is gone: a Park that fails before the removal puts it back (`parkFailed`).
      const testerCopy = testerRunning || this.testerRuns.has(cardId) || this.testerEnding.has(cardId) ||
        marked.some((id) => this.db.getSession(id)?.role === TESTER);
      await this.endTesterRun(cardId, { keep: true });
      await this.putBacks.get(cardId)?.catch(() => undefined);

      // 2. What runs beside the turns: the app, whatever listens on the card's ports, the spec watch, setup's timer.
      await this.apps.clear(cardId).catch((error: unknown) => this.log(`Stopping the app of card ${cardId} failed: ${String(error)}`));
      if (card.port !== null && card.worktreePath) {
        await this.ports.stopListeners(cardPorts(card.port), card.worktreePath)
          .catch((error: unknown) => this.log(`Clearing the ports of card ${cardId} failed: ${String(error)}`));
      }
      this.watch.unwatch(cardId);
      for (const session of this.db.sessionsFor(cardId)) {
        clearTimeout(this.setupTimers.get(session.id));
        this.setupTimers.delete(session.id);
      }

      // 3. Git: the checkpoint on the card's branch, as Back to Spec commits a build's partial work. A failure here leaves
      // the worktree whole, and the card ends as Stop would.
      const worktree = card.worktreePath;
      try {
        if (worktree && existsSync(worktree)) {
          if (await this.deps.git.mergeInProgress(worktree)) await this.deps.git.abortMerge(worktree);
          await this.deps.git.commitAll(worktree, `${words.verb} (unfinished): ${card.title}`, card.setup?.copied);
        }
      } catch (error) {
        const testerTurn = marked.some((id) => this.db.getSession(id)?.role === TESTER);
        return await this.parkFailed(cardId, marked, sentence((error as Error).message), testerRunning && !testerTurn, testerCopy, words.name);
      }
      // Then the worktree. On Windows a process can still hold the folder: the turns still alive are killed, and the
      // removal is tried again. One that still fails finishes the Park anyway, as Delete and landing do, so no card is
      // left pointing at a folder git no longer knows (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md,
      // Park).
      let removalFailed: string | null = null;
      if (worktree && existsSync(worktree)) {
        const remove = () => this.deps.git.removeWorktree(root, worktree);
        try {
          await remove();
        } catch {
          for (const id of marked) {
            const turn = this.turns.get(id);
            if (turn) {
              try {
                turn.kill();
              } catch (error) {
                this.log(`Ending session ${id}'s process failed: ${String(error)}`);
              }
            }
          }
          try {
            await retryHeld(remove, { ...(this.deps.parkRemoveRetry ?? { tries: 10, overMs: 5000 }), retryable: () => true });
          } catch (error) {
            removalFailed = sentence((error as Error).message);
            this.log(`${words.name} couldn't remove the worktree of card ${cardId}: ${removalFailed}`);
          }
        }
      } else {
        // A Park or Drop the hive's restart cut off after git: the folder is gone, and git forgets it.
        await this.deps.git.pruneWorktrees(root).catch((error: unknown) => this.log(`Pruning worktrees failed: ${String(error)}`));
      }
      // The tester's copy, or one an earlier put back kept, belongs to this worktree: it goes with it, so the next start
      // never gets the old start's data.
      await this.removeQuietly(this.setAsideFolder(cardId));

      const { closed, done } = settle({ removalFailed, worktree });

      // 5. The card's memory goes, and the stopped turns' that have ended. One still running keeps its mark, so its
      // late end stands down too.
      for (const id of [this.reviews, this.lastSpec, this.historySpecs, this.appFailures]) id.delete(cardId);
      for (const set of [
        this.setupStopped, this.setupStoodDown, this.testerWaitsForSetup, this.testerStopWaits, this.seederWaitsForSetup,
        this.seederStopped,
      ]) {
        set.delete(cardId);
      }
      // Its place in the setup queue goes, waiting or running, and the next setup starts.
      this.releaseSetup(cardId);
      for (const item of closed) this.waiters.delete(item.id);
      for (const sessionId of marked) {
        this.parkWaiters.delete(sessionId);
        this.followUps.delete(sessionId);
        this.withdrawn.delete(sessionId);
        if (this.parkEnds.delete(sessionId)) {
          this.parkedSessions.delete(sessionId);
          this.stopping.delete(sessionId);
          this.timedOut.delete(sessionId);
        }
      }
      this.parking.delete(cardId);
      return done();
    } finally {
      // A throw that isn't git's (a database error) still lifts the marks, so the card isn't stuck.
      if (this.parking.delete(cardId)) {
        for (const sessionId of marked) {
          this.parkWaiters.delete(sessionId);
          this.parkEnds.delete(sessionId);
          this.parkedSessions.delete(sessionId);
        }
      }
    }
  }

  /**
   * Drop (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Drop): the card goes to Done as Dropped from Refine through
   * Ship, whatever it's doing, a paused card and one that waits for the limit included. It runs Park's wind-down, with
   * the work committed as "Dropped (unfinished)", and takes the ideas of its project that wait for it, as Delete does,
   * with the same `also` check. Its branches stay DROP_KEEP_DAYS days, then the branch sweep deletes them.
   */
  async drop(cardId: string, also: readonly string[] = []): Promise<CardSummary> {
    if (this.deleting.has(cardId)) throw new HttpError(404, "No such card.");
    const card = this.requireCard(cardId);
    if (!laneAfter(card.lane, "drop")) {
      throw new HttpError(409, "Drop ends a card from Refine through Ship. Delete an idea or a Done card.");
    }
    if (card.landed !== null) throw new HttpError(409, "The card is on main. Delete it instead.");
    if (this.landingProjects.get(card.projectId) === cardId) throw new HttpError(409, "The card is landing.");
    if (this.moving.has(cardId)) throw new HttpError(409, "This card is already moving.");
    if (this.starting.has(cardId)) throw new HttpError(409, bringingInMain(card.lane, "Drop"));
    if (this.pauseBusy.has(cardId)) throw new HttpError(409, "The card is pausing or resuming. Drop it in a moment.");
    if (this.db.heldForCard(cardId).length > 0) {
      throw new HttpError(409, "The card waits for the restart. Drop it after the restart.");
    }
    this.refuseWhilePressing(cardId);
    // Its own project's ideas that wait for it go too, and only the ones the question named, as Delete checks them.
    const chain = deletedWith(cardId, chainCards(this.db.listCards().filter((c) => !this.deleting.has(c.id)))).goes.map((e) => e.id);
    const named = new Set(also);
    if (named.size !== chain.length || chain.some((id) => !named.has(id))) {
      throw new HttpError(409, "The ideas that wait for this card changed. Look again before you drop.");
    }
    if (chain.some((id) => this.moving.has(id))) throw new HttpError(409, "An idea that waits for it is moving. Try again in a moment.");
    // Marked as going, as Delete marks them: nothing edits or starts one while the card's work stops, so none goes that
    // no longer waits. A Drop that fails leaves them.
    for (const id of chain) this.deleting.add(id);
    try {
      return await this.oneMoveAtATime(cardId, () => this.dropNow(cardId, chain));
    } finally {
      for (const id of chain) this.deleting.delete(id);
    }
  }

  private async dropNow(cardId: string, chain: readonly string[]): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    const lane = card.lane;
    // Out of the Land on main queue first, so the cards behind it move up at once.
    if (card.queueTicket !== null) {
      this.db.updateCard(cardId, { queueTicket: null });
      this.renumber(card.projectId);
    }
    // What Drop keeps, read before anything stops: the spec's text while the worktree is there, since a Dropped card
    // has neither a worktree nor a landed commit to read it from, and the branches the ideas that go were parked on.
    const specText = card.specPath && card.worktreePath ? readSpec(card.worktreePath, card.specPath).text : null;
    const ideaBranches = [...new Set(chain.flatMap((id) => this.parkedBranches(id)))];
    const waited = chain.flatMap((id) => this.db.getCard(id)?.waitsFor ?? []);
    const images = this.imagesOf(chain);
    return this.windDown(card, { name: "Drop", verb: "Dropped" }, ({ removalFailed, worktree }) => {
      const at = new Date().toISOString();
      const kept = card.branch ?? "its branch";
      let closed: PendingRow[] = [];
      let freed: string[] = [];
      this.db.transaction(() => {
        closed = this.db.withdrawOpenPending(cardId);
        const questions = closed.flatMap((p) => (p.item.kind === "question" ? p.item.questions : []));
        // History shows what was asked and never answered: nothing else records it once the question closes.
        if (questions.length) {
          const text = ["Not answered, the card was dropped:", ...questions.map((q) => q.question)].join("\n");
          this.db.addEvent(cardId, "chat", { from: "hive", text, lane }, randomUUID(), at);
        }
        this.db.addEvent(cardId, "chat", {
          from: "hive", lane,
          text: `Dropped. The work is kept on ${kept} for ${DROP_KEEP_DAYS} days, then deleted.`,
        }, randomUUID(), at);
        this.db.addEvent(cardId, "drop", { lane, branch: card.branch, specPath: card.specPath, ideaBranches }, randomUUID(), at);
        // The Done view and History read the spec from this copy, as from a sign-off's.
        if (specText !== null) this.db.addEvent(cardId, "spec", { path: card.specPath!, text: specText }, randomUUID(), at);
        this.db.setIssueStatus(this.db.issuesFor(cardId).filter((i) => UNSETTLED.includes(i.status)).map((i) => i.id), "dropped");
        this.db.updateCard(cardId, {
          lane: "done", state: "needs-you", dropped: { at, from: lane, branchesGone: null },
          worktreePath: null, port: null, waiting: null, paused: null, queueTicket: null, setupTicket: null, judging: null,
        });
        // The ideas that wait for it go with it; every other card stops waiting for it, so none reads it as on main.
        const changed = chain.length > 0 ? this.db.deleteCards(chain) : [];
        freed = [...changed, ...this.db.dropWaitsOn(cardId)].filter((id) => !chain.includes(id));
        this.restartReady(freed);
      });
      this.images.unlink(images);
      if (removalFailed && worktree) {
        this.addNote(cardId, "done", `Drop couldn't remove the folder ${worktree}. Remove it by hand once nothing uses it.`);
      }
      return {
        closed,
        done: () => {
          for (const id of chain) this.deps.hub.emit({ type: "card.deleted", cardId: id });
          this.emitCard(cardId);
          this.emitOtherEnds([...freed, ...waited]);
          this.emitIssues(cardId);
          this.deps.hub.emit({ type: "pending.updated", cardId, pending: null });
          this.deps.hub.emit({ type: "turn.ended", cardId });
          if (card.waiting?.kind === "limit") this.hold.countChanged();
          return this.summary(cardId);
        },
      };
    });
  }

  /**
   * The branch sweep (docs/specs/2026-12-16-way-out-for-stopped-cards.md, The branch sweep): it runs once now, after
   * the restart's recovery, and then every 6 hours, on a timer `close()` clears.
   */
  startBranchSweep(): void {
    const sweep = () => {
      void this.sweepDroppedBranches().catch((error: unknown) => this.log(`The branch sweep failed: ${String(error)}`));
    };
    sweep();
    if (this.branchSweep) clearInterval(this.branchSweep);
    this.branchSweep = setInterval(sweep, SWEEP_EVERY_MS);
    this.branchSweep.unref?.();
  }

  /**
   * The worktree sweep (docs/specs/2026-12-20-landed-cards-leave-no-worktree-folder-on.md, The sweep): once per start,
   * awaited before `putBackAfterRestart()`, so before any turn, setup or request. In each project it removes the folders
   * in `.claude/worktrees/` that git doesn't list and no card's `worktreePath` names, one at a time, with the one
   * removal. It has no timer: on one it could meet a worktree `git worktree add` made but the card hasn't stored yet.
   * Past WORKTREE_SWEEP_LIMIT_MS it starts no new folder, and the next start removes the rest. It writes to the log
   * only, and a failure never stops the start.
   */
  async sweepWorktreeFolders(clock: () => number = Date.now): Promise<void> {
    const started = clock();
    const pastLimit = () => {
      if (clock() - started < WORKTREE_SWEEP_LIMIT_MS) return false;
      this.log(`The worktree sweep stopped at its ${WORKTREE_SWEEP_LIMIT_MS / 1000} s limit. The next start removes the rest.`);
      return true;
    };
    const keep = this.db.listCards({ binned: true }).flatMap((card) => (card.worktreePath ? [card.worktreePath] : []));
    for (const project of this.db.listProjects()) {
      if (pastLimit()) return;
      let folders: string[];
      try {
        folders = await this.deps.git.leftoverWorktreeFolders(project.path, keep);
      } catch (error) {
        this.log(`The worktree sweep skipped ${project.name}: ${sentence((error as Error).message)}`);
        continue;
      }
      for (const folder of folders) {
        if (pastLimit()) return;
        try {
          await this.deps.git.removeWorktree(project.path, folder);
          this.log(`Removed the leftover folder ${folder}.`);
        } catch (error) {
          this.log(`Couldn't remove the leftover folder ${folder}: ${sentence((error as Error).message)}`);
        }
      }
    }
  }

  /**
   * Deletes the branches of each card dropped DROP_KEEP_DAYS days ago or more: its own, every branch its `park` events
   * name, and its `drop` event's ideas' branches, when git still has them. Once none is left it writes `branchesGone`
   * and sends the card. A branch git refuses to delete stays: the sweep logs why and tries again next time. It touches
   * no branch of a card that isn't Dropped.
   */
  async sweepDroppedBranches(now = Date.now()): Promise<void> {
    for (const card of this.db.listCards()) {
      const dropped = card.dropped;
      if (!dropped || dropped.branchesGone !== null || this.deleting.has(card.id)) continue;
      if (now - Date.parse(dropped.at) < DROP_KEEP_DAYS * DAY_MS) continue;
      const root = this.db.getProject(card.projectId)?.path;
      if (!root) continue;
      const branches = [...new Set([card.branch, ...this.parkedBranches(card.id), ...this.dropIdeaBranches(card.id)])]
        .filter((branch): branch is string => typeof branch === "string" && branch.length > 0);
      let left = 0;
      for (const branch of branches) {
        try {
          if (!(await this.deps.git.hasBranch(root, branch))) continue;
          await this.deps.git.deleteBranch(root, branch);
        } catch (error) {
          left++;
          this.log(`The branch sweep couldn't delete ${branch} of card ${card.id}: ${sentence((error as Error).message)}`);
        }
      }
      if (left > 0) continue;
      const fresh = this.db.getCard(card.id);
      if (!fresh?.dropped || fresh.dropped.branchesGone !== null) continue;
      this.db.updateCard(card.id, { dropped: { ...fresh.dropped, branchesGone: new Date(now).toISOString() } });
      this.emitCard(card.id);
    }
  }

  /** The branches a Dropped card's `drop` event keeps for the ideas that went with it: their parked work. */
  private dropIdeaBranches(cardId: string): string[] {
    const branches = this.db.eventsOf(cardId, ["drop"], { all: true }).flatMap((e) => (Array.isArray(e.data?.ideaBranches)
      ? (e.data.ideaBranches as unknown[]).filter((b): b is string => typeof b === "string" && b.length > 0)
      : []));
    return [...new Set(branches)];
  }

  /**
   * Park's checkpoint failed, with the worktree still whole: the card ends as if you had pressed Stop. A note says why
   * first, since only a lane's newest line offers its actions; then each stopped turn that ended goes through its role's
   * own stopped handler, with its Retry, Back to Spec or Move on. A turn still running keeps `stopping`, and ends later
   * as an ordinary stopped turn.
   */
  private async parkFailed(
    cardId: string, marked: string[], reason: string, testerStoodDown: boolean, testerCopy: boolean,
    name: "Park" | "Drop" = "Park",
  ): Promise<never> {
    const card = this.requireCard(cardId);
    const ended = marked.flatMap((id) => {
      const end = this.parkEnds.get(id);
      return end ? [end] : [];
    });
    for (const sessionId of marked) {
      this.parkWaiters.delete(sessionId);
      this.parkEnds.delete(sessionId);
      this.parkedSessions.delete(sessionId);
    }
    this.parking.delete(cardId);
    this.addNote(cardId, card.lane, `${name} didn't finish: ${reason} The card's work is still on its branch and in its worktree.`);
    // The worktree stays, so the local data the tester's run set aside goes back into it before anything carries on.
    if (testerCopy) {
      await this.putBackKept(cardId, "The local data the tester's run set aside is back in the worktree.");
    }
    let coveredWait = false;
    for (const { session, keeper, outcome, withdrew } of ended) {
      if (this.gone(cardId)) break;
      this.stopping.delete(session.id);
      this.dropOpenPending(cardId, session.id);
      const now = this.requireCard(cardId);
      // A stopped hands-off turn ends the wait it carried on from, as the turn's own end does.
      if (session.role !== SETUP && this.waitsOnApi(now, session)) {
        if (now.waiting) coveredWait = true;
        this.endWait(cardId);
        this.hold.turnEndedWithoutLimit();
      } else if (now.waiting?.kind === "api" && now.waiting.sessionId === session.id) {
        coveredWait = true;
        this.endWait(cardId);
      }
      if (!keeper && this.saysStatus(session.role)) this.clearTurnStatus(cardId);
      try {
        await this.dispatchTurnEnd(cardId, session, keeper, outcome, true, withdrew);
      } catch (error) {
        this.log(`Handling the end of a turn on card ${cardId} failed: ${String(error)}`);
      }
      if (session.role === LANE_ROLE.mockup) this.emitMockup(cardId);
    }
    // A tester's run Park stopped before its turn began ends as Stop ends one during its begin.
    if (testerStoodDown && this.db.getCard(cardId)?.lane === "check") {
      this.onTesterEnded(cardId, { kind: "ok", interrupted: true }, true);
    }
    // A wait no stopped turn ended goes as Stop ends a wait: its role's own stopped line.
    if (!coveredWait && this.db.getCard(cardId)?.waiting) await this.stopWaiting(cardId);
    // A setup that stood down while it listed files ends as stopped, as Build's Stop ends one.
    if (this.setupStoodDown.delete(cardId) && this.db.getCard(cardId)?.setup?.status === "running") {
      this.endSetup(cardId, { reason: "It was stopped." });
    }
    // A seeder that stood down for Park before its turn began ends as stopped, so its seed isn't left running.
    await this.endStrandedSeed(cardId);
    const now = this.db.getCard(cardId);
    if (now?.lane === "spec" && now.specPath) this.watchSpec(cardId);
    // Try it's app comes back, unless you had stopped it: Stop never stops it.
    if (now?.lane === "tryit" && !now.appStopped) {
      void this.startApp(cardId, { once: false }).catch((error: unknown) => this.log(`Starting the app of card ${cardId} failed: ${String(error)}`));
    }
    this.deps.hub.emit({ type: "chat.activity", cardId, text: null });
    this.settle(cardId);
    throw new HttpError(409, `${name} didn't finish: ${reason}`);
  }

  /**
   * A seed still marked running with nothing to carry it on: no seeder turn runs or is held, and the card neither waits
   * nor holds a paused turn. It ends as a stopped seeder, with the lane's Retry.
   */
  private async endStrandedSeed(cardId: string): Promise<void> {
    const card = this.db.getCard(cardId);
    const seed = card?.seed;
    if (!card || seed?.state !== "running" || card.waiting || card.paused?.turn) return;
    const seeder = this.db.getSessionFor(cardId, seed.lane, SEEDER);
    if (seeder && (this.turns.has(seeder.id) || this.db.heldForCard(cardId).some((row) => row.sessionId === seeder.id))) return;
    await this.endSeeder(cardId, { ...seed, state: "didnt-finish", reason: "The seeder was stopped." }, "The seeder was stopped.", true);
  }

  /**
   * Puts back the local data a tester's run set aside, when a copy is there: the copy goes once it's back. A put back
   * that fails keeps the copy and says where. False only when a copy was there and didn't go back.
   */
  private async putBackKept(cardId: string, done: string): Promise<boolean> {
    const card = this.db.getCard(cardId);
    const folder = this.setAsideFolder(cardId);
    if (!card?.worktreePath || !existsSync(folder)) return true;
    const back = putBack(card.worktreePath, folder);
    this.putBacks.set(cardId, back);
    try {
      await back;
      this.addNote(cardId, card.lane, done);
      return true;
    } catch (error) {
      this.addNote(cardId, card.lane,
        `Putting the local data back failed: ${sentence((error as Error).message)} The copy is kept at ${folder}.`);
      return false;
    } finally {
      if (this.putBacks.get(cardId) === back) this.putBacks.delete(cardId);
    }
  }

  /**
   * A turn Park stopped has ended: its row and usage are stored already, and its session no longer runs. While Park
   * still runs, it keeps how the turn ended and tells Park; once Park has finished, only its bookkeeping goes.
   */
  private parkedTurnEnded(session: SessionRow, keeper: boolean, outcome: TurnOutcome): void {
    const sessionId = session.id;
    this.db.updateSession(sessionId, { turnRunning: false });
    const waiter = this.parkWaiters.get(sessionId);
    if (waiter) {
      this.parkEnds.set(sessionId, { session, keeper, outcome, withdrew: this.withdrawn.has(sessionId) });
      waiter();
      return;
    }
    this.parkedSessions.delete(sessionId);
    this.stopping.delete(sessionId);
    this.followUps.delete(sessionId);
    this.withdrawn.delete(sessionId);
    clearTimeout(this.setupTimers.get(sessionId));
    this.setupTimers.delete(sessionId);
    this.timedOut.delete(sessionId);
  }

  // ---------- chat ----------

  sendMessage(cardId: string, text: string): void {
    if (typeof text !== "string" || !text.trim()) throw new HttpError(400, "Type a message first.");
    const card = this.requireCard(cardId);
    if (!CHAT_LANES.includes(card.lane)) throw new HttpError(409, "Nobody to chat with in this lane.");
    this.refuseWhileMoving(cardId);
    this.refuseWhileWaiting(card, { message: true });
    // Before your line or any note is written: no session could take the message.
    this.refuseWithoutWorktree(card);
    const session = this.requireLaneSession(cardId);
    // A command is refused before anything is written, and otherwise goes as a message of its own that leaves an open
    // question open (docs/changelog/2026-12-23-command-list-with-slash.md).
    this.refuseCommand(card, session, text, "talk");
    const command = commandWord(text) !== null;
    const open = this.db.openPendingFor(cardId);
    const answersQuestion = open?.item.kind === "question";
    this.claimImages(cardId, text);

    // While a review runs or is being applied, the spec mustn't change outside it (spec: Review).
    if (card.lane === "spec") {
      if (this.reviews.has(cardId)) throw new HttpError(409, "Wait for the review to finish.");
      if (card.reviewApplying && this.turns.has(session.id) && !answersQuestion) {
        throw new HttpError(409, "The spec writer is applying the review. Answer its questions, or wait.");
      }
      if (card.reviewApplying && !this.turns.has(session.id)) {
        this.db.updateCard(cardId, { reviewApplying: false, signoffAfterReview: false });
        this.addNote(cardId, "spec", "The unfinished review is set aside. Press Review again when the spec is ready.");
        this.refreshSpec(cardId);
      }
    }

    // A message sent while a question waits talks it over, as Chat about this does: the question closes unanswered.
    // It returns before the amendment takeover below, so chatting doesn't take an amendment over either. A command
    // talks nothing over: it waits behind the question.
    if (!command && open && canChatAbout(open.item)) {
      this.answer(open.id, { chat: text.trim() });
      return;
    }
    // Writing in the Spec chat takes an open amendment over: from now on Sign off is yours. Answering or chatting about
    // its questions doesn't (docs/specs/2026-11-28-try-it-send-back.md, After the amendment turn). The note goes in before
    // your line, so the page's Esc, which walks back from the reply to your line and stops at any hive line, still finds
    // the message the reply answers (docs/specs/2026-12-01-esc-stops-a-chat-s-reply.md, What comes back).
    if (!answersQuestion || command) {
      const amendment = card.lane === "spec" ? this.openAmendment(card) : null;
      // With no amendment turn running (its turn failed and waits for Retry), this message starts an ordinary Spec turn:
      // the amendment leaves `amending`, so that turn's end, and a review applied after it, aren't read as the amendment's.
      const idleAmending = !!amendment && amendment.step === "amending" && !this.turns.has(session.id);
      if (amendment && (!amendment.takenOver || idleAmending)) {
        this.db.updateAmendment(amendment.id, { takenOver: true, ...(idleAmending ? { step: "spec" as const } : {}) });
        if (!amendment.takenOver) {
          this.addNote(cardId, "spec", `You're in the chat, so Sign off is yours for Amendment ${amendment.n}.`);
        }
      }
    }
    this.addChat(cardId, card.lane, "you", text.trim());
    // A question asked while a review is applied takes the message as its answer (docs/specs/2026-11-29-chat-about-this.md).
    // A command answers nothing.
    if (!command && open && open.item.kind === "question") {
      const answers = Object.fromEntries(open.item.questions.map((q) => [q.question, text.trim()]));
      this.answer(open.id, { answers }, { alreadyInChat: true });
      return;
    }
    // A line before a command would make it words, so a pick is told with the next message of words.
    this.deliver(cardId, session.id, command ? text.trim() : this.withPickLine(card, text.trim()));
  }

  /**
   * The designer's first message after Pick a version starts with one line that names the picked version, since the
   * pick ran with no designer turn; then the pick counts as told. The chat keeps only your own words, already added
   * (docs/specs/2026-12-16-mockup-versions-to-compare-side-by-side.md, The designer's next message).
   */
  private withPickLine(card: CardRow, text: string): string {
    const mockup = card.mockup;
    if (card.lane !== "mockup" || !mockup?.picked || mockup.picked.told) return text;
    this.db.updateCard(card.id, { mockup: { ...mockup, picked: { ...mockup.picked, told: true } } });
    const current = mockup.current;
    const sub = current?.kind === "pages" ? current.page.slice(mockup.folder.length + 1).split("/")[0] : null;
    const where = sub ? `${mockup.folder}/${sub}/` : `${mockup.folder}/`;
    return `The person picked “${mockup.picked.name}” with Pick a version. The hive deleted the other versions' folders. ` +
      `Work on in ${where}.\n\n${text}`;
  }

  answer(itemId: string, body: AnswerBody, opts: { alreadyInChat?: boolean } = {}): void {
    const pending = this.db.getPending(itemId);
    if (!pending) throw new HttpError(404, "Nothing is waiting with that id.");
    // A question belongs to the lane it was asked in: one the card left is closed, and no turn starts for it, from a
    // page opened before the move or after (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md,
    // Answering a closed or left question).
    const closedWords = (lane: Lane) => `That question was closed when the card left ${laneName(lane)}.`;
    if (pending.answered) throw new HttpError(409, pending.left ? closedWords(pending.left) : "That has already been answered.");
    const card = this.requireCard(pending.cardId);
    if (pending.lane && pending.lane !== card.lane) {
      this.db.closeLeftQuestions(pending.cardId);
      throw new HttpError(409, closedWords(pending.lane));
    }
    // A paused card's question waits until you resume it, Chat about this included.
    this.refuseWhilePaused(card);
    if (isTalk(body)) return this.talkAbout(pending);
    if (isChat(body)) return this.chatAbout(pending, body.chat, opts);
    // A page that hasn't seen the press yet may still show the options: there's no way back to them.
    if (isTalking(pending.item)) throw new HttpError(409, "You chose to talk this over. Write to the session instead.");
    if (pending.item.kind === "question" && !isAnswers(body)) throw new HttpError(400, "Send answers.");
    if (pending.item.kind === "permission" && !("allow" in body)) throw new HttpError(400, "Send allow.");
    // A spec keeper question is asked in the lane the card is in, and plain code routes its answers.
    const keeperItem = pending.item.kind === "question" && !!pending.item.issueIds;
    const lane = keeperItem
      ? this.requireCard(pending.cardId).lane
      : this.db.getSession(pending.sessionId)?.lane ?? this.requireCard(pending.cardId).lane;
    if (keeperItem && this.anyTurnRunning(pending.cardId)) throw new HttpError(409, "Wait for the running turn to finish.");
    // Your answers move the card, so they wait for a move already under way (docs/specs/2026-11-28-keeper-questions-in-check.md).
    if (keeperItem && this.moving.has(pending.cardId)) throw new HttpError(409, "Wait for the card's move to finish.");
    // Any other answer waits for a move too: a Park under way must not see a turn start or carry on
    // (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md, Nothing new starts while Park runs).
    this.refuseWhileMoving(pending.cardId);
    // Send & sign off (docs/specs/2026-11-29-send-sign-off-on-the-review-s-questions.md, The answer): only on a question
    // that offers it, while its review is still being applied. A refusal records nothing.
    const signoff = (body as { signoff?: unknown }).signoff;
    if (signoff !== undefined && typeof signoff !== "boolean") throw new HttpError(400, "signoff must be true or false.");
    const offers = pending.item.kind === "question" && !!pending.item.offersSignoff;
    if (signoff === true) {
      const card = this.requireCard(pending.cardId);
      if (!offers || card.lane !== "spec" || !card.reviewApplying) {
        throw new HttpError(409, "This question can't sign off: the review isn't being applied any more. Press Send.");
      }
    }

    if (isAnswers(body)) this.claimImages(pending.cardId, ...Object.values(body.answers));
    this.db.setPendingAnswer(itemId, body);
    this.emitNextPending(pending.cardId);
    // Your answer stays in the chat however it was given, since the question card goes once it's answered.
    if (isAnswers(body) && !opts.alreadyInChat) {
      this.addChat(pending.cardId, lane, "you", summarizeAnswers(body.answers));
    }
    // A question that offers Send & sign off leaves the request to its answer, so your last answer decides. It's
    // written before the answer reaches the session, through its waiter or as a new turn.
    if (offers && isAnswers(body)) {
      if (signoff === true) {
        this.db.updateCard(pending.cardId, { signoffAfterReview: true, signoffAfterAnswers: true });
      } else if (this.requireCard(pending.cardId).signoffAfterReview) {
        this.db.updateCard(pending.cardId, { signoffAfterReview: false, signoffAfterAnswers: false });
        this.addNote(pending.cardId, "spec", "You answered without Send & sign off, so Sign off is yours.");
      }
      this.refreshSpec(pending.cardId);
    }
    if (keeperItem && pending.item.kind === "question" && isAnswers(body)) {
      this.answerKeeper(pending.cardId, pending.item.questions, pending.item.issueIds!, body.answers);
      return;
    }

    const waiter = this.waiters.get(itemId);
    if (waiter) {
      this.waiters.delete(itemId);
      this.setState(pending.cardId, this.stillAsked(pending.cardId) ? "needs-you" : "working");
      waiter.resolve(body);
      // A tool result is only text: the answer's images follow as a message that joins the running turn.
      const images = pending.item.kind === "question" && isAnswers(body) ? imagesFollowUp(pending.item.questions, body) : null;
      if (images) this.deliver(pending.cardId, pending.sessionId, images);
      return;
    }
    // The turn that asked is gone (a restart, or its canUseTool call was aborted): the answer goes to the session
    // as a message, joining a turn that is still running rather than starting a second one beside it.
    if (pending.item.kind === "question" && isAnswers(body)) {
      let message = answerAsMessage(pending.item.questions, body.answers);
      // Send & sign off on a new turn sends the findings again first, as Retry would, so the card signs off only after
      // the whole review is applied. A running turn (a Retry) already carries them, and Send keeps your answers alone.
      const writer = this.db.getSession(pending.sessionId);
      if (offers && signoff === true && !this.turns.has(pending.sessionId) && writer?.lastMessage) {
        message = `${writer.lastMessage}\n\n${message}`;
      }
      // A new turn ends as the session's turn would: an amendment's question answered after Resume ends with the
      // amendment report (docs/specs/2026-12-04-pause-a-card.md, Pause).
      this.deliver(pending.cardId, pending.sessionId, message, this.lateOptions(pending));
    } else {
      this.setState(pending.cardId, "needs-you");
    }
  }

  /**
   * Chat about this's press (docs/changelog/2026-12-23-chat-about-this-closes-at-the-press.md): the chat notes the
   * question as not answered at once. Where the session can wait for you, the question closes and its turn is told to
   * end; your next message is an ordinary one. Where the turn must end with its report, the question is marked
   * `talking` and its turn goes on waiting, for your words through `chatAbout`. With no turn waiting (a restart), a
   * closed question tells the session nothing: your next message follows it in the transcript.
   */
  private talkAbout(pending: PendingRow): void {
    this.refuseWhileMoving(pending.cardId);
    if (pending.item.kind !== "question" || !canChatAbout(pending.item)) {
      throw new HttpError(400, "You can't chat about this. Answer it instead.");
    }
    if (pending.item.talking) throw new HttpError(409, "You're already talking this over.");
    const lane = this.db.getSession(pending.sessionId)?.lane ?? this.requireCard(pending.cardId).lane;
    const waits = this.chatWording(pending.cardId, lane) === "ask-again";
    if (waits) this.db.setPendingTalking(pending.id);
    else this.db.setPendingAnswer(pending.id, { talk: true });
    this.emitNextPending(pending.cardId);
    this.addNote(pending.cardId, lane, chatNote(pending.item.questions));
    if (waits) return;
    const waiter = this.waiters.get(pending.id);
    if (!waiter) return;
    this.waiters.delete(pending.id);
    this.setState(pending.cardId, this.stillAsked(pending.cardId) ? "needs-you" : "working");
    waiter.resolve({ talk: true });
  }

  /**
   * Your words about a question (docs/specs/2026-11-29-chat-about-this.md), from the reply box or the talk box: it closes
   * unanswered, the chat notes it and shows your words, and the session gets them as the question's result, or as a new
   * turn when the turn that asked is gone. Only on a question `canChatAbout` allows: never the keeper's, one asked
   * during a review, or a permission.
   */
  private chatAbout(pending: PendingRow, chat: unknown, opts: { alreadyInChat?: boolean }): void {
    this.refuseWhileMoving(pending.cardId);
    const text = typeof chat === "string" ? chat.trim() : "";
    if (!text) throw new HttpError(400, "Write a message first.");
    if (pending.item.kind !== "question" || !canChatAbout(pending.item)) {
      throw new HttpError(400, "You can't chat about this. Answer it instead.");
    }
    const { questions } = pending.item;
    const session = this.db.getSession(pending.sessionId);
    const lane = session?.lane ?? this.requireCard(pending.cardId).lane;
    // A command leaves the question open, with no note and no result for the turn that asked: it waits behind the
    // question, or starts a turn of its own when that turn is gone (docs/changelog/2026-12-23-command-list-with-slash.md).
    if (session) this.refuseCommand(this.requireCard(pending.cardId), session, text, this.chatWording(pending.cardId, lane));
    if (session && commandWord(text) !== null) {
      if (!opts.alreadyInChat) this.addChat(pending.cardId, lane, "you", text);
      this.deliver(pending.cardId, pending.sessionId, text);
      return;
    }
    this.claimImages(pending.cardId, text);
    this.db.setPendingAnswer(pending.id, { chat: text });
    this.emitNextPending(pending.cardId);
    // Chat about this's press noted it already.
    if (!pending.item.talking) this.addNote(pending.cardId, lane, chatNote(questions));
    if (!opts.alreadyInChat) this.addChat(pending.cardId, lane, "you", text);

    const waiter = this.waiters.get(pending.id);
    if (waiter) {
      this.waiters.delete(pending.id);
      this.setState(pending.cardId, this.stillAsked(pending.cardId) ? "needs-you" : "working");
      waiter.resolve({ chat: text });
      const images = imagesFollowUp(questions, { chat: text });
      if (images) this.deliver(pending.cardId, pending.sessionId, images);
      return;
    }
    const wording = this.chatWording(pending.cardId, lane);
    this.deliver(pending.cardId, pending.sessionId, chatAsMessage(questions, text, wording) + sayWaiting(wording),
      this.lateOptions(pending));
  }

  /**
   * One item was answered. A session can ask two questions side by side, so the page gets the one that still waits, or
   * null (docs/changelog/2026-12-23-parallel-questions-and-safer-moves.md).
   */
  private emitNextPending(cardId: string): void {
    this.deps.hub.emit({ type: "pending.updated", cardId, pending: this.db.openPendingFor(cardId)?.item ?? null });
  }

  /** Whether a running turn still waits for another of the card's questions or permissions. */
  private stillAsked(cardId: string): boolean {
    const open = this.db.openPendingFor(cardId);
    return !!open && this.waiters.has(open.id);
  }

  /** The options a late answer's new turn gets: those of the turn that asked (`optionsFor`), or none to know. */
  private lateOptions(pending: PendingRow): TurnOptions | undefined {
    const card = this.db.getCard(pending.cardId);
    const session = this.db.getSession(pending.sessionId);
    return card && session ? this.optionsFor(card, session) : undefined;
  }

  /** Whether a session chatted about can wait for your reply in the chat (`talk`), or must carry on (`ask-again`). */
  private chatWording(cardId: string, lane: Lane): ChatWording {
    const card = this.db.getCard(cardId);
    return CHAT_LANES.includes(lane) && !(card && this.amending(card)) ? "talk" : "ask-again";
  }

  /**
   * The rules for a message that starts with a command, checked before anything is written: no `/hive:`, no refused
   * command, no images, not where the turn must end with its report (`ask-again`), not while a hands-off turn runs on
   * the session, and not where it would be joined to a stored message: while a retry waits for the plan's limit, while
   * the hive is about to restart, and before the session's opening turn has run
   * (docs/changelog/2026-12-23-command-list-with-slash.md).
   */
  private refuseCommand(card: CardRow, session: SessionRow, text: string, wording: ChatWording): void {
    const role = this.whoOf(card, session);
    const refusal = commandRefusal(text, `the ${role}`, ", which the card keeps for the whole lane");
    if (refusal) throw new HttpError(400, refusal);
    const word = commandWord(text);
    if (word === null) return;
    if (wording === "ask-again") {
      throw new HttpError(409, `The ${role} has to finish its turn with a report: chat in words, or answer.`);
    }
    const running = this.turns.has(session.id);
    if (running && this.waitsOnApi(card, session)) {
      const then = `then run /${word}.`;
      const amendment = this.amending(card);
      throw new HttpError(409,
        card.judging?.kind === "send-back" ? `Wait for the spec keeper to finish reading your feedback, ${then}`
        : card.judging ? `Wait for the spec keeper to finish judging, ${then}`
        : amendment && !amendment.takenOver ? `Wait for the spec writer to finish the amendment, ${then}`
        : card.reviewApplying ? `Wait for the spec writer to finish applying the review, ${then}`
        : `Wait for the ${role} to finish its turn, ${then}`);
    }
    const hold = this.hold.standing();
    if (session.retryOnLift && hold) throw new HttpError(409, commandHeldLine(hold, `the ${role}`, word));
    if (this.deps.gate?.up || this.db.heldForSession(session.id)) throw new HttpError(409, commandAtRestart(word));
    if (!running && session.lastMessage && !this.db.lastTurnFor(session.id)) {
      throw new HttpError(409, `The ${role}'s first turn hasn't run yet. Press Retry, then run /${word}.`);
    }
  }

  async stop(cardId: string): Promise<void> {
    const card = this.requireCard(cardId);
    // Park is stopping everything already, and finishes the Park, or ends it as Stop would if it fails early.
    if (this.parking.has(cardId)) return;
    // A paused card has nothing to stop but a setup, which Pause leaves to finish (docs/specs/2026-12-04-pause-a-card.md).
    this.refuseWhilePaused(card);
    // A card that holds its project's landing lock: Stop ends the landing (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md).
    if (this.landingProjects.get(card.projectId) === cardId) return this.stopLanding(cardId);
    if (this.starting.has(cardId)) throw new HttpError(409, bringingInMain(card.lane, "Stop"));
    // A card that holds turns for the restart drops them, and each role's stopped handling runs, as for a waiting card
    // (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, No new turn starts).
    const held = this.db.heldForCard(cardId);
    if (held.length > 0 && !this.liveTurnOn(cardId)) return this.stopHeld(cardId, held);
    // A card that waits for Claude's API has no turn to interrupt: its wait ends as a stopped turn would
    // (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md, The wait).
    if (card.waiting && !this.anyTurnRunning(cardId)) return this.stopWaiting(cardId);
    // The tester's run beginning, before its turn: the set-aside and the app's wait stop, and the run ends with "The
    // tester was stopped." and Retry (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, The tester's run).
    const run = this.testerRuns.get(cardId);
    const tester = this.db.getSessionFor(cardId, "check", TESTER);
    if (run && !(tester && this.turns.has(tester.id))) run.abort.abort();
    // Check's tester waiting for a setup is stopped as its run would be: the setup ends as Build's Stop ends it, and
    // the setup's end gives "The tester was stopped." with Retry, so the round never lands untested.
    const testerWaits = card.lane === "check" && this.testerWaitsForSetup.has(cardId);
    if (testerWaits) this.testerStopWaits.add(cardId);
    // The seeder before its turn starts (the sweep, the data folder), in Try it or before Check's tester: it ends as
    // stopped as soon as it gets there.
    if ((card.lane === "tryit" || card.lane === "check") && card.seed?.state === "running") {
      const seeder = this.db.getSessionFor(cardId, card.lane, SEEDER);
      if (!seeder || !this.turns.has(seeder.id)) this.seederStopped.add(cardId);
    }
    // Build waits for a setup that is still listing files, before its turn starts: it ends as soon as it gets there. One
    // that still waits its turn in the queue ends at once, so Build goes ahead and the waiting tester ends stopped
    // (docs/specs/2026-12-18-worktree-setups-take-turns.md, Leaving the queue).
    if ((card.lane === "build" || testerWaits) && card.setup?.status === "running") {
      if (card.setupTicket !== null) {
        this.endSetup(cardId, { reason: "It was stopped." });
      } else {
        const setup = this.db.getSessionFor(cardId, "refine", SETUP);
        if (!setup || !this.turns.has(setup.id)) this.setupStopped.add(cardId);
      }
    }
    for (const session of this.cardSessions(cardId)) {
      const running = this.turns.get(session.id);
      if (!running) continue;
      this.stopping.add(session.id);
      await running.interrupt();
    }
  }

  /**
   * Stop on a landing card: its controller aborts, and the press returns once the landing has ended, as a failed
   * landing ends (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md, The server's Stop). A second press awaits the
   * same end. Once the push has started the landing finishes, and a landing a restart cut off has no controller.
   */
  private async stopLanding(cardId: string): Promise<void> {
    if (this.landingPushes.has(cardId)) throw new HttpError(409, "The push has started, so the landing finishes.");
    const run = this.landingRuns.get(cardId);
    if (!run) throw new HttpError(409, "The hive is finishing a landing a restart cut off. Wait for it.");
    run.abort.abort();
    await run.done;
  }

  retry(cardId: string): void | Promise<void> {
    const card = this.requireCard(cardId);
    this.refuseWhileMoving(cardId);
    this.refuseWhileWaiting(card);
    const last = this.db.lastChatItem(cardId, card.lane);
    if (this.anyTurnRunning(cardId)) {
      // A second press of the same Retry: the turn runs again already, which is what it asked for.
      if (!(last?.kind === "error" && last.actions.includes("retry"))) return;
      throw new HttpError(409, "A turn is already running.");
    }
    if (!last || last.kind !== "error" || !last.actions.includes("retry")) {
      throw new HttpError(409, "There is no failed turn to retry.");
    }
    // A seeder that didn't finish, whose line is the lane's last: in Try it the app stops and the seeder runs again in
    // its session; in Check it runs again with no app to clear, and its `done` end starts the tester
    // (docs/specs/2026-12-03-test-data-for-try-it.md, docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md).
    // A failed Send back pick's line offers Retry too, and its `judging` stays set, so the newer line decides, by whose
    // it is (`isSeederLine`).
    if (card.lane === "tryit" && isSeederLine(card.seed, last)) return this.seedAgain(cardId);
    if (card.lane === "check" && isSeederLine(card.seed, last)) return this.startSeeder(cardId, "check", { again: true });
    // A spec keeper turn that failed: the same message goes to the spec writer's session again.
    if (card.judging) {
      const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!);
      const { kind, issueIds } = card.judging;
      // A keeper message that couldn't be built (a broken role file): build it again.
      if (writer && !writer.lastMessage && kind === "send-back") {
        this.startSendBack(cardId, card.sendBack?.text ?? "");
        return;
      }
      if (writer && !writer.lastMessage && kind !== "answers" && kind !== "send-back") {
        return this.startKeeper(cardId, kind, this.db.issuesFor(cardId).filter((i) => issueIds.includes(i.id)));
      }
      if (!writer?.lastMessage) throw new HttpError(409, "There is no spec keeper turn to retry.");
      this.startTurn(cardId, writer.id, writer.lastMessage,
        { ...this.keeperOptions(card.judging), origin: this.lastOrigin(writer.id) });
      return;
    }
    // The verifier's line, in Try it or Ship: a new verifier reads the step back, before Ship's Retry lands again
    // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Try it shows the result).
    if ((card.lane === "tryit" || card.lane === "ship") && last.message.startsWith(VERIFIER_LINE)) {
      const step = (card.result?.steps ?? []).find((s) => card.stepRuns[s.key]?.reason?.startsWith(VERIFIER_LINE));
      const run = step ? card.stepRuns[step.key] : undefined;
      if (!step || !run || run.state !== "failed") throw new HttpError(409, "There is no read-back to retry.");
      this.setRuns(cardId, { [step.key]: { ...run, state: "reading", reason: null, at: new Date().toISOString() } }, "retry");
      this.startVerifier(cardId);
      return;
    }
    // A done step's line that didn't go into the repo (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md,
    // A record that fails): before the landing in Ship the landing writes it first; otherwise each failed line is written
    // again, in the spec's order, and a landed card with nothing owed goes to Done.
    if ((card.lane === "tryit" || card.lane === "ship") && last.message.startsWith(RECORD_LINE)) {
      if (this.handingOff.has(cardId)) throw new HttpError(409, "Wait for the running turn to finish.");
      if (card.lane === "ship" && card.landed === null) return this.land(cardId, { owed: true, untested: true });
      const first = this.failedRecords(cardId)[0];
      if (!first) throw new HttpError(409, "There is no record to retry.");
      // recordStep writes the first failed line, then each one after it.
      void this.handOff(cardId, async () => {
        if (!(await this.recordStep(cardId, first))) return;
        if (this.requireCard(cardId).landed !== null) await this.finishOwed(cardId);
      });
      return;
    }
    // Every Retry in Ship starts the landing over (docs/specs/2026-11-27-ship-lane.md). You confirmed a step still owed,
    // and a landing with no finished setup, when you pressed Land on main.
    if (card.lane === "ship") return this.land(cardId, { owed: true, untested: true });
    // An amendment turn that failed: the same message again, with the amendment report (or built again, when it
    // couldn't be built the first time).
    const amendment = this.amending(card);
    if (amendment) {
      const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!)!;
      if (!writer.lastMessage) return this.startAmendment(cardId, amendment, { kind: "tryit", settled: [] });
      this.startTurn(cardId, writer.id, writer.lastMessage,
        { ...this.amendmentOptions(), origin: this.lastOrigin(writer.id) });
      return;
    }
    // Every Retry in Plan brings in the latest main first, so a plan that waited for code that has landed since reads it
    // (docs/changelog/2026-12-23-planner-brings-in-the-latest-main.md).
    if (card.lane === "plan") return this.startPlanner(cardId, null, { retry: true });
    if (card.lane === "check") {
      // A Check the route leaves out has no reviewer: Retry starts the spec keeper's batch, or moves the card on.
      if (routeSkip(card.route).includes("check")) return this.keeperOnlyCheck(cardId);
      // A round whose reviewer is in gets a new tester, without the reviewer again
      // (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, Check's way on).
      if (card.checkRun?.reviewer) {
        void this.handOff(cardId, () => this.startTester(cardId));
        return;
      }
      // A review is a fresh read: Retry starts a new reviewer for the same round.
      this.startReviewer(cardId);
      return;
    }
    if (card.lane === "build") {
      // A card with no worktree starts nothing: a re-sent developer turn would run in the hive's own folder
      // (docs/specs/2026-12-16-build-never-runs-git-without-a-worktree.md).
      if (!this.hasWorktree(card)) return this.addError(cardId, "build", "Build couldn't start: the card has no worktree.", ["retry"]);
      // A stored report whose checkpoint failed: redo only the checkpoint and the move, not the build.
      if (card.build) {
        void this.oneMoveAtATime(cardId, () => this.finishBuild(cardId))
          .catch((error: unknown) => this.log(`Finishing the build of card ${cardId} failed: ${String(error)}`));
        return;
      }
      // A developer that has had no turn yet in this visit: start it afresh, bringing in main again.
      const developer = this.db.getSessionFor(cardId, "build", LANE_ROLE.build!);
      if (!developer?.lastMessage) {
        void this.startDeveloper(cardId)
          .catch((error: unknown) => this.log(`Starting the developer of card ${cardId} failed: ${String(error)}`));
        return;
      }
    }
    const session = this.requireLaneSession(cardId);
    if (!session.lastMessage) throw new HttpError(409, "There is no failed turn to retry.");
    // An unfinished review whose Review & sign off request has ended (a Stop or a failure): its findings go again
    // without the sign-off line, which is no longer true. A restart keeps the request, and the line with it.
    const message = card.lane === "spec" && card.reviewApplying && !card.signoffAfterReview
      ? withoutSignoffLine(session.lastMessage)
      : session.lastMessage;
    this.startTurn(cardId, session.id, message, { ...this.turnOptions(session.role), origin: this.lastOrigin(session.id) });
  }

  // ---------- the review gate ----------

  /**
   * Start the blind review of the spec as it is on disk now (spec: Review). During an amendment, `amendmentDiff` is the
   * spec's diff since it started, and the reviewer reports only on that change and what it breaks. `signoff` is Review &
   * sign off: every start writes the card's request, so it belongs to this review alone
   * (docs/specs/2026-11-29-review-sign-off.md).
   */
  review(cardId: string, amendmentDiff?: string, opts: { signoff?: boolean } = {}): void {
    const card = this.requireCard(cardId);
    if (card.lane !== "spec" || !card.specPath) throw new HttpError(409, "Only a spec can be reviewed.");
    this.refuseWhileMoving(cardId);
    if (this.anyTurnRunning(cardId)) throw new HttpError(409, "Wait for the running turn to finish.");
    if (card.reviewApplying) throw new HttpError(409, "The last review wasn't finished. Retry it first.");
    const { hash } = readSpec(card.worktreePath!, card.specPath);
    if (!hash) throw new HttpError(409, "There is no spec to review yet.");
    const reviewMd = join(this.deps.specFormatDir, "review.md");
    if (!existsSync(reviewMd)) throw new HttpError(409, `The review guide is missing: ${reviewMd}`);
    // A review the hive starts on a paused card (an amendment's end in flight as Pause landed) waits as its paused turn,
    // with its sign-off request, as one held back by the limit does. Your Review press is refused before it gets here
    // (docs/specs/2026-12-04-pause-a-card.md, While paused).
    if (card.paused) {
      this.db.updateCard(cardId, { signoffAfterReview: !!opts.signoff, signoffAfterAnswers: false });
      this.holdReviewForPause(card);
      this.refreshSpec(cardId);
      return;
    }
    this.refuseWhileWaiting(card);

    const role = this.deps.role(SPEC_REVIEWER);
    // You judged the spec ready: the writer's pending retry mustn't run beside the review, held back or not.
    const writerRetry = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!);
    if (writerRetry?.retryOnLift) this.db.updateSession(writerRetry.id, { retryOnLift: null, afterRetry: [] });
    // While the restart's gate is up, the review is held with its sign-off request, and starts after as a review that
    // waited does (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, No new turn starts).
    if (this.deps.gate?.up) {
      this.db.updateCard(cardId, { signoffAfterReview: !!opts.signoff, signoffAfterAnswers: false });
      this.holdReviewForRestart(cardId);
      this.refreshSpec(cardId);
      return;
    }
    // While the plan's limit holds, the review waits, and starts as Review would once it lifts
    // (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md, Holding back new turns).
    if (this.hold.standing()) {
      this.db.updateCard(cardId, { signoffAfterReview: !!opts.signoff, signoffAfterAnswers: false });
      this.holdBack(cardId, null, "spec", "review");
      this.refreshSpec(cardId);
      return;
    }
    const sessionId = randomUUID();
    const amendment = this.openAmendment(card);
    const reviews = this.db.sessionsFor(cardId).filter((s) => s.role === SPEC_REVIEWER).length;
    this.db.insertSession({
      id: sessionId, cardId, lane: "spec", role: SPEC_REVIEWER, kind: role.kind,
      label: amendment ? `Amendment ${amendment.n} review` : `review ${reviews + 1}`,
    });
    this.reviews.set(cardId, { sessionId, hash });
    const brief = [
      `Review the spec at ${join(card.worktreePath!, card.specPath)}. Read ${reviewMd} and follow its "For the reviewer" part.`,
      ...(amendment && amendmentDiff !== undefined
        ? [
            "",
            `This is Amendment ${amendment.n} to a signed-off spec. What the spec writer changed: ` +
              `${sentence(amendment.summary ?? "(no summary)")} Report only on this change and on anything it breaks. ` +
              "The spec's diff since the amendment started:",
            "",
            "```diff",
            amendmentDiff.trim() || "(no change)",
            "```",
            "",
            "An amendment's review has no retelling: send it empty.",
          ]
        : []),
    ].join("\n");
    this.startTurn(cardId, sessionId, brief, this.turnOptions(SPEC_REVIEWER));
    // Every review start writes the request, and why it's set: only an answer with Send & sign off sets the second.
    this.db.updateCard(cardId, { signoffAfterReview: !!opts.signoff, signoffAfterAnswers: false });
    this.refreshSpec(cardId);
  }

  private onReviewEnded(cardId: string, outcome: TurnOutcome, stopped: boolean): void {
    const started = this.reviews.get(cardId);
    this.reviews.delete(cardId);
    // A review that ends unfinished ends a Review & sign off request: Sign off is yours (docs/specs/2026-11-29-review-sign-off.md).
    const again = (message: string) => {
      this.db.updateCard(cardId, { signoffAfterReview: false });
      this.addError(cardId, "spec", message, ["review"]);
    };
    if (stopped || (outcome.kind === "ok" && outcome.interrupted)) return again("The review was stopped. Press Review again.");
    if (outcome.kind === "error") return again(outcome.line ?? `The review failed: ${outcome.message}`);
    const report = parseReviewReport(outcome.report);
    if (!report) return again("The review didn't return a report.");
    if (report.status === "blocked") return again(`The reviewer couldn't review the spec: ${report.reason}`);

    const card = this.requireCard(cardId);
    const { hash } = readSpec(card.worktreePath!, card.specPath!);
    if (!started || hash !== started.hash) {
      this.db.updateCard(cardId, { signoffAfterReview: false });
      this.addNote(cardId, "spec", "The spec changed during the review, so its findings may not fit. Press Review again.");
      return;
    }
    // The retelling of the text the reviewer read, with or without findings; an amendment's review stores none
    // (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md, The reviewer's retelling).
    const retelling = report.retelling.trim();
    if (retelling && !this.openAmendment(card)) {
      this.db.updateCard(cardId, { retelling: { text: retelling, hash, at: new Date().toISOString() } });
      this.refreshSpec(cardId);
    }
    if (report.findings.length === 0) {
      this.db.updateCard(cardId, { reviewedSpecHash: hash });
      // With a Review & sign off request, the sign-off note follows instead (docs/specs/2026-11-29-review-sign-off.md).
      this.addNote(cardId, "spec", reviewNote({ fixes: 0, decisions: 0, signoff: card.signoffAfterReview }));
      this.afterReviewFresh(cardId);
      return;
    }
    const fixes = report.findings.filter((f) => f.kind === "fix").length;
    const decisions = report.findings.length - fixes;
    this.addNote(cardId, "spec", reviewNote({ fixes, decisions, signoff: card.signoffAfterReview }));
    let options: ReturnType<Hive["turnOptions"]>;
    try {
      options = this.turnOptions(LANE_ROLE.spec!);
    } catch (error) {
      return again(`The review's findings can't be sent to the spec writer: ${(error as Error).message}`);
    }
    this.db.updateCard(cardId, { reviewApplying: true });
    const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!)!;
    // A start that fails (a role file broken since the review began) must not leave this turn-end handler early: the
    // reviewer's turn has already left `turns`, so its turn.ended still has to follow, with Review again to offer.
    try {
      this.startTurn(cardId, writer.id, findingsMessage(report.findings, {
        signoff: card.signoffAfterReview,
        decides: (card.size?.size === "minor" || card.size?.size === "small") && !card.result && !this.openAmendment(card),
        amendment: !!this.openAmendment(card),
      }), options);
    } catch (error) {
      this.db.updateCard(cardId, { reviewApplying: false });
      return again(`The review's findings can't be sent to the spec writer: ${(error as Error).message}`);
    }
  }

  /** The spec writer's turn ended. If it was the review turn, only a finished one makes the spec reviewed. */
  private onWriterEnded(cardId: string, outcome: TurnOutcome, stopped: boolean, withdrew: boolean): void {
    const card = this.requireCard(cardId);
    if (!card.reviewApplying) return;
    const finished = outcome.kind === "ok" && !outcome.interrupted && !stopped && !withdrew;
    if (finished) {
      const { hash } = readSpec(card.worktreePath!, card.specPath!);
      this.db.updateCard(cardId, { reviewApplying: false, reviewedSpecHash: hash });
      // A question that didn't offer Send & sign off, or an answer with Send, has cleared a Review & sign off request,
      // so Sign off is yours again.
      this.addNote(cardId, "spec",
        card.signoffAfterReview ? "The review is applied." : "The review is applied. You can sign off.");
      this.afterReviewFresh(cardId);
    } else {
      const why = outcome.kind === "error" ? `: ${outcome.message}` : ".";
      // A Stop or a failure ends a Review & sign off request; only a restart that cuts off this turn keeps it
      // (recoverAfterRestart), and Retry sends the findings again without the sign-off line.
      this.db.updateCard(cardId, { signoffAfterReview: false });
      const line = outcome.kind === "error" && outcome.line ? outcome.line : `The review wasn't finished${why}`;
      this.addError(cardId, "spec", `${line} Retry sends its findings again.`, ["retry"]);
    }
  }

  // ---------- the planner ----------

  /**
   * Start the planner: at sign-off, at Resume, and at every Retry in Plan. Every planner turn outside an amendment first
   * brings in the latest main, as Build does, so the planner reads the code that's on main now, and a plan that waited
   * for code that has landed since goes on with Retry (docs/changelog/2026-12-23-planner-brings-in-the-latest-main.md).
   * An amendment's planner plans from the branch Check passed: main coming in would change the code its empty plan's way
   * back to Try it rests on, and Build brings it in. Until the turn starts, the card reads ▶ working, and Retry, Stop,
   * Park, Drop, Pause and Back to Spec wait for it (`starting`), as while the developer is started.
   *
   * `retry` sends the planner's last message again, its opening paragraph replaced by what bringing in main did this
   * time. A planner with no last message, one a restart cut off before its turn, starts afresh.
   */
  private async startPlanner(
    cardId: string,
    amending: { amendment: AmendmentRow; diff: string } | null = null,
    { retry = false }: { retry?: boolean } = {},
  ): Promise<void> {
    if (this.gone(cardId)) return;
    this.starting.add(cardId);
    const endWork = this.inFlight();
    this.setState(cardId, "working");
    this.deps.hub.emit({ type: "turn.started", cardId }); // so the line shows while main comes in
    try {
      const card = this.requireCard(cardId);
      const roleName = LANE_ROLE.plan!;
      // A broken role file or a missing format.md fails here, before the merge.
      const role = this.deps.role(roleName);
      const options = this.turnOptions(roleName);
      // Git runs in the card's worktree only (docs/specs/2026-12-16-build-never-runs-git-without-a-worktree.md).
      if (!this.hasWorktree(card)) throw new Error("the card has no worktree.");
      const existing = this.db.getSessionFor(cardId, "plan", roleName);
      const resend = retry ? existing?.lastMessage ?? null : null;
      const open = this.openAmendment(card);
      const inAmendment = !!amending || open?.step === "plan";
      // Started afresh inside an amendment (a restart cut off its start): its diff is read again, as Resume reads it.
      if (!resend && !amending && open?.step === "plan") {
        amending = { amendment: open, diff: await this.deps.git.diffFile(card.worktreePath!, open.base, card.specPath!) };
      }
      // Until the new turn starts, a restart leaves no earlier message to send again: Retry then starts afresh.
      if (existing && !resend && !inAmendment) this.db.updateSession(existing.id, { lastMessage: null });
      const main = inAmendment ? null : await this.bringInMainForPlan(card);
      if (this.gone(cardId) || this.requireCard(cardId).lane !== "plan") return;
      let planner = existing;
      if (!planner) {
        const id = randomUUID();
        this.db.insertSession({ id, cardId, lane: "plan", role: roleName, kind: role.kind });
        planner = this.db.getSession(id)!;
      }
      const body = resend
        ? withFreshCardList(withoutMainLine(resend), this.plannerCardList(card))
        : this.plannerMessage(card, amending, !!existing);
      this.startTurn(cardId, planner.id, main ? `${main}\n\n${body}` : body,
        { ...options, ...(resend ? { origin: this.lastOrigin(planner.id) } : {}) });
    } catch (error) {
      // Back to Spec too: this line replaces a wait line's, and Park stays in the card's ⋯.
      if (!this.gone(cardId)) {
        this.addError(cardId, "plan", `The planner couldn't start: ${sentence((error as Error).message)}`, ["retry", "back-to-spec"]);
      }
    } finally {
      this.starting.delete(cardId);
      endWork();
      this.settle(cardId);
    }
  }

  /**
   * The planner's message: an amendment's diff, a revised spec, or a first plan. Every one ends with the project's cards
   * that aren't on main, so a plan that has to wait can name the one that brings the code
   * (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md). Retry sends it again with that list read afresh
   * (`withFreshCardList`).
   */
  private plannerMessage(card: CardRow, amending: { amendment: AmendmentRow; diff: string } | null, again: boolean): string {
    // An amendment is planned as what's left to build (docs/specs/2026-11-28-try-it-send-back.md, Plan and Build).
    const message = amending
      ? [
          `This is Amendment ${amending.amendment.n} to the spec at ${card.specPath}: ` +
            `${sentence(amending.amendment.summary ?? "(no summary)")} The spec's diff since the amendment started is ` +
            "below. The branch already builds the spec as it was before it. Plan only what's left to bring the branch " +
            "in line with the amended spec, and write that plan as your report. When the branch already builds the amended " +
            "spec, report `done` with no steps.",
          "",
          "```diff",
          amending.diff.trim() || "(no change)",
          "```",
        ].join("\n")
      : again
        ? `The spec was revised and signed off again: ${card.specPath}. Read it again and write the build plan as your report.`
        : `The spec for this card is signed off: ${card.specPath}. Read it and the code, and write the build plan as your report.`;
    return [message, ...this.unkeptMockupNote(card), this.plannerSizeBlock(card), this.plannerCardList(card)].join("\n\n");
  }

  /**
   * Bring the latest main into the card's branch before a planner turn, as Build does at its start: a freshly fetched
   * origin/main, or main without a remote, merged, never rebased. A merge that stops on conflicts is aborted, so the
   * planner reads the branch as it was and Build meets the conflicts; an unfinished merge already there is left for
   * Build. Notes what it did in Plan, and returns the paragraph that opens the planner's message.
   */
  private async bringInMainForPlan(card: CardRow): Promise<string> {
    const worktree = card.worktreePath!;
    const base = await this.deps.git.mainBase(this.db.getProject(card.projectId)!.path);
    if (this.gone(card.id)) return "";
    if (base.fetchFailed) this.addNote(card.id, "plan", `Couldn't fetch origin: ${sentence(base.fetchFailed)} Using the last fetched ${base.ref}.`);
    const lastFetched = base.fetchFailed ? ` Fetching origin failed, so ${base.ref} is as last fetched.` : "";
    if (await this.deps.git.mergeInProgress(worktree)) {
      if (this.gone(card.id)) return "";
      this.addNote(card.id, "plan", `An unfinished merge is in the worktree, so ${base.ref} wasn't brought in. Build finishes it.`);
      return `${MAIN_LINE} couldn't bring in ${base.ref}: an unfinished merge is in this worktree. ${MAY_LACK}${lastFetched}`;
    }
    const merge = await this.deps.git.mergeMain(worktree, base.ref);
    if (merge.kind === "conflict") {
      try {
        await this.deps.git.abortMerge(worktree);
      } catch (error) {
        this.log(`Aborting the merge of ${base.ref} on card ${card.id} before its planner failed: ${String(error)}`);
        // The conflicted merge is still in the worktree: say so, not that the branch is as it was.
        if (this.gone(card.id)) return "";
        this.addNote(card.id, "plan", `Bringing in ${base.ref} stopped on conflicts in ${merge.files.join(", ") || "some files"}, ` +
          "and the merge couldn't be undone, so it's unfinished in the worktree. Build finishes it.");
        return `${MAIN_LINE} couldn't bring in ${base.ref}: the merge stopped on conflicts in ` +
          `${merge.files.join(", ") || "some files"} and couldn't be undone, so this worktree holds an unfinished merge. ` +
          `${MAY_LACK}${lastFetched}`;
      }
    }
    if (this.gone(card.id)) return "";
    this.addNote(card.id, "plan", planMergeNote(merge, base.ref));
    return planMainLine(merge, base.ref) + lastFetched;
  }

  /**
   * The project's cards that aren't on main yet, for the planner: by id, title, lane and idea text, in board lane order
   * and oldest first within a lane, as the wait options list them. Leaves out the card itself, the ideas in its waiting
   * chain (they'd loop) and cards being deleted. The report's `waitsFor` is checked again when it arrives.
   */
  private plannerCardList(card: CardRow): string {
    const cards = this.db.listCards();
    const chain = new Set(waitingChain(card.id, chainCards(cards.filter((c) => !this.deleting.has(c.id)))).map((e) => e.id));
    const order = new Map(LANES.map((lane, i) => [lane.id, i]));
    const listed = cards
      .filter((c) => c.projectId === card.projectId && c.lane !== "done" && c.landed === null && c.id !== card.id)
      .filter((c) => !chain.has(c.id) && !this.deleting.has(c.id))
      // Stable, so oldest first within a lane, as listCards returns them.
      .sort((a, b) => order.get(a.lane)! - order.get(b.lane)!);
    if (listed.length === 0) return NO_CARD_LIST;
    const name = (lane: Lane) => LANES.find((l) => l.id === lane)?.name ?? lane;
    return [
      CARD_LIST_HEAD,
      "",
      // Another card's images stay with it: its idea's markers are words here (docs/changelog/2026-12-23-pasted-images.md).
      ...listed.map((c) => `- ${c.id}: “${c.title}” (${name(c.lane)}). The idea: ${imagesAsWords(c.ideaText).trim()}`),
    ].join("\n");
  }

  /**
   * What every planner message says about the card's size (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md,
   * The planner changes the size): the size, who gave it and why, the guide, what past cards of each size took, and the
   * ask. The size is for the whole card, an amendment's included. A card with no size is asked for null.
   */
  private plannerSizeBlock(card: CardRow): string {
    if (!card.size) {
      return [
        "## The card's size",
        "",
        "This card has no size: it was never sized in Refine. Report null for both size and sizeReason.",
      ].join("\n");
    }
    return [
      "## The card's size",
      "",
      sizeLine(card)!,
      "",
      "The sizes:",
      "",
      SIZE_GUIDE,
      "",
      "What past cards of each size took, from Refine to Done (the time, and the tokens):",
      "",
      pastSizesLines(this.sizeStats()),
      "",
      "Now that you've read the code, report in size the size you'd give the card: the same one, or another with its " +
        "reason in sizeReason, in one line. The size is for the whole card as the spec now stands, an amendment's " +
        "included, even when you plan only what's left. Report null for sizeReason when the size stays.",
    ].join("\n");
  }

  private async onPlannerEnded(cardId: string, outcome: TurnOutcome, stopped: boolean): Promise<void> {
    const fail = (message: string, actions: LaneErrorAction<"plan">[]) => this.addError(cardId, "plan", message, actions);
    if (stopped || (outcome.kind === "ok" && outcome.interrupted)) return fail("The planner was stopped.", ["retry"]);
    if (outcome.kind === "error") {
      // A hook that blocked the message blocks it again on Retry: the way out a missing plan offers is offered too.
      const blocked = outcome.blockedByHook !== undefined;
      return fail(outcome.line ?? `The planner failed: ${outcome.message}`, blocked ? ["retry", "back-to-spec"] : ["retry"]);
    }
    const report = parsePlanReport(outcome.report);
    if (!report) return fail("The planner didn't return a plan.", ["retry", "back-to-spec"]);
    if (report.status === "blocked") {
      return fail(`The planner couldn't plan from this spec: ${report.reason}`, ["retry", "back-to-spec"]);
    }
    // A plan that has to wait stays in Plan with its wait line, and turns needs-you as a blocked one does
    // (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md). Its size counts as a done report's would.
    if (report.status === "waiting") {
      this.resizeByPlanner(cardId, report);
      return this.addWait(cardId, report.missing, report.waitsFor);
    }
    const card = this.requireCard(cardId);
    const amendment = this.openAmendment(card);
    // Only an amendment can have nothing left to build: a plan with no steps is no plan for a fresh spec. An amendment's
    // goes straight back to Try it while nothing would reach the developer, otherwise to Build like any plan
    // (laneAfterEmptyPlan, docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, An amendment with nothing to
    // build). The planner's size counts as for any done report.
    if (report.plan.steps.length === 0) {
      this.resizeByPlanner(cardId, report);
      const planning = amendment?.step === "plan" ? amendment : null;
      let held = card.keeperFixes?.ids.length ?? 0;
      let changed: string[] | null = null;
      if (planning) {
        changed = await this.changedInAmendment(card, planning);
        // Parked, deleted or moved while git answered: nothing to move.
        const now = this.gone(cardId) ? null : this.requireCard(cardId);
        if (!now || now.lane !== "plan" || now.amendment !== planning.id) return;
        held = now.keeperFixes?.ids.length ?? 0;
      }
      const lane = laneAfterEmptyPlan(planning && { points: planning.points, heldFixes: held, changed });
      if (lane === "plan") return fail("The planner returned a plan with no steps.", ["retry", "back-to-spec"]);
      if (lane === "tryit") return this.backToTryItUnbuilt(cardId, planning!);
    }
    // A new plan starts Check's rounds over. An amendment's plan goes to the developer as the amendment's.
    if (amendment?.step === "plan") this.db.updateAmendment(amendment.id, { step: "build" });
    this.db.transaction(() => {
      this.db.updateCard(cardId, { plan: report.plan, lane: laneAfterPlan("done"), check: null });
      this.resizeByPlanner(cardId, report);
    });
    this.db.addEvent(cardId, "plan", report.plan, randomUUID());
    this.deps.hub.emit({ type: "plan.updated", cardId, plan: report.plan });
    this.emitCard(cardId);
    void this.startDeveloper(cardId)
      .catch((error: unknown) => this.log(`Starting the developer of card ${cardId} failed: ${String(error)}`));
  }

  /**
   * The tracked files but the spec that changed since the amendment started, committed or not, so a Build that ran
   * inside the amendment before a Back to Spec still gets its Check; null when git couldn't tell, which counts as
   * changed (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, An amendment with nothing to build).
   */
  private async changedInAmendment(card: CardRow, amendment: AmendmentRow): Promise<string[] | null> {
    try {
      return await this.deps.git.changedSince(card.worktreePath!, amendment.base, card.specPath!);
    } catch (error) {
      this.log(`Reading what changed on card ${card.id} since Amendment ${amendment.n} started failed: ${String(error)}`);
      return null;
    }
  }

  /**
   * Plan → Try it for an amendment with nothing to build: the code is as Check passed it, so `Card.plan` and
   * `Card.check` stay, the amendment closes, and your words, which only the developer reads, go. `openTryIt` reuses
   * this start's seed, so no seeder runs again.
   */
  private async backToTryItUnbuilt(cardId: string, amendment: AmendmentRow): Promise<void> {
    this.db.updateAmendment(amendment.id, { step: "after" });
    this.addNote(cardId, "plan", `Nothing is left to build for Amendment ${amendment.n}, and the code is as Check ` +
      "passed it, so the card goes back to Try it without Build or Check.");
    await this.moveToTryIt(cardId, "plan", { feedback: null },
      `Back from Amendment ${amendment.n} with nothing to build: the code is as you tried it.`);
  }

  /**
   * The planner's size, from a done or a waiting report: it counts only on a sized card, and only when it differs and
   * says why (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, The planner changes the size).
   */
  private resizeByPlanner(cardId: string, report: { size: CardSize | null; sizeReason: string | null }): void {
    const card = this.requireCard(cardId);
    const reason = report.sizeReason ? oneLine(report.sizeReason, SIZE_REASON_MAX) : "";
    if (!card.size || !report.size || report.size === card.size.size || !reason) return;
    const resized: CardSizeInfo = { size: report.size, by: "planner", reason, at: new Date().toISOString() };
    this.db.transaction(() => {
      this.db.updateCard(cardId, { size: resized });
      this.db.addEvent(cardId, "size", { size: resized.size, by: resized.by, reason: resized.reason }, randomUUID(), resized.at);
    });
  }

  // ---------- the worktree's setup ----------

  /**
   * The card's setup joins the hive's one setup queue (docs/specs/2026-12-18-worktree-setups-take-turns.md, Joining):
   * marked running at once, Try it's app stopped, then a ticket, and the pump starts it when its turn comes. Every
   * caller joins through here: the Refine and Build entries, Prepare it again and a retry when the limit lifts.
   */
  private async startSetup(cardId: string): Promise<void> {
    if (this.gone(cardId)) return;
    const card = this.requireCard(cardId);
    if (!card.worktreePath || card.setup?.status === "running") return;
    // A setup that was stopping Try it's app when Park came stands down: during the Park, it's noted so a Park that
    // fails ends it as stopped; after it, the worktree it started for is gone, and a start again has its own
    // (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md, Nothing new starts while Park runs).
    const standsDown = (): boolean => {
      if (this.parking.has(cardId)) {
        this.setupStoodDown.add(cardId);
        return true;
      }
      return this.gone(cardId) || this.db.getCard(cardId)?.worktreePath !== card.worktreePath;
    };
    // A new setup moves on from an earlier one that hit the limit.
    for (const s of this.db.sessionsFor(cardId)) {
      if (s.role === SETUP && s.retryOnLift) this.db.updateSession(s.id, { retryOnLift: null });
    }
    // Marked running at once, so a second start (Build entry, a button) waits for this one instead of racing it. It
    // reads as running while it waits its turn too, so everything that waits for a setup waits for a queued one.
    // What an earlier setup copied is still in the worktree, and a checkpoint leaves it out by this list.
    // A re-run that fails keeps the setup that worked before it, stored with the running one so a restart keeps it too.
    this.setSetup(cardId, {
      ...noSetup(), copied: card.setup?.copied ?? [], ...(card.setup?.status === "done" ? { previous: card.setup } : {}),
    });
    this.setupStopped.delete(cardId);
    // What failed when the hive last ran the run-once, read before anything is stopped, for the new session to fix.
    const failed = card.lane === "tryit" ? this.apps.onceStatus(cardId) : null;
    if (failed?.state === "failed") {
      this.setupFailedRun.set(cardId, [
        "",
        "The command that runs once failed when the hive ran it in Try it:",
        `- Command: ${failed.command}`,
        `- How it ended: ${failed.reason ?? "no reason given"}`,
        "- Its last output lines:",
        "```",
        ...(failed.output.length ? failed.output : ["(no output)"]),
        "```",
        "Fix the command from them.",
      ]);
    } else {
      this.setupFailedRun.delete(cardId);
    }
    try {
      // The setup checks its commands on the card's ports, where the app would be running. The run-once is left not
      // run: the new setup's end starts it again if it ends done. Stopped before the ticket, so the pump never starts
      // a setup beside Try it's app.
      if (card.lane === "tryit") {
        await this.apps.stopOnce(cardId, { idle: true });
        if (this.requireCard(cardId).onceActive) this.db.updateCard(cardId, { onceActive: false });
        await this.apps.stop(cardId);
      }
    } catch (error) {
      if (standsDown()) return;
      return this.endSetup(cardId, { reason: sentence((error as Error).message) });
    }
    if (standsDown()) return;
    this.db.updateCard(cardId, { setupTicket: this.db.nextSetupTicket() });
    this.pumpSetups();
    // Still waiting: the one note it adds, in the card's current lane. A setup that starts at once adds none. An
    // aside, as the setup's other notes are: it never hides an error line's way on
    // (docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md).
    const now = this.db.getCard(cardId);
    if (now?.setupTicket == null) return;
    const place = setupPlaces(this.db.listCards()).get(cardId);
    if (place === undefined) return;
    this.addAside(cardId, now.lane,
      `The worktree's setup waits its turn, ${ordinal(place)} in the queue. One setup runs at a time across the hive.`);
  }

  /**
   * The setup's own run, which only the pump starts: the card's ports, the checkout's local files to choose from, and a
   * new setup session (docs/specs/2026-11-27-worktree-setup-and-try-it.md, Setup). Its 20 minutes start here, so they
   * also cover the steps before the session (docs/specs/2026-12-18-worktree-setups-take-turns.md, The pump). `run` is
   * this run's token: a run the 20 minutes, Park or a Delete have moved past stands down at its next step.
   */
  private async runSetup(cardId: string, run: object): Promise<void> {
    const timer = setTimeout(() => this.setupRanOut(cardId, run), this.deps.setupLimitMs ?? SETUP_LIMIT_MS);
    timer.unref?.();
    this.setupRunTimers.set(cardId, timer);
    const card = this.requireCard(cardId);
    // Stands down for a Park (noted, so a Park that fails ends it as stopped), a card that's gone or got another
    // worktree, or a newer run. Only a run that still holds the slot frees it.
    const standsDown = (): boolean => {
      if (this.setupRun.get(cardId) !== run) return true;
      let down = false;
      if (this.parking.has(cardId)) {
        this.setupStoodDown.add(cardId);
        down = true;
      } else {
        down = this.gone(cardId) || this.db.getCard(cardId)?.worktreePath !== card.worktreePath;
      }
      if (down) this.releaseSetup(cardId);
      return down;
    };
    const project = this.db.getProject(card.projectId)!;
    try {
      if (standsDown()) return;
      const role = this.deps.role(SETUP);
      if (card.port === null) {
        const port = await this.assignPort(cardId);
        if (standsDown()) return;
        if (port === null) return this.endSetup(cardId, { reason: "No free ports: every block of 10 in 5200–5999 is taken by a card." });
      }
      // Where setup points the app's own data: git-ignored by its own .gitignore, so it never lands
      // (docs/specs/2026-12-03-test-data-for-try-it.md, The data folder and setup).
      const dataFolder = await this.deps.git.ensureDataFolder(card.worktreePath!);
      if (standsDown()) return;
      const local = await this.deps.git.listLocalFiles(project.path);
      if (standsDown()) return;
      const inputs = await this.deps.git.setupInputs(card.worktreePath!);
      if (standsDown()) return;
      // What wasn't copied: the candidates first, as the ones worth a look, then the junk. `.claude/` holds the hive's
      // own worktrees and your Claude settings, and is never worth naming.
      const junk = local.junk.filter((j) => j !== ".claude/" && !j.startsWith(".claude/"));
      const { copied = [], previous } = this.requireCard(cardId).setup ?? {};
      this.setSetup(cardId, {
        ...noSetup(), copied, inputs, ...(previous ? { previous } : {}),
        leftOut: [...local.candidates.map((c) => c.path), ...junk].filter((p) => !copied.some((c) => bare(c) === bare(p))),
      });
      // Stop was pressed while Build waited and the files were still being listed: no turn to interrupt yet.
      if (this.setupStopped.delete(cardId)) return this.endSetup(cardId, { reason: "It was stopped." });
      const id = randomUUID();
      this.db.insertSession({ id, cardId, lane: "refine", role: SETUP, kind: role.kind });
      const port = this.requireCard(cardId).port!;
      this.startTurn(cardId, id, [
        "Set up this card's worktree so it runs like the person's checkout, without stepping on it.",
        "",
        `The checkout: ${project.path}`,
        `This worktree: ${card.worktreePath}`,
        `The card's ports: ${portRange(port)}`,
        `The data folder: ${dataFolder}`,
        "",
        "Point the app's own data into the data folder, by this absolute path, wherever an environment variable or flag " +
          "can move it: never the system's temp folder or a folder in the person's home. Report where it lives in `data`.",
        "",
        "Git-ignored entries in the checkout you may copy, with their sizes:",
        list(local.candidates.map((c) => `${c.path} (${human(c.bytes)})`)),
        "",
        junk.length ? `Left out already as junk: ${some(junk)}.` : "Nothing was left out as junk.",
        ...(this.setupFailedRun.get(cardId) ?? []),
        ...(card.lane === "ship" && previous
          ? ["", "This worktree was set up before, and its code has changed since: main was brought in. Install what the " +
              "code needs now, and check the start and test commands again. Change no tracked file."]
          : []),
        "",
        "End with your report.",
      ].join("\n"), this.turnOptions(SETUP));
    } catch (error) {
      if (standsDown()) return;
      this.endSetup(cardId, { reason: sentence((error as Error).message) });
    }
  }

  /**
   * A setup's 20 minutes are up. A running turn is interrupted, and ends with the limit's reason; a held turn keeps the
   * slot and gets its own 20 minutes as it starts; a setup still in a step before its session ends at once, and the
   * step stands down when it returns.
   */
  private setupRanOut(cardId: string, run: object): void {
    if (this.setupRun.get(cardId) !== run) return;
    const session = this.db.getSessionFor(cardId, "refine", SETUP);
    const turn = session ? this.turns.get(session.id) : undefined;
    if (session && turn) {
      this.timedOut.add(session.id);
      void turn.interrupt();
      return;
    }
    if (session && this.db.heldForSession(session.id)) {
      this.setupRunTimers.delete(cardId);
      return;
    }
    if (this.db.getCard(cardId)?.setup?.status !== "running") return this.releaseSetup(cardId);
    this.endSetup(cardId, { reason: SETUP_RAN_OUT });
  }

  /**
   * Starts the next waiting setup, while no setup runs and neither the restart's gate nor the plan's limit holds
   * (docs/specs/2026-12-18-worktree-setups-take-turns.md, The pump). Safe to call from anywhere. The places go out
   * either way, so a setup that joins while the gate or the hold stands shows its place at once.
   */
  private pumpSetups(): void {
    if (!this.recovering && !this.deps.gate?.up && !this.hold.standing()) this.startNextSetup();
    this.sendSetupPlaces();
  }

  /** The pump's start: the next setup in `setupOrder()`, while no setup holds the slot. */
  private startNextSetup(): void {
    // A missed release can't hold the queue for good: a card that's gone, lost its worktree or no longer sets up.
    for (const id of [...this.setupsRunning]) {
      const card = this.db.getCard(id);
      if (card?.worktreePath && card.setup?.status === "running") continue;
      this.setupsRunning.delete(id);
      this.setupRun.delete(id);
      clearTimeout(this.setupRunTimers.get(id));
      this.setupRunTimers.delete(id);
    }
    if (this.setupsRunning.size === 0) {
      for (const card of setupOrder(this.db.listCards())) {
        this.db.updateCard(card.id, { setupTicket: null });
        // A card that lost its worktree while its setup waited, as one that landed after Prepare it again, or whose
        // setup no longer waits.
        if (!card.worktreePath || card.setup?.status !== "running") continue;
        const run = {};
        this.setupsRunning.add(card.id);
        this.setupRun.set(card.id, run);
        void this.runSetup(card.id, run).catch((error: unknown) => this.log(`Setting up card ${card.id} failed: ${String(error)}`));
        break;
      }
    }
  }

  /**
   * A setup ended, or left the queue: its slot and its ticket go, the other cards hear their new places, and the next
   * setup starts. Safe on a card whose row is gone.
   */
  private releaseSetup(cardId: string): void {
    this.setupsRunning.delete(cardId);
    this.setupRun.delete(cardId);
    clearTimeout(this.setupRunTimers.get(cardId));
    this.setupRunTimers.delete(cardId);
    this.setupFailedRun.delete(cardId);
    if (this.db.getCard(cardId)?.setupTicket != null) this.db.updateCard(cardId, { setupTicket: null });
    this.pumpSetups();
  }

  /** `setup.place` to each card whose place in the queue changed, and a null place to each card that left it. */
  private sendSetupPlaces(): void {
    const places = setupPlaces(this.db.listCards());
    for (const [cardId, place] of places) {
      if (this.setupPlacesSent.get(cardId) === place) continue;
      this.setupPlacesSent.set(cardId, place);
      this.deps.hub.emit({ type: "setup.place", cardId, place });
    }
    for (const cardId of [...this.setupPlacesSent.keys()]) {
      if (places.has(cardId)) continue;
      this.setupPlacesSent.delete(cardId);
      this.deps.hub.emit({ type: "setup.place", cardId, place: null });
    }
  }

  /**
   * Gives the card a free block of ports, one card at a time: two setups starting together would otherwise both read
   * the same blocks as free while the other's lsof checks were still running.
   */
  private assignPort(cardId: string): Promise<number | null> {
    const next = this.portQueue.then(async () => {
      const card = this.requireCard(cardId);
      if (card.port !== null) return card.port;
      // A card parked meanwhile, or never started, gets no ports: a start again assigns its own.
      if (card.lane === "ideas" || !card.worktreePath) return null;
      const taken = this.db.listCards({ binned: true }).map((c) => c.port).filter((p): p is number => p !== null);
      const port = await this.ports.assign(taken);
      if (port !== null) this.db.updateCard(cardId, { port });
      return port;
    });
    this.portQueue = next.catch(() => undefined);
    return next;
  }

  /** The copy tool's work: the hive's code copies, under the guards, and keeps track of what's in the worktree. */
  private async copyLocalFiles(cardId: string, paths: string[]): Promise<string> {
    const card = this.requireCard(cardId);
    const project = this.db.getProject(card.projectId)!;
    const outcomes = await this.deps.git.copyLocalFiles(project.path, card.worktreePath!, paths);
    const present = new Set(outcomes.filter((o) => o.result !== "refused").map((o) => bare(o.path)));
    const setup = this.requireCard(cardId).setup ?? noSetup();
    const copied = [...setup.copied, ...setup.leftOut.filter((p) => present.has(bare(p)))];
    // A path inside a listed folder (data/dev.db out of data/) isn't in the list, but it is in the worktree now.
    for (const o of outcomes) {
      if (o.result !== "refused" && !copied.some((c) => bare(c) === bare(o.path))) copied.push(o.path);
    }
    this.setSetup(cardId, { ...setup, copied, leftOut: setup.leftOut.filter((p) => !present.has(bare(p))) });
    return outcomes
      .map((o) => o.result === "copied" ? `${o.path}: copied (${count(o.files, "file", "files")})`
        : o.result === "kept" ? `${o.path}: kept (already in the worktree)`
          : `${o.path}: refused (${o.reason ?? "no reason given"})`)
      .join("\n");
  }

  private onSetupEnded(cardId: string, sessionId: string, outcome: TurnOutcome, stopped: boolean): void {
    clearTimeout(this.setupTimers.get(sessionId));
    this.setupTimers.delete(sessionId);
    const timedOut = this.timedOut.delete(sessionId);
    if (timedOut) return this.endSetup(cardId, { reason: SETUP_RAN_OUT });
    if (stopped || (outcome.kind === "ok" && outcome.interrupted)) return this.endSetup(cardId, { reason: "It was stopped." });
    if (outcome.kind === "error") {
      const limit = outcome.apiError?.kind === "limit" ? { type: outcome.apiError.limit?.type ?? "unknown" } : {};
      if (limit.type !== undefined && this.setupWaitsForLimit(cardId, limit.type)) return;
      return this.endSetup(cardId, { reason: outcome.line ?? `It failed: ${sentence(outcome.message)}`, ...limit });
    }
    const report = parseSetupReport(outcome.report);
    if (!report) return this.endSetup(cardId, { reason: "It didn't return a report." });
    if (report.status === "blocked") return this.endSetup(cardId, { reason: sentence(report.reason) });
    this.endSetup(cardId, { done: { ...report, start: report.start.map((s) => ({ ...s, url: openableUrl(s.url) })) } });
  }

  /**
   * A setup ends done or failed: stored, noted in the card's current lane, and Build goes on if it was waiting. Last,
   * however it ends, its place in the setup queue frees and the next setup starts.
   */
  private endSetup(
    cardId: string,
    end: { reason: string; type?: string } | { done: Extract<ReturnType<typeof parseSetupReport>, { status: "done" }> },
    options: { continueBuild?: boolean } = {},
  ): void {
    try {
      this.endSetupNow(cardId, end, options);
    } finally {
      this.releaseSetup(cardId);
    }
  }

  private endSetupNow(
    cardId: string,
    end: { reason: string; type?: string } | { done: Extract<ReturnType<typeof parseSetupReport>, { status: "done" }> },
    { continueBuild = true }: { continueBuild?: boolean },
  ): void {
    const card = this.requireCard(cardId);
    const { previous, ...was } = card.setup ?? noSetup();
    // A landing waits for it, and reads what's stored below once this has run to its end.
    this.landingSetups.get(cardId)?.("done" in end ? null : end.reason);
    this.landingSetups.delete(cardId);
    if (!("done" in end) && previous) {
      // Preparing it again didn't finish: the setup that worked stays, commands and all.
      this.setSetup(cardId, { ...previous, copied: [...new Set([...previous.copied, ...(card.setup?.copied ?? [])])] });
      // A setup's end is an aside: it lands on the hive's clock, after any error line it mustn't hide
      // (docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md).
      this.addAside(cardId, card.lane, `Preparing the worktree again didn't finish: ${end.reason} The earlier setup stays.`);
      // The servers start again; the run-once waits for you to Run it (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md).
      this.tryItAfterSetup(cardId, { once: false });
      if (continueBuild && this.buildWaitsForSetup(card)) this.goOnWithBuild(cardId);
      // Check's tester that waited for it runs on the earlier setup, or stops if you stopped it.
      this.testerAfterSetup(cardId);
      return;
    }
    // The lane it ended in: Build runs a setup that failed before Build once more, and never one that failed in Build or
    // after it (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md).
    const setup: SetupReport = "done" in end
      ? { ...was, ...end.done, status: "done", reason: null, endedIn: card.lane }
      : { ...was, status: "failed", reason: end.reason, endedIn: card.lane };
    this.setSetup(cardId, setup);
    this.db.addEvent(cardId, "setup", setup, randomUUID());
    // A start's `none` seed was the old setup's verdict: a setup that ends done asks seederPlan again
    // (docs/specs/2026-12-19-test-data-comes-once-a-late-setup-finish.md).
    const cleared = setup.status === "done" && card.seed?.state === "none";
    if (cleared) this.setSeed(cardId, null);
    // A setup that hit the limit runs again by itself when it lifts, in the lanes its retry lasts through
    // (docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md, The worktree's setup).
    const hitLimit = !("done" in end) && end.type !== undefined && SETUP_RETRY_LANES.includes(card.lane);
    const note = hitLimit
      ? `The worktree's setup hit the ${limitWords((end as { type: string }).type)}. It runs again by itself when the limit lifts.`
      : setup.status === "done"
      ? [
          "The worktree is set up.",
          setup.copied.length ? `Copied: ${some(setup.copied)}.` : "No local files were copied.",
          setup.leftOut.length ? `Left out: ${some(setup.leftOut)}.` : "",
          setup.shared.length ? `Shared with your checkout: ${setup.shared.join("; ")}.` : "",
          setup.data && setup.data.kind !== "none" && setup.data.where ? `The app's data: ${setup.data.where}.` : "",
        ].filter(Boolean).join(" ")
      : `The worktree's setup didn't finish: ${setup.reason} The developer installs what it needs itself.`;
    this.addAside(cardId, card.lane, note);
    // In Try it, the app starts again with the new commands, unless you stopped it.
    if (setup.status === "done") this.tryItAfterSetup(cardId, { once: true, cleared });
    else this.seederWaitsForSetup.delete(cardId);
    // Build waited for this setup: the developer starts now, whether it finished or not.
    if (continueBuild && this.buildWaitsForSetup(card)) this.goOnWithBuild(cardId);
    this.testerAfterSetup(cardId);
  }

  /** Build waited for the setup: the developer hasn't had this visit's first message, and nothing is starting it. */
  private buildWaitsForSetup(card: CardRow): boolean {
    return card.lane === "build" && !this.starting.has(card.id) &&
      !this.db.getSessionFor(card.id, "build", LANE_ROLE.build!)?.lastMessage;
  }

  /**
   * The setup Build waited for ended: the developer starts. A paused card stays still: no merge of main and no turn,
   * and Resume starts the developer (docs/changelog/2026-12-23-a-paused-build-stays-still.md).
   */
  private goOnWithBuild(cardId: string): void {
    const paused = this.requireCard(cardId).paused;
    if (paused) {
      if (!paused.signoff) this.db.updateCard(cardId, { paused: { ...paused, developerStarts: true } });
      return;
    }
    void this.startDeveloper(cardId)
      .catch((error: unknown) => this.log(`Starting the developer of card ${cardId} failed: ${String(error)}`));
  }

  /**
   * The setup Build waits for hit the plan's limit: it goes back in the setup queue, which starts nothing while the
   * limit holds, and Build goes on waiting for it. It reads as running, so Stop still ends it and Build goes ahead
   * (docs/changelog/2026-12-23-build-waits-for-a-setup-at-the-limit.md). False when Build doesn't wait for it.
   */
  private setupWaitsForLimit(cardId: string, type: string): boolean {
    const card = this.requireCard(cardId);
    if (!this.buildWaitsForSetup(card)) return false;
    this.addAside(cardId, "build",
      `The worktree's setup hit the ${limitWords(type)}. It runs again by itself when the limit lifts, and Build waits ` +
        "for it. Stop ends it, and Build goes ahead.");
    // The queue has it now, not the pending retry: one path starts it again.
    for (const s of this.db.sessionsFor(cardId)) {
      if (s.role === SETUP && s.retryOnLift) this.db.updateSession(s.id, { retryOnLift: null });
    }
    this.releaseSetup(cardId);
    this.db.updateCard(cardId, { setupTicket: this.db.nextSetupTicket() });
    this.pumpSetups();
    return true;
  }

  /**
   * In Try it, a setup's end starts the app again with its commands, unless you stopped it. A card that entered Try it
   * while this setup ran, with no seed made yet, opens Try it now instead: the seeder may be due
   * (docs/specs/2026-12-03-test-data-for-try-it.md). So does a card whose `none` seed this setup's end just `cleared`
   * (docs/specs/2026-12-19-test-data-comes-once-a-late-setup-finish.md).
   */
  private tryItAfterSetup(cardId: string, { once, cleared = false }: { once: boolean; cleared?: boolean }): void {
    const waited = this.seederWaitsForSetup.delete(cardId);
    const card = this.db.getCard(cardId);
    if (!card || card.lane !== "tryit") return;
    if ((waited || cleared) && !card.seed) {
      void this.openTryIt(cardId).catch((error: unknown) => this.log(`Opening Try it for card ${cardId} failed: ${String(error)}`));
      return;
    }
    if (card.setup?.status === "done" && !card.appStopped) {
      void this.startApp(cardId, { once }).catch((error: unknown) => this.log(`Starting the app of card ${cardId} failed: ${String(error)}`));
    }
  }

  private setSetup(cardId: string, setup: SetupReport): void {
    this.db.updateCard(cardId, { setup });
    this.deps.hub.emit({ type: "setup.updated", cardId, setup, port: this.requireCard(cardId).port });
  }

  /** Set up the worktree again, from Try it's button: new files are copied, existing ones kept. */
  setupAgain(cardId: string): void {
    const card = this.requireCard(cardId);
    this.refuseWhilePaused(card);
    this.refuseWhileMoving(cardId);
    if (!card.worktreePath) throw new HttpError(409, "This card has no worktree yet.");
    if (card.setup?.status === "running") throw new HttpError(409, "The worktree is being set up already.");
    if (this.landingProjects.get(card.projectId) === cardId) throw new HttpError(409, "The card is landing.");
    if (card.queueTicket !== null) throw new HttpError(409, "The card is queued to land on main. Leave the queue first.");
    this.refuseWhileSeeding(card, "The seeder is preparing the test data. Prepare it again once it's done.");
    // A setup never starts beside the tester's app, or the seeder before it
    // (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, A round).
    if (card.lane === "check") {
      const reviewer = this.db.getSessionFor(cardId, "check", LANE_ROLE.check!);
      if ((reviewer && this.turns.has(reviewer.id)) || this.testerRuns.has(cardId) || this.isWaiting(card) ||
        card.seed?.state === "running") {
        throw new HttpError(409, "Check's round is under way. Prepare it again once it's done.");
      }
    }
    // While the plan's limit holds, the setup would wait in the queue with Try it's app stopped until the reset: it's
    // refused, and the app keeps running on the earlier setup (docs/specs/2026-12-18-worktree-setups-take-turns.md, The
    // limit and the restart gate).
    const hold = this.hold.standing();
    if (hold) {
      throw new HttpError(409, `The plan's ${limitWords(hold.type)} holds. ` +
        (hold.resetsAt ? `Prepare it again after it resets ${resetWhen(hold.resetsAt)}.` : "Prepare it again once it lifts."));
    }
    void this.startSetup(cardId).catch((error: unknown) => this.log(`Setting up card ${cardId} failed: ${String(error)}`));
  }

  /**
   * Stops what still listens on the card's ports from inside its worktree, as the card leaves Build, Check or Try it,
   * before the next lane's work starts. A failure is logged; it never holds up the move.
   */
  private async stopCardServers(cardId: string, leaving: Lane): Promise<void> {
    const card = this.requireCard(cardId);
    if (card.port === null || !card.worktreePath) return;
    try {
      const stopped = await this.ports.stopListeners(cardPorts(card.port), card.worktreePath);
      const ports = [...new Set(stopped.map((s) => s.port))];
      if (ports.length) this.addNote(cardId, leaving, `Stopped what was running on ${ports.join(" and ")}.`);
    } catch (error) {
      this.log(`Stopping the servers of card ${cardId} failed: ${String(error)}`);
    }
  }

  // ---------- the seeder (docs/specs/2026-12-03-test-data-for-try-it.md) ----------

  /**
   * The card's seed as the page shows it: `laterVisit` once some Try it visit other than the open one ended after the
   * run started (or, for a `none` seed, after it was written). So a seed made before Check's tester isn't a later visit
   * on the card's first Try it visit, and is on the next
   * (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md, Try it after a seed in Check).
   */
  private seedDetail(card: CardRow): CardDetail["seed"] {
    const seed = card.seed;
    if (!seed) return null;
    const since = seed.startedAt ?? seed.endedAt;
    const visits = card.lane === "tryit" ? this.db.visitsFor(card.id).filter((v) => v.lane === "tryit") : [];
    const open = visits.filter((v) => v.leftAt === null).at(-1);
    const laterVisit = !!since && !!open && visits.some((v) => v !== open && v.leftAt !== null && v.leftAt > since);
    return { ...seed, laterVisit };
  }

  /** Writes the card's seed and tells the page, as setSetup does. */
  private setSeed(cardId: string, seed: SeedRun | null): void {
    this.db.updateCard(cardId, { seed });
    const card = this.db.getCard(cardId);
    if (card) this.deps.hub.emit({ type: "seed.updated", cardId, seed: this.seedDetail(card) });
  }

  /** The project's rules for the seeder as the rulebook holds them now; the rules for every role reach it as usual. */
  private seederRules(projectId: string): string[] {
    return (this.rulebookOf(projectId)?.groups ?? [])
      .filter((g) => g.role === SEEDER)
      .flatMap((g) => g.rules.map(normalizeRule).filter(Boolean));
  }

  /** The card's first Try it visit since the seed: a seed made before Check's tester says where the data came from. */
  private firstVisitSince(card: CardRow, since: string | null): boolean {
    return this.db.visitsFor(card.id).filter((v) => v.lane === "tryit" && (!since || v.enteredAt > since)).length <= 1;
  }

  /**
   * The card enters Try it (When the seeder runs): with no seed made this start, `seederPlan` decides whether the seeder
   * prepares the test data before the app starts; otherwise the app starts on the data as it was left. A setup still
   * running is waited for: its end opens Try it. The seeder is marked running in the same tick as the call, before
   * `sweep` (the ports the last lane left), so the card reads working before anything settles it. Returns once `sweep`
   * is done; the seeder or the app starts after it. Every place that starts Try it's app on entry calls this.
   */
  private async openTryIt(cardId: string, sweep?: () => Promise<void>): Promise<void> {
    if (this.gone(cardId)) return;
    const card = this.requireCard(cardId);
    if (card.lane !== "tryit") return;
    if (card.setup?.status === "running") {
      this.seederWaitsForSetup.add(cardId);
      await sweep?.();
      return;
    }
    this.seederWaitsForSetup.delete(cardId);
    const project = this.db.getProject(card.projectId)!;
    const plan = !card.seed ? seederPlan({ setup: card.setup, projectName: project.name }) : null;
    if (plan?.kind === "run") {
      const starting = this.startSeeder(cardId, "tryit", { again: false, before: sweep });
      // The caller waits only for the sweep, as it did for the app; the seeder's start goes on.
      await this.seederSwept.get(cardId);
      void starting.catch((error: unknown) => this.log(`Starting the seeder of card ${cardId} failed: ${String(error)}`));
      return;
    }
    await sweep?.();
    if (this.gone(cardId) || this.requireCard(cardId).lane !== "tryit") return;
    if (plan) {
      this.setSeed(cardId, {
        state: "none", lane: "tryit", reason: plan.reason, summary: null, made: [], where: null, rules: [], startedAt: null,
        endedAt: new Date().toISOString(), changed: [],
      });
      if (plan.note) this.addNote(cardId, "tryit", plan.note);
    } else if (card.seed?.lane === "check" && this.firstVisitSince(card, card.seed.startedAt ?? card.seed.endedAt)) {
      // The first visit after a seed before Check's tester: no seeder runs, and the note says where the data came from
      // (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md, Try it after a seed in Check).
      if (card.seed.state === "ready") {
        this.addNote(cardId, "tryit",
          "The test data was prepared before Check's tester. The tester worked on it and its changes were put back, so " +
            "the app opens on the seeder's data.");
      } else if (card.seed.state === "didnt-finish") {
        this.addNote(cardId, "tryit",
          "The seeder didn't finish before Check's tester, so the app opens on the data as it left it. Prepare test data " +
            "again runs it again.");
      }
    } else if (card.seed?.state === "ready" || card.seed?.state === "didnt-finish") {
      this.addNote(cardId, "tryit", "The test data is as you left it: the seeder runs only the first time a card enters Try it.");
    }
    void this.startApp(cardId, { once: true }).catch((error: unknown) => this.log(`Starting the app of card ${cardId} failed: ${String(error)}`));
  }

  /**
   * The seeder's run (The seeder's turn): marked running at once, with the rules it follows, then `before` (a sweep of
   * the last lane's ports, or clearing Try it's app for a run again), the data folder, and its turn in the card's seeder
   * session for this start in `lane`: Check's, before the tester of the first round the reviewer passed, or Try it's
   * (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md). While the limit holds, Try it's doesn't start
   * and ends at once; Check's is a hands-off turn, which startTurn holds back. `again` is Retry and Prepare test data
   * again: the data may already hold what the last run made, or what you changed.
   */
  private startSeeder(
    cardId: string, lane: "check" | "tryit", opts: { again: boolean; before?: () => Promise<void> },
  ): Promise<void> {
    // Park waits for this until the seeder's turn starts or the start stands down (`parkNow`).
    const start = this.startSeederNow(cardId, lane, opts);
    const tracked = start.catch(() => undefined);
    this.seederStarting.set(cardId, tracked);
    void tracked.then(() => {
      if (this.seederStarting.get(cardId) === tracked) this.seederStarting.delete(cardId);
    });
    return start;
  }

  private async startSeederNow(
    cardId: string, lane: "check" | "tryit", { again, before }: { again: boolean; before?: () => Promise<void> },
  ): Promise<void> {
    const card = this.requireCard(cardId);
    // Read before the running seed replaces it: a run again names what the last one made.
    const lastMade = again ? card.seed?.made ?? [] : [];
    const startedAt = new Date().toISOString();
    const running: SeedRun = {
      state: "running", lane, reason: null, summary: null, made: [], where: null,
      rules: this.seederRules(card.projectId), startedAt, endedAt: null, changed: [],
    };
    this.seederStopped.delete(cardId);
    this.setSeed(cardId, running);
    this.setState(cardId, "working");
    this.deps.hub.emit({ type: "turn.started", cardId });
    const swept = (async () => {
      await before?.();
    })();
    const sweptQuietly = swept.catch(() => undefined);
    this.seederSwept.set(cardId, sweptQuietly);
    // Delete stops everything, and Park clears the seed: a run they caught before its turn stands down.
    const standsDown = () => this.gone(cardId) || this.db.getCard(cardId)?.worktreePath !== card.worktreePath ||
      this.db.getCard(cardId)?.seed?.startedAt !== startedAt;
    // An end with no turn settles the card itself; a turn's end is settled by its handler.
    const didntRun = async (reason: string) => {
      await this.endSeeder(cardId, { ...running, state: "didnt-finish", reason }, reason, true);
      this.settle(cardId);
    };
    let folder: string;
    try {
      await swept;
      if (standsDown()) return;
      folder = await this.deps.git.ensureDataFolder(card.worktreePath!);
    } catch (error) {
      if (standsDown()) return;
      return didntRun(`The seeder couldn't start: ${sentence((error as Error).message)}`);
    } finally {
      if (this.seederSwept.get(cardId) === sweptQuietly) this.seederSwept.delete(cardId);
    }
    if (standsDown()) return;
    // Stop was pressed before there was a turn to interrupt.
    if (this.seederStopped.delete(cardId)) return didntRun("The seeder was stopped.");
    // Try it's never waits for the plan's limit: Try it opens on the data as it is. Check's is held back by startTurn
    // as any hands-off turn.
    const hold = lane === "tryit" ? this.hold.standing() : null;
    if (hold) {
      return didntRun(`The seeder didn't run: the ${limitWords(hold.type)} holds. ` +
        (hold.resetsAt ? `It resets ${resetWhen(hold.resetsAt)}. Retry then.` : "Retry once it resets."));
    }
    // A paused card holds one turn. When it holds another already, the seeder can't wait as its paused turn, and a
    // seed left running would keep Try it's app from ever starting.
    if (this.requireCard(cardId).paused?.turn) {
      return didntRun("The seeder didn't run: the card was paused with another turn to carry on. Retry once you resume it.");
    }
    try {
      const role = this.deps.role(SEEDER);
      const session = this.db.getSessionFor(cardId, lane, SEEDER);
      const id = session?.id ?? randomUUID();
      if (!session) this.db.insertSession({ id, cardId, lane, role: SEEDER, kind: role.kind, label: "Test data" });
      this.addNote(cardId, lane, lane === "check"
        ? "The seeder is putting test data in the app, so the tester's How-to-verify checks start where they should. The " +
          "tester starts when it's done."
        : "The seeder is putting test data in the app, so the How-to-verify checks start where they should. The app starts " +
          "when it's done.");
      this.startTurn(cardId, id, this.seederMessage(this.requireCard(cardId), folder, lane, again, lastMade),
        this.turnOptions(SEEDER));
    } catch (error) {
      if (standsDown()) return;
      return didntRun(`The seeder couldn't start: ${sentence((error as Error).message)}`);
    }
  }

  /**
   * What the seeder is told: where the card is, the spec's goal and bullets, where the data lives, how the app runs,
   * what's shared, and on a run again what the last run made.
   */
  private seederMessage(card: CardRow, folder: string, lane: "check" | "tryit", again: boolean, lastMade: string[]): string {
    const spec = card.specPath && card.worktreePath ? readSpec(card.worktreePath, card.specPath).text : null;
    const what = whatYouGet(spec);
    const bullets = howToVerify(spec);
    const data = card.setup?.data ?? null;
    const shared = card.setup?.shared ?? [];
    const entries = appEntries(card);
    return [
      lane === "check"
        ? `The card "${card.title}" is in Check. The reviewer has read the branch; the tester checks the How-to-verify ` +
          "bullets in a browser on the app next, and then the person tries them in Try it. Put the app's data in the " +
          `state the spec's How-to-verify bullets start from, so they can start at once, then end with your report. ` +
          `The spec is at ${card.specPath}.`
        : `The card "${card.title}" enters Try it. Put the app's data in the state the spec's How-to-verify bullets start ` +
          `from, so the person can try them at once, then end with your report. The spec is at ${card.specPath}.`,
      "",
      "What the person gets, from the spec:",
      "",
      what?.trim() || "(The spec has no What you get.)",
      "",
      ...(bullets.length
        ? ["The How-to-verify bullets the data is for:", "", ...bullets.map((b, i) => `${i + 1}. ${b.markdown.split("\n").join("\n   ")}`)]
        : ["The spec has no How-to-verify bullets: make what What you get needs to be seen at work."]),
      "",
      data?.kind === "worktree"
        ? `Where the app keeps its data, as the worktree's setup reports it: ${data.where}, in this worktree.`
        : "The worktree's setup didn't say where the app keeps its data: find it, and keep it in the data folder.",
      `The data folder: ${folder}. Git ignores it. Anything the data points at (a repo, a folder, an upload) is a ` +
        "throwaway you make in there.",
      `This worktree: ${card.worktreePath}`,
      ...(card.port !== null
        ? [`The card's ports: ${portRange(card.port)}. Start anything only on these, and stop everything you started.`]
        : []),
      "",
      lane === "check"
        ? "The app isn't running. The hive starts it for the tester once you're done, from these commands; you may " +
          "start it briefly the same way, each with sh -c in its folder, to use its API:"
        : "The app isn't running. The hive starts it from these commands once you're done; you may start it briefly the " +
          "same way, each with sh -c in its folder, to use its API:",
      ...(entries.length
        ? entries.map((e) => `- ${e.what}: \`${e.command}\` in ${e.dir}${e.port !== null ? `, on port ${e.port}` : ""}` +
            `${e.url ? ` (${e.url})` : ""}`)
        : ["- (none)"]),
      ...(shared.length
        ? ["", "Shared with the person's checkout, as setup reports it. Don't touch any of it:", list(shared)]
        : []),
      ...(again
        ? [
            "",
            "This is another run. The data may already hold what the last run made, or what the person changed while " +
              "trying the app: bring it to the state the bullets start from, rather than make it all again.",
            ...(lastMade.length ? ["", "What the last run made:", list(lastMade)] : []),
          ]
        : []),
    ].join("\n");
  }

  /**
   * The seeder's turn has ended, however it ended (The seeder's turn, its end): its seed and its line, then the same
   * steps for every end. The lane is the session's: Check's run, before the tester, or Try it's.
   */
  private async onSeederEnded(cardId: string, session: SessionRow, outcome: TurnOutcome, stopped: boolean): Promise<void> {
    clearTimeout(this.setupTimers.get(session.id));
    this.setupTimers.delete(session.id);
    const timedOut = this.timedOut.delete(session.id);
    const card = this.requireCard(cardId);
    const lane: SeedRun["lane"] = session.lane === "check" ? "check" : "tryit";
    const base: SeedRun = card.seed ?? {
      state: "running", lane, reason: null, summary: null, made: [], where: null, rules: [], startedAt: null,
      endedAt: null, changed: [],
    };
    const fallbackWhere = card.setup?.data?.kind === "worktree" ? card.setup.data.where || null : null;
    const didnt = (reason: string, line = reason, more: Partial<SeedRun> = {}) =>
      this.endSeeder(cardId, { ...base, lane, state: "didnt-finish", reason, where: fallbackWhere, ...more }, line, true);
    // In Check nothing has opened: the card stops there, with Retry and Move on.
    const ANYWAY = lane === "tryit" ? " Try it opened anyway, on the data as it left it." : "";
    if (timedOut) return didnt("The seeder ran longer than 10 minutes and was stopped.");
    if (stopped || (outcome.kind === "ok" && outcome.interrupted)) return didnt("The seeder was stopped.");
    if (outcome.kind === "error") return didnt(outcome.line ?? `The seeder failed: ${sentence(outcome.message)}`);
    const report = parseSeederReport(outcome.report);
    if (!report) return didnt("The seeder didn't return a report.", `The seeder didn't return a report.${ANYWAY}`);
    if (report.status === "blocked") {
      const reason = `The seeder couldn't finish the test data: ${sentence(report.reason)}`;
      return didnt(reason, `${reason}${ANYWAY}`, { made: report.made, where: report.where || fallbackWhere });
    }
    const open = openStart(card.setup?.start ?? []);
    const url = open?.url ? openableUrl(open.url) : null;
    const line = lane === "check" ? "The test data is ready. The tester starts."
      : card.appStopped ? "The test data is ready. Start the app to try it."
      : `The test data is ready. The app is starting${url ? ` at ${url}` : ""}.`;
    return this.endSeeder(cardId, {
      ...base, lane, state: "ready", reason: null, summary: report.summary || null, made: report.made,
      where: report.where || fallbackWhere,
    }, line, false);
  }

  /**
   * The same steps for every end of the seeder, in the lane it ran in (`seed.lane`): the seed is written, the card's
   * ports swept from inside its worktree, any change `git status` shows noted, then the seeder's line, last, so a Retry
   * it offers is the lane's last line. In Try it the app starts unless you stopped it. In Check a line that didn't
   * finish offers Retry and Move on, the round not landed, and a ready seed starts the tester, the card working
   * (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md). The caller's turn end settles the card.
   */
  private async endSeeder(cardId: string, seed: SeedRun, line: string, error: boolean): Promise<void> {
    if (this.gone(cardId)) return;
    const ended: SeedRun = { ...seed, endedAt: new Date().toISOString() };
    this.setSeed(cardId, ended);
    const card = this.requireCard(cardId);
    const lane = seed.lane;
    if (card.lane !== lane) return;
    await this.stopCardServers(cardId, lane);
    if (this.gone(cardId)) return;
    if (card.worktreePath) {
      try {
        const changed = await this.deps.git.worktreeStatus(card.worktreePath);
        if (changed.length && lane === "check") {
          // A trip back to Build ends with a checkpoint of everything, so these would land with the card's work: the
          // developer's message on the next entry to Build lists them, to undo first.
          if (this.gone(cardId)) return;
          this.setSeed(cardId, { ...ended, changed });
          this.addNote(cardId, "check",
            `The seeder left changes outside its data folder: ${some(changed)}. A trip back to Build would commit them ` +
              "with the card's work, so they need undoing: the developer is told.");
        } else if (changed.length) {
          this.addNote(cardId, "tryit",
            `The worktree has uncommitted changes after the seeder: ${some(changed)}. They won't land: Land on main ` +
              "refuses while they're there, and offers to discard them.");
        }
      } catch (e) {
        this.log(`Reading the worktree status of card ${cardId} failed: ${String(e)}`);
      }
    }
    if (this.gone(cardId)) return;
    if (lane === "check") {
      if (error) {
        this.addError(cardId, "check", line, ["retry", "move-on"]);
        return;
      }
      const run = this.requireCard(cardId).checkRun;
      if (run) this.db.updateCard(cardId, { checkRun: { ...run, seeded: true } });
      this.emitCheck(cardId);
      this.addNote(cardId, "check", line);
      void this.handOff(cardId, () => this.startTester(cardId));
      return;
    }
    if (error) this.addError(cardId, "tryit", line, ["retry"]);
    else this.addNote(cardId, "tryit", line);
    await this.startApp(cardId, { once: true }).catch((e: unknown) => this.log(`Starting the app of card ${cardId} failed: ${String(e)}`));
  }

  /**
   * The seeder couldn't carry on after a wait, a pause or a restart, because its turn wouldn't start: it ends as a
   * failed turn, so its seed doesn't stay running and its line offers Retry (and Move on in Check).
   */
  private async seederCouldntGoOn(cardId: string, session: SessionRow, line: string): Promise<void> {
    await this.onSeederEnded(cardId, session, { kind: "error", message: line, line }, false);
  }

  /**
   * Retry after Try it's seeder didn't finish, and Prepare test data again: the app stops, and the seeder runs again in
   * its session. The app starts at its end. The seed is marked running before the app is cleared, in the same tick as
   * the press, so a second press, Send back and Accept are refused while the app stops, as while the seeder runs.
   */
  private seedAgain(cardId: string): Promise<void> {
    return this.startSeeder(cardId, "tryit", {
      again: true,
      before: async () => {
        await this.apps.clear(cardId);
        this.emitApps(cardId);
      },
    });
  }

  /**
   * Prepare test data again (POST /api/cards/:id/seed), on any Try it visit: `seederPlan` again, so a setup made good by
   * Prepare it again now seeds, and a plan that still isn't `run` only stores its new reason.
   */
  async prepareTestData(cardId: string): Promise<void> {
    const card = this.requireCard(cardId);
    if (card.lane !== "tryit") throw new HttpError(409, "Test data is prepared only in Try it.");
    this.refuseWhileMoving(cardId);
    this.refuseWhileWaiting(card);
    if (card.seed?.state === "running") throw new HttpError(409, "The seeder is preparing the test data already.");
    if (this.anyTurnRunning(cardId)) throw new HttpError(409, "Wait for the running turn to finish.");
    if (card.setup?.status === "running") {
      throw new HttpError(409, "The worktree is being prepared. Prepare test data again once it's done.");
    }
    const project = this.db.getProject(card.projectId)!;
    const plan = seederPlan({ setup: card.setup, projectName: project.name });
    if (plan.kind !== "run") {
      this.setSeed(cardId, {
        state: "none", lane: "tryit", reason: plan.reason, summary: null, made: [], where: null, rules: [], startedAt: null,
        endedAt: new Date().toISOString(), changed: [],
      });
      if (plan.note) this.addNote(cardId, "tryit", plan.note);
      return;
    }
    await this.seedAgain(cardId);
  }

  /** While the seeder prepares the test data, the app waits for it. */
  private refuseWhileSeeding(card: CardRow, message: string): void {
    if (card.lane === "tryit" && card.seed?.state === "running") throw new HttpError(409, message);
  }

  // ---------- the card's app in Try it ----------

  /**
   * Starts whatever of the card's app isn't running, after sweeping the ports it's about to use, so a copy you
   * started by hand, or a leftover, can't pass for it (docs/specs/2026-11-27-try-it-runs-the-app.md).
   */
  private async startApp(cardId: string, { once }: { once: boolean }): Promise<void> {
    if (this.gone(cardId)) return;
    const card = this.requireCard(cardId);
    // A paused card runs no app: Resume starts it (docs/specs/2026-12-04-pause-a-card.md, Pause).
    if (card.paused) return;
    if (card.lane !== "tryit" || card.setup?.status !== "done" || !card.worktreePath) return;
    // The app starts after the seeder, so Resume, a setup's end or a restart can't start it mid-seed
    // (docs/specs/2026-12-03-test-data-for-try-it.md).
    if (card.seed?.state === "running") return;
    const entries = appEntries(card);
    const live = new Set(this.apps.livePorts(cardId));
    const sweep = entries.filter((e) => !e.refused && e.port !== null && !live.has(e.port)).map((e) => e.port!);
    if (sweep.length) {
      try {
        await this.ports.stopListeners(sweep, card.worktreePath);
      } catch (error) {
        this.log(`Clearing the ports of card ${cardId} failed: ${String(error)}`);
      }
    }
    // It moved on, or you pressed Stop or Pause, while the ports were cleared.
    if (this.gone(cardId)) return;
    const now = this.requireCard(cardId);
    if (now.lane !== "tryit" || now.appStopped || now.paused || now.seed?.state === "running") return;
    this.apps.start(cardId, entries, card.worktreePath, (kind) => this.appChanged(cardId, kind));
    if (!once) return;
    // The run-once, after the servers are up (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md).
    const entry = onceEntry(now);
    if (entry) {
      await this.apps.runOnce(cardId, entry, card.worktreePath, (kind) => this.onceChanged(cardId, kind), { afterServers: true });
    } else if (now.onceActive) {
      this.db.updateCard(cardId, { onceActive: false });
    }
  }

  /**
   * The run-once changed. While the card is in Try it, it remembers whether the run-once waits or runs, so a hive
   * restart runs again what the exit cut off. A run that starts puts every other run-once of the project in Try it
   * out of date: the phone holds one build.
   */
  private onceChanged(cardId: string, kind: OnceChange): void {
    if (kind === "output") return this.appChanged(cardId, "output");
    const card = this.db.getCard(cardId);
    if (!card) return;
    // Pause stops the run-once as the hive's exit does: it keeps whether it waited or ran, so Resume runs it again
    // (docs/specs/2026-12-04-pause-a-card.md, Pause).
    if (card.lane === "tryit" && !card.paused) {
      const state = this.apps.onceStatus(cardId)?.state;
      const active = state === "waiting" || state === "running";
      if (card.onceActive !== active) this.db.updateCard(cardId, { onceActive: active });
    }
    if (kind === "started") {
      for (const other of this.db.listCards()) {
        if (other.id === cardId || other.projectId !== card.projectId || other.lane !== "tryit") continue;
        if (this.apps.markOutOfDate(other.id)) this.emitApps(other.id);
      }
    }
    this.appChanged(cardId, "state");
  }

  /** A change of state goes to the page at once; output at most once a second. */
  private appChanged(cardId: string, kind: "state" | "output"): void {
    if (kind === "output") {
      if (this.appTimers.has(cardId)) return;
      const timer = setTimeout(() => {
        this.appTimers.delete(cardId);
        this.emitApps(cardId);
      }, 1000);
      timer.unref?.();
      this.appTimers.set(cardId, timer);
      return;
    }
    clearTimeout(this.appTimers.get(cardId));
    this.appTimers.delete(cardId);
    this.emitApps(cardId);
  }

  private emitApps(cardId: string): void {
    try {
      const card = this.db.getCard(cardId);
      if (!card) return;
      const apps = card.lane === "tryit" ? this.apps.status(cardId) : [];
      const once = card.lane === "tryit" ? this.apps.onceStatus(cardId) : null;
      this.deps.hub.emit({ type: "app.updated", cardId, apps, appStopped: card.appStopped, once });
    } catch (error) {
      this.log(`Sending the app status of card ${cardId} failed: ${String(error)}`);
    }
  }

  private requireAppLane(cardId: string, needsSetup: boolean): CardRow {
    const card = this.requireCard(cardId);
    if (card.lane !== "tryit") throw new HttpError(409, "The card's app runs only in Try it.");
    if (needsSetup && card.setup?.status !== "done") throw new HttpError(409, "Prepare the worktree first.");
    return card;
  }

  /** Start: whatever server isn't running, and your Stop is forgotten. It never runs the run-once. */
  async appStart(cardId: string): Promise<void> {
    this.refuseWhilePaused(this.requireCard(cardId));
    this.refuseWhileSeeding(this.requireAppLane(cardId, true), APP_AFTER_SEEDER);
    this.refuseWhileMoving(cardId);
    this.db.updateCard(cardId, { appStopped: false });
    await this.startApp(cardId, { once: false });
  }

  /**
   * Stop: every server, and remembered, so a hive restart or a finished setup leaves them stopped. A run-once still
   * waiting for them is dropped; a running one is left alone.
   */
  async appStop(cardId: string): Promise<void> {
    this.requireAppLane(cardId, false);
    this.db.updateCard(cardId, { appStopped: true }); // before the wait: a Start meanwhile must win
    await this.apps.stop(cardId);
    this.emitApps(cardId);
  }

  /** Restart: the servers. A run-once waiting for them keeps waiting. */
  async appRestart(cardId: string): Promise<void> {
    this.refuseWhilePaused(this.requireCard(cardId));
    this.refuseWhileSeeding(this.requireAppLane(cardId, true), APP_AFTER_SEEDER);
    this.refuseWhileMoving(cardId);
    this.db.updateCard(cardId, { appStopped: false });
    await this.apps.stop(cardId, { restarting: true });
    await this.startApp(cardId, { once: false });
  }

  /**
   * Sets or clears one How to verify tick, so two tabs never overwrite each other's other ticks. It goes to other tabs
   * in `ticks.updated`, never `card.updated`, so ticking never reloads Home.
   */
  setTick(cardId: string, body: unknown): void {
    const card = this.requireCard(cardId);
    if (card.lane !== "tryit") throw new HttpError(409, "Ticks are kept only while the card is in Try it.");
    const { bullet, mark } = (body ?? {}) as { bullet?: unknown; mark?: unknown };
    if (typeof bullet !== "string" || bullet.trim() === "") throw new HttpError(400, "Say which bullet to tick.");
    if (bullet.length > 2000) throw new HttpError(400, "A bullet to tick can be at most 2,000 characters.");
    if (mark !== null && mark !== "pass" && mark !== "fail") throw new HttpError(400, "A tick is pass, fail or null.");
    // Entries, never property writes, so a bullet named like an object's own keys is stored as text too.
    const entries = Object.entries(card.ticks).filter(([key]) => key !== bullet);
    if (mark !== null) {
      if (entries.length >= MAX_TICKS) throw new HttpError(400, `A card keeps at most ${MAX_TICKS} ticks.`);
      entries.push([bullet, mark]);
    }
    const ticks = Object.fromEntries(entries) as Record<string, TickMark>;
    this.db.updateCard(cardId, { ticks });
    this.deps.hub.emit({ type: "ticks.updated", cardId, ticks });
  }

  /** Run, or Run again: the run-once at once, ending a running one first. It doesn't wait for the servers. */
  async onceRun(cardId: string): Promise<void> {
    this.refuseWhilePaused(this.requireCard(cardId));
    const card = this.requireAppLane(cardId, true);
    this.refuseWhileMoving(cardId);
    this.refuseWhileSeeding(card, SEEDER_WORKS);
    const entry = onceEntry(card);
    if (!entry) throw new HttpError(409, "This card has no command that runs once.");
    await this.apps.runOnce(cardId, entry, card.worktreePath!, (kind) => this.onceChanged(cardId, kind), { afterServers: false });
  }

  /** Stop: the run-once, as Stop ends a server. The servers are left alone. */
  async onceStop(cardId: string): Promise<void> {
    this.requireAppLane(cardId, true);
    await this.apps.stopOnce(cardId);
  }

  // ---------- Try it ----------

  /**
   * Send back (docs/specs/2026-11-28-try-it-send-back.md). Without a lane, the spec keeper reads your words and code
   * picks Build or Spec from its reading; with one, the card goes there at once. It always carries words: the keeper's
   * questions are answered in Check, so no answer waits here (docs/specs/2026-11-28-keeper-questions-in-check.md).
   */
  async feedback(cardId: string, body: FeedbackBody): Promise<CardSummary> {
    const typed = typeof body?.text === "string" ? body.text.trim() : "";
    const lane = body?.lane;
    if (lane !== undefined && lane !== "build" && lane !== "spec") throw new HttpError(400, "Send back goes to Build or Spec.");
    const card = this.requireCard(cardId);
    this.refuseWhileWaiting(card);
    if (!laneAfter(card.lane, "feedback")) throw new HttpError(409, "Only a card in Try it can be sent back with feedback.");
    this.refuseWhileMoving(cardId);
    this.refuseWhileSeeding(card, SEEDER_WORKS);
    // Also Back to Build and Back to Spec from Try it, which come here: a done step's line may be going in.
    if (this.anyTurnRunning(cardId) || this.handingOff.has(cardId)) throw new HttpError(409, "Wait for the running turn to finish.");
    this.refuseWhileKeeperAsks(cardId);
    // A lane after a failed pick sends the words that pick was reading.
    const text = typed || (lane ? card.sendBack?.text ?? "" : "");
    if (!text) throw new HttpError(400, "Write what's wrong first.");
    // `/hive:accept` is one of the actions beside Send back, never feedback.
    const hiveWord = hiveWordRefusal(text);
    if (hiveWord) throw new HttpError(400, hiveWord);
    // Words with images alone are feedback too; their images are the card's from here on.
    this.claimImages(cardId, text);
    if (lane) return this.sendBackTo(cardId, lane, text, null);
    return this.startSendBack(cardId, text);
  }

  /** The pick: a keeper turn that reads your words and edits nothing. The card stays in Try it until it ends. */
  private startSendBack(cardId: string, text: string): CardSummary {
    const card = this.requireCard(cardId);
    const judging: KeeperJudging = { kind: "send-back", issueIds: [] };
    this.db.updateCard(cardId, { sendBack: { text }, judging });
    this.emitCard(cardId);
    const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!);
    let built = false;
    try {
      if (!writer) throw new Error("This card has no spec writer to read your feedback.");
      const role = this.deps.role(FEEDBACK_READER); // a broken role file fails here, before the turn
      const message = [
        role.instructions,
        "",
        ...this.riderLines(card.projectId, FEEDBACK_READER),
        "The person tried the card's build in Try it and pressed Send back with this feedback:",
        "",
        text,
        "",
        `The spec is ${card.specPath}. Read it, and the code where a point needs it, then end with your report.`,
      ].join("\n");
      built = true;
      this.addNote(cardId, "tryit", "The spec keeper is reading your feedback.");
      this.startTurn(cardId, writer.id, message, this.keeperOptions(judging));
    } catch (error) {
      if (writer) this.db.updateSession(writer.id, { turnRunning: false, ...(built ? {} : { lastMessage: null }) });
      this.setState(cardId, "needs-you");
      this.keeperFailed(cardId, `The spec keeper couldn't read your feedback: ${sentence((error as Error).message)}`);
    }
    return this.summary(cardId);
  }

  /** The pick's report: code picks the lane from its points, and the card goes there without asking. */
  private async onSendBackEnded(cardId: string, raw: unknown): Promise<void> {
    const report = parseSendBackReport(raw);
    if (!report) return this.keeperFailed(cardId, "The spec keeper didn't say where your feedback goes.");
    if (report.status === "blocked") return this.keeperFailed(cardId, `The spec keeper couldn't read your feedback: ${report.reason}`);
    const text = this.requireCard(cardId).sendBack?.text ?? "";
    try {
      await this.sendBackTo(cardId, laneAfterSendBack(report.points), text, { reason: report.reason, points: report.points });
    } catch (error) {
      if (!this.gone(cardId)) this.keeperFailed(cardId, `Your feedback couldn't be sent on: ${sentence((error as Error).message)}`);
    }
  }

  /**
   * Edit: your stored Send back words go back to the box, and the failed pick with them, so Accept is open again. The
   * page keeps the words; this only clears them on the card.
   */
  editSendBack(cardId: string): CardSummary {
    const card = this.requireCard(cardId);
    this.refuseWhileWaiting(card);
    if (card.lane !== "tryit") throw new HttpError(409, "Only a card in Try it has feedback to edit.");
    if (this.anyTurnRunning(cardId)) throw new HttpError(409, "Wait for the spec keeper to finish reading.");
    // Without stored words there's nothing to edit, and the note below would bury another failed turn's Retry.
    if (!card.sendBack) throw new HttpError(409, "There is no sent feedback to edit.");
    this.db.updateCard(cardId, { sendBack: null, ...(card.judging?.kind === "send-back" ? { judging: null } : {}) });
    // A line after the failed pick's error, so its Retry and Back buttons, which would send nothing now, go with it.
    this.addNote(cardId, "tryit", "Your feedback is back in the box.");
    this.emitCard(cardId);
    return this.summary(cardId);
  }

  /** Your feedback goes to Build, as Send to Build used to, or to Spec, where it opens an amendment. */
  private async sendBackTo(
    cardId: string, to: "build" | "spec", text: string, reading: SendBackReading | null,
  ): Promise<CardSummary> {
    if (to === "spec") return this.amend(cardId, text, reading);
    return this.oneMoveAtATime(cardId, async () => {
      await this.apps.clear(cardId);
      const developer = this.db.getSessionFor(cardId, "build", LANE_ROLE.build!);
      this.db.transaction(() => {
        this.db.updateCard(cardId, {
          lane: "build", build: null, check: null, feedback: text, appStopped: false, shipAfterCheck: false,
          keeperFixes: null, sendBack: null, judging: null,
        });
        if (developer) this.db.updateSession(developer.id, { lastMessage: null });
        this.db.addEvent(cardId, "feedback", { text, reading }, randomUUID());
      });
      if (reading) this.addNote(cardId, "build", readingNote(reading.reason, reading.points));
      this.emitCard(cardId);
      void this.startDeveloper(cardId)
        .catch((error: unknown) => this.log(`Starting the developer of card ${cardId} failed: ${String(error)}`));
      return this.summary(cardId);
    });
  }

  // ---------- amendments (docs/specs/2026-11-28-try-it-send-back.md) ----------

  /** The amendment the card carries, from Send back until it's next in Try it. */
  private openAmendment(card: CardRow): AmendmentRow | null {
    return card.amendment ? this.db.getAmendment(card.amendment) ?? null : null;
  }

  /**
   * Into Spec with an amendment: Back to Spec's way in, except that your words wait for the developer. The spec writer
   * then makes the amendment in a turn that ends with a report.
   */
  private async amend(cardId: string, text: string, reading: SendBackReading | null): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    if (!card.specPath || !card.worktreePath) throw new HttpError(409, "This card has no spec to amend.");
    const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!);
    if (!writer) throw new HttpError(409, "This card has no spec writer to amend its spec.");
    return this.oneMoveAtATime(cardId, async () => {
      await this.apps.clear(cardId);
      await this.stopCardServers(cardId, "tryit");
      let base: string;
      try {
        base = await this.deps.git.headCommit(card.worktreePath!);
      } catch (error) {
        throw new HttpError(409, `The card's branch couldn't be read: ${(error as Error).message}`);
      }
      const issues = this.db.issuesFor(cardId);
      const unsettled: IssueStatus[] = ["open", "judged", "severe", "waiting"];
      const settled = issues.filter((i) => unsettled.includes(i.status));
      const id = randomUUID();
      let amendment!: AmendmentRow;
      this.db.transaction(() => {
        this.db.setIssueStatus(settled.map((i) => i.id), "settled");
        amendment = this.db.insertAmendment({ id, cardId, words: text, points: reading?.points ?? [], base });
        this.db.updateCard(cardId, {
          lane: "spec", reviewedSpecHash: null, reviewApplying: false, signoffAfterReview: false, judging: null,
          sendBack: null, amendment: id, feedback: text || null, keeperFixes: null, appStopped: false, shipAfterCheck: false,
        });
        this.db.addEvent(cardId, "feedback", { text, amendment: id, reading }, randomUUID());
      });
      this.emitIssues(cardId);
      this.emitCard(cardId);
      this.watchSpec(cardId);
      this.addNote(cardId, "spec", `Amendment ${amendment.n}, from your Try it feedback: ${imagesAsWords(text)}`);
      if (reading) this.addNote(cardId, "spec", readingNote(reading.reason, reading.points));
      this.startAmendment(cardId, amendment, { kind: "tryit", settled });
      return this.summary(cardId);
    });
  }

  /** The spec writer's amendment turn: its message, and a report that says what changed and whether to review. */
  private startAmendment(
    cardId: string, amendment: AmendmentRow,
    cause:
      | { kind: "tryit"; settled: SpecIssue[] }
      /**
       * `wait`: the planner's report was a wait, not a block (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md).
       * `opening`: the turn's own words for why the amendment couldn't go on, in place of "the … stopped", as your Back
       * to Spec on a step's question gives them (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md).
       */
      | { kind: "stopped"; from: Lane; reason: string; settled: SpecIssue[]; wait?: true; opening?: string[] },
  ): void {
    const card = this.requireCard(cardId);
    const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!)!;
    this.db.updateAmendment(amendment.id, { step: "amending" });
    let built = false;
    try {
      const role = this.deps.role(SPEC_AMENDER); // a broken role file fails here, before the turn
      const point = (p: SendBackPoint) => `- ${p.kind}: ${p.what} (${p.why})`;
      const opening = cause.kind === "tryit"
        ? [
            `This is Amendment ${amendment.n} to the signed-off spec at ${card.specPath}. The person tried the build in ` +
              "Try it and sent it back with this feedback:",
            "",
            amendment.words,
            ...(amendment.points.length
              ? ["", "The spec keeper read it as:", ...amendment.points.map(point), "",
                "Change the spec for the `spec` points only. The `bug` points go to the developer as they are."]
              : []),
          ]
        : cause.wait
        ? [
            `Amendment ${amendment.n} to the spec at ${card.specPath} couldn't go on: the planner found that the spec ` +
              "builds on code that isn't in this card's worktree. What it reported:",
            "",
            cause.reason,
            "",
            `${WAIT_ASK} The amendment began with this feedback from Try it: ${amendment.words}`,
          ]
        : cause.opening
        ? cause.opening
        : [
            `Amendment ${amendment.n} to the spec at ${card.specPath} couldn't go on: the ` +
              `${cause.from === "plan" ? "planner" : cause.from === "build" ? "developer" : "spec keeper"} stopped. ` +
              "What it reported:",
            "",
            cause.reason,
            "",
            "The person sent the card back to Spec. Change the spec so the amendment can go on. The amendment began with " +
              `this feedback from Try it: ${amendment.words}`,
          ];
      const message = [
        role.instructions,
        "",
        ...this.riderLines(card.projectId, SPEC_AMENDER),
        ...opening,
        ...(cause.settled.length
          ? ["", "These spec issues were still open on the card. They're closed now; settle in the spec what needs it:",
            issueList(cause.settled)]
          : []),
        "",
        `Today is ${(this.deps.today ?? localDate)()}, for the Amendments line.`,
        "",
        "End with your report.",
      ].join("\n");
      built = true;
      this.startTurn(cardId, writer.id, message, this.amendmentOptions());
    } catch (error) {
      this.db.updateSession(writer.id, { turnRunning: false, ...(built ? {} : { lastMessage: null }) });
      this.setState(cardId, "needs-you");
      this.addError(cardId, "spec", `The amendment couldn't start: ${sentence((error as Error).message)}`, ["retry"]);
    }
  }

  /** The spec writer's options for an amendment turn: its own, plus the amendment report. */
  private amendmentOptions(): TurnOptions {
    return {
      ...this.turnOptions(LANE_ROLE.spec!), outputFormat: ROLE_TURNS[SPEC_AMENDER]!.report, ...this.effortOf(SPEC_AMENDER),
    };
  }

  /**
   * A riding role's own effort, as turn options: nothing when its file sets none. A file that can't be read sets none
   * either, since a first turn already refuses it for its text, and a turn run again needs only its stored message.
   */
  private effortOf(roleName: string): Pick<TurnOptions, "effort"> {
    try {
      const effort = this.deps.role(roleName).effort;
      return effort ? { effort } : {};
    } catch {
      return {};
    }
  }

  /** The card is in Spec and its amendment's turn is the spec writer's current one, or failed and waits for Retry. */
  private amending(card: CardRow): AmendmentRow | null {
    const amendment = card.lane === "spec" ? this.openAmendment(card) : null;
    return amendment?.step === "amending" ? amendment : null;
  }

  /**
   * The amendment turn ended. Its report says what changed and whether to review; plain code then decides: a review
   * the writer skipped counts for the text it vouched for, you who took over sign off yourself, otherwise the blind
   * review runs or the amendment signs off on its own.
   */
  private async onAmendmentEnded(cardId: string, outcome: TurnOutcome, stopped: boolean, withdrew: boolean): Promise<void> {
    const amendment = this.openAmendment(this.requireCard(cardId))!;
    const fail = (message: string) => this.addError(cardId, "spec", message, ["retry"]);
    if (stopped || withdrew || (outcome.kind === "ok" && outcome.interrupted)) {
      return fail("The amendment was stopped. Retry carries on with it.");
    }
    if (outcome.kind === "error") return fail(outcome.line ?? `The amendment failed: ${outcome.message}`);
    const report = parseAmendmentReport(outcome.report);
    if (!report) {
      // A turn you started in the chat after the amendment's own turn failed has no report: that's your Spec visit now.
      if (amendment.takenOver) {
        this.db.updateAmendment(amendment.id, { step: "spec" });
        return;
      }
      return fail("The spec writer didn't report on the amendment. Retry asks it again.");
    }
    if (report.status === "blocked") return fail(`The spec writer couldn't make the amendment: ${report.reason}`);
    const card = this.requireCard(cardId);
    // An amendment that leaves the result unreadable doesn't go on to its review or sign-off.
    const unread = this.resultUnread(card);
    if (unread) return fail(unread);
    const { hash } = readSpec(card.worktreePath!, card.specPath!);
    this.db.updateAmendment(amendment.id, {
      step: "spec", summary: report.summary, review: report.review, reason: report.reason,
      skippedHash: report.review ? null : hash,
    });
    this.addNote(cardId, "spec", `Amendment ${amendment.n}: ${sentence(report.summary)} ` +
      (report.review ? `It goes to the blind review: ${sentence(report.reason)}` : `No review needed: ${sentence(report.reason)}`));
    // The spec writer ended this turn waiting for your reply: it takes the amendment over, as writing in its chat does
    // (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md, The hive's own sign-off).
    const writerWaits = !amendment.takenOver && card.turnStatus?.status === "waiting";
    if (writerWaits) this.db.updateAmendment(amendment.id, { takenOver: true });
    this.emitCard(cardId);
    this.refreshSpec(cardId);
    if (amendment.takenOver || writerWaits) {
      this.addNote(cardId, "spec", writerWaits
        ? "The spec writer is waiting for your reply, so Sign off is yours for this amendment."
        : "You wrote in the chat, so Sign off is yours for this amendment.");
      return;
    }
    if (!report.review) return this.autoSignoff(cardId);
    let diff: string;
    try {
      diff = await this.deps.git.diffFile(card.worktreePath!, amendment.base, card.specPath!);
      this.review(cardId, diff);
    } catch (error) {
      this.addError(cardId, "spec", `The blind review couldn't start: ${sentence((error as Error).message)}`, ["review"]);
    }
  }

  /** Drops the card's ready or waiting, for a talk turn that failed or stopped: the card waits on its error line now. */
  private clearTurnStatus(cardId: string): void {
    if (!this.db.getCard(cardId)?.turnStatus) return;
    this.db.updateCard(cardId, { turnStatus: null });
    this.emitCard(cardId);
  }

  /**
   * A spec writer turn ended `waiting`: the hive doesn't sign the card off by itself while its writer waits on you
   * (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md, The hive's own sign-off). A Review & sign off request
   * ends, as a question ends it, and an open amendment you haven't taken over is taken over, as writing in its chat
   * does. Runs before the turn's handler, so neither signs off. The amendment's own turn is left to onAmendmentEnded,
   * which takes it over only once its report arrived: a missing or blocked report still fails with Retry.
   */
  private waitingEndsSignoff(cardId: string): void {
    const card = this.requireCard(cardId);
    if (card.lane !== "spec" || card.turnStatus?.status !== "waiting") return;
    const amendment = this.openAmendment(card);
    const ownAmendment = !!amendment && !amendment.takenOver && !amendment.signedOff && amendment.step !== "amending";
    if (!card.signoffAfterReview && !ownAmendment) return;
    if (card.signoffAfterReview) this.db.updateCard(cardId, { signoffAfterReview: false, signoffAfterAnswers: false });
    if (ownAmendment) this.db.updateAmendment(amendment.id, { takenOver: true });
    this.addNote(cardId, "spec", "The spec writer is waiting for your reply, so Sign off is yours.");
    this.refreshSpec(cardId);
  }

  /**
   * The review is fresh. A Review & sign off request signs off now, and autoSignoff clears it when the sign-off settles
   * (docs/specs/2026-11-29-review-sign-off.md). Otherwise, during an open amendment, it signs off on its own unless you
   * took over. Says whether a sign-off started. Either one is a hand-off, so the turn-end handler that called this
   * doesn't settle the card ● needs you while the spec commits (docs/specs/2026-11-29-card-popping-in-and-out-of-for-you.md).
   */
  private afterReviewFresh(cardId: string): boolean {
    const card = this.requireCard(cardId);
    if (card.lane === "spec" && card.signoffAfterReview) {
      void this.handOff(cardId, () => this.autoSignoff(cardId));
      return true;
    }
    if (this.signoffIsYours(card)) return false;
    void this.handOff(cardId, () => this.autoSignoff(cardId));
    return true;
  }

  /**
   * Whether Sign off is yours: false only for a card in Spec with an open amendment you haven't taken over and that
   * hasn't signed off, since that one signs off on its own once its review is fresh. The "asked you" note, the Send &
   * sign off offer and afterReviewFresh's amendment rule all read it
   * (docs/specs/2026-11-29-send-sign-off-on-the-review-s-questions.md).
   */
  private signoffIsYours(card: CardRow): boolean {
    const amendment = card.lane === "spec" ? this.openAmendment(card) : null;
    return !amendment || amendment.takenOver || !!amendment.signedOff;
  }

  /**
   * Sign off on the amendment's behalf, or for a Review & sign off request. A sign-off that fails leaves the card in
   * Spec for you to press Sign off, and ends the request, so nothing retries by itself; a successful one ends it in
   * its move.
   */
  private async autoSignoff(cardId: string): Promise<void> {
    // A spec change that takes a yes away comes to you: the card doesn't sign off by itself, and Sign off is yours
    // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, The result, in the brief and the spec).
    const before = this.requireCard(cardId);
    if (before.specPath && before.worktreePath) {
      const { text } = readSpec(before.worktreePath, before.specPath);
      const parsed = resultOf(text);
      const asks = "error" in parsed ? [] : stepAsks(before.result, parsed);
      if (asks.length > 0) {
        const amendment = this.openAmendment(before);
        if (amendment && !amendment.takenOver) this.db.updateAmendment(amendment.id, { takenOver: true });
        this.db.updateCard(cardId, { signoffAfterReview: false, signoffAfterAnswers: false });
        const named = (dropped: boolean) => asks.filter((a) => (a.kind === "yes-dropped") === dropped)
          .map((a) => `“${a.step.name}”`).join(" and ");
        const [yes, inBuild] = [named(true), named(false)];
        const changes = [yes && `no longer waits for your yes on ${yes}`, inBuild && `now runs ${inBuild} in Build`]
          .filter(Boolean).join(" and ");
        this.addNote(cardId, "spec", `The spec ${changes}, so Sign off is yours. Read the change before you sign off.`);
        this.refreshSpec(cardId);
        this.emitCard(cardId);
        return;
      }
      // A difference from the brief you didn't settle, or no list that reads, keeps Review & sign off and Send & sign
      // off from signing off by themselves; an amendment's own sign-off doesn't read the list, and nor does Sign off
      // (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md, The gate).
      const open = this.openAmendment(before) ? 0 : openDifferences(text);
      if (open !== 0) {
        this.db.updateCard(cardId, { signoffAfterReview: false, signoffAfterAnswers: false });
        this.addNote(cardId, "spec", typeof open === "number"
          ? `The spec differs from the brief on ${open === 1 ? "1 point" : `${open} points`} you didn't settle, so Sign ` +
            "off is yours."
          : `The spec doesn't list its differences from the brief, so Sign off is yours. ${open.error} Read the spec, ` +
            "then press Sign off.");
        this.refreshSpec(cardId);
        this.emitCard(cardId);
        return;
      }
    }
    try {
      await this.signoff(cardId, { auto: true });
    } catch (error) {
      if (this.gone(cardId)) return;
      this.db.updateCard(cardId, { signoffAfterReview: false });
      const reason = sentence((error as Error).message);
      const n = this.openAmendment(this.requireCard(cardId))?.n;
      this.addError(cardId, "spec", n !== undefined
        ? `Amendment ${n} couldn't sign off on its own: ${reason} Press Sign off.`
        : `The card couldn't sign off by itself: ${reason} Press Sign off.`, []);
      this.refreshSpec(cardId);
    }
  }

  /**
   * The Review button, and Review & sign off with `signoff`: during an amendment, the blind reviewer is told what the
   * amendment changed.
   */
  async reviewFromPage(cardId: string, body: ReviewBody = {}): Promise<void> {
    if (body?.signoff !== undefined && typeof body.signoff !== "boolean") {
      throw new HttpError(400, "signoff must be true or false.");
    }
    const opts = { signoff: body?.signoff === true };
    const card = this.requireCard(cardId);
    this.refuseWhilePaused(card);
    const amendment = card.lane === "spec" ? this.openAmendment(card) : null;
    if (!amendment || !card.worktreePath || !card.specPath) return this.review(cardId, undefined, opts);
    let diff: string;
    try {
      diff = await this.deps.git.diffFile(card.worktreePath, amendment.base, card.specPath);
    } catch (error) {
      throw new HttpError(409, `The amendment's changes couldn't be read: ${(error as Error).message}`);
    }
    this.review(cardId, diff, opts);
  }

  /**
   * You accept the card: it goes on to Ship. With `land`, Accept & land on main: Land on main's checks run first, inside
   * the move, so a refusal leaves the card in Try it with its app running, and the card then starts or queues its
   * landing as it enters Ship. The move's lock keeps Send back, Park, Delete and a second press out while git runs, so
   * it needs no `pressing` mark (docs/changelog/2026-12-10-upstream-through-013e445.md). With `discard`, Home's Discard
   * them and land, the worktree's uncommitted work is thrown away once the checks pass and the app has stopped, so what
   * the app writes as it stops goes too, and a refusal still leaves everything as it was.
   */
  async accept(cardId: string, body: AcceptBody = {}): Promise<CardSummary> {
    if (body?.land !== undefined && typeof body.land !== "boolean") throw new HttpError(400, "land must be true or false.");
    if (body?.discard !== undefined && typeof body.discard !== "boolean") {
      throw new HttpError(400, "discard must be true or false.");
    }
    const land = body?.land === true;
    const discard = body?.discard === true;
    if (discard && !land) throw new HttpError(400, "discard comes only with land.");
    const card = this.requireCard(cardId);
    const to = laneAfter(card.lane, "accept");
    if (!to) throw new HttpError(409, "Only a card in Try it can be accepted.");
    this.refuseWhileSeeding(card, SEEDER_WORKS);
    // A done step's line going into the repo is a hand-off: the card mustn't move, or land, under it.
    if (this.anyTurnRunning(cardId) || this.handingOff.has(cardId)) throw new HttpError(409, "Wait for the running turn to finish.");
    this.refuseWhileWaiting(card);
    if (card.sendBack) throw new HttpError(409, "Send your feedback, or edit it away first.");
    this.refuseWhileKeeperAsks(cardId);
    const worktree = card.worktreePath;
    if (land) {
      if (!worktree || !card.branch) throw new HttpError(409, "Only a card with a worktree can land on main.");
      this.refuseLandingOwed(card, body.owed);
      this.refuseLandingUntested(card, body.untested);
    }
    return this.oneMoveAtATime(cardId, async () => {
      if (land) {
        const root = this.db.getProject(card.projectId)!.path;
        const failure = await this.landingCheck(worktree!, root, { allowUncommitted: discard });
        if (failure.kind !== "ok") throw new HttpError(409, pressRefusal(failure, "Accept & land on main"));
        // Nothing is touched yet: a card a Delete began on before the press stays as it is.
        if (this.deleting.has(cardId)) throw new HttpError(409, "The card is being deleted.");
      }
      await this.apps.clear(cardId);
      await this.stopCardServers(cardId, "tryit");
      if (discard) await this.deps.git.discardChanges(worktree!);
      // A card that lands enters Ship ▶ working, so no event shows it waiting there for a press it won't need.
      const byItself = !land && this.landsByItself(card);
      this.db.updateCard(cardId, { lane: to, appStopped: false, landPressed: land, ...(land || byItself ? { state: "working" as const } : {}) });
      this.db.addEvent(cardId, "accept", {}, randomUUID());
      this.emitCard(cardId);
      if (land) {
        // No await since the lane changed, so the decision is one synchronous step, as Land on main's is.
        this.addNote(cardId, "ship", "Accepted in Try it with Accept & land on main.");
        if (discard) this.addNote(cardId, "ship", "Discarded the uncommitted work in the card's worktree.");
        this.startOrQueueLanding(cardId, card.projectId);
      } else if (byItself) this.landSoon(cardId);
      return this.summary(cardId);
    });
  }

  /** Whether the project lands its cards by itself: its switch on the Projects page, off unless you turned it on. */
  private landsByItself(card: CardRow): boolean {
    return !!this.db.getProject(card.projectId)?.landByItself;
  }

  /**
   * A card entered Ship, after your Accept or a Check that passed with Try it left out. On a project that lands by
   * itself, it lands as if you pressed Land on main, once its move has ended
   * (docs/changelog/2026-12-23-a-project-can-land-by-itself.md).
   */
  private landSoon(cardId: string): void {
    const card = this.db.getCard(cardId);
    if (!card || !this.landsByItself(card)) return;
    if (this.moving.has(cardId)) this.landsAfterMove.add(cardId);
    else void this.handOff(cardId, () => this.landByItself(cardId));
  }

  /** Lands the card, or says what waits for your press: whatever Land on main would ask about first is still yours. */
  private async landByItself(cardId: string): Promise<void> {
    const waits = (card: CardRow | undefined) =>
      !!card && card.lane === "ship" && card.landed === null && card.queueTicket === null && !card.paused && !this.gone(cardId);
    if (!waits(this.db.getCard(cardId))) return;
    try {
      await this.stopCardServers(cardId, "ship");
      const changed = await this.instructionChanges(this.requireCard(cardId));
      if (!waits(this.db.getCard(cardId))) return;
      if (changed.length > 0) throw new Error(`It changes ${changed.join(", ")}, which later sessions follow.`);
      await this.land(cardId, {}, "itself");
      this.addNote(cardId, "ship", "The project lands by itself, so nobody pressed Land on main.");
    } catch (error) {
      if (!waits(this.db.getCard(cardId))) return;
      this.addNote(cardId, "ship",
        `The project lands by itself, but this card waits for you. ${sentence((error as Error).message)} Press Land on main.`);
    }
  }

  /**
   * The files the card changes that later sessions obey: any CLAUDE.md and what it imports, `.claude/`, `.mcp.json`, role
   * prompts and the rulebook. Ship names them before the landing
   * (docs/changelog/2026-12-23-a-landing-names-changed-instructions.md). Read from the branch, which is what lands,
   * whatever the worktree has checked out.
   */
  private async instructionChanges(card: CardRow): Promise<string[]> {
    if (!card.worktreePath || !card.branch || !existsSync(card.worktreePath)) return [];
    const root = this.db.getProject(card.projectId)!.path;
    const base = await this.deps.git.knownBase(root);
    if (!base) return [];
    const obeyed = await this.deps.git.instructionTest(root, [base, card.branch]);
    return (await this.deps.git.changedFiles(card.worktreePath, base, card.branch)).map((f) => f.path).filter(obeyed);
  }

  /** Out of Ship again, for a late bug or a press too early. A landing that was cut off is settled first. */
  async backToTryIt(cardId: string): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    const to = laneAfter(card.lane, "back-to-tryit");
    if (!to) throw new HttpError(409, "Only a card in Ship can go back to Try it.");
    if (card.landed !== null) throw new HttpError(409, "The card is on main already.");
    if (this.landingProjects.get(card.projectId) === cardId) throw new HttpError(409, "The card is landing.");
    // A step's turn or its verifier runs in Ship: the card mustn't leave under it.
    if (this.anyTurnRunning(cardId) || this.handingOff.has(cardId)) throw new HttpError(409, "Wait for the running turn to finish.");
    this.refuseWhileWaiting(card);
    this.refuseWhilePressing(cardId);
    return this.oneMoveAtATime(cardId, async () => {
      await this.settleLanding(card);
      // A line in Ship's chat, so a failed landing's error isn't what the card reads as when it comes back.
      this.addNote(cardId, "ship", "Back to Try it.");
      // A queued card leaves the queue in the same step as Ship (docs/specs/2026-11-29-queue-land-on-main.md).
      const queued = this.requireCard(cardId).queueTicket !== null;
      this.db.updateCard(cardId, {
        lane: to, shipAfterCheck: false, queueTicket: null, landing: null, ...(queued ? { state: "needs-you" } : {}), ...this.tryItBack(card),
      });
      this.emitCard(cardId);
      if (queued) this.renumber(card.projectId);
      void this.openTryIt(cardId)
        .catch((error: unknown) => this.log(`Opening Try it for card ${cardId} failed: ${String(error)}`));
      return this.summary(cardId);
    });
  }

  /**
   * Before a card leaves Ship for Try it: the worktree goes back to its branch, so what's done to it next lands. A
   * landing still stored was cut off, or couldn't put the worktree back. Its commit may be on main, and then the card
   * can't go back.
   */
  private async settleLanding(card: CardRow): Promise<void> {
    const { landing, worktreePath, branch } = card;
    if (landing) {
      const root = this.db.getProject(card.projectId)!.path;
      const origin = await this.deps.git.hasOrigin(root);
      if (origin && (await this.deps.git.mainBase(root, origin)).fetchFailed) {
        throw new HttpError(409, "The last landing was cut off, and the hive can't reach origin to see whether it's on main. Try again when it can.");
      }
      if (await this.deps.git.isOn(root, landing.commit, landing.base)) {
        throw new HttpError(409, "The card is on main already. Press Retry to finish the landing.");
      }
    }
    if (!worktreePath || !branch || !existsSync(worktreePath)) return;
    try {
      await this.deps.git.putOnBranch(worktreePath, branch, landing?.commit);
    } catch (error) {
      throw new HttpError(409, `The worktree couldn't go back to its branch: ${sentence((error as Error).message)}`);
    }
  }

  // ---------- Ship ----------

  // ---------- Pause and Resume (docs/specs/2026-12-04-pause-a-card.md) ----------

  /**
   * Pause: the card stops where it is and starts nothing until Resume. Its lane, worktree, branch, sessions and any open
   * question stay. Answers once nothing of the card runs but a setup, which is left to finish.
   */
  async pause(cardId: string): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    if (this.pauseBusy.has(cardId)) throw new HttpError(409, "The card is moving. Pause it in a moment.");
    this.pauseBusy.add(cardId);
    try {
      return await this.pauseNow(cardId, card);
    } finally {
      this.pauseBusy.delete(cardId);
    }
  }

  /** `press` is the button that pauses the card: Pause, or Delete, which pauses it for the bin. */
  private async pauseNow(cardId: string, card: CardRow, press: "Pause" | "Delete" = "Pause"): Promise<CardSummary> {
    if (card.lane === "ideas" || card.lane === "done") throw new HttpError(409, "Only a card from Refine to Ship can pause.");
    if (card.paused) throw new HttpError(409, "The card is paused already.");
    // The tester's run beginning or ending, with no turn yet or no more, counts as a move: the app is half up
    // (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, Pause, the restart gate and the limit).
    if (this.moving.has(cardId) || this.handingOff.has(cardId) || this.starting.has(cardId) || this.pressing.has(cardId) ||
      this.testerBegins.has(cardId) || this.testerEnding.has(cardId)) {
      throw new HttpError(409, `The card is moving. ${press} it in a moment.`);
    }
    if (this.landingProjects.get(card.projectId) === cardId) throw new HttpError(409, PAUSE_WHILE_LANDING);
    if (this.db.heldForCard(cardId).length > 0) {
      throw new HttpError(409, `The card waits for the restart. ${press} it after the restart.`);
    }

    // 1. Written first: from here the startTurn gate holds any turn that would start.
    let pause: CardPause = { since: new Date().toISOString(), turn: null, stopped: null, leftQueue: false };
    this.db.updateCard(cardId, { paused: pause });

    // 2. A wait for Claude's API becomes the paused turn. A landing that waits is dropped: after Resume, you press Land
    // on main again. An API wait whose retried turn runs is stopped below, as a running turn.
    const wait = card.waiting;
    if (wait) {
      if (wait.kind === "limit" && wait.what !== "landing") {
        pause = { ...pause, turn: { what: wait.what, sessionId: wait.sessionId, started: wait.started } };
      } else if (wait.kind === "api" && !wait.running) {
        pause = { ...pause, turn: { what: wait.what, sessionId: wait.what === "turn" ? wait.sessionId : null, started: true } };
      }
      this.cancelApiWait(cardId);
      this.db.updateCard(cardId, { waiting: null, paused: pause });
      if (wait.kind === "limit") this.hold.countChanged();
    }

    // 3. A queued card leaves the queue, as Leave the queue does, without its note.
    if (card.queueTicket !== null) {
      pause = { ...pause, leftQueue: true };
      this.db.updateCard(cardId, { queueTicket: null, paused: pause });
      this.renumber(card.projectId);
    }

    // 4. Running turns stop with the role's handlers off. A turn that waited on a question leaves no paused turn: your
    // answer after Resume starts it again. One that waited on a permission runs again on Resume.
    const running = this.cardSessions(cardId).filter((s) => s.role !== SETUP && this.turns.has(s.id));
    const main = running[0];
    if (main) {
      const asks = this.sessionItem(main.id)?.item.kind === "question";
      const what = main.role === SPEC_REVIEWER ? "review" : "turn";
      pause = {
        ...pause,
        stopped: this.whoOf(this.requireCard(cardId), main),
        turn: asks ? null : { what, sessionId: what === "turn" ? main.id : null, started: true },
      };
      this.db.updateCard(cardId, { paused: pause });
    }
    await this.stopAndWait(running, (id) => new Promise<void>((resolve) => this.pausing.set(id, resolve)), this.deps.pauseWaitMs ?? PAUSE_WAIT_MS);

    // 5. The app and the card's ports: the run-once and the servers stop as at the hive's exit, so onceActive and
    // appStopped stay as they were; and whatever a developer or tester started on the card's ports stops too.
    const now = this.requireCard(cardId);
    if (now.lane === "tryit") {
      await this.apps.stopOnce(cardId).catch((error: unknown) => this.log(`Stopping the run-once of card ${cardId} failed: ${String(error)}`));
      await this.apps.stop(cardId).catch((error: unknown) => this.log(`Stopping the app of card ${cardId} failed: ${String(error)}`));
      this.emitApps(cardId);
    }
    if ((now.lane === "build" || now.lane === "check" || now.lane === "tryit") && now.port !== null && now.worktreePath) {
      await this.ports.stopListeners(cardPorts(now.port), now.worktreePath)
        .catch((error: unknown) => this.log(`Clearing the ports of card ${cardId} failed: ${String(error)}`));
    }

    // 6. The summary says paused, and Home leaves it out, so the Notifier withdraws its notification.
    this.emitCard(cardId);
    return this.summary(cardId);
  }

  /**
   * Resume: the paused turn runs again in the same session, told it was paused, as a limit wait carries on; in Try it
   * the app starts again. With no paused turn the card waits for you, back on Home as a new wait.
   */
  async resume(cardId: string): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    const paused = card.paused;
    if (!paused) throw new HttpError(409, "The card isn't paused.");
    if (this.pauseBusy.has(cardId) || this.parking.has(cardId)) throw new HttpError(409, "The card is moving. Resume it in a moment.");
    // Pause waits 30 s at most. A turn it stopped that still runs, or a tester's run that still ends or puts the data
    // back, would collide with the turn Resume starts.
    const stillRunning = this.cardSessions(cardId).some((s) => s.role !== SETUP && this.turns.has(s.id));
    if (stillRunning || this.testerRuns.has(cardId) || this.testerEnding.has(cardId) || this.putBacks.has(cardId)) {
      throw new HttpError(409, "The card is moving. Resume it in a moment.");
    }
    this.pauseBusy.add(cardId);
    try {
      // A sign-off that paused started nothing: Resume starts the lane's role as sign-off would have. So does a card whose
      // setup ended while it was paused in Build. Awaited here, so the card stays busy until the planner or developer has
      // started.
      const starts = paused.signoff ? card.lane === "plan" || card.lane === "build" : paused.developerStarts && card.lane === "build";
      if (!paused.turn && starts) {
        return await this.resumeAfterSignoff(card);
      }
      return this.resumeNow(cardId, card, paused);
    } finally {
      this.pauseBusy.delete(cardId);
    }
  }

  private resumeNow(cardId: string, card: CardRow, paused: CardPause): CardSummary {
    const turn = paused.turn;
    // 1. One patch: the paused span closes, and a card that waits for you gets a new needs-you span and waitingSince.
    this.db.updateCard(cardId, { paused: null, state: turn || this.anyTurnRunning(cardId) ? "working" : "needs-you" });
    // 2. The app, as at a restart: the servers, and the run-once only if it waited or ran.
    const now = this.requireCard(cardId);
    if (now.lane === "tryit" && !now.appStopped) {
      void this.startApp(cardId, { once: now.onceActive })
        .catch((error: unknown) => this.log(`Starting the app of card ${cardId} failed: ${String(error)}`));
    }
    // 3. The paused turn carries on. The usual gates still apply: the limit's hold and the restart's gate.
    if (turn?.what === "review") {
      this.addNote(cardId, "spec", "You resumed the card. The review starts again.");
      void this.reviewAgain(cardId);
    } else if (turn) {
      this.runStoredTurn(cardId, turn, "pause", "You resumed the card.");
    } else {
      // 4. Nothing to carry on: the card waits for you. Recovery passed a paused card by, so a Build or Check with no
      // question open gets its way-on line now if its last line has none (a setup cut off by a restart).
      this.settle(cardId);
      if (!this.db.openPendingFor(cardId) && !this.anyTurnRunning(cardId)) {
        if (now.lane === "build") this.offerBuildWayOn(now);
        else if (now.lane === "check") this.offerCheckWayOn(now);
      }
    }
    // 5. Retries that hit the limit before or while the card was paused run now, last, when no hold stands; while one
    // stands, the lift runs them.
    this.retryPendingFor(cardId, "You resumed the card.");
    this.emitCard(cardId);
    return this.summary(cardId);
  }

  /**
   * Resume on a card a sign-off paused, or one whose setup ended while it was paused in Build, with no turn held: the
   * planner starts, an open amendment's diff read again, or the developer starts, bringing in main now. The limit hold and the restart gate apply through startTurn.
   */
  private async resumeAfterSignoff(card: CardRow): Promise<CardSummary> {
    const cardId = card.id;
    let amending: { amendment: AmendmentRow; diff: string } | null = null;
    const amendment = this.openAmendment(card);
    if (card.lane === "plan" && amendment) {
      try {
        amending = { amendment, diff: await this.deps.git.diffFile(card.worktreePath!, amendment.base, card.specPath!) };
      } catch (error) {
        throw new HttpError(409, `The amendment's changes couldn't be read: ${(error as Error).message}`);
      }
    }
    // A planner that can't start (a broken role file, a missing format.md) refuses here, and the card stays paused.
    if (card.lane === "plan") {
      try {
        this.deps.role(LANE_ROLE.plan!);
        this.turnOptions(LANE_ROLE.plan!);
      } catch (error) {
        throw new HttpError(409, `The planner can't start: ${(error as Error).message}`);
      }
    }
    if (!this.requireCard(cardId).paused) throw new HttpError(409, "The card isn't paused.");
    this.db.updateCard(cardId, { paused: null, state: "working" });
    this.addNote(cardId, card.lane, `You resumed the card. The ${card.lane === "plan" ? "planner" : "developer"} starts.`);
    if (card.lane === "plan") await this.startPlanner(cardId, amending);
    else {
      void this.startDeveloper(cardId)
        .catch((error: unknown) => this.log(`Starting the developer of card ${cardId} failed: ${String(error)}`));
    }
    this.retryPendingFor(cardId, "You resumed the card.");
    this.emitCard(cardId);
    return this.summary(cardId);
  }

  /**
   * Every session runs in the card's worktree: without it, `cwd: null` starts one in the hive's own folder, and a folder
   * that is gone starts none (docs/specs/2026-12-16-build-needs-a-worktree-check.md). Park is the way out.
   */
  private refuseWithoutWorktree(card: CardRow): void {
    if (!this.hasWorktree(card)) throw new HttpError(409, "The card has no worktree. Park it to start it fresh.");
  }

  /** The card has a worktree, and its folder is there: the one test Build, Retry and every session's start use. */
  private hasWorktree(card: CardRow): boolean {
    return !!card.worktreePath && existsSync(card.worktreePath);
  }

  /** Anything but Resume, Delete, the app's Stop, ticks and reads is refused on a paused card. */
  private refuseWhilePaused(card: CardRow): void {
    if (card.paused) throw new HttpError(409, "The card is paused. Resume it first.");
  }

  /**
   * A turn that would start on a paused card becomes its paused turn, with its message stored as the session's last.
   * A paused card holds one turn at most: a second is logged and dropped, and its session keeps the message it had.
   */
  private holdForPause(
    card: CardRow, session: SessionRow, previous: { message: string | null; origin: TurnOrigin | null },
  ): void {
    const paused = card.paused!;
    if (paused.turn) {
      this.db.updateSession(session.id, { lastMessage: previous.message, lastOrigin: previous.origin });
      this.log(`Card ${card.id} is paused and holds a turn already, so the ${this.whoOf(card, session)}'s turn was dropped.`);
      return;
    }
    const what = session.role === SPEC_REVIEWER ? "review" : "turn";
    this.db.updateCard(card.id, {
      paused: { ...paused, turn: { what, sessionId: what === "turn" ? session.id : null, started: false } },
    });
    this.emitCard(card.id);
  }

  /** A blind review the hive starts on a paused card waits as its paused turn, before its session exists. */
  private holdReviewForPause(card: CardRow): void {
    const paused = card.paused!;
    if (paused.turn) {
      this.log(`Card ${card.id} is paused and holds a turn already, so the review was dropped.`);
      return;
    }
    this.db.updateCard(card.id, { paused: { ...paused, turn: { what: "review", sessionId: null, started: false } } });
    this.emitCard(card.id);
  }

  /**
   * A turn Pause stopped ends with the role's handlers off: its row reads `paused` with its tokens, and no wait, error
   * line, Retry or handler runs. An open question stays for your answer after Resume; only its waiter goes. A permission
   * is withdrawn, and Resume runs its turn again. The session's queued follow-ups run after the resumed turn ends.
   */
  private endPausedTurn(cardId: string, session: SessionRow, background: boolean): void {
    this.stopping.delete(session.id);
    this.withdrawn.delete(session.id);
    // The seeder's 10 minutes stop with its turn; Resume's turn gets a fresh 10.
    clearTimeout(this.setupTimers.get(session.id));
    this.setupTimers.delete(session.id);
    this.timedOut.delete(session.id);
    this.db.updateSession(session.id, { turnRunning: false });
    this.pulse.now(cardId, session.id);
    let withdrew = false;
    for (const open of this.db.openPendingForSession(session.id)) {
      this.waiters.delete(open.id);
      this.aborted.delete(open.id); // a paused card keeps its question open
      if (open.item.kind === "permission") {
        this.db.setPendingAnswer(open.id, { withdrawn: true });
        withdrew = true;
      }
    }
    if (withdrew) this.deps.hub.emit({ type: "pending.updated", cardId, pending: this.db.openPendingFor(cardId)?.item ?? null });
    // A blind review starts again as a new review, as after the limit.
    if (session.role === SPEC_REVIEWER) this.reviews.delete(cardId);
    if (!background) this.deps.hub.emit({ type: "chat.activity", cardId, text: null });
    this.settle(cardId);
    if (this.requireCard(cardId).specPath) this.refreshSpec(cardId);
  }

  /** Takes a queued card out of its project's Land on main queue before its turn comes. */
  async leaveQueue(cardId: string): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    // The lock first: a landing card holds no ticket.
    if (this.landingProjects.get(card.projectId) === cardId) throw new HttpError(409, "The card is landing.");
    if (card.queueTicket === null) throw new HttpError(409, "The card isn't queued.");
    this.db.updateCard(cardId, { queueTicket: null, state: "needs-you" });
    this.addNote(cardId, "ship", "Left the queue.");
    this.emitCard(cardId);
    this.renumber(card.projectId);
    return this.summary(cardId);
  }

  /**
   * What Land on main would do now, for the Ship page (docs/specs/2026-11-27-ship-lane.md, The page), and for Home's
   * confirm row before Accept & land on main in Try it.
   */
  async shipPlan(cardId: string): Promise<ShipPlan> {
    const card = this.requireCard(cardId);
    if (card.lane !== "ship" && card.lane !== "tryit") throw new HttpError(409, "Only a card in Try it or Ship has a landing to plan.");
    const root = this.db.getProject(card.projectId)!.path;
    const origin = await this.deps.git.hasOrigin(root);
    const test = this.landingTests(card);
    const last = card.lane === "ship" ? this.db.lastChatItem(cardId, "ship") : undefined;
    const where = origin ? null : await this.deps.git.mainCheckout(root);
    return {
      base: origin ? "origin/main" : "main",
      uncommitted: card.worktreePath ? await this.deps.git.worktreeStatus(card.worktreePath) : [],
      unpushed: origin ? await this.deps.git.unpushedCount(root, origin) : 0,
      tests: test.command,
      noTestsReason: test.why,
      checkoutBlocks: !!where?.dirty,
      wouldQueue: this.wouldQueue(this.requireCard(cardId)),
      untested: setupUnfinished(card.setup),
      ...(last?.kind === "error" && last.actions.includes("prepare-and-land") ? { prepare: true } : {}),
      instructions: await this.instructionChanges(card),
    };
  }

  /**
   * The place Land on main would give the card now: null when it would land at once, and for a card that lands or is
   * queued already, which Land on main refuses.
   */
  private wouldQueue(card: CardRow): number | null {
    const landing = this.landingProjects.get(card.projectId);
    if (landing === card.id || card.queueTicket !== null) return null;
    const queued = this.queuedCards(card.projectId).length;
    return landing === undefined && queued === 0 ? null : queued + 1;
  }

  /** The test command that runs on the squash, or why none will. */
  private landingTests(card: CardRow): { command: string | null; why: string | null } {
    if (!card.setup || setupUnfinished(card.setup)) return { command: null, why: "the worktree has no finished setup" };
    if (isEmptyCommand(card.setup.test)) return { command: null, why: "the setup found no test command" };
    return { command: card.setup.test.trim(), why: null };
  }

  /**
   * Land on main is your approval. The press runs the checks that need nothing but git, so a refusal reaches the page,
   * discards the uncommitted work you chose to throw away, and then lands the card at once or puts it in the project's
   * queue (docs/specs/2026-11-29-queue-land-on-main.md, Pressing Land on main). The landing itself runs in the
   * background, step by step in Ship's history (docs/specs/2026-11-27-ship-lane.md).
   *
   * `by` is who asked: your press, the project that lands by itself, or a landing that waited for the limit, which stays
   * whichever of the two it was. The card keeps the press (`landPressed`), so a restart can't take one for the other.
   */
  async land(cardId: string, body: LandBody, by: "press" | "itself" | "carry-on" = "press"): Promise<void> {
    const card = this.requireCard(cardId);
    if (card.lane === "ship" && card.landed !== null) throw new HttpError(409, "The card is on main already.");
    if (card.lane !== "ship" || !card.worktreePath || !card.branch) {
      throw new HttpError(409, "Only a card in Ship can land on main.");
    }
    this.refuseWhileMoving(cardId);
    // A done step's line going onto the branch: the squash mustn't start without it. A project that lands by itself lands
    // as a hand-off of its own.
    if (this.anyTurnRunning(cardId) || (this.handingOff.has(cardId) && by !== "itself")) throw new HttpError(409, "Wait for the running turn to finish.");
    this.refuseWhileWaiting(card);
    if (this.landingProjects.get(card.projectId) === cardId) throw new HttpError(409, "The card is landing.");
    if (card.queueTicket !== null) throw new HttpError(409, "The card is already queued to land.");
    this.refuseWhilePressing(cardId);
    this.refuseLandingOwed(card, body?.owed);
    this.refuseLandingUntested(card, body?.untested);
    const prepare = body?.prepare === true;
    if (prepare) this.requireOffered(cardId, "ship", "prepare-and-land");
    if (by !== "carry-on") this.db.updateCard(cardId, { landPressed: by === "press" });
    // While the restart hands over, nothing may start git the exit would cut off: a landing that waited for the limit
    // and carries on now queues without its checks, which run again when its turn comes after the restart
    // (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md).
    if (this.deps.gate?.closing) {
      this.db.updateCard(cardId, { queueTicket: this.db.nextQueueTicket(), state: "working" });
      const place = this.summary(cardId).queuePlace ?? 1;
      this.addNote(cardId, "ship", `The hive is about to restart, so the card lands after it: ${ordinal(place)} in line.`);
      this.renumber(card.projectId);
      return;
    }
    // Marked in the same tick as the refusals, so a second press, a Delete or Back to Try it can't slip in while the
    // checks below await git. The project's lock stays free, so another card's landing can end meanwhile.
    this.pressing.add(cardId);
    const endWork = this.inFlight();
    try {
      const root = this.db.getProject(card.projectId)!.path;
      const discard = body?.discard === true;
      const failure = await this.landingCheck(card.worktreePath, root, { allowUncommitted: discard });
      if (failure.kind !== "ok") throw new HttpError(409, pressRefusal(failure, "Land on main"));
      if (discard) {
        await this.deps.git.discardChanges(card.worktreePath);
        this.addNote(cardId, "ship", "Discarded the uncommitted work in the card's worktree.");
      }
      const now = this.db.getCard(cardId);
      if (!now || now.lane !== "ship" || this.deleting.has(cardId)) throw new HttpError(409, "The card has left Ship.");
      // On the setup, so it also holds through a wait in the queue, for the limit or for a restart.
      if (prepare && now.setup) this.setSetup(cardId, { ...now.setup, again: true });
      this.startOrQueueLanding(cardId, card.projectId);
    } finally {
      this.pressing.delete(cardId);
      endWork();
    }
  }

  /**
   * A step outside the repo still owed that doesn't run after the landing: Land on main and Accept & land on main ask
   * first, and send `owed` once you said yes
   * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Ship keeps what is still owed).
   */
  private refuseLandingOwed(card: CardRow, owed: boolean | undefined): void {
    const step = owedSteps(card.result, card.stepRuns, this.checkLeftOut(card)).find((s) => s.when !== "after");
    if (step && owed !== true) throw new HttpError(409, landOwedQuestion(step.name));
  }

  /**
   * No finished setup, so the landing would run no tests: Land on main and Accept & land on main ask first, and send
   * `untested` once you said yes (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md). Called after
   * `refuseLandingOwed`, so the owed step's question comes first.
   */
  private refuseLandingUntested(card: CardRow, untested: boolean | undefined): void {
    if (setupUnfinished(card.setup) && untested !== true) throw new HttpError(409, LAND_UNTESTED_QUESTION);
  }

  /**
   * A card in Ship that passed the press's checks lands at once, claiming its project's lock, or takes a ticket in the
   * project's queue. Land on main and Accept & land on main both end here. The caller decides after its last await and
   * calls this in the same synchronous step, so racing presses and a landing that ended during the checks can't break
   * press order.
   */
  private startOrQueueLanding(cardId: string, projectId: string): void {
    // While the restart's gate is up nothing starts landing: the card queues as if another card were landing, and
    // lands after the restart (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, No new turn starts).
    const gateUp = !!this.deps.gate?.up;
    if (!gateUp && !this.landingProjects.has(projectId) && this.queuedCards(projectId).length === 0) {
      this.landingProjects.set(projectId, cardId);
      this.setState(cardId, "working");
      void this.runLanding(cardId);
      return;
    }
    this.db.updateCard(cardId, { queueTicket: this.db.nextQueueTicket(), state: "working" });
    const place = this.summary(cardId).queuePlace ?? 1;
    this.addNote(cardId, "ship", gateUp
      ? `The hive is about to restart, so the card lands after it: ${ordinal(place)} in line.`
      : `Queued to land on main: ${ordinal(place)} in line.`);
    this.renumber(projectId);
    // Nothing lands, yet a card waits: the queue stalled, so start it again.
    if (!this.landingProjects.has(projectId)) this.landNext(projectId);
  }

  /** Land on main is still running its checks for the card: nothing may move or delete it until it decides. */
  private refuseWhilePressing(cardId: string): void {
    if (this.pressing.has(cardId)) throw new HttpError(409, "Land on main is still checking this card. Try again in a moment.");
  }

  /**
   * Landing's three checks, in this order: uncommitted work in the card's worktree (skipped when you chose to discard
   * it), unpushed commits on your main, and, without a remote, a checkout with main checked out and dirty. Run at the
   * press and again when the card's turn comes.
   */
  private async landingCheck(worktree: string, root: string, opts: { allowUncommitted: boolean }): Promise<LandingCheck> {
    const uncommitted = await this.deps.git.worktreeStatus(worktree);
    if (uncommitted.length > 0 && !opts.allowUncommitted) return { kind: "uncommitted" };
    const origin = await this.deps.git.hasOrigin(root);
    const unpushed = origin ? await this.deps.git.unpushedCount(root, origin) : 0;
    if (unpushed > 0) return { kind: "unpushed", unpushed };
    if (!origin && (await this.deps.git.mainCheckout(root))?.dirty) return { kind: "checkout" };
    return { kind: "ok", origin };
  }

  /**
   * The card's turn to land: its caller has claimed the project's lock for it. The checks run again, since the card
   * may have waited in the queue, and a failure is an error line with Retry. However it ends, the lock is released and
   * the next queued card starts, so no throw can leave the queue stuck at ▶ working with nothing landing.
   */
  private async runLanding(cardId: string): Promise<void> {
    let projectId: string | undefined;
    let started = false;
    // Set before the first await, so a Stop pressed at once finds it (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md).
    const abort = new AbortController();
    let ended!: () => void;
    this.landingRuns.set(cardId, { abort, done: new Promise<void>((resolve) => (ended = resolve)) });
    try {
      const card = this.requireCard(cardId);
      projectId = card.projectId;
      const root = this.db.getProject(card.projectId)!.path;
      const check = await this.landingCheck(card.worktreePath!, root, { allowUncommitted: false });
      if (abort.signal.aborted) {
        this.addError(cardId, "ship", LANDING_STOPPED, ["retry", "back-to-build"]);
        return;
      }
      if (check.kind !== "ok") {
        this.addError(cardId, "ship", turnRefusal(check), ["retry"]);
        return;
      }
      started = true;
      await this.landFlow(cardId, { origin: check.origin, signal: abort.signal });
    } catch (error) {
      if (started) this.log(`Landing card ${cardId} failed: ${String(error)}`);
      else {
        try {
          this.addError(cardId, "ship", `Landing didn't start: ${sentence((error as Error).message)}`, ["retry"]);
        } catch {
          // the card or the database is gone
        }
      }
    } finally {
      try {
        if (projectId && this.landingProjects.get(projectId) === cardId) this.landingProjects.delete(projectId);
        this.landingPushes.delete(cardId);
        this.landingRuns.delete(cardId);
        // A card sent back to Build has its developer starting, and one waiting for the plan's limit, or queued to land
        // after a restart, stays ▶ working; anything else waits for you.
        const after = this.db.getCard(cardId);
        if (after && !after.waiting && after.queueTicket === null && !this.anyTurnRunning(cardId)) this.setState(cardId, "needs-you");
        // The lock is released, so the page hears `landing` false with no reload, also when no state is set here: a
        // landing that waits for the limit emitted while it still held the lock
        // (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md).
        else if (after && !this.deleting.has(cardId)) this.emitCard(cardId);
        if (projectId) this.landNext(projectId);
        // A landing fetched origin and may have moved your main: the restart's count of new commits is read again.
        const root = projectId ? this.db.getProject(projectId)?.path : undefined;
        if (root) this.landingEnded?.(root);
      } catch (error) {
        // the database closed under a test
        this.log(`Ending the landing of card ${cardId} failed: ${String(error)}`);
      } finally {
        // A Stop waits for this: the lock is released, the card's state set and the next queued card started.
        ended();
      }
    }
  }

  /**
   * Starts the project's next queued card, the one with the lowest ticket, when nothing of the project lands; does
   * nothing while something does, so it's safe to call from anywhere. A card being deleted drops out of the queue.
   */
  private landNext(projectId: string): void {
    // The queue waits for the restart; it carries on after it, or on Cancel (afterGateDown).
    if (this.landingProjects.has(projectId) || this.deps.gate?.up) return;
    for (const card of this.queuedCards(projectId)) {
      if (this.deleting.has(card.id) || card.lane !== "ship") {
        this.db.updateCard(card.id, { queueTicket: null });
        continue;
      }
      this.landingProjects.set(projectId, card.id);
      this.db.updateCard(card.id, { queueTicket: null, state: "working" });
      this.addNote(card.id, "ship", "Its turn came: landing now.");
      this.emitCard(card.id);
      this.renumber(projectId);
      void this.runLanding(card.id);
      return;
    }
  }

  /**
   * Lands the card. `signal` is its landing's Stop: it is read after each await before the push, and an abort wins over
   * the step's result, so the landing ends with `LANDING_STOPPED` (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md,
   * The landing). Right after its last read before a push the card joins `landingPushes`, in the same synchronous step.
   */
  private async landFlow(cardId: string, opts: { origin: boolean; signal: AbortSignal }): Promise<void> {
    const { signal } = opts;
    const card = this.requireCard(cardId);
    const root = this.db.getProject(card.projectId)!.path;
    const worktree = card.worktreePath!;
    const branch = card.branch!;
    const note = (text: string) => this.addNote(cardId, "ship", text);
    const moveMain = (commit: string) =>
      this.mainWrites.run(card.projectId, () => this.deps.git.moveLocalMain(root, commit));
    // The worktree stays on the card's branch the whole way, so nothing has to be put back
    // (docs/changelog/2026-12-23-a-landing-never-leaves-the-branch.md).
    const forgetSquash = () => this.db.updateCard(cardId, { landing: null });
    const stop = (message: string, actions: LaneErrorAction<"ship">[] = ["retry"]) => {
      forgetSquash();
      this.addError(cardId, "ship", message, actions);
    };
    const stopped = () => stop(LANDING_STOPPED, ["retry", "back-to-build"]);
    // From here no Stop is offered, until a push says main moved (`unpush`) or the landing ends.
    const pushing = () => {
      this.landingPushes.add(cardId);
      this.emitCard(cardId);
    };
    const unpush = () => {
      this.landingPushes.delete(cardId);
      this.emitCard(cardId);
    };
    // The plan's limit: the landing stops the same way, with no error line, and waits to carry on by itself
    // (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md, Ship's committer). `hit` is the committer's own
    // failure; null when the hold already stood and the committer never started, or when it's the setup that waits.
    const waitForLimit = async (hit: ApiError | null, who = "the committer doesn't start") => {
      forgetSquash();
      if (hit) this.hold.hit({ type: hit.limit?.type ?? "unknown", resetsAt: hit.limit?.resetsAt ?? null, cardId });
      else this.hold.cardWaits(cardId);
      const hold = this.hold.standing();
      this.db.updateCard(cardId, {
        waiting: { kind: "limit", what: "landing", sessionId: null, started: !!hit, since: new Date().toISOString() },
        state: "working",
      });
      note((hit
        ? `The committer hit the ${limitWords(hit.limit?.type)}, so nothing has reached main. Landing carries on by itself ${whenItLifts(hold)}.`
        : `The ${limitWords(hold?.type)} holds, so ${who} yet. Landing carries on by itself ${whenItLifts(hold)}.`));
      this.emitCard(cardId);
      this.hold.countChanged();
    };
    try {
      // A landing cut off by an earlier version of the hive may have left the worktree on its squash. The branch is what
      // lands, so a commit the branch doesn't hold stops the landing here, rather than be left behind.
      await this.deps.git.putOnBranch(worktree, branch, card.landing?.commit);
      if (signal.aborted) return await stopped();
      // A done step's line still owed goes onto the branch first, in the spec's order, so the squash never misses one
      // (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md, A record that fails).
      for (const key of recordsOwed(card)) {
        const written = await this.writeRecord(cardId, key);
        if (written.kind === "left") return;
        // A line already written stays on the branch, and Retry doesn't write it again.
        if (signal.aborted) return await stopped();
        if (written.kind === "failed") return await stop(written.line);
      }
      let message: string | null = null;
      // The base of the last squash whose tests let it land.
      let testedOn: string | null = null;
      for (let attempt = 1; ; attempt++) {
        const base = await this.deps.git.mainBase(root, opts.origin);
        if (signal.aborted) return await stopped();
        if (opts.origin && base.fetchFailed) {
          return await stop(`Couldn't fetch origin: ${sentence(base.fetchFailed)} Nothing reached main.`);
        }
        const squash = await this.deps.git.squashTree(root, base.ref, branch);
        if (signal.aborted) return await stopped();
        if (squash.kind === "conflict") {
          return this.shipToBuild(cardId,
            `Landing on main stopped on conflicts with ${base.ref} in ${squash.files.join(", ")}. Bring ${base.ref} in and resolve them.`,
            squash.files.length > 0 && await this.allDocs(card, squash.files) ? await this.deps.git.objectAt(worktree, `refs/heads/${branch}`) : null);
        }
        // No press of Land on main is on the card: the branch may have moved while it was queued, so what lands is read again.
        if (!this.requireCard(cardId).landPressed) {
          const changed = await this.instructionChanges(card);
          if (signal.aborted) return await stopped();
          if (changed.length > 0) {
            return await stop(`The card changes ${changed.join(", ")}, which later sessions follow. Retry lands it.`);
          }
        }
        if (squash.kind === "same") {
          note(`The card's changes are already on ${base.ref}.`);
          // Nothing is left to stop: a Stop now gets the push's 409, not a 200 for a card that goes to Done.
          pushing();
          const checkout = opts.origin ? await moveMain(squash.base) : "updated";
          return await this.finishLanding(cardId, {
            commit: squash.base, subject: "(already on main)", base: base.ref, remote: opts.origin, checkout,
          });
        }
        if (message === null) {
          if (this.hold.standing()) return await waitForLimit(null);
          const written = await this.commitMessage(this.requireCard(cardId), root, base.ref, squash.tree, signal);
          if (signal.aborted || written.kind === "stopped") return await stopped();
          if (written.kind === "limit") return await waitForLimit(written.apiError);
          if (written.kind === "failed") return await stop(written.line);
          message = written.text;
        }
        const commit = await this.deps.git.commitTree(root, squash.tree, squash.base, message);
        if (signal.aborted) return await stopped();
        this.db.updateCard(cardId, { landing: { base: base.ref, commit, pushed: false } });
        note(`Squashed onto ${base.ref} as ${commit.slice(0, 7)}.`);

        let test = this.landingTests(this.requireCard(cardId));
        // Main got only what the hive itself writes there, a rulebook or a step's line, so the tests aren't run again.
        const stillTested: boolean = test.command !== null && testedOn !== null &&
          this.mainWrites.allOwn(card.projectId, await this.deps.git.commitsSince(root, testedOn, squash.base));
        if (signal.aborted) return await stopped();
        if (stillTested) {
          note("Only a rulebook's Save or a step's line reached main meanwhile, so the tests still count.");
        } else if (test.command) {
          const apart = await this.bringBaseIn(worktree, squash.base, squash.tree);
          if (signal.aborted) return await stopped();
          if (apart) return await stop(`The tests couldn't run on what would land: ${apart} Nothing reached main.`);
          const prepared = await this.prepareForTests(cardId, signal);
          if (signal.aborted) return await stopped();
          if (prepared.kind === "limit") return await waitForLimit(null, "the worktree isn't prepared again");
          if (prepared.kind === "restart") {
            forgetSquash();
            this.db.updateCard(cardId, { queueTicket: this.db.nextQueueTicket() });
            note("The hive is about to restart, so the worktree is prepared again, and the card lands, after it.");
            return this.renumber(card.projectId);
          }
          if (prepared.kind === "failed") {
            return await stop(`The worktree couldn't be prepared again: ${prepared.reason} Nothing reached main. ` +
              "Retry lands with the earlier setup.", ["retry", "prepare-and-land", "back-to-build"]);
          }
          test = this.landingTests(this.requireCard(cardId));
          // The setup that ran again found no test command, where the earlier one had it: nothing lands untested without
          // your yes, which is the Retry.
          if (!test.command) {
            return await stop("The worktree was prepared again, and that setup found no test command, so nothing was tested. " +
              "Nothing reached main. Retry lands with no tests.", ["retry", "back-to-build"]);
          }
        }
        if (!stillTested && test.command) {
          note(`Running the tests on it: ${test.command}`);
          const suite = {
            command: test.command, cwd: worktree, timeoutMs: LANDING_TEST_LIMIT_MS, signal, landing: true,
            onWait: () => note("Another card's tests are running. These start once they've ended."),
          };
          let result: RunResult = await this.testQueue.run(suite);
          // What the tests changed goes once they're done, however they ended: the worktree was clean before them, and
          // what's left there would read as work that isn't committed.
          const clean = () => this.deps.git.discardChanges(worktree)
            .catch((error: unknown) => this.log(`Couldn't clear what the tests of card ${cardId} left: ${String(error)}`));
          if (signal.aborted || result.ok || result.code === null) await clean();
          // A stopped run starts no second one, and a run that passed as Stop was pressed doesn't push.
          if (signal.aborted) return await stopped();
          // A run that exited failing goes once more on the same squash, each with the whole limit: some tests fail
          // only under load (docs/changelog/2026-12-03-ship-runs-failing-tests-once-more.md). A run that ran too long
          // or couldn't start doesn't. A second run that fails still lands when no test file failed in both runs
          // (docs/changelog/2026-12-08-ship-lands-when-no-test-file-fails-twice.md).
          let first: FailedRun | null = null;
          if (!result.ok && result.code !== null) {
            first = result;
            note(`The tests failed. ${result.reason} Running them once more on the same squash.`);
            result = await this.testQueue.run(suite);
            await clean();
            if (signal.aborted) return await stopped();
          }
          if (result.ok) note(first ? passedOnSecondRun(first) : "The tests passed.");
          else if (first && noFileFailedTwice(first, result)) note(failedInOtherFiles(first, result));
          else return await stop(testsFailed(result, first), ["retry", "prepare-and-land", "back-to-build"]);
        } else if (!stillTested) {
          note(`No tests ran: ${test.why}.`);
        }
        if (test.command) testedOn = squash.base;

        // The last read before the push, and the mark, in one synchronous step: no Stop comes between them.
        if (signal.aborted) return await stopped();
        pushing();
        if (opts.origin) {
          const push = await this.mainWrites.run(card.projectId, () => this.deps.git.pushMain(root, commit));
          if (push.kind === "moved") {
            // Nothing reached main: Stop comes back for the next squash and its test runs.
            unpush();
            if (attempt >= 3) return await stop("Main kept moving: the push was refused 3 times. Nothing reached main.");
            note("Main moved on meanwhile. Squashing again.");
            continue;
          }
          if (push.kind === "failed") return await stop(`The push was refused: ${sentence(push.reason)} Nothing reached main.`);
          note(`Pushed to origin/main as ${commit.slice(0, 7)}.`);
        } else {
          const moved = await moveMain(commit);
          if (moved !== "updated") {
            // Main got a commit while the tests ran: squash again on it, as after a refused push.
            if ((await this.deps.git.objectAt(root, "refs/heads/main")) !== squash.base) {
              unpush();
              if (attempt >= 3) return await stop("Main kept moving: it got new commits 3 times. Nothing reached main.");
              note("Main moved on meanwhile. Squashing again.");
              continue;
            }
            return await stop(`Your main couldn't move: ${moved}. Commit or stash your changes, then press Land on main again.`);
          }
          note(`Moved main to ${commit.slice(0, 7)}.`);
        }
        this.db.updateCard(cardId, { landing: { base: base.ref, commit, pushed: true } });
        const checkout = opts.origin ? await moveMain(commit) : "updated";
        return await this.finishLanding(cardId, {
          commit, subject: message.split("\n")[0]!, base: base.ref, remote: opts.origin, checkout,
        });
      }
    } catch (error) {
      if (this.requireCard(cardId).landing?.pushed) {
        this.log(`Finishing the landing of card ${cardId} failed: ${String(error)}`);
        this.addError(cardId, "ship",
          `The commit is on main, but the landing didn't finish: ${sentence((error as Error).message)} Retry finishes it.`, ["retry"]);
        return;
      }
      if (signal.aborted) return await stopped();
      await stop(`Landing stopped: ${sentence((error as Error).message)} Nothing reached main.`);
    }
  }

  /**
   * Brings the landing's base into the card's branch, so the worktree holds exactly what the squash does and the tests
   * run on it with the dependencies the setup installed there. The branch goes once the card has landed, and a landing
   * that stops leaves it as a planner turn or a Build start would. Returns why it couldn't, or null.
   */
  private async bringBaseIn(worktree: string, base: string, tree: string): Promise<string | null> {
    const merge = await this.deps.git.mergeMain(worktree, base);
    if (merge.kind === "failed") return sentence(merge.reason);
    if (merge.kind === "conflict") return `Bringing main in conflicts in ${merge.files.join(", ")}.`;
    const holds = await this.deps.git.objectAt(worktree, "HEAD^{tree}");
    return holds === tree ? null : "The card's branch with main in it differs from the squash.";
  }

  /**
   * Before a landing's tests, with main brought into the worktree: the setup runs again when a CLAUDE.md or a lockfile
   * there differs from what it went by, or when you pressed Prepare again & land. One that doesn't finish leaves the
   * earlier setup, and the tests run with it, unless you asked for it (`failed`). One the plan's limit stops waits with
   * the landing, and one a restart keeps from starting goes on after it, so the restart never waits for a setup that
   * waits for the restart (docs/changelog/2026-12-25-ship-prepares-the-worktree-again.md). The caller reads `signal`.
   */
  private async prepareForTests(
    cardId: string, signal: AbortSignal,
  ): Promise<{ kind: "ok" } | { kind: "limit" } | { kind: "restart" } | { kind: "failed"; reason: string }> {
    const card = this.requireCard(cardId);
    const worktree = card.worktreePath!;
    const setup = card.setup;
    if (!setup || setupUnfinished(setup)) return { kind: "ok" };
    const inputs = await this.deps.git.setupInputs(worktree);
    const changed = inputs !== null && setup.inputs != null && inputs !== setup.inputs;
    if (signal.aborted || (!setup.again && !changed)) return { kind: "ok" };
    if (this.hold.standing()) return { kind: "limit" };
    if (this.deps.gate?.up) return { kind: "restart" };
    this.addNote(cardId, "ship", setup.again
      ? "Preparing the worktree again before the tests."
      : "A CLAUDE.md or a lockfile changed since the worktree was set up, so the setup runs again before the tests.");
    const head = await this.deps.git.headCommit(worktree);
    const { failed, restart } = await this.setUpForLanding(cardId, signal);
    // One cut off, by its time limit say, can leave a server on the card's ports, where the tests would meet it.
    await this.stopCardServers(cardId, "ship");
    // The worktree was clean, and the tests run on exactly what lands: what the setup changed in it goes. A commit or a
    // switch of branch goes first, so the status below reads with the .gitignore that lands.
    if (await this.deps.git.restoreBranch(worktree, card.branch!, head)) {
      this.addNote(cardId, "ship", "The setup moved the card's branch, so it was put back to what lands.");
    }
    const files = await this.deps.git.worktreeStatus(worktree);
    if (files.length > 0) {
      await this.deps.git.discardChanges(worktree);
      this.addNote(cardId, "ship", `The setup changed files that aren't on the card's branch, so they were put back:\n\n${files.join("\n")}`);
    }
    // Stop changes nothing: a Retry prepares the worktree again.
    if (failed === null || signal.aborted) return { kind: "ok" };
    if (restart) return { kind: "restart" };
    if (this.hold.standing()) {
      // The landing runs it again itself once the limit lifts, so the setup's own retry goes: the two would collide.
      const session = this.db.getSessionFor(cardId, "refine", SETUP);
      if (session?.retryOnLift) this.db.updateSession(session.id, { retryOnLift: null });
      return { kind: "limit" };
    }
    // Once per change: a setup that takes 20 minutes and fails would otherwise do so at every landing.
    const { again: _asked, ...kept } = this.requireCard(cardId).setup!;
    this.setSetup(cardId, { ...kept, inputs });
    return setup.again ? { kind: "failed", reason: failed } : { kind: "ok" };
  }

  /**
   * Runs the card's setup inside its landing, and waits for its end: null, or why it didn't finish. The landing's Stop
   * ends it. A restart's gate that goes up before the setup's turn has started ends it too, as `restart`: no turn starts
   * while the gate is up, and the restart waits for the landing. So does the plan's limit while the setup waits in the
   * queue, which starts nothing then: the landing waits for the lift without holding its project's lock.
   */
  private async setUpForLanding(cardId: string, signal: AbortSignal): Promise<{ failed: string | null; restart: boolean }> {
    let restart = false;
    const turnOf = () => {
      const session = this.db.getSessionFor(cardId, "refine", SETUP);
      const turn = session && this.turns.get(session.id);
      return turn ? { id: session.id, turn } : null;
    };
    const onStop = () => {
      if (!this.landingSetups.has(cardId)) return; // it just ended by itself
      const running = turnOf();
      if (!running) return this.endSetup(cardId, { reason: "It was stopped." });
      this.stopping.add(running.id);
      void running.turn.interrupt();
    };
    // Nothing starts while the gate is up or, for a setup still in the queue, while the plan's limit holds.
    const onHeld = () => {
      if (turnOf() || !this.landingSetups.has(cardId)) return;
      const hold = this.hold.standing();
      if (this.deps.gate?.up) {
        restart = true;
        this.endSetup(cardId, { reason: "The hive is about to restart." });
      } else if (hold && this.requireCard(cardId).setupTicket !== null) {
        this.endSetup(cardId, { reason: `The ${limitWords(hold.type)} holds.` });
      }
    };
    const ended = new Promise<string | null>((resolve) => this.landingSetups.set(cardId, resolve));
    signal.addEventListener("abort", onStop, { once: true });
    const offGate = this.deps.gate?.onChange(onHeld);
    const offHold = this.hold.onChange(onHeld);
    try {
      await this.startSetup(cardId);
      // A Stop, a gate or a limit that came just before the listeners did is read here: none of them says so twice.
      if (signal.aborted) onStop();
      else onHeld();
      return { failed: await ended, restart };
    } finally {
      signal.removeEventListener("abort", onStop);
      offGate?.();
      offHold();
      this.landingSetups.delete(cardId);
    }
  }

  /**
   * The commit message, in the repo's style, from a short one-off session; the hive adds the Spec and Hive-Card lines.
   * A session that reports nothing, a broken role file or one that runs past 3 minutes gives way to a message from the
   * card. Claude's API failing it doesn't (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md, Ship's
   * committer): the plan's limit comes back as `limit`, a passing failure is tried again three times inside the
   * landing, and anything else, or a fourth passing failure, comes back as `failed` with the landing's line.
   */
  private async commitMessage(
    card: CardRow, root: string, baseRef: string, tree: string, signal?: AbortSignal,
  ): Promise<
    | { kind: "message"; text: string } | { kind: "limit"; apiError: ApiError } | { kind: "failed"; line: string }
    | { kind: "stopped" }
  > {
    const trailers = `${card.specPath ? `Spec: ${card.specPath}\n` : ""}Hive-Card: ${card.id}`;
    const fallback = (why: string) => {
      this.addNote(card.id, "ship", `The commit message was written from the card: ${why}`);
      const spec = card.specPath && card.worktreePath ? readSpec(card.worktreePath, card.specPath).text : null;
      const bullet = spec?.split("**What you get:**")[1]?.split("\n").find((l) => l.trim().startsWith("- "));
      const line = bullet?.trim().replace(/^- /, "").replace(/\*\*/g, "");
      return { kind: "message" as const, text: [card.title, ...(line ? ["", line] : []), "", trailers].join("\n") };
    };
    let role: Role;
    try {
      role = this.deps.role("committer");
    } catch (error) {
      return fallback(sentence((error as Error).message));
    }
    const [stat, recent] = await Promise.all([
      this.deps.git.diffStat(root, baseRef, tree),
      this.deps.git.recentMessages(root, baseRef, 15),
    ]);
    const message = [
      "Write the commit message for this card. It lands on main as one commit.",
      "",
      `The card: ${card.title}`,
      `Its spec: ${card.specPath ?? "(none)"}. Read its Outcome.`,
      "",
      "The changes:",
      stat || "(none listed)",
      "",
      "The last commit messages on main, for the repo's style:",
      ...recent.flatMap((m) => ["---", m]),
      "---",
      "",
      "Return the subject and the body in that style. Don't add Spec: or Hive-Card: lines; the hive adds them.",
    ].join("\n");
    const cardId = card.id;
    const firstAt = Date.now();
    for (let attempt = 1; ; attempt++) {
      // The landing's Stop interrupts the committer, and wins over any message, so no fallback note is written
      // (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md, The committer).
      if (signal?.aborted) return { kind: "stopped" };
      const outcome = await this.runCommitter(card, role, message, signal);
      if (signal?.aborted) return { kind: "stopped" };
      const apiError = outcome.kind === "error" ? outcome.apiError : undefined;
      if (apiError?.kind === "limit") return { kind: "limit", apiError };
      if (apiError?.kind === "other") {
        return { kind: "failed", line: `Landing didn't finish: the committer failed: ${sentence(apiError.text || (outcome as { message: string }).message)} Nothing reached main.` };
      }
      if (apiError?.kind === "passing") {
        const words = passingWords(apiError.error);
        if (attempt > API_RETRY_MS.length) {
          const minutes = Math.max(1, Math.round((Date.now() - firstAt) / 60_000));
          return {
            kind: "failed",
            line: `Landing didn't finish: the committer failed ${attempt} times in ${minutes} min, ${words.cause}. Nothing reached main.`,
          };
        }
        // The retries live inside this landing, which keeps the project's lock; a restart cuts it off as any landing.
        const delay = API_RETRY_MS[attempt - 1]!;
        this.addNote(cardId, "ship", attempt === 1
          ? `${words.cause}. Trying the committer again in ${delayWords(delay)}, retry 1 of ${API_RETRY_MS.length}.`
          : `${words.still}. Trying again in ${delayWords(delay)}, retry ${attempt} of ${API_RETRY_MS.length}.`);
        this.deps.hub.emit({ type: "chat.activity", cardId, text: `Trying the committer again in ${delayWords(delay)}`, wait: true });
        await new Promise<void>((resolve) => {
          // The wait ends on the landing's Stop too.
          const ended = () => {
            cancel();
            resolve();
          };
          const cancel = this.schedule(delay, () => {
            signal?.removeEventListener("abort", ended);
            resolve();
          });
          if (signal?.aborted) ended();
          else signal?.addEventListener("abort", ended, { once: true });
        });
        this.deps.hub.emit({ type: "chat.activity", cardId, text: null });
        if (signal?.aborted) return { kind: "stopped" };
        if (this.gone(cardId)) return { kind: "failed", line: "Landing stopped: the card is gone. Nothing reached main." };
        continue;
      }
      if (outcome.kind === "error") return fallback(sentence(outcome.message));
      const report = parseCommitReport(outcome.report);
      if (!report) return fallback(outcome.interrupted ? "the session took longer than 3 minutes." : "the session returned no message.");
      return { kind: "message", text: [report.subject, ...(report.body ? ["", report.body] : []), "", trailers].join("\n") };
    }
  }

  /** One committer turn, with its session and turn rows; ends after 3 minutes, or when `signal` aborts. */
  private async runCommitter(card: CardRow, role: Role, message: string, signal?: AbortSignal): Promise<TurnOutcome> {
    // Kept on disk with a session row and a turn row, so the card's Sessions page lists it with its feed. It stays
    // one-off: never resumed, and not one of the card's running turns
    // (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md, What the hive records). The landing's Stop reaches it
    // through `signal` instead (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md, The committer).
    const sessionId = randomUUID();
    const cardId = card.id;
    this.db.insertSession({ id: sessionId, cardId, lane: "ship", role: COMMITTER, kind: role.kind });
    const turnRow = this.startTurnRow(cardId, sessionId, "hive", null);
    this.db.updateSession(sessionId, { turnRunning: true });
    this.pulse.now(cardId, sessionId);
    let turn: RunningTurn;
    try {
      turn = this.deps.runner.start(
        {
          sessionId, resume: false, cwd: card.worktreePath!, role, message,
          outputFormat: ROLE_TURNS.committer!.report!,
          ...rulesOption(rulesBlock(this.rulebookOf(card.projectId), COMMITTER)),
        },
        {
          onTextDelta: (text) => this.deps.hub.emit({ type: "session.delta", cardId, sessionId, text }),
          onTextBlock: () => {},
          onActivity: (text) => this.deps.hub.emit({ type: "session.activity", cardId, sessionId, text }),
          onChecklist: () => {},
          onMessage: () => this.pulse.touch(cardId, sessionId),
          onSessionCreated: () => this.db.updateSession(sessionId, { existsYet: true }),
          canUseTool: async (toolName, input) => toolName === "AskUserQuestion"
            ? { behavior: "deny", message: "Nobody is there to answer. Decide, and write the message." }
            : { behavior: "allow", updatedInput: input },
        },
      );
    } catch (error) {
      // It never started, so it used nothing.
      this.endTurnRow(cardId, turnRow.id, `failed: ${(error as Error).message}`, NO_USAGE);
      this.db.updateSession(sessionId, { turnRunning: false });
      this.pulse.now(cardId, sessionId);
      throw error;
    }
    const timer = setTimeout(() => void turn.interrupt(), 3 * 60_000);
    timer.unref?.();
    const onAbort = () => void turn.interrupt();
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
    let outcome: TurnOutcome = { kind: "error", message: "The turn ended without a result." };
    try {
      outcome = await turn.done;
    } catch (error) {
      outcome = { kind: "error", message: (error as Error).message };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      // However the turn ended, its rows say so.
      this.endTurnRow(cardId, turnRow.id, turnOutcomeLine(outcome, false, true), outcome.usage ?? null);
      this.db.updateSession(sessionId, { turnRunning: false });
      this.pulse.now(cardId, sessionId);
    }
    return outcome;
  }

  /** The card is on main: its app stopped, its worktree and branch removed, its ports freed, and on to Done. */
  private async finishLanding(cardId: string, landed: Landed): Promise<void> {
    const card = this.requireCard(cardId);
    const root = this.db.getProject(card.projectId)!.path;
    // A step still owed keeps the card in Ship, with its worktree at the landed commit
    // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Ship keeps what is still owed).
    const owed = owedSteps(card.result, card.stepRuns, this.checkLeftOut(card));
    if (owed.length > 0) return this.finishLandingOwed(cardId, landed, owed[0]!);
    // The commit is on main: a failed clean-up is a note, and the card still goes to Done.
    try {
      await this.apps.clear(cardId);
      await this.stopCardServers(cardId, "ship");
    } catch (error) {
      this.addNote(cardId, "ship", `The card's app couldn't be stopped: ${sentence((error as Error).message)}`);
    }
    if (card.worktreePath && card.branch) {
      try {
        await this.deps.git.removeCardWorktree(root, card.worktreePath, card.branch);
      } catch (error) {
        this.addNote(cardId, "ship", `The card's worktree or branch couldn't be removed: ${sentence((error as Error).message)}`);
      }
    }
    // Every branch an earlier start was parked on goes too, as Delete removes them: no branch is left behind
    // (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md, Delete and removal).
    for (const branch of this.parkedBranches(cardId)) {
      if (branch === card.branch || !(await this.deps.git.hasBranch(root, branch).catch(() => false))) continue;
      try {
        await this.deps.git.deleteBranch(root, branch);
      } catch (error) {
        this.addNote(cardId, "ship", `The branch ${branch}, kept by a Park, couldn't be removed: ${sentence((error as Error).message)}`);
      }
    }
    const checkout = landed.checkout === "updated"
      ? "updated"
      : `behind ${landed.base}: ${landed.checkout}. Bring it up to date when you're ready`;
    this.addNote(cardId, "ship", `Landed on ${landed.base} as ${landed.commit.slice(0, 7)}.`);
    this.db.transaction(() => {
      this.db.updateCard(cardId, {
        lane: laneAfterLanding("landed"), landed: { ...landed, checkout }, landing: null, port: null, worktreePath: null,
        shipAfterCheck: false,
      });
      this.db.addEvent(cardId, "landed", { ...landed, checkout }, randomUUID());
      // The ideas that waited for it alone, or for it last, are ready now
      // (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Ready, on Home).
      this.restartReady(this.db.cardsWaitingFor(cardId).map((idea) => idea.id));
    });
    // Also sends each waiting idea's card.updated.
    this.emitCard(cardId);
  }

  /**
   * The commit is on main, and a step is still owed: the worktree switches to the landed commit, detached, the card's
   * branches go, and the card stays in Ship, needs you, until the last owed step is done or marked done. The ideas that
   * waited for it are ready, as at any landing.
   */
  private async finishLandingOwed(cardId: string, landed: Landed, first: ResultStep): Promise<void> {
    const card = this.requireCard(cardId);
    const root = this.db.getProject(card.projectId)!.path;
    try {
      await this.apps.clear(cardId);
      await this.stopCardServers(cardId, "ship");
    } catch (error) {
      this.addNote(cardId, "ship", `The card's app couldn't be stopped: ${sentence((error as Error).message)}`);
    }
    if (card.worktreePath) {
      try {
        await this.deps.git.switchWorktree(card.worktreePath, { commit: landed.commit });
      } catch (error) {
        this.addNote(cardId, "ship", `The card's worktree couldn't move to the landed commit: ${sentence((error as Error).message)}`);
      }
    }
    for (const branch of [card.branch, ...this.parkedBranches(cardId)]) {
      if (!branch || !(await this.deps.git.hasBranch(root, branch).catch(() => false))) continue;
      try {
        await this.deps.git.deleteBranch(root, branch);
      } catch (error) {
        this.addNote(cardId, "ship", `The branch ${branch} couldn't be removed: ${sentence((error as Error).message)}`);
      }
    }
    const checkout = landed.checkout === "updated"
      ? "updated"
      : `behind ${landed.base}: ${landed.checkout}. Bring it up to date when you're ready`;
    this.addNote(cardId, "ship",
      `Landed on ${landed.base} as ${landed.commit.slice(0, 7)}. The card stays in Ship: “${first.name}” is still owed.`);
    this.db.transaction(() => {
      this.db.updateCard(cardId, {
        lane: laneAfterLanding("landed", true), landed: { ...landed, checkout }, landing: null, branch: null,
        shipAfterCheck: false, state: "needs-you",
      });
      this.db.addEvent(cardId, "landed", { ...landed, checkout }, randomUUID());
      this.restartReady(this.db.cardsWaitingFor(cardId).map((idea) => idea.id));
    });
    this.emitCard(cardId);
    this.emitResult(cardId);
  }

  /** Ship sends the card back to Build: the developer gets why, and after Check the card returns to Ship. */
  private shipToBuild(cardId: string, text: string, docsConflict: string | null = null): void {
    const developer = this.db.getSessionFor(cardId, "build", LANE_ROLE.build!);
    this.addNote(cardId, "ship", `Back to Build: ${text}`);
    this.db.transaction(() => {
      this.db.updateCard(cardId, {
        lane: laneAfterLanding("conflict"), build: null, check: null, feedback: text, shipAfterCheck: true, landing: null,
        // Where the branch stood, on a conflict in docs only: Build's end reads what changed since (docsOnlyTrip).
        docsConflict,
      });
      if (developer) this.db.updateSession(developer.id, { lastMessage: null });
    });
    this.emitCard(cardId);
    void this.startDeveloper(cardId)
      .catch((error: unknown) => this.log(`Starting the developer of card ${cardId} failed: ${String(error)}`));
  }

  /** After a restart: a landing that reached main is finished; any other is undone; without origin, nothing is said. */
  private async recoverLanding(cardId: string): Promise<void> {
    const card = this.requireCard(cardId);
    const landing = card.landing!;
    const root = this.db.getProject(card.projectId)!.path;
    const origin = await this.deps.git.hasOrigin(root);
    if (origin && (await this.deps.git.mainBase(root, origin)).fetchFailed) {
      this.addError(cardId, "ship", "Landing was cut off, and the hive couldn't reach origin to see how far it got.", ["retry"]);
      return;
    }
    if (await this.deps.git.isOn(root, landing.commit, landing.base)) {
      const checkout = origin
        ? await this.mainWrites.run(card.projectId, () => this.deps.git.moveLocalMain(root, landing.commit))
        : "updated";
      return this.finishLanding(cardId, {
        commit: landing.commit, subject: "(landed before the hive restarted)", base: landing.base, remote: origin, checkout,
      });
    }
    let left = "";
    try {
      if (card.worktreePath && card.branch) await this.deps.git.putOnBranch(card.worktreePath, card.branch, landing.commit);
      this.db.updateCard(cardId, { landing: null });
    } catch (error) {
      left = ` The worktree couldn't go back to its branch: ${sentence((error as Error).message)}`;
    }
    this.addError(cardId, "ship", `Landing was cut off. Nothing reached main.${left}`, ["retry"]);
  }

  // ---------- the developer ----------

  /**
   * The small bugs of Check's last stored round that no trip to Build has carried yet: none once a Build visit began
   * after the round, other than the one just entered.
   */
  private smallBugsNotSent(cardId: string): { round: number; bugs: Bug[] } {
    const last = this.db.eventsOf(cardId, ["check"]).at(-1);
    const data = last?.data as { round?: number; smallBugs?: Bug[] } | undefined;
    const bugs = data?.smallBugs ?? [];
    if (!last || bugs.length === 0) return { round: 0, bugs: [] };
    const builds = this.db.visitsFor(cardId).filter((v) => v.lane === "build" && v.enteredAt > last.at);
    // The visit just entered is the newest; an earlier one after the round has carried them already.
    if (builds.length > 1) return { round: 0, bugs: [] };
    return { round: data?.round ?? 0, bugs };
  }

  /**
   * Each entry to Build: stop what the lane being left still runs on the card's ports, wait for the worktree's setup,
   * bring in main, then start the developer, or resume it with your Try it feedback, the bugs Check found, or the
   * revised spec and plan. Why the card is entering Build is read from what's stored, so Retry and a restart get it
   * right too: `Card.feedback` is set only between Send back (or Ship sending the card back) and the developer's next `done` report, and
   * `Card.check` holding bugs only ever means the card came back from Check, since a new plan and your feedback clear
   * it and a round without bugs moves the card on. Whatever bringing in main did is told to the developer; there is no
   * separate error path for it.
   */
  private async startDeveloper(cardId: string): Promise<void> {
    if (this.gone(cardId)) return;
    const roleName = LANE_ROLE.build!;
    this.starting.add(cardId);
    const endWork = this.inFlight();
    this.setState(cardId, "working");
    this.deps.hub.emit({ type: "turn.started", cardId }); // so a start with no lane change shows the line during the merge
    try {
      const entering = this.requireCard(cardId);
      // An amendment's first Build visit gets its new plan, with your Try it feedback and held answers in the same
      // message, ahead of the plain feedback branch (docs/specs/2026-11-28-try-it-send-back.md, Plan and Build).
      const amendment = this.openAmendment(entering);
      const viaAmendment = amendment?.step === "build" ? amendment : null;
      const amendFixes = viaAmendment && entering.keeperFixes
        ? this.db.issuesFor(cardId).filter((i) => entering.keeperFixes!.ids.includes(i.id)) : [];
      const feedback = viaAmendment ? null : entering.feedback;
      // Code fixes from the spec keeper, or your held Change the code answers (docs/specs/2026-11-28-spec-keeper.md,
      // Back to the developer).
      const fixes = viaAmendment ? null : entering.keeperFixes;
      const fixIssues = fixes ? this.db.issuesFor(cardId).filter((i) => fixes.ids.includes(i.id)) : [];
      // Every bug of Check's last round: the reviewer's, the tester's failed bullets and the app that didn't come up.
      // Only a trip from Check keeps the round on the card: alone, or held for your answers to a step's question and
      // sent with them, beside `keeperFixes` (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md).
      const checkBugs = entering.check ? roundBugs(entering.check) : [];
      const fromCheck = !feedback && entering.check && checkBugs.length > 0 ? entering.check : null;
      // Check's small bugs ride along on the card's next trip back to Build, once: from Check, the keeper, Try it or
      // Ship. Every trip but Check's own bugs clears Card.check, so they're read from the last stored round, and only
      // when no earlier Build visit began after it. A fresh build and an amendment's get none.
      const smallBugs = feedback || fromCheck || fixes ? this.smallBugsNotSent(cardId) : { round: 0, bugs: [] };
      const ridingAlong = smallBugsLines(smallBugs.round, smallBugs.bugs);
      if (feedback || fromCheck || fixes) {
        await this.stopCardServers(cardId,
          feedback ? (entering.shipAfterCheck ? "ship" : "tryit") : fixes ? fixes.from : "check");
      }

      // A new visit starts without a report (Card.build is set only between a done report and the move to Check),
      // and without a last message: until this visit's first turn starts, Retry starts the developer afresh,
      // bringing in main again, instead of re-sending an earlier visit's message with its old plan. Cleared before
      // waiting for setup, so the setup's end sees a developer that hasn't started this visit.
      // A new visit also gets its own keeper turn for a blocked report (A blocked build).
      // What rides along is recorded, so the next round's reviewer checks it.
      this.db.updateCard(cardId, { build: null, blockJudged: false, smallBugsSent: smallBugs.bugs });
      const existing = this.db.getSessionFor(cardId, "build", roleName);
      if (existing) this.db.updateSession(existing.id, { lastMessage: null });
      // A card with no worktree, or whose folder is gone, runs no git: the fetch and the merge would run in the hive's
      // own folder. After the clear, so Retry comes back here
      // (docs/specs/2026-12-16-build-never-runs-git-without-a-worktree.md, docs/specs/2026-12-16-build-needs-a-worktree-check.md).
      if (!this.hasWorktree(entering)) throw new Error("the card has no worktree.");

      // Build waits for the worktree's setup: one still running, the first one for a worktree that never had one, or one
      // more run of a setup that failed before Build (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md).
      // While it waits, the setup counts as the card's running turn, so the badge shows working and Stop ends it. The
      // setup's end starts the developer (endSetupNow), and its `endedIn` is then Build, so it never runs a third time.
      const setupAgain = setupFailedBeforeBuild(entering.setup);
      if (entering.worktreePath && (entering.setup === null || entering.setup.status === "running" || setupAgain)) {
        this.addNote(cardId, "build", setupAgain
          ? "The worktree's setup didn't finish before Build. Build runs it once more and waits for it. Stop ends it, and Build goes ahead."
          : "Build waits for the worktree's setup. Stop ends it, and Build goes ahead.");
        this.deps.hub.emit({ type: "turn.started", cardId });
        if (entering.setup === null || setupAgain) {
          void this.startSetup(cardId).catch((error: unknown) => this.log(`Setting up card ${cardId} failed: ${String(error)}`));
        }
        return;
      }

      const role = this.deps.role(roleName); // a broken role file fails here, before the merge
      const card = this.requireCard(cardId);
      if (feedback) {
        this.addNote(cardId, "build", `Sent back from ${card.shipAfterCheck ? "Ship" : "Try it"}: ${imagesAsWords(feedback)}`);
      }
      if (smallBugs.bugs.length) {
        this.addNote(cardId, "build",
          `${count(smallBugs.bugs.length, "small bug", "small bugs")} from Check ${smallBugs.bugs.length === 1 ? "rides" : "ride"} along.`);
      }
      // A step you asked to run again is no code change: it has a line of its own.
      const stepsAgain = fixIssues.filter((i) => i.where.startsWith(STEP_WHERE));
      if (stepsAgain.length) {
        const names = stepsAgain.map((i) => `“${i.where.slice(STEP_WHERE.length)}”`).join(" and ");
        this.addNote(cardId, "build", `You asked the developer to run ${names} again.`);
      }
      const stepsLet = fixIssues.filter((i) => i.where === RESULT_WHERE).length;
      if (stepsLet > 0) {
        this.addNote(cardId, "build", `You let ${count(stepsLet, "step", "steps")} run in Build. The developer runs ${stepsLet === 1 ? "it" : "them"}.`);
      }
      const codeFixes = fixIssues.filter((i) => !i.where.startsWith(STEP_WHERE) && i.where !== RESULT_WHERE);
      if (codeFixes.length) {
        // Your Change the code answers travel with the batch's own fixes (docs/specs/2026-11-28-keeper-questions-in-check.md).
        const asked = codeFixes.filter((i) => i.answer?.choice === "change").length;
        const sent = codeFixes.length - asked;
        const yours = `You asked for ${count(asked, "code change", "code changes")} on the spec keeper's ` +
          `${asked === 1 ? "question" : "questions"}`;
        const keepers = `${count(sent, "code fix", "code fixes")}`;
        this.addNote(cardId, "build",
          (asked && sent ? `${yours}, and the spec keeper sent ${keepers}.` : asked ? `${yours}.` : `The spec keeper sent ${keepers}.`) +
            " The developer is making them." + (card.shipAfterCheck ? " After Check, the card goes back to Ship." : ""));
      }
      if (fromCheck) {
        this.addNote(cardId, "build",
          `Check round ${fromCheck.round} found ${count(checkBugs.length, "bug", "bugs")}. The developer is fixing ${checkBugs.length === 1 ? "it" : "them"}.`);
      }
      const base = await this.deps.git.mainBase(this.db.getProject(card.projectId)!.path);
      if (base.fetchFailed) this.addNote(cardId, "build", `Couldn't fetch origin: ${sentence(base.fetchFailed)} Using the last fetched ${base.ref}.`);
      // A failed landing can have left the worktree on its squash: the developer's work goes on the branch, or nowhere.
      await this.deps.git.putOnBranch(card.worktreePath!, card.branch!, card.landing?.commit);
      const merge = await this.deps.git.mergeMain(card.worktreePath!, base.ref);
      if (this.gone(cardId)) return;
      this.addNote(cardId, "build", mergeNote(merge, base.ref));
      // A card whose route leaves out Plan has no plan: every message says so, and an amendment's carries the spec's
      // diff since it started instead (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, The moves).
      const noPlan = routeSkip(card.route).includes("plan");
      const amendDiff = viaAmendment && noPlan
        ? await this.deps.git.diffFile(card.worktreePath!, viaAmendment.base, card.specPath!)
        : null;
      if (this.gone(cardId)) return;
      const noPlanLines = noPlan ? [NO_PLAN, ""] : [];
      let developer = this.db.getSessionFor(cardId, "build", roleName);
      const again = !!developer?.existsYet;
      if (!developer) {
        const id = randomUUID();
        this.db.insertSession({ id, cardId, lane: "build", role: roleName, kind: role.kind });
        developer = this.db.getSession(id)!;
        // The checklist is the developer session's own list, so only a new session starts it empty. A card coming
        // back to Build resumes the same developer, which still holds its list (docs/specs/2026-11-28-build-lane-checklist.md).
        if (card.checklist) {
          this.db.updateCard(cardId, { checklist: null });
          this.deps.hub.emit({ type: "checklist.updated", cardId, checklist: [] });
        }
      }
      // Said in the fix messages as well as in the role, since a session keeps the instructions of its first turn.
      const wholeBuild = "Your report replaces the card's build report, so its summary and departures describe the " +
        "whole build as it stands now. List only the issues and decisions that are new since your last report.";
      const keepChecklist = "Keep a task list as you work, one item per piece of the work, and keep its statuses " +
        "current: the person follows the build from it on the card page.";
      const message = viaAmendment
        ? [
            noPlan
              ? `This is Amendment ${viaAmendment.n}: ${sentence(viaAmendment.summary ?? "the spec was amended")} The ` +
                `spec was amended and signed off again: ${card.specPath}. ${NO_PLAN} Build only what's left to bring ` +
                "your work in line with the amended spec, from the spec's diff since the amendment started below, then " +
                "end with your report."
              : `This is Amendment ${viaAmendment.n}: ${sentence(viaAmendment.summary ?? "the spec was amended")} The ` +
                `spec was amended and signed off again: ${card.specPath}, and the planner planned what's left. Bring ` +
                "your work in line with the amended spec and the plan below, then end with your report.",
            "",
            ...(entering.feedback
              ? ["The person's Try it feedback, which also had these points:", "", entering.feedback, "", FAIL_LINE, ""]
              : []),
            ...(amendFixes.length
              ? ["They also asked for these code changes, on spec issues the spec keeper raised. " + FOLLOW_THE_FIX, keeperFixList(amendFixes), ""]
              : []),
            `Bringing in ${base.ref}: ${mergeInstruction(merge, base.ref)}`,
            "",
            "`git status` may show files left from trying the app. Remove what doesn't belong before you report.",
            "",
            wholeBuild,
            "",
            keepChecklist,
            "",
            ...(noPlan
              ? ["The spec's diff since the amendment started:", "", "```diff", (amendDiff ?? "").trim() || "(no change)", "```"]
              : ["The plan:", "", planText(card.plan)]),
          ]
        : feedback && entering.shipAfterCheck
        ? [
            "Landing the card on main stopped:",
            "",
            feedback,
            "",
            "Fix it, then end with your report. After Check, the card goes back to Ship.",
            ...ridingAlong,
            "",
            ...noPlanLines,
            `Bringing in ${base.ref}: ${mergeInstruction(merge, base.ref)}`,
            "",
            wholeBuild,
            "",
            keepChecklist,
          ]
        : feedback
        ? [
            "The person tried the card's build and found this:",
            "",
            feedback,
            "",
            FAIL_LINE,
            "",
            ...(fixIssues.length
              ? ["They also asked for these code changes, on spec issues the spec keeper raised. " + FOLLOW_THE_FIX, keeperFixList(fixIssues), ""]
              : []),
            "Fix it, then end with your report.",
            ...ridingAlong,
            "",
            ...noPlanLines,
            `Bringing in ${base.ref}: ${mergeInstruction(merge, base.ref)}`,
            "",
            "`git status` may show files left from trying the app. Remove what doesn't belong before you report.",
            "",
            wholeBuild,
            "",
            keepChecklist,
          ]
        : fixIssues.length
        ? [
            fixes!.from === "tryit"
              ? "The person tried the card's build and asked for these code changes, on spec issues the spec keeper " +
                `raised. ${FOLLOW_THE_FIX} Make each, then end with your report.`
              : fromCheck
              ? `Check round ${fromCheck.round} found bugs in the branch, and the person answered questions on these ` +
                `spec issues. Fix the bugs and make each change. ${FOLLOW_THE_FIX} Then end with your report. Check's ` +
                "next reviewer verifies each one."
              : "On these spec issues the code should change to match the spec, as the spec keeper judged or the person " +
                `chose when it asked them. ${FOLLOW_THE_FIX} Fix each, then end with your report. Check's next reviewer ` +
                "verifies each one.",
            "",
            ...noPlanLines,
            `Bringing in ${base.ref}: ${mergeInstruction(merge, base.ref)}`,
            "",
            // The round's bugs, held for your answers to a step's question, come first.
            ...(fromCheck ? ["The bugs:", bugList(checkBugs), "", "The spec issues:"] : []),
            keeperFixList(fixIssues),
            ...ridingAlong,
            "",
            ...(fixes!.from === "tryit"
              ? ["`git status` may show files left from trying the app. Remove what doesn't belong before you report.", ""]
              : []),
            wholeBuild,
            "",
            keepChecklist,
          ]
        : fromCheck
          ? [
              `Check round ${fromCheck.round} found bugs in the branch. Fix them, then end with your report.`,
              "",
              ...noPlanLines,
              `Bringing in ${base.ref}: ${mergeInstruction(merge, base.ref)}`,
              "",
              "The bugs:",
              bugList(checkBugs),
              ...ridingAlong,
              ...(checkBugs.length > fromCheck.bugs.length
                ? [
                    "",
                    "The tester checked the How-to-verify bullets in a browser, on the app the hive started from the " +
                      "setup's commands on the card's ports. Start it the same way to reproduce what it saw.",
                  ]
                : []),
              "",
              "If you think one isn't a bug, leave the code as it is, and end your summary with the bugs you left and " +
                "why. The next round's reviewer reads it.",
              "",
              wholeBuild,
              "",
              keepChecklist,
            ]
          : noPlan
          ? [
              again
                ? `The spec was revised and signed off again: ${card.specPath}. Read it again, bring your work in line ` +
                  "with it, then end with your report."
                : `The spec for this card is signed off: ${card.specPath}. Read it, build it, and end with your report.`,
              "",
              NO_PLAN,
              "",
              `Bringing in ${base.ref}: ${mergeInstruction(merge, base.ref)}`,
              "",
              keepChecklist,
            ]
          : [
              again
                ? `The spec was revised and signed off again: ${card.specPath}, and the planner re-planned. Bring your ` +
                  "work in line with the spec and the new plan below, then end with your report."
                : `The spec for this card is signed off: ${card.specPath}. Read it, then build to the planner's plan ` +
                  "below, and end with your report.",
              "",
              `Bringing in ${base.ref}: ${mergeInstruction(merge, base.ref)}`,
              "",
              keepChecklist,
              "",
              "The plan:",
              "",
              planText(card.plan),
            ];
      // The card's size goes with what the message asks, before its merge line
      // (docs/specs/2026-12-03-review-the-role-instructions.md, Messages and report schemas).
      const size = sizeLine(card);
      if (size) {
        const at = message.findIndex((line) => line.startsWith("Bringing in "));
        if (at === -1) message.splice(1, 0, "", size);
        else message.splice(at, 0, size, "");
      }
      // The spec's steps outside the repo, numbered, each with what to do in this visit, before its merge line
      // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Build stops at the yes).
      const steps = buildStepsLines(card.result, card.stepRuns);
      if (steps.length > 0) {
        const at = message.findIndex((line) => line.startsWith("Bringing in "));
        if (at === -1) message.push("", ...steps);
        else message.splice(at, 0, ...steps);
      }
      // Check's seeder left changes outside its data folder: the checkpoint as the card leaves Build would commit them
      // with the card's work, so the developer undoes them, once
      // (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md, The seeder's turn in Check).
      const seederChanged = card.seed?.changed ?? [];
      const seederLines = seederChanged.length
        ? [
            "",
            "Before Check's tester, the seeder left these changes outside its data folder. They aren't the card's work: " +
              "undo them before you report, so the checkpoint doesn't commit them with it.",
            list(seederChanged),
          ]
        : [];
      const unkept = this.unkeptMockupNote(card).flatMap((line) => ["", line]);
      this.startTurn(cardId, developer.id,
        withRunning(card, [...message, ...unkept, ...seederLines]).join("\n") + this.heldStepsLine(cardId), this.turnOptions(roleName));
      if (seederChanged.length && card.seed) this.setSeed(cardId, { ...card.seed, changed: [] });
      if (viaAmendment) this.db.updateAmendment(viaAmendment.id, { step: "after" });
    } catch (error) {
      if (!this.gone(cardId)) this.addError(cardId, "build", `Build couldn't start: ${(error as Error).message}`, ["retry"]);
    } finally {
      this.starting.delete(cardId);
      endWork();
      this.settle(cardId);
    }
  }

  private async onDeveloperEnded(cardId: string, session: SessionRow, outcome: TurnOutcome, stopped: boolean): Promise<void> {
    const fail = (message: string, actions: LaneErrorAction<"build">[]) => this.addError(cardId, "build", message, actions);
    if (stopped || (outcome.kind === "ok" && outcome.interrupted)) return fail("The developer was stopped.", ["retry"]);
    if (outcome.kind === "error") {
      // A hook that blocked the message blocks it again on Retry: the way out a missing report offers is offered too.
      const blocked = outcome.blockedByHook !== undefined;
      return fail(outcome.line ?? `The developer failed: ${outcome.message}`, blocked ? ["retry", "back-to-spec"] : ["retry"]);
    }
    const report = parseDeveloperReport(outcome.report);
    if (!report) return fail("The developer didn't return a report.", ["retry", "back-to-spec"]);
    if (report.status === "blocked") {
      const blocked = this.requireCard(cardId);
      // The first block in a Build visit goes to the spec keeper at once; a second one stops as it always did
      // (docs/specs/2026-11-28-spec-keeper.md, A blocked build).
      if (blocked.blockJudged) {
        return fail(`The developer couldn't build this: ${report.reason}`, ["retry", "back-to-spec"]);
      }
      const id = this.db.addIssue(cardId, {
        foundIn: "build", where: "Blocking", problem: report.reason, guess: "Nothing yet: the build stopped here.",
      });
      this.db.updateCard(cardId, { blockJudged: true });
      this.addNote(cardId, "build", `The developer is blocked: ${report.reason} The spec keeper is judging it.`);
      this.startKeeper(cardId, "blocking", this.db.issuesFor(cardId).filter((i) => i.id === id));
      return;
    }
    const card = this.requireCard(cardId);
    const mergeUnfinished = await this.deps.git.mergeInProgress(card.worktreePath!);
    if (laneAfterBuild("done", mergeUnfinished) !== "check") {
      return fail("The developer reported done, but the merge of main isn't finished.", ["retry", "back-to-spec"]);
    }
    // The report is stored before the checkpoint, so nothing in it is lost if git refuses the commit.
    this.db.transaction(() => {
      // Your Try it feedback, and the keeper's code fixes, are handled once the developer reports done.
      this.db.updateCard(cardId, {
        build: { summary: report.summary, departures: report.departures, files: [] }, feedback: null, keeperFixes: null,
      });
      for (const issue of report.issues) this.db.addIssue(cardId, { foundIn: "build", ...issue });
      for (const decision of report.decisions) {
        this.db.addDecision(cardId, { lane: "build", source: "developer", ...decision }, session.id);
      }
      this.db.addEvent(cardId, "build", report, randomUUID());
    });
    this.applyReportedSteps(cardId, report.steps);
    await this.finishBuild(cardId);
  }

  /**
   * The developer's steps, matched by their number in the message's list: a `yes` or `after` step gets its prepared
   * path; a `build` step it ran gets `state: ran`, with what it did and its link, and its `base` once the checkpoint is
   * committed. A `yes` or `after` step it says it ran keeps its state: Check counts that as a bug, from the build event.
   */
  private applyReportedSteps(cardId: string, reported: ReportedStep[]): void {
    const card = this.requireCard(cardId);
    const steps = card.result?.steps ?? [];
    const at = new Date().toISOString();
    const changes: Record<string, StepRun> = {};
    for (const entry of reported) {
      const step = steps[entry.step - 1];
      if (!step) continue;
      const run = card.stepRuns[step.key] ?? null;
      const blank: StepRun = {
        state: null, prepared: null, ran: null, link: null, found: [], readBy: null, reason: null, at, base: null,
      };
      if (step.when !== "build") {
        if (entry.prepared && entry.prepared !== run?.prepared) changes[step.key] = { ...(run ?? blank), prepared: entry.prepared, at };
        continue;
      }
      if (entry.ran) {
        // Check's fail count goes on: a new run that fails again counts toward asking you.
        changes[step.key] = {
          ...blank, state: "ran", prepared: entry.prepared ?? run?.prepared ?? null, ran: entry.ran, link: entry.link,
          ...(run?.checkFails ? { checkFails: run.checkFails } : {}),
        };
      }
    }
    if (Object.keys(changes).length > 0) this.setRuns(cardId, changes, "build");
  }

  /**
   * After Build's checkpoint: a step that ran in this report gets its `base`, and a step that is done loses its run
   * when its prepared file's blob, or the branch's tree for a step with no file, changed since it ran. A step that
   * waits for your yes then waits for it again, with a note.
   */
  private async rebaseRuns(cardId: string): Promise<void> {
    const card = this.requireCard(cardId);
    if (!card.result || !card.worktreePath) return;
    const changes: Record<string, StepRun> = {};
    const notes: string[] = [];
    for (const step of card.result.steps) {
      const run = card.stepRuns[step.key];
      if (!run) continue;
      const fresh = run.state === "ran" && run.base === null;
      if (!fresh && !(run.state === "done" && run.base !== null)) continue;
      // A Build step with no prepared file keeps its run: the developer runs it again only when this visit changes its
      // output, and then reports it, which makes the run fresh again. Any code fix changes the branch's tree, so the
      // tree can't tell (spec keeper, 2026-12-09).
      if (!fresh && step.when === "build" && !run.prepared) continue;
      const now = await this.deps.git.objectAt(card.worktreePath, run.prepared ? `HEAD:${run.prepared}` : "HEAD^{tree}");
      if (fresh) {
        changes[step.key] = { ...run, base: now };
        continue;
      }
      if (now === run.base) continue;
      changes[step.key] = {
        ...run, state: null, ran: null, link: null, found: [], readBy: null, reason: null, base: null,
        at: new Date().toISOString(),
      };
      notes.push(step.when === "yes"
        ? `The draft changed since “${step.name}” ran. It waits for your yes again.`
        : step.when === "after"
          ? `The output changed since “${step.name}” ran. It runs again after the landing.`
          : `The output changed since “${step.name}” ran. It has to run again in Build.`);
    }
    if (Object.keys(changes).length === 0) return;
    this.setRuns(cardId, changes, "rebase");
    for (const note of notes) this.addNote(cardId, "build", note);
  }

  /** Leave Build with a done report stored: the checkpoint, the changed files, then the move to Check. */
  private async finishBuild(cardId: string): Promise<void> {
    const card = this.requireCard(cardId);
    let files: FileChange[];
    try {
      await this.deps.git.commitAll(card.worktreePath!, `Build: ${card.title}`, card.setup?.copied);
      files = await this.deps.git.changedFiles(card.worktreePath!,
        await this.deps.git.knownBase(this.db.getProject(card.projectId)!.path));
      await this.rebaseRuns(cardId);
    } catch (error) {
      if (this.gone(cardId)) return;
      const why = sentence((error as Error).message);
      this.addError(cardId, "build", `The build's checkpoint couldn't be committed: ${why} Retry commits it again.`, ["retry"]);
      return;
    }
    // Deleted while the checkpoint was committed: nothing to move.
    if (this.gone(cardId)) return;
    const skip = routeSkip(card.route);
    if (!skip.includes("check") && (await this.docsOnlyTrip(cardId))) {
      if (this.gone(cardId)) return;
      const landsNow = this.landsByItself(card);
      this.db.transaction(() => {
        this.db.updateCard(cardId, {
          build: { ...card.build!, files }, shipAfterCheck: false, docsConflict: null,
          lane: laneAfterBuild("done", false, { shipAfterCheck: true, docsOnly: true }),
          ...(landsNow ? { state: "working" as const } : {}),
        });
        this.addNote(cardId, "build", "Only docs changed on this trip, and Check passed the code before. Back to Ship.");
      });
      this.emitCard(cardId);
      await this.stopCardServers(cardId, "build");
      this.landSoon(cardId);
      return;
    }
    if (this.gone(cardId)) return;
    if (!skip.includes("check")) {
      this.db.updateCard(cardId, { build: { ...card.build!, files }, docsConflict: null, lane: laneAfterBuild("done") });
      this.emitCard(cardId);
      await this.stopCardServers(cardId, "build");
      this.startReviewer(cardId);
      return;
    }
    await this.passCheck(cardId, { ...card.build!, files });
  }

  /**
   * Whether a trip back from Ship settled a conflict in docs and changed nothing else by hand: Check then has nothing new
   * to read, as it has nothing to read when main moves and the landing meets no conflict. What main brought in doesn't
   * count, and Ship runs the tests on the squash either way
   * (docs/changelog/2026-12-23-a-docs-conflict-skips-check.md). Anything unsure goes to Check.
   */
  private async docsOnlyTrip(cardId: string): Promise<boolean> {
    const card = this.requireCard(cardId);
    if (!card.shipAfterCheck || !card.docsConflict || card.smallBugsSent.length > 0) return false;
    if (this.db.issuesFor(cardId).some((i) => ["open", "waiting", "sent", "held", "judged"].includes(i.status))) return false;
    // A step that runs in Build is read back by Check's reviewer.
    if (card.result?.steps.some((step) => step.when === "build")) return false;
    const base = await this.deps.git.knownBase(this.db.getProject(card.projectId)!.path);
    const changed = await this.deps.git.changedByHand(card.worktreePath!, card.docsConflict, base, card.branch!).catch(() => null);
    return changed !== null && this.allDocs(card, changed);
  }

  /** Whether every path is a doc nobody runs and no session obeys. False when git can't say. */
  private async allDocs(card: CardRow, paths: readonly string[]): Promise<boolean> {
    if (!paths.every(isDocFile)) return false;
    const root = this.db.getProject(card.projectId)!.path;
    try {
      const obeyed = await this.deps.git.instructionTest(root, [await this.deps.git.knownBase(root), card.branch!]);
      return !paths.some(obeyed);
    } catch (error) {
      this.log(`Reading what the CLAUDE.md files of card ${card.id} import failed: ${String(error)}`);
      return false;
    }
  }

  /**
   * Build's done report on a card whose route leaves out Check
   * (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, The moves): no review or test round runs. The
   * keeper's fixes that went out are closed as fixed, unverified. With spec issues open, the card enters Check for the
   * spec keeper's batch only; otherwise it goes on at once to Try it, or Ship.
   */
  private async passCheck(cardId: string, build: BuildReport): Promise<void> {
    const card = this.requireCard(cardId);
    const skip = routeSkip(card.route);
    const issues = this.db.issuesFor(cardId);
    const open = issues.filter((i) => i.status === "open");
    const sent = issues.filter((i) => i.status === "sent");
    const waitingIssues = issues.filter((i) => i.status === "waiting").length;
    const to = laneAfterBuild("done", false, {
      skip, openIssues: open.length, waitingIssues, shipAfterCheck: card.shipAfterCheck,
    });
    this.db.transaction(() => {
      this.db.updateCard(cardId, { build });
      if (sent.length > 0) {
        this.db.setIssueStatus(sent.map((i) => i.id), "fixed");
        this.addNote(cardId, "build", "Check is left out, so nobody verified the spec keeper's fixes.");
      }
    });
    if (sent.length > 0) this.emitIssues(cardId);
    if (to === "check") {
      this.db.transaction(() => {
        this.db.updateCard(cardId, { lane: "check", check: null });
        this.addNote(cardId, "check", open.length > 0
          ? "Check is left out of the card's route, so no review or test round runs. The spec keeper judges the open spec issues."
          : `Check is left out of the card's route, so no review or test round runs. ${KEEPER_QUESTION_WAITS}`);
      });
      this.emitCard(cardId);
      await this.stopCardServers(cardId, "build");
      if (open.length > 0) this.startKeeper(cardId, "batch", open);
      else this.askWaitingIssues(cardId);
      return;
    }
    await this.afterLeftOutCheck(cardId, "build", to as "tryit" | "ship");
  }

  /** On from a Check the route leaves out, to the lane after it, with a line that says why. */
  private async afterLeftOutCheck(cardId: string, from: "build" | "check", to: "tryit" | "ship"): Promise<void> {
    const card = this.requireCard(cardId);
    if (to === "tryit") {
      this.addNote(cardId, from, "Check is left out of the card's route, so on to Try it.");
      await this.moveToTryIt(cardId, from);
      return;
    }
    this.db.transaction(() => {
      this.db.updateCard(cardId, { lane: "ship", shipAfterCheck: false });
      this.addNote(cardId, from, card.shipAfterCheck
        ? "Check is left out of the card's route, so back to Ship."
        : "Check and Try it are left out of the card's route, so on to Ship.");
    });
    this.emitCard(cardId);
    await this.stopCardServers(cardId, from);
    this.landSoon(cardId);
  }

  /** The words for a card going on to Ship after a Check that passed: back, or on because Try it is left out. */
  private toShipWords(card: CardRow): string {
    return card.shipAfterCheck ? "Back to Ship." : "Try it is left out, so on to Ship.";
  }

  /**
   * Move on and Ship's Back to Try it take the card to Try it whatever its route says, so they put Try it back on it
   * (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, The moves). Nothing when Try it is on it already.
   */
  private tryItBack(card: CardRow): Partial<CardRow> {
    const skip = routeSkip(card.route);
    return skip.includes("tryit") ? { route: { ...card.route!, skip: skip.filter((lane) => lane !== "tryit") } } : {};
  }

  // ---------- Check's reviewer ----------

  /**
   * A Check round: a new reviewer session reads the whole branch against main and the spec. Retry starts a new one
   * for the same round, since a review is a fresh read (docs/specs/2026-11-27-check-lane-reviewer.md, A round).
   */
  private startReviewer(cardId: string): void {
    if (this.gone(cardId)) return;
    const roleName = LANE_ROLE.check!;
    const card = this.requireCard(cardId);
    const round = (card.check?.round ?? 0) + 1;
    let role: Role;
    try {
      role = this.deps.role(roleName);
    } catch (error) {
      this.addError(cardId, "check", `Check couldn't start: ${sentence((error as Error).message)}`, ["retry"]);
      return;
    }
    const id = randomUUID();
    this.db.insertSession({ id, cardId, lane: "check", role: roleName, kind: role.kind, label: `round ${round}` });
    this.addNote(cardId, "check", `Round ${round}: the reviewer is reading the branch.`);
    this.startTurn(cardId, id, this.reviewerMessage(card, round), this.turnOptions(roleName));
  }

  private reviewerMessage(card: CardRow, round: number): string {
    const build = card.build;
    const parts = [
      `Check round ${round} for the card "${card.title}". Review the whole branch against main ` +
        "(`git diff origin/main...HEAD` if the repo has an origin remote, otherwise `git diff main...HEAD`) " +
        `and against the spec at ${card.specPath}, then end with your report.`,
      "",
      ...sizeLines(card),
      "The developer's report:",
      "",
      build?.summary || "(The developer left no report.)",
      "",
      "Its departures from the plan:",
      list((build?.departures ?? []).map((d) => `${d.step}: ${d.what} (${d.why})`)),
      "",
      "Spec issues already on the card. Don't report them again:",
      issueList(this.db.issuesFor(card.id).filter((i) => i.status !== "sent")),
      "",
      "Decisions made without the person. They aren't bugs unless they break something:",
      list(this.db.decisionsFor(card.id).map((d) => d.what)),
      ...this.askedInTryIt(card, "reviewer"),
      ...this.unkeptMockupNote(card).flatMap((line) => ["", line]),
    ];
    const lastBugs = card.check ? roundBugs(card.check) : [];
    if (card.check && lastBugs.length > 0) {
      parts.push(
        "",
        `Round ${card.check.round} found these bugs. Check that each one is fixed, along with the rest of the branch:`,
        bugList(lastBugs),
        "",
        "If the developer's summary says it left one on purpose, report it again only if it still holds after reading " +
          "the developer's reason.",
      );
    }
    // Small bugs that went to the developer with this trip.
    if (card.smallBugsSent.length > 0) {
      parts.push(
        "",
        "Check's last reviewer also noted these small bugs, and they went to the developer with this trip. Check that " +
          "each one is fixed; one that's still there is a small bug again:",
        bugList(card.smallBugsSent),
      );
    }
    // Code fixes from the spec keeper or your answers: verified like bugs, since nothing else re-raises one that
    // wasn't made (docs/specs/2026-11-28-spec-keeper.md, Back to the developer).
    const sent = this.db.issuesFor(card.id).filter((i) => i.status === "sent");
    if (sent.length > 0) {
      parts.push(
        "",
        "These spec issues were sent to the developer as code fixes. Check that each one is fixed; one that isn't is a bug:",
        keeperFixList(sent),
      );
    }
    // Each step that ran in Build, to read back from where it went
    // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Check reads back the steps that ran).
    const toRead = readBackSteps(card.result, card.stepRuns);
    if (toRead.length > 0) {
      parts.push(
        "",
        "These steps outside the repo ran in Build. Read each one back from where it went, and report it in `readBack` " +
          "by its number: `ok` only when the result is there and matches its read-back words. Change nothing there.",
        ...toRead.flatMap((step, i) => {
          const run = card.stepRuns[step.key]!;
          return [
            `${i + 1}. ${step.name}`,
            `   Read back: ${step.readBack}`,
            `   The developer: ${run.ran ?? "(no words)"}`,
            `   Link: ${run.link ?? "(none)"}`,
          ];
        }),
      );
    }
    return withRunning(card, parts).join("\n");
  }

  private onReviewerEnded(cardId: string, outcome: TurnOutcome, stopped: boolean): void {
    const fail = (message: string, actions: LaneErrorAction<"check">[]) => this.addError(cardId, "check", message, actions);
    if (stopped || (outcome.kind === "ok" && outcome.interrupted)) return fail("The reviewer was stopped.", ["retry"]);
    if (outcome.kind === "error") {
      // A hook that blocked the message blocks it again on Retry: the way out a missing report offers is offered too.
      const blocked = outcome.blockedByHook !== undefined;
      return fail(outcome.line ?? `The reviewer failed: ${outcome.message}`, blocked ? ["retry", "move-on"] : ["retry"]);
    }
    // A reviewer that can't review, or can't report, may do so every time: Move on keeps the card from being stuck.
    const report = parseCheckReport(outcome.report);
    if (!report) return fail("The reviewer didn't return a report.", ["retry", "move-on"]);
    if (report.status === "blocked") {
      return fail(`The reviewer couldn't review this: ${report.reason}`, ["retry", "move-on"]);
    }

    // The reviewer's part waits on the card for the tester's, and the whole round lands once that's in
    // (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, A round).
    const card = this.requireCard(cardId);
    const round = (card.check?.round ?? 0) + 1;
    const { bugs: stepBugs, asks: stepAsks } = this.readBack(cardId, report.readBack);
    this.db.updateCard(cardId, {
      checkRun: {
        round,
        reviewer: {
          summary: report.summary, bugs: report.bugs, smallBugs: report.smallBugs, issues: report.issues, stepBugs,
          ...(stepAsks.length > 0 ? { stepAsks } : {}),
        },
        bullets: null,
        url: null,
        seeded: false,
      },
    });
    // A step that asks you isn't where it should be either: the note counts it with the step bugs.
    const misplaced = stepBugs.length + stepAsks.length;
    if (misplaced > 0) {
      this.addNote(cardId, "check", `Round ${round}: ${count(misplaced, "step outside the repo", "steps outside the repo")} ` +
        `${misplaced === 1 ? "isn't" : "aren't"} where ${misplaced === 1 ? "it" : "they"} should be.`);
    }
    const small = report.smallBugs.length ? ` and ${count(report.smallBugs.length, "small bug", "small bugs")}` : "";
    this.addNote(cardId, "check", report.bugs.length
      ? `Round ${round}: the reviewer found ${count(report.bugs.length, "bug", "bugs")}${small}.`
      : report.smallBugs.length
        ? `Round ${round}: the reviewer found ${count(report.smallBugs.length, "small bug", "small bugs")}, which don't fail the round.`
        : `Round ${round}: the reviewer found no bugs.`);
    this.emitCheck(cardId);
    void this.handOff(cardId, () => this.startTester(cardId));
  }

  /**
   * The reviewer's read-backs, by number in the message's list: `ok` sets the run done, read by the reviewer; not ok
   * sets it failed. Returns the round's step bugs: each failed read-back, a listed step it didn't read back, a `build`
   * step with no run, and a `yes` or `after` step the last build report says ran. Each failing `build` step adds 1 to
   * its run's `checkFails`, kept on a blank run for a step with none; one that reaches `STEP_ASK_AFTER` is no bug but an
   * ask, which the round raises as your question. An `ok` read-back clears the count. The counts are written with the
   * read-backs, at the reviewer's end, so a tester's Retry in the same round doesn't count twice
   * (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The fail count).
   */
  private readBack(
    cardId: string, reported: { step: number; found: string[]; link: string | null; ok: boolean }[],
  ): { bugs: Bug[]; asks: { key: string; found: string }[] } {
    const card = this.requireCard(cardId);
    const listed = readBackSteps(card.result, card.stepRuns);
    const at = new Date().toISOString();
    const changes: Record<string, StepRun> = {};
    const failed: { step: ResultStep; found: string[] }[] = [];
    listed.forEach((step, i) => {
      const run = card.stepRuns[step.key]!;
      const entry = reported.find((r) => r.step === i + 1);
      if (!entry) {
        failed.push({ step, found: ["the reviewer didn't read it back."] });
        return;
      }
      changes[step.key] = entry.ok
        ? { ...withoutFails(run), state: "done", found: entry.found, readBy: "reviewer", link: entry.link ?? run.link, reason: null, at }
        : { ...run, state: "failed", found: entry.found, reason: entry.found[0] ?? "The reviewer didn't find it.", at };
      if (!entry.ok) failed.push({ step, found: entry.found });
    });
    const asks: { key: string; found: string }[] = [];
    const asked = new Set<string>();
    for (const { step, found } of failingBuildSteps(card.result, { ...card.stepRuns, ...changes }, failed)) {
      const run = changes[step.key] ?? card.stepRuns[step.key] ?? blankRun(at);
      const fails = (run.checkFails ?? 0) + 1;
      changes[step.key] = { ...run, checkFails: fails };
      if (fails >= STEP_ASK_AFTER) {
        asks.push({ key: step.key, found });
        asked.add(step.key);
      }
    }
    if (Object.keys(changes).length > 0) this.setRuns(cardId, changes, "check");
    // A step that waits for a yes, or for the landing, and that the last build report says ran.
    const lastBuild = this.db.eventsOf(cardId, ["build"]).at(-1)?.data as { steps?: unknown } | undefined;
    const ranSteps = Array.isArray(lastBuild?.steps) ? lastBuild!.steps as { step?: unknown; ran?: unknown }[] : [];
    const ranEarly = (card.result?.steps ?? []).filter((step, i) =>
      step.when !== "build" && ranSteps.some((s) => s.step === i + 1 && typeof s.ran === "string" && s.ran.trim() !== ""));
    return { bugs: stepBugs(card.result, { ...card.stepRuns, ...changes }, failed, ranEarly, asked), asks };
  }

  /** The card's Check round, landed and under way, with its issues, to the page. */
  private emitCheck(cardId: string): void {
    const card = this.requireCard(cardId);
    this.deps.hub.emit({
      type: "check.updated", cardId, check: card.check, checkRun: card.checkRun, issues: this.db.issuesFor(cardId),
    });
  }

  // ---------- Check's tester (docs/specs/2026-12-02-tester-in-check-for-web-apps.md) ----------

  /** The image store: `images`, or one in the hive's data folder, made on first use. The image routes use it too. */
  get images(): ImageStore {
    if (this.deps.images) return this.deps.images;
    this.ownImages ??= new ImageStore({ db: this.db, dir: join(this.dataDir(), "images"), log: (m) => this.log(m) });
    return this.ownImages;
  }

  /**
   * Claims the images your words name for the card, before or inside the write of the words, so a refusal ("An image
   * in it is gone.") stores nothing (docs/changelog/2026-12-23-pasted-images.md).
   */
  private claimImages(cardId: string, ...texts: unknown[]): void {
    for (const text of texts) if (typeof text === "string") this.images.claim(text, { kind: "card", id: cardId });
  }

  /** The cards' image ids, read before their rows go: the files are unlinked once the delete has committed. */
  private imagesOf(cardIds: readonly string[]): string[] {
    return cardIds.flatMap((id) => this.db.imagesOf("card", id));
  }

  /** The hive's data folder: `dataDir`, or a temporary one made on first use. */
  private dataDir(): string {
    if (this.deps.dataDir) return this.deps.dataDir;
    this.tempDataDir ??= mkdtempSync(join(tmpdir(), "hive-data-"));
    return this.tempDataDir;
  }

  /** Where a card's local data is set aside while the tester runs: `<data dir>/set-aside/<card>/`. */
  private setAsideFolder(cardId: string): string {
    return join(this.dataDir(), "set-aside", cardId);
  }

  /** The kept mockup's pages, relative to its folder; none for a mockup you didn't keep, or a Claude Design link. */
  private keptMockupPages(card: CardRow): string[] {
    if (!card.mockup?.kept) return [];
    return this.mockupFiles(card).filter((file) => /\.html?$/i.test(file));
  }

  /** The How-to-verify bullets of the card's spec as the worktree holds it now. */
  private bulletsOf(card: CardRow) {
    const spec = card.specPath && card.worktreePath ? readSpec(card.worktreePath, card.specPath).text : null;
    return howToVerify(spec);
  }

  /**
   * The tester's part of the round, once the reviewer's is in: the start's one seed first, then its plan, then its run
   * and session, or the round lands without it. A setup that's still running is waited for, as Build waits; the setup's
   * end starts the tester. A paused card starts nothing: Resume offers Retry, which starts the tester.
   */
  private async startTester(cardId: string): Promise<void> {
    if (this.gone(cardId)) return;
    const card = this.requireCard(cardId);
    const run = card.checkRun;
    if (card.lane !== "check" || !run?.reviewer || this.testerRuns.has(cardId) || card.paused) return;
    if (card.setup?.status === "running") {
      this.testerWaitsForSetup.add(cardId);
      this.addNote(cardId, "check", "The tester waits for the worktree's setup to finish.");
      return;
    }
    this.testerWaitsForSetup.delete(cardId);
    const bullets = this.bulletsOf(card);
    const plan = testerPlan({ setup: card.setup, bullets, mockupPages: this.keptMockupPages(card) });
    if (plan.kind !== "run") {
      this.addNote(cardId, "check", plan.kind === "no-page" ? plan.reason
        : plan.kind === "setup-failed" ? `${plan.reason} The tester doesn't run, so every How-to-verify bullet is yours to try.`
        : `${plan.reason} The tester doesn't run.`);
      this.landRound(cardId, {
        outcome: plan.kind, reason: plan.reason, summary: "", mockup: null, app: [], shared: [], issues: [],
        bullets: plan.kind === "setup-failed" ? unverified(bullets, plan.reason) : [],
      });
      return;
    }
    // Only a tester that runs is seeded for: a card whose tester never runs keeps Try it's seeding. The start's one seed
    // comes before the tester of the first round the reviewer passed, and before its set-aside, so
    // the put back keeps it (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md, When Check seeds). A
    // round with reviewer bugs goes back to Build anyway, so its tester runs unseeded; small bugs don't count. A card
    // whose route leaves out Try it seeds here too: the tester is then the only check of the bullets.
    if (run.reviewer.bugs.length === 0 && !card.seed) {
      const project = this.db.getProject(card.projectId)!;
      const seeds = seederPlan({ setup: card.setup, projectName: project.name });
      if (seeds.kind === "run") {
        await this.startSeeder(cardId, "check", { again: false });
        return;
      }
      this.setSeed(cardId, {
        state: "none", lane: "check", reason: seeds.reason, summary: null, made: [], where: null, rules: [],
        startedAt: null, endedAt: new Date().toISOString(), changed: [],
      });
      if (seeds.note) this.addNote(cardId, "check", seeds.note);
    }
    let role: Role;
    try {
      role = this.deps.role(TESTER);
    } catch (error) {
      this.addError(cardId, "check", `The tester couldn't start: ${sentence((error as Error).message)}`, ["retry", "move-on"]);
      return;
    }
    this.db.updateCard(cardId, { checkRun: { ...run, bullets, url: plan.open.url } });
    this.emitCheck(cardId);
    const id = randomUUID();
    this.db.insertSession({ id, cardId, lane: "check", role: TESTER, kind: role.kind, label: `round ${run.round}` });
    await this.runTesterTurn(cardId, id, (failures) => this.testerMessage(cardId, failures), this.turnOptions(TESTER));
  }

  /**
   * The one way a tester turn starts (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, One way to start
   * a tester turn). While the restart's gate is up, the card is paused or the plan's limit holds, no run begins: the turn
   * goes straight to startTurn, whose gates store it, and whatever starts it later comes back here. Otherwise the run
   * begins (beginTesterRun), and the gate, Pause and the limit are checked again: when one closed meanwhile, the run ends
   * first and startTurn stores the turn. `message` gets the processes that didn't come up.
   */
  private async runTesterTurn(
    cardId: string, sessionId: string, message: (failures: TesterRound["app"]) => string, options: TurnOptions,
  ): Promise<void> {
    if (this.gone(cardId)) return;
    const closed = () => {
      const card = this.db.getCard(cardId);
      return !!this.deps.gate?.up || !!card?.paused || !!this.hold.standing();
    };
    const start = () => this.startTurn(cardId, sessionId, message(this.appFailures.get(cardId) ?? []), options);
    const failed = async (error: unknown) => {
      await this.endTesterRun(cardId);
      if (this.gone(cardId)) return;
      this.endWait(cardId);
      this.addError(cardId, "check", `The tester couldn't start: ${sentence((error as Error).message)}`, ["retry", "move-on"]);
      this.settle(cardId);
    };
    if (closed()) {
      try {
        start();
      } catch (error) {
        await failed(error);
      }
      return;
    }
    // From here until its turn starts, Pause is refused and Park waits: the run is half up.
    for (;;) {
      const waitBegan = () => {
        const wait = this.db.getCard(cardId)?.waiting;
        return wait?.kind === "limit" ? wait.since : wait?.firstAt;
      };
      const before = waitBegan();
      const begin = this.beginTesterRun(cardId);
      const tracked = begin.catch(() => false);
      this.testerBegins.set(cardId, tracked);
      try {
        if (!(await begin)) {
          // The run ended before the turn: a wait it carried on from is over. Park clears its own, and a wait that began
          // meanwhile is the spec keeper's, which the round's end started.
          if (!this.parking.has(cardId) && waitBegan() === before) this.endWait(cardId);
          return;
        }
        // Deleted or parked while the app came up: the deletion, or Park after waiting for this begin, ends the run.
        if (this.gone(cardId)) return;
        if (!closed()) return start();
        // The gate went up, or the limit hit, while the app came up: the run ends first, then the turn is stored.
        await this.endTesterRun(cardId);
        if (this.gone(cardId)) return;
        if (closed()) return start();
        // The gate came down, or the limit lifted, while the run ended: it begins again.
      } catch (error) {
        return await failed(error);
      } finally {
        if (this.testerBegins.get(cardId) === tracked) this.testerBegins.delete(cardId);
      }
    }
  }

  /** A new run for the card, before anything of it starts. */
  private newTesterRun(cardId: string): TesterRun {
    const run: TesterRun = { abort: new AbortController(), output: mkdtempSync(join(tmpdir(), "hive-tester-")), setAside: false };
    this.testerRuns.set(cardId, run);
    return run;
  }

  /**
   * The tester's run begins: a copy an earlier run kept is put back first, then the card's ports are swept from inside
   * its worktree, its local data set aside, and its servers started and waited for. Never the run-once: it installs a
   * build or opens an emulator. True once the entry to open is up and the tester may run; false when the run ended
   * instead, with the round landed or a line written.
   */
  private async beginTesterRun(cardId: string): Promise<boolean> {
    // An earlier run still ending puts its data back first; a run is never reused.
    const ending = this.testerEnding.get(cardId);
    if (ending) await ending;
    const card = this.requireCard(cardId);
    const run = this.newTesterRun(cardId);
    const { signal } = run.abort;
    const worktree = card.worktreePath!;
    this.setState(cardId, "working");
    this.deps.hub.emit({ type: "turn.started", cardId });
    try {
      // A copy an earlier put back kept goes back first, so nothing is set aside over half-restored data.
      const folder = this.setAsideFolder(cardId);
      if (!(await this.putBackKept(cardId, "The local data an earlier run kept aside is back in the worktree."))) {
        throw new Error(`the local data an earlier run kept aside at ${folder} couldn't go back.`);
      }
      // The reviewer's leftovers, or a copy started by hand, can't pass for the app.
      if (card.port !== null) {
        await this.ports.stopListeners(cardPorts(card.port), worktree)
          .catch((error: unknown) => this.log(`Clearing the ports of card ${cardId} failed: ${String(error)}`));
      }
      stopIfAborted(signal);
      run.setAside = true;
      await setAside(worktree, folder, signal);
      stopIfAborted(signal);
      const now = this.requireCard(cardId);
      const entries = appEntries(now);
      const open = openStart(now.setup?.start ?? []);
      const openEntry = open ? entries[now.setup!.start.indexOf(open)] : undefined;
      this.apps.start(cardId, entries, worktree, (kind) => this.appChanged(cardId, kind));
      this.addNote(cardId, "check",
        `The worktree's local data is set aside, and the app is starting on port ${openEntry?.port ?? now.port} for the tester.`);
      await untilAborted(this.apps.settled(cardId), signal);
      stopIfAborted(signal);
      // A busy computer can take longer than the wait to start an app, and a second start is often warm. An app that
      // ended by itself isn't slow: it stays the bug it is (docs/changelog/2026-12-23-a-slow-app-gets-a-second-start.md).
      if (this.apps.status(cardId).some((p) => slowStart(p.reason))) {
        this.addNote(cardId, "check", "The app didn't come up in time, so the hive starts it once more.");
        await this.apps.clear(cardId);
        if (now.port !== null) {
          await this.ports.stopListeners(cardPorts(now.port), worktree)
            .catch((error: unknown) => this.log(`Clearing the ports of card ${cardId} failed: ${String(error)}`));
        }
        stopIfAborted(signal);
        this.apps.start(cardId, entries, worktree, (kind) => this.appChanged(cardId, kind));
        await untilAborted(this.apps.settled(cardId), signal);
        stopIfAborted(signal);
      }

      const status = this.apps.status(cardId);
      const procOf = (entry: AppEntry) => status.find((p) => p.what === entry.what && p.port === entry.port);
      // Each process that didn't come up is a bug; a refused one is a setup problem, not a bug.
      const failed = entries.filter((e) => !e.refused && procOf(e)?.state !== "running").map((e) => ({
        what: e.what, reason: procOf(e)?.reason ?? "It didn't start.", output: procOf(e)?.output ?? [],
      }));
      if (!openEntry || openEntry.refused || procOf(openEntry)?.state !== "running") {
        const reason = openEntry?.refused
          ? `The app wasn't started: ${openEntry.what}: ${openEntry.refused}`
          : `The app didn't start: ${openEntry?.what ?? "the page"}: ${(openEntry && procOf(openEntry)?.reason) ?? "it didn't come up."}`;
        await this.endTesterRun(cardId);
        if (this.gone(cardId)) return false;
        this.addNote(cardId, "check", `${reason} The tester doesn't run, so every How-to-verify bullet is yours to try.`);
        this.landRound(cardId, {
          outcome: "app-failed", reason, summary: "", mockup: null, app: failed, shared: [], issues: [],
          bullets: unverified(now.checkRun?.bullets ?? [], reason),
        });
        return false;
      }
      this.appFailures.set(cardId, failed);
      const bullets = testersBullets(now.checkRun?.bullets ?? []).length;
      const pages = this.keptMockupPages(now).length;
      this.addNote(cardId, "check", [
        bullets ? `The tester is checking the spec's ${count(bullets, "How-to-verify bullet", "How-to-verify bullets")} in a browser` : "",
        pages ? `${bullets ? ", and" : "The tester is comparing"} the kept mockup's ${count(pages, "page", "pages")}` : "",
        ".",
      ].join(""));
      return true;
    } catch (error) {
      const stopped = signal.aborted;
      await this.endTesterRun(cardId);
      if (this.gone(cardId)) return false;
      if (stopped) this.onTesterEnded(cardId, { kind: "ok", interrupted: true }, true);
      else {
        this.addError(cardId, "check", `The tester couldn't start: ${sentence((error as Error).message)}`, ["retry", "move-on"]);
      }
      return false;
    }
  }

  /**
   * The tester's run ends: the app is stopped and forgotten, the ports swept again, and the local data put back. A
   * put back that fails leaves its copy and a note, and the round still lands; the next run, or the next startup, puts
   * it back first. With `drop` (Delete, or a card being deleted) nothing is put back and the copy goes, since the
   * worktree goes too. With `keep` (Park) nothing is put back and the copy stays: Park drops it once the worktree is
   * gone, and puts it back if the Park fails with the worktree whole. An end while another runs waits for that one.
   */
  private endTesterRun(cardId: string, opts: { finished?: boolean; drop?: boolean; keep?: boolean } = {}): Promise<void> {
    const ending = this.testerEnding.get(cardId);
    if (ending) return ending;
    const run = this.testerRuns.get(cardId);
    if (!run) return Promise.resolve();
    const end: Promise<void> = this.endRun(cardId, run, opts).finally(() => {
      if (this.testerEnding.get(cardId) === end) this.testerEnding.delete(cardId);
    });
    this.testerEnding.set(cardId, end);
    return end;
  }

  private async endRun(
    cardId: string, run: TesterRun, { finished = false, drop = false, keep = false }: { finished?: boolean; drop?: boolean; keep?: boolean },
  ): Promise<void> {
    run.abort.abort();
    try {
      await this.apps.clear(cardId).catch((error: unknown) => this.log(`Stopping the app of card ${cardId} failed: ${String(error)}`));
      const card = this.db.getCard(cardId);
      if (drop || !card || this.deleting.has(cardId) || !card.worktreePath) {
        await this.removeQuietly(this.setAsideFolder(cardId));
        return;
      }
      if (keep) return;
      if (card.port !== null) {
        await this.ports.stopListeners(cardPorts(card.port), card.worktreePath)
          .catch((error: unknown) => this.log(`Clearing the ports of card ${cardId} failed: ${String(error)}`));
      }
      if (!run.setAside) return;
      const folder = this.setAsideFolder(cardId);
      const back = putBack(card.worktreePath, folder);
      this.putBacks.set(cardId, back);
      try {
        await back;
        this.addNote(cardId, card.lane,
          `${finished ? "The tester is done. " : ""}The app is stopped, and the worktree's local data is back as the build left it.`);
      } catch (error) {
        this.addNote(cardId, card.lane,
          `Putting the local data back failed: ${sentence((error as Error).message)} The copy is kept at ${folder}.`);
      } finally {
        if (this.putBacks.get(cardId) === back) this.putBacks.delete(cardId);
      }
    } finally {
      // The run is over before anything that can fail: a folder Windows still holds never keeps the card working.
      if (this.testerRuns.get(cardId) === run) this.testerRuns.delete(cardId);
      await this.removeQuietly(run.output);
    }
  }

  /** Removes a folder, tried again while Windows holds a file; a removal that still fails is only logged. */
  private async removeQuietly(path: string): Promise<void> {
    try {
      await removeHeld(path);
    } catch (error) {
      this.log(`Removing ${path} failed: ${String(error)}`);
    }
  }

  /** What the tester is told: the round, the numbered bullets, the app, the test data, the kept mockup, the issues. */
  private testerMessage(cardId: string, failures: TesterRound["app"]): string {
    const card = this.requireCard(cardId);
    const run = card.checkRun!;
    const bullets = testersBullets(run.bullets ?? []);
    const others = (run.bullets ?? []).length - bullets.length;
    const entries = appEntries(card);
    const open = openStart(card.setup?.start ?? []);
    const openIndex = open ? card.setup!.start.indexOf(open) : -1;
    const pages = this.keptMockupPages(card);
    const hive = this.deps.hiveUrl ?? "http://localhost:4317";
    const shared = card.setup?.shared ?? [];
    const onCard = this.db.issuesFor(cardId).filter((i) => i.status !== "sent").map((i) => `${i.where}: ${i.problem}`);
    const reviewers = (run.reviewer?.issues ?? []).map((i) => `${i.where}: ${i.problem}`);
    const link = (page: string) => `${hive}/api/cards/${card.id}/mockup/${page.split("/").map(encodeURIComponent).join("/")}`;
    return [
      `Check round ${run.round} for the card "${card.title}". The reviewer has read the branch. Check the spec's ` +
        `How-to-verify bullets in your browser on the card's app${pages.length ? ", compare the kept mockup's pages with it," : ""} ` +
        `and end with your report. The spec is at ${card.specPath}.`,
      "",
      ...(bullets.length
        ? [
            "Your How-to-verify bullets, numbered as the hive read them from the spec. Report on each by its number:",
            "",
            ...bullets.map(({ bullet, n }) => `${n}. ${bullet.markdown.split("\n").join("\n   ")}`),
            ...(others
              ? ["", `The spec's other ${count(others, "bullet is", "bullets are")} for a test or for the person. Leave them out.`]
              : []),
          ]
        : [`${others ? "No How-to-verify bullet is yours" : "The spec has no How-to-verify bullets"}: compare the kept ` +
            "mockup, and report no bullets."]),
      "",
      "The app: the hive started it from the setup's commands, on the card's ports, and stops it when your turn ends. " +
        "Don't start, stop or restart it.",
      ...entries.map((e, i) =>
        `- ${e.what}${e.url ? `: ${e.url}` : e.port !== null ? `, on port ${e.port}` : ""}` +
          `${i === openIndex ? " (the one to open)" : ""}${e.refused ? ` (not started: ${e.refused})` : ""}`),
      ...(failures.length
        ? [
            "",
            "These processes didn't come up. Each is already a bug for the developer: check what you can without them.",
            ...failures.map((f) => `- ${f.what}: ${f.reason}`),
          ]
        : []),
      ...testDataBlock(card.seed, !!run.seeded),
      "",
      ...(pages.length
        ? [
            "The kept mockup's pages, on the hive's mockup route. Open each in your browser and compare it with the app. " +
              "Where the spec's words differ from the mockup, the words win. Each difference is a spec issue, never a fail.",
            ...pages.map((page) => `- ${link(page)}`),
          ]
        : ["There's no kept mockup to compare, so leave `mockup` empty."]),
      ...(shared.length
        ? [
            "",
            "Shared with the person's checkout, as the setup reports it. Undo what you create there where you can, and " +
              "list every change you made there in `shared`, with whether you undid it:",
            list(shared),
          ]
        : []),
      "",
      "Spec issues already on the card, the reviewer's of this round included. Don't report them again:",
      list([...onCard, ...reviewers]),
      ...this.askedInTryIt(card, "reviewer"),
    ].join("\n");
  }

  private onTesterEnded(cardId: string, outcome: TurnOutcome, stopped: boolean): void {
    const fail = (message: string, actions: LaneErrorAction<"check">[]) => this.addError(cardId, "check", message, actions);
    if (stopped || (outcome.kind === "ok" && outcome.interrupted)) return fail("The tester was stopped.", ["retry"]);
    if (outcome.kind === "error") {
      // A hook that blocked the message blocks it again on Retry: the way out a missing report offers is offered too.
      const blocked = outcome.blockedByHook !== undefined;
      return fail(outcome.line ?? `The tester failed: ${outcome.message}`, blocked ? ["retry", "move-on"] : ["retry"]);
    }
    // A tester that can't check, or can't report, may do so every time: Move on lands the round as it stands.
    const report = parseTesterReport(outcome.report);
    if (!report) return fail("The tester didn't return a report.", ["retry", "move-on"]);
    if (report.status === "blocked") return fail(`The tester couldn't check the bullets: ${report.reason}`, ["retry", "move-on"]);
    const run = this.requireCard(cardId).checkRun;
    this.landRound(cardId, {
      outcome: "checked", reason: "", summary: report.summary, bullets: joinBullets(run?.bullets ?? [], report.bullets),
      mockup: report.mockup.trim() || null, app: this.appFailures.get(cardId) ?? [], shared: report.shared,
      issues: report.issues,
    });
  }

  /**
   * Check's tester waited for this setup: it starts now, whether the setup finished or not, as Build's developer does.
   * One you stopped while it waited is stopped instead, after the setup's own note, so its line and Retry come last.
   */
  private testerAfterSetup(cardId: string): void {
    if (!this.testerWaitsForSetup.delete(cardId)) return;
    const stopped = this.testerStopWaits.delete(cardId);
    if (this.requireCard(cardId).lane !== "check") return;
    if (stopped) {
      this.onTesterEnded(cardId, { kind: "ok", interrupted: true }, true);
      this.settle(cardId);
      return;
    }
    void this.handOff(cardId, () => this.startTester(cardId));
  }

  /**
   * The round lands in one transaction, as the reviewer's alone did: both roles' issues with `foundIn: "check"`,
   * `Card.check` with the tester's part and its own issues, the `check` event with the reviewer's issues as its own,
   * `checkRun` cleared, and the move from every bug of the round (`roundBugs`). Small bugs never fail it. With
   * `move: false` (Move on past a tester that didn't finish) the round is only stored.
   */
  private landRound(cardId: string, tester: TesterRound, { move = true } = {}): void {
    this.appFailures.delete(cardId);
    this.testerWaitsForSetup.delete(cardId);
    this.testerStopWaits.delete(cardId);
    const card = this.requireCard(cardId);
    const run = card.checkRun;
    if (!run?.reviewer) {
      this.log(`Card ${cardId} has no Check round under way to land.`);
      return;
    }
    const check: CheckRound = {
      round: run.round, summary: run.reviewer.summary, bugs: run.reviewer.bugs, smallBugs: run.reviewer.smallBugs, tester,
      ...(run.reviewer.stepBugs?.length ? { stepBugs: run.reviewer.stepBugs } : {}),
    };
    const reviewerIssues = run.reviewer.issues;
    const reported = [...reviewerIssues, ...tester.issues];
    const bugs = roundBugs(check);
    // The tester's share leaves out the step bugs, which are the reviewer's read-backs.
    const testerBugs = bugs.length - check.bugs.length - (check.stepBugs?.length ?? 0);
    const found = `${count(bugs.length, "bug", "bugs")}${fromTesterWords(testerBugs, bugs.length)}`;
    const passed = testerPassedWords(tester);
    const before = this.db.issuesFor(cardId);
    // This round's issues are open too: they're stored with the round below.
    const openIssues = before.filter((i) => i.status === "open").length + reported.length;
    // A step that failed in a second round asks you, as a spec issue that waits
    // (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The round that asks).
    const asks = (run.reviewer.stepAsks ?? []).filter((ask) =>
      !before.some((i) => i.status === "waiting" && i.where === STEP_WHERE + this.stepName(card, ask.key)));
    // An issue waiting for your answer keeps a passing round in Check, where its question is asked.
    const waitingIssues = before.filter((i) => i.status === "waiting").length + asks.length;
    const stepAsked = (run.reviewer.stepAsks?.length ?? 0) > 0;
    const to = move
      ? laneAfterCheck("done", bugs.length, check.round, card.shipAfterCheck, openIssues, routeSkip(card.route), waitingIssues, stepAsked)
      : "check";
    // The round's bugs wait on `Card.check` for your answer, and go to Build with it.
    const held = move && bugs.length > 0 && to === "check" && stepAsked;
    const fail = (message: string, actions: LaneErrorAction<"check">[]) => this.addError(cardId, "check", message, actions);
    const developer = this.db.getSessionFor(cardId, "build", LANE_ROLE.build!);
    let judge: SpecIssue[] = [];
    // The round and the move land together, so a restart can't fall between them. Going back to Build clears the
    // build report and the developer's last message, as every entry to Build does, so a restart before the developer
    // starts offers "Build hasn't started yet" and its Retry starts it with these bugs.
    this.db.transaction(() => {
      for (const issue of reported) this.db.addIssue(cardId, { foundIn: "check", ...issue });
      for (const ask of asks) this.raiseStepIssue(card, ask);
      // The reviewer's issues are the round's own; the tester's ride in its part, so the page can tell them apart.
      this.db.addEvent(cardId, "check", { ...check, issues: reviewerIssues }, randomUUID());
      if (!move) {
        this.db.updateCard(cardId, { check, checkRun: null });
      } else if (bugs.length === 0) {
        // A passing round verifies every code fix it was asked to check.
        const issues = this.db.issuesFor(cardId);
        this.db.setIssueStatus(issues.filter((i) => i.status === "sent").map((i) => i.id), "fixed");
        // Open spec issues are judged before the card moves on, while it stays in Check
        // (docs/specs/2026-11-28-spec-keeper.md, The batch).
        if (to === "check") {
          judge = issues.filter((i) => i.status === "open");
          this.addNote(cardId, "check", `Round ${check.round}: no bugs.${passed}`);
          this.db.updateCard(cardId, { check, checkRun: null });
        } else {
          this.addNote(cardId, "check", `Round ${check.round}: no bugs.${passed}${to === "ship" ? ` ${this.toShipWords(card)}` : ""}`);
          // Reaching Try it ends an open amendment's trip (docs/specs/2026-11-28-try-it-send-back.md).
          this.db.updateCard(cardId, {
            check, checkRun: null, lane: to, shipAfterCheck: false, ...(to === "tryit" ? { amendment: null } : {}),
          });
        }
      } else if (to === "build") {
        this.addNote(cardId, "check", `Round ${check.round} found ${found}. Back to the developer.`);
        this.db.updateCard(cardId, { check, checkRun: null, lane: to, build: null });
        if (developer) this.db.updateSession(developer.id, { lastMessage: null });
      } else if (held) {
        // No developer starts and no round limit stops the card: the step's question is the way on.
        const names = (run.reviewer!.stepAsks ?? []).map((ask) => `“${this.stepName(card, ask.key)}”`);
        const others = `${count(bugs.length, "other bug", "other bugs")} ${bugs.length === 1 ? "goes" : "go"}`;
        this.addNote(cardId, "check", `Round ${check.round}: ${names.join(" and ")} failed in Check a second time. ` +
          `${names.length === 1 ? "Its question waits" : "Their questions wait"} here. The round's ${others} to Build ` +
          "with your answer, unless you answer Back to Spec.");
        this.db.updateCard(cardId, { check: { ...check, held: true }, checkRun: null });
      } else {
        this.db.updateCard(cardId, { check, checkRun: null });
        fail(`Round ${check.round} still found ${found}, and Check runs only ${CHECK_ROUNDS} rounds without you. Back ` +
          "to Build gives the developer one more round; Move on takes the card to Try it as built.",
        ["back-to-build", "move-on"]);
      }
    });
    // A round that stops the card leaves it in Check, so the page wouldn't refetch the round or its issues.
    this.emitCheck(cardId);
    this.emitCard(cardId);
    if (asks.length > 0) this.emitIssues(cardId);
    if (!move) return;
    if (held) return this.askWaitingIssues(cardId);
    if (judge.length > 0) return this.startKeeper(cardId, "batch", judge);
    if (to === "check" && bugs.length === 0) {
      // Only issues that wait for you: their question is the card's way on.
      this.addNote(cardId, "check", KEEPER_QUESTION_WAITS);
      return this.askWaitingIssues(cardId);
    }
    if (to === "ship") {
      void this.stopCardServers(cardId, "check");
      this.landSoon(cardId);
    }
    if (to === "tryit") {
      this.tryItNote(cardId);
      void this.openTryIt(cardId, () => this.stopCardServers(cardId, "check"))
        .catch((error: unknown) => this.log(`Opening Try it for card ${cardId} failed: ${String(error)}`));
    }
    if (to === "build") {
      void this.startDeveloper(cardId)
        .catch((error: unknown) => this.log(`Starting the developer of card ${cardId} failed: ${String(error)}`));
    }
  }

  /**
   * Entering Try it from a round the tester ran in: how many bullets it passed, and how many are yours; and the small
   * bugs the last round left, since no trip to Build carries them now.
   */
  private tryItNote(cardId: string): void {
    const card = this.db.getCard(cardId);
    const check = card?.check;
    const tester = check?.tester;
    if (tester && tester.bullets.length > 0) {
      const total = tester.bullets.length;
      const passed = tester.bullets.filter((b) => b.result === "pass").length;
      const yours = total - passed;
      this.addNote(cardId, "tryit", passed === 0
        ? `The tester passed none of the ${count(total, "How-to-verify bullet", "How-to-verify bullets")}, so ` +
          `${total === 1 ? "it's" : `all ${total} are`} yours to try. The test guide says why.`
        : yours === 0
          ? `The tester passed all ${count(total, "How-to-verify bullet", "How-to-verify bullets")}. The test guide lists them.`
          : `The tester passed ${passed} of the ${total} How-to-verify bullets. ${yours} ${yours === 1 ? "is" : "are"} ` +
            "yours to try, in the test guide.");
    }
    const yours = card ? this.bulletsOf(card).filter((b) => b.by === "you").length : 0;
    if (check && yours > 0) {
      this.addNote(cardId, "tryit", `The spec leaves ${count(yours, "How-to-verify bullet", "How-to-verify bullets")} to you.`);
    }
    const small = check?.smallBugs?.length ?? 0;
    if (small > 0) {
      this.addNote(cardId, "tryit",
        `Check left ${count(small, "small bug", "small bugs")} as ${small === 1 ? "it is" : "they are"}: ` +
          `${small === 1 ? "it's" : "they're"} listed under Check. Send back can ask for any of them.`);
    }
  }

  // ---------- the spec keeper (docs/specs/2026-11-28-spec-keeper.md) ----------

  /**
   * A keeper turn's options: the spec writer's, plus the report its kind ends with: the keeper's on a turn that judges,
   * the feedback reader's on a Send back pick, none on an `answers` turn.
   */
  private keeperOptions(judging: KeeperJudging): TurnOptions {
    // Each rides with its own role file's effort; an `answers` turn is the spec keeper's.
    const rider = judging.kind === "send-back" ? FEEDBACK_READER : SPEC_KEEPER;
    const options = { ...this.turnOptions(LANE_ROLE.spec!), ...this.effortOf(rider) };
    if (judging.kind === "answers") return options;
    return { ...options, outputFormat: ROLE_TURNS[rider]!.report };
  }

  /**
   * A keeper turn that judges: the batch once Check passes, the batch as built after Move on, or a blocked build's
   * reason. It's a turn in the spec writer's session, with the keeper's instructions at the top of its message, since
   * the session keeps the system prompt of its first turn. `Card.judging` stays set until it succeeds.
   */
  private startKeeper(cardId: string, kind: "batch" | "as-built" | "blocking", issues: SpecIssue[]): void {
    if (this.gone(cardId)) return;
    const card = this.requireCard(cardId);
    const judging: KeeperJudging = { kind, issueIds: issues.map((i) => i.id) };
    this.db.updateCard(cardId, { judging });
    const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!);
    let built = false;
    try {
      if (!writer) throw new Error("This card has no spec writer to judge its issues.");
      const message = this.keeperMessage(card, kind, issues);
      built = true;
      this.addNote(cardId, card.lane,
        `The spec keeper is judging ${count(issues.length, "spec issue", "spec issues")}${kind === "as-built" ? " as built" : ""}.`);
      this.startTurn(cardId, writer.id, message, this.keeperOptions(judging));
    } catch (error) {
      // A message that was never built leaves no last message, so Retry builds it again instead of re-sending the
      // writer's earlier one.
      if (writer) this.db.updateSession(writer.id, { turnRunning: false, ...(built ? {} : { lastMessage: null }) });
      this.setState(cardId, "needs-you");
      this.keeperFailed(cardId, `The spec keeper couldn't start: ${sentence((error as Error).message)}`);
    }
  }

  private keeperMessage(card: CardRow, kind: "batch" | "as-built" | "blocking", issues: SpecIssue[]): string {
    const role = this.deps.role(SPEC_KEEPER); // a broken role file fails here, before the turn
    const ids = new Set(issues.map((i) => i.id));
    const earlier = this.db.issuesFor(card.id).filter((i) => i.judgment && !ids.has(i.id));
    const describe = (i: SpecIssue) =>
      [`- id ${i.id}, found in ${i.foundIn}`, `  Section: ${i.where}`, `  Problem: ${i.problem}`, `  Built: ${i.guess}`]
        .join("\n");
    return [
      role.instructions,
      "",
      ...this.riderLines(card.projectId, SPEC_KEEPER),
      kind === "blocking"
        ? "The developer is blocked and has stopped. Judge the problem it reported:"
        : kind === "as-built"
          ? "The person moved the card on to Try it as built. Judge these spec issues:"
          : "Check passed. Judge these spec issues:",
      "",
      issues.map(describe).join("\n"),
      "",
      "Issues judged earlier on this card, for marking a repeat:",
      earlier.length
        ? earlier.map((i) => `- id ${i.id}: ${i.where}: ${i.problem} (you judged it ${i.judgment!.verdict})`).join("\n")
        : "- (none)",
      "",
      // The card's base is a fetched origin/main when there's a remote, so a stale local main would show changes that
      // aren't the card's (docs/specs/2026-11-28-spec-keeper.md, The batch: `git diff <base>...HEAD`).
      `The spec is ${card.specPath}. Read the branch against the base it was built on, in your working folder: ` +
        "`git diff origin/main...HEAD` if the repo has an origin remote, otherwise `git diff main...HEAD`.",
      `Today is ${(this.deps.today ?? localDate)()}, for the Amendments lines.`,
      ...(kind === "blocking" ? [] : this.askedInTryIt(card, "keeper")),
      "",
      // The keeper phrases the two choices for the buttons the person will see on this turn's question
      // (docs/specs/2026-11-29-readable-spec-keeper-questions.md, The keeper's report).
      "Write `plain` for every judgment, for the person. If it comes to them, their choices are " +
        (kind === "blocking"
          ? "\"Change the spec\" (`specChanges`) and \"Keep the spec\" (`codeChanges`)."
          : "\"Keep it as built\" (`specChanges`) and \"Change the code\" (`codeChanges`)."),
      "",
      "End with your report: one judgment for each issue above, by its id.",
    ].join("\n");
  }

  /**
   * What you asked for in Try it, for Check's reviewer and the keeper, so a change you asked for isn't undone as a
   * mismatch: every piece of feedback on the card, oldest first, and the amendment under way
   * (docs/specs/2026-11-28-try-it-send-back.md, What the reviewer and the keeper are told).
   */
  /** The cards an idea waited for that still exist, as the page orders them, for the product owner's first message. */
  private earlierCards(card: CardRow): EarlierCard[] {
    return this.waitLinks(card).flatMap(({ id }): EarlierCard[] => {
      const named = this.db.getCard(id);
      if (!named) return [];
      const feedback = this.db.eventsOf(id, ["feedback"]).map((r) => String(r.data.text ?? "")).filter(Boolean);
      const project = named.projectId === card.projectId ? undefined : this.db.getProject(named.projectId);
      return [{
        title: named.title, specPath: named.specPath, feedback,
        ...(project ? { elsewhere: { project: project.name, path: project.path, commit: named.landed?.commit ?? null } } : {}),
      }];
    });
  }

  private askedInTryIt(card: CardRow, who: "reviewer" | "keeper"): string[] {
    const asked = this.db.eventsOf(card.id, ["feedback"]).map((r) => String(r.data.text ?? "")).filter(Boolean);
    if (asked.length === 0) return [];
    const amendment = this.openAmendment(card);
    return [
      "",
      who === "reviewer"
        ? "What the person asked for in Try it, oldest first; later words win over earlier ones. A difference from the " +
          "spec that they asked for is still a spec issue, so the spec catches up: say in it that they asked for it."
        : "What the person asked for in Try it, oldest first; later words win over earlier ones. It stands where the " +
          "spec doesn't already settle the point: an issue that is one of these is `spec-wrong` and `minor`. Where an " +
          "amendment or a later answer settled a point differently, the spec wins.",
      list(asked),
      ...(amendment ? [`This round carries Amendment ${amendment.n}: ${sentence(amendment.summary ?? amendment.words)}`] : []),
    ];
  }

  /** The end of a keeper turn, whichever kind it was. */
  private async onKeeperEnded(cardId: string, outcome: TurnOutcome, stopped: boolean): Promise<void> {
    const judging = this.requireCard(cardId).judging!;
    if (stopped || (outcome.kind === "ok" && outcome.interrupted)) return this.keeperFailed(cardId, "The spec keeper was stopped.");
    if (outcome.kind === "error") return this.keeperFailed(cardId, outcome.line ?? `The spec keeper failed: ${outcome.message}`);
    if (judging.kind === "answers") return this.onAnswersEnded(cardId, judging);
    if (judging.kind === "send-back") return this.onSendBackEnded(cardId, outcome.report);
    const report = parseKeeperReport(outcome.report, judging.issueIds);
    if (!report) return this.keeperFailed(cardId, "The spec keeper didn't judge every issue.");
    if (report.status === "blocked") return this.keeperFailed(cardId, `The spec keeper couldn't judge: ${report.reason}`);
    // A keeper turn that leaves the result unreadable isn't committed (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
    const unread = this.resultUnread(this.requireCard(cardId));
    if (unread) return this.keeperFailed(cardId, unread);
    await this.commitSpecChange(cardId);
    if (this.gone(cardId)) return;
    this.keeperResult(cardId);
    if (judging.kind === "blocking") return this.afterBlockingJudged(cardId, report.judgments[0]!);
    await this.afterBatchJudged(cardId, judging.kind, report.judgments);
  }

  /**
   * A keeper turn that failed: Retry sends the same message again, since `Card.judging` stays set. In Check, Move on
   * takes the card on past it, its issues not judged; in Build, Back to Spec stays the way out of a blocked build.
   */
  private keeperFailed(cardId: string, message: string): void {
    const card = this.requireCard(cardId);
    const lane = card.lane;
    // A failed Send back pick offers both lanes for your words (docs/specs/2026-11-28-try-it-send-back.md).
    // Your answers in Check go nowhere until the spec has them, so a failed answers turn there offers only Retry
    // (docs/specs/2026-11-28-keeper-questions-in-check.md).
    const answers = card.judging?.kind === "answers";
    const actions: ErrorAction[] = lane === "check" ? (answers ? ["retry"] : ["retry", "move-on"])
      : lane === "build" ? ["retry", "back-to-spec"]
      : card.judging?.kind === "send-back" ? ["retry", "back-to-build", "back-to-spec"] : ["retry"];
    this.addError(cardId, lane, message, actions);
  }

  /**
   * The keeper's change to the spec, committed alone. git refuses a one-file commit during a merge, so a change made
   * while a blocked build's merge is unfinished goes in with the merge commit or the next checkpoint, and the hive says
   * so in a note (docs/specs/2026-12-18-spec-keeper-commit-during-merge.md).
   */
  private async commitSpecChange(cardId: string): Promise<void> {
    const card = this.requireCard(cardId);
    if (!card.worktreePath || !card.specPath) return;
    try {
      if (await this.deps.git.mergeInProgress(card.worktreePath)) {
        if (await this.deps.git.diffFile(card.worktreePath, "HEAD", card.specPath)) {
          this.addNote(cardId, card.lane,
            "The spec keeper's change to the spec isn't committed: the merge of main is unfinished. " +
            "It goes in with the merge commit or the next checkpoint.");
        }
        return;
      }
      await this.deps.git.commitFile(card.worktreePath, card.specPath, `Spec keeper: ${card.title}`);
    } catch (error) {
      this.addNote(cardId, card.lane,
        `The spec keeper's change to the spec couldn't be committed: ${sentence((error as Error).message)} It goes in with the next checkpoint.`);
    }
  }

  /** A judged batch: store each judgment with what it leads to, then move the card as plain code decides. */
  private async afterBatchJudged(
    cardId: string, kind: "batch" | "as-built", judgments: ({ issueId: string } & IssueJudgment)[],
  ): Promise<void> {
    const card = this.requireCard(cardId);
    const fates = new Map(judgments.map((j) => [j.issueId, fateOf(j, kind, card.keeperRounds)] as const));
    const all = [...fates.values()];
    const severe = all.includes("severe");
    // An earlier batch's issue still waiting for you keeps the card in Check, asking, whatever this batch found.
    const waitingBefore = this.db.issuesFor(cardId).some((i) => i.status === "waiting" && !fates.has(i.id));
    const to = laneAfterJudging(all, card.shipAfterCheck, routeSkip(card.route), waitingBefore);
    // A batch stopped on a severe issue acts on nothing else yet: Move on asks the rest, Back to Spec settles them. A
    // batch that asks you holds its code fixes back as judged until your answers, which send them on with yours.
    const statusOf = (fate: IssueFate): IssueStatus =>
      fate === "fix" ? (severe || to === "ask" ? "judged" : "sent") : fate === "waits" ? (severe ? "judged" : "waiting") : fate;
    const fixIds = judgments.filter((j) => fates.get(j.issueId) === "fix").map((j) => j.issueId);
    const developer = this.db.getSessionFor(cardId, "build", LANE_ROLE.build!);
    const tally = (fate: IssueFate) => all.filter((f) => f === fate).length;
    this.db.transaction(() => {
      for (const { issueId, ...judgment } of judgments) {
        const flips = judgment.repeats ? this.db.flipsOf(judgment.repeats) + 1 : 0;
        this.db.judgeIssue(issueId, judgment, statusOf(fates.get(issueId)!), flips);
      }
      this.db.addEvent(cardId, "judged", { kind, judgments }, randomUUID());
      this.db.updateCard(cardId, { judging: null });
      const parts = [
        tally("spec-fixed") && `${count(tally("spec-fixed"), "spec fix", "spec fixes")}`,
        tally("fix") && `${count(tally("fix"), "code fix", "code fixes")}`,
        tally("waits") && `${tally("waits")} for you`,
        tally("no-change") && `${tally("no-change")} with no change`,
      ].filter(Boolean);
      if (to === "ask") {
        // Where the card goes after your answers, said before you give them (After your answers).
        const fixCount = tally("fix");
        const then = fixCount > 0
          ? `goes to Build with the spec keeper's ${count(fixCount, "code fix", "code fixes")}`
          : `goes back to Build if you ask for a code change, otherwise ${card.shipAfterCheck ? "back to Ship"
            : laneAfterCheckPasses(false, routeSkip(card.route)) === "ship" ? "on to Ship" : "on to Try it"}`;
        this.addNote(cardId, "check",
          `The spec keeper judged the issues: ${parts.join(", ")}. The card waits here for your answer, then ${then}.`);
      } else if (!severe) {
        this.addNote(cardId, "check", `The spec keeper judged the issues: ${parts.join(", ")}.`);
      }
      if (to === "build") {
        this.addNote(cardId, "check", "The code fixes go to the developer, and Check starts again at round 1.");
        this.db.updateCard(cardId, {
          lane: "build", build: null, check: null, keeperRounds: card.keeperRounds + 1,
          keeperFixes: { from: "check", ids: fixIds },
        });
        if (developer) this.db.updateSession(developer.id, { lastMessage: null });
      } else if (to === "check") {
        const issue = judgments.find((j) => j.level === "severe")!;
        const where = this.db.issuesFor(cardId).find((i) => i.id === issue.issueId)?.where ?? "";
        this.addError(cardId, "check",
          `The spec keeper found a severe issue in ${where}: ${sentence(issue.reason)}` +
            (issue.recommendation ? ` It recommends: ${sentence(issue.recommendation)}` : "") +
            ` ${WAYS_OUT} Move on takes the card on as built, and the issues are put to you here first.`,
          ["back-to-spec", "back-to-refine", "narrow", "drop", "move-on"], WAY_OUT_ACTION[issue.wayOut ?? "spec"]);
      } else if (to === "ship") {
        this.addNote(cardId, "check", this.toShipWords(card));
        this.db.updateCard(cardId, { lane: "ship", shipAfterCheck: false });
      }
    });
    this.emitIssues(cardId);
    this.emitCard(cardId);
    if (to === "build") {
      void this.startDeveloper(cardId)
        .catch((error: unknown) => this.log(`Starting the developer of card ${cardId} failed: ${String(error)}`));
    } else if (to === "ask") {
      this.askWaitingIssues(cardId);
    } else if (to === "tryit") {
      await this.moveToTryIt(cardId, "check");
    } else if (to === "ship") {
      await this.stopCardServers(cardId, "check");
      this.landSoon(cardId);
    }
  }

  /** The keeper judged a blocked build's reason: plain code decides what follows (A blocked build). */
  private afterBlockingJudged(cardId: string, judgment: { issueId: string } & IssueJudgment): void {
    const card = this.requireCard(cardId);
    const { issueId, ...j } = judgment;
    const next = afterBlocking(j);
    const status: IssueStatus = next === "stop" ? "severe" : next === "fall-back" ? "no-change" : next === "ask"
      ? "waiting" : next === "spec-fixed" ? "spec-fixed" : "sent";
    this.db.transaction(() => {
      this.db.judgeIssue(issueId, j, status, j.repeats ? this.db.flipsOf(j.repeats) + 1 : 0);
      this.db.addEvent(cardId, "judged", { kind: "blocking", judgments: [judgment] }, randomUUID());
      this.db.updateCard(cardId, { judging: null });
    });
    this.emitIssues(cardId);
    const issue = this.db.issuesFor(cardId).find((i) => i.id === issueId)!;
    switch (next) {
      case "stop":
        this.addError(cardId, "build",
          `The spec keeper found the block severe: ${sentence(j.reason)}` +
            (j.recommendation ? ` It recommends: ${sentence(j.recommendation)}` : "") + ` ${WAYS_OUT}`,
          ["back-to-spec", "back-to-refine", "narrow", "drop"], WAY_OUT_ACTION[j.wayOut ?? "spec"]);
        return;
      case "fall-back":
        this.addError(cardId, "build",
          `The developer couldn't build this: ${sentence(issue.problem)} The spec keeper: ${sentence(j.reason)}`,
          ["retry", "back-to-spec"]);
        return;
      case "ask":
        this.askBlocking(cardId, issue);
        return;
      case "spec-fixed":
        this.resumeDeveloper(cardId,
          `The spec keeper changed the spec: ${sentence(j.reason)} Read ${card.specPath} again where it changed, then ` +
            "carry on and end with your report.");
        return;
      case "carry-on":
        this.resumeDeveloper(cardId, `The spec stands: ${sentence(j.reason)} Carry on, then end with your report.`);
    }
  }

  /** The same developer carries on after the keeper settled what blocked it. */
  private resumeDeveloper(cardId: string, message: string): void {
    const developer = this.db.getSessionFor(cardId, "build", LANE_ROLE.build!);
    try {
      if (!developer) throw new Error("This card has no developer to carry on.");
      this.startTurn(cardId, developer.id, message + this.heldStepsLine(cardId), this.turnOptions(LANE_ROLE.build!));
    } catch (error) {
      if (developer) this.db.updateSession(developer.id, { turnRunning: false });
      this.setState(cardId, "needs-you");
      this.addError(cardId, "build", `The developer couldn't carry on: ${sentence((error as Error).message)}`,
        ["retry", "back-to-spec"]);
    }
  }

  /**
   * One question about an issue the keeper puts to you; its choice is the first option. With the keeper's plain words
   * the question is the headline and each option says what it means for this issue, and the page gets the issue
   * itself to lay out (docs/specs/2026-11-29-readable-spec-keeper-questions.md, The question item). Without them it's
   * built as before plain words, with no `explained` entry.
   */
  private keeperQuestion(
    card: CardRow, issue: SpecIssue, n: number, onBlockedBuild: boolean, issues: SpecIssue[],
  ): { question: Question; explained: ExplainedIssue | null } {
    const j = issue.judgment!;
    // A `build` step that failed in Check twice: the four ways out, none recommended, since the hive can't tell which
    // fits (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The question). Plain text: the question
    // card shows a keeper item's words as they are.
    if (issue.where.startsWith(STEP_WHERE)) {
      const name = issue.where.slice(STEP_WHERE.length);
      const step = this.stepOfIssue(card, issue);
      const run = step ? card.stepRuns[step.key] : undefined;
      const found = issue.problem.startsWith(STEP_ASK_PROBLEM) ? issue.problem.slice(STEP_ASK_PROBLEM.length) : issue.problem;
      const said = run?.ran ? `The developer said: ${sentence(run.ran)}` : "The developer's report doesn't say it ran.";
      const heldBugs = card.check?.held ? roundBugs(card.check).length : 0;
      const held = heldBugs > 0
        ? ` The round's ${count(heldBugs, "other bug", "other bugs")} ${heldBugs === 1 ? "goes" : "go"} to Build with ` +
          "your answer, unless you answer Back to Spec."
        : "";
      const file = card.result?.recordedIn ?? card.specPath ?? "the spec";
      return {
        question: {
          question: `${n + 1}. “${name}” failed in Check twice. The reviewer found: ${sentence(found)} ${said}${held}`,
          header: "Your step",
          options: [
            {
              label: MARK_IT_DONE,
              description: `You did it yourself, or it needs no read-back. It counts as done, and the hive records its line in ${file}.`,
            },
            {
              label: RUN_AFTER_LANDING,
              description: "The spec keeper changes the step to “Runs after the landing.”. The card lands, and waits in " +
                "Ship until you run it or mark it done.",
            },
            {
              label: RUN_AGAIN_IN_BUILD,
              description: "The developer runs the step again, with the round's other bugs. Check reads it back in the next round.",
            },
            {
              label: BACK_TO_SPEC_ANSWER,
              description: "The card goes back to Spec with this problem. The spec needs a new review and sign-off. The " +
                "round's other bugs don't travel. The next Check round finds them again.",
            },
          ],
          multiSelect: false,
        },
        explained: null,
      };
    }
    // A yes the keeper took away, or a step it put in Build: as you signed it off, or as the spec now reads.
    if (issue.where === RESULT_WHERE) {
      const { keep, keepSays, drop } = STEP_ASK_ANSWERS[stepAskKind(issue.problem)];
      const ask = this.stepAskOf(card, issue);
      const dropSays = stepAcceptSays(ask ? this.specStep(card, ask.step.key) : null);
      return {
        question: {
          question: `${n + 1}. ${issue.problem}`,
          header: "Your yes",
          options: [{ label: keep, description: keepSays }, { label: drop, description: dropSays }],
          multiSelect: false,
        },
        explained: null,
      };
    }
    const plain = j.plain;
    const recommended = "The spec keeper recommends this.";
    const [spec, code] = onBlockedBuild
      ? [{ label: CHANGE_THE_SPEC, description: "The spec keeper changes the spec, and the developer carries on." },
        { label: KEEP_THE_SPEC, description: "The developer carries on with the spec as it is." }]
      : [{ label: KEEP_AS_BUILT, description: "The spec changes to describe what was built." },
        { label: CHANGE_THE_CODE, description: "The developer changes the code to match the spec, and Check runs again." }];
    const specFirst = j.verdict !== "code-wrong";
    if (!plain) {
      const options = (specFirst ? [spec, code] : [code, spec])
        .map((o, i) => (i === 0 ? { ...o, description: `${recommended} ${o.description}` } : o));
      return {
        question: {
          question: `${n + 1}. ${issue.where}: ${sentence(issue.problem)} ${sentence(j.recommendation || j.reason)}` +
            (j.repeats ? " It came back after it was settled once." : ""),
          header: "Spec issue",
          options,
          multiSelect: false,
        },
        explained: null,
      };
    }
    const specSide = { label: spec.label, description: plain.specChanges };
    const codeSide = { label: code.label, description: plain.codeChanges };
    const options = specFirst ? [specSide, codeSide] : [codeSide, specSide];
    const earlier = j.repeats ? issues.find((i) => i.id === j.repeats) : undefined;
    const repeatOf = !j.repeats ? null : earlier?.judgment?.plain?.headline ?? earlier?.where ?? null;
    return {
      question: { question: `${n + 1}. ${plain.headline}`, header: "Spec issue", options, multiSelect: false },
      explained: { issue, recommended: options[0]!.label, repeatOf },
    };
  }

  /**
   * Every issue waiting for you is asked in one question, while the card stays in Check
   * (docs/specs/2026-11-28-keeper-questions-in-check.md, Asking in Check). Another session's open item doesn't hold it
   * back, and an open keeper item is replaced by one that holds every waiting issue, so your answer covers them all
   * once (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, The spec keeper's question).
   */
  private askWaitingIssues(cardId: string): void {
    const waiting = this.db.issuesFor(cardId).filter((i) => i.status === "waiting" && i.judgment);
    if (waiting.length === 0) return;
    const open = this.db.openKeeperPendingFor(cardId);
    if (open) {
      this.db.setPendingAnswer(open.id, { withdrawn: true });
      this.waiters.delete(open.id);
    }
    this.raiseKeeperQuestion(cardId, waiting, false);
  }

  /** A blocked build's issue that needs you is asked at once, on the card in Build. */
  private askBlocking(cardId: string, issue: SpecIssue): void {
    this.raiseKeeperQuestion(cardId, [issue], true);
  }

  private raiseKeeperQuestion(cardId: string, issues: SpecIssue[], onBlockedBuild: boolean): void {
    const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!);
    if (!writer) return;
    const all = this.db.issuesFor(cardId);
    const card = this.requireCard(cardId);
    const built = issues.map((i, n) => this.keeperQuestion(card, i, n, onBlockedBuild, all));
    const explained = built.map((b) => b.explained);
    const item: PendingItem = {
      id: randomUUID(), kind: "question",
      questions: built.map((b) => b.question),
      issueIds: issues.map((i) => i.id),
      // Only when some question has plain words, so an item of older judgments looks as it did before them.
      ...(explained.some(Boolean) ? { explained } : {}),
    };
    this.db.insertPending({ item, cardId, sessionId: writer.id });
    this.deps.hub.emit({ type: "pending.updated", cardId, pending: item });
    this.setState(cardId, "needs-you");
  }

  /**
   * Your answers to a keeper question, routed by plain code (docs/specs/2026-11-28-keeper-questions-in-check.md, After
   * your answers; A blocked build). Keep it as built and your own words go to the keeper to change the spec first; then
   * the answers move the card, Change the code and your own words taking it to Build. On a blocked build, Change the
   * spec (or your words) goes to the keeper and Keep the spec straight back to the developer.
   */
  private answerKeeper(cardId: string, questions: Question[], issueIds: string[], answers: Record<string, string>): void {
    const card = this.requireCard(cardId);
    const onBlockedBuild = card.lane === "build";
    const issues = this.db.issuesFor(cardId);
    const givenOf = (q: Question) => (answers[q.question] ?? "").trim() || q.options[0]!.label;
    // A step's Back to Spec wins over the item's other answers: the spec writer gets every unsettled issue, as after a
    // severe verdict (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, Your answers).
    const back = onBlockedBuild ? undefined : questions
      .map((q, n) => ({ given: givenOf(q), issue: issues.find((i) => i.id === issueIds[n]) }))
      .find(({ given, issue }) => issue?.where.startsWith(STEP_WHERE) && given === BACK_TO_SPEC_ANSWER)?.issue;
    if (back) {
      void this.stepBackToSpec(cardId, back)
        .catch((error: unknown) => this.log(`Sending card ${cardId} back to Spec failed: ${String(error)}`));
      return;
    }
    const toSpec: SpecIssue[] = [];
    const standing: SpecIssue[] = [];
    // The steps whose change you accept, by key.
    const accepted = new Set<string>();
    // Every answer to a step's question clears its fail count; Mark it done also makes the run done, read by you.
    const at = new Date().toISOString();
    const stepRuns: Record<string, StepRun> = {};
    const marked: ResultStep[] = [];
    questions.forEach((q, n) => {
      const issue = issues.find((i) => i.id === issueIds[n]);
      if (!issue) return;
      const given = givenOf(q);
      if (issue.where.startsWith(STEP_WHERE)) {
        const step = this.stepOfIssue(card, issue);
        const run = step ? card.stepRuns[step.key] : undefined;
        if (given === MARK_IT_DONE) {
          this.db.answerIssue(issue.id, { choice: "keep", words: null }, "no-change");
          if (!step) return;
          // `base: null` keeps the run done through later Build visits: rebaseRuns passes it by.
          const was = run ?? blankRun(at);
          const record = this.owedRecord(card, { at, step: step.name, link: was.link, said: MARKED_DONE_SAID });
          stepRuns[step.key] = { ...withoutFails(was), state: "done", readBy: "you", reason: null, base: null, at, ...record };
          marked.push(step);
          return;
        }
        const answer: IssueAnswer = given === RUN_AFTER_LANDING ? { choice: "keep", words: null }
          : given === RUN_AGAIN_IN_BUILD ? { choice: "change", words: null }
          // Your own words go to Build, as Run it again in Build does, so you can say where the missing thing is.
          : { choice: "change", words: given };
        const status: IssueStatus = given === RUN_AFTER_LANDING ? "kept" : "held";
        this.db.answerIssue(issue.id, answer, status);
        if (status === "kept") toSpec.push({ ...issue, answer, status });
        if (step && run?.checkFails) stepRuns[step.key] = withoutFails(run);
        return;
      }
      // A yes the keeper took away, or a step it put in Build: the first option, or your words, sends the keeper an
      // answers turn that writes it back; the second takes the spec as it now reads
      // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
      if (issue.where === RESULT_WHERE) {
        const options = STEP_ASK_ANSWERS[stepAskKind(issue.problem)];
        const drop = given === options.drop;
        const answer: IssueAnswer = drop ? { choice: "change", words: null }
          : { choice: "keep", words: given === options.keep ? null : given };
        const ask = this.stepAskOf(card, issue);
        // The spec changed again since the question: your yes was to other words, so the issue is asked anew.
        if (drop && ask && q.options[1]?.description !== stepAcceptSays(this.specStep(card, ask.step.key))) return;
        if (drop && ask) accepted.add(ask.step.key);
        // A step you let run in Build has to run there: the card goes back for it.
        const runs = drop && ask && this.specStep(card, ask.step.key)?.when === "build" && card.stepRuns[ask.step.key]?.state !== "done";
        const status: IssueStatus = runs ? "held" : drop ? "no-change" : "kept";
        this.db.answerIssue(issue.id, answer, status);
        if (!drop) toSpec.push({ ...issue, answer, status });
        return;
      }
      const [keepLabel, changeLabel] = onBlockedBuild ? [CHANGE_THE_SPEC, KEEP_THE_SPEC] : [KEEP_AS_BUILT, CHANGE_THE_CODE];
      const answer: IssueAnswer = given === keepLabel ? { choice: "keep", words: null }
        : given === changeLabel ? { choice: "change", words: null }
        // Your own words: a change you want made, written into the spec as well.
        : { choice: onBlockedBuild ? "keep" : "change", words: given };
      const status: IssueStatus = answer.choice === "keep" ? "kept" : onBlockedBuild ? "sent" : "held";
      this.db.answerIssue(issue.id, answer, status);
      const answered = { ...issue, answer, status };
      // A no-change issue kept as built needs no edit (docs/specs/2026-11-28-spec-keeper.md, Your answer in Try it).
      if (answer.words || (answer.choice === "keep" && issue.judgment?.verdict !== "no-change")) toSpec.push(answered);
      else if (onBlockedBuild) standing.push(answered);
    });
    this.emitIssues(cardId);
    if (Object.keys(stepRuns).length > 0) this.setRuns(cardId, stepRuns, "you");
    for (const step of marked) this.addNote(cardId, "check", `You marked “${step.name}” done. No read-back ran.`);
    if (accepted.size > 0) this.takeSpecResult(cardId, accepted);
    // A step you marked done has its line written first, so its commit and the keeper's spec commit stay apart.
    if (marked.length > 0) {
      // Kept on the card before that line goes in, so a restart in between still sends the keeper your other answers.
      if (toSpec.length > 0) {
        this.db.updateCard(cardId, { judging: { kind: "answers", issueIds: toSpec.map((i) => i.id) } });
      }
      void this.handOff(cardId, async () => {
        await this.recordInCheck(cardId, marked.map((s) => s.key));
        if (this.gone(cardId)) return;
        if (toSpec.length > 0) this.startAnswersTurn(cardId, toSpec);
        else await this.moveAfterAnswers(cardId);
      });
      return;
    }
    if (toSpec.length > 0) return this.startAnswersTurn(cardId, toSpec);
    if (onBlockedBuild && standing.length > 0) {
      const reasons = standing.map((i) => sentence(i.judgment?.reason ?? "")).join(" ");
      this.resumeDeveloper(cardId, `The spec stands: ${reasons} Carry on, then end with your report.`);
      return;
    }
    void this.moveAfterAnswers(cardId)
      .catch((error: unknown) => this.log(`Moving card ${cardId} after your answers failed: ${String(error)}`));
  }

  /**
   * Your answers are settled, and the spec has any change they asked for: plain code moves the card
   * (`laneAfterAnswers`). Clearing `Card.judging` lands with the move, so a restart finds either the answers turn to
   * resume or the card already moved (docs/specs/2026-11-28-keeper-questions-in-check.md, Restart).
   */
  private async moveAfterAnswers(cardId: string): Promise<void> {
    const card = this.requireCard(cardId);
    // The keeper's questions are asked in Check and close when the card leaves it, so no answer arrives from elsewhere
    // (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, The spec keeper's question).
    if (card.lane !== "check") {
      if (card.judging?.kind === "answers") this.db.updateCard(cardId, { judging: null });
      return;
    }
    const issues = this.db.issuesFor(cardId);
    // Another keeper question, or an issue still waiting, means the answers aren't all in yet. Another session's open
    // item doesn't hold the card: it closes with the card's move, with its note.
    if (this.db.openKeeperPendingFor(cardId) || issues.some((i) => i.status === "waiting")) {
      if (card.judging?.kind === "answers") this.db.updateCard(cardId, { judging: null });
      // An issue that waits with no question open, such as a yes the keeper's answers turn took away, is asked now.
      if (!this.db.openKeeperPendingFor(cardId)) this.askWaitingIssues(cardId);
      return;
    }
    const held = issues.filter((i) => i.status === "held");
    // The batch's own code fixes, held back as judged while you were asked.
    const batchFixes = issues.filter((i) => i.status === "judged");
    // A round that asked about a step held its bugs: they go to Build with your answers, in one trip
    // (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The trip to Build).
    const heldBugs = card.check?.held === true;
    const to = laneAfterAnswers(held.length > 0, batchFixes.length > 0, card.shipAfterCheck, routeSkip(card.route), heldBugs);
    const clearJudging: Partial<CardRow> = card.judging?.kind === "answers" ? { judging: null } : {};
    await this.oneMoveAtATime(cardId, async () => {
      if (to === "build") {
        const from = "check";
        const ids = [...batchFixes, ...held].map((i) => i.id);
        const developer = this.db.getSessionFor(cardId, "build", LANE_ROLE.build!);
        // Held bugs keep their round on the card, so the developer gets them and the next round counts on from it.
        let check: CheckRound | null = null;
        if (heldBugs && card.check) {
          const { held: _sent, ...round } = card.check;
          check = round;
        }
        this.db.transaction(() => {
          this.db.setIssueStatus(ids, "sent");
          // Your answers don't count as a keeper fix round; the batch's own fixes do. With no fix and no answer for
          // the developer, its message is the round's bugs alone.
          this.db.updateCard(cardId, {
            lane: "build", build: null, check, appStopped: false, ...clearJudging,
            keeperFixes: ids.length > 0 ? { from, ids } : null,
            keeperRounds: card.keeperRounds + (batchFixes.length > 0 ? 1 : 0),
          });
          if (developer) this.db.updateSession(developer.id, { lastMessage: null });
        });
        this.emitIssues(cardId);
        this.emitCard(cardId);
        void this.startDeveloper(cardId)
          .catch((error: unknown) => this.log(`Starting the developer of card ${cardId} failed: ${String(error)}`));
      } else if (to === "ship") {
        this.db.transaction(() => {
          this.db.updateCard(cardId, { lane: "ship", shipAfterCheck: false, ...clearJudging });
          this.addNote(cardId, "check", `Your answers are in. ${this.toShipWords(card)}`);
        });
        this.emitCard(cardId);
        await this.stopCardServers(cardId, "check");
        this.landSoon(cardId);
      } else {
        await this.moveToTryIt(cardId, "check", clearJudging);
      }
    });
  }

  /** The keeper changes the spec to match your answers, with an Amendments line each; no new judging. */
  private startAnswersTurn(cardId: string, issues: SpecIssue[]): void {
    const card = this.requireCard(cardId);
    const judging: KeeperJudging = { kind: "answers", issueIds: issues.map((i) => i.id) };
    this.db.updateCard(cardId, { judging });
    const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!);
    const what = (i: SpecIssue) =>
      i.answer?.words
        ? `  The person decided, in their own words: "${i.answer.words}". Make the spec say it; don't judge it again.`
        : i.where.startsWith(STEP_WHERE)
          ? "  The person chose to run this step after the landing: change its flag line in the spec's `## The result` " +
            "to `Runs after the landing.`, and keep the step's name as it is."
        : i.where === RESULT_WHERE
          ? `  ${STEP_ASK_ANSWERS[stepAskKind(i.problem)].write}`
        : card.lane === "build"
          ? "  The person chose to change the spec, so that this no longer blocks the build."
          : "  The person chose to keep it as built: change the spec to describe what was built.";
    const message = [
      "As the spec keeper: the person answered your questions on these spec issues. Change the spec to match each " +
        "answer, and add a line to the `## Amendments` section at the end of the spec for every change, creating it " +
        "if it isn't there: `- YYYY-MM-DD: <what changed>. <why, in one line>.` Change no other file, and end with a " +
        "short summary of what you changed.",
      "",
      issues.map((i) => [`- ${i.where}: ${i.problem}`, `  Built: ${i.guess}`, what(i)].join("\n")).join("\n"),
      "",
      `The spec is ${card.specPath}. Today is ${(this.deps.today ?? localDate)()}.`,
    ].join("\n");
    try {
      if (!writer) throw new Error("This card has no spec writer to change the spec.");
      this.addNote(cardId, card.lane, "The spec keeper is changing the spec to match your answers.");
      this.startTurn(cardId, writer.id, message, this.keeperOptions(judging));
    } catch (error) {
      if (writer) this.db.updateSession(writer.id, { turnRunning: false });
      this.setState(cardId, "needs-you");
      this.keeperFailed(cardId, `The spec keeper couldn't start: ${sentence((error as Error).message)}`);
    }
  }

  /**
   * The spec now matches your answers: commit it; then on a blocked build the developer carries on, and otherwise the
   * answers move the card.
   */
  private async onAnswersEnded(cardId: string, judging: KeeperJudging): Promise<void> {
    const unread = this.resultUnread(this.requireCard(cardId));
    if (unread) return this.keeperFailed(cardId, unread);
    await this.commitSpecChange(cardId);
    if (this.gone(cardId)) return;
    this.keeperResult(cardId);
    // A step you chose to run after the landing must read so now; its run starts over, keeping what was prepared
    // (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, Your answers).
    const stepsAfter = this.db.issuesFor(cardId)
      .filter((i) => judging.issueIds.includes(i.id) && i.where.startsWith(STEP_WHERE) && i.status === "kept");
    if (stepsAfter.length > 0) {
      const now = this.requireCard(cardId);
      const reset: Record<string, StepRun> = {};
      for (const issue of stepsAfter) {
        const name = issue.where.slice(STEP_WHERE.length);
        const step = now.result?.steps.find((s) => s.name === name);
        if (step?.when !== "after") {
          return this.keeperFailed(cardId, `The spec keeper didn't change “${name}” to “${STEP_FLAG.after}”. Retry asks it again.`);
        }
        const run = now.stepRuns[step.key];
        if (run) reset[step.key] = { ...blankRun(new Date().toISOString()), prepared: run.prepared };
      }
      if (Object.keys(reset).length > 0) this.setRuns(cardId, reset, "after");
    }
    const card = this.requireCard(cardId);
    this.addNote(cardId, card.lane, "The spec keeper changed the spec to match your answers.");
    if (card.lane !== "build") return this.moveAfterAnswers(cardId);
    this.db.updateCard(cardId, { judging: null });
    const words = this.db.issuesFor(cardId)
      .filter((i) => judging.issueIds.includes(i.id) && i.answer?.words)
      .map((i) => `The person said: "${i.answer!.words}"`);
    this.resumeDeveloper(cardId, [
      `The spec keeper changed the spec to settle what blocked you. Read ${card.specPath} again where it changed, then ` +
        "carry on and end with your report.",
      ...words,
    ].join("\n"));
  }

  /** Send back and Accept wait for the spec keeper: a question to answer, or a turn of its that failed. */
  private refuseWhileKeeperAsks(cardId: string): void {
    const card = this.requireCard(cardId);
    // A failed pick doesn't block: Send back with a lane is the way past it, and Accept refuses on `sendBack` itself.
    if (card.judging && card.judging.kind !== "send-back") {
      throw new HttpError(409, "The spec keeper's last turn didn't finish. Retry it first.");
    }
    const open = this.db.openPendingFor(cardId);
    const asking = open?.item.kind === "question" && !!open.item.issueIds;
    if (asking || this.db.issuesFor(cardId).some((i) => i.status === "waiting")) {
      throw new HttpError(409, "Answer the spec keeper's question first.");
    }
  }

  private emitIssues(cardId: string): void {
    this.deps.hub.emit({ type: "issues.updated", cardId, issues: this.db.issuesFor(cardId) });
  }

  // ---------- startup ----------

  /**
   * After a restart. A chat lane's cut-off turn is not resumed; it waits for you. A cut-off planner or developer turn
   * is resumed once, as for any hands-off lane. A cut-off review, or review turn, gets its own way to start again.
   * A card in Build or Check that nothing is resuming gets a line with Retry, so it's never stuck without a way on;
   * nothing starts a build or a review by itself, since that would spend a long Opus turn without anyone asking.
   * The setup queue starts nothing until every setup that carries on holds its place, then its pump runs once
   * (docs/specs/2026-12-18-worktree-setups-take-turns.md, Restart).
   */
  recoverAfterRestart(): void {
    this.recovering = true;
    try {
      this.recoverNow();
    } finally {
      this.recovering = false;
    }
    for (const { card, binnedAt } of this.bin()) this.armBin(card.id, binnedAt);
    this.pumpSetups();
  }

  private recoverNow(): void {
    // A question or permission belongs to the lane it was asked in: one whose card has left that lane closes now, with
    // its line in that lane's chat, paused cards included, so no resumed turn meets a stale row. Then a Check card with
    // issues waiting for you and no keeper question gets it asked, as the 0a0bce69 bug left one
    // (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, The startup sweep).
    this.db.closeLeftQuestions();
    for (const card of this.db.listCards()) {
      if (card.lane !== "check" || card.paused || card.judging) continue;
      if (!this.db.issuesFor(card.id).some((i) => i.status === "waiting")) continue;
      if (this.db.openKeeperPendingFor(card.id)) continue;
      this.askWaitingIssues(card.id);
    }
    // No turn is live at startup: every turn row still open was cut off.
    this.db.endOpenTurns("cut off");
    for (const session of this.db.listRunningSessions()) {
      this.db.updateSession(session.id, { turnRunning: false });
      // The committer is never resumed, and the landing's own recovery below needs the Ship card still working.
      if (session.role === COMMITTER) continue;
      // A card in the bin runs nothing: Restore says what carries on.
      if (this.inBin(session.cardId)) continue;
      // A turn Park stopped that never ended belongs to an earlier start: nothing of it is the card's now
      // (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md, A restart).
      const parkedAt = this.db.getCard(session.cardId)?.parkedAt;
      if (parkedAt && session.startedAt <= parkedAt) continue;
      // A paused card stays paused: the hive stopped between Pause and its turn's end, so that turn is the one Resume
      // runs again. A setup isn't a card turn: the cut-off setup sweep below ends it (docs/specs/2026-12-04-pause-a-card.md,
      // Restarts).
      const pausedCard = this.db.getCard(session.cardId);
      if (pausedCard?.paused) {
        if (session.role !== SETUP && !pausedCard.paused.turn) {
          const what = session.role === SPEC_REVIEWER ? "review" : "turn";
          this.db.updateCard(pausedCard.id, {
            paused: { ...pausedCard.paused, turn: { what, sessionId: what === "turn" ? session.id : null, started: true } },
          });
        }
        continue;
      }
      // Nor is a landing's own setup: the sweep below ends it, and the landing's recovery has the way on.
      if (pausedCard && session.role === SETUP && this.setupOfCutLanding(pausedCard)) continue;
      this.db.updateCard(session.cardId, { state: "needs-you" });
      const card = this.db.getCard(session.cardId);
      if (!card) continue;
      if (session.role === SPEC_REVIEWER) {
        // A review can't be resumed, so a Review & sign off request only picks the line's wording, and ends once it's
        // written: left set with no review running, a later question would write a false note, or a spec brought
        // back to the previous review's text would sign off at the next startup (docs/specs/2026-11-29-review-sign-off.md,
        // Restarts).
        if (card.signoffAfterReview) {
          this.addError(card.id, "spec", "The review was cut off when the hive stopped. Press Review & sign off again.",
            ["review-signoff"]);
          this.db.updateCard(card.id, { signoffAfterReview: false });
        } else {
          this.addError(card.id, "spec", "The review was cut off when the hive stopped. Press Review again.", ["review"]);
        }
      } else if (session.role === VERIFIER) {
        // A cut-off verifier is never resumed: a new one starts (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
        if (this.readingStepOf(card)) {
          this.setState(card.id, "working");
          void this.handOff(card.id, async () => this.startVerifier(card.id));
        }
      } else if (session.role === TESTER) {
        // A cut-off tester is resumed once, through its starter, which begins its run again: the app starts, and the data
        // is set aside again (the startup put it back first).
        if (card.lane === "check" && card.checkRun?.reviewer) {
          this.setState(card.id, "working");
          void this.handOff(card.id, () => this.resumeTester(card.id, session.id));
        }
      } else if (this.resumesAfterRestart(card, session)) {
        // A hands-off turn is resumed once: the planner's, developer's, reviewer's or setup's, a keeper turn, or an
        // amendment you haven't taken over. A missing spec format or role file must not stop the hive from starting;
        // the session waits for Retry.
        const keeper = session.role === LANE_ROLE.spec && !!card.judging;
        const amendment = !keeper && session.role === LANE_ROLE.spec;
        try {
          // Read inside the try: a missing spec format fails here, and the session waits for Retry.
          const options = keeper ? this.keeperOptions(card.judging!)
            : amendment ? this.amendmentOptions()
            : session.role === LANE_ROLE.build && this.runningStepOf(card) ? this.stepOptions()
            : this.turnOptions(session.role);
          // A turn cut off before Claude Code created its session left nothing to resume: send its message again.
          const resend = !session.existsYet && session.lastMessage;
          this.startTurn(card.id, session.id,
            resend || this.carryOnMessage(card, session, "restart")!,
            { ...options, resumed: "restart" });
        } catch (error) {
          this.db.updateSession(session.id, { turnRunning: false });
          this.db.updateCard(card.id, { state: "needs-you" });
          const why = (error as Error).message;
          if (keeper) this.keeperFailed(card.id, `The spec keeper couldn't restart: ${why}`);
          else if (amendment) this.addError(card.id, "spec", `The amendment couldn't restart: ${why}`, ["retry"]);
          else if (session.role === SEEDER) {
            void this.seederCouldntGoOn(card.id, session, `The seeder couldn't restart: ${why}`)
              .catch((e: unknown) => this.log(`Ending the seeder of card ${card.id} failed: ${String(e)}`));
          }
          // A step turn's run fails in the card's lane, so nothing waits on a run with no turn behind it.
          else if (session.role === LANE_ROLE.build && this.runningStepOf(this.requireCard(card.id))) {
            this.stepFailed(card.id, this.runningStepOf(this.requireCard(card.id))!, `it couldn't restart: ${sentence(why)}`);
          }
          else this.addError(card.id, session.lane, `The ${RESUMED[session.role]!.who} couldn't restart: ${why}`, ["retry"]);
        }
      } else if (session.role === LANE_ROLE.spec && card.reviewApplying) {
        // Retry continues the same review, so a kept Review & sign off request still applies. While a question that
        // offers Send & sign off waits, its answer decides, so the line doesn't promise anything; the pending row and
        // the request stay as they are (docs/specs/2026-11-29-send-sign-off-on-the-review-s-questions.md, Restarts).
        const open = this.db.openPendingFor(card.id)?.item;
        const answerDecides = open?.kind === "question" && !!open.offersSignoff;
        this.addError(card.id, "spec",
          "The review wasn't finished: the hive stopped while the spec writer was applying it. Retry sends its findings again." +
            (card.signoffAfterReview && !answerDecides ? " It still signs off by itself if it asks you nothing." : ""),
          ["retry"]);
      } else {
        this.addError(card.id, session.lane, "The last reply was cut off when the hive stopped. Send a message to carry on.", []);
      }
    }
    for (const card of this.db.listCards()) {
      // A setup the hive was still starting when it stopped has no turn to resume. It's marked failed, and a Build
      // waiting for it gets its Retry line below rather than starting by itself.
      const setup = this.db.getSessionFor(card.id, "refine", SETUP);
      // A card that holds a turn for the restart is ▶ working with nothing running on purpose too: its held turns carry
      // on once this recovery is done (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, After the
      // restart), so every sweep below passes it by, as it passes a waiting card.
      const held = this.db.heldForCard(card.id).length > 0;
      // A setup that waits its turn in the queue stays there, and starts in its turn. A held setup turn holds the
      // queue's slot until it starts after this recovery and ends, so the pump starts no second setup beside it.
      if (this.setupOfCutLanding(card)) {
        this.endSetup(card.id, { reason: "The hive stopped before it finished." }, { continueBuild: false });
      } else if (card.setup?.status === "running" && card.setupTicket === null) {
        if (setup && this.db.heldForSession(setup.id)) this.setupsRunning.add(card.id);
        else if (!(setup && this.turns.has(setup.id))) {
          this.endSetup(card.id, { reason: "The hive stopped before it finished." }, { continueBuild: false });
        }
      }
      // A paused card is passed by in every sweep below, as a waiting or held card is: no cut-off line, no sign-off, no
      // way-on line and no app. Resume starts what it needs (docs/specs/2026-12-04-pause-a-card.md, Restarts).
      if (card.paused) {
        if (card.lane === "spec" && card.specPath) this.watchSpec(card.id);
        continue;
      }
      if (card.lane === "spec" && card.specPath) this.watchSpec(card.id);
      // A card waiting for Claude's API is ▶ working with nothing running on purpose: it carries on by itself, so the
      // sweeps below that give a cut-off line pass it by (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md,
      // Restarts). An API wait gets its timer again; a limit wait carries on when the hold lifts.
      let waiting = this.db.getCard(card.id)?.waiting ?? null;
      if (waiting?.kind === "api" && !waiting.running) this.armApiWait(card.id, waiting.at);
      // A retry that was running and wasn't resumed above (a review's apply turn, a blind review, a chat reply, or a
      // resume that couldn't start) has nothing left to wait for: its cut-off line and Retry are the way on.
      if (waiting?.kind === "api" && waiting.running && !this.anyTurnRunning(card.id)) {
        this.endWait(card.id);
        waiting = null;
      }
      // A Spec card with nothing running that has a Review & sign off request, or is still stored ▶ working, was cut off
      // mid-hand-off: an auto sign-off, or an amendment on its way to the blind review. With a fresh or skipped review
      // afterReviewFresh signs off again, in its own hand-off. Any other such card left ▶ working waits for you, and
      // nothing starts a review by itself (docs/specs/2026-11-29-card-popping-in-and-out-of-for-you.md, Restarts).
      if (!waiting && !held && card.lane === "spec" && !this.anyTurnRunning(card.id) && (card.signoffAfterReview || card.state === "working")) {
        const review = this.refreshSpec(card.id)?.review;
        const signable = review === "fresh" || review === "skipped";
        const started = signable && this.afterReviewFresh(card.id);
        if (!started && card.state === "working") {
          // Only true when there's no review to sign off on; a fresh one just leaves Sign off to you.
          if (!signable) {
            this.addError(card.id, "spec", "The review didn't start: the hive stopped first. Press Review.", ["review"]);
          }
          this.setState(card.id, "needs-you");
        }
      }
      if (!waiting && !held && card.lane === "plan") this.offerPlanWayOn(this.requireCard(card.id));
      if (!waiting && !held && card.lane === "build") this.offerBuildWayOn(this.requireCard(card.id));
      // A step's run with no turn behind it after the restart: a cut-off step turn that wasn't resumed above fails, and a
      // run that ran but whose verifier never started gets a new one. Otherwise Try it would wait on it for good, and a
      // later developer turn would be read as a step turn (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
      if (!waiting && !held && (card.lane === "tryit" || card.lane === "ship") && !this.anyTurnRunning(card.id)) {
        const now = this.requireCard(card.id);
        const stale = this.runningStepOf(now);
        if (stale) {
          this.stepFailed(card.id, stale, "it was cut off when the hive stopped.");
          this.setState(card.id, "needs-you");
        } else if (this.readingStepOf(now)) {
          this.setState(card.id, "working");
          void this.handOff(card.id, async () => this.startVerifier(card.id));
        } else if (!this.handingOff.has(card.id)) {
          // A done step's line the restart cut off goes in now (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md).
          const owed = recordsOwed(now).filter((key) => now.stepRuns[key]?.record?.state === "owed");
          if (owed.length > 0) {
            void this.handOff(card.id, async () => {
              for (const key of owed) if (!(await this.recordStep(card.id, key))) return;
              if (this.requireCard(card.id).landed !== null) await this.finishOwed(card.id);
            });
          }
        }
      }
      // A landing runs in this process only: a card left marked working in Ship has nothing running any more. A queued
      // card keeps ▶ working: it still waits its turn. One whose turn had started but stored no landing was cut off
      // before its squash, so nothing reached main.
      // A step's turn or its verifier, resumed or started again above, is the card's work, not a landing
      // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
      if (!waiting && !held && card.lane === "ship" && card.state === "working" && card.queueTicket === null &&
        !this.anyTurnRunning(card.id) && !this.handingOff.has(card.id)) {
        this.setState(card.id, "needs-you");
        if (!card.landing) this.addError(card.id, "ship", "Landing was cut off. Nothing reached main.", ["retry"]);
      }
      // A seeder the restart cut off with no turn running now: Try it's isn't resumed, and Check's was cut off between
      // its start and its turn (the data folder, a sweep). Its run ends with Retry (and Move on in Check), before
      // offerCheckWayOn would write "The tester hasn't started yet." (docs/specs/2026-12-03-test-data-for-try-it.md).
      const seedNow = this.db.getCard(card.id)?.seed ?? null;
      const seeder = seedNow ? this.db.getSessionFor(card.id, card.lane, SEEDER) : undefined;
      if (!waiting && !held && seedNow?.state === "running" && (card.lane === "tryit" || card.lane === "check") &&
        !(seeder && (this.turns.has(seeder.id) || this.db.heldForSession(seeder.id)))) {
        const line = "The seeder was cut off by a restart.";
        this.setSeed(card.id, {
          ...seedNow, lane: card.lane === "check" ? "check" : "tryit", state: "didnt-finish", reason: line,
          where: card.setup?.data?.kind === "worktree" ? card.setup.data.where || null : null, endedAt: new Date().toISOString(),
        });
        this.addError(card.id, card.lane, line, card.lane === "check" ? ["retry", "move-on"] : ["retry"]);
        this.setState(card.id, "needs-you");
      }
      // The hive's children ended with it: a card in Try it gets its app again, unless you stopped it. Its run-once runs
      // again only if the exit cut it off while it waited or ran (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md).
      if (card.lane === "tryit" && !card.appStopped) {
        void this.startApp(card.id, { once: card.onceActive })
          .catch((error: unknown) => this.log(`Starting the app of card ${card.id} failed: ${String(error)}`));
      } else if (card.lane === "tryit" && card.onceActive) {
        this.db.updateCard(card.id, { onceActive: false });
      }
      if (!waiting && !held && card.lane === "check") this.offerCheckWayOn(card);
    }
    this.recoverLandings();
    // The limit hold's timer again; one whose reset passed while the hive was down lifts now, and its cards carry on.
    this.hold.start();
    // A pending retry with no hold standing (the hive stopped partway through a lift) runs now, as at a lift on its
    // timer. One the startup lift just ran has had its field cleared, so nothing runs twice.
    if (!this.hold.standing()) this.runEntries(this.pendingRetries(liftWhy("timer", null)));
    for (const card of this.db.listCards()) this.wakeStillCard(card);
  }

  /**
   * The last look of a start, whatever the lane's own sweep above found: a card stored as working with nothing that
   * works on it, or will by itself, turns needs you with a line, so it's on Home and no card stands still unseen
   * (docs/changelog/2026-12-23-no-card-stands-still-unseen.md).
   */
  private wakeStillCard(card: CardRow): void {
    if (card.state !== "working" || card.lane === "ideas" || card.lane === "done") return;
    if (card.paused || card.waiting || card.queueTicket !== null || card.setup?.status === "running") return;
    if (this.anyTurnRunning(card.id) || this.handingOff.has(card.id) || this.moving.has(card.id)) return;
    if (this.db.heldForCard(card.id).length > 0 || this.landingProjects.get(card.projectId) === card.id) return;
    const last = this.db.lastChatItem(card.id, card.lane);
    if (!(last?.kind === "error" && last.actions.length > 0) && !this.db.openPendingFor(card.id)) {
      // Retry sends a talk lane's last message again; with none it would be refused.
      const talk = card.lane === "refine" || card.lane === "mockup" || card.lane === "spec";
      const again = !talk || !!this.db.getSessionFor(card.id, card.lane, LANE_ROLE[card.lane]!)?.lastMessage;
      this.addError(card.id, card.lane, again
        ? "Nothing was running on this card when the hive started. Retry carries on."
        : "Nothing was running on this card when the hive started. Park sends it back to Ideas, so you can start it again.",
        again ? ["retry"] : []);
    }
    this.log(`Card ${card.id} was stored as working in ${card.lane} with nothing running.`);
    this.setState(card.id, "needs-you");
  }

  /**
   * After a restart, each project's cut-off landing is finished or undone first, under the project's lock; then its
   * queue starts again (docs/specs/2026-11-29-queue-land-on-main.md, Restart).
   */
  private recoverLandings(): void {
    const ship = this.db.listCards().filter((card) => card.lane === "ship");
    const projects = new Set(ship.filter((card) => card.landing || card.queueTicket !== null).map((card) => card.projectId));
    for (const projectId of projects) {
      const cut = ship.find((card) => card.projectId === projectId && card.landing);
      if (!cut) {
        this.landNext(projectId);
        continue;
      }
      this.landingProjects.set(projectId, cut.id);
      void this.recoverLanding(cut.id)
        .catch((error: unknown) => this.log(`Recovering the landing of card ${cut.id} failed: ${String(error)}`))
        .finally(() => {
          if (this.landingProjects.get(projectId) === cut.id) this.landingProjects.delete(projectId);
          try {
            this.landNext(projectId);
          } catch (error) {
            this.log(`Starting the next landing of project ${projectId} failed: ${String(error)}`);
          }
        });
    }
  }

  /**
   * At startup, before recovery resumes any turn, every folder under `set-aside/` is handled
   * (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, Setting the local data aside): a card that still has a
   * worktree, paused cards included, gets its ports swept from inside it and its data put back; any other folder goes.
   * A put back that fails keeps its copy and a note, and the tester's next run, or the next startup, tries again.
   * server.ts awaits it before recoverAfterRestart.
   */
  async putBackAfterRestart(): Promise<void> {
    const root = join(this.dataDir(), "set-aside");
    let ids: string[];
    try {
      ids = readdirSync(root);
    } catch {
      return; // none was ever made
    }
    for (const id of ids) {
      const folder = join(root, id);
      const card = this.db.getCard(id);
      if (!card?.worktreePath || !existsSync(card.worktreePath)) {
        // A folder Windows still holds is only logged: startup goes on, and the next startup tries again.
        await this.removeQuietly(folder);
        continue;
      }
      const setAsideDone = existsSync(join(folder, "entries.json"));
      if (card.port !== null) {
        await this.ports.stopListeners(cardPorts(card.port), card.worktreePath)
          .catch((error: unknown) => this.log(`Clearing the ports of card ${id} failed: ${String(error)}`));
      }
      // Both notes are asides: a restart writes them on the hive's clock
      // (docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md).
      try {
        await putBack(card.worktreePath, folder);
        if (setAsideDone) {
          this.addAside(id, card.lane, "The hive stopped while the tester's app ran. The worktree's local data is back as the build left it.");
        }
      } catch (error) {
        this.addAside(id, card.lane,
          `Putting the local data back failed: ${sentence((error as Error).message)} The copy is kept at ${folder}.`);
      }
    }
  }

  /**
   * A tester turn the restart cut off: its run begins again through the starter and the same session carries on, told
   * the app was started again, or sends its message again when the session was never created.
   */
  private async resumeTester(cardId: string, sessionId: string): Promise<void> {
    try {
      if (this.gone(cardId)) return;
      const card = this.requireCard(cardId);
      const session = this.db.getSession(sessionId)!;
      const resend = !session.existsYet && session.lastMessage;
      const told = `${this.carryOnMessage(card, session, "restart")} ${RESTARTED_APP}`;
      await this.runTesterTurn(cardId, sessionId, () => resend || told, { ...this.turnOptions(TESTER), resumed: "restart" });
    } catch (error) {
      await this.endTesterRun(cardId);
      if (this.gone(cardId)) return;
      this.addError(cardId, "check", `The tester couldn't restart: ${sentence((error as Error).message)}`, ["retry"]);
    }
  }

  /** A card in Check with nothing running and no line offering a way on gets one. */
  private offerCheckWayOn(card: CardRow): void {
    if (this.anyTurnRunning(card.id)) return;
    // The spec keeper's question waiting for your answer is the card's way on (docs/specs/2026-11-28-keeper-questions-in-check.md).
    const open = this.db.openPendingFor(card.id);
    if (open?.item.kind === "question" && open.item.issueIds) return;
    const last = this.db.lastChatItem(card.id, "check");
    if (last?.kind === "error" && last.actions.length > 0) return;
    // Answers given, and the hive stopped before the card moved: it moves now.
    const issues = this.db.issuesFor(card.id);
    if (!card.judging && issues.some((i) => i.status === "held") && !issues.some((i) => i.status === "waiting")) {
      void this.moveAfterAnswers(card.id)
        .catch((error: unknown) => this.log(`Moving card ${card.id} after your answers failed: ${String(error)}`));
      return;
    }
    // Your answer to a step's question, cut off before the card moved: the round's bugs are still held, or a step you
    // marked done still owes its line. Each owed line goes in, then the answers move the card
    // (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, Restart, pause and closing).
    const markedOwed = (card.result?.steps ?? []).filter((step) => {
      const run = card.stepRuns[step.key];
      return run?.readBy === "you" && run.record?.state === "owed" &&
        issues.some((i) => i.where === STEP_WHERE + step.name && i.status === "no-change");
    }).map((step) => step.key);
    if (card.judging?.kind === "answers" && markedOwed.length > 0) {
      // Cut off before the keeper got the other answers: the lines go in, then its turn starts.
      const { issueIds } = card.judging;
      void this.handOff(card.id, async () => {
        await this.recordInCheck(card.id, markedOwed);
        if (!this.gone(card.id)) this.startAnswersTurn(card.id, issues.filter((i) => issueIds.includes(i.id)));
      });
      return;
    }
    if (!card.judging && !issues.some((i) => i.status === "waiting") && (card.check?.held || markedOwed.length > 0)) {
      void this.handOff(card.id, async () => {
        await this.recordInCheck(card.id, markedOwed);
        if (!this.gone(card.id)) await this.moveAfterAnswers(card.id);
      });
      return;
    }
    if (card.judging?.kind === "answers") {
      this.addError(card.id, "check", "The spec keeper hasn't finished changing the spec to match your answers.", ["retry"]);
    } else if (card.judging) {
      this.addError(card.id, "check", "The spec keeper hasn't finished judging.", ["retry", "move-on"]);
    } else if (routeSkip(card.route).includes("check")) {
      this.addError(card.id, "check", "The spec keeper hasn't judged the open spec issues yet.", ["retry"]);
    } else if (card.checkRun?.reviewer) {
      // The reviewer's part is in, and the tester's never started (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
      this.addError(card.id, "check", "The tester hasn't started yet.", ["retry", "move-on"]);
    } else {
      this.addError(card.id, "check", "Check hasn't started yet.", ["retry"]);
    }
    this.setState(card.id, "needs-you");
  }

  /**
   * A card in Plan with nothing running and not paused was cut off while its planner was being started, bringing in main
   * (docs/changelog/2026-12-23-planner-brings-in-the-latest-main.md). A Retry's start leaves its line, with Retry, as the
   * way on, and the card waits for you again; a start with no such line gets one. So does a planner that reported in
   * this visit but whose report the hive stopped before acting on, such as an amendment's while its changed files were read.
   */
  private offerPlanWayOn(card: CardRow): void {
    if (card.paused || this.anyTurnRunning(card.id) || this.db.openPendingFor(card.id)) return;
    const last = this.db.lastChatItem(card.id, "plan");
    if (!(last?.kind === "error" && last.actions.length > 0)) {
      const visit = this.db.visitsFor(card.id).findLast((v) => v.lane === "plan" && v.leftAt === null);
      const planner = this.db.getSessionFor(card.id, "plan", LANE_ROLE.plan!);
      const reported = !!visit && !!planner &&
        this.db.turnsFor(planner.id).some((t) => t.visitId === visit.id && t.outcome?.startsWith("report"));
      this.addError(card.id, "plan", reported
        ? "The planner reported, but the hive stopped before the card moved on. Retry runs the planner again."
        : "The planner hasn't started yet: the hive stopped first.", ["retry"]);
    }
    if (card.state === "working") this.setState(card.id, "needs-you");
  }

  /** A card in Build with nothing running and no error line offering Retry gets one. */
  private offerBuildWayOn(card: CardRow): void {
    if (this.anyTurnRunning(card.id)) return;
    const last = this.db.lastChatItem(card.id, "build");
    // A line with a way on already, such as a severe block's Back to Spec, stays the last line.
    if (last?.kind === "error" && last.actions.length > 0) return;
    // A spec keeper question on a blocked build: answering it is the way on, not re-running the developer.
    const open = this.db.openPendingFor(card.id);
    if (open?.item.kind === "question" && open.item.issueIds) return;
    const developer = this.db.getSessionFor(card.id, "build", LANE_ROLE.build!);
    const message = card.build
      ? "The build's checkpoint wasn't committed: the hive stopped first. Retry commits it."
      : !developer?.lastMessage
        ? "Build hasn't started yet."
        : "Build was cut off when the hive stopped. Retry carries on.";
    this.addError(card.id, "build", message, ["retry"]);
    this.setState(card.id, "needs-you");
  }

  // ---------- the plan's usage limit and passing API failures (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md) ----------

  /** Retry all: the limit hold lifts whatever a read says, and every card waiting for it carries on. */
  retryAll(): void {
    this.hold.retryAll();
  }

  /** How many cards wait for the plan's usage limit: the header's count. */
  limitWaiting(): number {
    return this.db.listCards().filter((card) => card.waiting?.kind === "limit" && !this.deleting.has(card.id)).length;
  }

  /**
   * The notification the limit hold offers while it stands, named after the first card it stopped (or the oldest one
   * still waiting); null while it offers none. Its key comes from the hold, so a reset filled in later sends nothing new.
   */
  limitNotice(): LimitNotice | null {
    const notice = this.hold.notice();
    if (!notice) return null;
    const first = notice.firstCardId ? this.db.getCard(notice.firstCardId) : undefined;
    const card = first ?? this.db.listCards().find((c) => c.waiting?.kind === "limit");
    if (!card) return null;
    return {
      key: notice.key,
      cardId: card.id,
      projectId: card.projectId,
      project: this.db.getProject(card.projectId)?.name ?? "",
      card: card.title,
      lane: LANES.find((l) => l.id === card.lane)?.name ?? "",
      what: `${limitWords(notice.type)} hit${notice.resetsAt ? ` · resets ${resetWords(notice.resetsAt)}` : ""}`,
    };
  }

  /** The cards that landed in the last `LANDED_NOTICE_MS`, for the notifier: one "landed" wait each. */
  landedNotices(): LandedNotice[] {
    return this.db.landedSince(new Date(Date.now() - LANDED_NOTICE_MS).toISOString()).map((card) => ({
      key: `landed:${card.cardId}@${card.at}`,
      cardId: card.cardId,
      projectId: card.projectId,
      project: this.db.getProject(card.projectId)?.name ?? "",
      card: card.title,
      what: `Landed on main as ${card.commit.slice(0, 7)}.`,
    }));
  }

  /**
   * Whether a session's turns wait for Claude's API instead of failing: the hands-off ones. The planner, developer,
   * reviewer and blind spec reviewer; and the spec writer's while it judges as the spec keeper, makes an amendment you
   * haven't taken over, or applies a review. A talk lane's turn the hive starts (`origin` hive: an opening turn, Back
   * to Spec's revision turn, and Retry, carry-on or Resume of one) waits too. Chat replies, setup and the committer's
   * own path don't.
   */
  private waitsOnApi(card: CardRow, session: SessionRow, origin?: TurnOrigin): boolean {
    const work = [LANE_ROLE.plan, LANE_ROLE.build, LANE_ROLE.check, TESTER, SPEC_REVIEWER, VERIFIER];
    if (work.includes(session.role)) return true;
    // Check's seeder is hands-off; Try it's never holds the app back (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md).
    if (session.role === SEEDER) return session.lane === "check";
    // A talk turn the hive starts follows no message of yours, so it waits instead of failing. Only ever true: the spec
    // writer's own rules below still decide during an amendment, where a keeper batch or a review apply waits as before
    // (docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md, Which talk-lane turns wait).
    if (origin === "hive" && this.saysStatus(session.role) && !(session.role === LANE_ROLE.spec && this.amending(card))) {
      return true;
    }
    if (session.role !== LANE_ROLE.spec) return false;
    const amendment = this.amending(card);
    return !!card.judging || (!!amendment && !amendment.takenOver) || card.reviewApplying;
  }

  /** The role in a chat line: "reviewer", "spec keeper". Null is the blind review held back before its session. */
  private whoOf(card: CardRow, session: SessionRow | null): string {
    if (!session) return ROLE_WORDS[SPEC_REVIEWER]!;
    if (session.role === LANE_ROLE.spec && card.judging) return "spec keeper";
    return ROLE_WORDS[session.role] ?? session.role.replace(/-/g, " ");
  }


  /** A limit outside a hands-off turn: the plain line, with Retry. */
  private plainLimitLine(card: CardRow, session: SessionRow, apiError: ApiError): string {
    const name = limitWords(apiError.limit?.type);
    const reset = apiError.limit?.resetsAt;
    const who = this.whoOf(card, session);
    return reset
      ? `The ${who} hit the ${name}. It resets ${resetWhen(reset)}. Retry then, or after you switch account.`
      : `The ${who} hit the ${name}. Retry once it resets, or after you switch account.`;
  }

  /**
   * The card waits for Claude's API, with nothing running. An API wait whose retried turn runs is an ordinary running
   * turn: the page shows no wait line and its usual actions, so nothing here treats it as waiting.
   */
  private isWaiting(card: CardRow): boolean {
    if (this.db.heldForCard(card.id).length > 0) return true;
    return !!card.waiting && !(card.waiting.kind === "api" && card.waiting.running);
  }

  /**
   * A message to a waiting card, and anything else it isn't waiting for, is refused until you stop it. A card that
   * holds a turn for the restart takes a message, which joins the held one (`message`).
   */
  private refuseWhileWaiting(card: CardRow, opts: { message?: boolean } = {}): void {
    // A paused card takes nothing, a message included (docs/specs/2026-12-04-pause-a-card.md, While paused).
    this.refuseWhilePaused(card);
    if (this.db.heldForCard(card.id).length > 0) {
      if (opts.message) return;
      throw new HttpError(409, "The card waits for the restart. Stop it first.");
    }
    if (!card.waiting || !this.isWaiting(card)) return;
    throw new HttpError(409, card.waiting.kind === "limit"
      ? `The card waits for the ${limitWords(this.hold.standing()?.type)}. Stop it first.`
      : "The card waits to try Claude's API again. Stop it first.");
  }

  /**
   * A hands-off turn ended on a limit or a passing API failure. A limit sets the hold and the card waits for it. A
   * passing failure waits 30 s, 2 min, then 5 min, and runs the same turn again; after the third, the role's own
   * failure handler runs with the line this returns. Null when the card waits.
   */
  private waitOrStop(cardId: string, session: SessionRow, lane: Lane, apiError: ApiError): string | null {
    const card = this.requireCard(cardId);
    const who = this.whoOf(card, session);
    const what = session.role === SPEC_REVIEWER ? "review" : "turn";
    const now = new Date().toISOString();
    if (apiError.kind === "limit") {
      this.cancelApiWait(cardId);
      const limit = apiError.limit ?? { type: "unknown", resetsAt: null };
      this.hold.hit({ type: limit.type, resetsAt: limit.resetsAt, cardId });
      // A review starts again as a new review; its finished session is done with.
      if (what === "review") this.reviews.delete(cardId);
      this.db.updateCard(cardId, {
        waiting: { kind: "limit", what, sessionId: what === "turn" ? session.id : null, started: true, since: now },
        state: "working",
      });
      this.addNote(cardId, lane,
        `The ${who} hit the ${limitWords(limit.type)}. The card waits, and the ${who} carries on by itself ` +
          `${whenItLifts(this.hold.standing())}.`);
      this.emitCard(cardId);
      this.hold.countChanged();
      return null;
    }
    const prior = card.waiting?.kind === "api" ? card.waiting : null;
    const attempt = (prior?.attempt ?? 0) + 1;
    const firstAt = prior?.firstAt ?? now;
    const words = passingWords(apiError.error);
    const long = attempt > API_RETRY_MS.length;
    if (long && Date.now() - Date.parse(firstAt) >= API_LONG_RETRY_FOR_MS) {
      this.endWait(cardId);
      const hours = Math.round((Date.now() - Date.parse(firstAt)) / 3_600_000);
      return `The ${who} failed ${attempt} times in ${hours} hours: ${words.cause}.`;
    }
    const delay = long ? API_LONG_RETRY_MS : API_RETRY_MS[attempt - 1]!;
    const at = new Date(Date.now() + delay).toISOString();
    if (what === "review") this.reviews.delete(cardId);
    this.db.updateCard(cardId, {
      waiting: {
        kind: "api", what, sessionId: session.id, attempt, at, firstAt, cause: apiError.error, running: false,
      },
      state: "working",
    });
    if (!long) {
      this.addNote(cardId, lane, attempt === 1
        ? `${words.cause}. Trying the ${who} again in ${delayWords(delay)}, retry 1 of ${API_RETRY_MS.length}.`
        : `${words.still}. Trying again in ${delayWords(delay)}, retry ${attempt} of ${API_RETRY_MS.length}.`);
    } else if (attempt === API_RETRY_MS.length + 1) {
      // Said once: a line for each of a day's tries would bury the chat.
      this.addNote(cardId, lane, `${words.still}. Trying again every ${delayWords(API_LONG_RETRY_MS)}, for a day. Stop ends the wait.`);
    }
    this.armApiWait(cardId, at);
    this.emitCard(cardId);
    return null;
  }

  /** An API wait's timer: at `at` (at once when it has passed), the same turn runs again. */
  private armApiWait(cardId: string, at: string): void {
    this.cancelApiWait(cardId);
    const cancel = this.schedule(Math.max(0, Date.parse(at) - Date.now()), () => {
      this.apiTimers.delete(cardId);
      // While the restart's gate is up the wait stays stored: its timer is set again on Cancel, or at startup.
      if (this.deps.gate?.up) return;
      try {
        this.carryOn(cardId, null);
      } catch (error) {
        this.log(`Trying card ${cardId}'s turn again failed: ${String(error)}`);
      }
    });
    this.apiTimers.set(cardId, cancel);
  }

  private cancelApiWait(cardId: string): void {
    this.apiTimers.get(cardId)?.();
    this.apiTimers.delete(cardId);
  }

  /** The card no longer waits: its wait and its timer go, and the header's count follows. */
  private endWait(cardId: string): void {
    this.cancelApiWait(cardId);
    const card = this.db.getCard(cardId);
    if (!card?.waiting) return;
    this.db.updateCard(cardId, { waiting: null });
    if (card.waiting.kind === "limit") this.hold.countChanged();
    this.emitCard(cardId);
  }

  /**
   * A hands-off turn that would start while the limit holds waits instead, its message stored as Retry would send it.
   * `session` is null for the blind review, held back before its session exists.
   */
  private holdBack(cardId: string, session: SessionRow | null, lane: Lane, what: "turn" | "review"): void {
    const card = this.requireCard(cardId);
    const hold = this.hold.standing();
    this.cancelApiWait(cardId);
    this.db.updateCard(cardId, {
      waiting: { kind: "limit", what, sessionId: session?.id ?? null, started: false, since: new Date().toISOString() },
      state: "working",
    });
    this.addNote(cardId, lane,
      `The ${limitWords(hold?.type)} holds, so the ${this.whoOf(card, session)} doesn't start yet. ` +
        `It starts by itself ${whenItLifts(hold)}.`);
    // A hold a setup or a project chat set has told nobody: the first card that waits on it offers the notification.
    this.hold.cardWaits(cardId);
    this.emitCard(cardId);
    this.hold.countChanged();
  }

  /**
   * What a hands-off session is told when its turn runs again after it was cut off (`restart`), stopped at the plan's
   * limit (`limit`), on a passing API failure (`api`), or by Pause (`pause`): one line of why, then the role's own
   * carry-on words. Null for a role the hive doesn't resume, which gets its last message again; after a pause every
   * role is resumed, and one with no words of its own is told to carry on where it stopped. So is a talk role after a
   * limit or an API wait: its turns the hive starts wait (docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md).
   * A talk turn cut off by a restart still gets null, and its "Send a message to carry on." line.
   */
  private carryOnMessage(card: CardRow, session: SessionRow, why: "restart" | "limit" | "api" | "pause"): string | null {
    const plain = why === "pause" || (why !== "restart" && this.saysStatus(session.role));
    const words = this.carryOnWords(card, session) ?? (plain ? "Carry on where you stopped." : null);
    if (!words) return null;
    const lead = why === "restart" ? "Your last turn was cut off when the hive stopped."
      : why === "limit" ? "Your last turn stopped at the plan's usage limit."
      : why === "pause" ? "Your last turn stopped when the person paused the card."
      : "Your last turn stopped on an API error.";
    return `${lead} ${words}`;
  }

  private carryOnWords(card: CardRow, session: SessionRow): string | null {
    // A step turn checks first whether the step already happened, so it never runs twice.
    if (session.role === LANE_ROLE.build && this.runningStepOf(card)) {
      return "Check whether the step already happened. If it didn't, run it once. Then end with your report.";
    }
    const resumed = RESUMED[session.role];
    if (resumed) return resumed.message;
    if (session.role !== LANE_ROLE.spec) return null;
    if (card.judging) {
      return card.judging.kind === "answers" ? "Finish changing the spec to match the person's answers."
        : card.judging.kind === "send-back" ? "Finish reading the person's feedback, then end with your report."
        : "Finish judging the issues, then end with your report.";
    }
    const amendment = this.amending(card);
    if (amendment && !amendment.takenOver) return "Finish the amendment, then end with your report.";
    return null;
  }

  /**
   * The hold lifted: every card waiting for it carries on, and every talk or setup turn that hit it runs again, in one
   * list, the one that waited longest first (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md).
   */
  private carryOnAll(reason: LiftReason, lifted: Hold | null): void {
    const why = liftWhy(reason, lifted);
    const entries: RetryEntry[] = [];
    for (const card of this.db.listCards()) {
      if (card.waiting?.kind !== "limit" || this.deleting.has(card.id)) continue;
      entries.push({ at: card.waiting.since, what: `Carrying card ${card.id} on`, run: () => this.carryOn(card.id, why) });
    }
    entries.push(...this.pendingRetries(why));
    // A stable sort: on the same time, cards come before sessions, each in their own order.
    entries.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    this.runEntries(entries);
    this.hold.countChanged();
    // The setup queue waited for the hold: its next setup starts now.
    this.pumpSetups();
  }

  /** Runs each entry in turn; one that throws is logged and the rest still run. */
  private runEntries(entries: RetryEntry[]): void {
    for (const entry of entries) {
      try {
        entry.run();
      } catch (error) {
        this.log(`${entry.what} failed: ${String(error)}`);
      }
    }
  }

  /**
   * The sessions whose turn hit the limit and waits to run again, the oldest hit first, as carryOnAll's entries; only
   * `cardId`'s when given.
   */
  private pendingRetries(why: string, cardId?: string): RetryEntry[] {
    return this.db.sessionsRetryingOnLift()
      .filter((session) => !cardId || session.cardId === cardId)
      .map((session) => ({
        at: session.retryOnLift!,
        what: `Retrying session ${session.id} of card ${session.cardId}`,
        run: () => this.retryOnLift(session.id, why),
      }));
  }

  /**
   * A talk or setup turn that hit the limit runs again as Retry, or Set up again, would run it: the same session and
   * message, with the options `optionsFor` picks, not told why it stopped. On a paused card, or one in the bin, it waits,
   * field and all, for Resume or Restore. Otherwise the field goes first, so it runs once; it doesn't run when the card has moved on (the field
   * was cleared then) or a race left it somewhere it can't. Under the restart's gate, startTurn holds it as a held row.
   */
  private retryOnLift(sessionId: string, why: string): void {
    const session = this.db.getSession(sessionId);
    if (!session?.retryOnLift) return;
    const card = this.db.getCard(session.cardId);
    if (card?.paused || this.inBin(session.cardId)) return;
    this.db.updateSession(sessionId, { retryOnLift: null });
    if (!card || this.deleting.has(card.id)) return;
    if (session.role === SETUP) {
      if (!card.worktreePath || card.setup?.status === "running" || !SETUP_RETRY_LANES.includes(card.lane)) return;
      // An aside: the limit lifts on the hive's clock (docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md).
      this.addAside(card.id, card.lane, `${why} The worktree's setup runs again.`);
      void this.startSetup(card.id)
        .catch((error: unknown) => this.log(`Setting up card ${card.id} again failed: ${String(error)}`));
      return;
    }
    if (this.moving.has(card.id) || card.lane !== session.lane) return;
    if (this.turns.has(session.id) || session.turnRunning) return;
    const who = this.whoOf(card, session);
    this.addNote(card.id, session.lane, `${why} The ${who} carries on.`);
    try {
      this.startTurn(card.id, session.id, session.lastMessage ?? "", {
        ...this.optionsFor(card, session), origin: this.lastOrigin(session.id),
      });
    } catch (error) {
      this.addError(card.id, session.lane, `The ${who} couldn't carry on: ${sentence((error as Error).message)}`, ["retry"]);
      this.settle(card.id);
    }
  }

  /** A card's pending retries run now, when no hold stands: Resume runs them last. */
  private retryPendingFor(cardId: string, why: string): void {
    if (this.hold.standing()) return;
    this.runEntries(this.pendingRetries(why, cardId));
  }

  /**
   * A waiting card's turn runs again: the same session's turn, the blind review as Review starts it, or the landing as
   * Retry starts it. `why` says why a limit wait carries on (`liftWhy()`); null for an API wait's own timer.
   */
  private carryOn(cardId: string, why: string | null): void {
    const card = this.db.getCard(cardId);
    const wait = card?.waiting;
    // A card being parked keeps its wait: Park clears it, or ends it as Stop would if Park fails.
    if (!card || !wait || this.deleting.has(cardId) || this.parking.has(cardId)) return;
    if ((wait.kind === "limit") !== !!why) return;

    if (wait.kind === "limit" && wait.what === "landing") {
      this.db.updateCard(cardId, { waiting: null });
      this.addNote(cardId, "ship", `${why} Landing carries on.`);
      // A press runs its checks before it claims the project's lock: one at a time, the oldest wait first.
      this.landingCarryOn = this.landingCarryOn.then(() => this.land(cardId, { owed: true, untested: true }, "carry-on").catch((error: unknown) => {
        if (this.gone(cardId)) return;
        this.addError(cardId, "ship", `Landing couldn't carry on: ${sentence((error as Error).message)}`, ["retry"]);
        this.settle(cardId);
      }));
      return;
    }
    if (wait.what === "review") {
      // A limit wait ends here; an API wait stays on the card while the new review runs, so its next passing failure
      // counts as the next retry, and the fourth gives up.
      this.db.updateCard(cardId, { waiting: wait.kind === "api" ? { ...wait, running: true } : null });
      if (why) this.addNote(cardId, "spec", `${why} The review starts again.`);
      void this.reviewAgain(cardId);
      return;
    }

    if (wait.kind === "limit") this.db.updateCard(cardId, { waiting: null });
    else this.db.updateCard(cardId, { waiting: { ...wait, running: true } });
    this.runStoredTurn(
      cardId, { sessionId: wait.sessionId, started: wait.kind === "api" || wait.started }, wait.kind === "limit" ? "limit" : "api",
      why,
    );
  }

  /**
   * A stored turn runs again in its session: a limit or API wait's turn, or a paused card's on Resume
   * (docs/specs/2026-12-04-pause-a-card.md, Resume). A held-back turn never got its message, so it gets its stored one;
   * a turn that ran is told why it stopped, in a role the hive resumes. `lead` opens the chat note; none for an API
   * wait's own timer.
   */
  private runStoredTurn(
    cardId: string, stored: { sessionId: string | null; started: boolean }, why: "limit" | "api" | "pause", lead: string | null,
  ): void {
    const card = this.requireCard(cardId);
    const session = stored.sessionId ? this.db.getSession(stored.sessionId) : undefined;
    if (!session) {
      this.endWait(cardId);
      this.addError(cardId, card.lane, "The turn that waited is gone. Retry starts it again.", ["retry"]);
      this.settle(cardId);
      return;
    }
    // The verifier is never resumed: a new one reads the step back (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
    if (session.role === VERIFIER) {
      if (lead) this.addNote(cardId, card.lane, `${lead} A new verifier reads the step back.`);
      this.startVerifier(cardId);
      return;
    }
    const keeper = session.role === LANE_ROLE.spec && !!card.judging;
    const stepTurn = session.role === LANE_ROLE.build && !!this.runningStepOf(card);
    const lane = keeper || stepTurn ? card.lane : session.lane;
    const who = this.whoOf(card, session);
    const ran = stored.started;
    const told = ran && session.existsYet ? this.carryOnMessage(card, session, why) : null;
    let message = told ?? session.lastMessage ?? "";
    // An unfinished review whose Review & sign off request has ended goes again without the sign-off line, as Retry.
    if (!told && session.role === LANE_ROLE.spec && card.reviewApplying && !card.signoffAfterReview) {
      message = withoutSignoffLine(message);
    }
    if (lead) this.addNote(cardId, lane, `${lead} The ${who} ${ran ? "carries on" : "starts"}.`);
    const options: TurnOptions = {
      ...this.optionsFor(card, session), origin: this.lastOrigin(session.id), ...(why === "pause" ? { resumed: "pause" as const } : {}),
    };
    // The tester's run begins again first: the app starts, and the data is set aside again. A turn that ran is told so
    // (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, One way to start a tester turn).
    if (session.role === TESTER) {
      const tell = told ? `${told} ${RESTARTED_APP}` : message;
      void this.handOff(cardId, () => this.runTesterTurn(cardId, session.id, () => tell, options));
      return;
    }
    try {
      this.startTurn(cardId, session.id, message, options);
    } catch (error) {
      this.endWait(cardId);
      const line = `The ${who} couldn't carry on: ${sentence((error as Error).message)}`;
      if (keeper) this.keeperFailed(cardId, line);
      else if (stepTurn) this.stepFailed(cardId, this.runningStepOf(card)!, `it couldn't carry on: ${sentence((error as Error).message)}`);
      else if (session.role === SEEDER) {
        void this.seederCouldntGoOn(cardId, session, line)
          .catch((e: unknown) => this.log(`Ending the seeder of card ${cardId} failed: ${String(e)}`))
          .finally(() => this.settle(cardId));
        return;
      } else this.addError(cardId, lane, line, ["retry"]);
      this.settle(cardId);
    }
  }

  /** The options a session's turn runs with as the card stands: the spec keeper's, the amendment's, or its role's. */
  private optionsFor(card: CardRow, session: SessionRow): TurnOptions {
    if (session.role === LANE_ROLE.spec && card.judging) return this.keeperOptions(card.judging);
    if (session.role === LANE_ROLE.build && this.runningStepOf(card)) return this.stepOptions();
    if (this.amending(card)) return this.amendmentOptions();
    return this.turnOptions(session.role);
  }

  /** A blind review that waited starts again as Review starts it, with the card's sign-off request and its amendment. */
  private async reviewAgain(cardId: string): Promise<void> {
    const endWork = this.inFlight();
    try {
      const card = this.requireCard(cardId);
      const amendment = this.openAmendment(card);
      const diff = amendment ? await this.deps.git.diffFile(card.worktreePath!, amendment.base, card.specPath!) : undefined;
      this.review(cardId, diff, { signoff: card.signoffAfterReview });
    } catch (error) {
      if (this.gone(cardId)) return;
      this.endWait(cardId);
      this.db.updateCard(cardId, { signoffAfterReview: false });
      this.addError(cardId, "spec", `The review couldn't start again: ${sentence((error as Error).message)}`, ["review"]);
      this.settle(cardId);
    } finally {
      endWork();
    }
  }

  /**
   * Stop on a waiting card: the wait ends, and the role's own handler for a stopped turn runs, as if the turn had been
   * stopped while it ran.
   */
  private async stopWaiting(cardId: string): Promise<void> {
    const card = this.requireCard(cardId);
    const wait = card.waiting!;
    const name = limitWords(this.hold.standing()?.type);
    this.endWait(cardId);
    if (wait.kind === "limit" && wait.what === "landing") {
      this.addError(cardId, "ship", `Landing was stopped while it waited for the ${name}. Nothing reached main.`, ["retry"]);
    } else if (wait.what === "review") {
      this.onReviewEnded(cardId, { kind: "ok", interrupted: true }, true);
    } else {
      const session = wait.sessionId ? this.db.getSession(wait.sessionId) : undefined;
      if (session) {
        const keeper = session.role === LANE_ROLE.spec && !!card.judging;
        // Read before the handler runs, which may clear them.
        const ownHandler = keeper || (session.role === LANE_ROLE.spec && (!!this.amending(card) || card.reviewApplying));
        await this.dispatchTurnEnd(cardId, session, keeper, { kind: "ok", interrupted: true }, true, false);
        // A stopped talk turn writes no line: you reply to carry on. A turn the hive started that waited has nothing to
        // reply to, so it leaves Retry (docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md, Stop and Pause).
        if (!ownHandler && this.saysStatus(session.role) && !this.gone(cardId)) {
          this.addError(cardId, session.lane, `The ${this.whoOf(card, session)} was stopped.`, ["retry"]);
        }
      }
    }
    this.settle(cardId);
  }

  // ---------- the restart's gate (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md) ----------

  /** Work in flight starts: the returned function ends it. Without a gate, nothing is counted. */
  private inFlight(): () => void {
    return this.deps.gate?.begin() ?? (() => {});
  }

  /** Told after every landing, with the project's folder: the restart reads its count of new commits again. */
  onLandingEnded(listener: (root: string) => void): void {
    this.landingEnded = listener;
  }

  /**
   * A card turn that would start while the gate is up: it waits in a held row. A session that holds one already gets
   * the message added to it, so nothing you type is lost, and only the first gets a note.
   */
  private holdForRestart(
    card: CardRow, session: SessionRow, lane: Lane, message: string, origin: TurnOrigin, background: boolean,
  ): void {
    const existing = this.db.heldForSession(session.id);
    if (existing && joinsHeld(existing.message, message)) {
      this.db.appendHeld(existing.id, message, origin);
      return;
    }
    this.db.insertHeld({ cardId: card.id, sessionId: session.id, what: "turn", message, origin, background });
    if (existing) return;
    const keeper = session.role === LANE_ROLE.spec && !!card.judging;
    // A talk session's ready or waiting spoke for its last turn, and the held one comes next.
    if (!background && !keeper && this.saysStatus(session.role) && card.turnStatus) {
      this.db.updateCard(card.id, { turnStatus: null });
    }
    if (!background) {
      const who = this.whoOf(card, session);
      if (origin === "you") {
        const n = this.deps.gate?.liveCount() ?? 0;
        const lead = n > 0
          ? `The hive restarts once ${n} ${n === 1 ? "session finishes" : "sessions finish"}, so your message waits.`
          : "The hive is about to restart, so your message waits.";
        this.addNote(card.id, lane, `${lead} The ${who} gets it after the restart.`);
      } else {
        this.addNote(card.id, lane, `The hive is about to restart, so the ${who} starts after it.`);
      }
    }
    this.setState(card.id, "working");
  }

  /** The blind review, held before its session exists: one per card. */
  private holdReviewForRestart(cardId: string): void {
    if (!this.db.heldForCard(cardId).some((row) => row.what === "review")) {
      this.db.insertHeld({ cardId, sessionId: null, what: "review", message: "", origin: "hive" });
      this.addNote(cardId, "spec", "The hive is about to restart, so the spec reviewer starts after it.");
    }
    this.setState(cardId, "working");
  }

  /**
   * A turn Stop would interrupt runs now, or the card's developer is being started. The same sessions Stop interrupts
   * (cardSessions): a setup running in the background outside Build doesn't count, so Stop on a card that holds your
   * reply while its setup still installs drops the held turns instead of finding nothing to stop.
   */
  private liveTurnOn(cardId: string): boolean {
    return this.starting.has(cardId) || this.cardSessions(cardId).some((s) => this.turns.has(s.id));
  }

  /**
   * Stop on a card that holds turns for the restart: its rows go, and each role's stopped handling runs, as if the turn
   * had been stopped while it ran (as stopWaiting does for a wait).
   */
  private async stopHeld(cardId: string, held: HeldTurnRow[]): Promise<void> {
    for (const row of held) this.db.deleteHeld(row.id);
    for (const row of held) {
      if (row.what === "review") {
        this.onReviewEnded(cardId, { kind: "ok", interrupted: true }, true);
        continue;
      }
      const session = row.sessionId ? this.db.getSession(row.sessionId) : undefined;
      if (!session) continue;
      const keeper = session.role === LANE_ROLE.spec && !!this.requireCard(cardId).judging;
      await this.dispatchTurnEnd(cardId, session, keeper, { kind: "ok", interrupted: true }, true, false);
    }
    this.emitCard(cardId);
    this.settle(cardId);
  }

  /**
   * The setup a landing runs again before its tests, running or in the queue. One the hive's stop cut off isn't resumed
   * and leaves the queue: the earlier setup comes back, so Retry finds a finished one, and runs it again itself. Left
   * running, Retry would land the card with no tests (docs/changelog/2026-12-25-ship-prepares-the-worktree-again.md).
   */
  private setupOfCutLanding(card: CardRow): boolean {
    return card.lane === "ship" && !!card.landing && card.setup?.status === "running" && !!card.setup.previous;
  }

  /**
   * Whether a turn of this session, cut off by a restart, is resumed by itself at the next start: the planner's,
   * developer's, reviewer's and setup's, the spec keeper's, and an amendment you haven't taken over. The rest (a talk
   * reply, a blind review, a review being applied) get their cut-off line and wait for you. recoverAfterRestart and the
   * restart panel's counts both read it, so they can't disagree.
   */
  resumesAfterRestart(card: CardRow, session: SessionRow): boolean {
    if (session.role === SPEC_REVIEWER || session.role === COMMITTER) return false;
    // Try it's seeder isn't resumed: its run ends as cut off, and Try it's app starts. Check's is, as every hands-off
    // turn in Check is (docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md).
    if (session.role === SEEDER) return session.lane === "check";
    if (session.role === SETUP && this.setupOfCutLanding(card)) return false;
    if (RESUMED[session.role]) return true;
    if (session.role !== LANE_ROLE.spec) return false;
    if (card.judging) return true;
    const amendment = this.amending(card);
    return !!amendment && !amendment.takenOver;
  }

  /** Every live card turn, oldest first, for the restart panel's Running now and what restarting waits for. */
  liveWork(): RestartRunning[] {
    const out: RestartRunning[] = [];
    for (const [sessionId, turn] of this.turns) {
      if (this.killed.has(turn)) continue;
      const session = this.db.getSession(sessionId);
      const card = session ? this.db.getCard(session.cardId) : undefined;
      if (!session || !card) continue;
      const row = this.db.lastTurnFor(sessionId);
      out.push({
        kind: "card", id: card.id, projectId: card.projectId, lane: card.lane, who: this.whoOf(card, session),
        title: card.title, startedAt: row && !row.endedAt ? row.startedAt : null,
        asks: this.db.openPendingForSession(sessionId).some((p) => this.waiters.has(p.id)),
        resumes: this.resumesAfterRestart(card, session),
      });
    }
    // A tester's run with no turn yet, or no more: the app runs and the data is set aside, so Restart and update waits for
    // it (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, Check).
    for (const cardId of this.testerRuns.keys()) {
      const card = this.db.getCard(cardId);
      const tester = this.db.getSessionFor(cardId, "check", TESTER);
      if (!card || (tester && this.turns.has(tester.id))) continue;
      out.push({
        kind: "card", id: card.id, projectId: card.projectId, lane: card.lane, who: ROLE_WORDS[TESTER]!, title: card.title,
        startedAt: null, asks: false, resumes: true,
      });
    }
    return out.sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? ""));
  }

  /** The landing under way, if any: a restart always waits for it. */
  landingNow(): { cardId: string; title: string } | null {
    for (const cardId of this.landingProjects.values()) {
      const card = this.db.getCard(cardId);
      if (card) return { cardId, title: card.title };
    }
    return null;
  }

  /** Whether a landing runs in the repo at `root`: a fetch there would fight it over origin/main's lock. */
  landingIn(root: string): boolean {
    const same = (a: string, b: string) => process.platform === "win32"
      ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b);
    for (const projectId of this.landingProjects.keys()) {
      const path = this.db.getProject(projectId)?.path;
      if (path && same(path, root)) return true;
    }
    return false;
  }

  /** The card turns the gate holds, oldest first, for the panel's "Waiting for the restart". */
  heldList(): RestartHeld[] {
    const listed = new Set<string>();
    return this.db.listHeld().flatMap((row): RestartHeld[] => {
      if (!row.cardId) return [];
      // A session whose messages hold a command has a row for each part, and is one line.
      if (row.sessionId && listed.has(row.sessionId)) return [];
      if (row.sessionId) listed.add(row.sessionId);
      const card = this.db.getCard(row.cardId);
      if (!card) return [];
      const session = row.sessionId ? this.db.getSession(row.sessionId) ?? null : null;
      const who = row.what === "review" || session ? this.whoOf(card, session) : "session";
      return [{ kind: "card", id: card.id, title: card.title, who, since: row.since }];
    });
  }

  /**
   * As the hive exits to restart: each session's messages that missed an ending turn become held rows, so they start
   * after the restart. Returns how many rows it made.
   */
  holdFollowUps(): number {
    let made = 0;
    for (const [sessionId, messages] of this.followUps) {
      const session = this.db.getSession(sessionId);
      if (!session || !this.db.getCard(session.cardId)) continue;
      // A row for each group, as a turn's end takes them, so a command still runs on its own after the restart.
      for (let next = takeFollowUp(messages); next; next = takeFollowUp(next.rest)) {
        const existing = this.db.heldForSession(sessionId);
        if (existing && joinsHeld(existing.message, next.message)) {
          this.db.appendHeld(existing.id, next.message, "you");
          continue;
        }
        this.db.insertHeld({ cardId: session.cardId, sessionId, what: "turn", message: next.message, origin: "you" });
        made++;
      }
    }
    this.followUps.clear();
    return made;
  }

  /**
   * As the hive exits to restart: every running turn's Claude Code process is ended with its end handlers turned off.
   * Their rows stay open and their sessions marked running, which the next start reads as cut off. Returns how many.
   */
  standDownAll(): number {
    let killed = 0;
    for (const [sessionId, turn] of this.turns) {
      if (this.killed.has(turn)) continue;
      this.killed.add(turn);
      killed++;
      try {
        turn.kill();
      } catch (error) {
        this.log(`Ending session ${sessionId}'s process failed: ${String(error)}`);
      }
    }
    for (const timer of [...this.setupTimers.values(), ...this.setupRunTimers.values()]) clearTimeout(timer);
    return killed;
  }

  /**
   * The held card turns carry on, oldest first: after the restart, on Cancel, or after a failed check. A turn goes as a
   * waiting turn's carry-on goes, with the options it would get and who started it; a review as a review that waited
   * starts. Returns how many started.
   */
  carryOnHeld(why: HeldWhy): number {
    const lead = HELD_LEAD[why];
    let started = 0;
    for (const row of this.db.listHeld()) {
      if (!row.cardId) continue;
      this.db.deleteHeld(row.id);
      const card = this.db.getCard(row.cardId);
      if (!card || this.deleting.has(card.id)) continue;
      started++;
      if (row.what === "review") {
        this.addNote(card.id, "spec", `${lead}, so the spec reviewer starts now.`);
        void this.reviewAgain(card.id);
        continue;
      }
      const session = row.sessionId ? this.db.getSession(row.sessionId) : undefined;
      // A setup's row (the one background turn) ends its setup instead, so the setup queue's slot frees.
      if (!session && row.background && card.setup?.status === "running") {
        this.endSetup(card.id, { reason: "The turn that waited for the restart is gone." });
        continue;
      }
      if (!session) {
        this.addError(card.id, card.lane, "The turn that waited for the restart is gone. Retry starts it again.", ["retry"]);
        this.settle(card.id);
        continue;
      }
      this.startHeld(card, session, row, lead);
    }
    return started;
  }

  private startHeld(card: CardRow, session: SessionRow, row: HeldTurnRow, lead: string): void {
    const keeper = session.role === LANE_ROLE.spec && !!card.judging;
    const lane = keeper ? card.lane : session.lane;
    const who = this.whoOf(card, session);
    if (!row.background) {
      this.addNote(card.id, lane, row.origin === "you"
        ? `${lead}, so the ${who} gets your message now.`
        : `${lead}, so the ${who} starts now.`);
    }
    // The session's turn already runs again (resumed after the restart): the message joins it, as yours would.
    const running = this.turns.get(session.id);
    if (running) {
      this.joinTurn(session.id, running, row.message);
      return;
    }
    try {
      // Read inside the try: a missing spec format becomes the turn's error line, not a failed carry-on of the rest.
      const options = keeper ? this.keeperOptions(card.judging!)
        : session.role === LANE_ROLE.spec && this.amending(card) ? this.amendmentOptions()
        : session.role === LANE_ROLE.build && this.runningStepOf(card) ? this.stepOptions()
        : this.turnOptions(session.role);
      // A held tester turn begins its run first, through the tester's one starter; it reports its own failures.
      if (session.role === TESTER) {
        void this.handOff(card.id, () => this.runTesterTurn(card.id, session.id, () => row.message, { ...options, origin: row.origin }));
        return;
      }
      this.startTurn(card.id, session.id, row.message, { ...options, origin: row.origin });
    } catch (error) {
      const line = `The ${who} couldn't start: ${sentence((error as Error).message)}`;
      const step = session.role === LANE_ROLE.build ? this.runningStepOf(this.requireCard(card.id)) : null;
      if (keeper) this.keeperFailed(card.id, line);
      else if (step) this.stepFailed(card.id, step, `it couldn't start: ${sentence((error as Error).message)}`);
      // A held setup turn holds the setup queue's slot: it ends as a setup that couldn't start, so the slot frees and
      // Build goes ahead (docs/specs/2026-12-18-worktree-setups-take-turns.md, The pump).
      else if (session.role === SETUP) {
        if (this.requireCard(card.id).setup?.status === "running") {
          this.endSetup(card.id, { reason: `It couldn't start: ${sentence((error as Error).message)}` });
        } else {
          this.releaseSetup(card.id);
        }
      }
      else this.addError(card.id, lane, line, ["retry"]);
      this.settle(card.id);
    }
  }

  /**
   * The gate came down without a restart (Cancel, or a failed check): stored API waits get their timers again, the
   * held turns start, and every queue of Land on main carries on. Returns how many held turns started.
   */
  afterGateDown(why: Exclude<HeldWhy, "restart">): number {
    for (const card of this.db.listCards()) {
      const wait = card.waiting;
      if (wait?.kind === "api" && !wait.running && !this.apiTimers.has(card.id)) this.armApiWait(card.id, wait.at);
    }
    const started = this.carryOnHeld(why);
    const queued = new Set(this.db.listCards().filter((card) => card.queueTicket !== null).map((card) => card.projectId));
    for (const projectId of queued) {
      try {
        this.landNext(projectId);
      } catch (error) {
        this.log(`Starting the next landing of project ${projectId} failed: ${String(error)}`);
      }
    }
    // The setup queue waited for the gate too. After the held turns, so a held setup turn takes the slot first.
    this.pumpSetups();
    return started;
  }

  // ---------- turns ----------

  /** What a role's turns need beyond the basics (spec: Session runner). */
  private turnOptions(roleName: string): TurnOptions {
    const turn = ROLE_TURNS[roleName] ?? {};
    return {
      ...(turn.specFormat?.length
        ? { extraInstructions: turn.specFormat.map((file) => this.formatFile(file)).join("\n\n") }
        : {}),
      ...(turn.report ? { outputFormat: turn.report } : {}),
      ...(turn.taskTools ? { taskTools: true } : {}),
      // Turn settings the session isn't told about stay here, out of ROLE_TURNS.
      ...(roleName === SETUP ? { background: true } : {}),
    };
  }

  /**
   * A role's options, once its file is known to load too. A press that moves a card to a role it then starts asks this
   * before it moves anything, so a broken role file or a missing format.md refuses the press.
   */
  private checkedOptions(roleName: string): TurnOptions {
    this.deps.role(roleName);
    return this.turnOptions(roleName);
  }

  /**
   * run_tests: starts the card's whole suite in its turn, or goes on waiting for the one this turn asked for. It answers
   * with the result, or with where the run stands once `testsWaitMs` has passed.
   */
  private async runTests(cardId: string, sessionId: string): Promise<string> {
    const card = this.db.getCard(cardId);
    if (!card || !card.worktreePath || !this.turns.has(sessionId)) return "No tests ran: the turn has ended.";
    let suite = this.suiteRuns.get(sessionId);
    if (!suite) {
      const test = this.landingTests(card);
      if (!test.command) return `No tests ran: ${test.why}. Run the project's tests yourself, if it has any.`;
      const abort = new AbortController();
      const started: SuiteOfSession = { abort, waiting: false, done: Promise.resolve(stoppedRun()) };
      started.done = this.testQueue.run({
        command: test.command, cwd: card.worktreePath, timeoutMs: LANDING_TEST_LIMIT_MS, signal: abort.signal,
        onWait: () => (started.waiting = true), onStart: () => (started.waiting = false),
      });
      suite = started;
      this.suiteRuns.set(sessionId, suite);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), this.deps.testsWaitMs ?? TESTS_WAIT_MS);
      timer.unref?.();
    });
    const result = await Promise.race([suite.done, later]);
    clearTimeout(timer);
    if (result === null) {
      return suite.waiting
        ? "Not started yet: another card's tests are running. Call run_tests again to go on waiting."
        : "Still running. Call run_tests again to go on waiting.";
    }
    if (this.suiteRuns.get(sessionId) === suite) this.suiteRuns.delete(sessionId);
    if (result.ok) return "The tests passed.";
    const shown = failureExcerpt(result.output).join("\n");
    return [`The tests failed. ${result.reason}`, ...failedLines("Failed:", result.failures), ...(shown ? [shown] : [])].join("\n\n");
  }

  /** The hive's own tools a role's sessions are offered, from ROLE_TURNS, bound to the card. */
  private hiveToolsFor(roleName: string, cardId: string, sessionId: string): HiveTools | undefined {
    const names = ROLE_TURNS[roleName]?.tools ?? [];
    if (names.length === 0) return undefined;
    // A turn Park stopped writes nothing through them: they answer in text, as their own refusals do.
    const parked = () => this.parkedSessions.has(sessionId);
    const card = this.db.getCard(cardId);
    const session = this.db.getSession(sessionId);
    const ideas = !!card && !!session && ideasOffered(card, session) && names.includes("add_idea");
    const PARKED = "Not saved: the card was parked.";
    return {
      ...(names.includes("write_brief")
        ? { writeBrief: (brief: Brief) => Promise.resolve(parked() ? PARKED : this.writeBrief(cardId, brief)) }
        : {}),
      ...(names.includes("size_card")
        ? { sizeCard: (input: SizeCardInput) => Promise.resolve(parked() ? PARKED : this.sizeCard(cardId, input)) }
        : {}),
      ...(names.includes("copy_local_files")
        ? { copyLocalFiles: (paths: string[]) => (parked() ? Promise.resolve(PARKED) : this.copyLocalFiles(cardId, paths)) }
        : {}),
      ...(names.includes("set_mockup")
        ? {
            setMockup: (input: { page?: string; link?: string; versions?: { name: string; page: string }[] }) =>
              Promise.resolve(parked() ? PARKED : this.setMockup(cardId, input)),
          }
        : {}),
      ...(names.includes("run_tests") ? { runTests: () => this.runTests(cardId, sessionId) } : {}),
      // Both only read, so a turn Park stopped may still call them. They're bound to the card's own project.
      ...(names.includes("list_cards")
        ? { listCards: () => this.cardRead("Not listed", cardId, (card) => this.cardReads.cardList(card.projectId, { cardId })) }
        : {}),
      ...(names.includes("read_card")
        ? { readCard: (input: { card: string }) => this.cardRead("Not read", cardId, (card) => this.cardReads.readCardText(card.projectId, input.card)) }
        : {}),
      ...(names.includes("set_status")
        ? {
            setStatus: (input: { status: "ready" | "waiting"; waitingFor?: string }) =>
              Promise.resolve(parked() ? "Not recorded: the card was parked." : this.setStatus(cardId, input)),
          }
        : {}),
      ...(ideas
        ? {
            ideasFor: "card" as const,
            addIdea: async (input: CardIdeaInput) => this.cardIdeaAnswer(cardId, sessionId, (from) => this.addIdeaFromCard(from, input)),
            addPhases: async (input: AddPhasesInput) => this.cardIdeaAnswer(cardId, sessionId, (from) => this.addPhasesAfterCard(from, input)),
          }
        : {}),
    };
  }

  /**
   * A card session's add_idea or add_phases, answered in text (docs/changelog/2026-12-31-card-sessions-add-ideas.md). The card is
   * looked at again when the call comes: it may have been parked, deleted or moved on since the turn began.
   */
  private cardIdeaAnswer(cardId: string, sessionId: string, add: (card: CardRow) => string): string {
    const card = this.db.getCard(cardId);
    if (!card || this.deleting.has(cardId)) return "Not added: this card is gone.";
    // Park sends the card back to Ideas, so a call that comes after it says so too.
    if (this.parkedSessions.has(sessionId) || this.parking.has(cardId) || card.lane === "ideas") return "Not added: the card was parked.";
    const session = this.db.getSession(sessionId);
    if (!session || !ideasOffered(card, session)) return "Not added: the card has moved on.";
    try {
      return add(card);
    } catch (error) {
      return `Not added: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  /** add_idea for a card's session: a plain idea in the card's project, with no copy of this chat. */
  private addIdeaFromCard(card: CardRow, input: CardIdeaInput): string {
    const waits = input.waitsForThisCard === true;
    const [made] = this.writeCardIdeas(card, [input], waits ? "card" : "nothing");
    const what = waits ? "It waits for this card." : "It waits for nothing.";
    this.addIdeaLine(card, "Made an idea", made!, what);
    return `Added “${made!.title}” to the Ideas lane, id ${made!.id}. ${what}`;
  }

  /** add_phases for a card's session: this card is phase 1, and the phases it gives are 2 and on. */
  private addPhasesAfterCard(card: CardRow, input: AddPhasesInput): string {
    if (!Array.isArray(input.phases) || input.phases.length === 0) throw new HttpError(400, "Add at least one phase first.");
    const made = this.writeCardIdeas(card, input.phases, "card");
    made.forEach((idea, i) => this.addIdeaLine(card, `Made phase ${i + 2} of ${made.length + 1}`, idea,
      i === 0 ? "It waits for this card." : `It waits for phase ${i + 1}.`));
    return [
      `Added ${made.length === 1 ? "1 phase" : `${made.length} phases`} to the Ideas lane, after this card as phase 1. The ` +
        "first waits for this card, and each later one for the one before it:",
      ...made.map((idea, i) => `${i + 2}. “${idea.title}”, id ${idea.id}`),
    ].join("\n");
  }

  /** The note a card's new idea leaves in the chat it came from, linking to it. */
  private addIdeaLine(card: CardRow, said: string, idea: { id: string; title: string }, waits: string): void {
    const title = /[.!?]$/.test(idea.title) ? idea.title : `${idea.title}.`;
    this.addChat(card.id, card.lane, "hive", `${said}: ${title} ${waits}`, { linkTo: idea.id });
  }

  /**
   * Adds a card's ideas, all or none, each ending in the line that names the card; each after the first waits for the one
   * before. A message can reach the session twice, sent again when the plan's limit lifts, so an idea this card has made
   * already is refused, from any start or lane. The card's own notes link to those ideas.
   */
  private writeCardIdeas(
    card: CardRow, ideas: readonly { title: string; text: string }[], firstWaitsFor: "card" | "nothing",
  ): { id: string; title: string }[] {
    const first = firstWaitsFor === "card" ? [card.id] : [];
    // The words alone: an idea from a card has no pictures, and the session may have copied the hive's own last line.
    const plain = (text: string) => withoutOriginLine(splitImages(text).words);
    const made = [...new Set(this.db.eventsOf(card.id, ["chat"], { all: true }).map((event) => event.data?.cardId))]
      .flatMap((id) => (typeof id === "string" && !this.deleting.has(id) ? this.db.getCard(id) ?? [] : []))
      .filter((idea) => !idea.dropped);
    ideas.forEach((idea, i) => {
      this.checkIdeaAdd(card.projectId, idea.title, idea.text, null, undefined, i === 0 ? first : []);
      if (!plain(idea.text)) throw new HttpError(400, "Type an idea first.");
      if (!made.some((old) => old.ideaTitle === idea.title.trim() && plain(old.ideaText) === plain(idea.text))) return;
      throw new HttpError(409, ideas.length > 1 ? `“${idea.title.trim()}” was already added.` : "That idea was already added.");
    });
    const added = ideas.map((idea) => ({ id: randomUUID(), title: idea.title.trim() }));
    this.db.transaction(() => ideas.forEach((idea, i) => this.writeIdea(
      added[i]!.id, card.projectId, idea.title, `${plain(idea.text)}\n\n${originLine(card)}`, null,
      i === 0 ? first : [added[i - 1]!.id])));
    for (const idea of added) this.emitCard(idea.id);
    if (first.length > 0) this.emitCard(card.id);
    return added;
  }

  /** A card session's list_cards or read_card: a failure is an answer in text, as a project chat's is. */
  private async cardRead(failed: string, cardId: string, read: (card: CardRow) => string | Promise<string>): Promise<string> {
    const card = this.db.getCard(cardId);
    if (!card || this.deleting.has(cardId)) return `${failed}: this card is gone.`;
    try {
      return await read(card);
    } catch (err) {
      return `${failed}: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  /** Whether a role's sessions say ready or waiting as their turns end: the three talk lanes' roles. */
  private saysStatus(role: string): boolean {
    return ROLE_TURNS[role]?.tools?.includes("set_status") ?? false;
  }

  private startTurn(cardId: string, sessionId: string, message: string, options: TurnOptions = {}): void {
    const card = this.requireCard(cardId);
    // Refused before anything is stored or marked running.
    this.refuseWithoutWorktree(card);
    const session = this.db.getSession(sessionId)!;
    // How the card came back a lane, told once at the top of the session's next words. A command must stay the message's
    // first word, so it's told after one. A Retry's stored message may start with it already.
    const note = session.backNote && commandWord(message) === null ? session.backNote : null;
    if (note && !message.startsWith(note)) message = `${note}\n\n${message}`;
    const { background, origin = "hive", resumed, ...turnOptions } = options;
    // The spec reviewer's report and a background setup's working are for the hive, not for the chat.
    const quiet = session.role === SPEC_REVIEWER || !!background;
    // A spec keeper turn speaks in the lane the card is in, as the keeper, not in Spec's chat as the writer.
    const keeper = session.role === LANE_ROLE.spec && !!card.judging;
    // A step turn speaks in the lane the card is in, as the developer, as a keeper turn does as the keeper.
    const stepTurn = session.role === LANE_ROLE.build && !!this.runningStepOf(card);
    const chatLane = keeper || stepTurn ? card.lane : session.lane;
    const author: ChatAuthor = keeper ? "spec-keeper" : AUTHOR[session.role] ?? "hive";
    const hiveTools = this.hiveToolsFor(session.role, cardId, sessionId);
    // The project's rules for this role ride after everything else the role gets; with none, the request is as before.
    const rules = rulesBlock(this.rulebookOf(card.projectId), session.role);
    if (rules) turnOptions.extraInstructions = [turnOptions.extraInstructions, rules].filter(Boolean).join("\n\n");
    // Stored first: Retry after a turn that couldn't start sends this message again, as the one who started it, so a turn
    // that never ran keeps its origin through Retry, the carry-on and Resume
    // (docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md, Carrying on).
    this.db.updateSession(sessionId, { lastMessage: message, lastOrigin: origin });
    // Resolved before the turn is marked running, so a broken role file leaves no running turn behind.
    const role = this.deps.role(session.role);
    if (note) this.db.updateSession(sessionId, { backNote: null });
    // While the restart's gate is up, every turn waits in a held row, talk and setup included, and starts after the
    // restart, on Cancel, or after a failed check (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md,
    // No new turn starts). The blind review is held in review(), before its session exists.
    if (this.deps.gate?.up) {
      this.holdForRestart(card, session, chatLane, message, origin, !!background);
      return;
    }
    // A paused card starts no turn: the first that would start becomes its paused turn, which Resume runs. This catches
    // every start without your press: the limit lifting, an API retry, a setup's end, a restart's carry-on. A setup runs
    // in the background and passes (docs/specs/2026-12-04-pause-a-card.md, While paused).
    if (!background && card.paused) {
      this.holdForPause(card, session, { message: session.lastMessage, origin: session.lastOrigin });
      return;
    }
    // While the plan's limit holds, a hands-off turn waits with its message stored, and starts when the limit lifts
    // (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md, Holding back new turns). The blind review is held
    // back in review(), before its session exists.
    if (!background && session.role !== SPEC_REVIEWER && this.hold.standing() && this.waitsOnApi(card, session, origin)) {
      this.holdBack(cardId, session, chatLane, "turn");
      return;
    }
    // A tester turn runs only inside its run, which runTesterTurn begins: the app up and the data set aside. A held or
    // paused tester turn was stored above, before this check (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md).
    if (session.role === TESTER && !this.testerRuns.has(cardId)) throw new Error("The tester's run isn't up.");
    // The tester's own headless browser, and none of the person's MCP servers
    // (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, The browser).
    const browser = ROLE_TURNS[session.role]?.browser
      ? { mcp: { browser: browserServer(this.testerRuns.get(cardId)?.output ?? join(tmpdir(), "hive-tester-output")) }, strictMcp: true }
      : {};
    // The turn's row, for the session's feed: who started it, and the role it rides as in another role's session.
    const turnRow = this.startTurnRow(cardId, sessionId, origin, this.turnLabel(card, session, resumed ?? null));
    this.db.updateSession(sessionId, { turnRunning: true });
    this.withdrawn.delete(sessionId);
    if (!background) {
      // A talk session's ready or waiting speaks for the turn that said it, so the next one starts without it
      // (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md, What it's stored as). A keeper turn isn't its talk, and
      // a command's turn keeps it: only a set_status during it replaces it (docs/changelog/2026-12-23-command-list-with-slash.md).
      if (!keeper && this.saysStatus(session.role) && card.turnStatus && commandWord(message) === null) {
        this.db.updateCard(cardId, { turnStatus: null });
      }
      this.setState(cardId, "working");
      this.deps.hub.emit({ type: "turn.started", cardId });
    }
    this.pulse.now(cardId, sessionId);

    let turn: RunningTurn;
    try {
      turn = this.deps.runner.start(
        {
          sessionId,
          resume: session.existsYet,
          cwd: card.worktreePath!,
          role,
          message,
          ...(hiveTools ? { hiveTools } : {}),
          ...browser,
          ...turnOptions,
        },
        {
          // A turn Park stopped writes nothing more, however late: the card it would write to has started over
          // (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md, Park, step by step).
          onTextDelta: (text) => {
            if (this.parkedSessions.has(sessionId)) return;
            if (!quiet) this.deps.hub.emit({ type: "chat.delta", cardId, text });
            this.deps.hub.emit({ type: "session.delta", cardId, sessionId, text });
          },
          onTextBlock: (text) => {
            // An interrupted turn of a card being deleted may still flush a block: there's no card to write it to.
            if (!quiet && !this.deleting.has(cardId) && !this.parkedSessions.has(sessionId)) this.addChat(cardId, chatLane, author, text);
          },
          onActivity: (text) => {
            if (this.parkedSessions.has(sessionId)) return;
            if (!background) this.deps.hub.emit({ type: "chat.activity", cardId, text });
            this.deps.hub.emit({ type: "session.activity", cardId, sessionId, text });
          },
          onMessage: () => {
            if (!this.deleting.has(cardId) && !this.parkedSessions.has(sessionId)) this.pulse.touch(cardId, sessionId);
          },
          // Only the developer's list is shown (docs/specs/2026-11-28-build-lane-checklist.md).
          onChecklist: (change) => {
            if (session.role === LANE_ROLE.build && !stepTurn && !this.deleting.has(cardId) && !this.parkedSessions.has(sessionId)) {
              this.changeChecklist(cardId, change);
            }
          },
          onSessionCreated: () => this.db.updateSession(sessionId, { existsYet: true }),
          canUseTool: (toolName, input, signal) => this.canUseTool(cardId, session, toolName, input, signal),
        },
      );
    } catch (error) {
      // The turn never started: take its mark back, the way a turn's normal end does. No error line: callers report it.
      // It never started, so it used nothing.
      this.endTurnRow(cardId, turnRow.id, `failed: ${error instanceof Error ? error.message : String(error)}`, NO_USAGE);
      this.db.updateSession(sessionId, { turnRunning: false });
      if (!background) this.settle(cardId);
      this.pulse.now(cardId, sessionId);
      throw error;
    }
    this.turns.set(sessionId, turn);
    // A turn on the session is moving on from a turn that hit the limit: its pending retry goes.
    // What waited behind that turn goes once this one ends.
    const stored = this.db.getSession(sessionId);
    if (stored?.retryOnLift) this.db.updateSession(sessionId, { retryOnLift: null });
    if (stored?.afterRetry.length) {
      this.followUps.set(sessionId, [...stored.afterRetry, ...(this.followUps.get(sessionId) ?? [])]);
      this.db.updateSession(sessionId, { afterRetry: [] });
    }
    if (session.lane === "spec") this.refreshSpec(cardId);
    // Every setup turn holds the setup queue's slot: one the pump started, one resumed after a restart, and a held one
    // that starts after the gate goes down (docs/specs/2026-12-18-worktree-setups-take-turns.md, The pump).
    if (session.role === SETUP) this.setupsRunning.add(cardId);
    // A setup the pump started has its 20 minutes from runSetup already; any other setup turn gets its own here.
    if (session.role === SEEDER || (session.role === SETUP && !this.setupRunTimers.has(cardId))) {
      // An install prompt or a server that never returns mustn't hang setup, and Build with it; nor the seeder, and the
      // tester or Try it with it. A setup gets 20 minutes and the seeder 10
      // (docs/specs/2026-12-21-ship-runs-the-tests-when-setup-ran-out-o.md, The setup's limit).
      const timer = setTimeout(() => {
        if (this.turns.get(sessionId) !== turn) return;
        this.timedOut.add(sessionId);
        void turn.interrupt();
      }, this.deps.setupLimitMs ?? (session.role === SEEDER ? SEEDER_LIMIT_MS : SETUP_LIMIT_MS));
      timer.unref?.();
      this.setupTimers.set(sessionId, timer);
    }

    void turn.done
      .catch((error: unknown): TurnOutcome => ({
        kind: "error",
        message: error instanceof Error ? error.message : String(error),
      }))
      .then(async (outcome) => {
        // A turn killed as the hive exits to restart runs nothing: it stays marked running with its row open, so the
        // next start reads it as cut off (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md).
        if (this.killed.has(turn)) return;
        // From here to the follow-up's start, the end is work in flight: the restart waits for it.
        const endWork = this.inFlight();
        try {
          if (this.turns.get(sessionId) === turn) this.turns.delete(sessionId);
          // Its tests end with the turn that asked for them.
          this.suiteRuns.get(sessionId)?.abort.abort();
          this.suiteRuns.delete(sessionId);
          // Before the deleting card's early return: an update that may find no row, once the card's rows are gone.
          this.endTurnRow(
            cardId, turnRow.id,
            turnOutcomeLine(outcome, this.stopping.has(sessionId), !!turnOptions.outputFormat, this.pausing.has(sessionId)),
            outcome.usage ?? null,
          );
          // The tester's run ends with its turn, however it ends, before the round can land, the turn pause, or wait for
          // Claude's API: no app runs in Check outside a tester turn (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
          if (session.role === TESTER) {
            const clean = outcome.kind === "ok" && !outcome.interrupted && !this.stopping.has(sessionId);
            await this.endTesterRun(cardId, {
              finished: clean, drop: this.deleting.has(cardId), keep: this.parkedSessions.has(sessionId),
            });
          }
          // A card being deleted: nothing is written back, only this turn's bookkeeping goes.
          if (this.deleting.has(cardId)) return this.standDown(cardId, sessionId);
          // A turn Park stopped: its row and usage are stored, and nothing else of it reaches the card.
          if (this.parkedSessions.has(sessionId)) return this.parkedTurnEnded(session, keeper, outcome);
          // Pause stopped it: no wait, no role's handler, no error line and no Retry
          // (docs/specs/2026-12-04-pause-a-card.md, Pause).
          if (this.pausing.has(sessionId)) return this.endPausedTurn(cardId, session, !!background);
          const stopped = this.stopping.delete(sessionId);
          this.db.updateSession(sessionId, { turnRunning: false });
          this.pulse.now(cardId, sessionId);
          this.dropOpenPending(cardId, sessionId);
          const withdrew = this.withdrawn.delete(sessionId);

          // A hands-off turn that hit the plan's limit, or a passing API failure, waits instead of failing: its role's
          // handler doesn't run, so nothing it would clear is cleared (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md).
          const handsOff = !background && this.waitsOnApi(this.requireCard(cardId), session, origin);
          const apiError = !stopped && outcome.kind === "error" ? outcome.apiError : undefined;
          let ended = outcome;
          let waits = false;
          if (handsOff && (apiError?.kind === "limit" || apiError?.kind === "passing")) {
            const gaveUp = this.waitOrStop(cardId, session, chatLane, apiError);
            if (gaveUp === null) waits = true;
            else ended = { ...(outcome as Extract<TurnOutcome, { kind: "error" }>), line: gaveUp };
          } else if (handsOff) {
            // A turn that ended without an API failure ends any wait it carried on from.
            this.endWait(cardId);
            this.hold.turnEndedWithoutLimit();
          } else {
            // A retried turn that stopped being hands-off meanwhile (you took its amendment over) ends its wait too.
            const wait = this.db.getCard(cardId)?.waiting;
            if (wait?.kind === "api" && wait.sessionId === sessionId) this.endWait(cardId);
            if (apiError?.kind === "limit" && outcome.kind === "error") {
              ended = { ...outcome, line: this.plainLimitLine(this.requireCard(cardId), session, apiError) };
              // A talk or setup turn ends as before, but sets the one hold and leaves a pending retry, run once the limit
              // lifts. A talk reply's own Stuck notification tells the person, so its limit counts as notified; a setup's
              // marks nothing, so the first hands-off wait still sends the Usage limit notification
              // (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md). Try it's seeder keeps only the plain
              // line and Retry: it sets no hold and leaves no retry, so Retry runs it at once
              // (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md).
              if (session.role !== SEEDER) {
                const limit = apiError.limit ?? { type: "unknown", resetsAt: null };
                this.hold.hit({
                  type: limit.type, resetsAt: limit.resetsAt, cardId, notice: session.role === SETUP ? "none" : "told",
                });
                this.db.updateSession(sessionId, { retryOnLift: new Date().toISOString() });
              }
            }
          }
          // A message a hook blocked never reached the session: the line says so, and names the role.
          if (!stopped && ended.kind === "error" && ended.blockedByHook !== undefined && !ended.line) {
            ended = { ...ended, line: hookBlockedLine(this.whoOf(this.requireCard(cardId), session), ended.blockedByHook) };
          }
          // Before the role's handler, which may sign the card off by itself: a talk turn that failed or stopped leaves no
          // status, and a spec writer's `waiting` ends the hive's own sign-off
          // (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md, The hive's own sign-off).
          if (!waits && !keeper && this.saysStatus(session.role)) {
            const clean = ended.kind === "ok" && !ended.interrupted && !stopped && !withdrew;
            if (!clean) this.clearTurnStatus(cardId);
            else if (session.role === LANE_ROLE.spec) this.waitingEndsSignoff(cardId);
          }
          if (!waits) await this.dispatchTurnEnd(cardId, session, keeper, ended, stopped, withdrew);
          // The designer may have changed the folder's files without naming a new mockup (exports copied in beside a
          // link, pages removed), so the page's file list and Good's hints are read again once its turn ends.
          if (session.role === LANE_ROLE.mockup) this.emitMockup(cardId);

          if (!background) this.deps.hub.emit({ type: "chat.activity", cardId, text: null });
          // A handler above may have started the next turn (a review's findings go straight to the spec writer), or a
          // move the hive makes on its own (an auto sign-off): turn.ended then would tell the page nothing runs.
          this.settle(cardId);
          if (this.requireCard(cardId).specPath) this.refreshSpec(cardId);

          // This turn hit the limit and runs again once it lifts: a follow-up started now would take that retry's place,
          // so they wait for it, stored, as the limit can outlast this run of the hive.
          const limited = this.db.getSession(sessionId);
          const behind = this.followUps.get(sessionId);
          if (limited?.retryOnLift && behind) {
            this.followUps.delete(sessionId);
            this.db.updateSession(sessionId, { afterRetry: [...limited.afterRetry, ...behind] });
          }

          // The follow-ups run a group at a time: the words up to a command joined, then the command alone, each
          // starting the next turn when the one before ends. While the restart's gate is up no turn starts, so each
          // group becomes a held row of its own at once (docs/changelog/2026-12-23-command-list-with-slash.md).
          for (
            let next = takeFollowUp(this.followUps.get(sessionId) ?? []); next;
            next = this.deps.gate?.up ? takeFollowUp(next.rest) : null
          ) {
            if (next.rest.length) this.followUps.set(sessionId, next.rest);
            else this.followUps.delete(sessionId);
            try {
              this.startTurn(cardId, sessionId, next.message, { ...this.turnOptions(session.role), origin: "you" });
            } catch (error) {
              this.addError(cardId, session.lane, `Your last message couldn't be sent: ${(error as Error).message}`, []);
            }
          }
        } finally {
          endWork();
          // Pause answers once the turn it stopped has ended.
          const paused = this.pausing.get(sessionId);
          this.pausing.delete(sessionId);
          paused?.();
        }
      })
      // Nothing thrown while handling a turn's end may become an unhandled rejection, which would stop the hive.
      .catch((error: unknown) => this.log(`Handling the end of a turn on card ${cardId} failed: ${String(error)}`));
  }

  /** A turn's end, to its role's handler; a hands-off turn's stopped wait goes the same way (stopWaiting). */
  private async dispatchTurnEnd(
    cardId: string, session: SessionRow, keeper: boolean, outcome: TurnOutcome, stopped: boolean, withdrew: boolean,
  ): Promise<void> {
    if (session.role === SPEC_REVIEWER) this.onReviewEnded(cardId, outcome, stopped);
    else if (session.role === LANE_ROLE.plan) await this.onPlannerEnded(cardId, outcome, stopped);
    // A run in state `running` marks the developer's turn as a step turn, as `judging` marks a keeper turn.
    else if (session.role === LANE_ROLE.build && this.runningStepOf(this.requireCard(cardId))) {
      await this.onStepEnded(cardId, outcome, stopped);
    } else if (session.role === VERIFIER) await this.onVerifierEnded(cardId, outcome, stopped);
    else if (session.role === LANE_ROLE.build) await this.onDeveloperEnded(cardId, session, outcome, stopped);
    else if (session.role === LANE_ROLE.check) this.onReviewerEnded(cardId, outcome, stopped);
    else if (session.role === TESTER) this.onTesterEnded(cardId, outcome, stopped);
    else if (session.role === SETUP) this.onSetupEnded(cardId, session.id, outcome, stopped);
    else if (session.role === SEEDER) await this.onSeederEnded(cardId, session, outcome, stopped);
    else if (keeper) await this.onKeeperEnded(cardId, outcome, stopped);
    else if (session.role === LANE_ROLE.spec && this.amending(this.requireCard(cardId))) {
      await this.onAmendmentEnded(cardId, outcome, stopped, withdrew);
    } else if (session.role === LANE_ROLE.spec && this.requireCard(cardId).reviewApplying) {
      this.onWriterEnded(cardId, outcome, stopped, withdrew);
    } else if (outcome.kind === "error" && !stopped) {
      this.addError(cardId, session.lane, outcome.line ?? outcome.message, ["retry"]);
    } else if (session.role === LANE_ROLE.spec && outcome.kind === "ok" && !outcome.interrupted && !stopped && !withdrew) {
      this.reviewWhenReady(cardId, session.id);
    }
  }

  /**
   * The spec writer ended its turn `ready` on a spec no review has read yet: the blind review starts by itself, as Review
   * would, and Sign off stays yours (docs/changelog/2026-12-23-the-spec-s-review-starts-by-itself.md). Once per spec: a
   * change you ask for after a review waits for your own Review. An amendment has its own rule (onAmendmentEnded).
   */
  private reviewWhenReady(cardId: string, sessionId: string): void {
    const card = this.requireCard(cardId);
    if (card.lane !== "spec" || card.paused || card.reviewedSpecHash || card.turnStatus?.status !== "ready") return;
    // A message of yours that waits for the turn's end goes to the writer first.
    if (this.openAmendment(card) || this.followUps.has(sessionId) || !readSpec(card.worktreePath!, card.specPath!).hash) return;
    try {
      this.review(cardId);
      this.addNote(cardId, "spec", "The spec is ready, so its review started by itself. Sign off is yours.");
    } catch (error) {
      // Review stays there to press, and says why it can't run.
      this.log(`The review of card ${cardId} didn't start by itself: ${(error as Error).message}`);
    }
  }

  /**
   * The label of a turn in the session's feed: the role it rides as in the spec writer's session, or the review findings
   * it applies, worked out from what the card holds as the turn starts.
   */
  private turnLabel(card: CardRow, session: SessionRow, resumed: "restart" | "pause" | null): string | null {
    let label: string | null = null;
    if (session.role === LANE_ROLE.spec) {
      const amendment = this.amending(card);
      if (card.judging?.kind === "send-back") label = "Feedback reader · Send back";
      else if (card.judging) label = KEEPER_TURN_LABEL[card.judging.kind];
      else if (amendment) label = `Spec amender · Amendment ${amendment.n}`;
      else if (card.reviewApplying) label = "Review findings";
    }
    if (session.role === LANE_ROLE.build) {
      const step = this.runningStepOf(card);
      if (step) label = `Step · ${step.name}`;
    }
    const after = resumed === "pause" ? "a pause" : "a restart";
    if (resumed) label = label ? `${label} · resumed after ${after}` : `Resumed after ${after}`;
    return label;
  }

  /**
   * Who started the session's last message, so Retry sends it again as theirs: the origin stored beside it, else the
   * last turn row's (a row from before the column), else the hive. A turn that never started has no row, so the stored
   * origin comes first (docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md, Carrying on).
   */
  private lastOrigin(sessionId: string): TurnOrigin {
    return this.db.getSession(sessionId)?.lastOrigin ?? this.db.lastTurnFor(sessionId)?.origin ?? "hive";
  }

  /**
   * A message for the session: it joins the running turn, or waits for it to end, or starts a new turn, with `options`
   * when given, else the role's. A session whose turn hit the limit and waits to run again keeps it for that retry while
   * the limit holds: joined to the retry's message, or behind it where a command must run alone.
   */
  private deliver(cardId: string, sessionId: string, message: string, options?: TurnOptions): void {
    const running = this.turns.get(sessionId);
    const session = this.db.getSession(sessionId)!;
    const role = session.role;
    const hold = this.hold.standing();
    if (!running && !session.turnRunning && session.retryOnLift && hold) {
      this.db.updateSession(sessionId, session.afterRetry.length > 0 || !joinsHeld(session.lastMessage ?? "", message)
        ? { afterRetry: [...session.afterRetry, message] }
        : { lastMessage: session.lastMessage ? `${session.lastMessage}\n\n${message}` : message });
      this.addNote(cardId, session.lane, heldMessageLine(hold));
      // Home's entry reads the lane's last line, which is no longer the limit line: card.updated has it fetch again.
      this.emitCard(cardId);
      return;
    }
    // A session whose stored turn never ran (an opening turn Stop ended while it waited for the limit): your words go
    // behind the stored message, as one turn, so the session doesn't start without the idea or the brief. A turn held
    // for the restart joins its own held row in startTurn instead
    // (docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md, A reply instead of Retry).
    if (
      !running && !session.turnRunning && session.lastMessage && !this.db.lastTurnFor(sessionId) &&
      !this.db.heldForSession(sessionId)
    ) {
      return this.startTurn(cardId, sessionId, `${session.lastMessage}\n\n${message}`, {
        ...(options ?? this.turnOptions(role)), origin: "you",
      });
    }
    if (!running) return this.startTurn(cardId, sessionId, message, { ...(options ?? this.turnOptions(role)), origin: "you" });
    this.joinTurn(sessionId, running, message);
  }

  /**
   * A message for a running turn: words join it, or wait for it to end. A command never joins one, since only a message
   * that starts a turn surely runs as a command, and whatever comes after it waits behind it, so the order holds
   * (docs/changelog/2026-12-23-command-list-with-slash.md).
   */
  private joinTurn(sessionId: string, running: RunningTurn, message: string): void {
    const queued = this.followUps.get(sessionId) ?? [];
    if (commandWord(message) === null && queued.length === 0 && running.push(message)) return;
    this.followUps.set(sessionId, [...queued, message]);
  }

  private async canUseTool(
    cardId: string, session: SessionRow, toolName: string, input: Record<string, unknown>, signal: AbortSignal,
  ): Promise<ToolDecision> {
    // A turn Park stopped opens no question and runs no tool: it's to end (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md).
    if (this.parkedSessions.has(session.id)) return { behavior: "deny", message: "The card was parked.", interrupt: true };
    if (toolName.startsWith("mcp__hive__")) return { behavior: "allow", updatedInput: input };
    // The tester's own browser: the page tools are allowed, and the two that reach past the page are refused. Nobody
    // watches a tester turn, so neither may wait on a person.
    if (session.role === TESTER && toolName.startsWith("mcp__browser__")) {
      const tool = toolName.slice("mcp__browser__".length);
      if ((BROWSER_TOOLS as readonly string[]).includes(tool)) return { behavior: "allow", updatedInput: input };
      if ((BROWSER_REFUSED as readonly string[]).includes(tool)) {
        return { behavior: "deny", message: `The tester doesn't use ${tool}: check the page with the browser's other tools.` };
      }
    }
    // A card being deleted has nobody to ask, and no row to hang a question on.
    if (this.deleting.has(cardId)) return { behavior: "deny", message: "The card is being deleted.", interrupt: true };
    if (session.role === SPEC_REVIEWER && toolName === "AskUserQuestion") {
      return { behavior: "deny", message: "A blind reviewer has nobody to ask. Put the question in a finding instead." };
    }
    if (session.role === SETUP && toolName === "AskUserQuestion") {
      return { behavior: "deny", message: "Setup runs in the background with nobody to ask. Decide, and say what you decided in your notes." };
    }
    // The tester or Try it waits for the seeder, so it decides (docs/specs/2026-12-03-test-data-for-try-it.md).
    if (session.role === SEEDER && toolName === "AskUserQuestion") {
      return {
        behavior: "deny",
        message: `The seeder has nobody to ask, and ${session.lane === "check" ? "Check's tester" : "Try it"} waits for you. ` +
          "Decide, and say what you decided in your summary, or report blocked saying what you made.",
      };
    }
    // An app running with nobody watching mustn't wait on a person (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
    if (session.role === TESTER && toolName === "AskUserQuestion") {
      return {
        behavior: "deny",
        message: "The tester has nobody to ask. Mark the bullet cant-verify with why, or report a spec issue, and carry on.",
      };
    }
    // A step turn and the verifier never wait on a picker: the person's yes was the press
    // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Key decisions).
    if (toolName === "AskUserQuestion" && session.role === VERIFIER) {
      return { behavior: "deny", message: "The verifier has nobody to ask. Report blocked with what you couldn't read back." };
    }
    if (toolName === "AskUserQuestion" && session.role === LANE_ROLE.build) {
      const step = this.db.getCard(cardId);
      if (step && this.runningStepOf(step)) {
        return {
          behavior: "deny",
          message: "The person said yes when they pressed Run the step. Nobody answers here: run the step, or report blocked.",
        };
      }
    }
    // The keeper's turns are hands-off, though its session's lane is Spec (docs/specs/2026-11-28-spec-keeper.md).
    if (session.role === LANE_ROLE.spec && toolName === "AskUserQuestion" && this.db.getCard(cardId)?.judging) {
      return {
        behavior: "deny",
        message: "As the spec keeper you have nobody to ask. Put it in the judgment as changes-signoff, or report blocked.",
      };
    }

    if (toolName === "AskUserQuestion") {
      const answers = this.recommendedAnswers(cardId, session, toQuestions(input.questions));
      if (answers) return { behavior: "allow", updatedInput: { ...input, answers } };
    }

    // A question the spec writer asks while it applies a review gets no Chat about this: chatting would let the apply
    // turn end with the decision open (docs/specs/2026-11-29-chat-about-this.md).
    const current = this.db.getCard(cardId);
    const duringReview = session.role === LANE_ROLE.spec && !!current?.reviewApplying;
    // It also offers Send & sign off, when Sign off would be yours: an open amendment you haven't taken over signs off
    // on its own anyway (docs/specs/2026-11-29-send-sign-off-on-the-review-s-questions.md, Which questions offer it).
    const offersSignoff = toolName === "AskUserQuestion" && duringReview && current?.lane === "spec" && !current.judging &&
      this.signoffIsYours(current);
    const item: PendingItem =
      toolName === "AskUserQuestion"
        ? {
            id: randomUUID(), kind: "question", questions: toQuestions(input.questions),
            ...(duringReview ? { duringReview: true } : {}),
            ...(offersSignoff ? { offersSignoff: true } : {}),
          }
        : { id: randomUUID(), kind: "permission", toolName, detail: JSON.stringify(input).slice(0, 500) };
    // A session that asks again closes its own cut-off copies: items nothing waits on any more, such as a question a
    // restart cut off before you answered. No chat line, since the new question asks the same. A question a live turn
    // still waits on stays, so parallel subagents can each ask; and a keeper item isn't a question its session asked
    // (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, A session asks again).
    for (const old of this.db.openPendingForSession(session.id)) {
      if (this.waiters.has(old.id) || (old.item.kind === "question" && old.item.issueIds)) continue;
      this.db.setPendingAnswer(old.id, { withdrawn: true });
    }
    this.db.insertPending({ item, cardId, sessionId: session.id });
    // Asking you ends a Review & sign off request, whichever session asks: plain code reads the pending row, never prose
    // (docs/specs/2026-11-29-review-sign-off.md). A question that offers Send & sign off leaves the request to its
    // answer, and the card itself asks, so it writes no note. The note says so only where Sign off really becomes yours:
    // an open amendment you haven't taken over still signs off on its own once the review is fresh.
    const asked = this.db.getCard(cardId);
    if (!offersSignoff && asked?.signoffAfterReview) {
      this.db.updateCard(cardId, { signoffAfterReview: false });
      if (this.signoffIsYours(asked)) this.addNote(cardId, "spec", "The spec writer asked you, so Sign off is yours.");
      this.refreshSpec(cardId);
    }
    // A ready or waiting said before the question no longer holds: the session says it again once you've answered
    // (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md, What it's stored as).
    if (asked?.turnStatus) this.db.updateCard(cardId, { turnStatus: null });
    // The card shows the spec keeper's question first, while one is open.
    this.deps.hub.emit({ type: "pending.updated", cardId, pending: this.db.openPendingFor(cardId)?.item ?? item });
    this.setState(cardId, "needs-you");

    let answer: AnswerBody;
    try {
      answer = await new Promise<AnswerBody>((resolve, reject) => {
        this.waiters.set(item.id, { resolve, withdraw: () => reject(new Error("withdrawn")) });
        if (signal.aborted) reject(new Error("aborted"));
        else signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      });
    } catch {
      this.waiters.delete(item.id);
      // Stop aborts the call before the turn ends, and the turn's end closes the row (dropOpenPending).
      this.aborted.add(item.id);
      this.withdrawn.add(session.id);
      return { behavior: "deny", message: "The question was withdrawn.", interrupt: true };
    }

    // Chat about this's press where the session can wait: the turn says it's listening and ends, with nothing interrupted.
    if (item.kind === "question" && isTalk(answer)) return { behavior: "deny", message: talkResult() + sayListening() };
    // Your words about the question: it closes unanswered, and they come back as its result. No interrupt, so the
    // turn carries on: a hands-off session doesn't end without its report, and a chat lane's turn replies to you.
    // Images in your words go in a message right after (Hive.answer, chatAbout): the result says they're coming.
    if (item.kind === "question" && isChat(answer)) {
      const wording = this.chatWording(cardId, session.lane);
      return { behavior: "deny", message: chatResult(imagesLater(answer.chat), wording) + sayWaiting(wording) };
    }
    if (item.kind === "question" && isAnswers(answer)) {
      return { behavior: "allow", updatedInput: { ...input, answers: answersWithImagesLater(answer.answers) } };
    }
    return "allow" in answer && answer.allow
      ? { behavior: "allow", updatedInput: input }
      : { behavior: "deny", message: "The person declined this action." };
  }

  /**
   * A minor or small card goes on with the answers its spec writer recommends: each is recorded as decided for you, and
   * the turn carries on (docs/changelog/2026-12-23-small-cards-take-the-recommended-answers.md). Null when the question
   * is yours: a larger card, a turn you started by writing, a card you signed off before, or a question in which the
   * writer recommends nothing, which its instructions keep for what only you may decide.
   */
  private recommendedAnswers(cardId: string, session: SessionRow, questions: Question[]): Record<string, string> | null {
    const card = this.db.getCard(cardId);
    if (!card || session.role !== LANE_ROLE.spec || card.lane !== "spec" || card.result || this.openAmendment(card)) return null;
    if (card.size?.size !== "minor" && card.size?.size !== "small") return null;
    if (this.db.getSession(session.id)?.lastOrigin === "you" || questions.length === 0) return null;
    const taken = questions.map((q) => {
      const recommended = q.options.filter((o) => /\(recommended\)\s*$/i.test(o.label));
      return { q, recommended, clear: q.multiSelect ? recommended.length > 0 : recommended.length === 1 };
    });
    if (taken.some((t) => !t.clear)) return null;
    const plain = (label: string) => label.replace(/\s*\(recommended\)\s*$/i, "");
    const words = taken.map(({ q, recommended }) => ({
      answer: recommended.map((o) => plain(o.label)).join(", "),
      others: q.options.filter((o) => !recommended.includes(o)).map((o) => plain(o.label)).join(", or "),
    }));
    this.db.transaction(() => {
      taken.forEach(({ q }, i) => this.db.addDecision(cardId, {
        lane: "spec", what: `${sentence(q.question)} ${words[i]!.answer}`, alternative: words[i]!.others || "nothing else offered",
        source: "spec writer",
      }, session.id));
    });
    this.addNote(cardId, "spec", `The card is ${card.size.size}, so the hive took the recommended ` +
      `${taken.length === 1 ? "answer" : "answers"}: ` +
      `${taken.map(({ q }, i) => `“${q.question.trim()}” ${sentence(words[i]!.answer)}`).join(" ")} ` +
      "Write here to change one.");
    this.emitCard(cardId);
    return Object.fromEntries(taken.map(({ q, recommended }) => [q.question, recommended.map((o) => o.label).join(", ")]));
  }

  /** A turn that ended with a question still open (stopped, or failed) leaves nothing waiting on it. */
  private dropOpenPending(cardId: string, sessionId: string): void {
    let dropped = false;
    for (const open of this.db.openPendingForSession(sessionId)) {
      const aborted = this.aborted.delete(open.id);
      if (!this.waiters.has(open.id) && !aborted) continue;
      this.waiters.delete(open.id);
      this.withdrawn.add(sessionId);
      this.db.setPendingAnswer(open.id, { withdrawn: true });
      dropped = true;
    }
    if (dropped) this.deps.hub.emit({ type: "pending.updated", cardId, pending: this.db.openPendingFor(cardId)?.item ?? null });
  }

  /**
   * The session's own open item: the one its live turn waits on, else its newest. The card's `openPendingFor` puts a
   * keeper item first, which isn't the session's own question.
   */
  private sessionItem(sessionId: string): PendingRow | undefined {
    const open = this.db.openPendingForSession(sessionId);
    return open.findLast((p) => this.waiters.has(p.id)) ?? open.at(-1);
  }

  // ---------- Steps outside the repo (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md) ----------

  /** The card's route leaves out Check, so a step that ran in Build counts as done: nobody reads it back. */
  private checkLeftOut(card: CardRow): boolean {
    return routeSkip(card.route).includes("check");
  }

  /** The step Run the step and Mark it done act on, or null when none is owed. */
  private stepToRun(card: CardRow): ResultStep | null {
    return nextStep(card.result, card.stepRuns, this.checkLeftOut(card), card.landed !== null);
  }

  /**
   * A path in the card's worktree, resolved and kept inside it, or null: an absolute path, one with `..` that leaves
   * the worktree, or one a link takes outside it.
   */
  private insideWorktree(card: CardRow, path: string): string | null {
    if (!card.worktreePath || !path || /^[\\/]/.test(path) || /^[a-z]:/i.test(path)) return null;
    const root = resolve(card.worktreePath);
    const full = resolve(root, path);
    const rel = relative(root, full);
    if (!rel || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;
    if (!existsSync(full)) return full;
    try {
      const real = realpathSync(full);
      const realRoot = realpathSync(root);
      const realRel = relative(realRoot, real);
      return realRel && realRel !== ".." && !realRel.startsWith(`..${sep}`) && !isAbsolute(realRel) ? full : null;
    } catch {
      return null;
    }
  }

  /**
   * The paths the result route may serve, relative to the worktree: each step's stored prepared path, and the Goes to
   * when it names a file in the worktree. Nothing else in the worktree is served.
   */
  private resultPaths(card: CardRow): { path: string; step: string | null }[] {
    const paths: { path: string; step: string | null }[] = [];
    for (const step of card.result?.steps ?? []) {
      const prepared = card.stepRuns[step.key]?.prepared;
      if (prepared && !paths.some((p) => p.path === prepared)) paths.push({ path: prepared, step: step.key });
    }
    const goesTo = card.result ? goesToPath(card.result.goesTo) : null;
    if (goesTo && !paths.some((p) => p.path === goesTo)) paths.push({ path: goesTo, step: null });
    return paths;
  }

  /** The prepared outputs the page shows: size, and a `.md` file's text inline. */
  private resultOutputs(card: CardRow): ResultOutput[] {
    return this.resultPaths(card).flatMap(({ path, step }) => {
      const full = this.insideWorktree(card, path);
      if (!full) return [];
      let size: number | null = null;
      let markdown: string | null = null;
      try {
        const stat = statSync(full);
        if (!stat.isFile()) return [];
        size = stat.size;
        if (/\.md$/i.test(path) && stat.size <= 200_000) markdown = readFileSync(full, "utf8");
      } catch {
        // Not there (yet): the page shows its path.
      }
      // The Goes to file shows only while it's there: a path that only looks like one isn't an output.
      if (step === null && size === null) return [];
      return [{ path, step, size, markdown }];
    });
  }

  /** `CardDetail.result`: the stored result joined with its runs and outputs. */
  private resultViewOf(card: CardRow): CardResultView | null {
    return resultView(card.result, card.stepRuns, this.checkLeftOut(card), card.result ? this.resultOutputs(card) : [],
      card.landed !== null && card.lane === "ship");
  }

  /**
   * The file the result route serves, as its worktree and its path in it, or null for any path that isn't one of the
   * card's result paths, or isn't a file there.
   */
  resultFile(cardId: string, path: string): { root: string; file: string } | null {
    const card = this.db.getCard(cardId);
    if (!card || this.deleting.has(cardId) || !card.worktreePath) return null;
    const norm = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "");
    const clean = norm(path);
    if (!this.resultPaths(card).some((p) => norm(p.path) === clean)) return null;
    const full = this.insideWorktree(card, clean);
    if (!full) return null;
    try {
      return statSync(full).isFile() ? { root: resolve(card.worktreePath), file: clean } : null;
    } catch {
      return null;
    }
  }

  private emitResult(cardId: string): void {
    const card = this.db.getCard(cardId);
    if (!card || this.deleting.has(cardId)) return;
    this.deps.hub.emit({ type: "result.updated", cardId, result: this.resultViewOf(card) });
  }

  /** The card's result, written and sent to the page. */
  private storeResult(cardId: string, result: CardResult): void {
    this.db.updateCard(cardId, { result });
    this.emitResult(cardId);
    this.emitCard(cardId);
  }

  /** The spec's result as it reads now, or null with no worktree, no spec, or a section that doesn't parse. */
  private specResult(card: CardRow): CardResult | null {
    if (!card.worktreePath || !card.specPath) return null;
    const parsed = resultOf(readSpec(card.worktreePath, card.specPath).text);
    return "error" in parsed ? null : parsed;
  }

  /** A step of the spec as it reads now, by key. */
  private specStep(card: CardRow, key: string): ResultStep | null {
    return this.specResult(card)?.steps.find((s) => s.key === key) ?? null;
  }

  /** What the spec now changes about the steps you signed off, that is yours to decide (`stepAsks`). */
  private stepAsksNow(card: CardRow): { step: ResultStep; kind: StepAskKind }[] {
    const now = this.specResult(card);
    return now ? stepAsks(card.result, now) : [];
  }

  /** The step change a `RESULT_WHERE` issue is about, while the spec still makes it. */
  private stepAskOf(card: CardRow, issue: SpecIssue): { step: ResultStep; kind: StepAskKind } | null {
    return this.stepAsksNow(card).find((a) => STEP_ASK_WORDS[a.kind](a.step.name) === issue.problem) ?? null;
  }

  /** Stores the spec's result with the step changes you accepted, and every other step as you signed it off. */
  private takeSpecResult(cardId: string, accepted: ReadonlySet<string>): void {
    const card = this.requireCard(cardId);
    const now = this.specResult(card);
    if (now) this.storeResult(cardId, acceptedResult(card.result, now, accepted));
  }

  /**
   * Why the spec's result no longer reads, for a card that had one: a keeper or amendment turn that leaves it so fails
   * with Retry, and nothing is committed. Null when it reads, and for a card signed off before results.
   */
  private resultUnread(card: CardRow): string | null {
    if (!card.result || !card.worktreePath || !card.specPath) return null;
    const parsed = resultOf(readSpec(card.worktreePath, card.specPath).text);
    return "error" in parsed ? `The spec's \`## The result\` doesn't read: ${parsed.error}` : null;
  }

  /**
   * After a keeper turn's commit: the result is written again, unless the change took a yes away, or put a step in Build
   * that you didn't sign off to run there (`stepAsks`). Then the card keeps the result you signed off, and each such step
   * becomes a spec issue that waits for your answer through the keeper's question path: as you signed it off, or as the
   * spec now reads. Check asks it, as it asks every issue that waits.
   */
  private keeperResult(cardId: string): void {
    const card = this.requireCard(cardId);
    if (!card.worktreePath || !card.specPath) return;
    const parsed = resultOf(readSpec(card.worktreePath, card.specPath).text);
    if ("error" in parsed) return;
    const asks = stepAsks(card.result, parsed);
    if (asks.length === 0) return this.storeResult(cardId, parsed);
    const waiting = this.db.issuesFor(cardId).filter((i) => i.where === RESULT_WHERE && i.status === "waiting");
    const added: string[] = [];
    for (const { step, kind } of asks) {
      const problem = STEP_ASK_WORDS[kind](step.name);
      if (waiting.some((i) => i.problem === problem)) continue;
      const id = this.db.addIssue(cardId, {
        foundIn: card.lane, where: RESULT_WHERE, problem,
        guess: kind === "yes-dropped" ? "The card keeps the yes until you answer." : "The step doesn't run until you answer.",
      });
      this.db.judgeIssue(id, {
        verdict: "spec-wrong", level: "changes-signoff",
        reason: "You signed off which steps run and when, so a change to that is yours to decide.",
        recommendation: STEP_ASK_ANSWERS[kind].keepSays, repeats: null, plain: null,
      }, "waiting", 0);
      added.push(problem);
    }
    if (added.length > 0) {
      const dropped = asks.every((a) => a.kind === "yes-dropped");
      this.addNote(cardId, card.lane, added.length === 1
        ? `${added[0]} ${dropped ? "The card keeps the yes until you answer." : "It doesn't run until you answer."}`
        : dropped
        ? `The spec keeper took the yes away from ${added.length} steps. The card keeps each yes until you answer.`
        : `The spec keeper changed ${added.length} steps outside the repo. None of them runs until you answer.`);
      this.emitIssues(cardId);
    }
  }

  /**
   * For the developer who carries on in Build: the steps outside the repo that wait for your answer. The spec already
   * reads as changed, so without this line the developer would run one from it.
   */
  private heldStepsLine(cardId: string): string {
    const asks = this.stepAsksNow(this.requireCard(cardId));
    if (asks.length === 0) return "";
    return `\n\nDon't run ${asks.map((a) => `“${a.step.name}”`).join(" or ")}, whatever the spec now says: the person ` +
      "hasn't said yes to that change yet. Prepare it on the branch and report where.";
  }

  /** A step's name by its key, from the card's stored result; the key when the result no longer has it. */
  private stepName(card: CardRow, key: string): string {
    return card.result?.steps.find((s) => s.key === key)?.name ?? key;
  }

  /** The step a step issue is about, by the name after `STEP_WHERE`; null for any other issue. */
  private stepOfIssue(card: CardRow, issue: SpecIssue): ResultStep | null {
    if (!issue.where.startsWith(STEP_WHERE)) return null;
    const name = issue.where.slice(STEP_WHERE.length);
    return card.result?.steps.find((s) => s.name === name) ?? null;
  }

  /**
   * A `build` step that failed in a second Check round, as a spec issue that waits for your answer, with a fixed
   * judgment as `keeperResult` writes one: the keeper never judges it, and the keeper's question path asks it
   * (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, The round that asks). Called in a transaction.
   */
  private raiseStepIssue(card: CardRow, ask: { key: string; found: string }): void {
    const ran = card.stepRuns[ask.key]?.ran;
    const id = this.db.addIssue(card.id, {
      foundIn: "check", where: STEP_WHERE + this.stepName(card, ask.key), problem: `${STEP_ASK_PROBLEM}${ask.found}`,
      guess: ran ? `The developer: ${ran}` : "The developer's report doesn't say it ran.",
    });
    this.db.judgeIssue(id, {
      verdict: "code-wrong", level: "changes-signoff",
      reason: "Check couldn't find the step's result twice, so only you can say how the card goes on.",
      recommendation: "", repeats: null, plain: null,
    }, "waiting", 0);
  }

  /**
   * Writes step runs by key (null removes one), with a `step` event for each, and sends the result and the card to
   * the page.
   */
  private setRuns(cardId: string, changes: Record<string, StepRun | null>, why: string): void {
    const card = this.requireCard(cardId);
    const runs = { ...card.stepRuns };
    for (const [key, run] of Object.entries(changes)) {
      if (run) runs[key] = run;
      else delete runs[key];
    }
    this.db.transaction(() => {
      this.db.updateCard(cardId, { stepRuns: runs });
      for (const [key, run] of Object.entries(changes)) this.db.addEvent(cardId, "step", { key, why, run }, randomUUID());
    });
    this.emitResult(cardId);
    this.emitCard(cardId);
  }

  /** A Home entry's result panel in Try it and Ship: what, where, the owed step and its prepared output. */
  private forYouResult(card: CardRow, owed: OwedStep | null): ForYouResult | null {
    if (!card.result) return null;
    const step = owed ? card.result.steps.find((s) => s.name === owed.name) : undefined;
    const prepared = (step ? card.stepRuns[step.key]?.prepared : null) ?? goesToPath(card.result.goesTo);
    return { what: card.result.what, goesTo: card.result.goesTo, prepared: prepared ?? null, owed };
  }

  /** The step whose run is `running`: it marks the developer's turn as a step turn. */
  private runningStepOf(card: CardRow): ResultStep | null {
    return card.result?.steps.find((s) => card.stepRuns[s.key]?.state === "running") ?? null;
  }

  /** The step whose run is `reading`: the verifier reads it back. */
  private readingStepOf(card: CardRow): ResultStep | null {
    return card.result?.steps.find((s) => card.stepRuns[s.key]?.state === "reading") ?? null;
  }

  /** A step turn's options: the developer's, ending with the step runner's report. */
  private stepOptions(): TurnOptions {
    return {
      ...this.turnOptions(LANE_ROLE.build!), outputFormat: ROLE_TURNS[STEP_RUNNER]!.report, ...this.effortOf(STEP_RUNNER),
    };
  }

  /** Run the step and Mark it done refuse what the lane actions grey: a pause, a wait, a running turn, a landing. */
  private refuseStepPress(card: CardRow): void {
    if (card.lane !== "tryit" && card.lane !== "ship") throw new HttpError(409, "Steps outside the repo run in Try it and Ship.");
    this.refuseWhilePaused(card);
    this.refuseWhileMoving(card.id);
    this.refuseWhileWaiting(card);
    if (card.lane === "tryit") this.refuseWhileSeeding(card, SEEDER_WORKS);
    if (this.anyTurnRunning(card.id) || this.handingOff.has(card.id)) throw new HttpError(409, "Wait for the running turn to finish.");
    // Between a step's turn and its read-back no turn runs, and the step isn't over.
    const busy = this.runningStepOf(card) ?? this.readingStepOf(card);
    if (busy) throw new HttpError(409, `Wait for “${busy.name}” to finish.`);
    if (this.landingProjects.get(card.projectId) === card.id) throw new HttpError(409, "The card is landing.");
    if (card.queueTicket !== null) throw new HttpError(409, "The card is queued to land on main. Leave the queue first.");
    this.refuseWhilePressing(card.id);
  }

  /** The step runner's message: its text at the top, as the spec keeper's rides in the spec writer's session. */
  private stepMessage(card: CardRow, step: ResultStep): string {
    const role = this.deps.role(STEP_RUNNER); // a broken role file fails here, before the turn
    const run = card.stepRuns[step.key];
    return [
      role.instructions,
      "",
      ...this.riderLines(card.projectId, STEP_RUNNER),
      `The step: ${step.name}`,
      `Read back: ${step.readBack}`,
      `Where the result goes: ${card.result!.goesTo}`,
      `The prepared output: ${run?.prepared ?? "none named: the step's output is the branch itself"}`,
      `The spec: ${card.specPath}`,
      ...(card.landed
        ? [`The card is on ${card.landed.base} as ${card.landed.commit.slice(0, 7)}. Your working folder is at that commit.`]
        : []),
      "",
      "End with your report.",
    ].join("\n");
  }

  /**
   * Run the step (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Try it shows the result): your
   * yes. The first step still owed runs in the developer's own build session, in the card's worktree, and speaks in the
   * card's lane. Before the landing it skips a step that runs after the landing. The press is the yes: nothing else
   * starts a step turn.
   */
  async runStep(cardId: string): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    this.refuseStepPress(card);
    const step = this.stepToRun(card);
    if (!step) throw new HttpError(409, "No step outside the repo is owed.");
    if (step.when === "after" && card.landed === null) throw new HttpError(409, runsAfterLandingReason(step.name));
    const developer = this.db.getSessionFor(cardId, "build", LANE_ROLE.build!);
    if (!developer || !card.worktreePath || !existsSync(card.worktreePath)) {
      throw new HttpError(409, "The card has no developer session and worktree to run the step in.");
    }
    let message: string;
    try {
      message = this.stepMessage(card, step);
    } catch (error) {
      throw new HttpError(409, `The step couldn't start: ${sentence((error as Error).message)}`);
    }
    const at = new Date().toISOString();
    const run = card.stepRuns[step.key] ?? blankRun(at);
    // A new run: what an earlier run did and found goes, so a run that fails before its read-back has no `ran`.
    this.setRuns(cardId, {
      [step.key]: { ...run, state: "running", ran: null, link: null, found: [], readBy: null, reason: null, base: null, at },
    }, "yes");
    this.addNote(cardId, card.lane, `You said yes. The developer runs “${step.name}”.`);
    try {
      this.startTurn(cardId, developer.id, message, { ...this.stepOptions(), origin: "you" });
    } catch (error) {
      this.db.updateSession(developer.id, { turnRunning: false });
      this.stepFailed(cardId, step, sentence((error as Error).message));
      this.settle(cardId);
    }
    return this.summary(cardId);
  }

  /** A step that didn't run: its run is failed, with the error line and Back to Build in Try it. */
  private stepFailed(cardId: string, step: ResultStep, reason: string): void {
    const card = this.requireCard(cardId);
    const run = card.stepRuns[step.key] ?? blankRun(new Date().toISOString());
    this.setRuns(cardId, { [step.key]: { ...run, state: "failed", reason, at: new Date().toISOString() } }, "step");
    this.addError(cardId, card.lane, `“${step.name}” didn't run: ${reason}`, card.lane === "tryit" ? ["back-to-build"] : []);
  }

  /** A step turn ended: done starts the verifier; anything else fails the run. */
  private async onStepEnded(cardId: string, outcome: TurnOutcome, stopped: boolean): Promise<void> {
    const card = this.requireCard(cardId);
    const step = this.runningStepOf(card)!;
    if (stopped || (outcome.kind === "ok" && outcome.interrupted)) return this.stepFailed(cardId, step, "it was stopped.");
    if (outcome.kind === "error") return this.stepFailed(cardId, step, sentence(outcome.line ?? outcome.message));
    const report = parseStepReport(outcome.report);
    if (!report) return this.stepFailed(cardId, step, "the developer didn't report.");
    if (report.status === "blocked") return this.stepFailed(cardId, step, sentence(report.reason));
    const run = card.stepRuns[step.key]!;
    const base = card.worktreePath
      ? await this.deps.git.objectAt(card.worktreePath, run.prepared ? `HEAD:${run.prepared}` : "HEAD^{tree}").catch(() => null)
      : null;
    if (this.gone(cardId)) return;
    this.setRuns(cardId, {
      [step.key]: {
        ...run, state: "reading", ran: report.ran, link: report.link, found: [], readBy: null, reason: null, base,
        at: new Date().toISOString(),
      },
    }, "ran");
    void this.handOff(cardId, async () => this.startVerifier(cardId));
  }

  /** A new verifier for the step whose run is `reading`, in the card's lane: never resumed, kept for Sessions. */
  private startVerifier(cardId: string): void {
    if (this.gone(cardId)) return;
    const card = this.requireCard(cardId);
    const step = this.readingStepOf(card);
    if (!step) return;
    let role: Role;
    try {
      role = this.deps.role(VERIFIER);
    } catch (error) {
      this.verifierBlocked(cardId, step, sentence((error as Error).message));
      return;
    }
    const id = randomUUID();
    this.db.insertSession({ id, cardId, lane: card.lane, role: VERIFIER, kind: role.kind, label: "read-back" });
    this.addNote(cardId, card.lane, `The verifier is reading “${step.name}” back.`);
    try {
      this.startTurn(cardId, id, this.verifierMessage(card, step), this.turnOptions(VERIFIER));
    } catch (error) {
      this.db.updateSession(id, { turnRunning: false });
      this.verifierBlocked(cardId, step, sentence((error as Error).message));
      this.settle(cardId);
    }
  }

  private verifierMessage(card: CardRow, step: ResultStep): string {
    const run = card.stepRuns[step.key];
    return [
      `Read back one step outside the repo for the card "${card.title}".`,
      "",
      `The spec: ${card.specPath}`,
      `The step: ${step.name}`,
      `Read back: ${step.readBack}`,
      `Where the result goes: ${card.result!.goesTo}`,
      `What the run said it did: ${run?.ran ?? "(nothing)"}`,
      `Its link: ${run?.link ?? "(none)"}`,
      `The prepared output: ${run?.prepared ?? "none named: the step's output is the branch itself"}`,
      "",
      "End with your report.",
    ].join("\n");
  }

  /** The verifier couldn't read it back: the run fails, with Retry, which starts a new verifier, and Mark it done. */
  private verifierBlocked(cardId: string, step: ResultStep, reason: string): void {
    const card = this.requireCard(cardId);
    const run = card.stepRuns[step.key] ?? blankRun(new Date().toISOString());
    const line = `${VERIFIER_LINE}: ${reason}`;
    this.setRuns(cardId, { [step.key]: { ...run, state: "failed", reason: line, at: new Date().toISOString() } }, "read-back");
    this.addError(cardId, card.lane, line, ["retry"]);
  }

  /** The verifier's report: found sets the run done; not found fails it; blocked offers a new verifier. */
  private async onVerifierEnded(cardId: string, outcome: TurnOutcome, stopped: boolean): Promise<void> {
    const card = this.requireCard(cardId);
    const step = this.readingStepOf(card);
    if (!step) return;
    if (stopped || (outcome.kind === "ok" && outcome.interrupted)) return this.verifierBlocked(cardId, step, "it was stopped.");
    if (outcome.kind === "error") return this.verifierBlocked(cardId, step, sentence(outcome.line ?? outcome.message));
    const report = parseVerifyReport(outcome.report);
    if (!report) return this.verifierBlocked(cardId, step, "it didn't report.");
    if (report.status === "blocked") return this.verifierBlocked(cardId, step, sentence(report.reason));
    const run = card.stepRuns[step.key]!;
    const at = new Date().toISOString();
    if (!report.found) {
      const first = report.lines[0] ?? "the result isn't there.";
      this.setRuns(cardId, { [step.key]: { ...run, state: "failed", found: report.lines, reason: first, at } }, "read-back");
      this.addError(cardId, card.lane, `The read-back failed: ${first}`, card.lane === "tryit" ? ["back-to-build"] : []);
      return;
    }
    const link = report.link ?? run.link;
    const record = this.owedRecord(card, { at, step: step.name, link, said: verifierSaid(report.lines) });
    this.setRuns(cardId, {
      [step.key]: { ...run, state: "done", readBy: "verifier", found: report.lines, link, reason: null, at, ...record },
    }, "read-back");
    // Marked in this tick, so the turn's end doesn't settle the card, and a press waits for the line.
    void this.handOff(cardId, async () => {
      if (await this.recordStep(cardId, step.key)) await this.afterStepDone(cardId);
    });
  }

  /** A step is done or marked done: the card's note, and a landed card with nothing owed goes to Done. */
  private async afterStepDone(cardId: string): Promise<void> {
    const card = this.requireCard(cardId);
    const left = owedCount(card.result, card.stepRuns, this.checkLeftOut(card));
    if (card.landed !== null) {
      if (laneAfterOwed(left, linesOwed(card)) === "done") return this.finishOwed(cardId);
      this.addNote(cardId, card.lane, "Read back.");
      return;
    }
    this.addNote(cardId, card.lane, left > 0 ? "Read back."
      : card.lane === "tryit" ? "Read back. Accept lands the card." : "Read back. Land on main lands the card.");
  }

  /**
   * Mark it done (same spec, Try it shows the result): the step the card waits on is done, read by you, and no
   * read-back runs. A landed card with nothing owed then goes to Done.
   */
  async markDone(cardId: string): Promise<CardSummary> {
    const card = this.requireCard(cardId);
    this.refuseStepPress(card);
    const step = this.stepToRun(card);
    if (!step) throw new HttpError(409, "No step outside the repo is owed.");
    const at = new Date().toISOString();
    const run = card.stepRuns[step.key] ?? blankRun(at);
    const record = this.owedRecord(card, { at, step: step.name, link: run.link, said: MARKED_DONE_SAID });
    this.setRuns(cardId, { [step.key]: { ...run, state: "done", readBy: "you", reason: null, at, ...record } }, "you");
    this.addNote(cardId, card.lane, `You marked “${step.name}” done. No read-back ran.`);
    await this.handOff(cardId, async () => {
      if (!(await this.recordStep(cardId, step.key))) return;
      if (this.requireCard(cardId).landed !== null) await this.finishOwed(cardId);
    });
    return this.summary(cardId);
  }

  /**
   * The line a run done through the verifier or Mark it done owes the repo, as the run's `record`: in the file the
   * result's `Recorded in:` names, or the spec (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md).
   * Nothing for a card with neither.
   */
  private owedRecord(
    card: CardRow, line: { at: string; step: string; link: string | null; said: string },
  ): { record?: StepRecord } {
    const path = card.result?.recordedIn ?? card.specPath;
    if (!path) return {};
    return { record: { state: "owed", path, line: recordLine(line), commit: null, reason: null } };
  }

  /**
   * Writes one done run's line into the repo, with its note, then each line an earlier record left failed, in the
   * spec's order. The first that fails is an error line with Retry in the card's lane, so a later step's note never
   * buries a failed line's Retry, and a landed card can't wait in Ship with nothing to press. True when every line is
   * in; false when one failed, or the card went or left Try it and Ship meanwhile.
   */
  private async recordStep(cardId: string, key: string): Promise<boolean> {
    for (const next of [key, ...this.failedRecords(cardId).filter((other) => other !== key)]) {
      const written = await this.writeRecord(cardId, next);
      if (written.kind === "left") return false;
      if (written.kind === "failed") {
        this.addError(cardId, this.requireCard(cardId).lane, written.line, ["retry"]);
        return false;
      }
    }
    return true;
  }

  /**
   * The lines of steps you marked done in Check's question, onto the card's branch. One that fails is a note, not an
   * error with Retry: Land on main writes every line still owed or failed before its squash.
   */
  private async recordInCheck(cardId: string, keys: string[]): Promise<void> {
    for (const key of keys) {
      const written = await this.writeRecord(cardId, key);
      if (written.kind === "left") return;
      if (written.kind === "failed") this.addNote(cardId, "check", `${written.line} Land on main writes it again.`);
    }
  }

  /** The steps whose done run's line failed to go into the repo, in the spec's order. */
  private failedRecords(cardId: string): string[] {
    const card = this.db.getCard(cardId);
    return card ? recordsOwed(card).filter((key) => card.stepRuns[key]?.record?.state === "failed") : [];
  }

  /**
   * One done run's line, into the repo (same spec, Before the landing and After the landing): a checkpoint on the
   * card's branch before the landing, one more commit on main after it. Sets the run's record done with its commit,
   * or failed with git's reason; the run itself stays done. A branch record moves each done run based on the old
   * tree or the recorded file's old blob to the new one, so the record alone never makes `rebaseRuns` drop a run.
   * `left`: the card went, or left Try it and Ship, while git ran, and nothing is written to it.
   */
  private async writeRecord(
    cardId: string, key: string,
  ): Promise<{ kind: "done" } | { kind: "failed"; line: string } | { kind: "left" }> {
    // Check writes the line of a step you marked done in its question
    // (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md, Your answers).
    const left = () => {
      const now = this.db.getCard(cardId);
      return !now || this.gone(cardId) || (now.lane !== "tryit" && now.lane !== "ship" && now.lane !== "check");
    };
    if (left()) return { kind: "left" };
    const card = this.requireCard(cardId);
    const record = card.stepRuns[key]?.record;
    if (!record || record.state === "done") return { kind: "done" };
    const name = card.result?.steps.find((s) => s.key === key)?.name ?? key;
    const subject = `Record the step “${name}”`;
    let made: BranchRecord | MainRecord;
    try {
      if (card.landed !== null) {
        const root = this.db.getProject(card.projectId)!.path;
        const trailers = `${card.specPath ? `Spec: ${card.specPath}\n` : ""}Hive-Card: ${card.id}`;
        made = await this.mainWrites.run(card.projectId, () => this.deps.git.recordOnMain(root, record.path, record.line,
          card.title, `${subject}\n\n${record.line}\n\n${trailers}`));
        if (made.kind === "recorded") this.mainWrites.wrote(card.projectId, made.commit);
      } else {
        if (!card.worktreePath || !existsSync(card.worktreePath)) throw new Error("The card has no worktree to commit it in.");
        made = await this.deps.git.recordOnBranch(card.worktreePath, record.path, record.line, card.title, subject);
      }
    } catch (error) {
      if (left()) return { kind: "left" };
      const reason = sentence((error as Error).message);
      const run = this.requireCard(cardId).stepRuns[key];
      if (run?.record) this.setRuns(cardId, { [key]: { ...run, record: { ...run.record, state: "failed", reason } } }, "record");
      return { kind: "failed", line: `${RECORD_LINE} “${name}” in ${record.path}: ${reason}` };
    }
    if (left()) return { kind: "left" };
    const now = this.requireCard(cardId);
    const run = now.stepRuns[key];
    if (!run?.record) return { kind: "done" };
    const commit = made.kind === "recorded" ? made.commit : null;
    const changes: Record<string, StepRun> = {
      [key]: { ...run, record: { ...run.record, state: "done", commit, reason: null } },
    };
    if (made.kind === "recorded" && "tree" in made) {
      for (const [other, was] of Object.entries(now.stepRuns)) {
        if (was.state !== "done" || was.base === null) continue;
        const moved = was.base === made.tree.before ? made.tree.after
          : made.blob.before !== null && was.base === made.blob.before ? made.blob.after
          : null;
        if (moved) changes[other] = { ...(changes[other] ?? was), base: moved };
      }
    }
    this.setRuns(cardId, changes, "record");
    if (made.kind === "there") {
      this.addNote(cardId, now.lane, `“${name}” is recorded in ${record.path} already.`);
    } else if ("checkout" in made) {
      const unmoved = made.checkout === "updated" ? "" : ` Your checkout's main wasn't moved: ${sentence(made.checkout)}`;
      this.addNote(cardId, now.lane, `Recorded “${name}” in ${record.path} on main as ${made.commit.slice(0, 7)}.${unmoved}`);
    } else {
      this.addNote(cardId, now.lane, `Recorded “${name}” in ${record.path}.`);
    }
    return { kind: "done" };
  }

  /**
   * The last step a landed card owed is done or marked done: its kept worktree goes, and the card moves to Done
   * (same spec, Ship keeps what is still owed). A removal that fails is a note, as at a landing.
   */
  private async finishOwed(cardId: string): Promise<void> {
    const card = this.requireCard(cardId);
    if (card.lane !== "ship" || card.landed === null) return;
    if (laneAfterOwed(owedCount(card.result, card.stepRuns, this.checkLeftOut(card)), linesOwed(card)) !== "done") return;
    const root = this.db.getProject(card.projectId)!.path;
    await this.apps.clear(cardId).catch(() => undefined);
    // What a step's turn left on the card's ports goes with it: it would hold the folder, and the ports are given away.
    await this.stopCardServers(cardId, "ship")
      .catch((error: unknown) => this.log(`Clearing the ports of card ${cardId} failed: ${String(error)}`));
    if (card.worktreePath) {
      try {
        if (existsSync(card.worktreePath)) await this.deps.git.removeWorktree(root, card.worktreePath);
        else await this.deps.git.pruneWorktrees(root);
      } catch (error) {
        this.addNote(cardId, "ship", `The card's worktree couldn't be removed: ${sentence((error as Error).message)} ` +
          `Remove ${card.worktreePath} by hand once nothing uses it.`);
      }
    }
    this.addNote(cardId, "ship", "Nothing is owed any more. The card is done.");
    this.db.updateCard(cardId, { lane: "done", worktreePath: null, port: null });
    this.emitCard(cardId);
    this.emitResult(cardId);
  }

  private writeBrief(cardId: string, brief: Brief): string {
    const clean: Brief = {
      title: brief.title.trim(),
      problem: brief.problem.trim(),
      whoItsFor: brief.whoItsFor.trim(),
      whatDoneLooksLike: brief.whatDoneLooksLike,
      outOfScope: brief.outOfScope,
      openPoints: brief.openPoints,
      result: brief.result
        ? {
          what: brief.result.what.trim(),
          goesTo: brief.result.goesTo.trim(),
          steps: brief.result.steps.map((s) => ({ name: oneLine(s.name, 300), when: s.when })).filter((s) => s.name !== ""),
        }
        : null,
    };
    if (!clean.title || !clean.problem) return "Not saved: title and problem are required.";
    this.db.updateCard(cardId, { brief: clean, title: clean.title });
    this.db.addEvent(cardId, "brief", clean, randomUUID());
    this.deps.hub.emit({ type: "brief.updated", cardId, brief: clean });
    this.emitCard(cardId);
    return "The brief is saved and shown next to the chat.";
  }

  /**
   * size_card (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Sizing in Refine): the card's size and
   * the recommended route, in Refine only. Each reason is cut to one line. A size that differs from the stored one, the
   * first included, writes a `size` event, so History keeps every size. Answers in text and never throws, like
   * write_brief, with what past cards of the size took.
   */
  private sizeCard(cardId: string, input: Partial<Record<keyof SizeCardInput, unknown>>): string {
    const card = this.db.getCard(cardId);
    if (!card) return "Not recorded: the card is gone.";
    if (card.lane !== "refine") return "Not recorded: size_card works only in Refine.";
    const size = input?.size;
    const route = input?.route;
    if (!CARD_SIZES.includes(size as CardSize)) return `Not recorded: size must be one of ${CARD_SIZES.join(", ")}.`;
    if (route !== "mockup" && route !== "spec") return "Not recorded: route must be mockup or spec.";
    const sizeReason = typeof input.sizeReason === "string" ? oneLine(input.sizeReason, SIZE_REASON_MAX) : "";
    const routeReason = typeof input.routeReason === "string" ? oneLine(input.routeReason, SIZE_REASON_MAX) : "";
    if (!sizeReason) return "Not recorded: give the size's reason in sizeReason, in one line.";
    if (!routeReason) return "Not recorded: give the route's reason in routeReason, in one line.";
    const recommended = recommendedSkip(input.skip);
    if (typeof recommended === "string") return recommended;
    const sized: CardSizeInfo = { size: size as CardSize, by: "product-owner", reason: sizeReason, at: new Date().toISOString() };
    // Back in Refine after Back to Refine, the route stays as signed off; the size may change
    // (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Back to Refine).
    const fixed = !!card.route && this.signedOffBefore(cardId);
    const stored = fixed ? card.route! : routeAfterSizing(card.route, { route, reason: routeReason, recommended });
    this.db.transaction(() => {
      this.db.updateCard(cardId, { size: sized, route: stored });
      if (card.size?.size !== sized.size) {
        this.db.addEvent(cardId, "size", { size: sized.size, by: sized.by, reason: sized.reason }, randomUUID(), sized.at);
      }
    });
    this.emitCard(cardId);
    const stat = this.sizeStats().sizes.find((s) => s.size === sized.size);
    const past = stat ? `Past ${sized.size} cards: ${pastFiguresText(stat)}.` : `No ${sized.size} card has landed yet.`;
    const out = leavesOutLine(routeSkip(stored));
    const leaving = out ? `, leaving out ${out.slice("Leaves out ".length, -1)}` : "";
    if (fixed) return `Recorded: ${sized.size}. The route stays as signed off. ${past}`;
    return `Recorded: ${sized.size}, ${route === "spec" ? "skip to Spec" : "on to Mockup"}${leaving}. ${past}`;
  }

  /**
   * set_status (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md, The tool): what the talk lane's session says
   * as its turn ends, stored on the card for Home and the card page. It never moves the card. Answers in text and never
   * throws, like write_brief. A keeper turn rides in the spec writer's session and isn't its talk, so it isn't recorded.
   */
  private setStatus(cardId: string, input: { status?: unknown; waitingFor?: unknown }): string {
    const card = this.db.getCard(cardId);
    if (!card) return "Not recorded: the card is gone.";
    if (card.judging) return "Not recorded during a keeper turn.";
    const status = input?.status;
    if (status !== "ready" && status !== "waiting") return "Not recorded: status must be ready or waiting.";
    // Every brief that says it's ready has a size and a route (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md).
    if (status === "ready" && card.lane === "refine" && !card.size) {
      return "Not recorded: size the card with size_card first, then say ready.";
    }
    let turnStatus: TurnStatus = { status: "ready", waitingFor: null };
    if (status === "waiting") {
      const words = typeof input.waitingFor === "string" ? oneLine(input.waitingFor, STATUS_WORDS_MAX) : "";
      if (!words) return "Not recorded: say what you're waiting for in waitingFor.";
      turnStatus = { status: "waiting", waitingFor: words };
    }
    this.db.updateCard(cardId, { turnStatus });
    this.emitCard(cardId);
    return turnStatus.status === "ready"
      ? "Recorded: ready. The person sees it once your turn ends."
      : `Recorded: waiting for ${turnStatus.waitingFor}. The person sees it once your turn ends.`;
  }

  // ---------- the mockup (docs/specs/2026-11-28-mockup-lane-and-designer-role.md) ----------

  /**
   * set_mockup: names the card's current mockup. A page must be an existing .html file whose real path lies inside
   * the card's folder; a link must be https; versions are two or more pages, each in its own direct subfolder of the
   * card's folder (docs/specs/2026-12-16-mockup-versions-to-compare-side-by-side.md). Answers in text and never throws,
   * like write_brief.
   */
  private setMockup(
    cardId: string, input: { page?: string; link?: string; versions?: { name: string; page: string }[] },
  ): string {
    const card = this.db.getCard(cardId);
    if (!card || card.lane !== "mockup" || !card.mockup || !card.worktreePath) {
      return "Not saved: the card isn't in Mockup any more.";
    }
    const page = typeof input?.page === "string" && input.page.trim() ? input.page.trim() : null;
    const link = typeof input?.link === "string" && input.link.trim() ? input.link.trim() : null;
    const versions = Array.isArray(input?.versions) ? input.versions : null;
    if ([page, link, versions].filter((v) => v !== null).length !== 1) {
      return "Not saved: set exactly one of page, link and versions.";
    }
    const { folder } = card.mockup;
    let current: MockupRef;
    if (versions !== null) {
      const named = this.mockupVersions(card.worktreePath, folder, versions);
      if (typeof named === "string") return named;
      // A new set of versions waits for a new pick.
      this.db.updateCard(cardId, { mockup: { ...card.mockup, current: { kind: "versions", versions: named }, picked: null } });
      this.emitMockup(cardId);
      return `The Mockup panel now lists ${named.length} versions: ${named.map((v) => v.name).join(", ")}. The person picks one.`;
    }
    if (link !== null) {
      let url: URL;
      try {
        url = new URL(link);
      } catch {
        return `Not saved: ${link} isn't a URL.`;
      }
      if (url.protocol !== "https:") return "Not saved: a link must start with https://.";
      current = { kind: "link", url: url.href };
    } else {
      const segments = this.mockupPageSegments(card.worktreePath, folder, page!);
      if (typeof segments === "string") return segments;
      current = { kind: "pages", page: `${folder}/${segments.join("/")}` };
    }
    // A page or link keeps the record of an earlier pick: the designer works on in the picked version's folder, and
    // names its page again, while the spec writer still needs to hear which version you picked.
    this.db.updateCard(cardId, { mockup: { ...card.mockup, current } });
    this.emitMockup(cardId);
    return `The Mockup panel now opens ${current.kind === "pages" ? current.page : current.url}.`;
  }

  /**
   * A page's path within the card's mockup folder as it really is, split into segments, so `..` or a symlink can't make
   * it point elsewhere; or set_mockup's refusal: not an .html file, missing, outside the folder, or not a file.
   */
  private mockupPageSegments(worktree: string, folder: string, page: string): string[] | string {
    if (!page.toLowerCase().endsWith(".html")) return `Not saved: the page must be an .html file in ${folder}/.`;
    let realFolder: string;
    let realPage: string;
    try {
      realFolder = realpathSync(join(worktree, folder));
      realPage = realpathSync(resolve(worktree, page));
    } catch {
      return `Not saved: ${page} doesn't exist. Write the page in ${folder}/ first.`;
    }
    if (!realPage.startsWith(realFolder + sep)) return `Not saved: the page must be inside ${folder}/.`;
    if (!statSync(realPage).isFile()) return `Not saved: ${page} isn't a file.`;
    return relative(realFolder, realPage).split(sep);
  }

  /**
   * set_mockup's versions, checked in the spec's order: two or more; each name 1–60 characters after trimming, and
   * none twice; each page passes the page checks and sits in a direct subfolder named in lowercase letters, digits and
   * hyphens, safe in the pick route's path; and no two in one subfolder. The versions to store, or the refusal.
   */
  private mockupVersions(
    worktree: string, folder: string, versions: readonly { name: string; page: string }[],
  ): MockupVersion[] | string {
    if (versions.length < 2) return "Not saved: versions are two or more. For one mockup, set page instead.";
    const names = versions.map((v) => (typeof v?.name === "string" ? v.name.trim() : ""));
    const bad = names.find((name) => name.length < 1 || name.length > MOCKUP_VERSION_NAME_MAX);
    if (bad !== undefined) {
      return `Not saved: each version needs a name of 1 to ${MOCKUP_VERSION_NAME_MAX} characters${bad ? `, and “${bad}” has ${bad.length}` : ""}.`;
    }
    const twice = names.find((name, i) => names.indexOf(name) !== i);
    if (twice !== undefined) return `Not saved: two versions are named “${twice}”. Give each its own name.`;
    const named: MockupVersion[] = [];
    for (const [i, version] of versions.entries()) {
      const page = typeof version?.page === "string" ? version.page.trim() : "";
      const segments = this.mockupPageSegments(worktree, folder, page);
      if (typeof segments === "string") return segments;
      if (segments.length < 2) {
        return `Not saved: ${page} must be inside its own subfolder of ${folder}/, such as ${folder}/a-slider/index.html.`;
      }
      const sub = segments[0]!;
      if (!MOCKUP_VERSION_FOLDER.test(sub)) {
        return `Not saved: the subfolder “${sub}” must be named in lowercase letters, digits and hyphens.`;
      }
      const shared = named.find((v) => v.folder === sub);
      if (shared) return `Not saved: “${shared.name}” and “${names[i]}” share the subfolder ${sub}. Give each version its own.`;
      named.push({ name: names[i]!, folder: sub, page: `${folder}/${segments.join("/")}` });
    }
    return named;
  }

  /** The card's mockup for the page: what's stored, with the folder's files read now. */
  private mockupInfo(card: CardRow): MockupInfo | null {
    return card.mockup ? { ...card.mockup, files: this.mockupFiles(card) } : null;
  }

  /** The mockup folder's files, relative to it: [] once the folder or the worktree is gone. */
  private mockupFiles(card: CardRow): string[] {
    if (!card.mockup || !card.worktreePath) return [];
    return listMockupFiles(join(card.worktreePath, card.mockup.folder));
  }

  private emitMockup(cardId: string): void {
    const mockup = this.mockupInfo(this.requireCard(cardId));
    if (mockup) this.deps.hub.emit({ type: "mockup.updated", cardId, mockup });
  }

  /**
   * A file of the card's mockup to serve: the folder, and the file's path within it. 404 for no card, no mockup or
   * no worktree, a dot segment, a missing file, or a real path outside the folder.
   */
  mockupFile(cardId: string, path: string): { root: string; file: string } {
    const notFound = new HttpError(404, "No such file in the mockup.");
    const card = this.db.getCard(cardId);
    if (!card?.mockup || !card.worktreePath) throw notFound;
    const segments = path.split("/");
    if (!path || segments.some((s) => s === "" || s.startsWith(".") || s.includes("\\") || s.includes("\0"))) throw notFound;
    let root: string;
    let real: string;
    try {
      root = realpathSync(join(card.worktreePath, card.mockup.folder));
      real = realpathSync(join(root, ...segments));
      if (!statSync(real).isFile()) throw notFound;
    } catch {
      throw notFound;
    }
    if (!real.startsWith(root + sep)) throw notFound;
    return { root, file: relative(root, real) };
  }

  // ---------- the spec on disk ----------

  /** A lane's chat as `you:` / `<label>:` lines, without the hive's notes, for a later role's first message. */
  private chatTranscript(cardId: string, lane: Lane, label: string): string {
    return this.db
      .chatFor(cardId, lane)
      .filter((c): c is Extract<ChatItem, { kind: "message" }> => c.kind === "message" && c.from !== "hive")
      .map((c) => `${c.from === "you" ? "you" : label}: ${c.text}`)
      .join("\n\n");
  }

  private designerFirstMessage(cardId: string): string {
    const card = this.requireCard(cardId);
    const project = this.db.getProject(card.projectId)!;
    const folder = card.mockup!.folder;
    return [
      `The idea for this card, in the project ${project.name}:`,
      "",
      `Title: ${card.ideaTitle}`,
      "",
      `The idea: ${card.ideaText}`,
      "",
      ...sizeLines(card),
      "The brief the product owner wrote with the person:",
      "",
      briefText(card.brief),
      "",
      "The Refine chat:",
      "",
      this.chatTranscript(cardId, "refine", "product owner") || "(empty)",
      "",
      `The mockup's folder is ${folder}/, relative to your working folder. It's empty, and it's the only place you ` +
        "write.",
      "",
      "Open with a first mockup: write its HTML pages in that folder, then name the page to open with set_mockup.",
    ].join("\n");
  }

  /** The designer's message when the card comes back to Mockup after Back to Refine: the new brief, and the mockup. */
  private designerRevisionMessage(cardId: string): string {
    const card = this.requireCard(cardId);
    const finding = this.backToRefineFinding(cardId);
    return [
      "The spec keeper stopped this card on a severe issue, and the person sent it back to Refine to rethink the brief.",
      ...(finding ? ["The finding:", "", finding, ""] : [""]),
      "The brief the product owner revised with the person:",
      "",
      briefText(card.brief),
      "",
      `The mockup's folder is ${card.mockup!.folder}/, relative to your working folder. Revise the mockup to the new ` +
        "brief, then name the page to open with set_mockup.",
    ].join("\n");
  }

  /** The designer's message when Good takes the card on to Mockup again after Back to Refine before sign-off. */
  private designerAgainMessage(cardId: string): string {
    const card = this.requireCard(cardId);
    // From Spec, Refine is the visit after it: a draft was written and dropped in between.
    const visits = this.db.visitsFor(cardId);
    const dropped = visits.at(-3)?.lane === "spec";
    return [
      "The person sent the card back to Refine to change the brief, and has now said Good to it again." +
        (dropped ? " The draft spec written in between is dropped." : ""),
      "The brief now reads:",
      "",
      briefText(card.brief),
      "",
      `The mockup's folder is ${card.mockup!.folder}/, relative to your working folder. It stays as you left it, and ` +
        "isn't committed: the person chooses at the next Good whether to keep it. Change the mockup where the brief asks " +
        "for it, name the page to open with set_mockup, and say briefly what you changed.",
    ].join("\n");
  }

  /** What the spec writer is told about the mockup, by case (Design, The spec writer's first message). */
  private mockupParagraph(card: CardRow): string {
    const mockup = card.mockup;
    if (!mockup) return "The person skipped Mockup, so there's no mockup.";
    const { folder, current, kept, picked } = mockup;
    if (!current) return "The person went on without a mockup. Go by the chat for the look.";
    // The pick, said once whatever the kind (Design, The spec writer).
    const pick = picked
      ? ` The designer built ${picked.others.length + 1} versions, and the person picked “${picked.name}”` +
          `${current.kind === "pages" ? `, at ${current.page}` : ""}. The hive deleted the others: ` +
          `${picked.others.map((name) => `“${name}”`).join(", ")}.`
      : "";
    if (current.kind === "pages") {
      return (kept
        ? `The mockup is HTML pages in ${folder}/, and the page the person approved is ${current.page}. They're ` +
            "committed and land with the card. Read them, and point the spec at them as the look."
        : `The mockup is HTML pages in ${folder}/, opening at ${current.page}. The person didn't keep it: ` +
            UNKEPT_FOR_THE_SPEC) + pick;
    }
    // A card leaves Mockup only after a pick, so versions never reach here; they'd read as no mockup.
    if (current.kind === "versions") return "The person went on without a mockup. Go by the chat for the look.";
    return (kept
      ? `The mockup is a link the person made elsewhere, such as in Claude Design: ${current.url}. You can't open it, ` +
          "since it needs the person's login. Go by the designer's summary of the look in the Mockup chat, and by the " +
          `README.md and any exported files in ${folder}/, which are committed and land with the card.`
      : `The mockup is a link the person made elsewhere, such as in Claude Design: ${current.url}. You can't open it. ` +
          "Go by the designer's summary of the look in the Mockup chat, and by any exported files in " +
          `${folder}/. The person didn't keep the mockup: ${UNKEPT_FOR_THE_SPEC}`) + pick;
  }

  /**
   * What the planner, the developer and the reviewer are told about a mockup you didn't keep, while its files are in the
   * worktree: they can be read and built from, and never land. One paragraph, or none.
   */
  private unkeptMockupNote(card: CardRow): string[] {
    if (card.mockup?.kept !== false || this.mockupFiles(card).length === 0) return [];
    return [
      `The card's mockup is in ${card.mockup.folder}/. The person didn't keep it, so git ignores the folder and it ` +
        "never lands on main. Its files can be read, run and built from where the spec says so. Don't change, commit " +
        "or move the folder, and let nothing that lands need it.",
    ];
  }

  /**
   * The spec writer's message when the card comes back from Refine after Back to Refine: the finding that sent it, the
   * new brief, and the spec to revise.
   */
  private specRevisionMessage(cardId: string, specPath: string): string {
    const card = this.requireCard(cardId);
    const finding = this.backToRefineFinding(cardId);
    return [
      "The spec keeper stopped this card on a severe issue, and the person sent it back to Refine to rethink the brief.",
      ...(finding ? ["The finding:", "", finding, ""] : [""]),
      "The brief the product owner revised with the person:",
      "",
      briefText(card.brief),
      "",
      "The Refine chat:",
      "",
      this.chatTranscript(cardId, "refine", "product owner") || "(empty)",
      "",
      ...(card.mockup ? ["The mockup:", "", this.mockupParagraph(card), ""] : []),
      `Revise the spec at ${specPath} to the new brief and the finding, then say briefly what you changed. The code ` +
        "built so far stays on the card's branch. The spec needs a new review and sign-off.",
    ].join("\n");
  }

  /** The severe line Back to Refine was pressed on: the newest line in Build or Check that offers it. */
  private backToRefineFinding(cardId: string): string | null {
    const chats = this.db.chatsByLane(cardId, ["build", "check"]);
    const lines = [...(chats.build ?? []), ...(chats.check ?? [])]
      .filter((item): item is Extract<ChatItem, { kind: "error" }> => item.kind === "error" && item.actions.includes("back-to-refine"))
      .sort((a, b) => a.at.localeCompare(b.at));
    return lines.at(-1)?.message ?? null;
  }

  private specFirstMessage(cardId: string, specPath: string): string {
    const card = this.requireCard(cardId);
    const project = this.db.getProject(card.projectId)!;
    const mockupChat = card.mockup
      ? ["The Mockup chat:", "", this.chatTranscript(cardId, "mockup", "designer") || "(empty)", ""]
      : [];
    return [
      `The idea for this card, in the project ${project.name}:`,
      "",
      `Title: ${card.ideaTitle}`,
      "",
      `The idea: ${card.ideaText}`,
      "",
      ...sizeLines(card),
      "The brief the product owner wrote with the person:",
      "",
      briefText(card.brief),
      "",
      "The Refine chat:",
      "",
      this.chatTranscript(cardId, "refine", "product owner") || "(empty)",
      "",
      ...mockupChat,
      "The mockup:",
      "",
      this.mockupParagraph(card),
      "",
      ...this.earlierSpecWords(cardId),
      `Write the whole spec to ${specPath}, relative to your working folder, in one go, following the spec format in ` +
        "your instructions. Then sum up in a few sentences what it proposes.",
    ].join("\n");
  }

  /**
   * What you said in Spec before the card went back a lane, for the new spec writer: your messages, and your answers with
   * what was asked. Nothing the dropped writer wrote. Empty for a first spec writer
   * (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md).
   */
  private earlierSpecWords(cardId: string): string[] {
    const answers = this.db.answersIn(cardId, "spec");
    const words = this.db.chatFor(cardId, "spec").flatMap((item) => {
      if (item.kind !== "message" || item.from !== "you" || commandWord(item.text) !== null) return [];
      // An answer's chat line holds the answer alone: its question is on the answered item.
      const at = answers.findIndex((a) => summarizeAnswers(a) === item.text);
      if (at === -1) return [item.text];
      const [answered] = answers.splice(at, 1);
      return Object.entries(answered!).map(([question, answer]) => `Asked: ${question}\nAnswered: ${answer}`);
    });
    if (words.length === 0) return [];
    return [
      "What the person told an earlier spec writer on this card:",
      "",
      words.join("\n\n"),
      "",
      "That writer's draft was dropped when the person sent the card back a lane. Take these as already decided, and don't " +
        "ask them again, except where the brief or the Mockup chat above, which may be newer, says otherwise.",
      "",
    ];
  }

  private watchSpec(cardId: string): void {
    const card = this.requireCard(cardId);
    if (!card.worktreePath || !card.specPath) return;
    try {
      this.watch.watch(cardId, card.worktreePath, card.specPath, () => this.refreshSpec(cardId));
    } catch (error) {
      this.log(`Can't watch the spec of card ${cardId}: ${(error as Error).message}`);
    }
  }

  /** Read the spec from disk, work out its review state, and send spec.updated if either changed. */
  private refreshSpec(cardId: string): SpecInfo | null {
    const card = this.db.getCard(cardId);
    if (!card?.specPath || !card.worktreePath) return null;
    const { text, hash } = readSpec(card.worktreePath, card.specPath);
    const writer = this.db.getSessionFor(cardId, "spec", LANE_ROLE.spec!);
    const spec: SpecInfo = {
      path: card.specPath,
      text,
      review: reviewState({
        hash,
        reviewedSpecHash: card.reviewedSpecHash,
        skippedHash: card.lane === "spec" ? this.openAmendment(card)?.skippedHash ?? null : null,
        reviewApplying: card.reviewApplying,
        reviewerRunning: this.reviews.has(cardId),
        writerRunning: !!writer && this.turns.has(writer.id),
      }),
      signoffAfterReview: card.signoffAfterReview,
      signoffAfterAnswers: card.signoffAfterAnswers,
      retelling: card.retelling ? { text: card.retelling.text, current: hash === card.retelling.hash } : null,
    };
    const key = `${hash}|${spec.review}|${spec.signoffAfterReview}|${spec.signoffAfterAnswers}|` +
      `${spec.retelling?.current ?? ""}|${spec.retelling?.text ?? ""}`;
    if (this.lastSpec.get(cardId) !== key) {
      this.lastSpec.set(cardId, key);
      this.deps.hub.emit({ type: "spec.updated", cardId, spec });
    }
    return spec;
  }

  private formatFile(name: string): string {
    const path = join(this.deps.specFormatDir, name);
    try {
      return readFileSync(path, "utf8");
    } catch {
      throw new HttpError(409, `The spec format is missing: ${path}`);
    }
  }

  // ---------- helpers ----------

  /** A line in a lane's chat. `linkTo` makes it link to that card, as a "Made an idea" note does. */
  private addChat(
    cardId: string, lane: Lane, from: ChatAuthor, text: string, { aside = false, linkTo }: { aside?: boolean; linkTo?: string } = {},
  ): void {
    const flag = { ...(aside ? { aside: true as const } : {}), ...(linkTo ? { cardId: linkTo } : {}) };
    const item: ChatItem = { kind: "message", id: randomUUID(), at: new Date().toISOString(), from, text, ...flag };
    this.db.addEvent(cardId, "chat", { from, text, lane, ...flag }, item.id, item.at);
    if (this.requireCard(cardId).lane === lane) this.deps.hub.emit({ type: "chat.message", cardId, item });
    this.emitLineState(cardId, lane);
  }

  private addNote(cardId: string, lane: Lane, text: string): void {
    this.addChat(cardId, lane, "hive", text);
  }

  /**
   * A hive note written on the hive's own clock, such as a setup's end: an aside. It never counts as the lane's newest
   * line, so an error line before it stays the card's way on
   * (docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md, The asides). A note that follows your press, or
   * starts, holds or carries on a turn, stays `addNote`: it ends the stop.
   */
  private addAside(cardId: string, lane: Lane, text: string): void {
    this.addChat(cardId, lane, "hive", text, { aside: true });
  }

  /**
   * An error line in a lane's chat, with the lane actions it offers. Each action must be in its lane's LANE_ACTIONS,
   * or the page would drop it: a literal lane is checked here, a variable one by errorActions.test.ts.
   */
  private addError<L extends Lane>(
    cardId: string, lane: L, message: string, actions: NoInfer<LaneErrorAction<L>>[],
    recommended: NoInfer<LaneErrorAction<L>> | null = null,
  ): void {
    // A severe line's recommended way out comes first, as the main button
    // (docs/specs/2026-12-16-way-out-for-stopped-cards.md, The keeper's way out).
    const way = recommended !== null && actions.includes(recommended) ? { recommended } : {};
    const item: ChatItem = { kind: "error", id: randomUUID(), at: new Date().toISOString(), message, actions, ...way };
    this.db.addEvent(cardId, "error", { message, actions, lane, ...way }, item.id, item.at);
    if (this.requireCard(cardId).lane === lane) this.deps.hub.emit({ type: "chat.message", cardId, item });
    this.emitLineState(cardId, lane);
  }

  /**
   * A plan that has to wait for code that isn't in the card's worktree: an error line in Plan with Park, Retry and Back
   * to Spec, and the wait (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The wait line). The named card
   * is kept when Park would set it (`parkWaitTarget`), a card that landed during the planner's turn included: its line
   * then says it's on main, and Retry brings it in (docs/changelog/2026-12-23-planner-brings-in-the-latest-main.md). Its title
   * as it is now goes into the line's words.
   */
  private addWait(cardId: string, missing: string, waitsFor: string | null): void {
    const card = this.requireCard(cardId);
    const cards = this.db.listCards();
    const ctx = { ideaId: cardId, projectId: card.projectId, cards, deleting: this.deleting };
    const named = waitsFor === null ? null : parkWaitTarget(waitsFor, ctx);
    const kept = named?.id ?? null;
    const title = named?.title ?? null;
    const message = planWaitMessage(planWaitWords({ missing, title, landed: !!named && (named.lane === "done" || named.landed !== null) }));
    const actions: LaneErrorAction<"plan">[] = ["park", "retry", "back-to-spec"];
    const item: ChatItem = { kind: "error", id: randomUUID(), at: new Date().toISOString(), message, actions };
    this.db.addEvent(cardId, "error", { message, actions, lane: "plan", wait: { missing, cardId: kept } }, item.id, item.at);
    if (card.lane !== "plan") return;
    const stored = { ...item, wait: { missing, card: kept === null ? null : { id: kept, title: null, lane: null, project: null } } };
    this.deps.hub.emit({ type: "chat.message", cardId, item: this.resolveWait(card, stored) });
  }

  /**
   * A chat line with its plan's wait resolved: the named card as it is now, or null when Park wouldn't set it as the
   * idea's Waits for (`parkWaitTarget`). A "Made an idea" note whose card is gone, or in the bin, loses its link, as a
   * project chat's does. Every other line is as it was.
   */
  private resolveWait<T extends ChatItem | null>(card: CardRow, item: T): T {
    if (item?.kind === "message" && item.cardId !== undefined && !this.db.getCard(item.cardId)) {
      const { cardId: _gone, ...plain } = item;
      return plain as T;
    }
    if (item?.kind !== "error" || !item.wait?.card) return item;
    const target = parkWaitTarget(item.wait.card.id, {
      ideaId: card.id, projectId: card.projectId, cards: this.db.listCards(), deleting: this.deleting,
    });
    // A card that landed with a step still owed is on main: Park's question reads the idea as ready to Start.
    const link = target ? waitLink(target.id, target, this.db.listProjects()) : null;
    return { ...item, wait: { ...item.wait, card: link } };
  }

  private resolveWaits(card: CardRow, items: ChatItem[]): ChatItem[] {
    return items.map((item) => this.resolveWait(card, item));
  }

  private resolveChats(card: CardRow, chats: Partial<Record<Lane, ChatItem[]>>): Partial<Record<Lane, ChatItem[]>> {
    return Object.fromEntries(Object.entries(chats).map(([lane, items]) => [lane, this.resolveWaits(card, items)]));
  }

  private setState(cardId: string, state: CardRow["state"]): void {
    this.db.updateCard(cardId, { state });
    this.emitCard(cardId);
  }

  /** The developer changed its task list: store the list as it now stands and send it to the page. */
  private changeChecklist(cardId: string, change: ChecklistChange): void {
    const card = this.db.getCard(cardId);
    if (!card) return;
    const checklist = applyChecklistChange(card.checklist, change);
    if (!checklist) return;
    this.db.updateCard(cardId, { checklist });
    this.deps.hub.emit({ type: "checklist.updated", cardId, checklist });
  }

  /**
   * Inserts a turn's row and tells the Tokens page, which shows it running. A background turn (setup) sends no
   * `turn.started`, so this is how the page learns it began.
   */
  private startTurnRow(cardId: string, sessionId: string, origin: TurnOrigin, label: string | null): TurnRow {
    const row = this.db.insertTurn(sessionId, origin, label);
    this.deps.hub.emit({ type: "tokens.updated", cardId });
    return row;
  }

  /**
   * Ends a turn's row with how it ended and what it used, and tells the Tokens page. Setup and the committer send no
   * `turn.ended`, so this is how the page learns their figures (docs/specs/2026-11-29-tokens-page-per-card-tokens-agents-and-d.md).
   */
  private endTurnRow(cardId: string, turnId: string, line: string, usage: TurnUsage | null): void {
    this.db.endTurn(turnId, line, usage);
    if (!this.deleting.has(cardId)) this.deps.hub.emit({ type: "tokens.updated", cardId });
  }

  /**
   * Sends the card, then every card whose list of waits names it, one level only: a waiting idea's lane chips and Start
   * follow the cards it waits for (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, The link).
   */
  private emitCard(id: string): void {
    this.deps.hub.emit({ type: "card.updated", card: this.summary(id) });
    for (const waiting of this.db.cardsWaitingFor(id)) {
      if (!this.deleting.has(waiting.id)) this.deps.hub.emit({ type: "card.updated", card: this.summaryOf(waiting) });
    }
  }

  /** A card as the page sees it, with its place in its project's Land on main queue. */
  private summary(id: string): CardSummary {
    return this.summaryOf(this.requireCard(id));
  }

  private summaryOf(card: CardRow): CardSummary {
    const limit = this.hold.standing();
    const links = this.waitLinks(card);
    const place = card.queueTicket === null ? null : queuePlaces(this.queuedCards(card.projectId)).get(card.id) ?? null;
    const visited = this.visitedForSkip(card);
    const landedAt = card.lane === "done" ? this.db.doneTime(card.id) : null;
    return {
      ...withHeld(
        cardSummary(card, place, limit, links, visited, this.db.parkCount(card.id), landedAt, this.readsStopped(card)),
        this.db.heldForCard(card.id).length > 0,
      ),
      // In memory, never stored: each card.updated carries both, so Stop leaves the bar at the push and the bar is back
      // to normal when the landing ends (docs/specs/2026-12-21-stop-for-a-landing-s-test-run.md).
      landing: this.landingProjects.get(card.projectId) === card.id,
      pushing: this.landingPushes.has(card.id),
      holdsPhone: this.holdsPhone(card),
    };
  }

  /** The phone's lock was taken from the card's worktree. */
  private holdsPhone(card: CardRow): boolean {
    const folder = this.deps.phoneLock?.holder() ?? null;
    return folder !== null && card.worktreePath !== null && isWithin(folder, card.worktreePath);
  }

  /**
   * The card reads as stopped (docs/specs/2026-12-16-way-out-for-stopped-cards.md, The stopped state): stored needs you,
   * not paused, in Refine through Ship, no open question or permission, and the newest line of its lane's chat an error
   * that isn't a plan's wait. The newest line skips the hive's asides (`lastChatItem`,
   * docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md). The chat is read only when the rest holds.
   * `HiveDb.stoppedCards` is the same rule for the whole board in one query.
   */
  private readsStopped(card: CardRow): boolean {
    if (card.state !== "needs-you" || card.paused || !STOPPED_LANES.includes(card.lane)) return false;
    if (this.db.openPendingFor(card.id)) return false;
    return stoppedBy(this.db.lastChatItem(card.id, card.lane));
  }

  /**
   * A new line in the card's own lane can turn it stopped, or back to needs you: its tiles follow at once. A working
   * card's tiles follow its turn's end instead.
   */
  private emitLineState(cardId: string, lane: Lane): void {
    const card = this.db.getCard(cardId);
    if (!card || card.lane !== lane || card.state === "working" || this.deleting.has(cardId)) return;
    this.deps.hub.emit({ type: "card.updated", card: this.summaryOf(card) });
  }

  /**
   * The lanes `cardSummary` needs to tell a skipped lane from a visited one: read only when the card's route leaves a
   * lane out, since a skipped Mockup needs none, so the board reads no visits for most cards.
   */
  private visitedForSkip(card: CardRow): Lane[] {
    return routeSkip(card.route).length > 0 ? this.visitedLanes(card.id) : [];
  }

  /** The project's cards that hold a Land on main ticket, lowest ticket first. */
  private queuedCards(projectId: string): CardRow[] {
    return this.db.listCards()
      .filter((card) => card.projectId === projectId && card.queueTicket !== null)
      .sort((a, b) => a.queueTicket! - b.queueTicket!);
  }

  /** A ticket was given out or taken back: every queued card of the project gets its new place on the page. */
  private renumber(projectId: string): void {
    for (const card of this.queuedCards(projectId)) this.emitCard(card.id);
  }

  private requireCard(id: string): CardRow {
    const card = this.db.getCard(id);
    if (!card) throw new HttpError(404, "No such card.");
    return card;
  }

  /** An idea that goes with the card it waits for, while that card is deleted or dropped. */
  private refuseWhileGoing(cardId: string): void {
    if (this.deleting.has(cardId)) throw new HttpError(409, "This card is being removed.");
  }

  /** A move in flight (Sign off committing the spec) must not race a turn that would change what it moves. */
  private refuseWhileMoving(cardId: string): void {
    if (this.moving.has(cardId)) throw new HttpError(409, "This card is moving. Try again in a moment.");
  }

  /** Every session the card has had: the lane roles' sessions and any reviewer. */
  private cardSessions(cardId: string): SessionRow[] {
    const ids = [...Object.entries(LANE_ROLE).map(([lane, role]) => this.db.getSessionFor(cardId, lane as Lane, role!))];
    const review = this.reviews.get(cardId);
    if (review) ids.push(this.db.getSession(review.sessionId));
    // Setup runs in the background, except while Build waits for it: then it's the card's running turn, and Stop ends it.
    // So does Check's tester (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
    const lane = this.db.getCard(cardId)?.lane;
    if (lane === "build" || (lane === "check" && this.testerWaitsForSetup.has(cardId))) {
      ids.push(this.db.getSessionFor(cardId, "refine", SETUP));
    }
    // Check's tester runs after the reviewer in each round: the newest one is the card's. So does Check's seeder, before
    // the tester of the first round the reviewer passed. Try it's seeder is the card's running turn while it prepares
    // the test data, and Stop ends it.
    if (lane === "check") {
      ids.push(this.db.getSessionFor(cardId, "check", TESTER));
      ids.push(this.db.getSessionFor(cardId, "check", SEEDER));
    }
    if (lane === "tryit") ids.push(this.db.getSessionFor(cardId, "tryit", SEEDER));
    // The verifier that reads a step back, in Try it or Ship.
    if (lane === "tryit" || lane === "ship") ids.push(this.db.getSessionFor(cardId, lane, VERIFIER));
    return ids.filter((s): s is SessionRow => !!s);
  }

  /** A turn is running on the card, or its developer is being started (bringing in main comes first). */
  private anyTurnRunning(cardId: string): boolean {
    if (this.starting.has(cardId) || this.cardSessions(cardId).some((s) => this.turns.has(s.id))) return true;
    // The tester's run, turn or no turn, and a tester waiting for the setup, count as the tester working.
    if (this.testerRuns.has(cardId) || this.testerWaitsForSetup.has(cardId)) return true;
    // Build waiting for a setup that is still listing files, before its turn starts.
    const card = this.db.getCard(cardId);
    if (card?.lane === "build" && card.setup?.status === "running") return true;
    // The seeder, turn or no turn: from its start until its end has written the seed. A paused one isn't running, and in
    // Check one waiting for Claude's API isn't either, so Stop ends its wait.
    return card?.seed?.state === "running" && !card.paused &&
      (card.lane === "tryit" || (card.lane === "check" && !this.isWaiting(card)));
  }

  /**
   * Nothing runs on the card and the hive isn't moving it on: it waits for you. The one rule for a card going idle
   * after a turn, a turn that couldn't start, or a developer's start (docs/specs/2026-11-29-card-popping-in-and-out-of-for-you.md).
   */
  private settle(cardId: string): void {
    if (this.gone(cardId) || this.anyTurnRunning(cardId) || this.handingOff.has(cardId)) return;
    // A card that waits for Claude's API stays ▶ working: nothing runs, but it carries on by itself.
    const card = this.db.getCard(cardId);
    // Nor does a setup that ends inside a landing settle it: the landing goes on to its tests, and settles the card itself.
    if (card?.lane === "ship" && this.landingProjects.get(card.projectId) === cardId) return;
    if (!card || !this.isWaiting(card)) this.setState(cardId, "needs-you");
    this.deps.hub.emit({ type: "turn.ended", cardId });
  }

  /**
   * A move the hive makes on its own: the card reads ▶ working until it ends, then waits for you if nothing runs. It's
   * marked in the same tick, before `work` reaches its first await, so a turn-end handler that started it doesn't
   * settle the card half way; and it settles only after `work`, so a failure's error line comes first. A move a
   * turn-end handler starts is either awaited by it or goes through here.
   */
  private async handOff(cardId: string, work: () => Promise<void>): Promise<void> {
    this.handingOff.add(cardId);
    const endWork = this.inFlight();
    try {
      const card = this.db.getCard(cardId);
      if (card && card.state !== "working") this.setState(cardId, "working");
      await work();
    } catch (error) {
      // `work` reports its own failures; this only keeps a `void this.handOff(…)` from becoming an unhandled rejection.
      this.log(`Moving card ${cardId} on by itself failed: ${String(error)}`);
    } finally {
      this.handingOff.delete(cardId);
      endWork();
      this.settle(cardId);
    }
  }

  /** The session of the card's current lane's role. */
  private requireLaneSession(cardId: string): SessionRow {
    const card = this.requireCard(cardId);
    const role = LANE_ROLE[card.lane];
    const session = role ? this.db.getSessionFor(cardId, card.lane, role) : undefined;
    if (!session) throw new HttpError(409, "This card has no conversation yet. Drag it to Refine first.");
    return session;
  }
}

/**
 * What sign-off puts at the end of the `.gitignore` of a mockup you didn't keep, to hold it off the branch: it ignores
 * the whole folder, itself included.
 */
const IGNORE_ALL = "# Added by the hive at sign-off: this mockup isn't kept.\n*\n";

/** What the spec writer may do with the files of a mockup you didn't keep. */
const UNKEPT_FOR_THE_SPEC =
  "its files stay in this worktree until the card lands, and never reach main. Describe the look in the spec's own " +
  "words. The spec may name a file there only as something the build is made from, such as an image to copy or code to " +
  "render, and then says it isn't committed.";

/** A mockup folder as it really is, which must be inside the worktree: a link in its path can't aim a write elsewhere. */
function mockupRoot(worktree: string, folder: string): string {
  const inside = realpathSync(worktree);
  const root = realpathSync(join(inside, folder));
  if (!root.startsWith(inside + sep)) throw new Error(`${folder}/ isn't inside the card's worktree`);
  return root;
}

/** A mockup folder's `.gitignore`, refused when a session made it a link or a folder: the hive writes only a file there. */
function ownIgnoreFile(folder: string): string {
  const path = join(folder, ".gitignore");
  const found = lstatSync(path, { throwIfNoEntry: false });
  if (found && !found.isFile()) throw new Error("its .gitignore isn't a plain file");
  return path;
}

/** Has git ignore a mockup folder, after whatever the designer's own `.gitignore` there says. */
function ignoreMockup(folder: string): void {
  const path = ownIgnoreFile(folder);
  const own = existsSync(path) ? readFileSync(path, "utf8") : "";
  if (own.endsWith(IGNORE_ALL)) return;
  writeFileSync(path, `${own}${own === "" || own.endsWith("\n") ? "" : "\n"}${IGNORE_ALL}`);
}

/** Undoes `ignoreMockup`, so Keep it after all can commit the folder. The designer's own lines stay. */
function unignoreMockup(folder: string): void {
  const path = ownIgnoreFile(folder);
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  const own = text.replaceAll(IGNORE_ALL, "");
  if (own === text) return;
  if (own === "") rmSync(path);
  else writeFileSync(path, own);
}

/** How many of a mockup folder's files the page lists. */
const MOCKUP_FILES = 200;

/**
 * A mockup folder's files, relative to it, sorted and cut at MOCKUP_FILES. Dot entries are skipped, and symlinks are
 * neither listed nor followed. [] when the folder is missing.
 */
export function listMockupFiles(folder: string): string[] {
  const files: string[] = [];
  const walk = (dir: string, prefix: string) => {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (name.startsWith(".") || files.length >= 10_000) continue;
      const path = join(dir, name);
      let stat;
      try {
        stat = lstatSync(path);
      } catch {
        continue;
      }
      if (stat.isDirectory()) walk(path, `${prefix}${name}/`);
      else if (stat.isFile()) files.push(`${prefix}${name}`);
    }
  };
  walk(folder, "");
  return files.sort().slice(0, MOCKUP_FILES);
}

/**
 * A kept Claude Design mockup's README.md: the card's title and its link, or the link line added to a README that's
 * already there, unless the link is already in it.
 */
function writeMockupReadme(folder: string, title: string, url: string): void {
  const line = `The mockup for this card, made in Claude Design: ${url}`;
  const path = join(folder, "README.md");
  mkdirSync(folder, { recursive: true });
  if (!existsSync(path)) {
    writeFileSync(path, `# ${title}\n\n${line}\n\nAny files exported from it sit beside this README.\n`);
    return;
  }
  const text = readFileSync(path, "utf8");
  if (text.includes(url)) return;
  appendFileSync(path, `${text.endsWith("\n") || text === "" ? "" : "\n"}\n${line}\n`);
}

/**
 * A card as the page's tiles see it. `limit` is the limit the hive holds for, which names a `limit` wait; without one, a
 * limit wait reads as the usage limit with no reset. `visited` is the lanes the card has a recorded visit to, which
 * `skippedLanes` needs only for a lane the route leaves out: a Check the spec keeper entered alone is a past lane on
 * the tile's track, as on the card page's.
 */
export function cardSummary(
  c: CardRow, queuePlace: number | null, limit: { type: string; resetsAt: string | null } | null = null,
  links: WaitLink[] | null = null, visited: readonly Lane[] = [], parkCount = 0, landedAt: string | null = null,
  stopped = false,
): CardSummary {
  // Paused wins over working, working over stopped, and stopped over needs you. The caller reads `stopped` only for a
  // stored needs you (docs/specs/2026-12-16-way-out-for-stopped-cards.md, The stopped state).
  const state = c.paused ? "paused" : stopped && c.state === "needs-you" ? "stopped" : c.state;
  return {
    parkCount,
    // Only a card in Done carries when it got there (docs/changelog/2026-12-06-done-shows-the-latest-landed-card.md).
    ...(c.lane === "done" ? { landedAt } : {}),
    // Only a card in Mockup carries its mockup, for the tile's link (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md).
    ...(c.lane === "mockup" ? { mockup: c.mockup ? { folder: c.mockup.folder, current: c.mockup.current } : null } : {}),
    id: c.id, projectId: c.projectId, title: c.title, lane: c.lane, state, moveError: c.moveError,
    queuePlace, waiting: pageWaiting(c.waiting, limit), turnStatus: c.turnStatus, waitsFor: links ?? [], size: c.size, route: c.route,
    skipped: skippedLanes({ lane: c.lane, mockup: c.mockup, route: c.route, visited, dropped: c.dropped }),
    dropped: c.dropped,
    pauseBeforePlanner: c.pauseBeforePlanner,
    // The page's paused state (docs/specs/2026-12-04-pause-a-card.md): always sent, so Resume clears it on the page.
    paused: c.paused
      ? {
          since: c.paused.since, stopped: c.paused.stopped, leftQueue: c.paused.leftQueue,
          ...(c.paused.signoff ? { signoff: true } : {}),
        }
      : null,
    // Steps outside the repo (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md): the one Run the step
    // acts on in Try it and Ship, and whether the card's commit is on main.
    owed: c.lane === "tryit" || c.lane === "ship"
      ? owedOf(c.result, c.stepRuns, routeSkip(c.route).includes("check"), c.landed !== null)
      : null,
    onMain: c.landed !== null,
  };
}

/**
 * The ways out of a severe verdict, one sentence each, at the end of its line in Build and Check
 * (docs/specs/2026-12-16-way-out-for-stopped-cards.md, The keeper's way out).
 */
const WAYS_OUT =
  "Back to Spec revises the spec. Back to Refine reopens the brief. Narrow the scope cuts what you name. Drop ends the card.";

/** The lane action for each way out the spec keeper can recommend. */
const WAY_OUT_ACTION = {
  spec: "back-to-spec", refine: "back-to-refine", narrow: "narrow", drop: "drop",
} as const satisfies Record<WayOut, ErrorAction>;

/** The lanes a card can read as stopped in: Refine through Ship. */
const STOPPED_LANES: readonly Lane[] = ["refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship"];

/**
 * A card that holds a turn until the hive restarts shows "Waits for the restart", over any other wait
 * (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, No new turn starts).
 */
export function withHeld(summary: CardSummary, holds: boolean): CardSummary {
  return holds ? { ...summary, waiting: { kind: "restart" } } : summary;
}

/** What the page shows of a card's wait: an `api` wait whose retried turn runs shows as an ordinary running turn. */
export function pageWaiting(wait: CardWait | null, limit: { type: string; resetsAt: string | null } | null): CardWaiting {
  if (!wait) return null;
  if (wait.kind === "limit") return { kind: "limit", name: limitWords(limit?.type), resetsAt: limit?.resetsAt ?? null };
  if (wait.running) return null;
  return { kind: "api", attempt: wait.attempt, of: wait.attempt > API_RETRY_MS.length ? null : 3, at: wait.at };
}

/**
 * Each queued card's place in its project's Land on main queue: 1 plus the number of the project's queued cards with a
 * lower ticket (docs/specs/2026-11-29-queue-land-on-main.md). Worked out from the tickets every time, so it can't go stale.
 */
export function queuePlaces(cards: CardRow[]): Map<string, number> {
  const places = new Map<string, number>();
  for (const card of cards) {
    if (card.queueTicket === null) continue;
    const ahead = cards.filter((c) => c.projectId === card.projectId && c.queueTicket !== null && c.queueTicket < card.queueTicket!);
    places.set(card.id, ahead.length + 1);
  }
  return places;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What landing's checks found: the card may land, or why it may not. */
type LandingCheck =
  | { kind: "ok"; origin: boolean }
  | { kind: "uncommitted" }
  | { kind: "unpushed"; unpushed: number }
  | { kind: "checkout" };

/** A failed check at the press: a 409 in today's words. */
function pressRefusal(check: Exclude<LandingCheck, { kind: "ok" }>, button: "Land on main" | "Accept & land on main"): string {
  if (check.kind === "uncommitted") {
    return button === "Land on main"
      ? "The card's worktree has uncommitted work that wouldn't land. Discard it, or send the card back."
      : UNCOMMITTED_IN_TRY_IT;
  }
  if (check.kind === "unpushed") {
    return `Your local main has ${count(check.unpushed, "commit", "commits")} that ${check.unpushed === 1 ? "isn't" : "aren't"} ` +
      `on origin. Push them first, then press ${button}.`;
  }
  return "Your checkout has main checked out with uncommitted changes, and without a remote main can only move through " +
    `it. Commit or stash them, then press ${button} again.`;
}

/** A failed check when the card's turn came: its error line in Ship, with Retry. */
function turnRefusal(check: Exclude<LandingCheck, { kind: "ok" }>): string {
  if (check.kind === "uncommitted") {
    return "Landing didn't start: the card's worktree has uncommitted work that wouldn't land. Discard it, or send the card back.";
  }
  if (check.kind === "unpushed") {
    return `Landing didn't start: your local main has ${count(check.unpushed, "commit", "commits")} that ` +
      `${check.unpushed === 1 ? "isn't" : "aren't"} on origin. Push them first, then press Retry.`;
  }
  return "Landing didn't start: your checkout has main checked out with uncommitted changes, and without a remote main " +
    "can only move through it. Commit or stash them, then press Retry.";
}

/** A run's failure lines under a label, or nothing when no line named a failure. */
const failedLines = (label: string, failures: string[]) => (failures.length ? [`${label}\n${failures.join("\n")}`] : []);

/** A time a test runner prints beside a test or a file, such as `1234ms`, `12 ms` or `0.50s`. */
const RUN_TIME = /\b\d+(?:\.\d+)?\s?m?s\b/g;

/** Two runs named the same failures, whatever their order and the times printed beside them. */
function sameFailures(a: string[], b: string[]): boolean {
  const key = (lines: string[]) => lines.map((line) => line.replace(RUN_TIME, "")).sort().join("\n");
  return key(a) === key(b);
}

/** The test files that failed in both runs, compared as printed, in the first run's order. */
function filesInBoth(first: FailedRun, second: FailedRun): string[] {
  return first.files.filter((file) => second.files.includes(file));
}

/**
 * Whether a failed second run still lands: it exited by itself, both runs named a test file, and no file failed in
 * both, so every test file that failed passed in the other run on the same squash
 * (docs/specs/2026-12-06-ship-s-test-run-stops-failing-on-flaky-t.md, Ship's second run).
 */
function noFileFailedTwice(first: FailedRun, second: FailedRun): boolean {
  return second.code !== null && first.files.length > 0 && second.files.length > 0
    && filesInBoth(first, second).length === 0;
}

/**
 * Ship's error line when the tests failed on the squash: the run's failures, then its output from just before the first
 * one and its last lines (`failureExcerpt`). After a second run it also names the first run's failures when they differ,
 * and the test files that failed in both runs. With no failure named, it's the reason and the output alone.
 */
function testsFailed(run: FailedRun, first: FailedRun | null): string {
  const shown = failureExcerpt(run.output).join("\n");
  const firstDiffers = first !== null && !sameFailures(first.failures, run.failures);
  const both = first !== null && run.code !== null ? filesInBoth(first, run) : [];
  return [
    `The tests failed on the squash. ${run.reason}`,
    ...failedLines("Failed:", run.failures),
    ...(firstDiffers ? failedLines("Failed in the first run:", first.failures) : []),
    ...(both.length ? [`Failed in both runs: ${both.join(", ")}`] : []),
    ...(shown ? [shown] : []),
  ].join("\n\n");
}

/** Ship's note when the tests failed and then passed on the same squash: the first run's failures stay in its history. */
function passedOnSecondRun(first: FailedRun): string {
  const lead = "The tests passed on the second run, so a test may be flaky.";
  return [lead, ...failedLines("Failed in the first run:", first.failures)].join("\n\n");
}

/** Ship's note when both runs failed, but on different test files: each run's failures stay in its history. */
function failedInOtherFiles(first: FailedRun, second: FailedRun): string {
  const lead = "The tests failed in both runs, but every test file that failed passed in the other run, " +
    "so a test may be flaky.";
  return [
    lead,
    ...failedLines("Failed in the first run:", first.failures),
    ...failedLines("Failed in the second run:", second.failures),
  ].join("\n\n");
}

/** git's reason as a sentence, so the hive's next sentence doesn't run on from it. */
const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/** A step's run before it ran: what Run the step and Mark it done start from when the developer prepared nothing. */
function blankRun(at: string): StepRun {
  return { state: null, prepared: null, ran: null, link: null, found: [], readBy: null, reason: null, at, base: null };
}

/** A run with its Check fail count cleared: after an `ok` read-back, or your answer to its question. */
function withoutFails(run: StepRun): StepRun {
  const { checkFails: _cleared, ...rest } = run;
  return rest;
}

/** The steps, in the spec's order, whose done run's line isn't in the repo yet: owed or failed. */
function recordsOwed(card: CardRow): string[] {
  return (card.result?.steps ?? []).flatMap((step) => {
    const state = card.stepRuns[step.key]?.record?.state;
    return state === "owed" || state === "failed" ? [step.key] : [];
  });
}

/** How many done runs' lines aren't in the repo yet: a landed card stays in Ship until none is. */
const linesOwed = (card: CardRow): number => recordsOwed(card).length;

/**
 * Whether a chat line is the seeder's own Retry line for a run that didn't finish: written once the run ended, and
 * opening with the seed's reason, as every such line `endSeeder` and the restart write does. A failed Send back pick's
 * line, which also offers Retry, never does.
 */
export function isSeederLine(seed: SeedRun | null, line: ChatItem | null): boolean {
  return !!seed && seed.state === "didnt-finish" && !!seed.reason && !!seed.endedAt && line?.kind === "error" &&
    line.at >= seed.endedAt && line.message.startsWith(seed.reason);
}

export function toQuestions(raw: unknown): Question[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((q: any) => ({
    question: String(q?.question ?? ""),
    header: String(q?.header ?? ""),
    options: Array.isArray(q?.options)
      ? q.options.map((o: any) => ({ label: String(o?.label ?? ""), description: String(o?.description ?? "") }))
      : [],
    multiSelect: !!q?.multiSelect,
  }));
}

function isAnswers(body: AnswerBody): body is { answers: Record<string, string>; signoff?: boolean } {
  if (isChat(body)) return false;
  const answers = (body as { answers?: unknown }).answers;
  return typeof answers === "object" && answers !== null && !Array.isArray(answers)
    && Object.values(answers).every((v) => typeof v === "string");
}

/** Chat about this: the body carries a `chat` key, whatever else it holds. Hive.answer checks it's a real message. */
function isChat(body: AnswerBody): body is { chat: string } {
  return typeof body === "object" && body !== null && "chat" in body;
}

export function summarizeAnswers(answers: Record<string, string>): string {
  return Object.values(answers).join("\n");
}

/**
 * Your words for a question's tool result, which can only be text: each image is left for the message that follows,
 * "(with 2 images, in my next message)" (docs/changelog/2026-12-23-pasted-images.md).
 */
export function imagesLater(text: string): string {
  const { words, ids } = splitImages(text);
  if (ids.length === 0) return text;
  const note = `(with ${ids.length === 1 ? "an image" : `${ids.length} images`}, in my next message)`;
  return words ? `${words} ${note}` : note;
}

/** Every answer with its images left for the message that follows. */
export function answersWithImagesLater(answers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(answers).map(([q, a]) => [q, imagesLater(a)]));
}

/**
 * The message that brings an answer's images, or Chat about this's, to the turn that asked, right after its result:
 * "The images with my answer to “…”:" and their markers, each image once. Null when the words hold none; options
 * alone never do.
 */
export function imagesFollowUp(
  questions: readonly Question[], reply: { answers: Record<string, string> } | { chat: string },
): string | null {
  const sent = new Set<string>();
  const parts: string[] = [];
  const add = (head: string, text: string) => {
    const ids = splitImages(text).ids.filter((id) => !sent.has(id));
    if (ids.length === 0) return;
    ids.forEach((id) => sent.add(id));
    parts.push(`${head}\n${ids.map(imageMarker).join("\n")}`);
  };
  if ("chat" in reply) add(`The images with my message about “${questions[0]?.question ?? "your question"}”:`, reply.chat);
  else for (const [question, answer] of Object.entries(reply.answers)) add(`The images with my answer to “${question}”:`, answer);
  return parts.length ? parts.join("\n\n") : null;
}

/**
 * What a session is told when you chat about its question (docs/specs/2026-11-29-chat-about-this.md, and
 * docs/specs/2026-11-30-chat-about-this-works-like-claude-code-s.md for `talk`). `talk` where it can wait for your reply
 * in the chat (Refine, Mockup, Spec, project chats): it replies to your words in plain words, ends its turn and waits
 * for you, and asks again, reformulated, once the talk has settled things. `ask-again` where you can't answer its text
 * and often see only its next question (Plan, Build, Check, an amendment's own turn).
 */
export type ChatWording = "talk" | "ask-again";

/**
 * What a card's talk lane adds to Chat about this's talk text: its session says it waits, so Home shows it
 * (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md, The role files). Project chats have no set_status, and
 * share chatResult, so it isn't part of it. Reaches sessions started before their role file said so, and puts the reply
 * after set_status, since text before a tool call can reach the chat only as the API's summary
 * (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Narration).
 */
export function sayWaiting(wording: ChatWording): string {
  return wording === "talk"
    ? " Your reply comes last in the turn, after every tool call: what you write before a tool call can reach them " +
      "only as a short summary. So once you've done what their words settle, call set_status with waiting and, in " +
      "waitingFor, what you're waiting for, and then write your reply."
    : "";
}

/**
 * The deny message a chatted-about question returns to the session: your words and what to do with them. The talk
 * wording follows Claude Code's own: no "Questions asked:" list, since the result follows the tool call that holds them.
 */
export function chatResult(text: string, wording: ChatWording): string {
  if (wording === "talk") {
    return "The person wants to clarify these questions, so they didn't answer them. This means they may have " +
      `additional information, context or questions for you. They wrote:\n\n${text}\n\n` +
      "Take their response into account. Start by replying to what they wrote, in plain words in your reply. " +
      "Answering them in prose is right here: your instructions to ask questions only with AskUserQuestion are about " +
      "asking, and they read your reply in the chat. You may act on anything their words settle. Then end your turn " +
      "and wait for them to write back. Don't use AskUserQuestion in this turn. The talk can go on for as many " +
      "messages as they like. Once it has settled things, reformulate the questions if appropriate and ask again " +
      "with AskUserQuestion, leaving out what is already decided.";
  }
  const said = `The person didn't answer. They want to talk it over first, and wrote:\n\n${text}\n\n`;
  return said + "They can't answer your text here, and they often see only your next question, on Home. So ask " +
    "again with AskUserQuestion and put your reply to what they wrote into the question itself, in its text or its " +
    "options' descriptions, with options that fit what you've learned. Or carry on if their message settles it. " +
    "Don't end your turn to wait for them.";
}

/**
 * The deny message for Chat about this's press, before you've written a word: the session says it's listening, ends its
 * turn, and asks again only once the talk has settled things. A project chat gets it as it is; a card's talk lane adds
 * `sayListening`.
 */
export function talkResult(): string {
  return "The person chose to talk these questions over, so they didn't answer them. They'll write in the chat. Write " +
    "one short line that says you're listening, and end your turn to wait for them. Prose is right here: your " +
    "instructions to ask questions only with AskUserQuestion are about asking. Don't use AskUserQuestion until the talk " +
    "has settled things. Then reformulate the questions if appropriate and ask again with AskUserQuestion, leaving out " +
    "what is already decided.";
}

/** What a card's talk lane adds to `talkResult`, as `sayWaiting` does to the talk wording. */
export function sayListening(): string {
  return " Before that line, call set_status with waiting and, in waitingFor, what you want to talk over: the line " +
    "comes last in the turn, since what you write before a tool call can reach them only as a short summary.";
}

/** Your words about a question whose turn is gone: sent as a new turn with the question and options it asked. */
export function chatAsMessage(questions: Question[], text: string, wording: ChatWording): string {
  const parts = questions.map((q) => `${q.question}\n${q.options.map((o) => `- ${o.label}`).join("\n")}`);
  return `Earlier you asked this, but your turn ended before the person answered, and they haven't answered yet:\n\n` +
    `${parts.join("\n\n")}\n\n${chatResult(text, wording)}`;
}

/** The chat's note for a question you chatted about, so the history keeps what was asked and that it wasn't answered. */
export function chatNote(questions: Question[]): string {
  return ["Not answered, to talk it over:", ...questions.map((q) => q.question)].join("\n");
}

/** An answer whose turn is gone, sent as a new turn with the question and options it asked (spec: Questions). */
export function answerAsMessage(questions: Question[], answers: Record<string, string>): string {
  const parts = questions.map((q) => {
    const options = q.options.map((o) => `- ${o.label}`).join("\n");
    return `${q.question}\n${options}\nMy answer: ${answers[q.question] ?? "(no answer)"}`;
  });
  return `Earlier you asked me this, but your turn ended before I answered:\n\n${parts.join("\n\n")}`;
}
