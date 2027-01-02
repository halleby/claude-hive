// A hive to look at (docs/changelog/2026-12-23-look-at-every-page.md): the hive's own code on a fake session runner,
// with a card in every lane, three throwaway repos, and a database in memory. No Claude session can start, and your
// hive's data and port aren't touched.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PRICES, type ProjectColor, type ProjectIcon, type RemoteInfo } from "@hive/shared";
import { createApp } from "../app";
import { ProjectChats } from "../chats";
import { HiveDb } from "../db";
import { MachineLog } from "../machine";
import { EventHub } from "../events";
import * as git from "../git";
import { Hive } from "../hive";
import { Next, ORDER_SETTING } from "../next";
import { Notifier, Presence } from "../notifications";
import { fakeApps } from "../preview/apps";
import { ChromeCamera } from "../preview/mockupShot";
import { fakePorts } from "../preview/ports";
import type { RemoteAccess } from "../remote/access";
import { RestartGate } from "../restart/gate";
import { Rulebooks } from "../rulebook";
import { listRoles, listShared, loadRole } from "../sessions/roles";
import type { TurnUsage } from "../sessions/types";
import {
  FakeProbe, FakeRunner, FakeSender, FakeSounds, FakeUsageSource, makeRepo, makeSpecFormat, okUsageRead, removeTemp, settle,
  waitFor, withResult, DIFFERENCES_NONE, type FakeTurn,
} from "../testing";
import { UsageService } from "../usage";
import { LimitHold } from "../usage/limitHold";
import { SubscriptionStore } from "../usage/subscriptions";

/** The hive's own port: a look server never takes it. */
const HIVE_PORT = 4317;

export interface Look {
  url: string;
  /** Each page by a short name, such as `tryit`, with its path. */
  pages: Record<string, string>;
  close(): Promise<void>;
}

const BRIEF = {
  problem: "The printer font is too small for some users, and the size is fixed for every printer.",
  whoItsFor: "People who read labels at arm's length, in the packing room.",
  whatDoneLooksLike: [
    "Each printer has its own font size, from 8 to 48", "A new printer starts at 12", "The preview shows the size before you print",
  ],
  outOfScope: ["Fonts other than the built-in one"],
  openPoints: [],
};
const PLAN = {
  status: "done", blockedReason: null,
  steps: [
    { title: "Add the setting", detail: "A size per printer, in `src/fonts.ts`.", chunk: "core", check: "unit test" },
    { title: "Show it in the print dialog", detail: "A number field beside the printer's name.", chunk: "page", check: "component test" },
  ],
  chunks: [
    { name: "core", owns: ["src/fonts.ts"], model: "opus" },
    { name: "page", owns: ["src/PrintDialog.tsx"], model: "sonnet" },
  ],
  tests: ["clamps to 8–48", "keeps the size after a restart"],
};
const BUILT = {
  status: "done", blockedReason: null, summary: "Added a font size per printer, with a field in the print dialog.",
  departures: [{ step: "Show it in the print dialog", what: "Used the existing number field.", why: "It already clamps." }],
  issues: [], decisions: [{ what: "Half sizes round down", alternative: "Refuse a half size in the field" }],
};
const setUp = (port: number) => ({
  status: "done", blockedReason: null, installed: "npm install",
  start: [{ what: "the app", command: `PORT=${port} npm run dev`, url: `http://localhost:${port}` }],
  test: "npm test", shared: ["the Postgres database in .env"], notes: "", data: { kind: "worktree", where: ".hive-data/" },
});
const LABEL_PATH = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 160" font-family="sans-serif" font-size="13">
<g fill="none" stroke="#333"><rect x="10" y="60" width="80" height="40"/><rect x="220" y="15" width="90" height="40"/>
<rect x="220" y="105" width="90" height="40"/><path d="M90 80h60M150 80V35h70M150 80v45h70"/></g>
<text x="34" y="84">Label</text><text x="246" y="39">Zebra</text><text x="242" y="129">Brother</text></svg>`;
const REVIEWED = { status: "done", blockedReason: null, summary: "The code matches the spec.", bugs: [], issues: [] };
const SEEDED = {
  status: "done", blockedReason: null, summary: "Two printers.",
  made: ["Two printers, Zebra and Brother", "The login demo / demo"], where: ".hive-data/",
};
const TESTED = {
  status: "done", blockedReason: null, summary: "Checked in a browser.", mockup: "", issues: [], shared: [],
  bullets: [
    { n: 1, result: "pass", evidence: "Set 24. The preview grew." },
    { n: 2, result: "cant-verify", evidence: "I can't restart the app from the browser." },
  ],
};

const DIFFERENCES = `## Differences from the brief

