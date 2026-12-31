// SQLite through better-sqlite3. This slice creates only the tables it uses (spec: Data).
import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { titleFromIdea } from "./titleFromIdea";
import { isProjectColor, isProjectIcon, nextProjectColor, nextProjectIcon } from "./projectColor";
import type {
  Brief, Bug, BuildReport, CardDropInfo, CardState, ChatItem, ChecklistItem, CheckRound, CheckRun, Decision, IssueAnswer, IssueJudgment,
  IssueStatus, IdeaDraft, Landed, MockupPick, MockupRef, SeedRun, SetupReport, TesterRound, ErrorAction, Lane, PendingItem, Plan, ProjectColor, ProjectIcon,
  ProjectSummary, SendBackPoint,
  SpecIssue, TickMark, TurnStatus, PhoneApp, PhoneNotifyPatch, PhonePermission, CardSizeInfo, CardRoute, CardResult,
  StepRun,
} from "@hive/shared";
import { wayOnLine } from "@hive/shared";
import type { TurnUsage } from "../sessions/types";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL UNIQUE,
  trust_warning INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  title TEXT NOT NULL,
  idea_text TEXT NOT NULL,
  lane TEXT NOT NULL,
  state TEXT NOT NULL,
  branch TEXT,
  worktree_path TEXT,
  brief TEXT,
  move_error TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id),
  lane TEXT NOT NULL,
  role TEXT NOT NULL,
  kind TEXT NOT NULL,
  started_at TEXT NOT NULL,
  turn_running INTEGER NOT NULL DEFAULT 0,
  exists_yet INTEGER NOT NULL DEFAULT 0,
  last_message TEXT
);
CREATE TABLE IF NOT EXISTS pending_items (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id),
  session_id TEXT NOT NULL REFERENCES sessions(id),
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  answer TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id),
  at TEXT NOT NULL,
  type TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_card ON events(card_id, at);
