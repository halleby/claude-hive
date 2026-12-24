// The fixed-format reports of the spec reviewer, the planner, the developer, Check's reviewer and the idea draft. Each is checked against its JSON schema by the SDK
// (outputFormat) and again here, and every report can say it's blocked (docs/architecture/sessions.md, Role reports).
import {
  CARD_SIZES, forTester,
  type BulletResult, type Bug, type CardSize, type Departure, type IssueJudgment, type OnceCommand, type Plan,
  type PlainIssue, type ReportedDecision, type ReportedIssue, type SendBackPoint, type SetupData, type VerifyBullet,
  type WayOut,
} from "@hive/shared";

/** The spec keeper's ways out of a severe issue, as its report names them. */
const WAY_OUTS: readonly WayOut[] = ["spec", "refine", "narrow", "drop"];

const blockable = {
  status: { type: "string", enum: ["done", "blocked"] },
  blockedReason: { type: ["string", "null"], description: "Why you couldn't do it; null when status is done" },
};

export const REVIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "summary", "retelling", "findings"],
  properties: {
    ...blockable,
    summary: { type: "string", description: "One or two sentences on what you found, or that nothing cleared the bar" },
    // What the spec really says, before sign-off (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md).
    retelling: {
      type: "string",
      description:
        "Two to five sentences: what the spec builds, as you take it from the spec alone. Write it before you read any " +
        "code or doc the spec points to. Plain words, and no judgment: findings go in findings.",
    },
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "category", "where", "stakes", "options"],
        properties: {
          kind: {
            type: "string",
            enum: ["decision", "fix"],
            description: "decision: more than one resolution is plausible; fix: one is plainly right",
          },
          category: { type: "string", description: "Which of review.md's six lenses" },
          where: { type: "string", description: "The section or line of the spec" },
          stakes: { type: "string", description: "What goes wrong if it stays as written" },
          options: { type: "array", items: { type: "string" }, description: "The resolutions; one for a fix" },
        },
      },
    },
  },
} as const;

/**
 * The planner's report. It doesn't spread `blockable`: a plan can also wait for code that isn't in the card's worktree
 * (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md, The planner's report and instructions).
 */
export const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "missing", "waitsFor", "steps", "chunks", "tests", "size", "sizeReason"],
  properties: {
    status: { type: "string", enum: ["done", "blocked", "waiting"] },
    blockedReason: { type: ["string", "null"], description: "Why you couldn't plan it; null unless status is blocked" },
    missing: {
      type: ["string", "null"],
      description:
        "What has to be on main before this spec can be built, in plain words, judged from this worktree; null unless status is waiting",
    },
    waitsFor: {
      type: ["string", "null"],
      description:
        "The id of the one card in the hive's list that brings all of what's missing; null when it's none of them or takes more than one, and unless status is waiting",
    },
    // The planner may change the card's size (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md).
    size: {
      type: ["string", "null"],
      enum: [...CARD_SIZES, null],
      description: "The size you'd give the whole card now that you've read the code; null on a card with no size",
    },
    sizeReason: {
      type: ["string", "null"],
      description: "Why, in one line, when the size differs from the card's; null when it's the same or the card has none",
    },
    steps: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "detail", "chunk", "check"],
        properties: {
          title: { type: "string", description: "The step in a few words" },
          detail: {
            type: "string",
            description: "What the developer can't decide alone from the spec: the files, the functions, the order. Not the code",
          },
          chunk: { type: "string", description: "The name of the chunk that does this step" },
          check: { type: "string", description: "How this step is checked" },
        },
      },
    },
    chunks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "owns", "model"],
        properties: {
          name: { type: "string", description: "A short name the steps refer to" },
          owns: { type: "array", items: { type: "string" }, description: "The files or globs this chunk owns" },
          model: { type: "string", description: "`opus`, `sonnet`, `haiku` or `fable`" },
        },
      },
    },
    tests: { type: "array", items: { type: "string" }, description: "Each test to write, with the How-to-verify bullet it proves" },
  },
} as const;

const objects = (required: string[], descriptions: Record<string, string>) => ({
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required,
    properties: Object.fromEntries(required.map((k) => [k, { type: "string", description: descriptions[k] }])),
  },
});

/** The developer's report (docs/specs/2026-11-26-build-lane-developer.md, Key decisions: one turn, one report). */
export const DEVELOPER_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "summary", "departures", "issues", "decisions", "steps"],
  properties: {
    ...blockable,
    summary: { type: "string", description: "What was built, in a few sentences" },
    departures: objects(["step", "what", "why"], {
      step: "The plan step you departed from",
      what: "What you did instead",
      why: "Why",
    }),
    issues: objects(["where", "problem", "guess"], {
      where: "The spec's section",
      problem: "Only what would make the spec keeper change the spec or the code: the spec blocked you, forced a " +
        "departure, left readings that build different things, contradicts itself or the code, or has a check that " +
        "can't be carried out. Not wording, a gap filled the obvious way, or a failure that isn't about the spec",
      guess: "What you built instead",
    }),
    decisions: objects(["what", "alternative"], {
      what: "A choice the person might want the other way: something they'd see or use, the scope, a new dependency, " +
        "stored data. Internal names and test details go in summary",
      alternative: "The alternative you didn't take",
    }),
    // Each step outside the repo the message listed, by its number (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
    steps: {
      type: "array",
      description: "One entry per step outside the repo the message listed, by its number; empty when it listed none",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["step", "prepared", "ran", "link"],
        properties: {
          step: { type: "integer", description: "The step's number in the message's list" },
          prepared: {
            type: ["string", "null"],
            description: "The prepared output's path relative to the worktree, committed on the branch; null when its output is the branch itself or you ran it",
          },
          ran: { type: ["string", "null"], description: "What you did, for a step you ran; null for a step you only prepared" },
          link: { type: ["string", "null"], description: "Where the result is now, for a step you ran; null otherwise" },
        },
      },
    },
  },
} as const;

/**
 * The step runner's report, a step's turn in the developer's session after your yes
 * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Try it shows the result).
 */
