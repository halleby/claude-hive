import { posix } from "node:path";
import { git } from "./index";

/**
 * Which files of a repo later sessions obey, for Ship's warning, a project that lands by itself, and the docs that may
 * skip Check (docs/changelog/2026-12-23-a-landing-names-changed-instructions.md).
 */

/** How many imports deep Claude Code follows an `@path` from a CLAUDE.md. One more is read, to be sure. */
const IMPORT_DEPTH = 6;

/**
 * A file later sessions obey, by its path alone: any CLAUDE.md or AGENTS.md, `.claude/`, `.mcp.json`, the rulebook, and
 * Markdown in a `roles/` folder at the top, where a hive's own role prompts are.
 */
export function isInstructionFile(path: string): boolean {
  return /(^|\/)((CLAUDE|AGENTS)(\.local)?\.md|\.mcp\.json)$/i.test(path) || /(^|\/)\.claude\//i.test(path) ||
    /^roles\/.+\.md$/i.test(path) || path.toLowerCase() === "docs/hive/rulebook.md";
}

/**
 * A text page nobody runs, by its path in the repo: a Markdown or text file in a `docs/` folder, or a Markdown file at the
 * top. A file later sessions obey isn't one, and neither is Markdown anywhere else.
 */
export function isDocFile(path: string): boolean {
  if (isInstructionFile(path)) return false;
  return /^(?:.*\/)?docs\/.+\.(?:mdx?|txt|rst|adoc)$/i.test(path) || /^[^/]+\.md$/i.test(path);
}

/**
 * The files a text imports with `@path`, as paths from the repo's top. A path in code isn't an import, and neither is one
 * outside the repo.
 */
export function importsOf(text: string, from: string): string[] {
  const prose = text.replace(/^(```|~~~)[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");
  const found = new Set<string>();
  for (const [, path] of prose.matchAll(/(?:^|[\s(])@((?:\\ |[^\s])+)/gm)) {
    const bare = path!.replace(/\\ /g, " ").replace(/#.*$/, "");
    if (/^(~|\/|[a-z]:)/i.test(bare)) continue;
    // The end of a sentence isn't part of the path, but the file may be named either way.
    for (const name of [bare, bare.replace(/[.,;:!?)]+$/, "")]) {
      const inRepo = posix.normalize(posix.join(posix.dirname(from), name));
      if (name && !inRepo.startsWith("../") && inRepo !== "..") found.add(inRepo);
    }
  }
  return [...found];
}

/** Every file the CLAUDE.md files of a commit import, directly or through each other, in lower case. */
export async function importedInstructions(root: string, commit: string): Promise<Set<string>> {
  const tree = await git(root, ["ls-tree", "-r", "-z", "--name-only", "--full-tree", commit]);
  if (!tree.ok) throw new Error(tree.stderr.trim() || `${commit} couldn't be read`);
  const files = tree.stdout.split("\0").filter(Boolean);
  // By its lower case, since the file system of a Mac or a Windows PC finds a file whatever its case.
  const byName = new Map(files.map((path) => [path.toLowerCase(), path]));
  const imported = new Set<string>();
  let next = files.filter((path) => /(^|\/)CLAUDE(\.local)?\.md$/i.test(path));
  for (let depth = 0; depth < IMPORT_DEPTH && next.length > 0; depth++) {
    const texts = await Promise.all(next.map((path) => git(root, ["show", `${commit}:${path}`])));
    const reached: string[] = [];
    texts.forEach((text, i) => {
      if (!text.ok) throw new Error(text.stderr.trim() || `${next[i]} couldn't be read`);
      for (const path of importsOf(text.stdout, next[i]!)) {
        const real = byName.get(path.toLowerCase());
        if (!real || imported.has(real.toLowerCase())) continue;
        imported.add(real.toLowerCase());
        reached.push(real);
      }
    });
    next = reached;
  }
  return imported;
}

/**
 * Tells which paths later sessions obey, as the repo stands before and after a change: a file either side imports counts,
 * so a card can't take a doc out of CLAUDE.md, or put it in, and change it unseen.
 */
export async function instructionTest(root: string, commits: readonly string[]): Promise<(path: string) => boolean> {
  const sets = await Promise.all(commits.map((commit) => importedInstructions(root, commit)));
  return (path) => isInstructionFile(path) || sets.some((set) => set.has(path.toLowerCase()));
}
