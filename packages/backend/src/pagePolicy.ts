// The Content-Security-Policy of the hive's own page (docs/changelog/2026-12-23-page-content-security-policy.md): it
// loads, runs and talks to nothing but the hive itself, so a script smuggled into a chat, a spec or a report can't run
// or send anything away. A card's mockup and prepared output have a sandbox policy of their own (routes/api.ts).
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** A script element with no `src`: its text is the first group. */
const INLINE_SCRIPT = /<script(?![^>]*\ssrc\s*=)[^>]*>([\s\S]*?)<\/script\s*>/gi;

/**
 * The hash of each inline script in the page, as the policy names it. A browser reads every line ending as LF before
 * it hashes, and a checkout on Windows has CRLF, so the text is hashed with LF.
 */
export function inlineScriptHashes(html: string): string[] {
  return [...html.matchAll(INLINE_SCRIPT)].map(
    (match) => `'sha256-${createHash("sha256").update(match[1]!.replace(/\r\n?/g, "\n"), "utf8").digest("base64")}'`,
  );
}

/** The policy, with the inline scripts it lets run. Never 'unsafe-inline' or 'unsafe-eval'. */
export function policyFor(scriptHashes: string[]): string {
  return [
    "default-src 'self'",
    ["script-src 'self'", ...scriptHashes].join(" "),
    // `data:` is for the small icons a stylesheet and the service worker's notifications carry in themselves.
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * The policy for the built page in `pageDir`, by its own inline scripts. The page can be built again while the hive
 * runs, so a changed index.html is read again; while a build has it away, the last one read stands.
 */
export function pagePolicy(pageDir: string | undefined): () => string {
  let policy = policyFor([]);
  let read = "";
  return () => {
    if (!pageDir) return policy;
    try {
      const file = join(pageDir, "index.html");
      const { mtimeMs, size } = statSync(file);
      const version = `${mtimeMs} ${size}`;
      if (version !== read) {
        policy = policyFor(inlineScriptHashes(readFileSync(file, "utf8")));
        read = version;
      }
    } catch {
      // No page built, or one being built now.
    }
    return policy;
  };
}
