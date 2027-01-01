// The real session runner on the Claude Agent SDK. Each turn is one query() call with the options
// docs/architecture/sessions.md fixes (Sessions); the options here were checked against the SDK's own type definitions.
import { createSdkMcpServer, getSessionMessages, query, tool } from "@anthropic-ai/claude-agent-sdk";
import type {
  HookCallbackMatcher, McpServerConfig, SDKAssistantMessageError, SDKMessage, SDKRateLimitInfo, SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { insideScratch } from "../chats/scratch";
import { classifyApiError, type ApiError } from "./apiError";
import { ChecklistReader } from "./checklist";
import { startsWithWordCommand } from "@hive/shared";
import { HIVE_TOOLS, WORDS_LEAD } from "./hiveTools";
import { TokenCounter } from "./tokenCounter";
import { toUserContent, type ImageSource } from "./userContent";
import type { HiveTools, RunningTurn, SessionRunner, StdioServer, TurnHandlers, TurnOutcome, TurnRequest } from "./types";

export const SETTING_SOURCES = ["user", "project", "local"] as const;

/**
 * What every turn that ends with a report gets on top of the hive's environment
 * (docs/specs/2026-12-06-hands-off-turns-can-t-start-background-w.md). The SDK asks for the report as soon as the turn
 * stops, and the runner then ends the input, so background work would be cut off with its turn: no Bash or Agent
 * `run_in_background`, and a command that hits its timeout stops instead of moving to the background. A foreground
 * command may ask for up to 30 minutes, so a full test run fits in one call.
 */
export const HANDS_OFF_ENV = {
  CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1",
  BASH_MAX_TIMEOUT_MS: "1800000",
} as const;

/**
 * An async iterable the query reads its prompt from; messages pushed mid-turn join the running turn. With the
 * images, a message's `[[image:<id>]]` markers go as the images themselves, whether the message starts the turn or joins
 * it (docs/changelog/2026-12-23-pasted-images.md); without one, as they are. A message that starts with `/hive:list` or
 * `/hive:read` goes after `WORDS_LEAD`, so Claude Code reads words and no command. Only what goes to Claude Code
 * changes, never the stored message (docs/changelog/2026-12-24-hive-list-and-hive-read.md).
 */
export class InputQueue implements AsyncIterable<SDKUserMessage> {
  private items: SDKUserMessage[] = [];
  private waiting: ((r: IteratorResult<SDKUserMessage>) => void) | null = null;
  private ended = false;

  constructor(private readonly images?: ImageSource) {}

  /** Queue a message; false once the input has ended, when nothing will read it any more. */
  push(text: string): boolean {
    if (this.ended) return false;
    const words = startsWithWordCommand(text) ? `${WORDS_LEAD}\n\n${text}` : text;
    const message: SDKUserMessage = {
      type: "user",
      message: { role: "user", content: this.images ? toUserContent(words, this.images) : words },
      parent_tool_use_id: null,
    };
    if (this.waiting) {
      const resolve = this.waiting;
      this.waiting = null;
      resolve({ value: message, done: false });
    } else {
      this.items.push(message);
    }
    return true;
  }

  end(): void {
    this.ended = true;
    if (this.waiting) {
      const resolve = this.waiting;
      this.waiting = null;
      resolve({ value: undefined, done: true });
    }
  }

  [Symbol.asyncIterator](): AsyncIterator<SDKUserMessage> {
    return {
      next: () => {
        const item = this.items.shift();
        if (item) return Promise.resolve({ value: item, done: false });
        if (this.ended) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => (this.waiting = resolve));
      },
    };
  }
}

