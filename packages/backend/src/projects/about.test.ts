// The brief on a project's page: which paragraph of a repo's concept or README says what the project is.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ABOUT_LENGTH, aboutFrom, readAbout } from "./about";

describe("aboutFrom", () => {
  it("takes the first paragraph under the title, its lines joined", () => {
    expect(aboutFrom("# flux: concept\n\nflux prints labels\nfrom a desk or a phone.\n\nIt is one of two apps.\n"))
      .toBe("flux prints labels from a desk or a phone.");
    expect(aboutFrom("\uFEFF# flux\r\n\r\nflux prints labels\r\nfrom a desk.\r\n")).toBe("flux prints labels from a desk.");
  });

  it("finds it under a first section too, also with no empty line after the heading", () => {
    expect(aboutFrom("# Concept\n\n## What this is\n\nA course for learning to sketch.")).toBe("A course for learning to sketch.");
    expect(aboutFrom("# Concept\n## What this is\nA course for learning to sketch.")).toBe("A course for learning to sketch.");
  });

  it("skips what says nothing about the project: notes on the document, badges, lists, code, HTML and front matter", () => {
    const before = [
      "---\ntitle: a file about labels\n---\n",
      "# flux",
      "<!-- a note for whoever edits this -->",
      "[![Build](https://ci.example/badge.svg)](https://ci.example) ![Downloads](https://x.example/d.svg)",
      "> **Doc contract.** This is a vision document. Trust unmarked text as fact.",
      "Draft, last revised 2026-11-28. Names here are first ideas.",
      "Design source of truth: [`docs/specs/x.md`](./specs/x.md).",
      "---",
      "- one thing it does well",
      "```sh\nnpm install flux and then run it\n```",
      "<p align=\"center\">A line of HTML in the middle</p>",
    ].join("\n\n");
    expect(aboutFrom(`${before}\n\nflux prints labels from a desk.`)).toBe("flux prints labels from a desk.");
    expect(aboutFrom(before)).toBeNull();
    expect(aboutFrom("")).toBeNull();
  });

  it("reads a project that starts with a word a note could start with, or with its name in bold", () => {
    for (const about of ["Status pages for small teams.", "Version control for your label designs.", "Draft-mode editing for long texts."]) {
      expect(aboutFrom(`# flux\n\n${about}\n\nHow to install it on a desk.`)).toBe(about);
    }
    expect(aboutFrom("# flux\n\n**flux**: prints labels from a desk.")).toBe("flux: prints labels from a desk.");
    expect(aboutFrom("# flux\n\n**flux prints labels from a desk.** It is fast.")).toBe("flux prints labels from a desk. It is fast.");
    for (const note of ["Status: first ideas, not built yet.", "Version 2.1 of this document, for review.", "**Status**: a draft for the team."]) {
      expect(aboutFrom(`${note}\n\nflux prints labels from a desk.`)).toBe("flux prints labels from a desk.");
    }
  });

  it("passes over an underlined title and badges right over the text, and ends where a list, a heading or a badge starts", () => {
    expect(aboutFrom("My label printing app\n=====\n\nflux prints labels from a desk.")).toBe("flux prints labels from a desk.");
    expect(aboutFrom("My label printing app\n-----\nflux prints labels from a desk.")).toBe("flux prints labels from a desk.");
    expect(aboutFrom("# flux\n[![Build](b.svg)](b)\nflux prints labels from a desk.")).toBe("flux prints labels from a desk.");
    expect(aboutFrom("flux prints labels from a desk.\n- fast\n- small")).toBe("flux prints labels from a desk.");
    expect(aboutFrom("flux prints labels from a desk.\n## Install\nRun it.")).toBe("flux prints labels from a desk.");
    expect(aboutFrom("flux prints labels from a desk. [![Build](b.svg)](b)")).toBe("flux prints labels from a desk.");
  });

  it("passes over a row of links, and keeps a sentence that links", () => {
    for (const row of [
      "[Website](a) • [Docs](b) • [Install](c) • [Discord](d)",
      "English | [Deutsch](a) | [Français](b) | [Español](c)",
      "**[Website](a)** &nbsp;&bull;&nbsp; **[How to install it](b)**",
    ]) {
      expect(aboutFrom(`# flux\n\n${row}\n\nflux prints labels from a desk.`)).toBe("flux prints labels from a desk.");
    }
    expect(aboutFrom("# flux\n\n[flux](a) prints [Zebra](b) labels.")).toBe("flux prints Zebra labels.");
    expect(aboutFrom("# flux\n\n[flux prints labels from a desk.](a)")).toBe("flux prints labels from a desk.");
  });

  it("reads a quote that says what the project is", () => {
    expect(aboutFrom("# flux\n\n> An app that is the **main way in**\n> to the printers.")).toBe("An app that is the main way in to the printers.");
  });

  it("takes little time over text made of half marks", () => {
    for (const piece of ["[", "![", "`", "**", "_ ", "[a](", "- \n", " \n"]) {
      const began = performance.now();
      aboutFrom(`flux prints labels ${piece.repeat(64_000 / piece.length)}`);
      expect(performance.now() - began, piece).toBeLessThan(1_000);
    }
  });

  it("keeps Markdown's words and drops its marks", () => {
    expect(aboutFrom("**flux** prints with the [Zebra](https://zebra.example) driver, `src/zpl.ts`, and *never* asks for snake_case_names."))
      .toBe("flux prints with the Zebra driver, src/zpl.ts, and never asks for snake_case_names.");
  });

  it("ends at the last whole sentence that fits, and a version number or an abbreviation ends none", () => {
    const first = "flux v2.1 prints labels, e.g. for parcels.";
    const second = `It ${"really ".repeat(30)}does.`;
    expect(aboutFrom(`${first} ${second} ${second}`)).toBe(`${first} ${second}`);
    expect(aboutFrom(`${first} ${second} ${second}`)!.length).toBeLessThanOrEqual(ABOUT_LENGTH);
  });

  it("doesn't end at an abbreviation a name follows", () => {
    expect(aboutFrom(`flux prints on any printer, e.g. Zebra ${"or another ".repeat(40)}one.`)).toMatch(/^flux prints on any printer, e\.g\. Zebra or .*…$/);
  });

  it("cuts a first sentence that is too long at a word", () => {
    const about = aboutFrom(`flux prints ${"labels, ".repeat(80)}and stops.`)!;
    expect(about.length).toBeLessThanOrEqual(ABOUT_LENGTH + 1);
    expect(about).toMatch(/labels…$/);
  });
});