export const STEP_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "step", "ran", "link"],
  properties: {
    ...blockable,
    step: { type: "string", description: "The step's name, as the message gave it" },
    ran: { type: "string", description: "What you did, in a few sentences; when it had already happened, say so" },
    link: { type: ["string", "null"], description: "Where the result is now: its address or path; null when it has none" },
  },
} as const;

/** The verifier's report: whether a step's result is where it went (same spec, The verifier). */
export const VERIFY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "found", "lines", "link"],
  properties: {
    ...blockable,
    found: { type: "boolean", description: "The result is there, and it matches the read-back words" },
    lines: {
      type: "array", items: { type: "string" },
      description: "What you found, one line each, in words a person reads: the first line says the most",
    },
    link: { type: ["string", "null"], description: "Where you read it back; null when there's nothing to link" },
  },
} as const;

/** Check's reviewer's report (docs/specs/2026-11-27-check-lane-reviewer.md, Key decisions: the reviewer's report). */
export const CHECK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "summary", "bugs", "smallBugs", "issues", "readBack"],
  properties: {
    ...blockable,
    summary: { type: "string", description: "What you checked and what you found, in a few sentences" },
    bugs: objects(["where", "problem"], {
      where: "Where in the code, as file:line",
      problem: "What's wrong: the code doesn't do what the spec clearly says, or it's broken. Only a bug you're " +
        "confident is real, and not one already on main. One you suspect goes in summary. Only what you'd send the " +
        "card back to Build for on its own",
    }),
    smallBugs: objects(["where", "problem"], {
      where: "Where in the code, as file:line",
      problem: "What's wrong, for a bug that isn't worth a trip back to Build on its own: only in docs or tests, or " +
        "on a rare path that loses nothing. It doesn't fail the round",
    }),
    issues: objects(["where", "problem", "guess"], {
      where: "The spec's section",
      problem: "Only what would make the spec keeper change the spec or the code: the spec is silent where it " +
        "matters, contradicts itself or the code, the code does more than it asks, or a check can't be carried out. " +
        "Not wording, a gap filled the obvious way, or a failure that isn't about the spec",
      guess: "What the code does",
    }),
    readBack: {
      type: "array",
      description: "One entry per step outside the repo the message listed to read back, by its number; empty when it listed none",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["step", "found", "link", "ok"],
        properties: {
          step: { type: "integer", description: "The step's number in the message's list" },
          found: { type: "array", items: { type: "string" }, description: "What you found where it went, one line each" },
          link: { type: ["string", "null"], description: "Where you read it back; null when there's nothing to link" },
          ok: { type: "boolean", description: "The result is there, and it matches the step's read-back words" },
        },
      },
    },
  },
} as const;

/**
 * Check's tester's report (docs/specs/2026-12-02-tester-in-check-for-web-apps.md, The tester's report): each
 * How-to-verify bullet by the number the hive gave it, what comparing the kept mockup found, spec issues in the
 * developer's shape, and what it changed in what's shared with the person's checkout.
 */
export const TESTER_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "summary", "bullets", "mockup", "issues", "shared"],
  properties: {
    ...blockable,
    summary: { type: "string", description: "What you checked and what you found, in a few sentences" },
    bullets: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["n", "result", "evidence"],
        properties: {
          n: { type: "integer", description: "The bullet's number, as the message numbered it" },
          result: {
            type: "string",
            enum: ["pass", "fail", "cant-verify"],
            description: "fail only when the app does something other than the bullet says; cant-verify when it " +
              "can't be carried out as written, or needs what you lack",
          },
          evidence: { type: "string", description: "What you did and saw, in words; for cant-verify, why" },
        },
      },
    },
    mockup: {
      type: "string",
      description: "What comparing the kept mockup's pages found; empty when there's no kept mockup",
    },
    issues: objects(["where", "problem", "guess"], {
      where: "The spec's section",
      problem: "Only what would make the spec keeper change the spec or the code: a How-to-verify bullet that can't " +
        "be carried out as written, or a difference from the kept mockup. Not wording, or a failure that isn't about " +
        "the spec",
      guess: "What the app does",
    }),
    shared: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["what", "undone"],
        properties: {
          what: { type: "string", description: "What you changed in something shared with the person's checkout" },
          undone: { type: "boolean", description: "Whether you undid it" },
        },
      },
    },
  },
} as const;

/** The spec keeper's report: one judgment per issue it was given (docs/specs/2026-11-28-spec-keeper.md, The batch). */
export const KEEPER_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "summary", "judgments"],
  properties: {
    ...blockable,
    summary: { type: "string", description: "What you judged and what you changed in the spec, in a few sentences" },
    judgments: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["issueId", "verdict", "level", "reason", "recommendation", "repeats", "plain", "wayOut"],
        properties: {
          issueId: { type: "string", description: "The id of the issue judged, as your message gives it" },
          verdict: {
            type: "string", enum: ["spec-wrong", "code-wrong", "no-change"],
            description: "spec-wrong: the spec changes; code-wrong: the code changes; no-change: neither",
          },
          level: {
            type: "string", enum: ["minor", "changes-signoff", "severe"],
            description: "minor: you settle it; changes-signoff: it changes what the person signed off; severe: the card stops",
          },
          reason: { type: "string", description: "Why, in a sentence or two" },
          recommendation: {
            type: "string",
            description: "For changes-signoff and severe: what you would do. Empty for minor",
          },
          repeats: {
            type: ["string", "null"],
            description: "The id of an earlier issue on this card that this is the same problem as, or null",
          },
          // docs/specs/2026-12-16-way-out-for-stopped-cards.md, The keeper's way out
          wayOut: {
            type: ["string", "null"],
            enum: [...WAY_OUTS, null],
            description: "For severe: the way out you recommend. spec: redesign, the spec is wrong; refine: rethink, " +
              "the brief is wrong; narrow: cut a part that can't work and keep the rest; drop: the idea itself doesn't " +
              "hold. Null for every other level",
          },
          plain: {
            type: "object",
            additionalProperties: false,
            required: ["headline", "spec", "built", "advice", "specChanges", "codeChanges"],
            description: "The same judgment again, in plain words for the person, who knows the product but hasn't " +
              "read the reports or the code: no issue ids, no function, file or table names, no Markdown",
            properties: {
              headline: { type: "string", description: "What the issue is, in one line of plain words, under about 80 characters" },
              spec: { type: "string", description: "What the spec says about it, or that it says nothing, in a sentence or two" },
              built: { type: "string", description: "What was built, in a sentence or two" },
              advice: {
                type: "string",
                description: "What you recommend and why. For code-wrong it's always a recommendation, since you " +
                  "never change code yourself. Only for a spec-wrong / minor issue that isn't a repeat is it what " +
                  "you did and why",
              },
              specChanges: {
                type: "string",
                description: "What it means for this issue if the spec changes to fit the code: Keep it as built in " +
                  "Check, Change the spec on a blocked build. For no-change, say nothing is edited, e.g. \"Nothing " +
                  "changes: the spec and the code stay as they are.\"",
              },
              codeChanges: {
                type: "string",
                description: "What it means for this issue if the code follows the spec: Change the code in Check, " +
                  "Keep the spec on a blocked build",
              },
            },
          },
        },
      },
    },
  },
} as const;

