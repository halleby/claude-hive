import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { iconMarkup } from "../../icons/icons";
import { Icon, withUniqueIds } from "./Icon";

const css = import.meta.glob<string>("./Icon.module.css", { query: "?raw", import: "default", eager: true })["./Icon.module.css"]!;
const stylesheets = import.meta.glob<string>(["../../**/*.css", "!../../styles/tokens.css"], {
  query: "?raw",
  import: "default",
  eager: true,
});

/** The body of the first rule whose selector is exactly `selector`. */
const rule = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? "" : css.slice(start, css.indexOf("}", start));
};

describe("Icon", () => {
  it("draws its file's markup in its own 24 × 24 svg, hidden from assistive tech", () => {
    const { container } = render(<Icon name="lanes.build" />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("focusable", "false");
    expect(svg).toHaveAttribute("data-icon", "lanes.build");
    expect(svg).toHaveAttribute("data-size", "lg");
    expect(svg.innerHTML).toBe(new DOMParser().parseFromString(`<svg>${iconMarkup("lanes.build")}</svg>`, "text/html").body.firstElementChild!.innerHTML);
    expect(svg.querySelectorAll("path").length).toBeGreaterThan(0);
    expect(svg.querySelector("svg")).toBeNull();
  });

  it("is 14px at md and 12px at sm, from the size tokens", () => {
    const { container } = render(
      <>
        <Icon name="laneActions.retry" size="md" />
        <Icon name="laneActions.retry" size="sm" />
      </>,
    );
    const [md, sm] = container.querySelectorAll("svg");
    expect(md).toHaveAttribute("data-size", "md");
    expect(sm).toHaveAttribute("data-size", "sm");
    expect(rule(".icon")).toContain("width: var(--icon-size)");
    expect(rule(".icon")).toContain("flex: none");
    expect(rule('.icon[data-size="md"]')).toContain("height: var(--icon-size-md)");
    expect(rule('.icon[data-size="sm"]')).toContain("width: var(--icon-size-sm)");
  });

  it("has no colour of its own, so it takes the text colour around it", () => {
    expect(css).not.toMatch(/(^|[\s;{])(color|fill|stroke)\s*:/);
  });

  it("adds its className", () => {
    const { container } = render(<Icon name="navigation.menu" className="mine" />);
    expect(container.querySelector("svg")).toHaveClass("mine");
  });

  it("has no name of its own: the words beside it stay the name", () => {
    render(
      <button type="button">
        <Icon name="laneActions.retry" />
        Retry
      </button>,
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("gives two copies of coins.svg their own mask ids, each url(#…) pointing at its own", () => {
    const { container } = render(
      <>
        <Icon name="navigation.tokens" />
        <Icon name="navigation.tokens" />
      </>,
    );
    const svgs = [...container.querySelectorAll("svg")];
    const ids = svgs.map((svg) => svg.querySelector("mask")!.id);
    expect(ids[0]).not.toBe(ids[1]);
    for (const [i, svg] of svgs.entries()) {
      expect(ids[i]).toMatch(/^coins-m0-[A-Za-z0-9_-]+$/);
      const refs = [...svg.querySelectorAll("[mask]")].map((element) => element.getAttribute("mask"));
      expect(refs).toEqual([`url(#${ids[i]})`]);
      expect(container.querySelectorAll(`[id="${ids[i]}"]`)).toHaveLength(1);
    }
  });

  it("leaves markup with no ids as it is", () => {
    const markup = iconMarkup("lanes.build");
    expect(withUniqueIds(markup, "r1")).toBe(markup);
    expect(withUniqueIds('<mask id="a"/><g mask="url(#a)"/>', "r1")).toBe('<mask id="a-r1"/><g mask="url(#a-r1)"/>');
  });

  it("is the only reader of the icon size tokens", () => {
    const readers = Object.entries(stylesheets)
      .filter(([, source]) => /var\(--icon-size(?:-md|-sm)?\)/.test(source))
      .map(([path]) => path);
    expect(readers).toEqual(["./Icon.module.css"]);
  });
});
