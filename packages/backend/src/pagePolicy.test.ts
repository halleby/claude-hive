// The page's Content-Security-Policy (docs/changelog/2026-12-23-page-content-security-policy.md), held to the page's
// real inline script.
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { inlineScriptHashes, pagePolicy, policyFor } from "./pagePolicy";
import { type Harness, startHarness } from "./remote/harness";

const page = readFileSync(join(import.meta.dirname, "../../frontend/index.html"), "utf8");
const sha = (text: string) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

const dirs: string[] = [];
const pageDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "hive-policy-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("the page's Content-Security-Policy", () => {
  it("lets the page's own pre-paint script run, by its hash, whatever line endings the checkout has", () => {
    const lf = page.replace(/\r\n/g, "\n");
    const script = lf.slice(lf.indexOf("<script>") + "<script>".length, lf.indexOf("</script>"));
    expect(script).toContain('localStorage.getItem("hive.theme")');
    expect(inlineScriptHashes(lf)).toEqual([sha(script)]);
    expect(inlineScriptHashes(lf.replace(/\n/g, "\r\n"))).toEqual([sha(script)]);
  });

  it("has nothing else in the page that a policy without 'unsafe-inline' stops", () => {
    const outside = page.replace(/<!--[\s\S]*?-->/g, "").replace(/<script>[\s\S]*?<\/script>/, "");
    expect(outside).not.toMatch(/\son[a-z]+\s*=/i);
    expect(outside).not.toMatch(/\sstyle\s*=|<style/i);
    expect(outside).not.toMatch(/javascript:/i);
  });

  it("allows the hive alone, and no inline script but the hashed ones", () => {
    expect(policyFor(["'sha256-x'"])).toBe(
      "default-src 'self'; script-src 'self' 'sha256-x'; img-src 'self' data:; object-src 'none'; base-uri 'none'; " +
        "form-action 'self'; frame-ancestors 'none'",
    );
    expect(policyFor([])).not.toMatch(/unsafe|\*|https?:/);
  });

  it("reads a page that was built again, and keeps the last policy while a build has it away", () => {
    const dir = pageDir();
    const file = join(dir, "index.html");
    writeFileSync(file, "<script>one()</script><script type=module src=/a.js></script>");
    const policy = pagePolicy(dir);
    expect(policy()).toBe(policyFor([sha("one()")]));
    writeFileSync(file, "<script>three()</script>");
    utimesSync(file, new Date(), new Date(Date.now() + 5000));
    expect(policy()).toBe(policyFor([sha("three()")]));
    rmSync(file);
    expect(policy()).toBe(policyFor([sha("three()")]));
    expect(pagePolicy(undefined)()).toBe(policyFor([]));
  });

  describe("as the hive serves it", () => {
    let h: Harness;
    beforeAll(async () => {
      h = await startHarness({ remoteOn: true });
      writeFileSync(join(h.pageDir, "index.html"), page);
    });
    afterAll(() => h.close());

    it("sends it with the page on the desktop, on the Trust page's plain http and on the phone's https", async () => {
      const policy = policyFor(inlineScriptHashes(page));
      expect(policy).toContain("'sha256-");
      for (const reply of [
        await h.local("GET", "/"), await h.local("GET", "/cards/c1"), await h.plain("GET", "/"), await h.phone("GET", "/pair/x"),
      ]) {
        expect(reply.status).toBe(200);
        expect(reply.text).toContain("localStorage");
        expect(reply.headers["content-security-policy"]).toBe(policy);
      }
    });

    it("leaves a mockup its own sandbox policy", async () => {
      const mockup = await h.local("GET", `/api/cards/${h.card.id}/mockup/index.html`);
      expect(mockup.status).toBe(200);
      expect(mockup.headers["content-security-policy"]).toBe("sandbox allow-scripts allow-forms allow-popups allow-modals");
      expect(mockup.headers["x-frame-options"]).toBeUndefined();
    });
  });
});
