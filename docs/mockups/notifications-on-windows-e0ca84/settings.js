// The Settings page: the parts this card changes are drawn from the state the mockup bar picks.

const KINDS = [
  ["Questions", "A session asks you something, or asks to do something"],
  ["Stuck", "A turn failed or stopped, or nothing runs and the card needs you to carry on"],
  ["Usage limit", "The plan's usage limit stops your cards: once each time it's hit, with when it resets"],
  ["Your turn in a chat", "Refine, Mockup or Spec waits for your reply"],
  [
    "Ready for you",
    "A brief, mockup or spec its session calls ready, a spec to sign off or review again, an app to try, a card to land, an idea whose card is on main",
  ],
  ["Project chat questions", "A project chat asks you something"],
];

const PROJECTS = [
  ["claude-hive", "orange"],
  ["flux", "blue"],
  ["fujinet-lynx", "green"],
];

const MAC_SOUNDS = ["Basso", "Blow", "Bottle", "Frog", "Funk", "Glass", "Hero", "Morse", "Ping", "Pop", "Purr", "Sosumi", "Submarine", "Tink"];

const EXAMPLES = [
  {
    caption: "A card's question in Build",
    title: "flux",
    subtitle: "Adjustable printer font size",
    message: "Round the font size up or down?",
  },
  {
    caption: "A project chat's question",
    title: "flux",
    subtitle: "Chat: Printer settings cleanup",
    message: "Should the old print dialog stay for now?",
  },
  {
    caption:
      "The usage limit stops a card. The first card it stops names the notification; nothing more while the limit holds.",
    title: "claude-hive",
    subtitle: "Search Done cards by commit",
    message: "5-hour limit hit · resets 15:50",
  },
];

/** What can stand between a notification and you, per platform, as the mockup bar offers them. */
const REACH = {
  win: [
    ["ok", "Reaches you"],
    ["app-off", "Off for Claude Hive"],
    ["all-off", "Off for every app"],
    ["dnd", "Do not disturb"],
    ["failed", "Last send failed"],
  ],
  mac: [
    ["ok", "Reaches you"],
    ["helper", "terminal-notifier missing"],
    ["blocked", "macOS blocks it"],
  ],
};

/** Settings' problem lines for each state: the words, the fix, and when. */
const PROBLEMS = {
  win: {
    "app-off": {
      text: "Windows has notifications turned off for Claude Hive.",
      fix: "Settings › System › Notifications › Claude Hive",
    },
    "all-off": {
      text: "Windows has notifications turned off for every app.",
      fix: "Settings › System › Notifications › Notifications",
    },
    dnd: {
      text: "Do not disturb is on: toasts go straight to Notification Center, with no banner and no sound.",
      fix: "Settings › System › Notifications › Do not disturb",
    },
    failed: {
      text: 'The last notification didn\'t go out: PowerShell stopped with "The notification platform is unavailable."',
      fix: null,
      at: "3 min ago",
    },
  },
  mac: {
    helper: { text: "terminal-notifier isn't installed, so nothing is sent.", fix: "brew install terminal-notifier" },
    blocked: {
      text: "macOS doesn't allow terminal-notifier's notifications.",
      fix: "System Settings › Notifications › terminal-notifier › Allow notifications",
      at: "3 min ago",
    },
  },
};

const state = {
  platform: store.get("platform", "win"),
  reach: store.get("reach", "ok"),
  enabled: true,
  sound: "default",
  playing: null,
  test: null,
};
if (!REACH[state.platform].some(([v]) => v === state.reach)) state.reach = "ok";

const root = document.documentElement;

function problem() {
  return PROBLEMS[state.platform][state.reach] ?? null;
}

