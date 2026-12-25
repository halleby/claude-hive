import type { Rule } from "postcss";
import type { CSSOptions } from "vite";

type Plugins = Extract<CSSOptions["postcss"], object>["plugins"];

/** What a hover opens rather than colours: a hover card, a Delete, a grip. A tap still opens those. */
const OPENS = /^(?:display|visibility|opacity)$/;

/**
 * Puts every `:hover` rule behind a pointer that can hover, as the CSS is built. A phone keeps the last tapped thing
 * hovered, so without this its hover colour stays on after the finger has left. The stylesheets say plain `:hover`, and
 * a new one is covered without anyone remembering it. A rule that also names another state, such as
 * `.grip:hover, .grip:focus-visible`, is split, so the other state keeps working on touch.
 */
export const hoverOnlyWithMouse: Plugins = [
  {
    postcssPlugin: "hive-hover-only-with-mouse",
    Once(root, { AtRule }) {
      // Listed first: the walk would otherwise reach each rule again inside the media query it was just put in.
      const rules: Rule[] = [];
      root.walkRules(/:hover/, (rule) => void rules.push(rule));
      for (const rule of rules) {
        if (rule.some((node) => node.type === "decl" && OPENS.test(node.prop))) continue;
        const others = rule.selectors.filter((selector) => !selector.includes(":hover"));
        const hovers = rule.selectors.filter((selector) => selector.includes(":hover"));
        const gate = new AtRule({ name: "media", params: "(hover: hover) and (pointer: fine)" });
        rule.after(gate);
        gate.append(rule.clone({ selectors: hovers }));
        if (others.length) rule.selectors = others;
        else rule.remove();
      }
    },
  },
];
