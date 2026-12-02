// Toasts on the desktop: what each wait sends, how a newer one replaces a card's older one, and how a handled one
// leaves Notification Center.

/** The waits the bar's "Something needs you" sends, in turn. `id` is the toast's tag: one per card or chat. */
const WAITS = [
  {
    id: "adjustable-printer-font-size-3f2a1c",
    path: "/cards/adjustable-printer-font-size-3f2a1c",
    title: "flux",
    subtitle: "Adjustable printer font size",
    message: "Waiting for your reply: per printer or all printers?",
    lane: "Spec",
  },
  {
    id: "chat-7d01",
    path: "/projects/flux/chats/7d01",
    title: "flux",
    subtitle: "Chat: Printer settings cleanup",
    message: "Should the old print dialog stay for now?",
    lane: "Project chat",
  },
  {
    id: "notifications-on-windows-e0ca84",
    path: "/cards/notifications-on-windows-e0ca84",
    title: "claude-hive",
    subtitle: "Notifications on Windows",
    message: "Mockup ready. Say Good, or reply to the designer.",
    lane: "Mockup",
  },
  {
    id: "search-done-cards-by-commit-91b2e4",
    path: "/cards/search-done-cards-by-commit-91b2e4",
    title: "claude-hive",
    subtitle: "Search Done cards by commit",
    message: "5-hour limit hit · resets 15:50",
    lane: "Check",
  },
];

/** The newer wait the first card sends after its spec writer's next turn: it replaces the card's older toast. */
const NEWER = {
  message: "Spec ready. Press Review, or reply to the spec writer.",
};

const center = document.getElementById("center");
const list = document.getElementById("center-list");
const tray = document.getElementById("tray");
const count = document.getElementById("tray-count");
const browser = document.getElementById("browser");
const desktop = document.getElementById("desktop");

const state = {
  next: 0,
  dnd: false,
  minute: 31,
  /** What's in Notification Center, newest first. */
  shown: [],
};

function now() {
  state.minute += 1;
  const time = `14:${String(state.minute).padStart(2, "0")}`;
  document.getElementById("tray-time").textContent = time;
  return time;
}

function openCard(wait) {
  // Windows takes a toast you click out of Notification Center.
  state.shown = state.shown.filter((w) => w.id !== wait.id);
  drawCenter();
  center.hidden = true;
  tray.setAttribute("aria-expanded", "false");
  document.getElementById("browser-url").textContent = `http://127.0.0.1:4317${wait.path}`;
  const page = document.getElementById("browser-page");
  page.replaceChildren();
  const strong = document.createElement("strong");
  strong.textContent = wait.subtitle.replace(/^Chat: /, "");
  page.append(strong, document.createTextNode(`${wait.title} · ${wait.lane} · ${wait.message}`));
  browser.hidden = false;
}

document.getElementById("browser-close").addEventListener("click", () => (browser.hidden = true));

function drawCenter(freshId) {
  list.replaceChildren();
  document.getElementById("center-dnd").hidden = !state.dnd;
  if (state.shown.length === 0) {
    const empty = document.createElement("div");
    empty.className = "center-empty";
    empty.textContent = "No new notifications";
    list.append(empty);
  } else {
    state.shown.forEach((w) => {
      const t = makeToast({
        ...w,
        onOpen: () => openCard(w),
        onClose: () => {
          state.shown = state.shown.filter((x) => x.id !== w.id);
          drawCenter();
        },
      });
      t.dataset.id = w.id;
      if (w.id === freshId) t.dataset.fresh = "";
      list.append(t);
    });
  }
  count.hidden = state.shown.length === 0;
  count.textContent = String(state.shown.length);
  document.getElementById("tray-dnd").hidden = !state.dnd;
}

/** Sends one wait's toast: it replaces the same card's older one, and pops up unless Do not disturb is on. */
function send(wait, note) {
  const replaced = state.shown.some((w) => w.id === wait.id);
  const entry = { ...wait, time: now() };
  state.shown = [entry, ...state.shown.filter((w) => w.id !== wait.id)];
  drawCenter(wait.id);
  if (state.dnd) {
    mockNote(`Do not disturb: no banner and no sound. The toast went straight to Notification Center${replaced ? ", in place of the card's older one" : ""}.`);
    return;
  }
  if (center.hidden) {
    popToast({ ...wait, onOpen: () => openCard(entry) }, 6000, desktop);
  }
  mockNote(note ?? (replaced ? "♪ Windows default. It replaces the card's older toast in Notification Center." : "♪ Windows default."), 2600);
}

function somethingNeedsYou() {
  const fresh = WAITS.filter((w) => !state.shown.some((s) => s.id === w.id));
  if (fresh.length === 0) {
    mockNote("Every example wait is already in Notification Center. Answer one on the page first.");
    return;
  }
  const wait = fresh[state.next % fresh.length];
  state.next += 1;
  send(wait);
}

function askAgain() {
  const card = WAITS[0];
  send({ ...card, ...NEWER }, state.shown.some((w) => w.id === card.id)
    ? "♪ Windows default. “Adjustable printer font size” has a newer wait: its toast replaces the older one."
    : undefined);
}

function answerOnPage() {
  if (state.shown.length === 0) {
    mockNote("Nothing waits in Notification Center.");
    return;
  }
  const oldest = state.shown[state.shown.length - 1];
  const node = list.querySelector(`.toast[data-id="${oldest.id}"]`);
  const pop = desktop.querySelector(".toast-pop");
  pop?.remove();
  const done = () => {
    state.shown = state.shown.filter((w) => w.id !== oldest.id);
    drawCenter();
  };
  if (node && !center.hidden) {
    node.dataset.leaving = "";
    setTimeout(done, 340);
  } else done();
  mockNote(`You answered “${oldest.subtitle}” on the page: its toast leaves Notification Center.`);
}

tray.addEventListener("click", () => {
  const open = center.hidden;
  center.hidden = !open;
  tray.setAttribute("aria-expanded", String(open));
  if (open) desktop.querySelectorAll(".toast-pop").forEach((t) => t.remove());
});

document.getElementById("clear").addEventListener("click", () => {
  state.shown = [];
  drawCenter();
});

// ---------- The mockup bar ----------
const bar = mockBar("desktop");
bar.append(
  mockButton("Something needs you", somethingNeedsYou),
  mockButton("A card wants something new", askAgain),
  mockButton("You answer on the page", answerOnPage),
  mockSeg("Do not disturb", [["off", "Off"], ["on", "On"]], "off", (value) => {
    state.dnd = value === "on";
    drawCenter();
  }),
);

drawCenter();
setTimeout(somethingNeedsYou, 700);
