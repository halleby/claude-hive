import { describe, expect, it } from "vitest";
import { goesToLink, goesToPath, goesToShape, nextStep, owedSteps, resultOf, stepOwed, type StepRun } from "./result";

const spec = (section: string) => `# A card\n\n## Outcome\n\n**What you get:**\n\n- A thing.\n\n${section}\n\n## Key decisions\n\n- None.\n`;

const EXAMPLE = `## The result

- **What:** The review page, round three.
- **Goes to:** Artifact · https://claude.ai/artifact/Qm3x7Rk2vB
- **Steps outside the repo:**
  1. Publish the draft to the review page.
     - Waits for your yes.
     - Read back: the page's version is new, and its banner says round two is closed.`;

const run = (over: Partial<StepRun> = {}): StepRun => ({
  state: null, prepared: null, ran: null, link: null, found: [], readBy: null, reason: null, at: "2026-12-09T10:00:00Z",
  base: null, ...over,
});

describe("resultOf", () => {
  it("parses the spec's own example", () => {
    expect(resultOf(spec(EXAMPLE))).toEqual({
      what: "The review page, round three.",
      goesTo: "Artifact · https://claude.ai/artifact/Qm3x7Rk2vB",
      steps: [{
        key: "Publish the draft to the review page",
        name: "Publish the draft to the review page",
        when: "yes",
        readBack: "the page's version is new, and its banner says round two is closed.",
      }],
    });
  });

  it("reads `none.` as no steps", () => {
    const parsed = resultOf(spec("## The result\n\n- **What:** The app.\n- **Goes to:** The app.\n- **Steps outside the repo:** none."));
    expect(parsed).toEqual({ what: "The app.", goesTo: "The app.", steps: [] });
  });

  it("reads each flag, and a step with no known flag waits for your yes", () => {
    const parsed = resultOf(spec(`## The result

- **What:** A report.
- **Goes to:** docs/report.md
- **Steps outside the repo:**
  1. Mail it.
     - Runs in Build.
     - Read back: the mail is in Sent.
  2. Deploy the site.
     - Runs after the landing.
     - Read back: the site shows the new version.
  3. Post the link
     to the channel.
     - Whenever you like.
     - Read back: the post is there.`));
    expect("error" in parsed).toBe(false);
    if ("error" in parsed) return;
    expect(parsed.steps.map((s) => [s.key, s.when])).toEqual([
      ["Mail it", "build"],
      ["Deploy the site", "after"],
      ["Post the link to the channel", "yes"],
    ]);
  });

  it("returns an error for a spec with no section", () => {
    expect(resultOf(spec(""))).toEqual({ error: "The spec has no `## The result` section." });
    expect(resultOf(null)).toEqual({ error: "The spec has no `## The result` section." });
  });

  it("returns an error that says why for a section that doesn't read", () => {
    const noGoesTo = resultOf(spec("## The result\n\n- **What:** The app.\n- **Steps outside the repo:** none."));
    expect(noGoesTo).toEqual({ error: "The result has no `**Goes to:**` line." });
    const noSteps = resultOf(spec("## The result\n\n- **What:** A page.\n- **Goes to:** There.\n- **Steps outside the repo:**"));
    expect(noSteps).toHaveProperty("error");
    const noReadBack = resultOf(spec("## The result\n\n- **What:** A page.\n- **Goes to:** There.\n- **Steps outside the repo:**\n  1. Publish it.\n     - Waits for your yes."));
    expect(noReadBack).toEqual({ error: "Step 1, “Publish it”, has no `Read back:` line." });
    const words = resultOf(spec("## The result\n\n- **What:** A page.\n- **Goes to:** There.\n- **Steps outside the repo:** some."));
    expect(words).toHaveProperty("error");
  });

  it("reads a spec with Windows line ends", () => {
    const parsed = resultOf(spec(EXAMPLE).replace(/\n/g, "\r\n"));
    expect("error" in parsed ? parsed.error : parsed.steps[0]?.when).toBe("yes");
  });
});

