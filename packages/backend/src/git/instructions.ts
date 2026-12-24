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

/** The longest word read as a path, and the most places a commit's imports may end in all: past either, nobody can tell. */
const LONGEST_PATH = 1024;
const MOST_ENDS = 100_000;

/** A path from the repo's top, as git names it: no `./`, no `//` and no slash at its end. `.` is the top itself. */
const inRepo = (path: string): string => posix.normalize(path).replace(/(?<=.)\/+$/, "");

/**
 * Every path a text may import with `@path`, from the repo's top. Where a path ends isn't certain: Claude Code reads
 * Markdown, so a heading's name, a code span, bold or a sentence's own marks may end it, and a file may hold any of them
 * in its name. So each place it could end gives a path, and only the ones that name a file count. A path in code counts
 * too, though Claude Code leaves it out: one path too many only asks for a press. A path outside the repo is left out.
 * Null when the text holds a word too long to be a path, or more places than `ends.left`, which it counts down.
 */
export function importsOf(text: string, from: string, ends = { left: MOST_ENDS }): string[] | null {
  const found = new Set<string>();
  // Looked ahead, so a second `@` inside the first one's word, as in `@a.md`/`@b.md`, is found too.
  for (const [, word] of text.matchAll(/(?<![A-Za-z0-9@])@(?=((?:\\ |\S){1,1025}))/g)) {
    if (word!.length > LONGEST_PATH) return null;
    for (let end = 1; end <= word!.length; end++) {
      if (end < word!.length && /[A-Za-z0-9]/.test(word![end]!)) continue;
      if (ends.left-- <= 0) return null;
      const path = word!.slice(0, end);
      for (const name of [path.replace(/\\ /g, " "), path.replace(/\\ /g, " ").replace(/\\/g, "/"), path.replace(/\\(?=[^A-Za-z0-9])/g, "")]) {
        if (/^(~|\/|[a-z]:)/i.test(name)) continue;
        const at = inRepo(posix.join(posix.dirname(from), name));
        if (at !== ".." && !at.startsWith("../")) found.add(at);
      }
    }
  }
  return [...found];
}

/** How many symbolic links in a row are followed: more than any system opens (Windows 63, Linux 40), so a loop ends. */
const LINK_DEPTH = 64;

/** A commit's files, with a symbolic link's own target. */
async function treeOf(root: string, commit: string): Promise<{ files: string[]; links: Map<string, string> }> {
  const tree = await git(root, ["ls-tree", "-r", "-z", "--full-tree", commit]);
  if (!tree.ok) throw new Error(tree.stderr.trim() || `${commit} couldn't be read`);
  const files: string[] = [];
  const links = new Map<string, string>();
  for (const entry of tree.stdout.split("\0").filter(Boolean)) {
    const [, mode, sha, path] = /^(\d+) \w+ (\w+)\t([\s\S]*)$/.exec(entry)!;
    files.push(path!);
    if (mode !== "120000") continue;
    const target = await git(root, ["cat-file", "blob", sha!]);
    if (!target.ok) throw new Error(target.stderr.trim() || `${path} couldn't be read`);
    links.set(path!.toLowerCase(), inRepo(posix.join(posix.dirname(path!), target.stdout.trim().replace(/\\/g, "/"))));
  }
  return { files, links };
}

/**
 * Every file of a commit that later sessions read without its own path saying so, in lower case: what an instruction file
 * imports with `@path`, directly or through another file, and what a symbolic link in their place points at. Null when
 * the imports are too many or too long to read, so any file may be one.
 */
export async function importedInstructions(root: string, commit: string): Promise<Set<string> | null> {
  const { files, links } = await treeOf(root, commit);
  const imported = new Set<string>();
  // By its lower case, since the file system of a Mac or a Windows PC finds a file whatever its case.
  const named = new Set(files.map((file) => file.toLowerCase()));
  /**
   * The files a path names: itself, or through a link in it, and every file under it when it is a linked folder, through
   * the links in that folder too.
   */
  const reach = (first: string): string[] => {
    const fresh: string[] = [];
    const queue: [path: string, linksBefore: number][] = [[first.toLowerCase(), 0]];
    const seen = new Set<string>();
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [path, before] = next;
      if (seen.has(path) || before > LINK_DEPTH) continue;
      seen.add(path);
      for (const file of before > 0 || named.has(path) ? files : []) {
        const at = file.toLowerCase();
        if (at !== path && !(before > 0 && (path === "." || at.startsWith(`${path}/`)))) continue;
        if (!imported.has(at)) fresh.push(file);
        imported.add(at);
        if (at !== path && links.has(at)) queue.push([at, before]);
      }
      const link = [...links.keys()].find((at) => path === at || path.startsWith(`${at}/`));
      if (link !== undefined) queue.push([inRepo(links.get(link)! + path.slice(link.length)).toLowerCase(), before + 1]);
    }
    return fresh;
  };
  const obeyed = files.filter((path) => isInstructionFile(path) && !links.has(path.toLowerCase()) && /\.mdx?$/i.test(path));
  // A link where a file or a folder of instructions stands: CLAUDE.md, `.claude` itself or one of its skills.
  const linked = files.filter((path) => links.has(path.toLowerCase()) && (isInstructionFile(path) || isInstructionFile(`${path}/x.md`)));
  let next = [...obeyed, ...linked.flatMap(reach)];
  const ends = { left: MOST_ENDS };
  for (let depth = 0; depth < IMPORT_DEPTH && next.length > 0; depth++) {
    const reached: string[] = [];
    for (const [from, line] of await linesWithAt(root, commit, next)) {
      const paths = importsOf(line, from, ends);
      if (paths === null) return null;
      for (const path of paths) reached.push(...reach(path));
    }
    next = reached;
  }
  return imported;
}

/** Each line with an `@` in the given files of a commit, with its file. One git call for a hundred files. */
async function linesWithAt(root: string, commit: string, paths: readonly string[]): Promise<[string, string][]> {
  const lines: [string, string][] = [];
  for (let i = 0; i < paths.length; i += 100) {
    const found = await git(root, [
      "grep", "--no-color", "--full-name", "-a", "-z", "-F", "-e", "@", commit, "--", ...paths.slice(i, i + 100),
    ]);
    // No match at all ends with an error code and no words.
    if (!found.ok && !/^Command failed/.test(found.stderr)) throw new Error(found.stderr);
    for (const line of found.stdout.split("\n").filter(Boolean)) {
      const at = line.indexOf("\0");
      lines.push([line.slice(commit.length + 1, at), line.slice(at + 1)]);
    }
  }
  return lines;
}

/**
 * Tells which paths later sessions obey, as the repo stands before and after a change: a file either side imports counts,
 * so a card can't take a doc out of CLAUDE.md, or put it in, and change it unseen. Every path does when a side's imports
 * can't be read.
 */
export async function instructionTest(root: string, commits: readonly string[]): Promise<(path: string) => boolean> {
  const sets = await Promise.all(commits.map((commit) => importedInstructions(root, commit)));
  return (path) => isInstructionFile(path) || sets.some((set) => set === null || set.has(path.toLowerCase()));
}
