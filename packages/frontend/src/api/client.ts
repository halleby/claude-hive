import type {
  AdbStatus,
  MachineHistory,
  MachineStatus,
  NextView,
  AddProjectBody,
  AddProjectResponse,
  FolderCompletions,
  FileMatches,
  FileSource,
  CommandList,
  ReadableCards,
  CommandSource,
  AnswerBody,
  ChatAnswerBody,
  ApiError,
  BoardResponse,
  CardDetail,
  CardTokens,
  SizeStats,
  CardVisits,
  CardSummary,
  ForYouResponse,
  UsageHistory,
  StatsView,
  UsageInfo,
  NotificationSettingsPatch,
  PlaySoundBody,
  PlaySoundResult,
  PresenceBody,
  SettingsPatchBody,
  SettingsResponse,
  TestNotificationResult,
  RolesResponse,
  Rulebook,
  RulebookSaveBody,
  RulebookSaveResult,
  ScratchFiles,
  FeedbackBody,
  ShipPlan,
  TicksBody,
  MessageBody,
  MoveBody,
  NewCardBody,
  NewPhasesBody,
  PhasesResponse,
  SetRouteBody,
  SkipLane,
  UpdateIdeaBody,
  WaitOptions,
  BinCardResult,
  BinEntry,
  DeleteResult,
  RestoreResult,
  AcceptBody,
  GoodBody,
  ReviewBody,
  PauseBeforePlannerBody,
  ReorderProjectsBody,
  MockupInfo,
  ProjectColor,
  ProjectAbout,
  ProjectIdeas,
  ProjectRemoval,
  ProjectSummary,
  ProjectsResponse,
  UpdateProjectBody,
  ProjectChatDetail,
  ProjectChatList,
  ProjectChatSummary,
  SessionFeed,
  SessionSummary,
  NotPairedBody,
  PairBody,
  PairResult,
  PairStatus,
  RemoteInfo,
  RestartInfo,
  RemotePatchBody,
  PhonePatchBody,
  PhonePushBody,
  PhoneSettings,
} from "@hive/shared";

/** The hive answered with an error status. A request with no answer at all throws a `NoAnswerError` instead. */
export class HttpError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** What a request with no answer from the hive says: the hive stopped or restarts, or a read timed out. */
export const NO_ANSWER = "The hive isn't answering. It may be starting.";

/**
 * No answer from the hive at all: the fetch failed, its body broke off, or a read timed out. Never an HttpError, so a
 * caller that checks `instanceof HttpError` treats it as before
 * (docs/specs/2026-12-16-say-the-hive-isn-t-answering-instead-of.md).
 */
export class NoAnswerError extends Error {
  constructor(options?: { cause?: unknown }) {
    super(NO_ANSWER, options);
    this.name = "NoAnswerError";
  }
}

const notPairedListeners = new Set<() => void>();

/** The URL the hive serves a pasted image at (docs/changelog/2026-12-23-pasted-images.md). */
export function imageUrl(id: string): string {
  return `/api/images/${encodeURIComponent(id)}`;
}

/**
 * Called whenever the hive answers 401 with `paired: false`: a phone signed out on the desktop
 * (docs/specs/2026-12-01-mobile-view-over-meshnet.md, The phone's way in). Returns the unsubscribe function.
 */
export function onNotPaired(listener: () => void): () => void {
  notPairedListeners.add(listener);
  return () => {
    notPairedListeners.delete(listener);
  };
}

/** How long a read may take before it gives up, and throws a `NoAnswerError`. */
export interface RequestOptions {
  timeoutMs?: number;
}

