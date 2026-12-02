// Shared by both pages: the mockup's own state (kept in this browser), the bar's controls, and the toast Windows draws.

const store = {
  get(key, fallback) {
    try {
      return localStorage.getItem(`mock.win-notify.${key}`) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`mock.win-notify.${key}`, value);
    } catch {
      /* a sandbox may refuse storage: the choice lasts for this visit */
    }
  },
};

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
}

applyTheme(store.get("theme", "light"));
if (store.get("marks", "off") === "on") document.documentElement.dataset.newMarks = "";

/** A segmented control in the mockup bar. */
function mockSeg(label, options, current, onPick) {
  const group = document.createElement("span");
  group.className = "mock-group";
  const name = document.createElement("span");
  name.className = "mock-label";
  name.textContent = label;
  const seg = document.createElement("span");
  seg.className = "mock-seg";
  const buttons = options.map(([value, text]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.setAttribute("aria-pressed", String(value === current));
    b.addEventListener("click", () => {
      buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      onPick(value);
    });
    seg.append(b);
    return b;
  });
  group.append(name, seg);
  return group;
}

function mockButton(text, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "mock-btn";
  b.textContent = text;
  b.addEventListener("click", onClick);
  return b;
}

/** The bar's common start: the tag, the page switch, the theme and the new-marks switch. */
function mockBar(page) {
  const bar = document.createElement("div");
  bar.className = "mock-bar";
  const tag = document.createElement("span");
  tag.className = "mock-tag";
  tag.textContent = "Mockup";
  bar.append(tag);
  bar.append(
    mockSeg("Page", [["settings", "Settings"], ["desktop", "Toasts on the desktop"]], page, (value) => {
      if (value !== page) location.href = value === "settings" ? "index.html" : "desktop.html";
    }),
  );
  bar.append(
    mockSeg("Theme", [["light", "Light"], ["dark", "Dark"]], document.documentElement.dataset.theme, (value) => {
      applyTheme(value);
      store.set("theme", value);
    }),
  );
  document.body.append(bar);
  return bar;
}

function newMarksSwitch() {
  return mockSeg("Mark what's new", [["off", "Off"], ["on", "On"]], store.get("marks", "off"), (value) => {
    store.set("marks", value);
    if (value === "on") document.documentElement.dataset.newMarks = "";
    else delete document.documentElement.dataset.newMarks;
  });
}

let noteTimer;
/** A line from the mockup itself, over the bar: what the real thing would do that a mockup can't. */
function mockNote(text, ms = 3600) {
  let note = document.querySelector(".mock-note");
  if (!note) {
    note = document.createElement("div");
    note.className = "mock-note";
    document.body.append(note);
  }
  note.textContent = text;
  note.dataset.show = "";
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => delete note.dataset.show, ms);
}

/** The sounds a toast can play on Windows, and the file Windows maps each to by default (▶ plays that file). */
const WIN_SOUNDS = [
  { id: "default", label: "Windows default", event: "Notification.Default", file: "Windows Notify System Generic.wav" },
  { id: "mail", label: "Email", event: "Notification.Mail", file: "Windows Notify Email.wav" },
  { id: "im", label: "Messaging", event: "Notification.IM", file: "Windows Notify Messaging.wav" },
  { id: "reminder", label: "Calendar reminder", event: "Notification.Reminder", file: "Windows Notify Calendar.wav" },
];

function soundWords(id) {
  if (id === "none") return "no sound";
  const s = WIN_SOUNDS.find((x) => x.id === id);
  return id === "default" ? "the Windows default sound" : `the ${s ? s.label : id} sound`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * One toast as Windows 11 draws it from the hive's XML: the hive's icon and "Claude Hive" in the head (with … and ✕ on
 * hover), the title in semibold, the subtitle and the message as plain lines, and Open across the bottom.
 * `time` is shown only in Notification Center.
 */
function makeToast({ title, subtitle, message, time, onOpen, onClose }) {
  const toast = el("div", "toast win");
  const head = el("div", "toast-head");
  const icon = el("img");
  icon.src = "hive-icon.svg";
  icon.alt = "";
  head.append(icon, el("span", "toast-app", "Claude Hive"));
  if (time) head.append(el("span", "toast-time", time));
  const more = el("button", "toast-ctl", "···");
  more.type = "button";
  more.setAttribute("aria-label", "Notification settings");
  more.addEventListener("click", (e) => {
    e.stopPropagation();
    mockNote("Windows' own menu: Turn off all notifications for Claude Hive, Go to notification settings.");
  });
  const close = el("button", "toast-ctl", "✕");
  close.type = "button";
  close.setAttribute("aria-label", "Dismiss");
  close.addEventListener("click", (e) => {
    e.stopPropagation();
    onClose?.();
  });
  head.append(more, close);
  const body = el("div", "toast-body");
  body.append(el("div", "toast-title", title));
  if (subtitle) body.append(el("div", "toast-line", subtitle));
  body.append(el("div", "toast-line", message));
  body.addEventListener("click", () => onOpen?.());
  const actions = el("div", "toast-actions");
  const open = el("button", "toast-button", "Open");
  open.type = "button";
  open.addEventListener("click", (e) => {
    e.stopPropagation();
    onOpen?.();
  });
  actions.append(open);
  toast.append(head, body, actions);
  return toast;
}

/** Pops a toast over the bottom-right corner, and slides it out after `ms` (Windows shows one about 5 s). */
function popToast(spec, ms = 6000, host = document.body) {
  host.querySelectorAll(".toast-pop").forEach((t) => t.remove());
  let gone = false;
  const leave = () => {
    if (gone) return;
    gone = true;
    wrap.dataset.leaving = "";
    setTimeout(() => wrap.remove(), 260);
    spec.onLeave?.();
  };
  const wrap = makeToast({
    ...spec,
    onClose: leave,
    onOpen: () => {
      spec.onOpen?.();
      leave();
    },
  });
  wrap.classList.add("toast-pop");
  host.append(wrap);
  let timer = setTimeout(leave, ms);
  wrap.addEventListener("mouseenter", () => clearTimeout(timer));
  wrap.addEventListener("mouseleave", () => {
    timer = setTimeout(leave, 2000);
  });
  return wrap;
}
