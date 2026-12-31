import { describe, expect, it } from "vitest";
import {
  COMMAND_WITHOUT_IMAGES, HIDDEN_COMMANDS, HIVE_COMMAND_NAME, HIVE_WORD_COMMANDS, commandWord, hiddenCommand, isHiveWord, isWordCommand,
  refusedCommand, startsWithWordCommand, takeFollowUp, wordCommandsIn,
} from "./commands";

const WORDS = [{ name: "hive:list", description: "", argumentHint: "" }, { name: "hive:read", description: "", argumentHint: "<card>" }];

describe("isWordCommand", () => {
  it("finds a listed name in any case, and nothing near it", () => {
    expect(isWordCommand("hive:list", WORDS)).toBe(true);
    expect(isWordCommand("Hive:Read", WORDS)).toBe(true);
    expect(isWordCommand("hive:readme", WORDS)).toBe(false);
    expect(isWordCommand("hive:good", WORDS)).toBe(false);
  });

  it("lists names in lower case that start with hive: and are no lane action's", () => {
    const taken = new Set<string>(Object.values(HIVE_COMMAND_NAME));
    for (const w of HIVE_WORD_COMMANDS) {
      expect(w.name).toMatch(/^hive:[a-z-]+$/);
      expect(taken.has(w.name)).toBe(false);
    }
  });
});

describe("commandWord", () => {
  it("reads the command a message starts with", () => {
    expect(commandWord("/context")).toBe("context");
    expect(commandWord("  /compact now")).toBe("compact");
    expect(commandWord("/hive:good")).toBe("hive:good");
    expect(commandWord("/plugin:skill.name_2 with args")).toBe("plugin:skill.name_2");
    expect(commandWord("/context\nmore")).toBe("context");
  });

  it("reads a path or words as no command", () => {
    expect(commandWord("/Users/me/x")).toBeNull();
    expect(commandWord("hello /context")).toBeNull();
    expect(commandWord("/")).toBeNull();
    expect(commandWord("/ context")).toBeNull();
    expect(commandWord("")).toBeNull();
  });

  it("reads one of the hive's words as words, not a command", () => {
    expect(commandWord("/hive:list", WORDS)).toBeNull();
    expect(commandWord("/Hive:Read abc what did it settle?", WORDS)).toBeNull();
    expect(commandWord("/hive:readme", WORDS)).toBe("hive:readme");
  });

  it("reads /tmp is full as tmp, as Claude Code does", () => {
    expect(commandWord("/tmp is full")).toBe("tmp");
  });
});

describe("startsWithWordCommand", () => {
  it("is true for /hive:list and /hive:read as the first word, in any case", () => {
    expect(startsWithWordCommand("/hive:list")).toBe(true);
    expect(startsWithWordCommand("  /Hive:Read abc")).toBe(true);
    expect(startsWithWordCommand("/hive:readme")).toBe(false);
    expect(startsWithWordCommand("/hive:good")).toBe(false);
    expect(startsWithWordCommand("then /hive:read abc")).toBe(false);
  });
});

describe("wordCommandsIn", () => {
  it("finds each word anywhere, in any case, back to back too", () => {
    expect([...wordCommandsIn("/hive:read x")]).toEqual(["hive:read"]);
    expect([...wordCommandsIn("see /hive:list")]).toEqual(["hive:list"]);
    expect([...wordCommandsIn("see\n/hive:READ x and /hive:read y")]).toEqual(["hive:read"]);
    expect([...wordCommandsIn("/hive:list /hive:read")]).toEqual(["hive:list", "hive:read"]);
  });

  it("ignores one glued to something, quoted, bracketed or longer", () => {
    for (const text of ["x/hive:read", "(/hive:read)", "`/hive:read`", "/hive:readme", "/hive:good", "no word"]) {
      expect(wordCommandsIn(text).size, text).toBe(0);
    }
  });
});

describe("isHiveWord", () => {
  it("is true for hive: names only", () => {
    expect(isHiveWord("hive:good")).toBe(true);
    expect(isHiveWord("Hive:Good")).toBe(true);
    expect(isHiveWord("hive")).toBe(false);
    expect(isHiveWord("context")).toBe(false);
  });
});

describe("hidden commands", () => {
  it("finds clear by its aliases reset and new, and config by settings", () => {
    expect(hiddenCommand("reset")?.name).toBe("clear");
    expect(hiddenCommand("new")?.name).toBe("clear");
    expect(refusedCommand("reset")?.name).toBe("clear");
    expect(refusedCommand("settings")?.name).toBe("config");
    expect(refusedCommand("CLEAR")?.name).toBe("clear");
  });

  it("hides effort without refusing it", () => {
    expect(hiddenCommand("effort")?.kind).toBe("process");
    expect(refusedCommand("effort")).toBeUndefined();
    expect(hiddenCommand("checkup")?.name).toBe("doctor");
    expect(refusedCommand("doctor")).toBeUndefined();
  });

  it("shows the commands that work in a hive turn", () => {
    for (const name of ["context", "compact", "usage", "code-review"]) expect(hiddenCommand(name)).toBeUndefined();
  });

  it("names each command once", () => {
    const names = HIDDEN_COMMANDS.flatMap((c) => [c.name, ...c.aliases]);
    expect(new Set(names).size).toBe(names.length);
  });

  it("words each refusal so it reads after the command", () => {
    for (const c of HIDDEN_COMMANDS.filter((c) => c.kind === "refused")) expect(c.why).toMatch(/^would .*\.$/);
  });
});

describe("HIVE_COMMAND_NAME", () => {
  it("names 23 actions", () => {
    expect(Object.values(HIVE_COMMAND_NAME).sort()).toEqual([
      "hive:accept", "hive:accept-and-land", "hive:back-to-build", "hive:back-to-mockup", "hive:back-to-refine", "hive:back-to-spec", "hive:back-to-try-it",
      "hive:discard-and-land", "hive:dont-keep", "hive:good", "hive:keep", "hive:land", "hive:leave-queue",
      "hive:mark-done", "hive:move-on", "hive:pause", "hive:prepare-and-land", "hive:retry", "hive:review", "hive:review-sign-off", "hive:run-step",
      "hive:sign-off", "hive:skip-mockup",
    ]);
  });
});

describe("takeFollowUp", () => {
  it("runs words, a command and the words after it as three turns", () => {
    let queue = ["one", "two", "/cmd", "three"];
    const turns: string[] = [];
    for (let next = takeFollowUp(queue); next; next = takeFollowUp(queue)) {
      turns.push(next.message);
      queue = next.rest;
    }
    expect(turns).toEqual(["one\n\ntwo", "/cmd", "three"]);
  });

  it("runs two commands one after the other", () => {
    expect(takeFollowUp(["/a", "/b"])).toEqual({ message: "/a", rest: ["/b"] });
  });

  it("answers null for nothing queued", () => {
    expect(takeFollowUp([])).toBeNull();
  });
});

it("says why a command goes without images", () => {
  expect(COMMAND_WITHOUT_IMAGES).toBe("A command goes without images. Send them in a message of their own.");
});