/** The hive's tools a session is offered: only those its role was given. */
function hiveToolList(tools: HiveTools) {
  const list = [];
  if (tools.writeBrief) {
    const writeBrief = tools.writeBrief;
    const { description, shape } = HIVE_TOOLS.write_brief;
    list.push(tool(
      "write_brief",
      description,
      shape,
      async (args) => ({ content: [{ type: "text" as const, text: await writeBrief(args) }] }),
    ));
  }
  if (tools.sizeCard) {
    const sizeCard = tools.sizeCard;
    const { description, shape } = HIVE_TOOLS.size_card;
    list.push(tool(
      "size_card",
      description,
      shape,
      async (args) => ({ content: [{ type: "text" as const, text: await sizeCard(args) }] }),
    ));
  }
  if (tools.copyLocalFiles) {
    const copy = tools.copyLocalFiles;
    const { description, shape } = HIVE_TOOLS.copy_local_files;
    list.push(tool(
      "copy_local_files",
      description,
      shape,
      async (args) => ({ content: [{ type: "text" as const, text: await copy(args.paths) }] }),
    ));
  }
  if (tools.setMockup) {
    const setMockup = tools.setMockup;
    const { description, shape } = HIVE_TOOLS.set_mockup;
    list.push(tool(
      "set_mockup",
      description,
      shape,
      async (args) => ({ content: [{ type: "text" as const, text: await setMockup(args) }] }),
    ));
  }
  if (tools.setStatus) {
    const setStatus = tools.setStatus;
    const { description, shape } = HIVE_TOOLS.set_status;
    list.push(tool(
      "set_status",
      description,
      shape,
      async (args) => ({ content: [{ type: "text" as const, text: await setStatus(args) }] }),
    ));
  }
  if (tools.runTests) {
    const runTests = tools.runTests;
    const { description, shape } = HIVE_TOOLS.run_tests;
    list.push(tool(
      "run_tests",
      description,
      shape,
      async () => ({ content: [{ type: "text" as const, text: await runTests() }] }),
    ));
  }
  if (tools.addIdea) {
    const addIdea = tools.addIdea;
    const { description, shape } = tools.ideasFor === "card" ? HIVE_TOOLS.add_idea.card : HIVE_TOOLS.add_idea;
    list.push(tool(
      "add_idea",
      description,
      shape,
      async (args) => ({ content: [{ type: "text" as const, text: await addIdea(args) }] }),
    ));
  }
  if (tools.listCards) {
    const listCards = tools.listCards;
    const { description, shape } = HIVE_TOOLS.list_cards;
    list.push(tool(
      "list_cards",
      description,
      shape,
      async () => ({ content: [{ type: "text" as const, text: await listCards() }] }),
    ));
  }
  if (tools.readCard) {
    const readCard = tools.readCard;
    const { description, shape } = HIVE_TOOLS.read_card;
    list.push(tool(
      "read_card",
      description,
      shape,
      async (args) => ({ content: [{ type: "text" as const, text: await readCard(args) }] }),
    ));
  }
  if (tools.addPhases) {
    const addPhases = tools.addPhases;
    const { description, shape } = tools.ideasFor === "card" ? HIVE_TOOLS.add_phases.card : HIVE_TOOLS.add_phases;
    list.push(tool(
      "add_phases",
      description,
      shape,
      async (args) => ({ content: [{ type: "text" as const, text: await addPhases(args) }] }),
    ));
  }
  if (tools.startIdea) {
    const startIdea = tools.startIdea;
    const { description, shape } = HIVE_TOOLS.start_idea;
    list.push(tool(
      "start_idea",
      description,
      shape,
      async (args) => ({ content: [{ type: "text" as const, text: await startIdea(args) }] }),
    ));
  }
  if (tools.editIdea) {
    const editIdea = tools.editIdea;
    const { description, shape } = HIVE_TOOLS.edit_idea;
    list.push(tool(
      "edit_idea",
      description,
      shape,
      async (args) => ({ content: [{ type: "text" as const, text: await editIdea(args) }] }),
    ));
  }
  return list;
}

/** The allowed tool names for a set of hive tools, so they never wait on a permission check. */
export function hiveToolNames(tools: HiveTools): string[] {
  return [
    ...(tools.writeBrief ? ["mcp__hive__write_brief"] : []),
    ...(tools.sizeCard ? ["mcp__hive__size_card"] : []),
    ...(tools.copyLocalFiles ? ["mcp__hive__copy_local_files"] : []),
    ...(tools.setMockup ? ["mcp__hive__set_mockup"] : []),
    ...(tools.setStatus ? ["mcp__hive__set_status"] : []),
    ...(tools.runTests ? ["mcp__hive__run_tests"] : []),
    ...(tools.addIdea ? ["mcp__hive__add_idea"] : []),
    ...(tools.listCards ? ["mcp__hive__list_cards"] : []),
    ...(tools.readCard ? ["mcp__hive__read_card"] : []),
    ...(tools.addPhases ? ["mcp__hive__add_phases"] : []),
    ...(tools.startIdea ? ["mcp__hive__start_idea"] : []),
    ...(tools.editIdea ? ["mcp__hive__edit_idea"] : []),
  ];
}

