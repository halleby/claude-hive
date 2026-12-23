// Unsent text survives a restart's reload (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, The page).
// Every box that holds words registers a reader here. Just before the page reloads, `saveUnsent` copies each non-empty
// one into sessionStorage; after the reload each box takes its copy back once with `takeUnsent`, which removes it.

const PREFIX = "hive.unsent:";

interface Field {
  key: string;
  read: () => string;
}

const fields = new Set<Field>();

function storage(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Register a box's reader under `base`. A second live box with the same base gets `base#1`, and so on, in mount order,
 * so two boxes with the same label keep apart. Returns the key the box takes its copy back under, and the way to drop it.
 */
export function registerUnsent(base: string, read: () => string): { key: string; off: () => void } {
  let key = base;
  for (let n = 1; [...fields].some((f) => f.key === key); n++) key = `${base}#${n}`;
  const field: Field = { key, read };
  fields.add(field);
  return { key, off: () => void fields.delete(field) };
}

/**
 * Copy every non-empty registered box into sessionStorage, or only those whose key starts with `under`. A box that can't
 * be read, or a full storage, is skipped.
 */
export function saveUnsent(under = ""): void {
  const store = storage();
  if (!store) return;
  for (const field of fields) {
    if (!field.key.startsWith(under)) continue;
    try {
      const value = field.read();
      if (value.trim() !== "") store.setItem(PREFIX + field.key, value);
    } catch {
      // A copy that can't be kept is lost; the reload goes on.
    }
  }
}

/** Drop the copies whose key starts with `under`: their boxes won't come back. */
export function dropUnsent(under: string): void {
  const store = storage();
  if (!store) return;
  try {
    const keys = Array.from({ length: store.length }, (_, index) => store.key(index));
    for (const key of keys) if (key?.startsWith(PREFIX + under)) store.removeItem(key);
  } catch {
    // Left there, they go with the tab.
  }
}

/** The copy saved under `key`, once: it is removed as it's read. Null when there is none. */
export function takeUnsent(key: string): string | null {
  const store = storage();
  if (!store) return null;
  try {
    const value = store.getItem(PREFIX + key);
    if (value !== null) store.removeItem(PREFIX + key);
    return value;
  } catch {
    return null;
  }
}

/** Put `value` into a textarea or input as the person typing it would, so React's onChange sees it. */
export function setFieldValue(element: HTMLTextAreaElement | HTMLInputElement, value: string): void {
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}
