// The limit on what every session loads (docs/specs/2026-12-16-loaded-docs-back-under-140k.md, The count test).
// CLAUDE.md and each doc it imports with an `@` path stay under LOADED_DOCS_LIMIT characters together, counted with LF
// line ends. Over the limit, the message tells the session to ask the person which section moves.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const LOADED_DOCS_LIMIT = 140_000;

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/** The `@` paths a CLAUDE.md imports: each `@path` that starts a word, outside code blocks and inline code spans. */
function importsOf(claudeMd: string): string[] {
  const prose = claudeMd
    .replace(/\r\n/g, "\n")
    .replace(/^```[^\n]*\n[\s\S]*?^```[^\n]*$/gm, "")
    .replace(/`[^`\n]*`/g, "");
  return [...prose.matchAll(/(?:^|\s)@(\S+)/gm)].map((match) => match[1]!);
}

/** A file's length in characters, with CRLF turned into LF. */
function charactersIn(path: string): number {
  return readFileSync(path, "utf8").replace(/\r\n/g, "\n").length;
}

const figure = (n: number) => n.toLocaleString("en-US");

describe("importsOf", () => {
  it("takes each @ path that starts a word, and skips code and addresses", () => {
    const text = [
      "- @docs/CONCEPT.md — what the hive does.",
      "@docs/ARCHITECTURE.md",
      "Mail noreply@anthropic.com, or see `@docs/IN-CODE.md`.",
      "```",
      "@docs/IN-A-BLOCK.md",
      "```",
      "\t@docs/DESIGN-PRINCIPLES.md",
    ].join("\r\n");
    expect(importsOf(text)).toEqual(["docs/CONCEPT.md", "docs/ARCHITECTURE.md", "docs/DESIGN-PRINCIPLES.md"]);
  });
});

describe("the loaded docs", () => {
  it(`stay under ${figure(LOADED_DOCS_LIMIT)} characters together`, () => {
    const imports = importsOf(readFileSync(join(ROOT, "CLAUDE.md"), "utf8"));
    expect(imports, "CLAUDE.md imports no doc with an @ path. The count reads its imports from CLAUDE.md.").not.toEqual(
      [],
    );

    const counts = [{ path: "CLAUDE.md", characters: charactersIn(join(ROOT, "CLAUDE.md")) }];
    for (const path of imports) {
      const file = join(ROOT, path);
      expect(existsSync(file), `CLAUDE.md imports @${path}, and ${path} doesn't exist.`).toBe(true);
      counts.push({ path, characters: charactersIn(file) });
    }

    const total = counts.reduce((sum, { characters }) => sum + characters, 0);
    const message =
      `CLAUDE.md and the docs it loads hold ${figure(total)} characters, over the ${figure(LOADED_DOCS_LIMIT)} limit. ` +
      `${counts.map(({ path, characters }) => `${path} ${figure(characters)}`).join("; ")}. ` +
      "Ask the person with AskUserQuestion which section moves: one of docs/CONCEPT.md into docs/concept/, " +
      "or one of docs/DESIGN-PRINCIPLES.md into docs/design-principles/. Then move it as CLAUDE.md says.";
    expect(total, message).toBeLessThanOrEqual(LOADED_DOCS_LIMIT);
  });
});