/**
 * The turn's MCP servers and the tools they're allowed without a permission check: the hive's own, then any stdio
 * servers the request adds, each with the tools it names in `allow` (`mcp__<name>__<tool>`), or all of them
 * (`mcp__<name>`) when it names none. `strictMcp` keeps every server from the person's settings out
 * (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, The browser).
 */
export function mcpOptions(request: Pick<TurnRequest, "hiveTools" | "mcp" | "strictMcp">): {
  mcpServers?: Record<string, McpServerConfig>;
  allowedTools?: string[];
  strictMcpConfig?: boolean;
} {
  const added = Object.entries(request.mcp ?? {});
  const servers: Record<string, McpServerConfig> = {
    ...(request.hiveTools ? { hive: hiveServer(request.hiveTools) } : {}),
    ...Object.fromEntries(added.map(([name, { type, command, args }]) => [name, { type, command, args }])),
  };
  const allowed = [
    ...(request.hiveTools ? hiveToolNames(request.hiveTools) : []),
    ...added.flatMap(([name, server]) => server.allow ? server.allow.map((tool) => `mcp__${name}__${tool}`) : [`mcp__${name}`]),
  ];
  return {
    ...(Object.keys(servers).length > 0 ? { mcpServers: servers, allowedTools: allowed } : {}),
    ...(request.strictMcp ? { strictMcpConfig: true } : {}),
  };
}

/** The tools that write a file, by the names a hook's matcher takes. */
const FILE_TOOLS = "Write|Edit|MultiEdit|NotebookEdit";

/**
 * A turn that may write files in one folder only, or in none. The answer comes from a hook, since auto mode lets a write
 * in `cwd` through without asking `canUseTool`. Anything it can't read is refused.
 */
export function writeOptions(request: Pick<TurnRequest, "cwd" | "writesOnlyIn">): {
  additionalDirectories?: string[];
  hooks?: { PreToolUse: HookCallbackMatcher[] };
} {
  const folder = request.writesOnlyIn;
  if (folder === undefined) return {};
  const allowed = (input: unknown): boolean => {
    const { file_path, notebook_path } = (input ?? {}) as Record<string, unknown>;
    const path = file_path ?? notebook_path;
    try {
      return folder !== null && typeof path === "string" && insideScratch(folder, request.cwd, path);
    } catch {
      return false;
    }
  };
  const why = folder === null ? "This turn writes no files." : `This chat writes files only in its scratch folder, ${folder}.`;
  return {
    ...(folder === null ? {} : { additionalDirectories: [folder] }),
    hooks: {
      PreToolUse: [{
        matcher: FILE_TOOLS,
        hooks: [async (input) => {
          const ok = allowed((input as { tool_input?: unknown }).tool_input);
          return {
            hookSpecificOutput: {
              hookEventName: "PreToolUse",
              permissionDecision: ok ? "allow" : "deny",
              ...(ok ? {} : { permissionDecisionReason: why }),
            },
          };
        }],
      }],
    },
  };
}

/**
 * `@playwright/mcp`'s cli.js, found through the package's own package.json (its `exports` doesn't list cli.js), so
 * the hive runs it with its own Node and never through npx or a shell (docs/specs/2026-12-05-bring-in-martin-s-check-
 * tester-test-data.md, Windows).
 */
export function browserCli(): string {
  const require = createRequire(import.meta.url);
  return join(dirname(require.resolve("@playwright/mcp/package.json")), "cli.js");
}

/**
 * The tester's headless browser: Playwright's MCP server, run with the hive's own Node, headless, with a fresh
 * profile (`--isolated`) and its screenshots and traces in `outputDir`, a folder of the run's own that the hive
 * removes when the run ends. It opens the installed Google Chrome; nothing is downloaded.
 */
export function browserServer(outputDir: string): StdioServer {
  return {
    type: "stdio",
    command: process.execPath,
    args: [browserCli(), "--headless", "--isolated", "--output-dir", outputDir],
    allow: [...BROWSER_TOOLS],
  };
}

/**
 * The browser tools the tester uses on a page, allowed without a permission check. Left out: `browser_run_code_unsafe`,
 * which runs code in the browser server's own process, and `browser_file_upload`, which reads files from the machine:
 * a page the tester opens could ask for either, so `canUseTool` refuses them (BROWSER_REFUSED).
 */
