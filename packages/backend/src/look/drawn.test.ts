// The page as a browser draws it, in every skin and theme (docs/changelog/2026-12-23-look-at-every-page.md).
// skins.test.ts checks the tokens' own pairs; this checks what stands on what once a component has mixed them, and how
// large each control really is.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { removeTemp } from "../testing";
import { type Browser, dress, launchBrowser, measure, openPage, openTab, SKINS, THEMES } from "./browser";
import { type Look, startLook } from "./seed";

const root = join(import.meta.dirname, "../../../..");
const browser = await launchBrowser().catch(() => null);

describe.skipIf(!browser)("the drawn page (needs Google Chrome or Microsoft Edge)", () => {
  let look: Look;
  let page: string;

  beforeAll(async () => {
    page = mkdtempSync(join(tmpdir(), "hive-look-page-"));
    execFileSync(process.execPath, [
      join(root, "node_modules/vite/bin/vite.js"), "build", "--logLevel", "error", "--outDir", page, "--emptyOutDir",
    ], { cwd: join(root, "packages/frontend") });
    expect(existsSync(join(page, "index.html"))).toBe(true);
    look = await startLook({ port: 0, pageDir: page });
  }, 600_000);
  afterAll(async () => {
    await (browser as Browser).close();
    await look?.close();
    removeTemp(page);
  }, 60_000);

  for (const width of [1440, 390]) {
    it(`holds its contrast, its target sizes and its structure at ${width} px, on every page`, async () => {
      const { tab, errors } = await openTab(browser as Browser, width);
      const found = new Set<string>();
      for (const name of Object.keys(look.pages)) {
        await openPage(tab, look, name);
        for (const skin of SKINS) {
          for (const theme of THEMES) {
            await dress(tab, skin, theme);
            const { contrast, targets, structure } = await measure(tab, width);
            for (const line of contrast) found.add(`${name}, ${skin} ${theme}: ${line}`);
            for (const line of [...targets, ...structure]) found.add(`${name}, ${skin}: ${line}`);
          }
        }
        for (const line of errors.splice(0)) found.add(`${name}: ${line}`);
      }
      expect([...found]).toEqual([]);
    }, 600_000);
  }
});
