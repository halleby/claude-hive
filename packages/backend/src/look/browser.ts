// The installed browser on a look server's pages (docs/changelog/2026-12-23-look-at-every-page.md): opens each page,
// dresses it in a skin and theme, and measures what is drawn.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { launchBrowser, type Browser, type Page } from "../preview/mockupShot";
import type { Look } from "./seed";

export const SKINS = ["andon", "fluent", "swiss", "legible", "hifi", "munich"] as const;
export const THEMES = ["light", "dark"] as const;
/** Below this the page takes its phone layout. */
const PHONE_WIDTH = 640;

const IN_PAGE = readFileSync(fileURLToPath(new URL("./inPage.js", import.meta.url)), "utf8");
/** No transition, so a colour read right after a change of skin is the new one. */
const STILL = "*, *::before, *::after { transition: none !important; animation: none !important; }";

export { launchBrowser };
export type { Browser, Page };

/** A tab at one width, with what the page logged as an error since the last page opened. */
export async function openTab(browser: Browser, width: number): Promise<{ tab: Page; errors: string[] }> {
  const context = await browser.newContext({
    viewport: { width, height: width < PHONE_WIDTH ? 844 : 900 }, reducedMotion: "reduce", serviceWorkers: "block",
  });
  const tab = await context.newPage();
  const errors: string[] = [];
  tab.on("pageerror", (error) => errors.push(`page error: ${(error as Error).message}`));
  tab.on("console", (message) => {
    const { type, text } = message as { type(): string; text(): string };
    // A route the look server leaves out, such as the restart's, answers 404: the page handles it.
    if (type.call(message) === "error" && !/404/.test(text.call(message))) errors.push(`console: ${text.call(message).slice(0, 200)}`);
  });
  return { tab, errors };
}

/** Opens a page and waits until it has drawn its own content. */
export async function openPage(tab: Page, look: Look, name: string): Promise<void> {
  await tab.goto(look.url + look.pages[name], { waitUntil: "load", timeout: 60_000 });
  await tab.evaluate(IN_PAGE);
  // A sheet made in code, since the page's policy refuses a style element, as it should (pagePolicy.ts).
  await tab.evaluate(`(() => {
    const still = new CSSStyleSheet();
    still.replaceSync(${JSON.stringify(STILL)});
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, still];
  })()`);
  // Drawn once the text has stood still for 250 ms: every page fills in from one or two reads.
  await tab.evaluate(`new Promise((done) => {
    let last = "", since = performance.now(); const start = since;
    const look = () => {
      const now = performance.now(), text = document.body.innerText;
      if (text !== last) { last = text; since = now; }
      if ((now - since > 250 && text.trim()) || now - start > 15000) done(); else setTimeout(look, 50);
    };
    look();
  })`);
}

/** Dresses the open page in a skin and theme, as Settings does. */
export const dress = (tab: Page, skin: string, theme: string): Promise<unknown> =>
  tab.evaluate(`Object.assign(document.documentElement.dataset, { skin: ${JSON.stringify(skin)}, theme: ${JSON.stringify(theme)} }), undefined`);

export const LAYOUTS = ["tightened", "rail", "workbench"] as const;

/** Picks the desktop's layout for every page the tab opens from now on, as Settings' Layout does. */
export const layOut = (tab: Page, layout: string): Promise<unknown> => keep(tab, "hive.layout", layout);

/** Keeps a choice in the browser's storage for every page the tab opens from now on, as Settings does. */
export const keep = (tab: Page, key: string, value: string): Promise<unknown> =>
  tab.addInitScript(`try { localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)}); } catch {}`);

/** What is wrong with the page as drawn now, one line each. */
export async function measure(tab: Page, width: number): Promise<{ contrast: string[]; targets: string[]; structure: string[] }> {
  return await tab.evaluate(
    `({ contrast: hiveLook.contrast(), targets: hiveLook.smallTargets(${width < PHONE_WIDTH}), structure: hiveLook.structure() })`,
  ) as { contrast: string[]; targets: string[]; structure: string[] };
}