export const BROWSER_TOOLS = [
  "browser_navigate", "browser_navigate_back", "browser_snapshot", "browser_take_screenshot", "browser_click",
  "browser_type", "browser_fill_form", "browser_press_key", "browser_hover", "browser_select_option", "browser_drag",
  "browser_drop", "browser_wait_for", "browser_find", "browser_evaluate", "browser_resize", "browser_tabs",
  "browser_close", "browser_console_messages", "browser_network_requests", "browser_network_request",
  "browser_handle_dialog", "browser_emulate_media",
] as const;

/** The browser tools the tester is refused. */
export const BROWSER_REFUSED = ["browser_run_code_unsafe", "browser_file_upload"] as const;

export function hiveServer(tools: HiveTools) {
  return createSdkMcpServer({ name: "hive", version: "0.1.0", tools: hiveToolList(tools) });
}

/** The passing activity line for a tool call, or null for calls that show up some other way. */
export function describeTool(name: string, input: Record<string, unknown>, cwd: string): string | null {
  const path = (p: unknown) => (typeof p === "string" ? relative(cwd, p).split(sep).join("/") || p : "");
  switch (name) {
    case "AskUserQuestion":
      return null;
    case "mcp__hive__write_brief":
      return "updating the brief…";
    case "mcp__hive__size_card":
      return "sizing the card…";
    case "mcp__hive__copy_local_files":
      return "copying local files…";
    case "mcp__hive__set_mockup":
      return "updating the mockup…";
    case "mcp__hive__run_tests":
      return "running the whole test suite…";
    case "mcp__hive__add_idea":
      return "adding an idea…";
    case "mcp__hive__list_cards":
      return "reading the board…";
    case "mcp__hive__read_card":
      return "reading a card…";
    case "mcp__hive__add_phases":
      return "adding phases…";
    case "mcp__hive__start_idea":
      return "starting an idea…";
    case "mcp__hive__edit_idea":
      return "changing an idea…";
    case "Read":
      return `reading ${path(input.file_path)}…`;
    case "Glob":
    case "Grep":
      return `searching for ${String(input.pattern ?? "")}…`;
    case "Bash":
      return `running ${String(input.command ?? "").slice(0, 80)}…`;
    case "TodoWrite":
    case "TaskCreate":
    case "TaskUpdate":
      return "updating its checklist…";
    default:
      return `using ${name}…`;
  }
}

/**
 * The failure a turn ended on, from what the stream showed (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md):
 * the session's own failed message, the turn's last rejected rate-limit event, and the result's text. Null when the
 * stream showed no API failure.
 */
export function apiErrorOf(
  cause: { error: SDKAssistantMessageError; text: string } | null,
  rateLimit: SDKRateLimitInfo | null,
  resultText: string,
): ApiError | undefined {
  if (cause) return classifyApiError({ error: cause.error, text: cause.text || resultText, rateLimit });
  // No failed message: a rejected event, or Claude Code's words for a limit, still make it a limit.
  const fallback = classifyApiError({ error: "rate_limit", text: resultText, rateLimit });
  return fallback.kind === "limit" ? fallback : undefined;
}

/** The failed message's rate-limit details: transcripts carry them as `apiErrorParams`, which the SDK's type doesn't declare. */
function rateLimitOnMessage(m: unknown): SDKRateLimitInfo | null {
  const info = (m as { apiErrorParams?: { rate_limit_info?: SDKRateLimitInfo } }).apiErrorParams?.rate_limit_info;
  return info && info.status === "rejected" ? info : null;
}

/**
 * Which of an assistant message's blocks are narration: thinking blocks that hold the API's summary of what the session
 * wrote between tool calls, which Claude Code shows as the session's words. Claude Code lists them in
 * `narration_block_indexes`, beside `message`, which the SDK's type (0.3.358) doesn't declare; anything else lists none
 * (docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md, Narration).
 */
function narrationIndexes(m: unknown): Set<number> {
  const indexes = (m as { narration_block_indexes?: unknown }).narration_block_indexes;
  return new Set(Array.isArray(indexes) ? indexes.filter((i): i is number => Number.isInteger(i)) : []);
}

const HOOK_BLOCKED = "UserPromptSubmit operation blocked by hook:";

/**
 * The reason a UserPromptSubmit hook gave for blocking a message, or null for any other message. Claude Code sends it
 * as an informational line whose `prompt_submit_outcome` (beside `content`, not declared by the SDK's type) holds the
 * reason. Its `content` ends with the blocked message itself, which may hold the very secret the hook caught, so only
 * the first line before "Original prompt:" is ever read from it.
 */
