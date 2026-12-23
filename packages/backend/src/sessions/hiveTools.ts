// The hive's own tools: their names, descriptions and input shapes, with no SDK in sight. sdkRunner.ts wraps them
// with the SDK's tool(), and the Role prompts page shows the same definitions (docs/specs/2026-11-27-role-prompts-page.md).
import { z } from "zod";
import { CARD_SIZES, SKIP_LANES, type RoleTool } from "@hive/shared";

export const briefShape = {
  title: z.string().describe("A short name for the card"),
  problem: z.string().describe("The problem, in a sentence or two"),
  whoItsFor: z.string().describe("Who it's for"),
  whatDoneLooksLike: z.array(z.string()).describe("What done looks like, as short bullets"),
  outOfScope: z.array(z.string()).describe("What is out of scope, as short bullets"),
  openPoints: z.array(z.string()).describe("What is still open; empty when nothing is"),
  // docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, The result, in the brief and the spec
  result: z.object({
    what: z.string().describe("What the card delivers, in a few words. A code card's is \"The app\", or a path in the repo"),
    goesTo: z.string().describe("Where it goes: a link, a path in the repo, or words"),
    steps: z.array(z.object({
      name: z.string().describe("The step outside the repo, in one line: what happens, and where"),
      when: z.enum(["yes", "build", "after"]).describe(
        "yes: it waits for the person's yes, in Try it; build: it runs in Build, with no yes; after: it runs after the " +
          "landing, such as a deploy"),
    })).describe("Each step outside the repo, in order; empty when the result lands with the commit"),
  }).describe("What the card delivers, where it goes, and each step outside the repo with when it runs"),
};

export const sizeShape = {
  size: z.enum(CARD_SIZES).describe("The card's size, by the size guide in your first message"),
  sizeReason: z.string().describe("Why this size, in one line"),
  route: z.enum(["mockup", "spec"]).describe(
    "The route you recommend out of Refine: mockup, on to Mockup; spec, skip Mockup and go on to Spec"),
  routeReason: z.string().describe("Why this route, in one line: the person reads it at the top of the brief"),
  skip: z.array(z.object({
    lane: z.enum(SKIP_LANES).describe("plan, check or tryit"),
    reason: z.string().describe("Why this lane doesn't fit the card, in one line"),
  })).optional().describe(
    "The lanes you recommend leaving out besides Mockup, each with its reason; list only lanes that don't fit the card. " +
      "Leave it out, or send [], for none"),
};

export const copyShape = {
  paths: z.array(z.string()).describe("Paths relative to the checkout, as the list gave them; a folder ends with /"),
};

export const mockupShape = {
  page: z.string().optional().describe(
    "The HTML page to open first, relative to your working folder, inside the card's mockup folder: " +
      "docs/mockups/<card>/index.html"),
  link: z.string().optional().describe("An https link to a mockup made elsewhere, such as a Claude Design link"),
  versions: z.array(z.object({
    name: z.string().describe("The version's short name, shown on the page: \"A · Slider in the print dialog\""),
    page: z.string().describe(
      "Its first HTML page, relative to your working folder, inside its own subfolder of the card's mockup folder: " +
        "docs/mockups/<card>/a-slider/index.html"),
  })).optional().describe(
    "Two or more versions for a real choice, each in its own subfolder of the card's mockup folder; the person picks " +
      "one with Pick a version"),
};

export const statusShape = {
  status: z.enum(["ready", "waiting"]).describe(
    "ready: you think the person can move the card on. waiting: you want their reply first"),
  waitingFor: z.string().optional().describe("For waiting: what you need from them, in a few words on one line"),
};

// The same words roles/idea-draft.md uses, so both ways of making an idea give the same kind of text
// (docs/specs/2026-12-08-project-chat-adds-ideas-when-you-ask.md, The tool).
export const addIdeaShape = {
  title: z.string().describe("A short name for the card, a few words"),
  text: z.string().describe(
    "A few sentences: the problem, and what to do about it, in the person's own words where you can. No sections, no " +
      "lists of requirements, no design"),
};

export const HIVE_TOOLS = {
  write_brief: {
    description: "Replace the card's brief with this one. Send every section each time; lists may be empty.",
    shape: briefShape,
  },
  size_card: {
    description:
      "Record the card's size and the route you recommend out of Refine. Call it before your first set_status ready, " +
      "whether or not you asked anything, and again whenever the size or the route changes, before set_status. Both " +
      "reasons are one line each. In skip, list only the lanes (plan, check, tryit) that don't fit the card, each with " +
      "its reason; the person's switches start from it. It answers with what past cards of that size took.",
    shape: sizeShape,
  },
  copy_local_files: {
    description:
      "Copy git-ignored files or folders from the person's checkout into this worktree. Existing files are kept; " +
      "folders are copied file by file. Returns one line per path: copied, kept, or refused with the reason.",
    shape: copyShape,
  },
  set_mockup: {
    description:
      "Name the card's current mockup, which the card page links to. Set exactly one of page, link and versions. A " +
      "page is a .html file relative to your working folder, inside the card's mockup folder; a link is an https URL; " +
      "versions are two or more, each with a name and a first page in its own subfolder of the card's mockup folder " +
      "(lowercase letters, digits and hyphens). Each call replaces the current mockup. Call it again whenever the page " +
      "to open changes.",
    shape: mockupShape,
  },
  set_status: {
    description:
      "Say where the card stands as your turn ends; the person sees it on Home and the card page without reading the " +
      "chat. Call it once the turn's work is done, after any other hive tool, and then write your reply: the reply " +
      "comes last, after every tool call, because what you write before a tool call can reach the person only as a " +
      "short summary. ready: you think your work is ready for the person " +
      "to move the card on. waiting: you want their reply first, as after they chat about one of your questions; say " +
      "what you're waiting for in waitingFor. Each call replaces the one before. It never moves the card.",
    shape: statusShape,
  },
  run_tests: {
    description:
      "Run the project's whole test suite in this worktree, with the command the setup found. The hive runs one full " +
      "suite at a time across all its cards, since two at once slow each other down until tests fail on their time " +
      "limits. It answers with the result, or after a few minutes with where the run stands: call it again to go on " +
      "waiting for the same run. Your turn's end stops it. Run single test files yourself.",
    shape: {},
  },
  // The whole add rule rides here, since every turn sends it and a chat keeps the instructions of its first turn.
  add_idea: {
    description:
      "Add one idea to this project's Ideas lane, as a new card that carries a copy of this chat. Call it only when " +
      "the person asks in words to add something as an idea. Their ask permits this one change, whatever your " +
      "instructions say about changing nothing or about Make it an idea. Call it once for each idea they name. Never " +
      "offer an idea, and never ask whether to add one. It sets no Waits for and starts nothing. It answers with the " +
      "card it added, or why it added none. After the calls, your reply names each idea added and each idea refused.",
    shape: addIdeaShape,
  },
} as const;

export type HiveToolName = keyof typeof HIVE_TOOLS;

/** A tool as the page shows it: its inputs as JSON schema, from the same shape the SDK tool is built from. */
export function describeHiveTool(name: HiveToolName): RoleTool {
  const { description, shape } = HIVE_TOOLS[name];
  return { name, description, input: z.toJSONSchema(z.object(shape)) as RoleTool["input"] };
}
