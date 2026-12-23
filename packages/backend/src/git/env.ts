// The environment every git call of the hive's runs in.

/**
 * A call that names paths takes each one as its own name, never as a pattern: `[id].tsx` is that file and not `i.tsx`
 * or `d.tsx`, and a path that starts with `:` is no pathspec magic. Set only for a call with paths after `--`, and never
 * for a commit: a hook git starts inherits it, and a project's hook may well pass git a pattern. `check-ignore` is left out
 * too: it takes each path as a name already, and refuses to run with this set
 * (docs/changelog/2026-12-23-git-takes-every-path-as-written.md).
 */
export function gitEnv(args: readonly string[], extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const at = args.indexOf("--");
  const paths = at >= 0 && at < args.length - 1 && args[0] !== "commit" && args[0] !== "check-ignore";
  return { ...process.env, ...extra, ...(paths ? { GIT_LITERAL_PATHSPECS: "1" } : {}) };
}