export function hookBlockReason(m: SDKMessage): string | null {
  if (m.type !== "system" || m.subtype !== "informational") return null;
  const outcome = (m as { prompt_submit_outcome?: { kind?: unknown; reason?: unknown } }).prompt_submit_outcome;
  const blocked = outcome?.kind === "blocked_by_hook";
  if (!blocked && !m.content.startsWith(HOOK_BLOCKED)) return null;
  if (blocked && typeof outcome.reason === "string" && outcome.reason.trim()) return outcome.reason.trim();
  const words = m.content.startsWith(HOOK_BLOCKED) ? m.content.slice(HOOK_BLOCKED.length) : "";
  return words.split(/Original prompt:/)[0]!.trim().split("\n")[0]!.trim() || "the hook gave no reason";
}

async function sessionHasMessages(sessionId: string, cwd: string): Promise<boolean> {
  try {
    return (await getSessionMessages(sessionId, { dir: cwd })).length > 0;
  } catch {
    return false;
  }
}

export class SdkRunner implements SessionRunner {
  /**
   * `log` is where a stop the session never answered is written (docs/changelog/2026-12-23-stop-never-ends-the-hive.md).
   * `images` gives a message's images their bytes: the ImageStore. Without it, markers go as words.
   */
  constructor(
    private readonly log: (line: string) => void = (line) => console.log(line),
    private readonly images?: ImageSource,
  ) {}