CREATE TABLE IF NOT EXISTS issues (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id),
  found_in TEXT NOT NULL,
  spec_section TEXT NOT NULL,
  problem TEXT NOT NULL,
  guess TEXT NOT NULL,
  verdict TEXT,
  level TEXT,
  reason TEXT,
  flips INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS amendments (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id),
  n INTEGER NOT NULL,
  words TEXT NOT NULL,
  points TEXT NOT NULL,
  base TEXT NOT NULL,
  step TEXT NOT NULL,
  taken_over INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  review INTEGER,
  reason TEXT,
  skipped_hash TEXT,
  signed_off TEXT,
  reviewed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS decisions (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id),
  lane TEXT NOT NULL,
  what TEXT NOT NULL,
  alternative TEXT NOT NULL,
  session_id TEXT,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  title TEXT NOT NULL,
  session_id TEXT NOT NULL,
  exists_yet INTEGER NOT NULL DEFAULT 0,
  turn_running INTEGER NOT NULL DEFAULT 0,
  last_message TEXT,
  pending TEXT,
  draft TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chat_events (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL REFERENCES chats(id),
  at TEXT NOT NULL,
  type TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_events_chat ON chat_events(chat_id, at);
CREATE TABLE IF NOT EXISTS turns (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  n INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  origin TEXT NOT NULL,
  label TEXT,
  outcome TEXT
);
CREATE INDEX IF NOT EXISTS turns_session ON turns(session_id, n);
CREATE TABLE IF NOT EXISTS lane_visits (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id),
  lane TEXT NOT NULL,
  n INTEGER NOT NULL,
  entered_at TEXT NOT NULL,
  left_at TEXT,
  amendment_id TEXT,
  outcome TEXT
);
CREATE INDEX IF NOT EXISTS lane_visits_card ON lane_visits(card_id, entered_at);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS phones (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  mockup_key TEXT NOT NULL UNIQUE,
  paired_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  push TEXT,
  notify TEXT,
  app TEXT,
  permission TEXT,
  push_error TEXT
);
CREATE TABLE IF NOT EXISTS held_turns (
  id TEXT PRIMARY KEY,
  card_id TEXT REFERENCES cards(id) ON DELETE CASCADE,
  chat_id TEXT REFERENCES chats(id) ON DELETE CASCADE,
  session_id TEXT,
  what TEXT NOT NULL,
  message TEXT NOT NULL,
  origin TEXT NOT NULL,
  background INTEGER NOT NULL DEFAULT 0,
  since TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS needs_you_spans (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id),
  visit_id TEXT,
  from_at TEXT NOT NULL,
  to_at TEXT
);
CREATE INDEX IF NOT EXISTS needs_you_spans_card ON needs_you_spans(card_id, from_at);
CREATE TABLE IF NOT EXISTS paused_spans (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id),
  visit_id TEXT,
  from_at TEXT NOT NULL,
  to_at TEXT
);
CREATE INDEX IF NOT EXISTS paused_spans_card ON paused_spans(card_id, from_at);
CREATE TABLE IF NOT EXISTS usage_messages (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  session TEXT,
  cwd TEXT,
  project TEXT NOT NULL,
  model TEXT NOT NULL,
  input INTEGER NOT NULL,
  cache_write INTEGER NOT NULL,
  cache_write_1h INTEGER NOT NULL,
  cache_read INTEGER NOT NULL,
  output INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_messages_at ON usage_messages(at);
CREATE TABLE IF NOT EXISTS usage_files (
  path TEXT PRIMARY KEY,
  size INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS images (
  id TEXT PRIMARY KEY,
  owner_kind TEXT,
  owner_id TEXT,
  media_type TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS images_owner ON images(owner_kind, owner_id);
`;

/** Columns added after the first slice; added to an existing database on open. */
const ADDED_COLUMNS: { table: string; column: string; type: string }[] = [
  // The board order of the projects (upstream 5f34c53, docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md).
  { table: "projects", column: "position", type: "INTEGER" },
  { table: "cards", column: "idea_title", type: "TEXT" },
  { table: "cards", column: "spec_path", type: "TEXT" },
  { table: "cards", column: "reviewed_spec_hash", type: "TEXT" },
  { table: "cards", column: "review_applying", type: "INTEGER NOT NULL DEFAULT 0" },
  { table: "cards", column: "plan", type: "TEXT" },
  { table: "cards", column: "build", type: "TEXT" },
  { table: "cards", column: "check_round", type: "TEXT" },
  { table: "cards", column: "setup", type: "TEXT" },
  { table: "cards", column: "port", type: "INTEGER" },
  { table: "cards", column: "feedback", type: "TEXT" },
  { table: "cards", column: "app_stopped", type: "INTEGER NOT NULL DEFAULT 0" },
  { table: "cards", column: "landing", type: "TEXT" },
  { table: "cards", column: "landed", type: "TEXT" },
  { table: "cards", column: "ship_after_check", type: "INTEGER NOT NULL DEFAULT 0" },
  { table: "cards", column: "waiting_since", type: "TEXT" },
  { table: "cards", column: "checklist", type: "TEXT" },
  { table: "cards", column: "judging", type: "TEXT" },
  { table: "cards", column: "keeper_fixes", type: "TEXT" },
  { table: "cards", column: "keeper_rounds", type: "INTEGER NOT NULL DEFAULT 0" },
  { table: "cards", column: "block_judged", type: "INTEGER NOT NULL DEFAULT 0" },
  { table: "cards", column: "mockup", type: "TEXT" },
  { table: "cards", column: "send_back", type: "TEXT" },
  { table: "cards", column: "amendment", type: "TEXT" },
  { table: "cards", column: "signoff_after_review", type: "INTEGER NOT NULL DEFAULT 0" },
  { table: "cards", column: "signoff_after_answers", type: "INTEGER NOT NULL DEFAULT 0" },
  // No foreign key: deleting the chat sets it to null, and the card keeps its copy of the chat.
  { table: "cards", column: "chat_id", type: "TEXT" },
  { table: "cards", column: "queue_ticket", type: "INTEGER" },
  // The card's ticket in the hive's one setup queue, while its setup waits its turn
  // (docs/specs/2026-12-18-worktree-setups-take-turns.md).
  { table: "cards", column: "setup_ticket", type: "INTEGER" },
  // The run-once waits or runs, so a hive restart runs it again; and the How to verify ticks of this Try it visit
  // (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md).
  { table: "cards", column: "once_active", type: "INTEGER NOT NULL DEFAULT 0" },
  { table: "cards", column: "tryit_ticks", type: "TEXT" },
  // The card waits for Claude's API, as JSON (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md).
  { table: "cards", column: "waiting", type: "TEXT" },
  // What the talk lane's session said as its turn ended, as JSON (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md).
  { table: "cards", column: "turn_status", type: "TEXT" },
  // The one card an idea waited for, before `waits`. Read only to fill `waits`, and written no more: it stays so that a
  // version the hive goes back to, after an update that failed, still finds its links.
  { table: "cards", column: "waits_for", type: "TEXT" },
  // The cards an idea waits for, as a JSON list of ids (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md).
  // No foreign key, like chat_id: a card deleted from Done stays in its ideas' lists, and a missing card means one that
  // landed. NULL is a row `waits_for` still has to fill.
  { table: "cards", column: "waits", type: "TEXT" },
  // The card's size and recommended route, as JSON (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md).
  { table: "cards", column: "size", type: "TEXT" },
  { table: "cards", column: "route", type: "TEXT" },
  // The card is paused, as JSON (docs/specs/2026-12-04-pause-a-card.md).
  { table: "cards", column: "paused", type: "TEXT" },
  // The Check round under way, as JSON (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
  { table: "cards", column: "check_run", type: "TEXT" },
  // The seeder's run for this start, as JSON (docs/specs/2026-12-03-test-data-for-try-it.md). Park clears it, so a new
  // start seeds afresh.
  { table: "cards", column: "seed", type: "TEXT" },
  // The small bugs that went to the developer with the card's current trip to Build, as JSON
  // (docs/changelog/2026-12-05-check-tester-test-data-and-park.md). Written at every entry to Build.
  { table: "cards", column: "small_bugs_sent", type: "TEXT" },
  // The branch's commit at a landing's conflict in docs only (docs/changelog/2026-12-23-a-docs-conflict-skips-check.md).
  { table: "cards", column: "docs_conflict", type: "TEXT" },
  // The card is in the bin, as JSON (`BinnedStamp`). Readers leave a stamped card out unless they ask for it
  // (docs/changelog/2026-12-24-deleted-cards-go-to-a-bin.md).
  { table: "cards", column: "binned", type: "TEXT" },
  // When the card was last parked (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md): every row of the card at or
  // before it belongs to an earlier start, and the per-card reads that serve the card page and the roles cut it off.
  { table: "cards", column: "parked_at", type: "TEXT" },
  // Pause before the planner: the next sign-off pauses the card (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md).
  { table: "cards", column: "pause_before_planner", type: "INTEGER NOT NULL DEFAULT 0" },
  // You pressed Land on main, or Retry, for this landing; 0 for a project that lands by itself
  // (docs/changelog/2026-12-23-a-landing-names-changed-instructions.md).
  { table: "cards", column: "land_pressed", type: "INTEGER NOT NULL DEFAULT 0" },
  // The spec's `## The result` as stored at sign-off, and each step's run by the step's key, as JSON
  // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
  { table: "cards", column: "result", type: "TEXT" },
  { table: "cards", column: "step_runs", type: "TEXT" },
  // A Dropped card: when, from which lane, and when the sweep deleted its branches, as JSON; null for any other card
  // (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Stored data).
  { table: "cards", column: "dropped", type: "TEXT" },
  // The blind reviewer's retelling of the spec, with the hash of the text it read, as JSON (`CardRetelling`)
  // (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md).
  { table: "cards", column: "retelling", type: "TEXT" },
  { table: "issues", column: "status", type: "TEXT NOT NULL DEFAULT 'open'" },
  { table: "issues", column: "recommendation", type: "TEXT" },
  { table: "issues", column: "repeats", type: "TEXT" },
  { table: "issues", column: "answer", type: "TEXT" },
  // The keeper's plain words for you, as JSON (docs/specs/2026-11-29-readable-spec-keeper-questions.md); null before them.
  { table: "issues", column: "plain", type: "TEXT" },
  { table: "projects", column: "color", type: "TEXT" },
  { table: "projects", column: "icon", type: "TEXT" },
  // The folder the session's first turn ran in, where Claude Code files its transcript; backfilled on arrival.
  { table: "sessions", column: "cwd", type: "TEXT" },
  // The round or review a session belongs to: "round 2", "review 1" (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md).
  { table: "sessions", column: "label", type: "TEXT" },
  // Its cards notify you on macOS (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md): on unless switched off.
  { table: "projects", column: "notify", type: "INTEGER NOT NULL DEFAULT 1" },
  // Its cards land without your press (docs/changelog/2026-12-23-a-project-can-land-by-itself.md): off unless switched on.
  { table: "projects", column: "land_by_itself", type: "INTEGER NOT NULL DEFAULT 0" },
  // The lane visit open when the turn started, and what it used, as JSON; null when not recorded
  // (docs/specs/2026-11-29-tokens-page-per-card-tokens-agents-and-d.md, What the hive stores).
  { table: "turns", column: "visit_id", type: "TEXT" },
  { table: "turns", column: "usage", type: "TEXT" },
  // A phone's push subscription and switches as JSON, what it last reported, and why its last push was refused
  // (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The phone's row and routes).
  { table: "phones", column: "push", type: "TEXT" },
  { table: "phones", column: "notify", type: "TEXT" },
  { table: "phones", column: "app", type: "TEXT" },
  { table: "phones", column: "permission", type: "TEXT" },
  { table: "phones", column: "push_error", type: "TEXT" },
  // A talk, setup or chat turn that hit the plan's usage limit runs again by itself once the limit lifts: the ISO time
  // of the hit, or null (upstream a2f807b, docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md).
  { table: "sessions", column: "retry_on_lift", type: "TEXT" },
  // Messages that wait for that retry's turn to end, as a JSON list: a command, and what was typed after one, are never
  // joined to the message that runs again (docs/changelog/2026-12-24-pieces-that-met.md).
  { table: "sessions", column: "after_retry", type: "TEXT" },
  { table: "chats", column: "after_retry", type: "TEXT" },
  { table: "sessions", column: "last_origin", type: "TEXT" },
  // What the session reads at the top of its next turn, once the card came back a lane to it before sign-off
  // (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md).
  { table: "sessions", column: "back_note", type: "TEXT" },
  { table: "chats", column: "retry_on_lift", type: "TEXT" },
  // When the chat's last reply ended, and when you last had the chat in view: a reply after the read is unread
  // (docs/changelog/2026-12-12-project-chat-unread-replies.md).
  { table: "chats", column: "replied_at", type: "TEXT" },
  { table: "chats", column: "read_at", type: "TEXT" },
  // When the chat's open question was asked, null with none (docs/changelog/2026-12-23-waiting-chats-on-home.md).
  { table: "chats", column: "pending_since", type: "TEXT" },
  // The card's lane when the item opened, read from the card's row by insertPending; a lane change closes the open items
  // asked in the lane left (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md). Backfilled on arrival.
  { table: "pending_items", column: "lane", type: "TEXT" },
];

/** The worktree setup's role name. */
export const SETUP_ROLE = "setup";

/**
 * The lanes a setup's pending retry lives on in: a lane change to any other drops it, since the developer goes ahead on
 * the failed setup there, and two sessions mustn't install into one worktree at once.
 */
export const SETUP_RETRY_LANES: readonly Lane[] = ["refine", "mockup", "spec", "plan", "tryit"];

/**
 * The spec keeper's turn under way, kept until it succeeds so Retry and a restart can tell what it was judging
 * (docs/specs/2026-11-28-spec-keeper.md, The batch). `answers` changes the spec after your answers; the others judge.
 */
export interface KeeperJudging {
  /** `send-back` reads your Try it feedback and picks its lane (docs/specs/2026-11-28-try-it-send-back.md). */
  kind: "batch" | "as-built" | "blocking" | "answers" | "send-back";
  /** The issues the turn is about. */
  issueIds: string[];
}

/**
 * A card that waits for Claude's API (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md, The wait). The card
 * stays `working` while it waits.
 *
 * - `limit`: the plan's usage limit stopped its turn (`started`), or held it back before it ran (`started` false). It
 *   carries on when the limit hold lifts. `what` says how: the same session's turn, the blind review, or the landing.
 * - `api`: a passing API failure, tried again at `at`, `attempt` of 3. `running` while the retried turn runs; the count
 *   and the first failure's time stay until a turn ends without one.
 */
/**
 * A paused card (docs/specs/2026-12-04-pause-a-card.md): since when, the turn Resume runs again, in the limit wait's
 * shape (null when none: nothing ran, or the turn waited on a question, which your answer after Resume restarts), the
 * role whose turn Pause stopped, in words, and whether Pause took the card out of the Land on main queue.
 */
export interface CardPause {
  since: string;
  turn: { what: "turn" | "review"; sessionId: string | null; started: boolean } | null;
  stopped: string | null;
  leftQueue: boolean;
  /**
   * A sign-off paused the card, with Pause before the planner on: nothing started, and Resume starts the lane's role.
   * Missing reads as false, so stored pauses stay valid (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md).
   */
  signoff?: boolean;
  /**
   * The setup Build waited for ended while the card was paused: Resume starts the developer
   * (docs/changelog/2026-12-23-a-paused-build-stays-still.md). Missing reads as false.
   */
  developerStarts?: boolean;
}

/**
 * A card in the bin (docs/changelog/2026-12-24-deleted-cards-go-to-a-bin.md): since when, the card it went with (null for
 * the card you deleted, that card's id for each idea that went with it), whether Delete paused it with work to carry on,
 * and the ideas of other projects that lost their wait for it, which Restore gives back.
 */
export interface BinnedStamp {
  at: string;
  with: string | null;
  staysPaused: boolean;
  freed: string[];
}

/** Readers of cards leave the bin's out unless `binned` is set: a reader that forgets it takes a binned card as deleted. */
export interface CardReadOptions {
  binned?: boolean;
}

export type CardWait =
  | { kind: "limit"; what: "turn" | "review" | "landing"; sessionId: string | null; started: boolean; since: string }
  | {
      kind: "api"; what: "turn" | "review"; sessionId: string; attempt: number; at: string; firstAt: string;
      cause: string; running: boolean;
    };

/**
 * Where an amendment is on its trip (docs/specs/2026-11-28-try-it-send-back.md): `amending` while the spec writer's
 * amendment turn runs or waits for Retry; `spec` once it has reported, while a review runs or you have taken over;
 * `plan` once it's signed off; `build` once its plan is done and the developer hasn't had it; `after` once it has.
 */
export type AmendmentStep = "amending" | "spec" | "plan" | "build" | "after";

/** A change to a signed-off spec from your Send back: one row per amendment, kept after it's closed for Try it's history. */
export interface AmendmentRow {
  id: string;
  cardId: string;
  n: number;
  /** Your Try it words. */
  words: string;
  points: SendBackPoint[];
  /** The branch's head when the amendment started: diffs of the spec "since the amendment started" are taken from it. */
  base: string;
  step: AmendmentStep;
  /** You wrote in the Spec chat while it was open: from then on Sign off is yours. */
  takenOver: boolean;
  summary: string | null;
  /** The spec writer's choice in its report; null until it reports. */
  review: boolean | null;
  reason: string | null;
  /** The spec's hash when the spec writer reported `review: false`: Sign off is open while the file matches it. */
  skippedHash: string | null;
  signedOff: "auto" | "you" | null;
  reviewed: boolean;
}

/** Issues going to the developer as code fixes, and the lane they come from; cleared on its next `done` report. */
export interface KeeperFixes {
  from: Lane;
  ids: string[];
}

/** A landing under way: stored before the push, so a hive restart can finish it or undo it. */
export interface Landing {
  base: string;
  commit: string;
  pushed: boolean;
}

/**
 * The card's mockup as stored (docs/specs/2026-11-28-mockup-lane-and-designer-role.md). The folder is stored, not
 * derived, so a landed card with no worktree still knows its path; `MockupInfo.files` is read from disk on each fetch.
 */
export interface MockupState {
  /** "docs/mockups/<card>", relative to the worktree. */
  folder: string;
  current: MockupRef | null;
  /** Your choice at Good; null while the card is in Mockup. */
  kept: boolean | null;
  /**
   * The version you picked with Pick a version, the others it deleted, and whether the designer heard of it
   * (docs/specs/2026-12-16-mockup-versions-to-compare-side-by-side.md). Missing reads as null: no migration.
   */
  picked?: MockupPick | null;
  /** The id of the picture taken at Good (preview/mockupShot.ts). Missing reads as none: no migration. */
  shot?: string | null;
}

/**
 * A project chat as stored (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md, Data). A chat has one
 * session for its whole life, so the session lives on its row.
 */
/** A phone's push subscription as stored: where its browser's push service takes messages, and the phone's keys. */
export interface PhonePush {
  endpoint: string;
  /** The phone's ECDH P-256 public key, the uncompressed point, base64url. */
  p256dh: string;
  /** Its 16-byte auth secret, base64url. */
  auth: string;
}

/**
 * A phone paired over Meshnet. The secret itself is never stored, only its SHA-256 in hex. The fields after
 * `lastSeenAt` are missing until set (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md): pairing
 * starts with none, and deleting the row deletes its subscription with it.
 */
export interface PhoneRow {
  id: string;
  name: string;
  secretHash: string;
  /** Grants reads of mockup files only, in the path: /api/m/<key>/cards/:id/mockup/… */
  mockupKey: string;
  pairedAt: string;
  lastSeenAt: string;
  /** The push subscription the phone handed over when it turned notifications on. */
  push?: PhonePush;
  /** Its switches as set on the phone: any subset, a missing key read as on. */
  notify?: PhoneNotifyPatch;
  /** What it last reported: a real app, a Chrome shortcut or a browser tab, and `Notification.permission`. */
  app?: PhoneApp;
  permission?: PhonePermission;
  /** Why the last push to it was refused; cleared by the next one that goes through. */
  pushError?: string;
}

export interface ChatRow {
  id: string;
  projectId: string;
  /** The first message's first sentence; fixed. */
  title: string;
  /** Chosen by the hive, so the first turn can be resumed. */
  sessionId: string;
  /** A first turn created the session, so later turns resume it. */
  existsYet: boolean;
  turnRunning: boolean;
  /** What the last turn was started with. */
  lastMessage: string | null;
  /** The ISO time a chat turn hit the plan's usage limit, while it waits to run again once the limit lifts; or null. */
  retryOnLift: string | null;
  /** Your messages that go after that turn, each as you sent it: a command, and whatever came after one. */
  afterRetry: string[];
  /** The open question, or null. */
  pending: PendingItem | null;
  /**
   * When the open question was asked (ISO time). Null with none, and for one asked before the hive kept it: `updatedAt`
   * stands in. Only `updateChat` writes it, with `pending`.
   */
  pendingSince: string | null;
  /** Make it an idea's draft while its form is open, or null. */
  draft: IdeaDraft | null;
  /** When the chat's last reply ended (ISO time), or null before its first. */
  repliedAt: string | null;
  /** When you last had the chat in view, or wrote or answered in it (ISO time), or null. */
  readAt: string | null;
  createdAt: string;
  /** Moves with every message; the list sorts on it, newest first. */
  updatedAt: string;
}

export interface ProjectRow {
  id: string;
  name: string;
  path: string;
  trustWarning: boolean;
  /** A palette key; every row has one once the database has opened. */
  color: ProjectColor;
  /** An icon id; every row has one once the database has opened. */
  icon: ProjectIcon;
  /** Its cards notify you on macOS when they need you. */
  notify: boolean;
  /** Its cards land on main without your press; missing reads as off. */
  landByItself?: boolean;
}

export interface CardRow {
  id: string;
  projectId: string;
  title: string;
  /** The idea's title as you typed it; `title` starts as this and the brief's title replaces it. */
  ideaTitle: string;
  ideaText: string;
  lane: Lane;
  /**
   * The stored state: never `paused`, which only `CardSummary` carries, built from `paused`, and never `stopped`, which
   * `cardSummary()` reads from the lane's newest chat line (docs/specs/2026-12-16-way-out-for-stopped-cards.md).
   */
  state: Exclude<CardState, "paused" | "stopped">;
  branch: string | null;
  worktreePath: string | null;
  brief: Brief | null;
  moveError: string | null;
  /** Relative to the worktree; set when the card enters Spec. */
  specPath: string | null;
  /** The hash of the text the last finished review produced; Sign off needs the file to match it. */
  reviewedSpecHash: string | null;
  /** A review's findings were sent to the spec writer and haven't been applied in full yet. */
  reviewApplying: boolean;
  /**
   * Review & sign off: the current review signs the card off by itself once it's fresh, if it asked you nothing.
   * Written at every review start; a question, a Stop or a failure clears it. A restart that cuts off the apply turn
   * keeps it; one that cuts off the review itself clears it once the cut-off line is written
   * (docs/specs/2026-11-29-review-sign-off.md).
   */
  signoffAfterReview: boolean;
  /**
   * Why the request is set: you answered the review's question with Send & sign off. Read only while
   * `signoffAfterReview` is set; every review start writes it false, so none of the request's other writes touch it
   * (docs/specs/2026-11-29-send-sign-off-on-the-review-s-questions.md).
   */
  signoffAfterAnswers: boolean;
  plan: Plan | null;
  /** The developer's last `done` report. */
  build: BuildReport | null;
  /** Check's last finished round since the last plan. */
  check: CheckRound | null;
  /** The worktree's setup, once one has started. */
  setup: SetupReport | null;
  /** The first of the card's ports, once it has them. */
  port: number | null;
  /** Your Try it feedback, while the developer works on it. */
  feedback: string | null;
  /** You stopped the card's app in Try it, so a hive restart or a finished setup leaves it stopped. */
  appStopped: boolean;
  /**
   * The setup's run-once waits or runs, so a hive restart runs it again. Cleared when it ends or is dropped while the
   * hive runs, and on every lane change; the hive's exit leaves it set.
   */
  onceActive: boolean;
  /** Your How to verify ticks, keyed by the bullet's one-line text. Emptied whenever the card moves into Try it. */
  ticks: Record<string, TickMark>;
  /** A landing under way (docs/specs/2026-11-27-ship-lane.md). */
  landing: Landing | null;
  /** Where the card landed. */
  landed: Landed | null;
  /** Ship sent the card back to Build: after Check it returns to Ship, not Try it. */
  shipAfterCheck: boolean;
  /**
   * The developer session's own task list, null until it starts one; emptied only when a new developer session
   * starts (docs/specs/2026-11-28-build-lane-checklist.md).
   */
  checklist: ChecklistItem[] | null;
  /** The spec keeper's turn under way, or one that failed and waits for Retry. */
  judging: KeeperJudging | null;
  /** Code fixes the developer is to make, from the spec keeper or your held answers. */
  keeperFixes: KeeperFixes | null;
  /** Keeper fix rounds since sign-off; capped by KEEPER_FIX_ROUNDS. */
  keeperRounds: number;
  /** This Build visit has had its keeper turn for a blocked report. */
  blockJudged: boolean;
  /** The card's mockup, set when it enters Mockup; null for a card that never did. */
  mockup: MockupState | null;
  /** Your Send back words while the keeper reads them, or after its pick failed; cleared when the card leaves Try it. */
  sendBack: { text: string } | null;
  /** The id of the amendment the card carries, from Send back until it next enters Try it. */
  amendment: string | null;
  /** The project chat the card was made from; null for a typed idea, and once the chat is deleted. */
  chatId: string | null;
  /**
   * When the card started waiting for you: set by the database whenever the card becomes `needs-you` or changes lane
   * while it is (docs/specs/2026-11-27-for-you.md). Meaningless while the card is working.
   */
  waitingSince: string;
  /** When the card was made (ISO time): nothing changes it, Park included. */
  createdAt: string;
  /**
   * The card's ticket in its project's Land on main queue: held only in Ship, while it waits its turn, never while it
   * lands. Lower lands first (docs/specs/2026-11-29-queue-land-on-main.md).
   */
  queueTicket: number | null;
  /**
   * The card's ticket in the hive's one setup queue: held while its setup waits its turn, cleared as the setup starts.
   * Lower starts first, after the cards in Build, Check and Try it (docs/specs/2026-12-18-worktree-setups-take-turns.md).
   */
  setupTicket: number | null;
  /** The card waits for Claude's API; null otherwise. */
  waiting: CardWait | null;
  /** The card is paused; null otherwise (docs/specs/2026-12-04-pause-a-card.md). */
  paused: CardPause | null;
  /**
   * The Check round under way, while the reviewer's part waits for the tester's
   * (docs/specs/2026-12-02-tester-in-check-for-web-apps.md); cleared here whenever the lane changes.
   */
  checkRun: CheckRun | null;
  /**
   * The seeder's run for this start, before Check's tester or as the card first entered Try it: running, ready, didn't
   * finish, or none prepared (docs/specs/2026-12-03-test-data-for-try-it.md,
   * docs/specs/2026-12-04-seed-the-test-data-before-check-s-tester.md). Park clears it.
   */
  seed: SeedRun | null;
  /**
   * The small bugs of Check's last round that went to the developer with the card's current trip to Build, so the
   * next round's reviewer checks them. Written at every entry to Build, empty for a fresh build.
   */
  smallBugsSent: Bug[];
  /**
   * Where the branch stood when Ship sent the card back over a conflict in docs only, until Build ends
   * (docs/changelog/2026-12-23-a-docs-conflict-skips-check.md); null otherwise.
   */
  docsConflict: string | null;
  /** The card is in the bin; null for one that isn't. Set with `setBinned`, never with `insertCard` or `updateCard`. */
  binned: BinnedStamp | null;
  /**
   * When the card was last parked, or null for a card never parked (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md,
   * The current start). Rows at or before it belong to an earlier start: see `CUT`.
   */
  parkedAt: string | null;
  /**
   * The card was dropped: it is in Done, and its commit isn't on main (docs/specs/2026-12-16-way-out-for-stopped-cards.md,
   * Drop). Null for any other card, and for every row from before Drop.
   */
  dropped: CardDropInfo | null;
  /**
   * Pause before the planner (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md): set in Spec, read by
   * `Hive.signoff` at the move. Cleared here on any lane change, so the sign-off's move turns it off.
   */
  pauseBeforePlanner: boolean;
  /** Your press started this landing. A landing without one doesn't change what later sessions follow. Cleared on a lane change. */
  landPressed: boolean;
  /**
   * What the talk lane's session said through `set_status` as its last turn ended. Cleared when the role's next turn
   * starts, when a question opens, when a turn fails or stops, and here whenever the lane changes.
   */
  turnStatus: TurnStatus | null;
  /**
   * The ids of the cards this one waits for, of any project; kept after Start. An idea still waits while one of them
   * exists and isn't on main (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md).
   */
  waitsFor: string[];
  /**
   * The card's size: the product owner's from `size_card` in Refine, or the planner's since; null until it's sized
   * (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md).
   */
  size: CardSizeInfo | null;
  /** The product owner's recommended route out of Refine; null until `size_card` gives one. */
  route: CardRoute | null;
  /**
   * The spec's `## The result`, parsed at sign-off and at every spec keeper or amendment commit; null for a card signed
   * off before results (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
   */
  result: CardResult | null;
  /** Each step's run, keyed by the step's one-line name, as `ticks` is by a bullet's; empty while none ran. */
  stepRuns: Record<string, StepRun>;
  /**
   * The last fresh review's retelling of the spec, outside an amendment, and the hash of the text it read; null before
   * one, and after Park (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md).
   */
  retelling: CardRetelling | null;
}

/** The reviewer's retelling as the card stores it: `hash` is the spec text it read, `at` when the review ended. */
export interface CardRetelling {
  text: string;
  hash: string;
  at: string;
}

export interface SessionRow {
  id: string;
  cardId: string;
  lane: Lane;
  role: string;
  kind: string;
  /** ISO time the row was inserted. */
  startedAt: string;
  turnRunning: boolean;
  existsYet: boolean;
  lastMessage: string | null;
  /** The folder the session ran in, where Claude Code files its transcript; null for a card that never had a worktree. */
  cwd: string | null;
  /** The round or review the session belongs to: "round 2", "review 1", "Amendment 1 review". */
  label: string | null;
  /** The ISO time a talk or setup turn hit the plan's usage limit, while it waits to run again once it lifts; or null. */
  retryOnLift: string | null;
  /** Your messages that go after that turn, each as you sent it: a command, and whatever came after one. */
  afterRetry: string[];
  /**
   * Who started the turn `lastMessage` belongs to, stored with it, so a turn that never started keeps its origin through
   * Retry, the carry-on and Resume; null for a row from before the column, which falls back to the last turn row
   * (docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md).
   */
  lastOrigin: TurnOrigin | null;
  /**
   * One paragraph on how the card came back a lane to this session, which its next turn's message starts with; null once
   * told, and when the card changes lane again (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md).
   */
  backNote?: string | null;
}

/** Who started a turn: your message or answer, or the hive (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md). */
export type TurnOrigin = "you" | "hive";

/** One turn the hive ran in a session, numbered from 1 per session. */
export interface TurnRow {
  id: string;
  sessionId: string;
  n: number;
  startedAt: string;
  endedAt: string | null;
  origin: TurnOrigin;
  /** A turn that rode in another role's session ("Spec keeper · batch"), or one resumed after a restart. */
  label: string | null;
  /** How it ended: "report: done", "no report", "stopped", "failed: …", "ended", "cut off"; null while it runs. */
  outcome: string | null;
  /** The card's lane visit that was open when the turn started; null for a turn from before visits were recorded. */
  visitId: string | null;
  /** What the turn used; null while it runs, and for a turn that ended without a count (before counting, or cut off). */
  usage: TurnUsage | null;
}

// ---------- The Stats page's rows (docs/changelog/2026-12-23-stats-page.md) ----------
// Read across every card on the hive, a dropped one and every start of a parked one included: what it cost, it cost. A
// card in the bin is left out, as a deleted one is.

/** A card session, with its card's project. */
export interface StatsSessionRow {
  id: string;
  cardId: string;
  projectId: string;
  role: string;
  lane: Lane;
  startedAt: string;
  /** When the card's first lane visit began, any start's; null for a card with none. */
  firstVisitAt: string | null;
}

/** A turn of a card session. */
export type StatsTurnRow = Pick<TurnRow, "sessionId" | "startedAt" | "endedAt" | "outcome" | "label" | "usage">;

/** A card event, with its data parsed. */
export interface StatsEventRow {
  cardId: string;
  projectId: string;
  type: string;
  at: string;
  data: any;
}

/** A spec issue Check found. */
export interface StatsIssueRow extends SpecIssue {
  cardId: string;
  projectId: string;
  createdAt: string;
}

/** A note the hive left in a card's Spec chat. */
export interface StatsNoteRow {
  cardId: string;
  projectId: string;
  at: string;
  text: string;
}

/**
 * One visit of a card to a lane: a round on the Tokens page
 * (docs/specs/2026-11-29-tokens-page-per-card-tokens-agents-and-d.md, What the hive stores).
 */
export interface VisitRow {
  id: string;
  cardId: string;
  lane: Lane;
  /** 1, 2… per card and lane. */
  n: number;
  enteredAt: string;
  leftAt: string | null;
  /** The amendment the card carried when the visit opened. */
  amendmentId: string | null;
  /** Unused for now: the Lane history page will fill it. */
  outcome: string | null;
}

/**
 * One stretch of a card waiting for you: opened when the card becomes `needs-you` and closed when it's working again or
 * changes lane (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Recording when a card waits for you).
 * `toAt` is null while it's open.
 */
export interface NeedsYouSpan {
  id: string;
  cardId: string;
  /** The card's lane visit open when the span opened; null for a card that had none. */
  visitId: string | null;
  fromAt: string;
  toAt: string | null;
}

/**
 * A turn the restart's gate holds (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, No new turn
 * starts): a card's or a project chat's, with the message it starts with. It starts after the restart, on Cancel, or
 * after a failed check, oldest first.
 */
export interface HeldTurnRow {
  id: string;
  /** Exactly one of the two is set. */
  cardId: string | null;
  chatId: string | null;
  /** The card's session it starts in; null for a blind review, held before its session exists, and for a chat. */
  sessionId: string | null;
  /** A turn in the session, or the blind review, which starts as Review starts it. */
  what: "turn" | "review";
  message: string;
  /** Who started it: `you` once any message of yours is in it. */
  origin: TurnOrigin;
  /** Setup's quiet turn in the background. */
  background: boolean;
  since: string;
}

export interface PendingRow {
  id: string;
  cardId: string;
  sessionId: string;
  item: PendingItem;
  answered: boolean;
  /** The card's lane when the item opened; null only on a row from before the column that the backfill couldn't place. */
  lane: Lane | null;
  /** The lane the card left when that closed the item, unanswered; null for any other item. */
  left: Lane | null;
}

/** Items closed because the card left the lane they were asked in, as one group: one card, one lane left. */
export type QuestionsClosed = (cardId: string, lane: Lane, closed: PendingRow[], at: string) => void;

/**
 * One API response from Claude Code's transcripts, counted once by its `message.id`
 * (docs/specs/2026-12-03-usage-history-on-the-usage-page.md, What hive.db keeps).
 */
export interface UsageMessageRow {
  id: string;
  /** The line's timestamp, ISO UTC. */
  at: string;
  session: string | null;
  cwd: string | null;
  /** The resolved project path; "" for Other folders. */
  project: string;
  model: string;
  input: number;
  cacheWrite: number;
  cacheWrite1h: number;
  cacheRead: number;
  output: number;
}

/** One group of `usageSums`: a UTC quarter-hour's tokens of one project and model. */
export interface UsageSum {
  /** The quarter-hour's start, ISO UTC ("2026-12-04T10:15:00.000Z"): exact local hours in any zone. */
  slot: string;
  project: string;
  model: string;
  input: number;
  cacheWrite: number;
  cacheWrite1h: number;
  cacheRead: number;
  output: number;
}

const now = () => new Date().toISOString();

/** A read of every row of the card, earlier starts' too: History, Tokens, Sessions and Delete. */
export interface AllRows {
  all?: boolean;
}

/**
 * The current start's cut (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md, The current start): a row belongs
 * to it when its time column is strictly after the card's `parked_at`. A card never parked cuts nothing, since every
 * ISO time is after ''. Read in SQL, so no caller passes the stamp and a forgotten one is safe by default. Binds the
 * card's id once more.
 */
const CUT = "(SELECT COALESCE(parked_at, '') FROM cards WHERE id = ?)";

export class HiveDb {
  readonly db: Database.Database;
  /**
   * Called with the items a lane change, or `closeLeftQuestions`, closed: inside the move's transaction, after the
   * rows are written. The hive sets it, to write the chat line, end any live waiter and tell the page
   * (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, Closing on a lane change).
   */
  onQuestionsClosed?: QuestionsClosed;
  /**
   * Called with the card's row after a patch that changed its lane, once the move's transaction is written. The hive
   * sets it, so the setup queue's places follow every move (docs/specs/2026-12-18-worktree-setups-take-turns.md).
   */
  onLaneChanged?: (card: CardRow) => void;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new Database(path);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.db.exec(SCHEMA);
    for (const { table, column, type } of ADDED_COLUMNS) {
      const has = (this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some(
        (c) => c.name === column,
      );
      if (has) continue;
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      // Sessions already there take the card's worktree as their folder: a card without one now (Done, parked) had
      // it at <repo>/.claude/worktrees/<branch without hive/>, where git service always makes it.
      if (table === "sessions" && column === "cwd") {
        this.db.exec(`UPDATE sessions SET cwd = (
          SELECT COALESCE(cards.worktree_path,
            CASE WHEN cards.branch IS NOT NULL
              THEN projects.path || '/.claude/worktrees/' ||
                CASE WHEN substr(cards.branch, 1, 5) = 'hive/' THEN substr(cards.branch, 6) ELSE cards.branch END
            END)
          FROM cards JOIN projects ON projects.id = cards.project_id
          WHERE cards.id = sessions.card_id)`);
      }
      // Items already there take the lane they were asked in: a spec keeper item (one with issueIds) hangs on the spec
      // writer's session but is asked in Build or Check, so it takes its card's lane when that's one of them and Check
      // otherwise; any other item takes its session's lane.
      if (table === "pending_items" && column === "lane") {
        this.db.exec(`UPDATE pending_items SET lane = CASE
          WHEN json_extract(payload, '$.issueIds') IS NOT NULL THEN COALESCE(
            (SELECT CASE WHEN cards.lane IN ('build', 'check') THEN cards.lane END FROM cards WHERE cards.id = pending_items.card_id),
            'check')
          ELSE (SELECT sessions.lane FROM sessions WHERE sessions.id = pending_items.session_id)
        END`);
      }
      // A landing under way when the column arrives was pressed: no project landed by itself before it.
      if (column === "land_pressed") {
        this.db.exec(`UPDATE cards SET land_pressed = 1 WHERE lane = 'ship'
          AND (queue_ticket IS NOT NULL OR json_extract(waiting, '$.what') = 'landing')`);
      }
      // Cards already there when the column arrives take their newest history row as the start of their wait.
      if (column === "waiting_since") {
        this.db.exec(`UPDATE cards SET waiting_since = COALESCE(
          (SELECT MAX(at) FROM events WHERE events.card_id = cards.id), created_at)`);
      }
    }
    // Every card has an idea title: older ones take the first sentence of their text.
    const untitled = this.db.prepare("SELECT id, idea_text FROM cards WHERE idea_title IS NULL").all() as
      { id: string; idea_text: string }[];
    const fill = this.db.prepare("UPDATE cards SET idea_title = ? WHERE id = ?");
    for (const row of untitled) fill.run(titleFromIdea(row.idea_text), row.id);
    // On every open, not only when the column arrives: the version an update that failed goes back to writes `waits_for`.
    // Every write here sets `waits`, so a list you emptied is '[]' and never takes its old link back.
    this.db.exec("UPDATE cards SET waits = json_array(waits_for) WHERE waits IS NULL AND waits_for IS NOT NULL");
    this.backfillProjectColors();
    this.backfillProjectIcons();
    this.backfillProjectPositions();
    this.backfillVisits();
    // When the hive started recording waits: older visits say "Not recorded", never 0. Written once, on first open.
    if (this.getSetting<string>("needsYouSince") === undefined) this.setSetting("needsYouSince", now());
  }

  /** When the hive started recording when a card waits for you (ISO time). */
  needsYouSince(): string {
    return this.getSetting<string>("needsYouSince") ?? now();
  }

  /**
   * Every card outside Ideas and Done has an open lane visit: one from before visits were recorded gets one for its
   * current lane, from now. Its turns count from then on; its older ones have no visit. Idempotent, so every startup
   * runs it.
   */
  private backfillVisits(): void {
    const cards = this.db
      .prepare(
        `SELECT id, lane, amendment FROM cards WHERE lane NOT IN ('ideas', 'done')
           AND NOT EXISTS (SELECT 1 FROM lane_visits v WHERE v.card_id = cards.id AND v.left_at IS NULL)`,
      )
      .all() as { id: string; lane: Lane; amendment: string | null }[];
    if (cards.length === 0) return;
    this.transaction(() => {
      for (const c of cards) this.openVisit(c.id, c.lane, c.amendment);
    });
  }

  /** Opens the card's next visit to a lane, numbered after its earlier visits there. */
  private openVisit(cardId: string, lane: Lane, amendmentId: string | null, at: string = now()): void {
    this.db
      .prepare(
        `INSERT INTO lane_visits (id, card_id, lane, n, entered_at, amendment_id)
         VALUES (?, ?, ?, (SELECT COALESCE(MAX(n), 0) + 1 FROM lane_visits WHERE card_id = ? AND lane = ?), ?, ?)`,
      )
      .run(randomUUID(), cardId, lane, cardId, lane, at, amendmentId);
  }

  /** Closes the card's open needs-you span, if it has one. */
  private closeSpan(cardId: string, at: string): void {
    this.db.prepare("UPDATE needs_you_spans SET to_at = ? WHERE card_id = ? AND to_at IS NULL").run(at, cardId);
  }

  /** Opens a needs-you span on the card's open visit, closing any span still open first. */
  private openSpan(cardId: string, at: string): void {
    this.closeSpan(cardId, at);
    const visit = this.db
      .prepare("SELECT id FROM lane_visits WHERE card_id = ? AND left_at IS NULL ORDER BY entered_at DESC, rowid DESC LIMIT 1")
      .get(cardId) as { id: string } | undefined;
    this.db
      .prepare("INSERT INTO needs_you_spans (id, card_id, visit_id, from_at, to_at) VALUES (?, ?, ?, ?, NULL)")
      .run(randomUUID(), cardId, visit?.id ?? null, at);
  }

  /** The card's needs-you spans, oldest first. */
  spansFor(cardId: string): NeedsYouSpan[] {
    return (this.db.prepare("SELECT * FROM needs_you_spans WHERE card_id = ? ORDER BY from_at, rowid").all(cardId) as any[])
      .map((r) => ({ id: r.id, cardId: r.card_id, visitId: r.visit_id ?? null, fromAt: r.from_at, toAt: r.to_at ?? null }));
  }

  /** Closes the card's open paused span, if it has one. */
  private closePausedSpan(cardId: string, at: string): void {
    this.db.prepare("UPDATE paused_spans SET to_at = ? WHERE card_id = ? AND to_at IS NULL").run(at, cardId);
  }

  /** Opens a paused span on the card's open visit, closing any paused span still open first. */
  private openPausedSpan(cardId: string, at: string): void {
    this.closePausedSpan(cardId, at);
    const visit = this.db
      .prepare("SELECT id FROM lane_visits WHERE card_id = ? AND left_at IS NULL ORDER BY entered_at DESC, rowid DESC LIMIT 1")
      .get(cardId) as { id: string } | undefined;
    this.db
      .prepare("INSERT INTO paused_spans (id, card_id, visit_id, from_at, to_at) VALUES (?, ?, ?, ?, NULL)")
      .run(randomUUID(), cardId, visit?.id ?? null, at);
  }

  /** The card's paused spans, oldest first (docs/specs/2026-12-04-pause-a-card.md, Time). */
  pausedSpansFor(cardId: string): NeedsYouSpan[] {
    return (this.db.prepare("SELECT * FROM paused_spans WHERE card_id = ? ORDER BY from_at, rowid").all(cardId) as any[])
      .map((r) => ({ id: r.id, cardId: r.card_id, visitId: r.visit_id ?? null, fromAt: r.from_at, toAt: r.to_at ?? null }));
  }

  /**
   * The titles of a project's cards in Done, newest landing first: when each entered Done. A card with no Done visit,
   * from before the hive kept visits, comes after them (docs/changelog/2026-12-12-next-suggests-missing-work.md). A
   * Dropped card didn't land, so it's left out (docs/specs/2026-12-16-way-out-for-stopped-cards.md).
   */
  landedTitles(projectId: string, limit: number): string[] {
    const rows = this.db.prepare(
      `SELECT c.title FROM cards c
       LEFT JOIN (SELECT lv.card_id, MAX(lv.entered_at) AS at FROM lane_visits lv
                  JOIN cards dc ON dc.id = lv.card_id AND dc.project_id = ? AND dc.lane = 'done'
                  WHERE lv.lane = 'done' GROUP BY lv.card_id) v
         ON v.card_id = c.id
       WHERE c.project_id = ? AND c.lane = 'done' AND c.dropped IS NULL AND c.binned IS NULL
       ORDER BY v.at IS NULL, v.at DESC, c.created_at DESC, c.rowid DESC
       LIMIT ?`,
    ).all(projectId, projectId, limit) as { title: string }[];
    return rows.map((r) => r.title);
  }

  /** The card's visits, oldest first. */
  visitsFor(cardId: string): VisitRow[] {
    return (this.db.prepare("SELECT * FROM lane_visits WHERE card_id = ? ORDER BY entered_at, rowid").all(cardId) as any[])
      .map(toVisit);
  }

  /**
   * Every project has a palette color: one without a valid key gets one in `created_at` order, counting every valid
   * key already stored and the ones assigned earlier in this pass, so the backfill never repeats a color that an
   * all-valid table would have avoided (docs/specs/2026-11-28-project-colors-on-a-new-projects-page.md, Backend).
   */
  private backfillProjectColors(): void {
    const rows = this.db.prepare("SELECT id, color FROM projects ORDER BY created_at, rowid").all() as
      { id: string; color: string | null }[];
    const taken: ProjectColor[] = rows.map((r) => r.color).filter(isProjectColor);
    const fill = this.db.prepare("UPDATE projects SET color = ? WHERE id = ?");
    this.transaction(() => {
      for (const row of rows) {
        if (isProjectColor(row.color)) continue;
        const color = nextProjectColor(taken);
        taken.push(color);
        fill.run(color, row.id);
      }
    });
  }

  /** The same for icons: a row without a valid icon id gets one in `created_at` order (docs/specs/2026-12-05-clearer-project-headings-without-the-dot.md). */
  private backfillProjectIcons(): void {
    const rows = this.db.prepare("SELECT id, icon FROM projects ORDER BY created_at, rowid").all() as
      { id: string; icon: string | null }[];
    const taken: ProjectIcon[] = rows.map((r) => r.icon).filter(isProjectIcon);
    const fill = this.db.prepare("UPDATE projects SET icon = ? WHERE id = ?");
    this.transaction(() => {
      for (const row of rows) {
        if (isProjectIcon(row.icon)) continue;
        const icon = nextProjectIcon(taken);
        taken.push(icon);
        fill.run(icon, row.id);
      }
    });
  }

  /**
   * Every project has a position: one without gets one in `created_at` order, after the highest stored, so a second
   * run changes nothing.
   */
  private backfillProjectPositions(): void {
    const rows = this.db.prepare("SELECT id FROM projects WHERE position IS NULL ORDER BY created_at, rowid").all() as
      { id: string }[];
    if (rows.length === 0) return;
    const fill = this.db.prepare(
      "UPDATE projects SET position = (SELECT COALESCE(MAX(position), -1) + 1 FROM projects) WHERE id = ?");
    this.transaction(() => {
      for (const row of rows) fill.run(row.id);
    });
  }

  close(): void {
    this.db.close();
  }

  // ---------- usage history (docs/specs/2026-12-03-usage-history-on-the-usage-page.md) ----------

  /** Each transcript's bytes read so far, up to its last complete line, by path. */
  usageOffsets(): Map<string, number> {
    const rows = this.db.prepare("SELECT path, size FROM usage_files").all() as { path: string; size: number }[];
    return new Map(rows.map((r) => [r.path, r.size]));
  }

  /**
   * One transcript's new responses and its new offset, in one transaction: a scan cut off by a restart leaves no
   * half-counted file. A response already stored, from this file or another, is left as it is. Returns how many rows
   * were added.
   */
  addUsage(file: string, size: number, rows: readonly UsageMessageRow[]): number {
    const insert = this.db.prepare(
      `INSERT OR IGNORE INTO usage_messages
         (id, at, session, cwd, project, model, input, cache_write, cache_write_1h, cache_read, output)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const offset = this.db.prepare(
      "INSERT INTO usage_files (path, size) VALUES (?, ?) ON CONFLICT(path) DO UPDATE SET size = excluded.size",
    );
    return this.transaction(() => {
      let added = 0;
      for (const r of rows) {
        added += insert.run(r.id, r.at, r.session, r.cwd, r.project, r.model, r.input, r.cacheWrite, r.cacheWrite1h,
          r.cacheRead, r.output).changes;
      }
      offset.run(file, size);
      return added;
    });
  }

  /** A transcript that is gone loses its offset; its usage stays. */
  dropUsageFile(path: string): void {
    this.db.prepare("DELETE FROM usage_files WHERE path = ?").run(path);
  }

  /** The earliest response's time (ISO UTC), or null with none. */
  firstUsageAt(): string | null {
    const row = this.db.prepare("SELECT MIN(at) AS at FROM usage_messages").get() as { at: string | null };
    return row.at ?? null;
  }

  /**
   * The responses since `sinceIso`, summed by UTC quarter-hour, project and model. Quarter-hours keep local hours exact
   * in a zone 30 or 45 minutes off UTC, and the read stays thousands of groups, never every row.
   */
  usageSums(sinceIso: string): UsageSum[] {
    const rows = this.db
      .prepare(
        `SELECT substr(at, 1, 14) || printf('%02d', (CAST(substr(at, 15, 2) AS INTEGER) / 15) * 15) || ':00.000Z' AS slot,
           project, model, SUM(input) AS input, SUM(cache_write) AS cacheWrite, SUM(cache_write_1h) AS cacheWrite1h,
           SUM(cache_read) AS cacheRead, SUM(output) AS output
         FROM usage_messages WHERE at >= ?
         GROUP BY slot, project, model`,
      )
      .all(sinceIso) as UsageSum[];
    return rows;
  }

  // ---------- settings ----------

  /** A hive-wide setting, stored as JSON (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md); undefined when unset. */
  getSetting<T>(key: string): T | undefined {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
    if (!row) return undefined;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return undefined;
    }
  }

  setSetting(key: string, value: unknown): void {
    this.db
      .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, JSON.stringify(value));
  }

  deleteSetting(key: string): void {
    this.db.prepare("DELETE FROM settings WHERE key = ?").run(key);
  }

  // ---------- phones (docs/specs/2026-12-01-mobile-view-over-meshnet.md) ----------

  insertPhone(phone: PhoneRow): void {
    this.db
      .prepare(
        "INSERT INTO phones (id, name, secret_hash, mockup_key, paired_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(phone.id, phone.name, phone.secretHash, phone.mockupKey, phone.pairedAt, phone.lastSeenAt);
  }

  phone(id: string): PhoneRow | undefined {
    const r = this.db.prepare("SELECT * FROM phones WHERE id = ?").get(id);
    return r ? toPhone(r) : undefined;
  }

  phoneByMockupKey(key: string): PhoneRow | undefined {
    const r = this.db.prepare("SELECT * FROM phones WHERE mockup_key = ?").get(key);
    return r ? toPhone(r) : undefined;
  }

  /** Oldest first. */
  listPhones(): PhoneRow[] {
    return (this.db.prepare("SELECT * FROM phones ORDER BY paired_at, rowid").all() as any[]).map(toPhone);
  }

  touchPhone(id: string, at: string): void {
    this.db.prepare("UPDATE phones SET last_seen_at = ? WHERE id = ?").run(at, id);
  }

  /** The phone's push subscription, or none. Answers whether the row was there. */
  setPhonePush(id: string, push: PhonePush | null): boolean {
    return this.db.prepare("UPDATE phones SET push = ? WHERE id = ?")
      .run(push ? JSON.stringify(push) : null, id).changes > 0;
  }

  /** The phone's switches, stored whole. */
  setPhoneNotify(id: string, notify: PhoneNotifyPatch): boolean {
    return this.db.prepare("UPDATE phones SET notify = ? WHERE id = ?").run(JSON.stringify(notify), id).changes > 0;
  }

  /** What the phone reports about itself; a field left out stays as it is. */
  setPhoneReport(id: string, report: { app?: PhoneApp; permission?: PhonePermission }): boolean {
    const phone = this.phone(id);
    if (!phone) return false;
    this.db.prepare("UPDATE phones SET app = ?, permission = ? WHERE id = ?")
      .run(report.app ?? phone.app ?? null, report.permission ?? phone.permission ?? null, id);
    return true;
  }

  /** Why the last push to the phone was refused, or null once one went through. */
  setPhonePushError(id: string, error: string | null): boolean {
    return this.db.prepare("UPDATE phones SET push_error = ? WHERE id = ?").run(error, id).changes > 0;
  }

  /** One phone's row goes, its push subscription with it. Answers whether it was there. */
  deletePhone(id: string): boolean {
    return this.db.prepare("DELETE FROM phones WHERE id = ?").run(id).changes > 0;
  }

  /** Sign out every phone. */
  deletePhones(): void {
    this.db.prepare("DELETE FROM phones").run();
  }

  // ---------- projects ----------

  listProjects(): ProjectRow[] {
    return (this.db.prepare("SELECT * FROM projects ORDER BY position, created_at, rowid").all() as any[]).map(toProject);
  }

  getProject(id: string): ProjectRow | undefined {
    const r = this.db.prepare("SELECT * FROM projects WHERE id = ?").get(id);
    return r ? toProject(r) : undefined;
  }

  getProjectByPath(path: string): ProjectRow | undefined {
    const r = this.db.prepare("SELECT * FROM projects WHERE path = ?").get(path);
    return r ? toProject(r) : undefined;
  }

  insertProject(p: ProjectRow): void {
    this.db
      .prepare("INSERT INTO projects (id, name, path, trust_warning, color, icon, notify, created_at, position) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM projects))")
      .run(p.id, p.name, p.path, p.trustWarning ? 1 : 0, p.color, p.icon, p.notify ? 1 : 0, now());
  }

  /** Rewrites the position of every named project as 0…n−1, in the order given. */
  setProjectOrder(ids: string[]): void {
    const set = this.db.prepare("UPDATE projects SET position = ? WHERE id = ?");
    this.transaction(() => ids.forEach((id, i) => set.run(i, id)));
  }

  setTrustWarning(id: string, warning: boolean): void {
    this.db.prepare("UPDATE projects SET trust_warning = ? WHERE id = ?").run(warning ? 1 : 0, id);
  }

  setProjectColor(id: string, color: ProjectColor): void {
    this.db.prepare("UPDATE projects SET color = ? WHERE id = ?").run(color, id);
  }

  setProjectIcon(id: string, icon: ProjectIcon): void {
    this.db.prepare("UPDATE projects SET icon = ? WHERE id = ?").run(icon, id);
  }

  setProjectLandByItself(id: string, on: boolean): void {
    this.db.prepare("UPDATE projects SET land_by_itself = ? WHERE id = ?").run(on ? 1 : 0, id);
  }

  setProjectNotify(id: string, notify: boolean): void {
    this.db.prepare("UPDATE projects SET notify = ? WHERE id = ?").run(notify ? 1 : 0, id);
  }

  /** Deletes the project row. Its cards must be deleted first: their rows reference it. */
  deleteProject(id: string): void {
    this.db.prepare("DELETE FROM projects WHERE id = ?").run(id);
  }

  // ---------- cards ----------

  /** Every card, oldest first. The bin's only with `binned`. */
  listCards(opts?: CardReadOptions): CardRow[] {
    const where = opts?.binned ? "" : "WHERE binned IS NULL";
    return (this.db.prepare(`SELECT * FROM cards ${where} ORDER BY created_at, rowid`).all() as any[]).map(toCard);
  }

  /** Puts a card and the ideas that go with it in the bin, or takes them out with null. */
  setBinned(cardId: string, ideaIds: readonly string[], stamp: Omit<BinnedStamp, "with"> | null): void {
    const set = this.db.prepare("UPDATE cards SET binned = ? WHERE id = ?");
    this.transaction(() => {
      set.run(stamp ? JSON.stringify({ ...stamp, with: null } satisfies BinnedStamp) : null, cardId);
      for (const id of ideaIds) {
        set.run(stamp ? JSON.stringify({ at: stamp.at, with: cardId, staysPaused: false, freed: [] } satisfies BinnedStamp) : null, id);
      }
    });
  }

  /** One more than the highest queue ticket any card holds: pressing order across the whole hive. */
  nextQueueTicket(): number {
    const r = this.db.prepare("SELECT COALESCE(MAX(queue_ticket), 0) + 1 AS n FROM cards").get() as { n: number };
    return r.n;
  }

  /** One more than the highest setup ticket any card holds: joining order across the whole hive. */
  nextSetupTicket(): number {
    const r = this.db.prepare("SELECT COALESCE(MAX(setup_ticket), 0) + 1 AS n FROM cards").get() as { n: number };
    return r.n;
  }

  /** The card. One in the bin only with `binned`. */
  getCard(id: string, opts?: CardReadOptions): CardRow | undefined {
    const r = this.db.prepare(`SELECT * FROM cards WHERE id = ?${opts?.binned ? "" : " AND binned IS NULL"}`).get(id);
    return r ? toCard(r) : undefined;
  }

  /**
   * A new card has no checklist (only a developer session gives it one) and no mockup (only Mockup does). `chatId` is
   * the project chat it was made from, if any.
   */
  insertCard(
    c: Omit<
      CardRow,
      | "waitingSince" | "createdAt" | "checklist" | "judging" | "keeperFixes" | "keeperRounds" | "blockJudged" | "mockup" | "sendBack"
      | "amendment" | "chatId" | "signoffAfterReview" | "signoffAfterAnswers" | "queueTicket" | "setupTicket" | "onceActive"
      | "ticks"
      | "waiting" | "turnStatus" | "waitsFor" | "size" | "route" | "paused" | "checkRun" | "seed" | "smallBugsSent"
      | "parkedAt" | "pauseBeforePlanner" | "result" | "stepRuns" | "dropped" | "docsConflict" | "binned" | "landPressed"
      | "retelling"
    > & { chatId?: string | null; waitsFor?: string[] },
  ): void {
    const at = now();
    this.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO cards (id, project_id, title, idea_title, idea_text, lane, state, branch, worktree_path, brief, move_error,
             spec_path, reviewed_spec_hash, review_applying, plan, build, check_round, setup, port, feedback, app_stopped,
             landing, landed, ship_after_check, waiting_since, created_at, chat_id, waits)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(c.id, c.projectId, c.title, c.ideaTitle, c.ideaText, c.lane, c.state, c.branch, c.worktreePath,
          c.brief ? JSON.stringify(c.brief) : null, c.moveError, c.specPath, c.reviewedSpecHash,
          c.reviewApplying ? 1 : 0, c.plan ? JSON.stringify(c.plan) : null, c.build ? JSON.stringify(c.build) : null,
          c.check ? JSON.stringify(c.check) : null, c.setup ? JSON.stringify(c.setup) : null, c.port, c.feedback,
          c.appStopped ? 1 : 0, c.landing ? JSON.stringify(c.landing) : null, c.landed ? JSON.stringify(c.landed) : null,
          c.shipAfterCheck ? 1 : 0, at, at, c.chatId ?? null, JSON.stringify(c.waitsFor ?? []));
      // Its first round: Ideas, always, today.
      this.openVisit(c.id, c.lane, null, at);
      // A new idea starts out needing you, so its wait is recorded from the start.
      if (c.state === "needs-you") this.openSpan(c.id, at);
    });
  }

  /**
   * Writes the patch. A patch that leaves the card `needs-you` after it was working, or in another lane than before,
   * also restarts `waiting_since`: every state change goes through here, restart recovery included, so none can miss it.
   * A patch that changes the lane also closes the card's open visit and opens the next, in the same transaction; the
   * new visit takes the card's `amendment` as it stands after the patch. Under the condition that restarts
   * `waiting_since`, the card's needs-you span opens on its open visit; a patch that leaves it working, or moves it,
   * closes the span (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md). One timestamp for the whole patch.
   *
   * A patch that sets `paused` closes the needs-you span and opens a paused span on the open visit. While `paused` stays
   * set, no needs-you span opens and `waiting_since` doesn't restart. A patch that clears it closes the paused span and,
   * when the card is `needs-you` after the patch, opens a needs-you span and restarts `waiting_since`: the card comes
   * back to Home as a new wait (docs/specs/2026-12-04-pause-a-card.md).
   */
  updateCard(id: string, patch: Partial<Omit<CardRow, "id" | "projectId" | "waitingSince" | "createdAt" | "binned">>): void {
    const cols: Record<string, string> = {
      title: "title", ideaTitle: "idea_title", ideaText: "idea_text", lane: "lane", state: "state", branch: "branch",
      worktreePath: "worktree_path", brief: "brief", moveError: "move_error", specPath: "spec_path",
      reviewedSpecHash: "reviewed_spec_hash", reviewApplying: "review_applying", plan: "plan", build: "build",
      check: "check_round", setup: "setup", port: "port", feedback: "feedback", appStopped: "app_stopped",
      landing: "landing", landed: "landed", shipAfterCheck: "ship_after_check", checklist: "checklist",
      judging: "judging", keeperFixes: "keeper_fixes", keeperRounds: "keeper_rounds", blockJudged: "block_judged",
      mockup: "mockup", sendBack: "send_back", amendment: "amendment", signoffAfterReview: "signoff_after_review",
      signoffAfterAnswers: "signoff_after_answers", queueTicket: "queue_ticket", setupTicket: "setup_ticket",
      onceActive: "once_active",
      ticks: "tryit_ticks", waiting: "waiting", turnStatus: "turn_status", waitsFor: "waits",
      size: "size", route: "route", paused: "paused", checkRun: "check_run", seed: "seed", smallBugsSent: "small_bugs_sent",
      parkedAt: "parked_at", pauseBeforePlanner: "pause_before_planner", result: "result", stepRuns: "step_runs",
      dropped: "dropped", docsConflict: "docs_conflict", landPressed: "land_pressed", retelling: "retelling",
    };
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [key, value] of Object.entries(patch)) {
      const col = cols[key];
      if (!col) continue;
      sets.push(`${col} = ?`);
      if (["brief", "plan", "build", "check", "setup", "landing", "landed", "checklist", "judging", "keeperFixes", "mockup",
        "sendBack", "ticks", "waiting", "turnStatus", "size", "route", "paused", "checkRun", "seed", "smallBugsSent", "result",
        "stepRuns", "dropped", "retelling"].includes(key)) {
        values.push(value ? JSON.stringify(value) : null);
      }
      else if (["reviewApplying", "appStopped", "shipAfterCheck", "blockJudged", "signoffAfterReview",
        "signoffAfterAnswers", "onceActive", "pauseBeforePlanner", "landPressed"].includes(key)) {
        values.push(value ? 1 : 0);
      }
      // Always a list, never NULL, which the next open would fill from `waits_for`.
      else if (key === "waitsFor") values.push(JSON.stringify(value ?? []));
      else values.push(value);
    }
    if (sets.length === 0) return;
    const at = now();
    let laneChanged = false;
    // The needs-you span: opened under the same condition that restarts waiting_since, closed once the card works or moves.
    let spanOpens = false;
    let spanCloses = false;
    // The paused span: opened when a patch sets `paused`, closed when one clears it.
    let pausedOpens = false;
    let pausedCloses = false;
    let laneLeft: Lane | null = null;
    if (patch.state !== undefined || patch.lane !== undefined || patch.paused !== undefined) {
      const before = this.db.prepare("SELECT state, lane, paused FROM cards WHERE id = ?").get(id) as
        { state: CardState; lane: Lane; paused: string | null } | undefined;
      const state = patch.state ?? before?.state;
      const lane = patch.lane ?? before?.lane;
      const wasPaused = !!before?.paused;
      const isPaused = patch.paused !== undefined ? patch.paused !== null : wasPaused;
      laneChanged = !!before && patch.lane !== undefined && patch.lane !== before.lane;
      if (laneChanged) laneLeft = before!.lane;
      if (before && isPaused) {
        // Paused: no wait for you opens, and the open one closes as the pause starts.
        spanCloses = !wasPaused || laneChanged;
        // A move while paused (none is offered) keeps the paused span on the visit it happens in.
        pausedOpens = !wasPaused || laneChanged;
      }
      else if (before && wasPaused) {
        pausedCloses = true;
        if (state === "needs-you") {
          sets.push("waiting_since = ?");
          values.push(at);
          spanOpens = true;
        }
      }
      else if (before && state === "needs-you" && (before.state !== "needs-you" || before.lane !== lane)) {
        sets.push("waiting_since = ?");
        values.push(at);
        spanOpens = true;
      }
      if (before && !isPaused && !spanOpens) spanCloses = state === "working" || laneChanged;
      // A session's ready or waiting is about the lane it said it in (docs/specs/2026-11-30-talk-lanes-say-ready-or-waiting.md).
      if (laneChanged && !("turnStatus" in patch)) sets.push("turn_status = NULL");
      // A Check round under way belongs to Check (docs/specs/2026-12-02-tester-in-check-for-web-apps.md).
      if (laneChanged && !("checkRun" in patch)) sets.push("check_run = NULL");
      // Pause before the planner lasts one Spec visit at most (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md).
      if (laneChanged && !("pauseBeforePlanner" in patch)) sets.push("pause_before_planner = 0");
      if (laneChanged && !("landPressed" in patch)) sets.push("land_pressed = 0");
    }
    const spans = () => {
      if (spanOpens) this.openSpan(id, at);
      else if (spanCloses) this.closeSpan(id, at);
      if (pausedOpens) this.openPausedSpan(id, at);
      else if (pausedCloses) this.closePausedSpan(id, at);
    };
    if (!laneChanged) {
      this.transaction(() => {
        this.db.prepare(`UPDATE cards SET ${sets.join(", ")} WHERE id = ?`).run(...values, id);
        spans();
      });
      return;
    }
    // Every lane change ends the run-once's claim on a restart, and a move into Try it starts with no ticks, so no path
    // in or out can forget (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md). The last assignment of a
    // column wins in SQLite, so these override the patch.
    sets.push("once_active = 0");
    if (patch.lane === "tryit") sets.push("tryit_ticks = '{}'");
    // A savepoint when the caller already holds a transaction (amend()), so the move and its visits land together.
    this.transaction(() => {
      this.db.prepare(`UPDATE cards SET ${sets.join(", ")} WHERE id = ?`).run(...values, id);
      this.db.prepare("UPDATE lane_visits SET left_at = ? WHERE card_id = ? AND left_at IS NULL").run(at, id);
      // A question or permission belongs to the lane it was asked in: leaving the lane closes it, unanswered
      // (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, Closing on a lane change).
      const closed = this.closeOpenPending(id, laneLeft!);
      // A lane change is moving on from a turn that hit the limit, so its pending retry goes; a setup's lasts until Build.
      const setupKeeps = SETUP_RETRY_LANES.includes(patch.lane!);
      this.db
        .prepare(
          `UPDATE sessions SET retry_on_lift = NULL, after_retry = NULL
           WHERE card_id = ? AND retry_on_lift IS NOT NULL AND NOT (role = ? AND ?)`,
        )
        .run(id, SETUP_ROLE, setupKeeps ? 1 : 0);
      // How the card came back is told by the session it came back to, or not at all.
      this.db.prepare("UPDATE sessions SET back_note = NULL WHERE card_id = ? AND back_note IS NOT NULL").run(id);
      const after = this.db.prepare("SELECT amendment FROM cards WHERE id = ?").get(id) as { amendment: string | null };
      this.openVisit(id, patch.lane!, after.amendment, at);
      // On the new visit, so a lane's wait counts in that lane.
      spans();
      // Last, so nothing of this move can fail after the hive has heard of the closed items.
      if (closed.length > 0) this.onQuestionsClosed?.(id, laneLeft!, closed, at);
    });
    // After the transaction, so the hook reads the move as written. A caller's own outer transaction may still roll
    // it back; the hook only sends places, which the next change sends again.
    if (this.onLaneChanged) {
      const card = this.getCard(id);
      if (card) this.onLaneChanged(card);
    }
  }

  /**
   * Deletes a card and every row that belongs to it, in one transaction and children first, since they reference the
   * card (docs/specs/2026-11-27-delete-a-card.md).
   */
  deleteCard(id: string): void {
    this.deleteCards([id]);
  }

  /**
   * Deletes several cards and every row of each in one transaction, children first. A deleted card that isn't on main
   * goes out of every other card's list of waits in the same transaction, so a missing card in a list always means one
   * that landed, and no idea reads ready by mistake
   * (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Key decisions). Returns the ids of the cards
   * whose list changed, oldest first. The cards' image rows go too: read their ids with `imagesOf` first, and unlink the
   * files once this has committed (docs/changelog/2026-12-23-pasted-images.md).
   */
  deleteCards(ids: readonly string[]): string[] {
    const changed: string[] = [];
    this.transaction(() => {
      const gone = new Set(ids.filter((id) => {
        const card = this.getCard(id, { binned: true });
        return !!card && card.lane !== "done" && card.landed === null;
      }));
      for (const id of ids) {
        this.deleteImagesOf("card", id);
        // A session's turns reference it, so they go first.
        this.db.prepare("DELETE FROM turns WHERE session_id IN (SELECT id FROM sessions WHERE card_id = ?)").run(id);
        for (const table of [
          "pending_items", "events", "issues", "amendments", "decisions", "sessions", "lane_visits", "needs_you_spans",
          "paused_spans",
        ]) {
          this.db.prepare(`DELETE FROM ${table} WHERE card_id = ?`).run(id);
        }
        this.db.prepare("DELETE FROM cards WHERE id = ?").run(id);
      }
      if (gone.size === 0) return;
      for (const card of this.listCards({ binned: true })) {
        const kept = card.waitsFor.filter((id) => !gone.has(id));
        if (kept.length === card.waitsFor.length) continue;
        this.updateCard(card.id, { waitsFor: kept });
        changed.push(card.id);
      }
    });
    return changed;
  }

  /**
   * Drop takes the card out of every card's list of waits, so no idea reads a Dropped card as on main
   * (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Drop). Returns the ids of the cards it changed. The caller runs
   * it inside Drop's transaction. An idea in the bin loses it too, or Restore would bring back one that reads ready.
   */
  dropWaitsOn(cardId: string): string[] {
    const changed: string[] = [];
    for (const card of this.cardsWaitingFor(cardId, { binned: true })) {
      this.updateCard(card.id, { waitsFor: card.waitsFor.filter((id) => id !== cardId) });
      changed.push(card.id);
    }
    return changed;
  }

  /** The cards whose list of waits names `id`, oldest first: the ideas that wait, or waited, for it; the bin's on ask. */
  cardsWaitingFor(id: string, opts: { binned?: boolean } = {}): CardRow[] {
    return (this.db
      .prepare(
        `SELECT * FROM cards WHERE (binned IS NULL OR ?) AND EXISTS (SELECT 1 FROM json_each(cards.waits) AS w WHERE w.value = ?)
         ORDER BY created_at, rowid`,
      )
      .all(opts.binned ? 1 : 0, id) as any[]).map(toCard);
  }

  /**
   * Sets `waiting_since` to now on these cards: the ideas that turn ready when nothing they wait for is left, so Home
   * sorts them by when they became ready. `updateCard` never writes it, since their state and lane don't change.
   */
  restartWaiting(ids: readonly string[]): void {
    const at = now();
    const stmt = this.db.prepare("UPDATE cards SET waiting_since = ? WHERE id = ?");
    this.transaction(() => {
      for (const id of ids) stmt.run(at, id);
    });
  }

  // ---------- amendments (docs/specs/2026-11-28-try-it-send-back.md) ----------

  /** A new amendment, numbered after the card's earlier ones. Returns it. */
  insertAmendment(a: { id: string; cardId: string; words: string; points: SendBackPoint[]; base: string }): AmendmentRow {
    const { n } = this.db.prepare("SELECT COUNT(*) + 1 AS n FROM amendments WHERE card_id = ?").get(a.cardId) as { n: number };
    this.db
      .prepare(
        `INSERT INTO amendments (id, card_id, n, words, points, base, step, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'amending', ?)`,
      )
      .run(a.id, a.cardId, n, a.words, JSON.stringify(a.points), a.base, now());
    return this.getAmendment(a.id)!;
  }

  getAmendment(id: string): AmendmentRow | undefined {
    const r = this.db.prepare("SELECT * FROM amendments WHERE id = ?").get(id);
    return r ? toAmendment(r) : undefined;
  }

  /**
   * The card's amendments, oldest first: the current start's, or with `all` every start's. Numbers keep counting
   * across starts (insertAmendment counts them all).
   */
  amendmentsFor(cardId: string, opts: AllRows = {}): AmendmentRow[] {
    const rows = opts.all
      ? this.db.prepare("SELECT * FROM amendments WHERE card_id = ? ORDER BY n").all(cardId)
      : this.db.prepare(`SELECT * FROM amendments WHERE card_id = ? AND created_at > ${CUT} ORDER BY n`).all(cardId, cardId);
    return (rows as any[]).map(toAmendment);
  }

  updateAmendment(
    id: string,
    patch: Partial<Pick<AmendmentRow, "step" | "takenOver" | "summary" | "review" | "reason" | "skippedHash" | "signedOff" | "reviewed">>,
  ): void {
    const cols: Record<string, string> = {
      step: "step", takenOver: "taken_over", summary: "summary", review: "review", reason: "reason",
      skippedHash: "skipped_hash", signedOff: "signed_off", reviewed: "reviewed",
    };
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [key, value] of Object.entries(patch)) {
      sets.push(`${cols[key]} = ?`);
      values.push(typeof value === "boolean" ? (value ? 1 : 0) : value);
    }
    if (sets.length) this.db.prepare(`UPDATE amendments SET ${sets.join(", ")} WHERE id = ?`).run(...values, id);
  }

  // ---------- sessions ----------

  /**
   * A new session row. Its `cwd` is the card's worktree path, taken in the same INSERT, so no caller can forget it: the
   * first turn runs there, and Claude Code files the transcript under it.
   */
  insertSession(s: { id: string; cardId: string; lane: Lane; role: string; kind: string; label?: string | null }): void {
    this.db
      .prepare(
        `INSERT INTO sessions (id, card_id, lane, role, kind, started_at, label, cwd)
         VALUES (?, ?, ?, ?, ?, ?, ?, (SELECT worktree_path FROM cards WHERE id = ?))`,
      )
      .run(s.id, s.cardId, s.lane, s.role, s.kind, now(), s.label ?? null, s.cardId);
  }

  /** Every session of a card, in the order they started: refine and setup can start in the same millisecond. */
  sessionsFor(cardId: string): SessionRow[] {
    return (this.db.prepare("SELECT * FROM sessions WHERE card_id = ? ORDER BY started_at, rowid").all(cardId) as any[])
      .map(toSession);
  }

  /**
   * The card's session in a lane with a role (one per card per lane and role), the newest if there are several. Only
   * the current start's: a card started again after a Park never finds an earlier start's session.
   */
  getSessionFor(cardId: string, lane: Lane, role: string): SessionRow | undefined {
    const r = this.db
      .prepare(
        `SELECT * FROM sessions WHERE card_id = ? AND lane = ? AND role = ? AND started_at > ${CUT}
         ORDER BY started_at DESC, rowid DESC LIMIT 1`,
      )
      .get(cardId, lane, role, cardId);
    return r ? toSession(r) : undefined;
  }

  getSession(id: string): SessionRow | undefined {
    const r = this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(id);
    return r ? toSession(r) : undefined;
  }

  listRunningSessions(): SessionRow[] {
    return (this.db.prepare("SELECT * FROM sessions WHERE turn_running = 1").all() as any[]).map(toSession);
  }

  /** The sessions whose turn hit the limit and waits to run again once it lifts, the oldest hit first. */
  sessionsRetryingOnLift(): SessionRow[] {
    return (this.db.prepare("SELECT * FROM sessions WHERE retry_on_lift IS NOT NULL ORDER BY retry_on_lift, rowid")
      .all() as any[]).map(toSession);
  }

  updateSession(
    id: string,
    patch: {
      turnRunning?: boolean; existsYet?: boolean; lastMessage?: string | null; retryOnLift?: string | null;
      afterRetry?: string[]; lastOrigin?: TurnOrigin | null; backNote?: string | null;
    },
  ): void {
    if (patch.turnRunning !== undefined)
      this.db.prepare("UPDATE sessions SET turn_running = ? WHERE id = ?").run(patch.turnRunning ? 1 : 0, id);
    if (patch.existsYet !== undefined)
      this.db.prepare("UPDATE sessions SET exists_yet = ? WHERE id = ?").run(patch.existsYet ? 1 : 0, id);
    if (patch.lastMessage !== undefined)
      this.db.prepare("UPDATE sessions SET last_message = ? WHERE id = ?").run(patch.lastMessage, id);
    if (patch.retryOnLift !== undefined)
      this.db.prepare("UPDATE sessions SET retry_on_lift = ? WHERE id = ?").run(patch.retryOnLift, id);
    if (patch.afterRetry !== undefined)
      this.db.prepare("UPDATE sessions SET after_retry = ? WHERE id = ?")
        .run(patch.afterRetry.length > 0 ? JSON.stringify(patch.afterRetry) : null, id);
    if (patch.lastOrigin !== undefined)
      this.db.prepare("UPDATE sessions SET last_origin = ? WHERE id = ?").run(patch.lastOrigin, id);
    if (patch.backNote !== undefined)
      this.db.prepare("UPDATE sessions SET back_note = ? WHERE id = ?").run(patch.backNote, id);
  }

  // ---------- turns (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md) ----------

  /**
   * A new turn of a session, numbered after its earlier ones. Returns it. Its visit is the card's open one, taken in the
   * same INSERT, so a turn always counts in the lane the card was in when it started.
   */
  insertTurn(sessionId: string, origin: TurnOrigin, label: string | null): TurnRow {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO turns (id, session_id, n, started_at, origin, label, visit_id)
         VALUES (?, ?, (SELECT COALESCE(MAX(n), 0) + 1 FROM turns WHERE session_id = ?), ?, ?, ?,
           (SELECT v.id FROM lane_visits v JOIN sessions s ON s.card_id = v.card_id
             WHERE s.id = ? AND v.left_at IS NULL ORDER BY v.entered_at DESC, v.rowid DESC LIMIT 1))`,
      )
      .run(id, sessionId, sessionId, now(), origin, label, sessionId);
    return toTurn(this.db.prepare("SELECT * FROM turns WHERE id = ?").get(id));
  }

  /**
   * Ends a turn with how it ended and what it used; null usage means not recorded. A turn whose row is gone (its card
   * deleted) is no error.
   */
  endTurn(id: string, outcome: string, usage: TurnUsage | null): void {
    this.db
      .prepare("UPDATE turns SET ended_at = ?, outcome = ?, usage = ? WHERE id = ? AND ended_at IS NULL")
      .run(now(), outcome, usage ? JSON.stringify(usage) : null, id);
  }

  /** Every turn of every session of the card, oldest first. */
  turnsForCard(cardId: string): TurnRow[] {
    return (this.db
      .prepare(
        `SELECT t.* FROM turns t JOIN sessions s ON s.id = t.session_id
         WHERE s.card_id = ? ORDER BY t.started_at, t.rowid`,
      )
      .all(cardId) as any[]).map(toTurn);
  }

  // ---------- The Stats page: every card, every start (see StatsSessionRow) ----------

  /** Every card session. */
  statsSessions(): StatsSessionRow[] {
    return (this.db.prepare(
      `SELECT s.id, s.card_id, c.project_id, s.role, s.lane, s.started_at,
         (SELECT MIN(v.entered_at) FROM lane_visits v WHERE v.card_id = s.card_id) AS first_visit_at
       FROM sessions s JOIN cards c ON c.id = s.card_id WHERE c.binned IS NULL ORDER BY s.started_at, s.rowid`,
    ).all() as any[]).map((r) => ({
      id: r.id, cardId: r.card_id, projectId: r.project_id, role: r.role, lane: r.lane, startedAt: r.started_at,
      firstVisitAt: r.first_visit_at ?? null,
    }));
  }

  /** Every turn of every card session, oldest first. */
  statsTurns(): StatsTurnRow[] {
    return (this.db.prepare(
      `SELECT t.session_id, t.started_at, t.ended_at, t.outcome, t.label, t.usage FROM turns t
       JOIN sessions s ON s.id = t.session_id JOIN cards c ON c.id = s.card_id WHERE c.binned IS NULL ORDER BY t.started_at, t.rowid`,
    ).all() as any[]).map((r) => ({
      sessionId: r.session_id, startedAt: r.started_at, endedAt: r.ended_at ?? null, outcome: r.outcome ?? null,
      label: r.label ?? null, usage: r.usage ? JSON.parse(r.usage) : null,
    }));
  }

  /** Every card event of the given types, oldest first, with its data parsed. */
  statsEvents(types: string[]): StatsEventRow[] {
    if (types.length === 0) return [];
    return (this.db.prepare(
      `SELECT e.card_id, c.project_id, e.type, e.at, e.data FROM events e JOIN cards c ON c.id = e.card_id
       WHERE c.binned IS NULL AND e.type IN (${types.map(() => "?").join(", ")}) ORDER BY e.at, e.rowid`,
    ).all(...types) as any[]).map((r) => ({
      cardId: r.card_id, projectId: r.project_id, type: r.type, at: r.at, data: JSON.parse(r.data),
    }));
  }

  /** Every spec issue found in Check, oldest first. */
  statsIssues(): StatsIssueRow[] {
    return (this.db.prepare(
      `SELECT i.*, c.project_id FROM issues i JOIN cards c ON c.id = i.card_id
       WHERE c.binned IS NULL AND i.found_in = 'check' ORDER BY i.created_at, i.rowid`,
    ).all() as any[]).map((r) => ({ ...toIssue(r), cardId: r.card_id, projectId: r.project_id, createdAt: r.created_at }));
  }

  /** Every amendment's points, by its id: an older Send back's reading. */
  statsAmendments(): Map<string, SendBackPoint[]> {
    const rows = this.db.prepare("SELECT id, points FROM amendments").all() as { id: string; points: string }[];
    return new Map(rows.map((r) => [r.id, JSON.parse(r.points) as SendBackPoint[]]));
  }

  /**
   * The hive's own Spec notes that start "The review found": the blind review's notes. GLOB, since LIKE ignores case.
   */
  statsReviewNotes(): StatsNoteRow[] {
    return (this.db.prepare(
      `SELECT e.card_id, c.project_id, e.at, json_extract(e.data, '$.text') AS text FROM events e
       JOIN cards c ON c.id = e.card_id
       WHERE c.binned IS NULL AND e.type = 'chat' AND json_extract(e.data, '$.from') = 'hive' AND json_extract(e.data, '$.lane') = 'spec'
         AND json_extract(e.data, '$.text') GLOB 'The review found*'
       ORDER BY e.at, e.rowid`,
    ).all() as any[]).map((r) => ({ cardId: r.card_id, projectId: r.project_id, at: r.at, text: r.text }));
  }

  /** The session's newest turn, if it has any. */
  lastTurnFor(sessionId: string): TurnRow | undefined {
    const r = this.db.prepare("SELECT * FROM turns WHERE session_id = ? ORDER BY n DESC LIMIT 1").get(sessionId);
    return r ? toTurn(r) : undefined;
  }

  /** The session's turns, oldest first. */
  turnsFor(sessionId: string): TurnRow[] {
    return (this.db.prepare("SELECT * FROM turns WHERE session_id = ? ORDER BY n").all(sessionId) as any[]).map(toTurn);
  }

  /** Ends every turn that has no end yet: at startup, no turn is live. Returns how many it ended. */
  endOpenTurns(outcome: string): number {
    return this.db.prepare("UPDATE turns SET ended_at = ?, outcome = ? WHERE ended_at IS NULL").run(now(), outcome).changes;
  }

  // ---------- pending items ----------

  /** Adds an item, asked in the lane the card's row has now: no caller passes the lane, so none can pass it wrong. */
  insertPending(p: { item: PendingItem; cardId: string; sessionId: string }): void {
    const { id, kind, ...payload } = p.item;
    this.db
      .prepare(
        `INSERT INTO pending_items (id, card_id, session_id, kind, payload, created_at, lane)
         SELECT ?, ?, ?, ?, ?, ?, lane FROM cards WHERE id = ?`,
      )
      .run(id, p.cardId, p.sessionId, kind, JSON.stringify(payload), now(), p.cardId);
  }

  getPending(id: string): PendingRow | undefined {
    const r = this.db.prepare("SELECT * FROM pending_items WHERE id = ?").get(id);
    return r ? toPending(r) : undefined;
  }

  /**
   * The card's unanswered item, if any: an open spec keeper item first, then a question you talk over, then the newest
   * (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, The spec keeper's question). Home, the card page
   * and the lane guards read this, so all of them show and route to the keeper's question while issues wait. The one you
   * talk over goes before a newer one, so a question asked beside it doesn't take the box you're writing in.
   */
  openPendingFor(cardId: string): PendingRow | undefined {
    const r = this.db
      .prepare(
        `SELECT * FROM pending_items WHERE card_id = ? AND answer IS NULL
         ORDER BY json_extract(payload, '$.issueIds') IS NOT NULL DESC, json_extract(payload, '$.talking') IS NOT NULL DESC,
           created_at DESC, rowid DESC LIMIT 1`,
      )
      .get(cardId);
    return r ? toPending(r) : undefined;
  }

  /** The card's open spec keeper item (one with `issueIds`), newest first, if any. */
  openKeeperPendingFor(cardId: string): PendingRow | undefined {
    const r = this.db
      .prepare(
        `SELECT * FROM pending_items WHERE card_id = ? AND answer IS NULL AND json_extract(payload, '$.issueIds') IS NOT NULL
         ORDER BY created_at DESC, rowid DESC LIMIT 1`,
      )
      .get(cardId);
    return r ? toPending(r) : undefined;
  }

  /** Every unanswered item of one session, oldest first. */
  openPendingForSession(sessionId: string): PendingRow[] {
    return (this.db
      .prepare("SELECT * FROM pending_items WHERE session_id = ? AND answer IS NULL ORDER BY created_at, rowid")
      .all(sessionId) as any[]).map(toPending);
  }

  /**
   * Closes the card's open items asked in `lane`, as the card leaves it, with `{ withdrawn: true, left }`; returns them,
   * oldest first. The caller tells the hive.
   */
  private closeOpenPending(cardId: string, lane: Lane): PendingRow[] {
    const open = (this.db
      .prepare("SELECT * FROM pending_items WHERE card_id = ? AND answer IS NULL AND lane = ? ORDER BY created_at, rowid")
      .all(cardId, lane) as any[]).map(toPending);
    for (const p of open) this.setPendingAnswer(p.id, { withdrawn: true, left: lane });
    return open.map((p) => ({ ...p, answered: true, left: lane }));
  }

  /**
   * Closes every open item whose lane isn't its card's lane now, on one card or on all, as a lane change would have:
   * each card and lane left is one group for `onQuestionsClosed`. The startup sweep and the answer guard use it
   * (docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md, The startup sweep). Returns what it closed.
   */
  closeLeftQuestions(cardId?: string): PendingRow[] {
    const rows = (this.db
      .prepare(
        `SELECT pending_items.* FROM pending_items JOIN cards ON cards.id = pending_items.card_id
         WHERE pending_items.answer IS NULL AND pending_items.lane IS NOT NULL AND pending_items.lane <> cards.lane
           AND (? IS NULL OR pending_items.card_id = ?)
         ORDER BY pending_items.card_id, pending_items.created_at, pending_items.rowid`,
      )
      .all(cardId ?? null, cardId ?? null) as any[]).map(toPending);
    if (rows.length === 0) return [];
    const at = now();
    const closed: PendingRow[] = [];
    this.transaction(() => {
      const groups = new Map<string, PendingRow[]>();
      for (const row of rows) {
        const key = `${row.cardId} ${row.lane}`;
        groups.set(key, [...(groups.get(key) ?? []), row]);
      }
      for (const group of groups.values()) {
        const { cardId: id, lane } = group[0]!;
        const done = group.map((p) => {
          this.setPendingAnswer(p.id, { withdrawn: true, left: lane });
          return { ...p, answered: true, left: lane };
        });
        closed.push(...done);
        this.onQuestionsClosed?.(id, lane!, done, at);
      }
    });
    return closed;
  }

  /**
   * The answers you gave to questions asked in `lane` in the current start, oldest first, each question's words with your
   * answer. A question closed or talked over has none.
   */
  answersIn(cardId: string, lane: Lane): Record<string, string>[] {
    return (this.db
      .prepare(
        `SELECT answer FROM pending_items WHERE card_id = ? AND lane = ? AND kind = 'question' AND answer IS NOT NULL
           AND created_at > ${CUT} ORDER BY created_at, rowid`,
      )
      .all(cardId, lane, cardId) as { answer: string }[]).flatMap((r) => {
        const answer = JSON.parse(r.answer) as { answers?: Record<string, string> } | null;
        return answer?.answers ? [answer.answers] : [];
      });
  }

  /** Chat about this on a question whose turn waits for your words: the row stays open, and its item says `talking`. */
  setPendingTalking(id: string): void {
    this.db.prepare("UPDATE pending_items SET payload = json_set(payload, '$.talking', json('true')) WHERE id = ?").run(id);
  }

  setPendingAnswer(id: string, answer: unknown): void {
    this.db.prepare("UPDATE pending_items SET answer = ? WHERE id = ?").run(JSON.stringify(answer), id);
  }

  /**
   * Closes every unanswered item of the card with `{ withdrawn: true }`, as a withdrawn question is, and returns the
   * items it closed, oldest first (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md, One transaction).
   */
  withdrawOpenPending(cardId: string): PendingRow[] {
    const open = (this.db
      .prepare("SELECT * FROM pending_items WHERE card_id = ? AND answer IS NULL ORDER BY created_at, rowid")
      .all(cardId) as any[]).map(toPending);
    for (const p of open) this.setPendingAnswer(p.id, { withdrawn: true });
    return open;
  }

  // ---------- events ----------

  /**
   * The cards that went to Done as they landed, at or after `cutoffIso`, oldest first: the notifier's "landed" waits
   * (docs/changelog/2026-12-25-landed-on-main-notification.md). A card that landed with a step still owed has its
   * `landed` event before its Done visit, so it isn't one: Home told you of it as "still owed". Neither is a Dropped
   * card, or one in the bin.
   */
  landedSince(cutoffIso: string): { cardId: string; projectId: string; title: string; at: string; commit: string }[] {
    return (this.db.prepare(
      `SELECT c.id, c.project_id, c.title, c.landed, v.entered_at AS at
         FROM cards c JOIN lane_visits v ON v.card_id = c.id AND v.lane = 'done' AND v.left_at IS NULL
        WHERE c.lane = 'done' AND c.landed IS NOT NULL AND c.dropped IS NULL AND c.binned IS NULL AND v.entered_at >= ?
          AND EXISTS (SELECT 1 FROM events e WHERE e.card_id = c.id AND e.type = 'landed' AND e.at >= v.entered_at)
        ORDER BY v.entered_at, c.rowid`,
    ).all(cutoffIso) as { id: string; project_id: string; title: string; landed: string; at: string }[]).map((r) => ({
      cardId: r.id, projectId: r.project_id, title: r.title, at: r.at,
      commit: parseJson<{ commit?: string }>(r.landed)?.commit ?? "",
    }));
  }

  addEvent(cardId: string, type: string, data: unknown, id: string, at: string = now()): void {
    this.db
      .prepare("INSERT INTO events (id, card_id, at, type, data) VALUES (?, ?, ?, ?, ?)")
      .run(id, cardId, at, type, JSON.stringify(data));
  }

  /**
   * One lane's chat as stored: messages, the hive's notes and error lines, oldest first. Rows the first slice wrote
   * carry no lane and count as Refine's.
   */
  chatFor(cardId: string, lane: Lane): ChatItem[] {
    return this.chatsByLane(cardId, [lane])[lane] ?? [];
  }

  /**
   * The chat of each of `lanes` that has any, read in one pass over the card's history: the current start's, or with
   * `all` every start's. The Ideas lane's chat is never cut, since it's the idea's and not a start's.
   */
  chatsByLane(cardId: string, lanes: Lane[], opts: AllRows = {}): Partial<Record<Lane, ChatItem[]>> {
    const wanted = new Set<Lane>(lanes);
    const rows = (opts.all
      ? this.db
        .prepare("SELECT * FROM events WHERE card_id = ? AND type IN ('chat', 'error') ORDER BY at, rowid")
        .all(cardId)
      : this.db
        .prepare(
          `SELECT * FROM events WHERE card_id = ? AND type IN ('chat', 'error')
             AND (json_extract(data, '$.lane') = 'ideas' OR at > ${CUT}) ORDER BY at, rowid`,
        )
        .all(cardId, cardId)) as any[];
    const chats: Partial<Record<Lane, ChatItem[]>> = {};
    for (const r of rows) {
      const d = JSON.parse(r.data);
      const lane: Lane = d.lane ?? "refine";
      if (!wanted.has(lane)) continue;
      const item: ChatItem =
        r.type === "chat"
          ? {
            kind: "message", id: r.id, at: r.at, from: d.from, text: d.text, ...(d.aside === true ? { aside: true } : {}),
            // A card session's "Made an idea" note links to its card (docs/changelog/2026-12-31-card-sessions-add-ideas.md).
            ...(typeof d.cardId === "string" ? { cardId: d.cardId } : {}),
          }
          : {
            kind: "error", id: r.id, at: r.at, message: d.message, actions: errorActions(d), ...storedWait(d),
            ...storedRecommended(d),
          };
      (chats[lane] ??= []).push(item);
    }
    return chats;
  }

  /** A card's events of the given types, oldest first, with their data parsed: the current start's, or with `all` every one. */
  eventsOf(cardId: string, types: string[], opts: AllRows = {}): { type: string; at: string; data: any }[] {
    if (types.length === 0) return [];
    const cut = opts.all ? "" : ` AND at > ${CUT}`;
    const rows = this.db
      .prepare(
        `SELECT type, at, data FROM events WHERE card_id = ? AND type IN (${types.map(() => "?").join(", ")})${cut} ` +
          "ORDER BY at, rowid",
      )
      .all(cardId, ...types, ...(opts.all ? [] : [cardId])) as { type: string; at: string; data: string }[];
    return rows.map((r) => ({ type: r.type, at: r.at, data: JSON.parse(r.data) }));
  }

  /**
   * The lane's way-on line, in the current start: its newest chat item that isn't the hive's aside
   * (`wayOnLine`, docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md). Undefined when there's none.
   */
  lastChatItem(cardId: string, lane: Lane): ChatItem | undefined {
    return wayOnLine(this.chatFor(cardId, lane)) ?? undefined;
  }

  /**
   * The cards that read as stopped (docs/specs/2026-12-16-way-out-for-stopped-cards.md, The stopped state), in one query
   * for the whole board: stored `needs-you`, not paused, in Refine through Ship, with no open question or permission, and
   * the newest line of the current lane's chat an error that isn't a plan's wait. The newest line follows
   * `lastChatItem`'s rules: the current start only, a row with no lane counting as Refine's, ordered by `at`, then rowid,
   * and the hive's asides skipped (docs/specs/2026-12-18-a-stopped-card-keeps-its-way-on-after-a.md). SQLite reads a
   * stored `aside: true` as 1, and a row without the flag as a plain line. A wait is a line whose `wait.missing` is text,
   * as `storedWait` reads it.
   */
  stoppedCards(): Set<string> {
    const rows = this.db.prepare(
      `SELECT c.id FROM cards c
       WHERE c.state = 'needs-you' AND c.paused IS NULL
         AND c.lane IN ('refine', 'mockup', 'spec', 'plan', 'build', 'check', 'tryit', 'ship')
         AND NOT EXISTS (SELECT 1 FROM pending_items p WHERE p.card_id = c.id AND p.answer IS NULL)
         AND EXISTS (
           SELECT 1 FROM events e
           WHERE e.id = (
             SELECT e2.id FROM events e2
             WHERE e2.card_id = c.id AND e2.type IN ('chat', 'error')
               AND COALESCE(json_extract(e2.data, '$.lane'), 'refine') = c.lane
               AND e2.at > COALESCE(c.parked_at, '')
               AND COALESCE(json_extract(e2.data, '$.aside'), 0) = 0
             ORDER BY e2.at DESC, e2.rowid DESC LIMIT 1)
           AND e.type = 'error' AND COALESCE(json_type(e.data, '$.wait.missing'), '') <> 'text')`,
    ).all() as { id: string }[];
    return new Set(rows.map((r) => r.id));
  }

  /**
   * When each card entered Done, from its last Done visit, for the Board's Done cell
   * (docs/changelog/2026-12-06-done-shows-the-latest-landed-card.md). A card that landed before lane visits were
   * recorded has none.
   */
  doneTimes(): Map<string, string> {
    const rows = this.db.prepare("SELECT card_id, MAX(entered_at) AS at FROM lane_visits WHERE lane = 'done' GROUP BY card_id")
      .all() as { card_id: string; at: string }[];
    return new Map(rows.map((r) => [r.card_id, r.at]));
  }

  /** When the card entered Done, or null: see doneTimes. */
  doneTime(cardId: string): string | null {
    const r = this.db.prepare("SELECT MAX(entered_at) AS at FROM lane_visits WHERE card_id = ? AND lane = 'done'").get(cardId) as
      | { at: string | null }
      | undefined;
    return r?.at ?? null;
  }

  /** How many times each parked card was parked, from its `park` events; a card never parked isn't in the map. */
  parkCounts(): Map<string, number> {
    const rows = this.db.prepare("SELECT card_id, COUNT(*) AS n FROM events WHERE type = 'park' GROUP BY card_id")
      .all() as { card_id: string; n: number }[];
    return new Map(rows.map((r) => [r.card_id, r.n]));
  }

  /** How many times the card was parked: 0 for a card never parked. */
  parkCount(cardId: string): number {
    const r = this.db.prepare("SELECT COUNT(*) AS n FROM events WHERE card_id = ? AND type = 'park'").get(cardId) as { n: number };
    return r.n;
  }

  // ---------- spec issues and decisions ----------

  /** Runs `fn` in one SQLite transaction: all of its writes land, or none do. */
  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  /** A new issue, open for the spec keeper; returns its id. */
  addIssue(cardId: string, issue: Pick<SpecIssue, "foundIn" | "where" | "problem" | "guess">): string {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO issues (id, card_id, found_in, spec_section, problem, guess, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
      )
      .run(id, cardId, issue.foundIn, issue.where, issue.problem, issue.guess, now());
    return id;
  }

  /** The card's spec issues, oldest first: the current start's, or with `all` every start's. */
  issuesFor(cardId: string, opts: AllRows = {}): SpecIssue[] {
    const rows = opts.all
      ? this.db.prepare("SELECT * FROM issues WHERE card_id = ? ORDER BY created_at, rowid").all(cardId)
      : this.db.prepare(`SELECT * FROM issues WHERE card_id = ? AND created_at > ${CUT} ORDER BY created_at, rowid`)
        .all(cardId, cardId);
    return (rows as any[]).map(toIssue);
  }

  /** The keeper's judgment of an issue, the status it leads to, and how many repeats its chain has had. */
  judgeIssue(id: string, judgment: IssueJudgment, status: IssueStatus, flips: number): void {
    this.db
      .prepare(
        `UPDATE issues SET verdict = ?, level = ?, reason = ?, recommendation = ?, repeats = ?, plain = ?, status = ?,
         flips = ? WHERE id = ?`,
      )
      .run(
        judgment.verdict, judgment.level, judgment.reason, judgment.recommendation, judgment.repeats,
        judgment.plain ? JSON.stringify(judgment.plain) : null, status, flips, id,
      );
  }

  setIssueStatus(ids: string[], status: IssueStatus): void {
    const set = this.db.prepare("UPDATE issues SET status = ? WHERE id = ?");
    for (const id of ids) set.run(status, id);
  }

  answerIssue(id: string, answer: IssueAnswer, status: IssueStatus): void {
    this.db.prepare("UPDATE issues SET answer = ?, status = ? WHERE id = ?").run(JSON.stringify(answer), status, id);
  }

  /** How many repeats the chain an issue belongs to has had: 0 for an issue that repeats nothing. */
  flipsOf(id: string): number {
    const r = this.db.prepare("SELECT flips FROM issues WHERE id = ?").get(id) as { flips: number } | undefined;
    return r?.flips ?? 0;
  }

  addDecision(cardId: string, decision: Omit<Decision, "id">, sessionId: string | null): void {
    this.db
      .prepare(
        `INSERT INTO decisions (id, card_id, lane, what, alternative, session_id, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(randomUUID(), cardId, decision.lane, decision.what, decision.alternative, sessionId, decision.source, now());
  }

  /** Takes back the decisions made without you in one session, whose work was dropped. */
  dropDecisions(sessionId: string): void {
    this.db.prepare("DELETE FROM decisions WHERE session_id = ?").run(sessionId);
  }

  /** The decisions made without you in the current start, oldest first. */
  decisionsFor(cardId: string): Decision[] {
    return (
      this.db.prepare(`SELECT * FROM decisions WHERE card_id = ? AND created_at > ${CUT} ORDER BY created_at, rowid`)
        .all(cardId, cardId) as any[]
    ).map((r) => ({ id: r.id, lane: r.lane, what: r.what, alternative: r.alternative, source: r.source }));
  }

  // ---------- project chats ----------

  insertChat(c: { id: string; projectId: string; title: string; sessionId: string }): void {
    const at = now();
    this.db
      .prepare(
        `INSERT INTO chats (id, project_id, title, session_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(c.id, c.projectId, c.title, c.sessionId, at, at);
  }

  getChat(id: string): ChatRow | undefined {
    const r = this.db.prepare("SELECT * FROM chats WHERE id = ?").get(id);
    return r ? toChat(r) : undefined;
  }

  /** Every chat, or one project's, the most recently active first. */
  listChats(projectId?: string): ChatRow[] {
    const rows = projectId === undefined
      ? this.db.prepare("SELECT * FROM chats ORDER BY updated_at DESC, rowid DESC").all()
      : this.db.prepare("SELECT * FROM chats WHERE project_id = ? ORDER BY updated_at DESC, rowid DESC").all(projectId);
    return (rows as any[]).map(toChat);
  }

  updateChat(
    id: string,
    patch: Partial<Pick<ChatRow,
      "existsYet" | "turnRunning" | "lastMessage" | "retryOnLift" | "afterRetry" | "pending" | "draft" | "repliedAt" |
      "readAt" | "updatedAt">>,
  ): void {
    const cols: Record<string, string> = {
      existsYet: "exists_yet", turnRunning: "turn_running", lastMessage: "last_message", retryOnLift: "retry_on_lift",
      afterRetry: "after_retry", pending: "pending", draft: "draft", repliedAt: "replied_at", readAt: "read_at", updatedAt: "updated_at",
    };
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [key, value] of Object.entries(patch)) {
      const col = cols[key];
      if (!col) continue;
      if (key === "pending") {
        sets.push("pending_since = ?");
        values.push(value ? now() : null);
      }
      sets.push(`${col} = ?`);
      if (key === "pending" || key === "draft") values.push(value ? JSON.stringify(value) : null);
      else if (key === "existsYet" || key === "turnRunning") values.push(value ? 1 : 0);
      else if (key === "afterRetry") values.push((value as string[]).length > 0 ? JSON.stringify(value) : null);
      else values.push(value);
    }
    if (sets.length === 0) return;
    this.db.prepare(`UPDATE chats SET ${sets.join(", ")} WHERE id = ?`).run(...values, id);
  }

  /** A chat row: a message or an error line. It moves the chat's `updated_at`, so the list's order follows the talk. */
  addChatEvent(chatId: string, type: "chat" | "error", data: unknown, id: string, at: string = now()): void {
    this.db
      .prepare("INSERT INTO chat_events (id, chat_id, at, type, data) VALUES (?, ?, ?, ?, ?)")
      .run(id, chatId, at, type, JSON.stringify(data));
    this.db.prepare("UPDATE chats SET updated_at = ? WHERE id = ?").run(at, chatId);
  }

  /** A chat's messages, notes and error lines, oldest first, in the shape of a card's lane chat. */
  chatItems(chatId: string): ChatItem[] {
    const rows = this.db
      .prepare("SELECT * FROM chat_events WHERE chat_id = ? ORDER BY at, rowid")
      .all(chatId) as any[];
    return rows.map(toChatItem);
  }

  /** The files a chat's turn made, put on its last reply once the turn has ended. False when that row is gone. */
  setChatEventFiles(id: string, files: string[]): boolean {
    return this.db
      .prepare("UPDATE chat_events SET data = json_set(data, '$.files', json(?)) WHERE id = ? AND type = 'chat'")
      .run(JSON.stringify(files), id).changes > 0;
  }

  /** A chat's newest `count` items, oldest first: the tail of chatItems, without reading the whole chat. */
  recentChatItems(chatId: string, count: number): ChatItem[] {
    const rows = this.db
      .prepare("SELECT * FROM chat_events WHERE chat_id = ? ORDER BY at DESC, rowid DESC LIMIT ?")
      .all(chatId, count) as any[];
    return rows.reverse().map(toChatItem);
  }

  /** The cards made from a chat, oldest first. */
  cardsFromChat(chatId: string): CardRow[] {
    return (this.db.prepare("SELECT * FROM cards WHERE chat_id = ? AND binned IS NULL ORDER BY created_at, rowid").all(chatId) as any[])
      .map(toCard);
  }

  // ---------- held turns (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md) ----------

  insertHeld(row: {
    cardId?: string | null; chatId?: string | null; sessionId: string | null; what: HeldTurnRow["what"]; message: string;
    origin: TurnOrigin; background?: boolean;
  }): HeldTurnRow {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO held_turns (id, card_id, chat_id, session_id, what, message, origin, background, since)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, row.cardId ?? null, row.chatId ?? null, row.sessionId, row.what, row.message, row.origin,
        row.background ? 1 : 0, now());
    return this.getHeld(id)!;
  }

  getHeld(id: string): HeldTurnRow | undefined {
    const r = this.db.prepare("SELECT * FROM held_turns WHERE id = ?").get(id);
    return r ? toHeld(r) : undefined;
  }

  /**
   * Another message for a held turn: joined with a blank line, as messages that miss an ending turn are. A message of
   * yours makes the whole turn yours.
   */
  appendHeld(id: string, text: string, origin: TurnOrigin): void {
    this.db
      .prepare(
        `UPDATE held_turns SET message = message || char(10) || char(10) || ?,
           origin = CASE WHEN ? = 'you' THEN 'you' ELSE origin END WHERE id = ?`,
      )
      .run(text, origin, id);
  }

  /** The card's held turns, oldest first. */
  heldForCard(cardId: string): HeldTurnRow[] {
    return (this.db.prepare("SELECT * FROM held_turns WHERE card_id = ? ORDER BY since, rowid").all(cardId) as any[]).map(toHeld);
  }

  /**
   * The chat's newest held turn, the one a message joins. A chat has one session, so there is one, or one for each part
   * round a command.
   */
  heldForChat(chatId: string): HeldTurnRow | undefined {
    const r = this.db.prepare("SELECT * FROM held_turns WHERE chat_id = ? ORDER BY since DESC, rowid DESC LIMIT 1").get(chatId);
    return r ? toHeld(r) : undefined;
  }

  /** The newest held turn of a card's session, the one a message joins: there is one, or one for each part round a command. */
  heldForSession(sessionId: string): HeldTurnRow | undefined {
    const r = this.db.prepare("SELECT * FROM held_turns WHERE session_id = ? ORDER BY since DESC, rowid DESC LIMIT 1").get(sessionId);
    return r ? toHeld(r) : undefined;
  }

  /** Every held turn, cards' and chats', oldest first: the order they carry on in. */
  listHeld(): HeldTurnRow[] {
    return (this.db.prepare("SELECT * FROM held_turns ORDER BY since, rowid").all() as any[]).map(toHeld);
  }

  deleteHeld(id: string): void {
    this.db.prepare("DELETE FROM held_turns WHERE id = ?").run(id);
  }

  /**
   * Deletes a chat in one transaction: its rows, then the chat, then the link from the cards made from it. Those cards
   * keep their copy of the chat, with images of their own. Returns the ids of the chat's images, for the caller to
   * unlink once this has committed.
   */
  deleteChat(id: string): string[] {
    return this.transaction(() => {
      const images = this.deleteImagesOf("chat", id);
      this.db.prepare("DELETE FROM chat_events WHERE chat_id = ?").run(id);
      this.db.prepare("DELETE FROM chats WHERE id = ?").run(id);
      this.db.prepare("UPDATE cards SET chat_id = NULL WHERE chat_id = ?").run(id);
      return images;
    });
  }

  // ---------- images (docs/changelog/2026-12-23-pasted-images.md) ----------

  /** A new image, pending until a send claims it. */
  insertImage(id: string, mediaType: string, bytes: number): void {
    this.db
      .prepare("INSERT INTO images (id, owner_kind, owner_id, media_type, bytes, created_at) VALUES (?, NULL, NULL, ?, ?, ?)")
      .run(id, mediaType, bytes, now());
  }

  /** A new image owned from the start: a clone for a chat's copy on a card. */
  insertOwnedImage(id: string, owner: ImageOwner, mediaType: string, bytes: number): void {
    this.db
      .prepare("INSERT INTO images (id, owner_kind, owner_id, media_type, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, owner.kind, owner.id, mediaType, bytes, now());
  }

  getImage(id: string): ImageRow | null {
    const r = this.db.prepare("SELECT * FROM images WHERE id = ?").get(id) as any;
    return r
      ? {
          id: r.id, owner: r.owner_kind ? { kind: r.owner_kind, id: r.owner_id } : null, mediaType: r.media_type,
          bytes: r.bytes, createdAt: r.created_at,
        }
      : null;
  }

  /** Gives a pending image its owner. */
  setImageOwner(id: string, owner: ImageOwner): void {
    this.db.prepare("UPDATE images SET owner_kind = ?, owner_id = ? WHERE id = ?").run(owner.kind, owner.id, id);
  }

  /** The ids of the owner's images. */
  imagesOf(kind: ImageOwner["kind"], ownerId: string): string[] {
    return (this.db
      .prepare("SELECT id FROM images WHERE owner_kind = ? AND owner_id = ?")
      .all(kind, ownerId) as { id: string }[]).map((r) => r.id);
  }

  /** Deletes the owner's image rows; returns their ids, for the caller to unlink once the transaction commits. */
  private deleteImagesOf(kind: ImageOwner["kind"], ownerId: string): string[] {
    const ids = this.imagesOf(kind, ownerId);
    this.db.prepare("DELETE FROM images WHERE owner_kind = ? AND owner_id = ?").run(kind, ownerId);
    return ids;
  }

  /** Deletes the pending images made before `before` (an ISO time); returns their ids. */
  deletePendingImages(before: string): string[] {
    return this.transaction(() => {
      const rows = this.db
        .prepare("SELECT id FROM images WHERE owner_kind IS NULL AND created_at < ?")
        .all(before) as { id: string }[];
      this.db.prepare("DELETE FROM images WHERE owner_kind IS NULL AND created_at < ?").run(before);
      return rows.map((r) => r.id);
    });
  }

  /** Every image id there is a row for. */
  imageIds(): Set<string> {
    return new Set((this.db.prepare("SELECT id FROM images").all() as { id: string }[]).map((r) => r.id));
  }
}

/** Who an image belongs to: a card, or a project chat. */
export interface ImageOwner {
  kind: "card" | "chat";
  id: string;
}

export interface ImageRow {
  id: string;
  /** Null while the image is pending: uploaded, not yet sent. */
  owner: ImageOwner | null;
  mediaType: string;
  bytes: number;
  createdAt: string;
}

function toHeld(r: any): HeldTurnRow {
  return {
    id: r.id, cardId: r.card_id ?? null, chatId: r.chat_id ?? null, sessionId: r.session_id ?? null, what: r.what,
    message: r.message, origin: r.origin, background: !!r.background, since: r.since,
  };
}

function toChatItem(r: any): ChatItem {
  const d = JSON.parse(r.data);
  return r.type === "chat"
    ? {
        kind: "message", id: r.id, at: r.at, from: d.from, text: d.text,
        ...(typeof d.cardId === "string" ? { cardId: d.cardId } : {}),
        ...(Array.isArray(d.files) && d.files.length > 0 ? { files: d.files } : {}),
      }
    : { kind: "error", id: r.id, at: r.at, message: d.message, actions: [] };
}

function toChat(r: any): ChatRow {
  return {
    id: r.id, projectId: r.project_id, title: r.title, sessionId: r.session_id, existsYet: !!r.exists_yet,
    turnRunning: !!r.turn_running, lastMessage: r.last_message ?? null, retryOnLift: r.retry_on_lift ?? null,
    afterRetry: r.after_retry ? JSON.parse(r.after_retry) : [],
    pending: r.pending ? JSON.parse(r.pending) : null, pendingSince: r.pending_since ?? null,
    draft: r.draft ? toDraft(JSON.parse(r.draft)) : null, repliedAt: r.replied_at ?? null, readAt: r.read_at ?? null,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

/** A stored draft; one from before Make it phases has no kind and no phases, and reads as an idea's. */
function toDraft(d: any): IdeaDraft {
  return { ...d, kind: d.kind === "phases" ? "phases" : "idea", phases: Array.isArray(d.phases) ? d.phases : [] };
}

function toPhone(r: any): PhoneRow {
  const phone: PhoneRow = {
    id: r.id, name: r.name, secretHash: r.secret_hash, mockupKey: r.mockup_key, pairedAt: r.paired_at,
    lastSeenAt: r.last_seen_at,
  };
  const push = parseJson<PhonePush>(r.push);
  if (push && typeof push.endpoint === "string" && typeof push.p256dh === "string" && typeof push.auth === "string") {
    phone.push = { endpoint: push.endpoint, p256dh: push.p256dh, auth: push.auth };
  }
  const notify = parseJson<PhoneNotifyPatch>(r.notify);
  if (notify && typeof notify === "object" && !Array.isArray(notify)) phone.notify = notify;
  if (r.app === "installed" || r.app === "shortcut" || r.app === "browser") phone.app = r.app;
  if (r.permission === "default" || r.permission === "granted" || r.permission === "denied") phone.permission = r.permission;
  if (typeof r.push_error === "string") phone.pushError = r.push_error;
  return phone;
}

/** A JSON column, or undefined when it's empty or isn't JSON. */
function parseJson<T>(text: unknown): T | undefined {
  if (typeof text !== "string") return undefined;
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

function toProject(r: any): ProjectRow {
  return {
    id: r.id, name: r.name, path: r.path, trustWarning: !!r.trust_warning, color: r.color, icon: r.icon, notify: r.notify !== 0,
    landByItself: r.land_by_itself === 1,
  };
}

function toIssue(r: any): SpecIssue {
  return {
    id: r.id, foundIn: r.found_in, where: r.spec_section, problem: r.problem, guess: r.guess,
    status: r.status ?? "open",
    judgment: r.verdict
      ? {
          verdict: r.verdict, level: r.level, reason: r.reason ?? "", recommendation: r.recommendation ?? "",
          repeats: r.repeats ?? null, plain: r.plain ? JSON.parse(r.plain) : null,
        }
      : null,
    answer: r.answer ? JSON.parse(r.answer) : null,
  };
}

/**
 * A Check round as stored: one from before the tester has no `tester`, read as null, and one from before small bugs
 * has no `smallBugs`, read as none.
 */
export function checkRound(round: CheckRound & { tester?: unknown }): CheckRound & { tester: TesterRound | null; smallBugs: Bug[] } {
  return { ...round, smallBugs: round.smallBugs ?? [], tester: testerOf(round.tester) };
}

/** A round's tester part as stored, or null for a round from before the tester; one stored without `issues` has none. */
export function testerOf(stored: unknown): TesterRound | null {
  if (!stored || typeof stored !== "object") return null;
  const tester = stored as TesterRound;
  return { ...tester, issues: tester.issues ?? [] };
}

/** The Check round under way as stored: a reviewer's part from before small bugs has none. */
function checkRunOf(stored: CheckRun): CheckRun {
  return stored.reviewer ? { ...stored, reviewer: { ...stored.reviewer, smallBugs: stored.reviewer.smallBugs ?? [] } } : stored;
}

function toCard(r: any): CardRow {
  return {
    id: r.id, projectId: r.project_id, title: r.title, ideaTitle: r.idea_title, ideaText: r.idea_text, lane: r.lane, state: r.state,
    branch: r.branch, worktreePath: r.worktree_path, brief: r.brief ? JSON.parse(r.brief) : null,
    moveError: r.move_error, specPath: r.spec_path ?? null, reviewedSpecHash: r.reviewed_spec_hash ?? null,
    reviewApplying: !!r.review_applying, signoffAfterReview: !!r.signoff_after_review,
    signoffAfterAnswers: !!r.signoff_after_answers, plan: r.plan ? JSON.parse(r.plan) : null,
    build: r.build ? JSON.parse(r.build) : null, check: r.check_round ? checkRound(JSON.parse(r.check_round)) : null,
    checkRun: r.check_run ? checkRunOf(JSON.parse(r.check_run)) : null,
    // A seed from before SeedRun.lane and SeedRun.changed ran in Try it.
    seed: r.seed ? { lane: "tryit", changed: [], ...JSON.parse(r.seed) } : null,
    smallBugsSent: r.small_bugs_sent ? JSON.parse(r.small_bugs_sent) : [], parkedAt: r.parked_at ?? null,
    pauseBeforePlanner: !!r.pause_before_planner, landPressed: !!r.land_pressed, docsConflict: r.docs_conflict ?? null,
    binned: r.binned ? JSON.parse(r.binned) : null,
    setup: r.setup ? JSON.parse(r.setup) : null, port: r.port ?? null, feedback: r.feedback ?? null,
    appStopped: !!r.app_stopped, onceActive: !!r.once_active, ticks: readTicks(r.tryit_ticks),
    landing: r.landing ? JSON.parse(r.landing) : null,
    landed: r.landed ? JSON.parse(r.landed) : null, shipAfterCheck: !!r.ship_after_check,
    checklist: r.checklist ? JSON.parse(r.checklist) : null,
    judging: r.judging ? JSON.parse(r.judging) : null, keeperFixes: r.keeper_fixes ? JSON.parse(r.keeper_fixes) : null,
    keeperRounds: r.keeper_rounds ?? 0, blockJudged: !!r.block_judged, mockup: r.mockup ? JSON.parse(r.mockup) : null,
    sendBack: r.send_back ? JSON.parse(r.send_back) : null, amendment: r.amendment ?? null,
    chatId: r.chat_id ?? null, waitingSince: r.waiting_since ?? r.created_at, createdAt: r.created_at, queueTicket: r.queue_ticket ?? null,
    setupTicket: r.setup_ticket ?? null,
    waiting: r.waiting ? JSON.parse(r.waiting) : null, turnStatus: r.turn_status ? JSON.parse(r.turn_status) : null,
    waitsFor: r.waits ? JSON.parse(r.waits) : [], size: r.size ? JSON.parse(r.size) : null, route: r.route ? JSON.parse(r.route) : null,
    paused: r.paused ? JSON.parse(r.paused) : null,
    result: r.result ? JSON.parse(r.result) : null, stepRuns: readStepRuns(r.step_runs),
    dropped: parseJson<CardDropInfo>(r.dropped) ?? null,
    retelling: parseJson<CardRetelling>(r.retelling) ?? null,
  };
}

/** The stored step runs; anything missing or unreadable is none. A run from before `found` has none. */
function readStepRuns(raw: string | null | undefined): Record<string, StepRun> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, StepRun>)
        .filter((e) => !!e[1] && typeof e[1] === "object")
        .map(([key, run]) => [key, { ...run, found: Array.isArray(run.found) ? run.found : [] }]),
    );
  } catch {
    return {};
  }
}

/** The stored ticks; anything missing or unreadable is none. */
function readTicks(raw: string | null | undefined): Record<string, TickMark> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((e): e is [string, TickMark] => e[1] === "pass" || e[1] === "fail"),
    );
  } catch {
    return {};
  }
}

