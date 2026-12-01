// The viewer's controls: which screen, at what width, in which theme. Nothing here is part of the app.
// The phone and Settings pages run in their own frames, so the app's media queries see a real phone width.

const SIZES = { 360: 780, 390: 844, 430: 932 };
const DESK = { width: 1280, height: 820 };

const view = {
  screen: "home",
  width: "390",
  theme: "light",
  pair: "passphrase",
  meshnet: "up",
};

const phone = document.getElementById("phone");
const settings = document.getElementById("settings");
const frame = document.getElementById("frame");
const stage = document.getElementById("stage");
const readout = document.getElementById("readout");
const caption = document.getElementById("caption");
const address = document.getElementById("frame-address");

const READOUT = {
  home:
    "Home on a phone: By status (Needs you, then Working, then each project's Chat and Ideas) or By project, switched at the top of the page. Each card names its project, small, in its top line. Answer a question, Chat about this, press a lane action or open a mockup: every button is a full 44px target. The header keeps the mark, Home with its count, New idea and ☰; Board, the Projects filter, the usage meter and the version move into ☰.",
  ideas:
    "A project's Ideas page on a phone, reached from Ideas on its heading on Home. Start sends an idea to Refine; Edit and Delete work in place; Add an idea, or New idea in the header, opens the new idea form across the phone.",
  pair: {
    passphrase: "What a phone sees on the Meshnet address before it's paired: nothing of the hive, only this. The passphrase comes from Settings on the desktop.",
    "link-ok": "The phone scanned the code in Settings, or typed the passphrase: it's paired, and stays signed in.",
    "link-used": "The phone opened a pairing link that was used already, or is more than 10 minutes old.",
    "signed-out": "Settings' Sign out all phones signed this phone out: its next page load lands here.",
  },
  settings:
    "Settings on the desktop, with the new Remote access panel after Theme. Flip the switch, then press Pair a phone; “A phone pairs ▸” plays the phone scanning the code. Meshnet: Down shows what Settings says when the phone can't reach the hive.",
  desktop: "The same Home at a desktop width: as today. Only a window under 40rem (640px) gets the phone layout.",
};

function send(target, message) {
  target.contentWindow?.postMessage(message, "*");
}

function pushAll() {
  send(phone, { type: "set", theme: view.theme, remote: view.width !== "desktop" });
  send(settings, { type: "set", theme: view.theme, meshnet: view.meshnet === "up" });
}

function layout() {
  const desktop = view.screen === "settings" || view.width === "desktop";
  frame.dataset.kind = desktop ? "desktop" : "phone";
  phone.hidden = view.screen === "settings";
  settings.hidden = view.screen !== "settings";
  const active = view.screen === "settings" ? settings : phone;
  const idle = active === phone ? settings : phone;
  idle.removeAttribute("style");

  if (desktop) {
    const room = Math.max(320, stage.clientWidth - 2 * 24);
    const scale = Math.min(1, room / DESK.width);
    active.style.width = `${DESK.width}px`;
    active.style.height = `${DESK.height}px`;
    active.style.transform = `scale(${scale})`;
    frame.style.width = `${Math.round(DESK.width * scale)}px`;
    frame.style.height = `${Math.round(DESK.height * scale) + 30}px`;
    address.textContent = view.screen === "settings" ? "localhost:4317/settings" : "localhost:4317";
    caption.textContent = `Desktop window, ${DESK.width} px wide${scale < 1 ? `, shown at ${Math.round(scale * 100)}%` : ""}`;
  } else {
    const w = Number(view.width);
    active.style.width = `${w}px`;
    active.style.height = `${SIZES[w]}px`;
    frame.removeAttribute("style");
    caption.textContent = `Phone, ${w} × ${SIZES[w]} · opened at http://100.74.12.9:4317 over Meshnet`;
  }

  // Which controls apply to this screen.
  document.querySelector('[data-for="phone"]').hidden = view.screen === "settings";
  document.querySelector('[data-for="pair"]').hidden = view.screen !== "pair";
  document.querySelector('[data-for="settings"]').hidden = view.screen !== "settings";

  readout.textContent =
    view.screen === "settings"
      ? READOUT.settings
      : view.width === "desktop"
        ? READOUT.desktop
        : view.screen === "home"
          ? READOUT.home
          : view.screen === "pair"
            ? READOUT.pair[view.pair]
            : READOUT.ideas;

  document.querySelectorAll(".mock-seg").forEach((seg) => {
    const key = seg.dataset.control;
    seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.value === view[key])));
  });
}

document.querySelectorAll(".mock-seg").forEach((seg) => {
  seg.addEventListener("click", (event) => {
    const b = event.target.closest("button");
    if (!b) return;
    const key = seg.dataset.control;
    view[key] = b.dataset.value;
    if (key === "screen" && view.screen !== "settings") {
      send(phone, view.screen === "pair" ? { type: "set", screen: "pair", pair: view.pair } : { type: "set", screen: view.screen });
    }
    if (key === "pair") send(phone, { type: "set", screen: "pair", pair: view.pair });
    pushAll();
    layout();
  });
});

document.getElementById("phone-pairs").addEventListener("click", () => send(settings, { type: "phone-pairs" }));

// The phone page says when you moved to another screen inside it (Ideas from a heading, Home from the header).
window.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "screen" && event.source === phone.contentWindow && data.screen !== view.screen) {
    view.screen = data.screen;
    layout();
  }
});

phone.addEventListener("load", () => {
  pushAll();
  send(phone, { type: "set", screen: view.screen === "settings" ? "home" : view.screen, pair: view.pair });
});
settings.addEventListener("load", pushAll);
window.addEventListener("resize", layout);
layout();