/**
 * The spec keeper's reading of your Send back: each point of your feedback, a bug or a change to the spec. Code picks
 * the lane from the points (docs/specs/2026-11-28-try-it-send-back.md, Send back and the pick).
 */
export const SEND_BACK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "reason", "points"],
  properties: {
    ...blockable,
    reason: { type: "string", description: "Why the feedback goes where its points send it, in a sentence or two" },
    points: {
      type: "array",
      description: "Each point the person made, in their order. At least one",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["what", "kind", "why"],
        properties: {
          what: { type: "string", description: "The point, in a short line of the person's own words" },
          kind: {
            type: "string", enum: ["bug", "spec"],
            description: "bug: the code changes and the spec stays; spec: the point changes what the spec says",
          },
          why: { type: "string", description: "Why it's that kind, in a sentence" },
        },
      },
    },
  },
} as const;

/**
 * The spec writer's report at the end of an amendment's turn: what it changed, and whether the change needs the blind
 * review (docs/specs/2026-11-28-try-it-send-back.md, Into Spec: the amendment).
 */
export const AMENDMENT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "summary", "review", "reason"],
  properties: {
    ...blockable,
    summary: { type: "string", description: "What you changed in the spec for this amendment, in a sentence or two" },
    review: { type: "boolean", description: "true when the change needs the blind review before it's signed off" },
    reason: { type: "string", description: "Why it does or doesn't need the review, in a sentence" },
  },
} as const;

/** The setup session's report (docs/specs/2026-11-27-worktree-setup-and-try-it.md, Key decisions: the setup's report). */
export const SETUP_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "installed", "start", "once", "test", "shared", "notes", "data"],
  properties: {
    ...blockable,
    installed: { type: "string", description: "What you ran to install dependencies, or that none were needed" },
    start: {
      type: "array",
      description: "The app's long-running servers, one entry per process: the hive runs each with `sh -c` in its " +
        "folder and keeps it running for Try it. Empty when there are none",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["what", "command", "dir", "port", "url", "open"],
        properties: {
          what: { type: "string", description: "What it starts, e.g. backend" },
          command: { type: "string", description: "The command, with its port settings, run with sh -c in dir" },
          dir: { type: "string", description: "The folder to run it in, relative to the worktree; . for the root" },
          port: { type: "integer", description: "The one port of the card's block this process listens on" },
          url: { type: ["string", "null"], description: "The address to open, or null" },
          open: {
            type: "boolean",
            description: "true for the one process a person opens in the browser to try the app, e.g. the frontend; " +
              "false for the rest",
          },
        },
      },
    },
    // A nullable object written as the file writes its nullable strings: a type array (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md).
    once: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["what", "command", "dir"],
      description: "The one command that runs once to put the card in front of the person, such as installing the " +
        "debug build on the connected phone and opening it; the hive runs it in Try it after any servers are up. " +
        "Null when there is none",
      properties: {
        what: { type: "string", description: "What it does, in words the person reads, e.g. Install the debug build on the phone" },
        command: { type: "string", description: "The command, run with sh -c in dir" },
        dir: { type: "string", description: "The folder to run it in, relative to the worktree; . for the root" },
      },
    },
    test: {
      type: "string",
      description: "The command that runs the tests in the worktree, and nothing else; empty if there are none. " +
        "Explanations go in notes.",
    },
    shared: {
      type: "array", items: { type: "string" },
      description: "What the worktree still shares with the checkout: a server database, a port you couldn't move, a container",
    },
    notes: { type: "string", description: "Anything else the person or the developer should know" },
    // docs/specs/2026-12-03-test-data-for-try-it.md, The data folder and setup.
    data: {
      type: "object",
      additionalProperties: false,
      required: ["kind", "where"],
      description: "Where the app keeps its data (a database, uploads, a state folder), after you pointed it into the " +
        "data folder wherever an environment variable or flag allows; the seeder runs only for data in the worktree",
      properties: {
        kind: {
          type: "string", enum: ["worktree", "outside", "none"],
          description: "worktree: in the data folder, or a git-ignored data file copied from the checkout; outside: a " +
            "server database, a container, or a fixed path outside the worktree; none: the app keeps no data",
        },
        where: {
          type: "string",
          description: "Relative to the worktree (e.g. .hive-data/ or data/dev.db) for worktree; the place outside for " +
            "outside (e.g. a Postgres server on localhost:5432); empty for none",
        },
      },
    },
  },
} as const;

/**
 * The seeder's report (docs/specs/2026-12-03-test-data-for-try-it.md, The report, data and API). A `blocked` report
 * still lists what it made before it stopped.
 */
export const SEEDER_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "summary", "made", "where"],
  properties: {
    ...blockable,
    summary: { type: "string", description: "What state the app's data is in now, in a few sentences" },
    made: {
      type: "array", items: { type: "string" },
      description: "One line per thing you made, in words a person reads on the page, e.g. 12 cards, one in every lane, " +
        "and one line for each thing it takes to use the data, such as a login and its password or which project to " +
        "open. When blocked: what you made before you stopped",
    },
    where: { type: "string", description: "Where the data is, relative to the worktree, e.g. .hive-data/" },
  },
} as const;

