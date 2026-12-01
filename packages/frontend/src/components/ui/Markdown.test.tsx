import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { codeText, Markdown, markdownToPlain, type MarkdownVariant } from "./Markdown";

const VARIANTS: (MarkdownVariant | undefined)[] = ["chat", "inline", undefined];

function md(text: string, variant?: MarkdownVariant) {
  return render(<Markdown variant={variant}>{text}</Markdown>).container;
}

describe("Markdown", () => {
  it("renders a whole message in the chat variant: headings, lists, a table, code, a quote, bold and italic", () => {
    const text = [
      "# One",
      "## Two",
      "### Three",
      "- a\n- b",
      "1. first\n2. second",
      "| x | y |\n| - | - |\n| 1 | 2 |",
      "```\nconst a = 1;\n```",
      "> quoted",
      "Some **bold**, *italic* and `code`.",
    ].join("\n\n");
    const root = md(text, "chat").firstElementChild!;
    expect(root.tagName).toBe("DIV");
    expect(root).toHaveAttribute("data-variant", "chat");
    for (const tag of ["h1", "h2", "h3", "ul", "ol", "table", "pre > code", "blockquote", "strong", "em", "p > code"]) {
      expect(root.querySelector(tag), tag).not.toBeNull();
    }
    expect(root.querySelector("h1")).toHaveTextContent("One");
    expect(root.querySelector("pre > code")).toHaveTextContent("const a = 1;");
  });

  it("keeps a single line break as a <br> in the chat and inline variants, and a soft break in the page look", () => {
    expect(md("one\ntwo", "chat").querySelector("br")).not.toBeNull();
    expect(md("one\ntwo", "inline").querySelector("br")).not.toBeNull();
    const page = md("one\ntwo");
    expect(page.querySelector("br")).toBeNull();
    expect(page.querySelector("p")).toHaveTextContent("one two");
  });

  it.each(VARIANTS)("shows raw HTML as text, never as an element (%s)", (variant) => {
    const container = md("Say <b>tag</b> here", variant);
    expect(container.querySelector("b")).toBeNull();
    expect(container).toHaveTextContent("Say <b>tag</b> here");
  });

  it.each(["chat", undefined] as const)("opens http, https and mailto links in a new tab (%s)", (variant) => {
    const container = md("[a](http://a.example) [b](https://b.example/x) [c](mailto:c@example.com)", variant);
    const links = [...container.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "http://a.example",
      "https://b.example/x",
      "mailto:c@example.com",
    ]);
    for (const a of links) {
      expect(a).toHaveAttribute("target", "_blank");
      expect(a).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  it.each(VARIANTS)("renders a relative path link and a javascript: link as text, with no anchor (%s)", (variant) => {
    const container = md("[the spec](docs/specs/x.md) and [click](javascript:alert(1))", variant);
    expect(container.querySelector("a")).toBeNull();
    const spans = [...container.querySelectorAll("span")].map((s) => s.textContent);
    expect(spans).toContain("the spec");
    expect(spans).toContain("click");
  });

  it.each(VARIANTS)("shows an image as a new-tab link named by its alt text, never loading it (%s)", (variant) => {
    const container = md("![a chart](https://x.example/y.png) and ![local](img/z.png)", variant);
    expect(container.querySelector("img")).toBeNull();
    const links = container.querySelectorAll("a");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("a chart");
    expect(links[0]).toHaveAttribute("href", "https://x.example/y.png");
    expect(links[0]).toHaveAttribute("target", "_blank");
    expect(links[0]).toHaveAttribute("rel", "noopener noreferrer");
    expect([...container.querySelectorAll("span")].map((s) => s.textContent)).toContain("local");
  });

  it("names an image link by its address when it has no alt text", () => {
    const link = md("![](https://x.example/y.png)", "chat").querySelector("a");
    expect(link).toHaveTextContent("https://x.example/y.png");
  });

  it("strikes through only ~~double tildes~~ in the chat variant", () => {
    expect(md("takes ~5 min, costs ~10 tokens", "chat").querySelector("del")).toBeNull();
    expect(md("this is ~~gone~~", "chat").querySelector("del")).toHaveTextContent("gone");
  });

  it("renders the inline variant in a span with no paragraphs, two paragraphs running on with a space", () => {
    const root = md("Pick **one**.\n\nOr the other.", "inline").firstElementChild!;
    expect(root.tagName).toBe("SPAN");
    expect(root).toHaveAttribute("data-variant", "inline");
    expect(root.querySelector("p")).toBeNull();
    expect(root.querySelector("strong")).toHaveTextContent("one");
    expect(root.textContent).toMatch(/^Pick one\.\s+Or the other\.$/);
  });

  it("keeps the page look as before: a div with no variant", () => {
    const root = md("# Title").firstElementChild!;
    expect(root.tagName).toBe("DIV");
    expect(root).not.toHaveAttribute("data-variant");
    expect(root.querySelector("h1")).toHaveTextContent("Title");
  });
});

describe("Markdown code blocks' Copy button", () => {
  const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  afterEach(() => {
    if (original) Object.defineProperty(navigator, "clipboard", original);
    else delete (navigator as { clipboard?: unknown }).clipboard;
  });
  const fence = (code: string, lang = "") => ["```" + lang, code, "```"].join("\n");

  it("copies a chat code block exactly as written, with no trailing line break", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: write } });
    const snippet = ["cd ~/flux", "  npm run dev -- --port 5213", "", "echo done"].join("\n");
    const root = md(["Run this:", fence(snippet, "sh"), "Then `ls`."].join("\n\n"), "chat");
    const copy = screen.getByRole("button", { name: "Copy" });
    expect(copy).toHaveAttribute("title", "Copy the code");
    expect(root.querySelectorAll("button")).toHaveLength(1); // inline code gets none
    fireEvent.click(copy);
    expect(write).toHaveBeenCalledWith(snippet);
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("gives every code block in a message its own Copy", () => {
    md([fence("one"), "text", fence("two")].join("\n\n"), "chat");
    expect(screen.getAllByRole("button", { name: "Copy" })).toHaveLength(2);
  });

  it("says Couldn't copy when the clipboard refuses", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    md(fence("x"), "chat");
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByRole("button", { name: "Couldn't copy" })).toBeInTheDocument();
  });

  it("adds no Copy outside chats: not in the inline variant or the page look", () => {
    md(fence("x"), "inline");
    md(fence("x"));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("reads a block's text from the node, an empty block as empty", () => {
    expect(codeText(undefined)).toBe("");
    const block = { type: "element", children: [{ type: "element", children: [{ type: "text", value: "a\nb\n" }] }] };
    expect(codeText(block)).toBe("a\nb");
  });
});

describe("markdownToPlain", () => {
  it("strips bold, italic, code and link syntax", () => {
    expect(markdownToPlain("Use **bold**, *it* and `code`")).toBe("Use bold, it and code");
    expect(markdownToPlain("See [the docs](https://x.example) and ![a chart](y.png)")).toBe("See the docs and a chart");
  });
});
