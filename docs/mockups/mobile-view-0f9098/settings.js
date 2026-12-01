// The Remote access panel's states and presses. Nothing here is part of the app.
// The viewer sends { type: "set", theme, meshnet } and { type: "phone-pairs" } through postMessage.

const ADDRESS = "http://100.74.12.9:4317";
const PASSPHRASE = "maple river quiet falcon";
const LINK = `${ADDRESS}/pair/Hq7mK2xR9pLw`;

const state = {
  theme: "light",
  on: false,
  meshnet: true,
  pairing: false,
  secondsLeft: 600,
  phones: [],
  confirming: false,
};

const panel = document.getElementById("remote");
const toastEl = document.getElementById("toast");
let toastTimer = 0;
let tick = 0;

function toast(text) {
  toastEl.textContent = text;
  toastEl.setAttribute("data-show", "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.removeAttribute("data-show"), 2800);
}

/** A stand-in pairing code: finder squares in three corners, the rest from a fixed seed. */
function qrSvg() {
  const n = 29;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cells = [];
  const finder = (r, c) => {
    for (const [fr, fc] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      const y = r - fr, x = c - fc;
      if (y >= -1 && y <= 7 && x >= -1 && x <= 7) {
        if (y < 0 || y > 6 || x < 0 || x > 6) return 0;
        if (y === 0 || y === 6 || x === 0 || x === 6) return 1;
        if (y >= 2 && y <= 4 && x >= 2 && x <= 4) return 1;
        return 0;
      }
    }
    return -1;
  };
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const f = finder(r, c);
      const on = f === -1 ? (r === 6 || c === 6 ? (r + c) % 2 === 0 : rand() > 0.52) : f === 1;
      if (on) cells.push(`<rect x="${c}" y="${r}" width="1.02" height="1.02" />`);
    }
  }
  return `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="Pairing code: the one-time link">${cells.join("")}</svg>`;
}

function clock(s) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function render() {
  document.documentElement.setAttribute("data-theme", state.theme);
  const s = state;
  const head = `
    <h2 class="panel-title" id="remote-title">Remote access</h2>
    <label class="switch">
      <input type="checkbox" data-act="toggle" ${s.on ? "checked" : ""} />
      <span class="switch-track"></span>
      <span class="switch-text">
        <span class="switch-label">Let your phone in over Meshnet</span>
        <span class="switch-description">The hive also answers on this desktop's Meshnet address, and only to a phone you've paired. The Wi-Fi and the LAN still can't reach it. Here on localhost nothing changes.</span>
      </span>
    </label>`;

  if (!s.on) {
    panel.innerHTML = `${head}<p class="remote-off">Off: the hive answers only on this desktop.</p>`;
    return;
  }

  const status = s.meshnet
    ? `
    <div class="remote-status" role="status">
      <p class="remote-status-line">✓ Meshnet is up. Open this on your phone:</p>
      <div class="remote-address">
        <code>${ADDRESS}</code>
        <button type="button" class="button" data-compact data-act="copy">Copy</button>
      </div>
    </div>`
    : `
    <div class="remote-status" data-tone="warning" role="alert">
      <p class="remote-status-line">Meshnet isn't up, so your phone can't reach the hive.</p>
      <p>The hive still runs here, on localhost. Turn Meshnet on in NordVPN, then check again.</p>
      <div class="row-actions">
        <button type="button" class="button" data-compact data-act="check">Check again</button>
      </div>
    </div>`;

  const pairing = s.pairing
    ? `
    <div class="remote-pairing" role="group" aria-label="Pair a phone">
      <div class="remote-qr">${qrSvg()}</div>
      <div class="remote-pairing-text">
        <p><strong>Scan this with your phone's camera.</strong> It opens the hive on the phone and pairs it.</p>
        <p>Or open <strong>${ADDRESS}</strong> on the phone, and type this passphrase:</p>
        <p class="remote-pass">${PASSPHRASE}</p>
        <p class="remote-link">One-time link: ${LINK}</p>
        <p class="remote-timer">The code and the passphrase work once, for 10 minutes · <span data-role="left">${clock(s.secondsLeft)}</span> left</p>
        <div class="row-actions">
          <button type="button" class="button" data-compact data-act="pair-cancel">Cancel</button>
        </div>
      </div>
    </div>`
    : `
    <div class="row-actions">
      <button type="button" class="button" data-variant="primary" data-compact data-act="pair" ${s.meshnet ? "" : "disabled"}>Pair a phone</button>
    </div>
    ${s.meshnet ? "" : `<p class="settings-note">Pair a phone: Meshnet isn't up.</p>`}`;

  const phones = s.phones.length
    ? `<ul class="remote-phones">${s.phones.map((p) => `
        <li class="remote-phone"><span class="remote-phone-name">${p.name}</span><span class="remote-phone-when">Paired ${p.paired} · last seen ${p.seen}</span></li>`).join("")}
      </ul>`
    : `<p class="settings-note">No phone is paired yet.</p>`;

  const signOut = s.confirming
    ? `
    <div class="remote-confirm" role="group" aria-label="Sign out all phones">
      <p>Sign out all phones? Each one has to pair again before it gets back in.</p>
      <div class="row-actions">
        <button type="button" class="button" data-variant="primary" data-compact data-act="signout">Sign out all phones</button>
        <button type="button" class="button" data-compact data-act="signout-cancel">Cancel</button>
      </div>
    </div>`
    : `
    <div class="row-actions">
      <button type="button" class="button" data-compact data-act="signout-ask" ${s.phones.length ? "" : "disabled"}>Sign out all phones</button>
    </div>
    ${s.phones.length ? "" : `<p class="settings-note">Sign out all phones: no phone is paired.</p>`}`;

  panel.innerHTML = `
    ${head}
    ${status}
    <h3 class="remote-sub">Pair a phone</h3>
    ${pairing}
    <h3 class="remote-sub">Paired phones</h3>
    ${phones}
    ${signOut}
    <p class="settings-note">Turning Remote access off signs out every paired phone too.</p>`;
}