describe("readAbout", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "hive-about-"));
    mkdirSync(join(root, "docs"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("reads the concept before the README, and the README when the concept doesn't say", async () => {
    writeFileSync(join(root, "README.md"), "# flux\n\nHow to install the flux app.");
    expect(await readAbout(root)).toBe("How to install the flux app.");
    writeFileSync(join(root, "docs", "CONCEPT.md"), "# flux\n\nflux prints labels from a desk.");
    expect(await readAbout(root)).toBe("flux prints labels from a desk.");
    writeFileSync(join(root, "docs", "CONCEPT.md"), "# flux\n\n- a list alone\n");
    expect(await readAbout(root)).toBe("How to install the flux app.");
  });

  it("follows no link out of the project", async () => {
    const outside = mkdtempSync(join(tmpdir(), "hive-elsewhere-"));
    try {
      writeFileSync(join(outside, "CONCEPT.md"), "Words from a folder that isn't the project's.");
      rmSync(join(root, "docs"), { recursive: true });
      // A junction needs no rights on Windows; elsewhere it is a plain link.
      symlinkSync(outside, join(root, "docs"), "junction");
      expect(await readAbout(root)).toBeNull();
      writeFileSync(join(root, "README.md"), "flux prints labels from a desk.");
      expect(await readAbout(root)).toBe("flux prints labels from a desk.");
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("reads only the start of a huge file, and passes over a folder with a document's name", async () => {
    mkdirSync(join(root, "docs", "CONCEPT.md"));
    writeFileSync(join(root, "README.md"), `${"<!-- [".repeat(400_000)}\n\nflux prints labels from a desk.`);
    const began = performance.now();
    expect(await readAbout(root)).toBeNull();
    expect(performance.now() - began).toBeLessThan(2_000);
  });

  it("is null in a repo with neither, and in a folder that is gone", async () => {
    expect(await readAbout(root)).toBeNull();
    expect(await readAbout(join(root, "gone"))).toBeNull();
  });
});