// ---------- Can notifications reach you? ----------
function drawReach() {
  const panel = document.getElementById("reach");
  const p = problem();
  panel.dataset.tone = p ? "warning" : "default";
  panel.replaceChildren(el("h2", "panel-title", "Can notifications reach you?"));
  if (p) {
    const list = el("ul", "problems");
    list.dataset.new = "";
    const item = el("li", "problem");
    const line = el("p", null, p.text);
    if (p.at) line.append(el("span", "when", ` ${p.at}`));
    item.append(line);
    if (p.fix) item.append(el("code", "fix", p.fix));
    list.append(item);
    panel.append(list);
  } else {
    panel.append(el("p", null, "Notifications reach you. The last one was sent 12 min ago."));
  }
  const actions = el("div", "actions");
  const test = el("button", "button", "Send a test notification");
  test.type = "button";
  test.dataset.compact = "";
  test.addEventListener("click", sendTest);
  const again = el("button", "button", "Check again");
  again.type = "button";
  again.dataset.compact = "";
  again.dataset.variant = "ghost";
  again.addEventListener("click", () => mockNote("Reads again whether Windows lets Claude Hive's toasts through."));
  actions.append(test, again);
  panel.append(actions);
  if (state.test) {
    const line = el("p", state.test.ok ? "ok" : null, state.test.text);
    if (!state.test.ok) line.className = "error-line";
    line.dataset.new = "";
    panel.append(line);
  }
  const note = el(
    "p",
    "note",
    state.platform === "win"
      ? "If the test doesn't show, look in Notification Center (Windows key + N): Windows keeps toasts there without showing them while Do not disturb or a focus session is on."
      : "If the test doesn't show, macOS may be blocking it: System Settings › Notifications › terminal-notifier › Allow notifications. A Focus mode holds them back too.",
  );
  if (state.platform === "win") note.dataset.new = "";
  panel.append(note);
  drawWarning();
}

function sendTest() {
  const testButton = document.querySelector("#reach .button");
  testButton.disabled = true;
  state.test = null;
  drawReach();
  setTimeout(() => {
    const sound = soundWords(state.sound);
    const reads = "It reads as the card example under What a notification says.";
    if (state.platform === "mac") {
      state.test =
        state.reach === "ok"
          ? { ok: true, text: `Test notification sent, with ${sound.replace("Windows", "macOS")}. ${reads}` }
          : { ok: false, text: problem().text };
      if (state.reach === "ok") mockNote("macOS shows the banner, as today.");
    } else if (state.reach === "ok") {
      state.test = { ok: true, text: `Test notification sent, with ${sound}. ${reads}` };
      const e = EXAMPLES[0];
      popToast({
        title: e.title,
        subtitle: e.subtitle,
        message: e.message,
        onOpen: () => mockNote("Opens Settings in your browser: http://127.0.0.1:4317/settings"),
      });
      if (state.sound !== "none") mockNote(`♪ The toast plays ${sound}.`, 2200);
    } else if (state.reach === "dnd") {
      state.test = {
        ok: true,
        text: `Test notification sent, with ${sound}. Do not disturb is on, so Windows put it straight in Notification Center, without a sound.`,
      };
    } else if (state.reach === "failed") {
      state.test = { ok: false, text: 'PowerShell stopped with "The notification platform is unavailable."' };
    } else {
      state.test = { ok: false, text: `The test didn't show: ${problem().text}` };
    }
    drawReach();
  }, 700);
}

// ---------- ☰'s warning mark ----------
function drawWarning() {
  const warn = state.enabled && problem() !== null;
  const button = document.getElementById("menu-button");
  const item = document.getElementById("menu-settings");
  if (warn) {
    button.dataset.warning = "";
    item.dataset.warning = "";
    button.setAttribute("aria-label", "More: notifications can't reach you");
  } else {
    delete button.dataset.warning;
    delete item.dataset.warning;
    button.setAttribute("aria-label", "More");
  }
}