- **Out of scope**
  - Brief: The print preview stays as it is.
  - Spec: The print preview uses the printer's font size.
  - Why: Otherwise the preview and the paper differ.
- **What done looks like**
  - Brief: The size runs from 8 to 24 pt.
  - Spec: The size runs from 8 to 48 pt.
  - Settled: You asked for 48 in the Spec chat.
`;

const specText = (title: string) => withResult(`# ${title}

## Outcome

**What you get:**

- Each printer has its own font size.
- A new printer starts at 12.

**How to verify:**

- Open the print dialog and set the size to 24. The preview grows. Checked by: the tester.
- Restart the app. The size is still 24. Checked by: the tester.
- Set 49. The field says "8 to 48". Checked by: a test, \`src/fonts.test.ts\`.
- Print a label and read it from two metres. Checked by: you.

## Key decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Where the size lives | On the printer (new) | Two printers often stand side by side |
| Limits | 8 to 48 | The printer's own range |

## Design

The size is stored in \`printers.font_size\`. \`renderLabel()\` reads it.

\`\`\`ts
export function clampSize(size: number): number {
  return Math.min(48, Math.max(8, Math.round(size)));
}
\`\`\`

### Storage

One integer column, 12 by default.
`).replace(DIFFERENCES_NONE, DIFFERENCES);