async function request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
  // A connection to the Meshnet address with Meshnet off usually hangs rather than being refused, so the phone's first
  // read gives up by itself (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, Can't reach the hive).
  const controller = options.timeoutMs !== undefined && typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), options.timeoutMs) : null;
  try {
    return await send<T>(method, path, body, controller?.signal);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function send<T>(method: string, path: string, body: unknown, signal: AbortSignal | undefined): Promise<T> {
  // The browser's own words for no answer ("Failed to fetch", or an AbortError when request()'s timer fires) become the
  // hive's. The body is read inside the same try: a connection that drops mid-answer rejects there. The HttpError throw
  // stays outside it, so an error status is never turned into a no-answer.
  let res: Response;
  let text: string;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
    text = await res.text();
  } catch (err) {
    throw new NoAnswerError({ cause: err });
  }
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok) {
    if (res.status === 401 && (data as Partial<NotPairedBody> | undefined)?.paired === false) {
      for (const listener of [...notPairedListeners]) listener();
    }
    const message = (data as ApiError | undefined)?.error;
    throw new HttpError(message ?? `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

let mockupKey: string | null = null;

/**
 * Over Meshnet, a mockup is read through the phone's own key in its path: the sandboxed page runs in an opaque origin,
 * so its CSS, scripts and fonts never carry the phone's cookie. Set by the gate once the phone is paired; null on the
 * desktop, where nothing changes.
 */
export function setMockupKey(key: string | null): void {
  mockupKey = key;
}

/** The URL the hive serves a mockup file at. `path` is relative to the mockup's folder, as the entries of `files` are. */
export function mockupHref(cardId: string, path: string): string {
  const base = mockupKey === null ? "/api" : `/api/m/${encodeURIComponent(mockupKey)}`;
  return `${base}/cards/${encodeURIComponent(cardId)}/mockup/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** The URL of the picture taken of a mockup at Good. */
export function mockupShotHref(cardId: string, shot: string): string {
  return `/api/cards/${encodeURIComponent(cardId)}/mockup-shot/${encodeURIComponent(shot)}`;
}

/** The URL the hive serves a prepared output at. `path` is relative to the worktree. Built as a mockup file's is. */
export function resultHref(cardId: string, path: string): string {
  const base = mockupKey === null ? "/api" : `/api/m/${encodeURIComponent(mockupKey)}`;
  return `${base}/cards/${encodeURIComponent(cardId)}/result/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/**
 * The URL a project chat's file opens at in a tab of its own: with the phone's key, as a mockup, since a page there reads
 * its own files without the cookie.
 */
export function chatFileHref(chatId: string, path: string): string {
  const base = mockupKey === null ? "/api" : `/api/m/${encodeURIComponent(mockupKey)}`;
  return `${base}${chatFilePath(chatId, path)}`;
}

/**
 * The URL the page draws a chat's picture from. `version` changes when the file does: without it the browser keeps showing
 * what it drew first.
 */
export function chatPictureUrl(chatId: string, path: string, version: string): string {
  return `/api${chatFilePath(chatId, path)}?v=${encodeURIComponent(version)}`;
}

const chatFilePath = (chatId: string, path: string) =>
  `/chats/${encodeURIComponent(chatId)}/files/${path.split("/").map(encodeURIComponent).join("/")}`;

/** The same for a `MockupRef` page, which is relative to the worktree: the folder prefix is cut off first. */
export function mockupPageHref(cardId: string, mockup: Pick<MockupInfo, "folder">, page: string): string {
  const prefix = `${mockup.folder}/`;
  return mockupHref(cardId, page.startsWith(prefix) ? page.slice(prefix.length) : page);
}

export const api = {
  board: () => request<BoardResponse>("GET", "/board"),
  forYou: () => request<ForYouResponse>("GET", "/for-you"),
  usage: () => request<UsageInfo>("GET", "/usage"),
  stats: () => request<StatsView>("GET", "/stats"),
  // The phone on adb, in the desktop header (docs/specs/2026-12-14-phone-connection-status-in-the-header.md).
  adb: () => request<AdbStatus>("GET", "/adb"),
  // The computer's CPU, memory and phone on adb (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md).
  machine: () => request<MachineStatus>("GET", "/machine"),
  machineHistory: () => request<MachineHistory>("GET", "/machine/history"),
  // Next (docs/changelog/2026-12-12-next-suggests-missing-work.md): the ideas to start next and the work it suggests,
  // Rank again, Add and Decline, and Settings' Auto mode.
  next: () => request<NextView>("GET", "/next"),
  rankNext: () => request<NextView>("POST", "/next/rank"),
  setAutoMode: (auto: boolean) => request<NextView>("PATCH", "/next", { auto }),
  addSuggestion: (id: string) => request<NextView>("POST", `/next/suggestions/${encodeURIComponent(id)}/add`),
  declineSuggestion: (id: string) => request<NextView>("POST", `/next/suggestions/${encodeURIComponent(id)}/decline`),
  usageHistory: () => request<UsageHistory>("GET", "/usage/history"),
  health: () => request<{ status: string; version: string }>("GET", "/health"),
  restart: (check = false) => request<RestartInfo>("GET", check ? "/restart?check=1" : "/restart"),
  startRestart: () => request<RestartInfo>("POST", "/restart"),
  restartNow: () => request<RestartInfo>("POST", "/restart/now"),
  cancelRestart: () => request<RestartInfo>("DELETE", "/restart"),
  closeLastRestart: () => request<RestartInfo>("DELETE", "/restart/last"),
  retryAll: () => request<UsageInfo>("POST", "/usage/retry-all"),
  refreshUsage: () => request<UsageInfo>("POST", "/usage/refresh"),
  forgetSubscription: (id: string) =>
    request<UsageInfo>("DELETE", `/usage/subscriptions/${encodeURIComponent(id)}`),
  settings: (options?: { check?: boolean }) =>
    request<SettingsResponse>("GET", options?.check ? "/settings?check=1" : "/settings"),
  patchSettings: (patch: NotificationSettingsPatch) =>
    request<SettingsResponse>("PATCH", "/settings", { notifications: patch } satisfies SettingsPatchBody),
  testNotification: () => request<TestNotificationResult>("POST", "/settings/test"),
  playSound: (sound: string) =>
    request<PlaySoundResult>("POST", "/settings/sound", { sound } satisfies PlaySoundBody),
  presence: (body: PresenceBody) => request<unknown>("POST", "/presence", body),
  roles: () => request<RolesResponse>("GET", "/roles"),
  rulebook: (projectId: string) => request<Rulebook>("GET", `/projects/${encodeURIComponent(projectId)}/rulebook`),
  saveRulebook: (projectId: string, body: RulebookSaveBody) =>
    request<RulebookSaveResult>("PUT", `/projects/${encodeURIComponent(projectId)}/rulebook`, body),
  // Both return the whole board, with the project as it now stands.
  addProject: (body: AddProjectBody) => request<AddProjectResponse>("POST", "/projects", body),
  folders: (path: string) => request<FolderCompletions>("GET", `/folders?path=${encodeURIComponent(path)}`),
  // A box's / list: the commands Claude Code reports for a card's worktree or a project's checkout.
  commands: (source: CommandSource) =>
    request<CommandList>(
      "GET",
      "cardId" in source ? `/cards/${encodeURIComponent(source.cardId)}/commands` : `/projects/${encodeURIComponent(source.projectId)}/commands`,
    ),
  // The cards a box offers after /hive:read, newest first, without the card that asks.
  readableCards: (source: CommandSource) =>
    request<ReadableCards>(
      "GET",
      "cardId" in source
        ? `/cards/${encodeURIComponent(source.cardId)}/readable-cards`
        : `/projects/${encodeURIComponent(source.projectId)}/readable-cards`,
    ),
  // A box's @ list: the best matches for `query` in a card's or a project's files.
  files: (source: FileSource, query: string) =>
    request<FileMatches>(
      "GET",
      "cardId" in source
        ? `/cards/${encodeURIComponent(source.cardId)}/files?q=${encodeURIComponent(query)}`
        : `/projects/${encodeURIComponent(source.projectId)}/files?from=${encodeURIComponent(source.from)}&q=${encodeURIComponent(query)}`,
    ),
  checkProject: (id: string) => request<BoardResponse>("POST", `/projects/${encodeURIComponent(id)}/check`),
  // The Projects page: the list, a new color (answers with the project), what removing would delete, and removing.
  listProjects: () => request<ProjectsResponse>("GET", "/projects"),
  /** Home's drop: the shown projects in their new order. Answers every project in the order the hive now holds. */
  reorderProjects: (ids: string[]) =>
    request<ProjectsResponse>("PUT", "/projects/order", { projectIds: ids } satisfies ReorderProjectsBody),
  /** Uploads an image, in base64, as a pending image; a send claims it by its marker. */
  uploadImage: (data: string) => request<{ id: string }>("POST", "/images", { data }),
  updateProject: (id: string, body: Pick<UpdateProjectBody, "color" | "icon" | "landByItself">) =>
    request<ProjectSummary>("PATCH", `/projects/${encodeURIComponent(id)}`, body satisfies UpdateProjectBody),
  projectIdeas: (id: string) => request<ProjectIdeas>("GET", `/projects/${encodeURIComponent(id)}/ideas`),
  /** What the project is, in its repo's own words, for its page. */
  projectAbout: (id: string) => request<ProjectAbout>("GET", `/projects/${encodeURIComponent(id)}/about`),
  /** The cards an idea may wait for, loops flagged; `forId` is the idea being edited, left out for a new one. */
  waitOptions: (projectId: string, forId?: string) =>
    request<WaitOptions>(
      "GET",
      `/projects/${encodeURIComponent(projectId)}/wait-options${forId ? `?for=${encodeURIComponent(forId)}` : ""}`,
    ),
  projectRemoval: (id: string) => request<ProjectRemoval>("GET", `/projects/${encodeURIComponent(id)}/removal`),
  removeProject: (id: string) => request<DeleteResult>("DELETE", `/projects/${encodeURIComponent(id)}`),
  newCard: (body: NewCardBody) => request<CardSummary | undefined>("POST", "/cards", body),
  updateIdea: (id: string, body: UpdateIdeaBody) =>
    request<CardSummary>("PATCH", `/cards/${encodeURIComponent(id)}`, body),
  // The lanes a card's route leaves out, set by Refine's switches or Spec's Put back (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md).
  setRoute: (id: string, skip: SkipLane[]) =>
    request<CardSummary>("PATCH", `/cards/${encodeURIComponent(id)}/route`, { skip } satisfies SetRouteBody),
  card: (id: string) => request<CardDetail>("GET", `/cards/${encodeURIComponent(id)}`),
  // The card's sessions, oldest first, and one session's feed (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md).
  sessions: (cardId: string) => request<SessionSummary[]>("GET", `/cards/${encodeURIComponent(cardId)}/sessions`),
  // What landed cards of each size took (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md).
  sizes: () => request<SizeStats>("GET", "/sizes"),
  // What the card's sessions and subagents used, by lane and round (docs/specs/2026-11-29-tokens-page-per-card-tokens-agents-and-d.md).
  tokens: (cardId: string) => request<CardTokens>("GET", `/cards/${encodeURIComponent(cardId)}/tokens`),
  visits: (cardId: string) => request<CardVisits>("GET", `/cards/${encodeURIComponent(cardId)}/visits`),
  sessionFeed: (cardId: string, sessionId: string) =>
    request<SessionFeed>("GET", `/cards/${encodeURIComponent(cardId)}/sessions/${encodeURIComponent(sessionId)}`),
  moveCard: (id: string, body: MoveBody) =>
    request<CardSummary | undefined>("POST", `/cards/${encodeURIComponent(id)}/move`, body),
  sendMessage: (id: string, body: MessageBody) =>
    request<unknown>("POST", `/cards/${encodeURIComponent(id)}/messages`, body),
  stop: (id: string) => request<unknown>("POST", `/cards/${encodeURIComponent(id)}/stop`),
  retry: (id: string) => request<unknown>("POST", `/cards/${encodeURIComponent(id)}/retry`),
  // Refine → Spec, Spec → Plan (refused unless the review is fresh), a blocked plan → Spec.
  // Refine: { skipMockup }; Mockup: { keep }.
  good: (id: string, body: GoodBody) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/good`, body),
  // Spec: commit the mockup folder after all.
  keepMockup: (id: string) => request<unknown>("POST", `/cards/${encodeURIComponent(id)}/keep-mockup`),
  // Mockup: pick one of the versions (`folder` names it); the others are deleted.
  pickVersion: (id: string, folder: string) =>
    request<unknown>("POST", `/cards/${encodeURIComponent(id)}/versions/${encodeURIComponent(folder)}/pick`),
  // `{ signoff: true }` is Review & sign off: the backend signs the card off by itself if the review asks nothing.
  review: (id: string, body?: ReviewBody) => request<{ ok: true }>("POST", `/cards/${encodeURIComponent(id)}/review`, body),
  // Sign off takes no options: Pause before the planner, set on the card, decides whether it pauses.
  signoff: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/signoff`),
  // Spec: Pause before the planner, on or off (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md).
  setPauseBeforePlanner: (id: string, on: boolean) =>
    request<CardSummary>("PUT", `/cards/${encodeURIComponent(id)}/pause-before-planner`, { on } satisfies PauseBeforePlannerBody),
  backToSpec: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/back-to-spec`),
  // The ways out of a severe verdict (docs/specs/2026-12-16-way-out-for-stopped-cards.md): back to the brief, cut part of the spec.
  backToRefine: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/back-to-refine`),
  // Before sign-off, Back to Refine also goes back from Mockup and Spec, and this one from Spec
  // (docs/changelog/2026-12-31-back-a-lane-before-sign-off.md).
  backToMockup: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/back-to-mockup`),
  narrow: (id: string, text: string) =>
    request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/narrow`, { text }),
  backToBuild: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/back-to-build`),
  moveOn: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/move-on`),
  // Try it: send your words to Build, accept into Ship, bring a Ship card back, and run the worktree setup.
  feedback: (id: string, text: string) =>
    request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/feedback`, { text } satisfies FeedbackBody),
  // Try it: take your words back after a failed pick, so Accept and the box are yours again.
  editSendBack: (id: string) => request<CardSummary>("DELETE", `/cards/${encodeURIComponent(id)}/send-back`),
  // `land`: Accept & land on main. `owed`: you confirmed landing with a step still owed.
  accept: (id: string, body?: AcceptBody) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/accept`, body),
  /** To the bin. `also`: the ideas that wait for the card, as the question named them; the server refuses a chain that changed. */
  deleteCard: (id: string, also: string[] = []) =>
    request<BinCardResult>(
      "DELETE",
      `/cards/${encodeURIComponent(id)}${also.length ? `?also=${also.map(encodeURIComponent).join(",")}` : ""}`,
    ),
  // The bin (docs/changelog/2026-12-24-deleted-cards-go-to-a-bin.md).
  bin: () => request<BinEntry[]>("GET", "/bin"),
  restoreFromBin: (id: string) => request<RestoreResult>("POST", `/bin/${encodeURIComponent(id)}/restore`),
  deleteFromBin: (id: string) => request<DeleteResult>("DELETE", `/bin/${encodeURIComponent(id)}`),
  emptyBin: () => request<DeleteResult>("DELETE", "/bin"),
  /** Drop moves the card to Done as Dropped; `also`: the ideas that wait for it, as the question named them, as Delete takes. */
  drop: (id: string, also: string[] = []) =>
    request<CardSummary>(
      "POST",
      `/cards/${encodeURIComponent(id)}/drop${also.length ? `?also=${also.map(encodeURIComponent).join(",")}` : ""}`,
    ),
  backToTryIt: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/back-to-tryit`),
  // Pause stops what runs and holds the card; Resume carries it on (docs/specs/2026-12-04-pause-a-card.md).
  pause: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/pause`),
  resume: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/resume`),
  // Park sends the card back to Ideas, its work kept on its branch (docs/specs/2026-12-03-park-send-a-card-back-to-ideas.md).
  park: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/park`),
  // Prepare test data again: the seeder runs once more (docs/specs/2026-12-03-test-data-for-try-it.md).
  seed: (id: string) => request<{ ok: true }>("POST", `/cards/${encodeURIComponent(id)}/seed`),
  leaveQueue: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/leave-queue`),
  shipPlan: (id: string) => request<ShipPlan>("GET", `/cards/${encodeURIComponent(id)}/ship`),
  // `untested`: you confirmed landing with no finished setup, so no tests run. `prepare`: the setup runs again first.
  land: (id: string, discard?: boolean, owed?: boolean, untested?: boolean, prepare?: boolean) =>
    request<{ ok: true }>(
      "POST",
      `/cards/${encodeURIComponent(id)}/land`,
      discard || owed || untested || prepare
        ? {
            ...(discard ? { discard: true } : {}), ...(owed ? { owed: true } : {}), ...(untested ? { untested: true } : {}),
            ...(prepare ? { prepare: true } : {}),
          }
        : undefined,
    ),
  // A step outside the repo: Run the step resumes the developer, Mark it done skips the read-back
  // (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
  runStep: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/run-step`),
  markDone: (id: string) => request<CardSummary>("POST", `/cards/${encodeURIComponent(id)}/mark-done`),
  setup: (id: string) => request<{ ok: true }>("POST", `/cards/${encodeURIComponent(id)}/setup`),
  appStart: (id: string) => request<{ ok: true }>("POST", `/cards/${encodeURIComponent(id)}/app/start`),
  appStop: (id: string) => request<{ ok: true }>("POST", `/cards/${encodeURIComponent(id)}/app/stop`),
  appRestart: (id: string) => request<{ ok: true }>("POST", `/cards/${encodeURIComponent(id)}/app/restart`),
  // The setup's run-once command: Run / Run again, and Stop (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md).
  appOnceRun: (id: string) => request<{ ok: true }>("POST", `/cards/${encodeURIComponent(id)}/app/once/run`),
  appOnceStop: (id: string) => request<{ ok: true }>("POST", `/cards/${encodeURIComponent(id)}/app/once/stop`),
  // Set or clear one How to verify tick in Try it.
  setTick: (id: string, body: TicksBody) =>
    request<{ ok: true }>("PUT", `/cards/${encodeURIComponent(id)}/ticks`, body),
  answer: (itemId: string, body: AnswerBody) =>
    request<unknown>("POST", `/for-you/${encodeURIComponent(itemId)}`, body),
  // Project chats (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md).
  projectChats: (projectId: string) =>
    request<ProjectChatList>("GET", `/projects/${encodeURIComponent(projectId)}/chats`),
  newProjectChat: (projectId: string, body: MessageBody) =>
    request<ProjectChatSummary>("POST", `/projects/${encodeURIComponent(projectId)}/chats`, body),
  projectChat: (id: string) => request<ProjectChatDetail>("GET", `/chats/${encodeURIComponent(id)}`),
  sendChatMessage: (id: string, body: MessageBody) =>
    request<unknown>("POST", `/chats/${encodeURIComponent(id)}/messages`, body),
  answerChat: (id: string, body: ChatAnswerBody) =>
    request<unknown>("POST", `/chats/${encodeURIComponent(id)}/answer`, body),
  stopChat: (id: string) => request<unknown>("POST", `/chats/${encodeURIComponent(id)}/stop`),
  /** You have the chat in view: its reply is read (docs/changelog/2026-12-12-project-chat-unread-replies.md). */
  readChat: (id: string) => request<unknown>("POST", `/chats/${encodeURIComponent(id)}/read`),
  // Make it an idea: start the draft turn, or close the draft form.
  /** Make it an idea, or Make it phases with `kind` "phases". */
  draftIdea: (id: string, kind?: "idea" | "phases") =>
    request<unknown>("POST", `/chats/${encodeURIComponent(id)}/draft`, kind ? { kind } : undefined),
  /** Make it phases' Add: every phase an idea, each waiting for the one before it. */
  addPhases: (chatId: string, body: NewPhasesBody) =>
    request<PhasesResponse>("POST", `/chats/${encodeURIComponent(chatId)}/phases`, body),
  closeDraft: (id: string) => request<unknown>("DELETE", `/chats/${encodeURIComponent(id)}/draft`),
  /** What a project chat's scratch folder holds. */
  chatFiles: (id: string) => request<ScratchFiles>("GET", `/chats/${encodeURIComponent(id)}/files`),
  deleteChat: (id: string) => request<unknown>("DELETE", `/chats/${encodeURIComponent(id)}`),
  // Remote access, from the desktop's Settings page only: the hive answers 403 to a phone
  // (docs/specs/2026-12-01-mobile-view-over-meshnet.md, Desktop routes). Each answers with the whole state.
  remote: () => request<RemoteInfo>("GET", "/remote"),
  patchRemote: (on: boolean) => request<RemoteInfo>("PATCH", "/remote", { on } satisfies RemotePatchBody),
  checkRemote: () => request<RemoteInfo>("POST", "/remote/check"),
  openPairing: () => request<RemoteInfo>("POST", "/remote/pairing"),
  cancelPairing: () => request<RemoteInfo>("DELETE", "/remote/pairing"),
  signOutPhone: (id: string) => request<RemoteInfo>("DELETE", `/remote/phones/${encodeURIComponent(id)}`),
  signOutPhones: () => request<RemoteInfo>("DELETE", "/remote/phones"),
  // The phone's way in: whether this browser is paired, and pairing it with the link's code or the passphrase.
  // `timeoutMs`: the gate's first read and Try again give up after it, so an app opened without Meshnet shows Can't
  // reach the hive instead of hanging (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md).
  pairStatus: (options: RequestOptions = {}) => request<PairStatus>("GET", "/pair", undefined, options),
  pair: (body: PairBody) => request<PairResult>("POST", "/pair", body),
  // A paired phone's own notifications (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The
  // phone's row and routes). Loopback gets 404 "Only a paired phone has these."
  phone: () => request<PhoneSettings>("GET", "/phone"),
  patchPhone: (body: PhonePatchBody) => request<PhoneSettings>("PATCH", "/phone", body),
  putPhonePush: (subscription: PhonePushBody) => request<PhoneSettings>("PUT", "/phone/push", subscription),
  deletePhonePush: () => request<PhoneSettings>("DELETE", "/phone/push"),
  testPhonePush: () => request<TestNotificationResult>("POST", "/phone/test"),
};