/** The committer's report: the commit message for a card landing on main (docs/specs/2026-11-27-ship-lane.md). */
export const COMMIT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "subject", "body"],
  properties: {
    ...blockable,
    subject: { type: "string", description: "The commit's first line, in the repo's style" },
    body: { type: "string", description: "The rest of the message in the repo's style; empty if the style has none" },
  },
} as const;

/**
 * The ranker's report (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md):
 * every idea that can start, by the id its message gives, in the order to start them, each with one line on why it
 * stands there; then the work the repos list that no idea or card covers yet.
 */
export const RANK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "order", "suggestions"],
  properties: {
    ...blockable,
    order: {
      type: "array",
      description: "Every idea the message lists under Ideas that can start, each once, the one to start first at the top",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "reason"],
        properties: {
          id: { type: "string", description: "The idea's id, as the message gives it" },
          reason: { type: "string", description: "One line, at most about 120 characters, on why it stands here" },
        },
      },
    },
    suggestions: {
      type: "array",
      description: "Work the message's notes and changelog list that no idea or card covers yet, at most 3 per project; empty when there is none",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["project", "title", "text", "source"],
        properties: {
          project: { type: "string", description: "The project's id, as the message gives it, such as p2" },
          title: { type: "string", description: "A short name for the idea, a few words" },
          text: { type: "string", description: "Two or three sentences: the problem and what to do" },
          source: { type: "string", description: "Where you found it: the file and the item, such as docs/TODO.md: Export to CSV" },
        },
      },
    },
  },
} as const;

/** The report of the session that summarizes a spec too long for read_card (docs/changelog/2026-12-23-project-chat-reads-cards.md). */
export const SPEC_SUMMARY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "blockedReason", "summary"],
  properties: {
    ...blockable,
    summary: { type: "string", description: "The summary in plain Markdown, under 12,000 characters; empty when blocked" },
  },
} as const;

/**
 * The draft Make it an idea asks a project chat for (docs/specs/2026-11-28-chat-with-a-project-then-make-it-an-idea.md,
 * Make it an idea). Its field names are the spec's: `reason`, not `blockedReason`.
 */
export const IDEA_DRAFT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "reason", "title", "text"],
  properties: {
    status: { type: "string", enum: ["done", "blocked"] },
    reason: {
      type: ["string", "null"],
      description: "Why there's no idea to draft yet, in a sentence the person reads; null when status is done",
    },
    title: { type: "string", description: "A short name for the card, a few words; empty when blocked" },
    text: {
      type: "string",
      description: "A few sentences: the problem and what to do, in the person's words where you can; empty when blocked",
    },
  },
} as const;

/** A drafted idea, or why there's none: blocked, empty, or no report at all. */
export function parseIdeaDraftReport(raw: unknown): { title: string; text: string } | { reason: string } {
  if (!isObject(raw) || (raw.status !== "done" && raw.status !== "blocked")) return { reason: "No draft came back." };
  if (raw.status === "blocked") {
    const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
    return { reason: reason || "Claude couldn't draft an idea, and gave no reason." };
  }
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const text = typeof raw.text === "string" ? raw.text.trim() : "";
  return title && text ? { title, text } : { reason: "The draft came back empty." };
}

/** The draft Make it phases asks a project chat for (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md). */
export const PHASES_DRAFT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "reason", "phases"],
  properties: {
    status: { type: "string", enum: ["done", "blocked"] },
    reason: {
      type: ["string", "null"],
      description: "Why the chat settled no phases, in a sentence the person reads; null when status is done",
    },
    phases: {
      type: "array",
      description: "The phases the chat settled, in the chat's order; empty when blocked",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "text"],
        properties: {
          title: { type: "string", description: "A short name, a few words, with no number" },
          text: { type: "string", description: "A few sentences in the person's words" },
        },
      },
    },
  },
} as const;

/** Drafted phases, or why there are none: blocked, an empty field, or no report at all. */
export function parsePhasesDraftReport(raw: unknown): { phases: { title: string; text: string }[] } | { reason: string } {
  if (!isObject(raw) || (raw.status !== "done" && raw.status !== "blocked")) return { reason: "No draft came back." };
  if (raw.status === "blocked") {
    const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
    return { reason: reason || "Claude couldn't draft the phases, and gave no reason." };
  }
  const list = Array.isArray(raw.phases) ? raw.phases : [];
  const phases: { title: string; text: string }[] = [];
  for (const p of list) {
    const title = isObject(p) && typeof p.title === "string" ? p.title.trim() : "";
    const text = isObject(p) && typeof p.text === "string" ? p.text.trim() : "";
    if (!title || !text) return { reason: "The draft came back empty." };
    phases.push({ title, text });
  }
  return phases.length > 0 ? { phases } : { reason: "The draft came back empty." };
}

/** The committer's subject and body, or null when there's no usable report. */
export function parseCommitReport(raw: unknown): { subject: string; body: string } | null {
  if (!isObject(raw) || raw.status !== "done" || typeof raw.subject !== "string" || !raw.subject.trim()) return null;
  return { subject: raw.subject.trim(), body: typeof raw.body === "string" ? raw.body.trim() : "" };
}

export interface Finding {
  kind: "decision" | "fix";
  category: string;
  where: string;
  stakes: string;
  options: string[];
}

export type ReviewReport =
  /** `retelling` is "" for a report without one: an amendment's review, or an older fake report. */
  | { status: "done"; summary: string; retelling: string; findings: Finding[] }
  | { status: "blocked"; reason: string };

export type CheckReport =
  | { status: "done"; summary: string; bugs: Bug[]; smallBugs: Bug[]; issues: ReportedIssue[]; readBack: ReadBack[] }
  | { status: "blocked"; reason: string };

/** The reviewer's read-back of one step that ran in Build, by its number in the message's list. */
export interface ReadBack {
  step: number;
  found: string[];
  link: string | null;
  ok: boolean;
}