/** Seeds the hive and serves its page on 127.0.0.1. `port` 0 takes a free one. `pageDir` is the built page. */
export async function startLook({ port, pageDir, log = () => {} }: {
  port: number; pageDir: string; log?: (message: string) => void;
}): Promise<Look> {
  if (port === HIVE_PORT) throw new Error(`Port ${HIVE_PORT} is the hive's own. Pick another.`);
  const db = new HiveDb(":memory:");
  const hub = new EventHub();
  const runner = new FakeRunner();
  runner.holdSetup = true;
  const format = makeSpecFormat();
  const dataDir = mkdtempSync(join(tmpdir(), "hive-look-"));
  const roots: string[] = [];
  const quiet = () => {};
  const role = (name: string) => loadRole(name);
  const limit = new LimitHold({ db, log: quiet });
  const gate = new RestartGate();
  const usage = new UsageService({
    source: Object.assign(new FakeUsageSource(), { reads: Array.from({ length: 50 }, () => okUsageRead(43, 61)) }),
    hub, subscriptions: new SubscriptionStore(db),
  });
  const rulebooks = new Rulebooks({ db, hub, git, roleOrder: () => [], log: quiet, gate });
  const chats: ProjectChats = new ProjectChats({
    db, hub, runner, role, gate, limit, addIdea: (chatId, title, text) => hive.addIdeaFromChat(chatId, title, text),
    filesDir: join(dataDir, "chats"),
  });
  // The card in Check holds the phone, for its icon on Home.
  let phoneFolder: string | null = null;
  const hive: Hive = new Hive({
    phoneLock: { holder: () => phoneFolder, onChange: () => {} },
    db, hub, git, runner, probe: new FakeProbe(), role, listRoles: () => listRoles(), listShared: () => listShared(), log: quiet,
    specFormatDir: format.dir, ports: fakePorts(), apps: fakeApps(), chats, limit, gate, dataDir, camera: new ChromeCamera(),
  });
  const presence = new Presence();
  const next = new Next({
    db, hub, runner, role, limit, gate, board: () => hive.nextBoard(), start: (id) => hive.startFromNext(id),
    add: (projectId, title, text) => hive.createCard(projectId, title, text).id, cwd: dataDir, log: quiet,
    notes: async () => ({ files: [], commits: [], changelog: [] }), timer: () => () => {},
  });

  // ---------- the fake sessions ----------

  const turnsOf = (name: string, id: string) =>
    runner.turns.filter((t) => t.request.role.name === name && t.request.cwd === hive.card(id).worktreePath);
  const turnOf = async (name: string, id: string): Promise<FakeTurn> => {
    await waitFor(() => turnsOf(name, id).length > 0);
    return turnsOf(name, id).at(-1)!;
  };
  /** A turn whose session has started, as the page then shows it. */
  const begun = async (name: string, id: string): Promise<FakeTurn> => {
    const turn = await turnOf(name, id);
    turn.handlers.onSessionCreated();
    return turn;
  };
  // What a turn used: more the longer its instructions are, so the figures differ by role and stay the same by run.
  const used = ({ request }: FakeTurn): TurnUsage => {
    const size = request.message.length + (request.role.name.length * 997) % 6000;
    const model = PRICES.find((p) => p.family.toLowerCase() === request.role.model)?.id ?? PRICES[0]!.id;
    return { own: { [model]: { input: size, cacheWrite: size * 9, cacheWrite1h: 0, cacheRead: size * 160, output: size * 4 } }, subagents: [] };
  };
  const ends = (turn: FakeTurn) => turn.end({ kind: "ok", usage: used(turn) });
  const reports = (turn: FakeTurn, report: unknown) => turn.end({ kind: "ok", report, usage: used(turn) });
  const says = (turn: FakeTurn, status: "ready") => turn.request.hiveTools!.setStatus!({ status });
  const ask = async (turn: FakeTurn, question: string, header: string, options: { label: string; description: string }[]) => {
    void turn.handlers.canUseTool("AskUserQuestion", { questions: [{ question, header, multiSelect: false, options }] }, new AbortController().signal);
    await settle();
  };
  const ended = new Set<FakeTurn>();
  const once = async (turn: FakeTurn | undefined, report: unknown) => {
    if (!turn || ended.has(turn)) return;
    ended.add(turn);
    await reports(turn, report);
  };
  // Setups run one at a time beside the lanes, and Check starts its seeder and tester when it's ready for them, so each
  // is ended as it starts.
  const byItself = setInterval(() => {
    for (const turn of runner.setupTurns) {
      const id = db.listCards().find((c) => c.worktreePath === turn.request.cwd)?.id;
      if (id) void once(turn, setUp(hive.card(id).port ?? 5200));
    }
    for (const turn of runner.turns) {
      if (turn.request.role.name === "seeder") void once(turn, SEEDED);
      if (turn.request.role.name === "tester") void once(turn, TESTED);
    }
  }, 50);

  const project = async (name: string, color: ProjectColor, icon: ProjectIcon, about?: string): Promise<string> => {
    const repo = makeRepo();
    const root = join(dirname(repo.root), `look-${process.pid}-${roots.length}`, name);
    mkdirSync(dirname(root), { recursive: true });
    renameSync(repo.root, root);
    roots.push(dirname(root));
    writeFileSync(join(root, "TODO.md"), "- [ ] Export to CSV\n");
    if (about) writeFileSync(join(root, "README.md"), `# ${name}\n\n${about}\n`);
    execFileSync("git", ["-C", root, "add", "-A"]);
    execFileSync("git", ["-C", root, "commit", "-q", "-m", "Add the to-do list"]);
    await hive.addProject(root);
    const added = hive.board().projects.find((p) => p.name === name)!;
    hive.updateProject(added.id, { color, icon });
    return added.id;
  };

  // ---------- one card, lane by lane ----------

  const refine = async (projectId: string, title: string, text: string) => {
    const { id } = hive.createCard(projectId, title, text);
    await hive.moveCard(id, "refine");
    const owner = await begun("product-owner", id);
    owner.handlers.onTextBlock(
      "I read the print code. Today one size, 12, is set in `src/fonts.ts` for all printers.\n\nThe draft brief is on the " +
        "right. **One thing to settle:** is the size per printer, or for all printers?",
    );
    await owner.request.hiveTools!.writeBrief!({ title, ...BRIEF });
    await owner.request.hiveTools!.sizeCard!({
      size: "small", sizeReason: "One setting and one field.", route: "mockup", routeReason: "A new field you will see.",
    });
    return { id, owner };
  };
  const refined = async (projectId: string, title: string, text = "The font is too small. Make it adjustable.") => {
    const { id, owner } = await refine(projectId, title, text);
    await says(owner, "ready");
    await ends(owner);
    return id;
  };
  /** In Spec, with the writer done and its first review waiting for a report. */
  const written = async (projectId: string, title: string) => {
    const id = await refined(projectId, title);
    await hive.good(id, { skipMockup: true });
    const writer = await begun("spec-writer", id);
    writeFileSync(join(hive.card(id).worktreePath!, hive.card(id).spec!.path), specText(title));
    writer.handlers.onTextBlock("The spec is written. I chose one integer column over a settings file, since the printers table already exists.");
    await says(writer, "ready");
    await ends(writer);
    return id;
  };
  const reviewed = async (projectId: string, title: string, findings: unknown[] = []) => {
    const id = await written(projectId, title);
    await reports(await turnOf("spec-reviewer", id), {
      status: "done", blockedReason: null, summary: "Clear.", findings,
      retelling: "Each printer gets its own label font size, stored on the printer and read when a label is drawn. The size runs from 8 to 48 and a new printer starts at 12. The print preview uses the printer's size, so it matches the paper. A size outside the range is clamped.",
    });
    await settle();
    return id;
  };
  const planning = async (projectId: string, title: string) => {
    const id = await reviewed(projectId, title);
    await hive.signoff(id);
    await begun("planner", id);
    return id;
  };
  const building = async (projectId: string, title: string) => {
    const id = await planning(projectId, title);
    await reports(await turnOf("planner", id), PLAN);
    const developer = await begun("developer", id);
    developer.handlers.onChecklist({
      kind: "replace",
      items: [
        { id: "1", text: "Add the setting", status: "completed" },
        { id: "2", text: "Show it in the print dialog", status: "in_progress" },
        { id: "3", text: "Run the tests", status: "pending" },
      ],
    });
    developer.handlers.onTextBlock("The setting is in. Now the field in the print dialog.");
    developer.handlers.onActivity("Editing src/PrintDialog.tsx");
    return id;
  };
  const checking = async (projectId: string, title: string) => {
    const id = await building(projectId, title);
    await reports(await turnOf("developer", id), BUILT);
    await turnOf("reviewer", id);
    return id;
  };
  const checked = async (projectId: string, title: string) => {
    const id = await checking(projectId, title);
    await reports(await turnOf("reviewer", id), REVIEWED);
    // Check starts an app and runs git many times: on a computer with other work it takes longer than one wait.
    await waitFor(() => hive.card(id).lane === "tryit", 120_000).catch(() => {
      const { lane, state, chat } = hive.card(id);
      const said = chat.slice(-3).map((line) => ("text" in line ? line.text : line.kind)).join(" | ");
      throw new Error(`"${title}" didn't reach Try it: ${lane}, ${state}. ${said}`);
    });
    return id;
  };

  // ---------- the board ----------

  const pages: Record<string, string> = {
    home: "/", board: "/board", next: "/next", projects: "/projects", settings: "/settings", usage: "/usage", stats: "/stats", computer: "/computer",
    bin: "/bin", roles: "/roles/developer",
  };
  const cards: Record<string, string> = {};
  const card = async (name: string, make: () => Promise<string> | string) => {
    const id = await make();
    cards[name] = id;
    pages[name] = `/cards/${id}`;
    log(`Seeded ${name}`);
    return id;
  };

  const flux = await project("flux", "blue", "printer",
    "flux prints shipping labels from a desk, a phone or a script. It picks the right printer by itself, keeps the last month " +
      "of labels, and prints one again with a press.");
  const press = await project("press-room", "green", "wrench");
  const notes = await project("notes", "orange", "book-open", "Notes you write in Markdown, kept as plain files in a folder of your own.");
  // A project with nothing in it yet.
  const quietly = await project("recipes", "teal", "cooking-pot");

  await card("idea", () => hive.createCard(flux, "Export the label history to CSV",
    "Let me download the last month of labels as a CSV file, with the printer and the time.").id);
  await card("idea2", () => hive.createCard(press, "Paper size presets", "A list of paper sizes to pick from, in place of two number fields.").id);
  await card("refineAsk", async () => {
    const { id, owner } = await refine(flux, "Printer font size", "The printer font is too small for some users. Make it adjustable.");
    await ask(owner, "Should the size be per printer, or one size for all printers?", "Scope", [
      { label: "Per printer (Recommended)", description: "Two printers often stand side by side with different labels." },
      { label: "One for all", description: "One setting in Preferences." },
    ]);
    return id;
  });
  await card("refineReady", () => refined(press,
    "Remember the last used printer in the print dialog, also after a restart of the app on another computer", "The dialog forgets my printer."));
  await card("mockup", async () => {
    const id = await refined(notes, "Dark mode for the reading view", "Reading at night is too bright.");
    await hive.good(id, { skipMockup: false });
    const designer = await begun("designer", id);
    const folder = /docs\/mockups\/[\w-]+/.exec(designer.request.message)![0];
    for (const version of ["a-slider", "b-field"]) {
      const at = join(hive.card(id).worktreePath!, folder, version);
      mkdirSync(at, { recursive: true });
      writeFileSync(join(at, "index.html"), `<!doctype html><title>${version}</title><h1>${version}</h1>`);
    }
    await designer.request.hiveTools!.setMockup!({
      versions: [
        { name: "A · Slider in the print dialog", page: `${folder}/a-slider/index.html` },
        { name: "B · Field in the printer settings", page: `${folder}/b-field/index.html` },
      ],
    });
    designer.handlers.onTextBlock("Two versions: a slider and a field.");
    await says(designer, "ready");
    await ends(designer);
    return id;
  });
  await card("spec", () => reviewed(flux, "Queue limit per printer"));
  // A small card takes a recommended answer by itself, and only you give the other.
  for (const [name, title, mark] of [["specAsk", "Print two copies by default", ""], ["specDecided", "Print in the background", " (Recommended)"]] as const) {
    await card(name, async () => {
      const id = await reviewed(press, title, [{
        kind: "decision", where: "Key decisions: what do existing printers get?", stakes: "Old printers change on the next print.",
        category: "ux", options: ["Keep one copy", "Two copies"],
      }]);
      // The spec writer brings the review's decision to you.
      await ask(await turnOf("spec-writer", id), "What do existing printers get?", "Printers", [
        { label: `Keep one copy${mark}`, description: "Nothing changes for them." },
        { label: "Two copies", description: "All printers behave the same." },
      ]);
      return id;
    });
  }
  await card("plan", () => planning(notes, "Search in all notebooks"));
  await card("build", () => building(flux, "Label preview before print"));
  await card("buildStopped", async () => {
    const id = await building(press, "Printer status in the header");
    await (await turnOf("developer", id)).end({ kind: "error", message: "The session ended before it returned a report." });
    return id;
  });
  await card("check", () => checking(notes, "Tags in the side bar"));
  phoneFolder = hive.card(cards.check!).worktreePath;
  await card("tryit", () => checked(flux, "Zebra printers print sideways"));
  await card("ship", async () => {
    const id = await checked(notes, "Undo for deleted notes");
    await hive.accept(id);
    return id;
  });
  await card("paused", async () => {
    const id = await planning(flux, "Barcode under the text");
    await hive.pause(id);
    return id;
  });
  await card("done", async () => {
    const id = await written(press, "Printer names in the log");
    await hive.drop(id);
    return id;
  });
  // Ideas behind the ranked one: one Next hasn't placed, and one that waits for a card in Build.
  hive.createCard(flux, "Warn before the label roll runs out", "Count the labels since the last roll, and say so at fifty left.");
  hive.createCard(flux, "Show the preview on the phone too", "The same preview, before a print from the phone.", null, undefined, [cards.build!]);
  // Older chats, each with its one reply.
  for (const question of ["How does a label get its size?", "Could we print without the driver?", "What would a phone app need from the print queue, and which parts of it are there already?"]) {
    chats.create(flux, question);
    await settle();
    const replies = runner.turns.at(-1)!;
    replies.handlers.onSessionCreated();
    replies.handlers.onTextBlock("The size is set in `src/fonts.ts`, and the driver only passes it on.");
    await ends(replies);
  }
  const chat = chats.create(flux, "Which printers do we support today?").id;
  await settle();
  const talk = runner.turns.at(-1)!;
  talk.handlers.onSessionCreated();
  talk.handlers.onTextBlock(
    "Three: Zebra ZD421, Brother QL-820 and any printer Windows lists.\n\n| Printer | Driver |\n| --- | --- |\n" +
      "| Zebra | ZPL, in `src/zpl.ts` |\n| Brother | Raster |\n\nI drew how a label reaches each, and put the full list in a table.",
  );
  const scratch = join(dataDir, "chats", chat);
  mkdirSync(join(scratch, "tables"));
  writeFileSync(join(scratch, "label-path.svg"), LABEL_PATH);
  writeFileSync(join(scratch, "label-path.html"), "<!doctype html><title>Label path</title><h1>How a label reaches a printer</h1>");
  writeFileSync(join(scratch, "tables", "printers-and-their-drivers.csv"), "Printer,Driver\nZebra,ZPL\nBrother,Raster\n".repeat(60));
  await ends(talk);
  const asking = chats.create(press, "Should the header show ink levels?").id;
  await settle();
  const asks = runner.turns.at(-1)!;
  asks.handlers.onSessionCreated();
  await ask(asks, "Which printers should show their ink?", "Ink", [
    { label: "All of them", description: "Two printers don't report it, and would show a dash." },
    { label: "Only those that report it (Recommended)", description: "Three of five do." },
  ]);

  // The bin: a card whose developer Delete stopped, an idea with one that waits for it, and one that was on its own.
  const binned = async (id: string, also: string[] = []) => {
    await hive.binCard(id, also);
    await settle();
  };
  await binned(await building(notes, "Share a note by link"));
  const first = hive.createCard(flux, "Printer groups", "Group printers by room.").id;
  const second = hive.createCard(flux, "Print to a whole group", "Send one label to every printer of a group.", null, undefined, [first]).id;
  await binned(first, [second]);
  clearInterval(byItself);

  Object.assign(pages, {
    project: `/projects/${flux}`, projectAsk: `/projects/${press}`, projectQuiet: `/projects/${quietly}`,
    ideas: `/projects/${flux}/ideas`, chat: `/projects/${flux}/chat/${chat}`, chatAsk: `/projects/${press}/chat/${asking}`,
    history: `/cards/${cards.tryit}/history`, sessions: `/cards/${cards.tryit}/sessions`, tokens: `/cards/${cards.tryit}/tokens`,
  });
  db.setSetting(ORDER_SETTING, {
    order: [
      { cardId: cards.idea, reason: "The history table is already on main." },
      { cardId: cards.idea2, reason: "Small, and nothing waits for it." },
    ],
    suggestions: [{
      id: "s1", projectId: flux, title: "Export to CSV", text: "The label history has no way out of the app. A CSV file would do.",
      source: "TODO.md: Export to CSV",
    }],
    rankedAt: new Date().toISOString(), basis: "x", line: null,
  });
  usage.start();

  // ---------- the page ----------

  // The app's guard checks the port a request names, so the port is taken before the app is made.
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });
  const at = (server.address() as AddressInfo).port;
  const notifier = new Notifier({ hive, chats, db, hub, sender: new FakeSender(), sounds: new FakeSounds(), presence, ports: [at], hivePort: at });
  // Settings' paired phones, to look at: nothing listens for a phone, and a press on them does nothing.
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const remote: RemoteInfo = {
    on: true, address: "https://100.64.0.1:4317", problem: null, pairing: null, certificate: null,
    phones: [
      { id: "a", name: "Android · Chrome", pairedAt: daysAgo(20), lastSeenAt: daysAgo(0), app: "installed", notifications: "on" },
      { id: "b", name: "iPhone · Safari", pairedAt: daysAgo(200), lastSeenAt: daysAgo(120), app: null, notifications: "not-asked", expired: true },
    ],
  };
  const phones = { info: () => remote, current: () => null } as unknown as RemoteAccess;
  // An hour of a made-up computer's load, with a phone on adb.
  const load = { at: Date.now() - 3_600_000, busy: 0, idle: 0, memory: 0 };
  const machine = new MachineLog({
    cpus: () => [{ times: { user: load.busy, nice: 0, sys: 0, irq: 0, idle: load.idle } }],
    totalmem: () => 32 * 2 ** 30, freemem: () => (1 - load.memory) * 32 * 2 ** 30, platform: "linux", now: () => load.at,
  });
  for (let i = 0; i < 720; i++) {
    const cpu = 22 + 14 * Math.sin(i / 40) + (i > 300 && i < 380 ? 50 : 0) + 6 * Math.sin(i / 3);
    load.at += 5000;
    load.busy += cpu;
    load.idle += 100 - cpu;
    load.memory = 0.68 + 0.08 * Math.sin(i / 110) + (i > 320 ? 0.06 : 0);
    machine.sample();
  }
  const adb = {
    status: () => ({
      found: true, settled: true, error: null,
      devices: [{ serial: "LOOK", state: "device", transport: "wireless" as const, model: null }],
    }),
  };
  server.on("request", createApp(hive, hub, { machine, adb, remote: phones, ports: [at], pageDir, chats, usage, notifier, presence, rulebooks, next }));

  return {
    url: `http://127.0.0.1:${at}`,
    pages,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      usage.stop();
      hive.close();
      db.close();
      format.cleanup();
      for (const root of [...roots, dataDir]) removeTemp(root);
    },
  };
}