function toAmendment(r: any): AmendmentRow {
  return {
    id: r.id, cardId: r.card_id, n: r.n, words: r.words, points: JSON.parse(r.points), base: r.base, step: r.step,
    takenOver: !!r.taken_over, summary: r.summary ?? null, review: r.review === null || r.review === undefined ? null : !!r.review,
    reason: r.reason ?? null, skippedHash: r.skipped_hash ?? null, signedOff: r.signed_off ?? null, reviewed: !!r.reviewed,
  };
}

/** Error rows the first slice wrote have `retryable`; later ones list their actions. */
/**
 * A plan's wait as stored on its error event, `{ missing, cardId }`, with the card unresolved: its id, and title and lane
 * null. The hive resolves it through `parkWaitTarget` where it builds the card's chat and Home's last line
 * (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The wait line). Nothing for any other error line.
 */
function storedWait(d: { wait?: { missing?: unknown; cardId?: unknown } }): Pick<Extract<ChatItem, { kind: "error" }>, "wait"> {
  const wait = d.wait;
  if (!wait || typeof wait.missing !== "string") return {};
  const cardId = typeof wait.cardId === "string" ? wait.cardId : null;
  return { wait: { missing: wait.missing, card: cardId ? { id: cardId, title: null, lane: null, project: null } : null } };
}