// ---------- The switches ----------
function switchRow(label, description, checked = true) {
  const row = el("label", "switch");
  const input = el("input");
  input.type = "checkbox";
  input.setAttribute("role", "switch");
  input.checked = checked;
  const text = el("span", "switch-text");
  text.append(label instanceof Node ? label : el("span", "switch-label", label));
  if (description) text.append(el("span", "switch-description", description));
  if (label instanceof Node) label.classList.add("switch-label");
  row.append(input, el("span", "switch-track"), text);
  return row;
}

function drawSwitches() {
  const kinds = document.getElementById("kinds");
  KINDS.forEach(([label, description]) => kinds.append(switchRow(label, description)));
  const projects = document.getElementById("projects");
  PROJECTS.forEach(([name, color]) => {
    const label = el("span", "project-name");
    const dot = el("span", "dot");
    dot.dataset.projectColor = color;
    label.append(dot, document.createTextNode(name));
    projects.append(switchRow(label));
  });
}

function drawEnabled() {
  const off = !state.enabled;
  document.querySelectorAll("#kinds .switch, #projects .switch, #how .switch").forEach((row) => {
    if (off) row.dataset.disabled = "";
    else delete row.dataset.disabled;
    row.querySelector("input").disabled = off;
  });
  document.getElementById("texts").style.opacity = off ? "0.5" : "";
  drawPicker();
  drawWarning();
}

// ---------- The sound picker ----------
function drawPicker() {
  const picker = document.getElementById("picker");
  const win = state.platform === "win";
  const heading = el("div", "picker-heading");
  heading.append(el("span", "picker-label", "Sound"));
  const line = el(
    "span",
    "picker-line",
    win ? "Played by the toast itself, so Do not disturb mutes it with the toast." : "Played with every notification.",
  );
  if (win) line.dataset.new = "";
  heading.append(line);
  const group = el("div", "picker-group");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", "Sound");
  if (win) group.dataset.new = "";

  const tile = (value, label, description, play, onPlay) => {
    const t = el("div", "tile");
    if (state.sound === value) t.dataset.picked = "";
    if (state.playing === value) t.dataset.playing = "";
    if (!state.enabled) t.style.opacity = "0.5";
    const pick = el("label", "tile-pick");
    const radio = el("input");
    radio.type = "radio";
    radio.name = "sound";
    radio.checked = state.sound === value;
    radio.disabled = !state.enabled;
    radio.addEventListener("change", () => {
      state.sound = value;
      drawPicker();
    });
    pick.append(radio, el("span", "tile-name", label));
    if (description) pick.append(el("span", "tile-description", description));
    t.append(pick);
    if (play) {
      const b = el("button", "button tile-play");
      b.type = "button";
      b.dataset.size = "sm";
      b.disabled = !state.enabled;
      b.setAttribute("aria-label", `Play ${label}`);
      b.innerHTML =
        '<svg class="icon icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 10.453C6 7.129 6 5.407 7.28 4.692C8.561 3.976 10.027 4.878 12.858 6.621L15.372 8.168C17.943 9.749 19.33 10.603 19.33 12C19.33 13.397 17.943 14.251 15.372 15.832L12.858 17.379C10.027 19.122 8.561 20.024 7.28 19.308C6 18.593 6 16.871 6 13.547Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      b.addEventListener("click", () => {
        state.playing = value;
        drawPicker();
        onPlay();
        setTimeout(() => {
          if (state.playing === value) state.playing = null;
          drawPicker();
        }, 1400);
      });
      t.append(b);
    }
    return t;
  };

  group.append(tile("none", "None"));
  if (win) {
    const [def, ...rest] = WIN_SOUNDS;
    const playNote = (s) => () => mockNote(`♪ Plays C:\\Windows\\Media\\${s.file}, the file Windows maps ${s.label} to.`);
    group.append(tile(def.id, def.label, "Windows' own notification sound", true, playNote(def)));
    group.append(el("p", "picker-section", "Windows sounds"));
    rest.forEach((s) => group.append(tile(s.id, s.label, undefined, true, playNote(s))));
  } else {
    group.append(tile("default", "macOS default", "macOS's own notification sound"));
    group.append(el("p", "picker-section", "macOS sounds"));
    MAC_SOUNDS.forEach((name) => group.append(tile(name, name, undefined, true, () => mockNote(`♪ Plays ${name} on the Mac, as today.`))));
  }
  picker.replaceChildren(heading, group);
}

