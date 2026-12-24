// `npm run look`: a hive to look at, on fake sessions (docs/changelog/2026-12-23-look-at-every-page.md).
//   npm run look                     serves it on 127.0.0.1:4391 until Ctrl+C (LOOK_PORT picks another port)
//   npm run look -- --shoot          shoots every page and says what is wrong with each, then ends
//     --skins andon,swiss            all four unless given
//     --themes light                 light and dark unless given
//     --widths 1440,390              these two unless given
//     --pages home,tryit             every page unless given
//     --out <folder>                 .hive-data/look unless given
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { dress, launchBrowser, measure, openPage, openTab, SKINS, THEMES } from "./browser";
import { startLook, type Look } from "./seed";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const { values } = parseArgs({
  options: {
    shoot: { type: "boolean", default: false },
    skins: { type: "string", default: SKINS.join() },
    themes: { type: "string", default: THEMES.join() },
    widths: { type: "string", default: "1440,390" },
    pages: { type: "string" },
    out: { type: "string", default: join(root, ".hive-data", "look") },
  },
});

process.on("unhandledRejection", (error) => {
  console.error(error);
  process.exit(1);
});

const asked = (list: string, known: readonly string[], what: string): string[] => {
  const names = list.split(",");
  const unknown = names.filter((name) => !known.includes(name));
  if (unknown.length) throw new Error(`No ${what} ${unknown.join(", ")}. There are: ${known.join(", ")}.`);
  return names;
};
const skins = asked(values.skins, SKINS, "skin");
const themes = asked(values.themes, THEMES, "theme");

console.log("Building the page…");
execFileSync(process.execPath, [join(root, "node_modules/vite/bin/vite.js"), "build", "--logLevel", "error"], {
  cwd: join(root, "packages/frontend"), stdio: "inherit",
});
console.log("Making a board with a card in every lane…");
const look = await startLook({
  port: values.shoot ? 0 : Number(process.env.LOOK_PORT ?? 4391), pageDir: join(root, "packages/frontend/dist"), log: console.log,
});

if (values.shoot) {
  const found = await shoot(look);
  await look.close();
  process.exit(found ? 1 : 0);
}
for (const [name, path] of Object.entries(look.pages)) console.log(`${name.padEnd(13)} ${look.url}${path}`);
console.log("Ctrl+C ends it.");
process.on("SIGINT", () => void look.close().then(() => process.exit(0)));

/** Shoots each page in each skin, theme and width, and prints what is wrong with it. True when anything is. */
async function shoot(look: Look): Promise<boolean> {
  const out = resolve(values.out);
  mkdirSync(out, { recursive: true });
  const known = Object.keys(look.pages);
  const names = values.pages === undefined ? known : asked(values.pages, known, "page");
  const said = new Set<string>();
  const browser = await launchBrowser();
  try {
    await Promise.all(values.widths.split(",").map(Number).map(async (width) => {
      const { tab, errors } = await openTab(browser, width);
      for (const name of names) {
        await openPage(tab, look, name);
        for (const skin of skins) {
          for (const theme of themes) {
            await dress(tab, skin, theme);
            const { contrast, targets, structure } = await measure(tab, width);
            for (const line of [...errors.splice(0), ...contrast.map((c) => `${skin} ${theme} contrast: ${c}`), ...targets.map((t) => `small: ${t}`), ...structure]) {
              said.add(`${name} at ${width}: ${line}`);
            }
            await tab.screenshot({ path: join(out, `${name}-${width}-${skin}-${theme}.png`), fullPage: width < 640, caret: "initial" });
          }
        }
      }
    }));
  } finally {
    await browser.close();
  }
  for (const line of said) console.log(line);
  console.log(`${said.size ? `${said.size} to look at.` : "Nothing wrong."} The pictures are in ${out}`);
  return said.size > 0;
}