/** A severe line's recommended way out, kept only while the line still lists it. */
function storedRecommended(d: { actions?: unknown; recommended?: unknown }): Pick<Extract<ChatItem, { kind: "error" }>, "recommended"> {
  const listed = Array.isArray(d.actions) ? (d.actions as unknown[]) : [];
  return typeof d.recommended === "string" && listed.includes(d.recommended) ? { recommended: d.recommended as ErrorAction } : {};
}

function errorActions(d: { actions?: ErrorAction[]; retryable?: boolean }): ErrorAction[] {
  if (Array.isArray(d.actions)) return d.actions;
  return d.retryable ? ["retry"] : [];
}

function toSession(r: any): SessionRow {
  return {
    id: r.id, cardId: r.card_id, lane: r.lane, role: r.role, kind: r.kind, startedAt: r.started_at,
    turnRunning: !!r.turn_running, existsYet: !!r.exists_yet, lastMessage: r.last_message,
    cwd: r.cwd ?? null, label: r.label ?? null, retryOnLift: r.retry_on_lift ?? null,
    afterRetry: r.after_retry ? JSON.parse(r.after_retry) : [],
    lastOrigin: r.last_origin === "you" || r.last_origin === "hive" ? r.last_origin : null,
    backNote: r.back_note ?? null,
  };
}