// ---------- The examples ----------
function drawExamples() {
  const host = document.getElementById("examples");
  host.replaceChildren();
  EXAMPLES.forEach((e) => {
    const fig = el("figure", "example");
    if (state.platform === "win") {
      const t = el("div", "wintoast");
      const app = el("div", "wintoast-app");
      const img = el("img");
      img.src = "hive-icon.svg";
      img.alt = "";
      app.append(img, el("span", null, "Claude Hive"));
      t.append(app, el("div", "wintoast-title", e.title));
      if (e.subtitle) t.append(el("div", "wintoast-line", e.subtitle));
      t.append(el("div", "wintoast-line", e.message));
      const open = el("span", "button wintoast-open", "Open");
      open.dataset.compact = "";
      open.setAttribute("aria-hidden", "true");
      t.append(open);
      fig.append(t);
    } else {
      const b = el("div", "banner");
      const title = el("div", "banner-title");
      title.append(el("span", null, e.title), el("span", "banner-time", "now"));
      b.append(title, el("div", "banner-subtitle", e.subtitle), el("div", "banner-message", e.message));
      fig.append(b);
    }
    fig.append(el("figcaption", "caption", e.caption));
    host.append(fig);
  });
}

function drawOsTheme() {
  document.querySelectorAll(".os-theme").forEach((n) => (n.textContent = root.dataset.theme));
}

function drawAll() {
  root.dataset.platform = state.platform;
  drawReach();
  drawPicker();
  drawExamples();
  drawOsTheme();
}

// ---------- The ☰ menu ----------
const menuButton = document.getElementById("menu-button");
const menu = document.getElementById("menu");
menuButton.addEventListener("click", () => {
  const open = menu.hidden;
  menu.hidden = !open;
  menuButton.setAttribute("aria-expanded", String(open));
});
document.addEventListener("click", (e) => {
  if (!menu.hidden && !e.target.closest(".menu-wrap")) {
    menu.hidden = true;
    menuButton.setAttribute("aria-expanded", "false");
  }
});

document.getElementById("enabled").addEventListener("change", (e) => {
  state.enabled = e.target.checked;
  drawEnabled();
});
document.getElementById("texts-form").addEventListener("submit", (e) => e.preventDefault());

// ---------- The mockup bar ----------
const bar = mockBar("settings");
bar.querySelectorAll(".mock-seg")[1].addEventListener("click", () => setTimeout(drawOsTheme));

bar.append(
  mockSeg("Hive runs on", [["win", "Windows"], ["mac", "macOS"]], state.platform, (value) => {
    state.platform = value;
    store.set("platform", value);
    state.reach = "ok";
    store.set("reach", "ok");
    state.sound = "default";
    state.test = null;
    drawReachPicker();
    drawAll();
  }),
);

const reachGroup = el("span", "mock-group");
function drawReachPicker() {
  reachGroup.replaceChildren(el("span", "mock-label", "Reach"));
  const select = el("select", "mock-select");
  REACH[state.platform].forEach(([value, label]) => {
    const o = el("option", null, label);
    o.value = value;
    o.selected = value === state.reach;
    select.append(o);
  });
  select.addEventListener("change", () => {
    state.reach = select.value;
    store.set("reach", select.value);
    state.test = null;
    drawReach();
  });
  reachGroup.append(select);
}
drawReachPicker();
bar.append(reachGroup, newMarksSwitch());

drawSwitches();
drawAll();
drawEnabled();