  start(request: TurnRequest, handlers: TurnHandlers): RunningTurn {
    const input = new InputQueue(this.images);
    input.push(request.message);
    let current: ReturnType<typeof query> | null = null;
    let interruptRequested = false;
    // Asks the session to stop and never rejects: the SDK rejects a stop the session didn't answer (the turn ended
    // first, Claude Code exited), and that is only logged.
    const stop = (q: ReturnType<typeof query>) =>
      q.interrupt().then(
        () => undefined,
        (error: unknown) => {
          if (!killed) this.log(`Stopping session ${request.sessionId} got no answer: ${error instanceof Error ? error.message : String(error)}`);
        },
      );
    // kill(): ends the Claude Code process through the SDK's `abortController`, without `interrupt()`'s clean end, so
    // the hive can exit with the turn still marked running (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md,
    // Stopping and handing over). Nothing more reaches the handlers once it's called.
    const abort = new AbortController();
    let killed = false;

    const done = (async (): Promise<TurnOutcome> => {
      // A first turn that failed before creating the session can still start; one that got as far as
      // writing the transcript must resume it (spec: Failures).
      const kept = request.persist !== false;
      const resume = kept && (request.resume || (await sessionHasMessages(request.sessionId, request.cwd)));
      const append = request.extraInstructions
        ? `${request.role.instructions}\n\n${request.extraInstructions}`
        : request.role.instructions;
      // A riding turn's own role's effort wins over the session's role (docs/changelog/2026-12-31-effort-per-role.md).
      const effort = request.effort ?? request.role.effort;
      const q = query({
        prompt: input,
        options: {
          abortController: abort,
          cwd: request.cwd,
          model: request.role.model,
          ...(effort ? { effort } : {}),
          systemPrompt: { type: "preset", preset: "claude_code", append },
          permissionMode: "auto",
          settingSources: [...SETTING_SOURCES],
          includePartialMessages: true,
          // Without it the SDK drops a subagent's text-only messages, and their usage with them: the token count needs
          // every response (docs/specs/2026-11-29-tokens-page-per-card-tokens-agents-and-d.md, Counting a turn).
          forwardSubagentText: true,
          ...mcpOptions(request),
          ...writeOptions(request),
          ...(request.noTools ? { tools: [] } : {}),
          ...(request.outputFormat ? { outputFormat: { type: "json_schema", schema: request.outputFormat } } : {}),
          ...(kept ? {} : { persistSession: false }),
          // `env` replaces the whole environment, so the hive's own is passed on with it. Every session runs your user
          // settings' Playwright MCP headless, so a hive session never opens a Chrome window; your own sessions, which
          // don't get this variable, stay headed. The bundled Claude Code turns the Artifact tools (Artifact, ArtifactData,
          // ArtifactComments) off for SDK entrypoints unless CLAUDE_CODE_ARTIFACT is on, so the hive turns it on. Your
          // own value wins, so CLAUDE_CODE_ARTIFACT=0 turns them off as it does in your own sessions; an empty value
          // would read as off, so it counts as unset. The account's own feature flag and admin policy still apply
          // (docs/specs/2026-12-02-artifact-tools-in-hive-sessions.md). An SDK session gets no task-list tools unless
          // CLAUDE_CODE_ENABLE_TODO_TOOLS is set; naming them in `tools` would replace the default tool set instead.
          // A turn that ends with a report gets HANDS_OFF_ENV, forced over the hive's own values: its background work
          // would end with the turn. Talk turns and project chats keep background tasks. Since Claude Code 2.1.341 a
          // print-mode session stops before it continues another account's session, and the limit hold resumes the same
          // session after you switch account, so CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG is forced on too
          // (docs/changelog/2027-01-01-agent-sdk-0-3-358.md).
          env: {
            ...process.env,
            PLAYWRIGHT_MCP_HEADLESS: "true",
            CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG: "1",
            CLAUDE_CODE_ARTIFACT: process.env.CLAUDE_CODE_ARTIFACT || "1",
            ...(request.taskTools ? { CLAUDE_CODE_ENABLE_TODO_TOOLS: "1" } : {}),
            ...(request.outputFormat ? HANDS_OFF_ENV : {}),
          },
          canUseTool: (toolName, toolInput, { signal }) =>
            handlers.canUseTool(toolName, toolInput, signal),
          ...(resume ? { resume: request.sessionId } : { sessionId: request.sessionId }),
        },
      });
      current = q;
      if (interruptRequested) void stop(q);
      let created = false;
      const markCreated = () => {
        if (!created) {
          created = true;
          handlers.onSessionCreated();
        }
      };
      let outcome: TurnOutcome = { kind: "error", message: "The turn ended without a result." };
      // The session's own message that carried an API failure, and the turn's last rejected rate-limit event.
      let cause: { error: SDKAssistantMessageError; text: string } | null = null;
      let rateLimit: SDKRateLimitInfo | null = null;
      let messageRateLimit: SDKRateLimitInfo | null = null;
      // The turn ended on an error result: a later throw from the iterator doesn't replace it.
      let failedOnResult = false;
      // A UserPromptSubmit hook's reason for blocking the message the next result answers.
      let hookBlock: string | null = null;
      const checklist = new ChecklistReader();
      const tokens = new TokenCounter();
      const openTools = new Set<string>(); // the session's own tool calls still waiting for a result
      try {
        for await (const m of q as AsyncIterable<SDKMessage>) {
          if (killed) break;
          // Every message, the subagents' included, before anything below skips them.
          tokens.message(m);
          if (m.type === "stream_event") {
            const e = m.event as { type: string; delta?: { type: string; text?: string } };
            if (m.parent_tool_use_id === null && e.type === "content_block_delta" && e.delta?.type === "text_delta") {
              handlers.onTextDelta(e.delta.text ?? "");
            }
          } else if (m.type === "assistant") {
            // The transcript grew, the subagents' included: the open feed refetches.
            handlers.onMessage();
            if (m.parent_tool_use_id !== null) continue; // a subagent's message, not the session's
            markCreated();
            if (m.error) {
              // The failure itself, a <synthetic> message in Claude Code's words: kept as the cause, never a chat bubble.
              const text = m.message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
              cause = { error: m.error, text };
              messageRateLimit = rateLimitOnMessage(m) ?? messageRateLimit;
              continue;
            }
            // Cut off mid-stream with no Stop asked: a broken stream, which Claude Code retries, so the retried reply
            // carries the words and the calls. After a Stop, the partial text is what the session said.
            if (m.aborted && !interruptRequested) continue;
            const narration = narrationIndexes(m);
            for (const [index, block] of m.message.content.entries()) {
              if (block.type === "text" && block.text.trim()) handlers.onTextBlock(block.text);
              // What the session wrote before a tool call can arrive only as the API's summary of it: still its words.
              if (block.type === "thinking" && narration.has(index) && block.thinking.trim()) {
                handlers.onTextBlock(block.thinking.trim());
              }
              if (block.type === "tool_use") {
                const input = block.input as Record<string, unknown>;
                handlers.onActivity(describeTool(block.name, input, request.cwd));
                openTools.add(block.id);
                const change = checklist.toolUse(block.name, block.id, input);
                if (change) handlers.onChecklist(change);
              }
            }
          } else if (m.type === "system" && m.subtype === "local_command_output") {
            // A command's own output (`/compact`, `/context`): the session's words in the chat, with no tokens.
            if (m.content.trim()) handlers.onTextBlock(m.content);
          } else if (m.type === "user") {
            handlers.onMessage();
            // Tool results: only a held TaskCreate's or TaskUpdate's matters (docs/specs/2026-11-28-build-lane-checklist.md).
            if (m.parent_tool_use_id !== null || typeof m.message.content === "string") continue;
            const results = m.message.content.flatMap((block) => (block.type === "tool_result" ? [block] : []));
            for (const block of results) {
              // The structured result belongs to the message's one tool result; with several, it can't be told apart,
              // and the reader falls back on the result's text.
              const structured = results.length === 1 ? m.tool_use_result : undefined;
              const resultText = typeof block.content === "string"
                ? block.content
                : (block.content ?? []).map((part) => (part.type === "text" ? part.text : "")).join("\n");
              const change = checklist.toolResult(block.tool_use_id, structured, block.is_error === true, resultText);
              if (change) handlers.onChecklist(change);
            }
            // A tool's line ends with its result, once no call of the session's own is still open.
            for (const block of results) openTools.delete(block.tool_use_id);
            if (results.length > 0 && openTools.size === 0) handlers.onActivity(null);
          } else if (m.type === "rate_limit_event") {
            // The last rejected one counts: it names the limit and when it resets.
            if (m.rate_limit_info.status === "rejected") rateLimit = m.rate_limit_info;
          } else if (m.type === "system" && m.subtype === "informational") {
            hookBlock = hookBlockReason(m) ?? hookBlock;
          } else if (m.type === "result") {
            const blockedBy = hookBlock;
            hookBlock = null;
            if (interruptRequested) {
              outcome = { kind: "ok", interrupted: true };
            } else if (blockedBy !== null) {
              // The message never reached the session, so this result, a "success" of no turns, carries no work. A
              // report an earlier result of the turn brought stands (docs/changelog/2026-12-10-upstream-through-013e445.md).
              markCreated();
              if (!(outcome.kind === "ok" && outcome.report !== undefined)) {
                outcome = { kind: "error", message: `A UserPromptSubmit hook blocked the message: ${blockedBy}`, blockedByHook: blockedBy };
                failedOnResult = true;
              }
            } else if (m.subtype === "success" && !m.is_error) {
              markCreated();
              // Only structured_output counts as a report: a session that can't fill the schema still ends in
              // "success" with none (docs/architecture/sessions.md, Role reports). A report an earlier result of the
              // turn brought stands when a later one, such as a queued follow-up's, brings none
              // (docs/changelog/2026-12-23-pasted-images.md).
              const earlier: unknown = outcome.kind === "ok" ? outcome.report : undefined;
              outcome = { kind: "ok", report: m.structured_output !== undefined ? m.structured_output : earlier };
            } else {
              // An error result ends the turn as an error at once: "success" with is_error carries an API error's text.
              const text = m.subtype === "success" ? m.result : m.errors?.join("; ") || m.subtype;
              const apiError = apiErrorOf(cause, rateLimit ?? messageRateLimit, text);
              outcome = { kind: "error", message: text || cause?.text || m.subtype, ...(apiError ? { apiError } : {}) };
              failedOnResult = true;
            }
            // Messages sent mid-turn may still be queued, each producing its own result.
            if (!m.queued_turn_count) input.end();
          }
        }
      } catch (error) {
        if (interruptRequested || killed) {
          outcome = { kind: "ok", interrupted: true };
        } else if (!failedOnResult) {
          // "Claude Code returned an error result: …" after the error result keeps the result's outcome and its cause.
          const message = error instanceof Error ? error.message : String(error);
          const apiError = cause ? apiErrorOf(cause, rateLimit ?? messageRateLimit, message) : undefined;
          outcome = { kind: "error", message, ...(apiError ? { apiError } : {}) };
        }
      } finally {
        input.end();
        if (!killed) handlers.onActivity(null);
      }
      // A stopped or failed turn records what it streamed too.
      return { ...outcome, usage: tokens.usage() };
    })();

    return {
      push: (text) => input.push(text),
      interrupt: async () => {
        interruptRequested = true;
        if (current) await stop(current);
      },
      kill: () => {
        killed = true;
        input.end();
        abort.abort();
      },
      done,
    };
  }
}