function toTurn(r: any): TurnRow {
  return {
    id: r.id, sessionId: r.session_id, n: r.n, startedAt: r.started_at, endedAt: r.ended_at, origin: r.origin,
    label: r.label, outcome: r.outcome, visitId: r.visit_id ?? null, usage: r.usage ? JSON.parse(r.usage) : null,
  };
}

function toVisit(r: any): VisitRow {
  return {
    id: r.id, cardId: r.card_id, lane: r.lane, n: r.n, enteredAt: r.entered_at, leftAt: r.left_at ?? null,
    amendmentId: r.amendment_id ?? null, outcome: r.outcome ?? null,
  };
}

function toPending(r: any): PendingRow {
  let left: Lane | null = null;
  if (r.answer !== null) {
    const answer = JSON.parse(r.answer) as { left?: unknown } | null;
    if (answer && typeof answer === "object" && typeof answer.left === "string") left = answer.left as Lane;
  }
  return {
    id: r.id, cardId: r.card_id, sessionId: r.session_id,
    item: { id: r.id, kind: r.kind, ...JSON.parse(r.payload) } as PendingItem,
    answered: r.answer !== null,
    lane: (r.lane ?? null) as Lane | null,
    left,
  };
}

export function projectSummary(p: ProjectRow): ProjectSummary {
  return { id: p.id, name: p.name, path: p.path, trustWarning: p.trustWarning, color: p.color, icon: p.icon, notify: p.notify, landByItself: !!p.landByItself };
}