describe("Recorded in", () => {
  const ERROR = "**Recorded in:** must be one `.md` file in the repo, such as `docs/changelog/2026-12-12-review-page.md`.";
  const withRecorded = (said: string) => spec(`${EXAMPLE}\n- **Recorded in:** ${said}`);

  it("reads the file, with and without backticks", () => {
    const plain = resultOf(withRecorded("docs/changelog/2026-12-11-review-page.md"));
    expect(plain).toMatchObject({ recordedIn: "docs/changelog/2026-12-11-review-page.md" });
    const ticked = resultOf(withRecorded("`docs/changelog/x.md`"));
    expect(ticked).toMatchObject({ recordedIn: "docs/changelog/x.md" });
    expect(resultOf(withRecorded("`docs/changelog/x.md`."))).toMatchObject({ recordedIn: "docs/changelog/x.md" });
  });

  it("reads it in any order, also with no steps", () => {
    const first = resultOf(spec(`## The result

- **Recorded in:** docs/changelog/x.md
- **What:** The app.
- **Goes to:** The app.
- **Steps outside the repo:** none.`));
    expect(first).toEqual({ what: "The app.", goesTo: "The app.", steps: [], recordedIn: "docs/changelog/x.md" });
    const middle = resultOf(spec(`## The result

- **What:** The review page, round three.
- **Recorded in:** \`docs/x.md\`
- **Goes to:** Artifact · https://claude.ai/artifact/Qm3x7Rk2vB
- **Steps outside the repo:**
  1. Publish the draft to the review page.
     - Waits for your yes.
     - Read back: the page's version is new.`));
    expect(middle).toMatchObject({ recordedIn: "docs/x.md", steps: [{ key: "Publish the draft to the review page" }] });
  });

  it("refuses anything that isn't one .md file in the repo", () => {
    for (const said of [
      "", "docs/change log/x.md", "../x.md", "docs/../x.md", ".hive/x.md", "docs/.notes/x.md", "/abs/x.md",
      "C:/repo/x.md", "c:x.md", "https://example.com/x.md", "docs/x.txt", "docs/x", "docs\\x.md", "a.md b.md",
    ]) {
      expect(resultOf(withRecorded(said)), said).toEqual({ error: ERROR });
    }
  });

  it("leaves a spec without it parsed as before", () => {
    const parsed = resultOf(spec(EXAMPLE));
    expect(parsed).not.toHaveProperty("recordedIn");
  });

  it("refuses the bullet twice", () => {
    expect(resultOf(spec(`${EXAMPLE}\n- **Recorded in:** a.md\n- **Recorded in:** b.md`))).toHaveProperty("error");
  });
});

describe("the Goes to's shape", () => {
  it("finds a link, a repo path or words", () => {
    expect(goesToLink("Artifact · https://claude.ai/artifact/Qm3x7Rk2vB")).toBe("https://claude.ai/artifact/Qm3x7Rk2vB");
    expect(goesToShape("Artifact · https://claude.ai/artifact/Qm3x7Rk2vB")).toBe("link");
    expect(goesToPath("`docs/report.md`")).toBe("docs/report.md");
    expect(goesToShape("docs/report.md")).toBe("path");
    expect(goesToShape("The app.")).toBe("words");
    expect(goesToPath("../outside.md")).toBeNull();
    expect(goesToPath("C:/outside.md")).toBeNull();
  });
});

describe("what is still owed", () => {
  const result = {
    what: "x", goesTo: "y",
    steps: [
      { key: "Deploy.", name: "Deploy.", when: "after" as const, readBack: "up" },
      { key: "Publish.", name: "Publish.", when: "yes" as const, readBack: "there" },
    ],
  };

  it("counts a run that only ran in Build as done only with Check left out", () => {
    expect(stepOwed(run({ state: "ran" }), false)).toBe(true);
    expect(stepOwed(run({ state: "ran" }), true)).toBe(false);
    expect(stepOwed(run({ state: "done" }), false)).toBe(false);
    expect(stepOwed(undefined, false)).toBe(true);
  });

  it("skips a step after the landing until the card has landed", () => {
    expect(nextStep(result, {}, false, false)?.key).toBe("Publish.");
    expect(nextStep(result, { "Publish.": run({ state: "done" }) }, false, false)?.key).toBe("Deploy.");
    expect(nextStep(result, {}, false, true)?.key).toBe("Deploy.");
    expect(owedSteps(result, { "Publish.": run({ state: "done" }), "Deploy.": run({ state: "done" }) }, false)).toEqual([]);
  });
});
