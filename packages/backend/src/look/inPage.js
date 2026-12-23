// Runs in the page, never in Node: what a drawn page can be measured for
// (docs/changelog/2026-12-23-look-at-every-page.md). Plain JavaScript, read as text by browser.ts, since a compiler's
// helpers don't exist in the page.
window.hiveLook = (() => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  /** Any CSS colour, color-mix() and oklch() included, as [r, g, b, alpha]. */
  const rgba = (color) => {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = color;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top, ground) => top.slice(0, 3).map((v, i) => v * top[3] + ground[i] * (1 - top[3]));
  const luminance = (color) => {
    const [r, g, b] = color.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const up = function* (el) {
    for (let at = el; at; at = at.parentElement) yield at;
  };
  /** The colour an element's text really stands on: every tint behind it, down to the first solid fill. */
  const groundOf = (el) => {
    const fills = [];
    for (const at of up(el)) {
      const fill = rgba(getComputedStyle(at).backgroundColor);
      if (fill[3] > 0) fills.push(fill);
      if (fill[3] > 0.995) break;
    }
    return fills.reverse().reduce((ground, fill) => over(fill, ground), [255, 255, 255]);
  };
  const shown = (el) => {
    const box = el.getBoundingClientRect();
    return box.width >= 2 && box.height >= 2 && getComputedStyle(el).visibility !== "hidden";
  };
  const nameOf = (el) =>
    (el.getAttribute("aria-label") || el.innerText || el.textContent || el.labels?.[0]?.innerText || el.title || el.placeholder || "").trim().replace(/\s+/g, " ").slice(0, 40);

  /** Texts under WCAG AA on their real ground: 4.5:1, or 3:1 for large text. Disabled controls are left out. */
  const contrast = () => {
    const found = new Set();
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode.textContent.trim();
      const el = texts.currentNode.parentElement;
      if (!text || !el || !shown(el) || el.closest("script, style, :disabled, [aria-disabled=true]")) continue;
      const style = getComputedStyle(el);
      let opacity = 1;
      for (const at of up(el)) opacity *= Number(getComputedStyle(at).opacity);
      if (opacity < 0.05) continue;
      const ground = groundOf(el);
      const ink = rgba(style.color);
      ink[3] *= opacity;
      const [a, b] = [luminance(over(ink, ground)), luminance(ground)];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5) - 0.02) found.add(`"${text.slice(0, 32)}" ${ratio.toFixed(2)}:1`);
    }
    return [...found];
  };

  /**
   * Controls too small to hit. Under 24 px either way counts when another control is too near, as WCAG 2.2 has it: a
   * 24 px circle on its middle meets the other one, or that one's own circle. A link in a line of text is left out, a
   * checkbox or radio counts with its label, and a Board tile's title is the whole tile, which opens the card too. With
   * `touch`, a button, a switch and a fold's head are also 44 px tall, what only a hover shows is left out, and a Home
   * entry's toggle is 24 px by design (docs/DESIGN-PRINCIPLES.md, Phone width).
   */
  const smallTargets = (touch) => {
    const found = new Set();
    const targets = [];
    for (const el of document.querySelectorAll("button, a[href], input, select, textarea, summary, [role=button], [role=switch]")) {
      if (!shown(el) || (el.tagName === "A" && getComputedStyle(el).display === "inline")) continue;
      const choice = /^(checkbox|radio)$/.test(el.type ?? "");
      if (touch && !choice && getComputedStyle(el).opacity === "0") continue;
      const whole = choice ? el.closest("label") ?? el.labels?.[0] : el.matches("[data-opens] > button") ? el.parentElement : null;
      const box = (whole ?? el).getBoundingClientRect();
      targets.push({ el, box, small: box.height < 23.5 || box.width < 23.5, x: box.left + box.width / 2, y: box.top + box.height / 2 });
    }
    const near = (a, b) => {
      if (a.el.contains(b.el) || b.el.contains(a.el)) return false;
      if (b.small) return Math.hypot(a.x - b.x, a.y - b.y) < 24;
      const dx = Math.max(b.box.left - a.x, 0, a.x - b.box.right);
      const dy = Math.max(b.box.top - a.y, 0, a.y - b.box.bottom);
      return Math.hypot(dx, dy) < 12;
    };
    for (const target of targets) {
      const { el, box } = target;
      const crowded = target.small && targets.some((other) => other !== target && near(target, other));
      const forTouch = touch && box.height < 43.5 && el.matches("button, summary, input, [role=button], [role=switch]") &&
        !(el.getAttribute("aria-label") ?? "").startsWith("Details for ");
      if (crowded || forTouch) found.add(`${nameOf(el) || el.tagName.toLowerCase()} ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
    return [...found];
  };

  /** Controls with no name, headings that skip a level, ids used twice, and how far the page is wider than its window. */
  const structure = () => {
    const found = [];
    for (const el of document.querySelectorAll("button, a[href], input, select, textarea, [role=button]")) {
      if (shown(el) && !nameOf(el) && !el.getAttribute("aria-labelledby")) found.push(`no name: ${el.outerHTML.slice(0, 80)}`);
    }
    let level = 0;
    for (const heading of document.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
      const own = Number(heading.tagName[1]);
      if (own > level + 1) found.push(`h${own} "${heading.textContent.slice(0, 30)}" follows h${level}`);
      level = own;
    }
    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) found.push(`id used twice: ${id}`);
    const wide = document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth;
    if (wide > 0) found.push(`${wide} px wider than the window`);
    return found;
  };

  return { contrast, smallTargets, structure };
})();