/** The developer's word on one step outside the repo, by its number in the message's list. */
export interface ReportedStep {
  step: number;
  prepared: string | null;
  ran: string | null;
  link: string | null;
}

export type StepReport =
  | { status: "done"; step: string; ran: string; link: string | null }
  | { status: "blocked"; reason: string };

export type VerifyReport =
  | { status: "done"; found: boolean; lines: string[]; link: string | null }
  | { status: "blocked"; reason: string };

export type SetupResult =
  | {
      status: "done";
      installed: string;
      start: { what: string; command: string; dir?: string; port?: number; url: string | null }[];
      /** The command that runs once in Try it; null when there is none, and for a report without it. */
      once: OnceCommand | null;
      test: string;
      shared: string[];
      notes: string;
      /** Null when the report left it out or it's malformed: the seeder then skips, the setup doesn't fail. */
      data: SetupData | null;
    }
  | { status: "blocked"; reason: string };

export type SeederReport =
  | { status: "done"; summary: string; made: string[]; where: string }
  | { status: "blocked"; reason: string; made: string[]; where: string };

/**
 * The planner's report. `size` and `sizeReason` sit beside the plan, not in it, so the stored plan is as it was; a
 * missing or invalid one reads as null.
 */
export type PlanReport =
  | { status: "done"; plan: Plan; size: CardSize | null; sizeReason: string | null }
  | { status: "blocked"; reason: string }
  /**
   * The plan has to wait for code that isn't in the card's worktree: what's missing, and the card that brings it,
   * unchecked (docs/specs/2026-12-03-planner-says-when-a-card-has-to-wait.md). Its size fields are read as a done
   * report's are.
   */
  | { status: "waiting"; missing: string; waitsFor: string | null; size: CardSize | null; sizeReason: string | null };

// What a role reported, before the hive gave it an id. Shared, since the card's history shows them as reported.
export type { ReportedDecision, ReportedIssue } from "@hive/shared";

export type DeveloperReport =
  | {
      status: "done";
      summary: string;
      departures: Departure[];
      issues: ReportedIssue[];
      decisions: ReportedDecision[];
      /** Missing in a report from before steps outside the repo: read as none. */
      steps: ReportedStep[];
    }
  | { status: "blocked"; reason: string };

const isObject = (v: unknown): v is Record<string, any> => typeof v === "object" && v !== null && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === "string");
const blocked = (r: Record<string, any>) => ({
  status: "blocked" as const,
  reason: typeof r.blockedReason === "string" && r.blockedReason.trim() ? r.blockedReason : "No reason given.",
});

/** The reviewer's report, or null when there is none or it doesn't have the expected shape. */
export function parseReviewReport(raw: unknown): ReviewReport | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done" || !Array.isArray(raw.findings)) return null;
  const findings = raw.findings.filter(
    (f): f is Finding =>
      isObject(f) && (f.kind === "decision" || f.kind === "fix") && typeof f.where === "string" &&
      typeof f.stakes === "string" && typeof f.category === "string" && strings(f.options),
  );
  if (findings.length !== raw.findings.length) return null;
  return {
    status: "done",
    summary: typeof raw.summary === "string" ? raw.summary : "",
    retelling: typeof raw.retelling === "string" ? raw.retelling : "",
    findings,
  };
}

/** The planner's report, or null when there is none or it doesn't have the expected shape. */
export function parsePlanReport(raw: unknown): PlanReport | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status === "waiting") {
    // A wait that doesn't say what's missing is no report, as a malformed one is.
    if (typeof raw.missing !== "string" || !raw.missing.trim()) return null;
    const waitsFor = typeof raw.waitsFor === "string" && raw.waitsFor.trim() ? raw.waitsFor.trim() : null;
    return { status: "waiting", missing: raw.missing.trim(), waitsFor, ...planSize(raw) };
  }
  if (raw.status !== "done" || !Array.isArray(raw.steps) || !Array.isArray(raw.chunks) || !strings(raw.tests)) {
    return null;
  }
  const stepsOk = raw.steps.every(
    (s: unknown) => isObject(s) && ["title", "detail", "chunk", "check"].every((k) => typeof s[k] === "string"),
  );
  const chunksOk = raw.chunks.every(
    (c: unknown) => isObject(c) && typeof c.name === "string" && strings(c.owns) && typeof c.model === "string",
  );
  // A plan with no steps is read as it is: only an amendment's can be right, and the hive decides that
  // (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, An amendment with nothing to build).
  if (!stepsOk || !chunksOk) return null;
  return {
    status: "done",
    plan: {
      steps: raw.steps.map((s: any) => ({ title: s.title, detail: s.detail, chunk: s.chunk, check: s.check })),
      chunks: raw.chunks.map((c: any) => ({ name: c.name, owns: c.owns, model: c.model })),
      tests: raw.tests,
    },
    ...planSize(raw),
  };
}

/** A plan report's size and reason, read leniently: a size that's missing or not one of the five never fails the plan. */
function planSize(raw: Record<string, any>): { size: CardSize | null; sizeReason: string | null } {
  return {
    size: CARD_SIZES.includes(raw.size) ? (raw.size as CardSize) : null,
    sizeReason: typeof raw.sizeReason === "string" && raw.sizeReason.trim() ? raw.sizeReason : null,
  };
}

/** Every item is an object whose listed keys are all strings. */
function allStrings<K extends string>(items: unknown, keys: K[]): items is Record<K, string>[] {
  return Array.isArray(items) && items.every((i) => isObject(i) && keys.every((k) => typeof i[k] === "string"));
}

/** The developer's report, or null when there is none or it doesn't have the expected shape. */
export function parseDeveloperReport(raw: unknown): DeveloperReport | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done" || typeof raw.summary !== "string") return null;
  if (
    !allStrings(raw.departures, ["step", "what", "why"]) ||
    !allStrings(raw.issues, ["where", "problem", "guess"]) ||
    !allStrings(raw.decisions, ["what", "alternative"])
  ) {
    return null;
  }
  return {
    status: "done",
    summary: raw.summary,
    departures: raw.departures.map(({ step, what, why }) => ({ step, what, why })),
    issues: raw.issues.map(({ where, problem, guess }) => ({ where, problem, guess })),
    decisions: raw.decisions.map(({ what, alternative }) => ({ what, alternative })),
    steps: reportedSteps(raw.steps),
  };
}

const textOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** The developer's steps, read leniently: a missing list, or an entry without a whole-number step, is left out. */
function reportedSteps(raw: unknown): ReportedStep[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is Record<string, any> => isObject(s) && Number.isInteger(s.step))
    .map((s) => ({ step: s.step as number, prepared: textOrNull(s.prepared), ran: textOrNull(s.ran), link: textOrNull(s.link) }));
}

/** The reviewer's read-backs, read leniently as the developer's steps are. */
function readBacks(raw: unknown): ReadBack[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Record<string, any> => isObject(r) && Number.isInteger(r.step) && typeof r.ok === "boolean")
    .map((r) => ({
      step: r.step as number,
      found: strings(r.found) ? r.found.map((l) => l.trim()).filter(Boolean) : [],
      link: textOrNull(r.link),
      ok: r.ok as boolean,
    }));
}

/** The step runner's report, or null when there is none or it doesn't have the expected shape. */
export function parseStepReport(raw: unknown): StepReport | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done" || typeof raw.ran !== "string") return null;
  return { status: "done", step: typeof raw.step === "string" ? raw.step : "", ran: raw.ran.trim(), link: textOrNull(raw.link) };
}

/** The verifier's report, or null when there is none or it doesn't have the expected shape. */
export function parseVerifyReport(raw: unknown): VerifyReport | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done" || typeof raw.found !== "boolean") return null;
  const lines = strings(raw.lines) ? raw.lines.map((l) => l.trim()).filter(Boolean) : [];
  return { status: "done", found: raw.found, lines, link: textOrNull(raw.link) };
}

export interface RankSuggestion {
  project: string;
  title: string;
  text: string;
  source: string;
}

export type RankReport =
  | { status: "done"; order: { id: string; reason: string }[]; suggestions: RankSuggestion[] }
  | { status: "blocked"; reason: string };

/**
 * The ranker's report, or null when there is none or it doesn't have the expected shape. A suggestion that isn't
 * four strings is dropped, and the order still counts.
 */
export function parseRankReport(raw: unknown): RankReport | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done" || !Array.isArray(raw.order)) return null;
  const order: { id: string; reason: string }[] = [];
  for (const entry of raw.order as unknown[]) {
    if (!isObject(entry) || typeof entry.id !== "string" || typeof entry.reason !== "string") return null;
    order.push({ id: entry.id.trim(), reason: entry.reason.trim() });
  }
  const suggestions: RankSuggestion[] = [];
  for (const entry of Array.isArray(raw.suggestions) ? (raw.suggestions as unknown[]) : []) {
    if (!isObject(entry)) continue;
    const { project, title, text, source } = entry;
    if (typeof project !== "string" || typeof title !== "string" || typeof text !== "string" || typeof source !== "string") continue;
    suggestions.push({ project: project.trim(), title: title.trim(), text: text.trim(), source: source.trim() });
  }
  return { status: "done", order, suggestions };
}

/** The spec summary's report, or null when there is none, it's empty, or it doesn't have the expected shape. */
export function parseSpecSummaryReport(raw: unknown): { status: "done"; summary: string } | { status: "blocked"; reason: string } | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done" || typeof raw.summary !== "string" || !raw.summary.trim()) return null;
  return { status: "done", summary: raw.summary.trim() };
}

/** Check's reviewer's report, or null when there is none or it doesn't have the expected shape. */
export function parseCheckReport(raw: unknown): CheckReport | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done" || typeof raw.summary !== "string") return null;
  if (!allStrings(raw.bugs, ["where", "problem"]) || !allStrings(raw.issues, ["where", "problem", "guess"])) return null;
  // A report from a reviewer that started before small bugs has none.
  const small = raw.smallBugs ?? [];
  if (!allStrings(small, ["where", "problem"])) return null;
  return {
    status: "done",
    summary: raw.summary,
    bugs: raw.bugs.map(({ where, problem }) => ({ where, problem })),
    smallBugs: small.map(({ where, problem }) => ({ where, problem })),
    issues: raw.issues.map(({ where, problem, guess }) => ({ where, problem, guess })),
    // A report from a reviewer that started before steps outside the repo has none.
    readBack: readBacks(raw.readBack),
  };
}

export type TesterReport =
  | {
      status: "done";
      summary: string;
      bullets: { n: number; result: BulletResult["result"]; evidence: string }[];
      mockup: string;
      issues: ReportedIssue[];
      shared: { what: string; undone: boolean }[];
    }
  | { status: "blocked"; reason: string };

const RESULTS = ["pass", "fail", "cant-verify"];

/** Check's tester's report, or null when there is none or it doesn't have the expected shape. */
export function parseTesterReport(raw: unknown): TesterReport | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done" || typeof raw.summary !== "string" || !Array.isArray(raw.bullets)) return null;
  const bulletsOk = raw.bullets.every((b: unknown) =>
    isObject(b) && Number.isInteger(b.n) && RESULTS.includes(b.result) && typeof b.evidence === "string");
  const sharedOk = Array.isArray(raw.shared) &&
    raw.shared.every((x: unknown) => isObject(x) && typeof x.what === "string" && typeof x.undone === "boolean");
  if (!bulletsOk || !sharedOk || !allStrings(raw.issues, ["where", "problem", "guess"])) return null;
  return {
    status: "done",
    summary: raw.summary,
    bullets: raw.bullets.map((b: any) => ({ n: b.n, result: b.result, evidence: b.evidence })),
    mockup: typeof raw.mockup === "string" ? raw.mockup : "",
    issues: raw.issues.map(({ where, problem, guess }) => ({ where, problem, guess })),
    shared: raw.shared.map((x: any) => ({ what: x.what, undone: x.undone })),
  };
}