function stopTimer() {
  clearInterval(tick);
  tick = 0;
}

function startTimer() {
  stopTimer();
  state.secondsLeft = 600;
  tick = setInterval(() => {
    state.secondsLeft -= 1;
    const left = panel.querySelector('[data-role="left"]');
    if (left) left.textContent = clock(state.secondsLeft);
    if (state.secondsLeft <= 0) {
      stopTimer();
      state.pairing = false;
      render();
    }
  }, 1000);
}

function phonePairs() {
  if (!state.on || !state.meshnet) {
    toast("Turn Remote access on, with Meshnet up, first.");
    return;
  }
  const n = state.phones.length;
  state.phones.push(
    n === 0
      ? { name: "iPhone · Safari", paired: "today 14:02", seen: "just now" }
      : { name: "Android · Chrome", paired: "today 14:20", seen: "just now" },
  );
  state.pairing = false;
  stopTimer();
  render();
  toast(`${state.phones[n].name} is paired.`);
}

document.addEventListener("click", (event) => {
  const el = event.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  switch (act) {
    case "toggle":
      state.on = el.checked;
      if (!state.on) {
        const had = state.phones.length;
        state.phones = [];
        state.pairing = false;
        state.confirming = false;
        stopTimer();
        if (had) toast("Remote access is off, and every paired phone is signed out.");
      }
      render();
      break;
    case "copy":
      toast("Address copied.");
      break;
    case "check":
      toast("Still no Meshnet address on this desktop.");
      break;
    case "pair":
      state.pairing = true;
      render();
      startTimer();
      break;
    case "pair-cancel":
      state.pairing = false;
      stopTimer();
      render();
      toast("The code and the passphrase no longer work.");
      break;
    case "signout-ask":
      state.confirming = true;
      render();
      break;
    case "signout-cancel":
      state.confirming = false;
      render();
      break;
    case "signout":
      state.phones = [];
      state.confirming = false;
      render();
      toast("Every phone is signed out.");
      break;
  }
});

window.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "phone-pairs") {
    phonePairs();
    return;
  }
  if (data.type !== "set") return;
  if (data.theme) state.theme = data.theme;
  if (typeof data.meshnet === "boolean") {
    state.meshnet = data.meshnet;
    if (!state.meshnet) {
      state.pairing = false;
      stopTimer();
    }
  }
  render();
});

render();