/** What a bullet the tester's report leaves out says. */
export const NOT_REPORTED = "The tester didn't report on this bullet.";

/**
 * The tester's results joined to the bullets the hive numbered for it, in their order (The tester's report): an
 * unknown number is dropped, a repeated one keeps its first entry, and a missing one is `cant-verify`. Each result
 * carries the bullet's `howToVerify()` key, which the test guide matches by. A bullet for a test or for the person
 * isn't the tester's, so it has no result.
 */
export function joinBullets(
  bullets: VerifyBullet[], reported: { n: number; result: BulletResult["result"]; evidence: string }[],
): BulletResult[] {
  const byNumber = new Map<number, { result: BulletResult["result"]; evidence: string }>();
  for (const r of reported) if (!byNumber.has(r.n)) byNumber.set(r.n, r);
  return testersBullets(bullets).map(({ bullet, n }) => {
    const r = byNumber.get(n);
    return {
      n, key: bullet.key, text: bullet.markdown,
      result: r?.result ?? "cant-verify", evidence: r?.evidence ?? NOT_REPORTED,
    };
  });
}

/** The tester's bullets, each with its number: its place among all the spec's bullets, from 1. */
export function testersBullets(bullets: VerifyBullet[]): { bullet: VerifyBullet; n: number }[] {
  return bullets.map((bullet, i) => ({ bullet, n: i + 1 })).filter(({ bullet }) => forTester(bullet));
}

/** Each of the tester's bullets as `cant-verify` with one reason, for a round whose tester didn't run or finish. */
export function unverified(bullets: VerifyBullet[], reason: string): BulletResult[] {
  return testersBullets(bullets).map(({ bullet, n }) => ({
    n, key: bullet.key, text: bullet.markdown, result: "cant-verify", evidence: reason,
  }));
}

export type KeeperReport =
  | { status: "done"; summary: string; judgments: ({ issueId: string } & IssueJudgment)[] }
  | { status: "blocked"; reason: string };

const VERDICTS = ["spec-wrong", "code-wrong", "no-change"];
const LEVELS = ["minor", "changes-signoff", "severe"];

/**
 * A severe judgment's way out: a valid one as given, else `spec`, the one way out before there were four. Every other
 * level carries none, and leaves the field out (docs/specs/2026-12-16-way-out-for-stopped-cards.md).
 */
function wayOutOf(level: unknown, raw: unknown): { wayOut: WayOut } | Record<string, never> {
  if (level !== "severe") return {};
  return { wayOut: (WAY_OUTS as readonly unknown[]).includes(raw) ? raw as WayOut : "spec" };
}

/**
 * The spec keeper's report, or null when there is none, it doesn't have the expected shape, or it doesn't judge each of
 * `issueIds` exactly once (a report that misses an issue doesn't count).
 */
export function parseKeeperReport(raw: unknown, issueIds: string[]): KeeperReport | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done" || !Array.isArray(raw.judgments)) return null;
  const ok = raw.judgments.every(
    (j: unknown) => isObject(j) && typeof j.issueId === "string" && VERDICTS.includes(j.verdict) &&
      LEVELS.includes(j.level) && typeof j.reason === "string" &&
      (j.recommendation === undefined || typeof j.recommendation === "string") &&
      (j.repeats === null || j.repeats === undefined || typeof j.repeats === "string"),
  );
  if (!ok) return null;
  const judged = raw.judgments.map((j: any) => j.issueId as string);
  if (judged.length !== issueIds.length || !issueIds.every((id) => judged.includes(id))) return null;
  return {
    status: "done",
    summary: typeof raw.summary === "string" ? raw.summary : "",
    judgments: raw.judgments.map((j: any) => ({
      issueId: j.issueId, verdict: j.verdict, level: j.level, reason: j.reason,
      recommendation: j.recommendation ?? "", repeats: j.repeats ? j.repeats : null, plain: plainWords(j.plain),
      ...wayOutOf(j.level, j.wayOut),
    })),
  };
}

const PLAIN_FIELDS = ["headline", "spec", "built", "advice", "specChanges", "codeChanges"] as const;

/**
 * A judgment's plain words, or null when they're missing or malformed: six strings and a headline that isn't blank. A
 * bad `plain` never fails the turn; that issue just shows as it did before plain words.
 */
function plainWords(raw: unknown): PlainIssue | null {
  if (!isObject(raw) || !PLAIN_FIELDS.every((f) => typeof raw[f] === "string") || !raw.headline.trim()) return null;
  const { headline, spec, built, advice, specChanges, codeChanges } = raw;
  return { headline, spec, built, advice, specChanges, codeChanges };
}

/** What a Send back's reading keeps on the card's `feedback` event: the reason and the points, never the status. */
export type SendBackReading = { reason: string; points: SendBackPoint[] };

export type SendBackReport =
  | ({ status: "done" } & SendBackReading)
  | { status: "blocked"; reason: string };

/** The keeper's reading of your Send back, or null when there is none, or it has no points or a malformed one. */
export function parseSendBackReport(raw: unknown): SendBackReport | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done" || !Array.isArray(raw.points) || raw.points.length === 0) return null;
  const ok = raw.points.every((p: unknown) =>
    isObject(p) && typeof p.what === "string" && (p.kind === "bug" || p.kind === "spec") && typeof p.why === "string");
  if (!ok) return null;
  return {
    status: "done",
    reason: typeof raw.reason === "string" ? raw.reason : "",
    points: raw.points.map((p: any) => ({ what: p.what, kind: p.kind, why: p.why })),
  };
}

export type AmendmentReport =
  | { status: "done"; summary: string; review: boolean; reason: string }
  | { status: "blocked"; reason: string };

/** The spec writer's amendment report, or null when there is none or it doesn't have the expected shape. */
export function parseAmendmentReport(raw: unknown): AmendmentReport | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done" || typeof raw.review !== "boolean") return null;
  return {
    status: "done",
    summary: typeof raw.summary === "string" ? raw.summary : "",
    review: raw.review,
    reason: typeof raw.reason === "string" ? raw.reason : "",
  };
}

/** The setup session's report, or null when there is none or it doesn't have the expected shape. */
export function parseSetupReport(raw: unknown): SetupResult | null {
  if (!isObject(raw)) return null;
  if (raw.status === "blocked") return blocked(raw);
  if (raw.status !== "done") return null;
  if (typeof raw.installed !== "string" || typeof raw.test !== "string" || typeof raw.notes !== "string") return null;
  if (!strings(raw.shared) || !Array.isArray(raw.start)) return null;
  const startOk = raw.start.every(
    (s: unknown) => isObject(s) && typeof s.what === "string" && typeof s.command === "string" &&
      (s.url === null || typeof s.url === "string") && (s.dir === undefined || typeof s.dir === "string") &&
      (s.port === undefined || Number.isInteger(s.port)) && (s.open === undefined || typeof s.open === "boolean"),
  );
  if (!startOk) return null;
  const once = raw.once;
  const onceOk = once === undefined || once === null ||
    (isObject(once) && typeof once.what === "string" && typeof once.command === "string" && typeof once.dir === "string");
  if (!onceOk) return null;
  return {
    status: "done",
    installed: raw.installed,
    start: raw.start.map((s: any) => ({
      what: s.what, command: s.command, url: s.url,
      ...(s.dir !== undefined ? { dir: s.dir } : {}), ...(s.port !== undefined ? { port: s.port } : {}),
      ...(s.open !== undefined ? { open: s.open } : {}),
    })),
    once: isObject(once) ? { what: once.what as string, command: once.command as string, dir: once.dir as string } : null,
    test: isEmptyCommand(raw.test) ? "" : raw.test,
    shared: raw.shared,
    notes: raw.notes,
    data: setupData(raw.data),
  };
}

/** True for a command that runs nothing: empty, or only straight quotes and white space, such as `""`. */
export function isEmptyCommand(text: string): boolean {
  return /^["'\s]*$/.test(text);
}

const DATA_KINDS = ["worktree", "outside", "none"];

/** A setup report's `data`, or null when it's missing or malformed. */
function setupData(raw: unknown): SetupData | null {
  if (!isObject(raw) || !DATA_KINDS.includes(raw.kind) || typeof raw.where !== "string") return null;
  return { kind: raw.kind, where: raw.where.trim() };
}

/** The seeder's report, or null when there is none or it doesn't have the expected shape. */
export function parseSeederReport(raw: unknown): SeederReport | null {
  if (!isObject(raw)) return null;
  const made = strings(raw.made) ? raw.made.map((m) => m.trim()).filter(Boolean) : [];
  const where = typeof raw.where === "string" ? raw.where.trim() : "";
  if (raw.status === "blocked") return { ...blocked(raw), made, where };
  if (raw.status !== "done" || typeof raw.summary !== "string" || !strings(raw.made) || typeof raw.where !== "string") {
    return null;
  }
  return { status: "done", summary: raw.summary.trim(), made, where };
}

/**
 * The findings, as the one message the spec writer gets after a review. Outside an amendment it says to keep the
 * spec's differences from the brief true, since a fix can change a point the brief settled; `amendment` leaves that out.
 */
export function findingsMessage(
  findings: Finding[], opts: { signoff?: boolean; decides?: boolean; amendment?: boolean } = {},
): string {
  const lines = findings.map((f, i) => {
    const options = f.options.map((o) => `   - ${o}`).join("\n");
    return `${i + 1}. [${f.kind}] ${f.category}, at ${f.where}\n   ${f.stakes}\n${options}`;
  });
  return [
    "A blind review of the spec found the following.",
    "- Apply every finding marked fix.",
    // One question card per review, so the card that offers Send & sign off is the last one
    // (docs/specs/2026-11-29-send-sign-off-on-the-review-s-questions.md, The findings message).
    "- Put every finding marked decision to the person in one AskUserQuestion call, offering the options listed, so " +
      "the review asks them once. A call holds up to four questions: only with more decisions, ask the rest in a " +
      "second call. A decision the person already settled in this chat is noted in one line, not asked again.",
    ...(opts.decides ? [SMALL_CARD_LINE] : []),
    "- Write the answers into the spec, and give a suggestion the person rejects one line in Alternatives considered.",
    ...(opts.amendment ? [] : [DIFFERENCES_LINE]),
    "- Change nothing the review didn't raise. End with a short summary of what changed.",
    "",
    ...lines,
    // Review & sign off: the spec writer's side of the contract (docs/specs/2026-11-29-review-sign-off.md).
    ...(opts.signoff ? ["", SIGNOFF_LINE] : []),
  ].join("\n");
}

/** On a minor or small card, what the hive answers itself (docs/changelog/2026-12-23-small-cards-take-the-recommended-answers.md). */
export const SMALL_CARD_LINE =
  "- This card is small, so the hive answers with each option you mark (Recommended) and tells the person. Leave the mark " +
  "off every option of a decision only the person may take: one their rules or CLAUDE.md say to ask, a step outside the " +
  "repo, data that could be lost, a secret, a cost, a feature that goes, or a look they'd choose. An answer the hive " +
  "takes never settles a difference from the brief: leave that difference with its `Why:`.";

/**
 * Outside an amendment, the findings message's line on the spec's differences from the brief
 * (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md, The findings message).
 */
export const DIFFERENCES_LINE =
  "- Keep `## Differences from the brief` true to the spec as your turn ends. A finding never settles a difference: " +
  "only the person's answer does.";

/** The line a Review & sign off request adds to the findings message. */
export const SIGNOFF_LINE =
  "The card signs off and goes to Plan on its own if you ask the person nothing while applying this review. So put " +
  "every decision the person hasn't already settled in this chat to them with `AskUserQuestion`, never in your reply. " +
  "End your reply by naming each decision you treated as settled, and where they settled it.";

/**
 * A findings message without the sign-off line, for a Retry once the request has ended: without the request the
 * message is unchanged from a plain Review's (docs/specs/2026-11-29-review-sign-off.md, The findings message).
 */
export function withoutSignoffLine(message: string): string {
  return message.replace(`\n\n${SIGNOFF_LINE}`, "");
}
