// The mockup's behaviour: the strip at the foot of each page, its states, and the few controls that do something.
// Each page sets window.MK = { page, states: [[id, label], …] } before this script.
(function () {
  "use strict";

  var PAGES = [
    ["index.html", "Overview"],
    ["usage.html", "Usage"],
    ["spec-card.html", "Spec · card"],
    ["spec-home.html", "Spec · Home"],
    ["spec-paused.html", "After sign-off"],
    ["phone.html", "Phone"],
  ];
  var mk = window.MK || { page: "", states: [] };
  var root = document.documentElement;
  var framed = window.self !== window.top;
  if (framed) root.setAttribute("data-framed", "");

  // The theme: Light or Dark, remembered in this browser where storage works.
  function readTheme() {
    try {
      return localStorage.getItem("mk.theme") === "dark" ? "dark" : "light";
    } catch (e) {
      return "light";
    }
  }
  function setTheme(theme) {
    root.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("mk.theme", theme);
    } catch (e) {}
    // The frames are sandboxed pages of their own: they hear the theme by message.
    document.querySelectorAll("iframe").forEach(function (f) {
      try {
        f.contentWindow.postMessage({ mkTheme: theme }, "*");
      } catch (e) {}
    });
    document.querySelectorAll("[data-mk-theme]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-mk-theme") === theme));
    });
  }

  // A state: elements with data-mk-show="a b" show only in those states; data-mk-enable greys a button outside them.
  function setState(state) {
    root.setAttribute("data-mk-state", state);
    document.querySelectorAll("[data-mk-show]").forEach(function (el) {
      var on = el.getAttribute("data-mk-show").split(" ").indexOf(state) >= 0;
      el.classList.toggle("m-hidden", !on);
    });
    document.querySelectorAll("[data-mk-enable]").forEach(function (el) {
      var on = el.getAttribute("data-mk-enable").split(" ").indexOf(state) >= 0;
      if (on) el.removeAttribute("disabled");
      else el.setAttribute("disabled", "");
    });
    document.querySelectorAll("[data-mk-state-btn]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-mk-state-btn") === state));
    });
    syncPause();
  }

  function bar() {
    var el = document.createElement("div");
    el.className = "mk-bar";
    el.setAttribute("role", "navigation");
    el.setAttribute("aria-label", "Mockup");
    var html = "<b>Mockup</b>";
    PAGES.forEach(function (p) {
      html += '<a href="' + p[0] + '"' + (p[0] === mk.page ? ' aria-current="page"' : "") + ' data-mk-link>' + p[1] + "</a>";
    });
    if (mk.states && mk.states.length) {
      html += '<span class="mk-sep"></span>';
      mk.states.forEach(function (s) {
        html += '<button type="button" data-mk-state-btn="' + s[0] + '">' + s[1] + "</button>";
      });
    }
    html += '<span class="mk-sep"></span><button type="button" data-mk-theme="light">Light</button>' +
      '<button type="button" data-mk-theme="dark">Dark</button>';
    el.innerHTML = html;
    document.body.appendChild(el);
  }

  // Pause before the planner: every switch on the page is the card's one switch.
  function pauseOn() {
    var sw = document.querySelector("[data-pause-switch]");
    return !!(sw && sw.checked);
  }
  function syncPause() {
    var on = pauseOn();
    document.querySelectorAll("[data-mk-pause-note]").forEach(function (el) {
      el.classList.toggle("m-hidden", !on);
    });
  }

  document.addEventListener("change", function (event) {
    var t = event.target;
    if (t && t.hasAttribute && t.hasAttribute("data-pause-switch")) {
      document.querySelectorAll("[data-pause-switch]").forEach(function (sw) {
        sw.checked = t.checked;
      });
      syncPause();
    }
  });

  document.addEventListener("click", function (event) {
    var t = event.target.closest ? event.target.closest("a, button, label") : null;
    if (!t) return;
    if (t.hasAttribute("data-mk-theme")) return setTheme(t.getAttribute("data-mk-theme"));
    if (t.hasAttribute("data-mk-state-btn")) return setState(t.getAttribute("data-mk-state-btn"));
    if (t.hasAttribute("data-mk-go")) {
      event.preventDefault();
      window.location.href = t.getAttribute("data-mk-go");
      return;
    }
    if (t.hasAttribute("data-mk-refresh")) {
      event.preventDefault();
      t.setAttribute("disabled", "");
      t.lastChild.textContent = "Reading…";
      t.title = "Reading Claude Code’s /usage…";
      setTimeout(function () {
        t.removeAttribute("disabled");
        t.lastChild.textContent = "Refresh";
        t.title = "Read Claude Code’s /usage now. The hive also reads it every 5 minutes.";
        document.querySelectorAll("[data-mk-updated]").forEach(function (el) {
          el.textContent = "just now";
        });
        if (root.getAttribute("data-mk-state") !== "ok") setState("ok");
      }, 1800);
      return;
    }
    if (t.hasAttribute("data-mk-forget")) {
      event.preventDefault();
      var sub = t.closest(".m-sub");
      var list = sub && sub.parentElement;
      if (sub) sub.remove();
      if (list && !list.querySelector(".m-sub")) list.closest("section").remove();
      return;
    }
    if (t.hasAttribute("data-mk-signoff")) {
      event.preventDefault();
      if (t.disabled) return;
      if (pauseOn()) window.location.href = "spec-paused.html";
      else alert("Sign off: the card goes to Plan and the planner starts. Turn on Pause before the planner to see the pause.");
      return;
    }
    // App links lead nowhere in a mockup.
    if (t.tagName === "A" && !t.hasAttribute("data-mk-link")) {
      var href = t.getAttribute("href") || "";
      if (href.charAt(0) === "/" || href === "") event.preventDefault();
    }
  });

  // The phone's header (73f7954): the meter in the name's place, or while the limit holds a red note that opens ☰;
  // New idea as a +. Drawn on every page; the CSS shows the meter and the note only at phone width.
  var params = new URLSearchParams(window.location.search);
  var limit = params.has("limit");
  var phone = window.matchMedia("(max-width: 40rem)").matches;
  if (limit) root.setAttribute("data-mk-limit", "");
  function phoneHeader() {
    var header = document.querySelector("header[data-shell]");
    var name = header && header.querySelector('[class*="_name_1qbd2"]');
    if (!name) return;
    var bar = function (pct, sev) {
      return '<svg class="_bar_1dl2j_5" viewBox="0 0 100 1" preserveAspectRatio="none" data-size="meter" data-severity="' + sev +
        '" aria-hidden="true"><rect class="_track_1dl2j_31" x="0" y="0" width="100" height="1"></rect>' +
        '<rect class="_fill_1dl2j_39" x="0" y="0" width="' + pct + '" height="1"></rect></svg>';
    };
    var w = function (label, pct, sev, reset) {
      return '<span class="m-w" data-severity="' + sev + '"><span class="m-label">' + label + "</span>" + bar(pct, sev) +
        '<span class="m-pct">' + pct + '%</span><span class="m-reset">' + reset + "</span></span>";
    };
    var html = limit
      ? '<button type="button" class="m-limitNote" data-mk-go="phone-menu.html?limit" aria-label="5-hour limit hit · 3 cards wait · resets 10:50">' +
        "<span>5-hour limit hit</span><span>resets <time>10:50</time></span></button>"
      : '<a class="m-meter" href="/usage" data-mk-go="usage.html" aria-label="Usage: session 69% used, week 26% used" ' +
        'title="Signed in to Hallaxy 💫 (Max plan)">' + w("Session", 69, "normal", "4h 15m") + w("Week", 26, "normal", "5d 23h") + "</a>";
    name.insertAdjacentHTML("afterend", html);
    if (!phone) return;
    var newIdea = header.querySelector('[class*="_wrap_157j7"] > button');
    if (newIdea) {
      newIdea.classList.add("m-plus");
      newIdea.setAttribute("aria-label", "New idea");
      newIdea.setAttribute("data-mk-go", newIdea.getAttribute("aria-expanded") === "true" ? "phone-home.html" : "phone-newidea.html");
      [].slice.call(newIdea.childNodes).forEach(function (n) {
        if (n.nodeType === 3) n.remove();
      });
    }
    var menu = header.querySelector('button[aria-label^="More"]');
    if (menu) {
      var open = menu.getAttribute("aria-expanded") === "true";
      menu.setAttribute("data-mk-go", (open ? "phone-home.html" : "phone-menu.html") + (limit ? "?limit" : ""));
    }
  }
  phoneHeader();
  // Scroll this page only: scrollIntoView would scroll the page that holds the frame too.
  if (params.get("at") === "reply") {
    var reply = document.querySelector("textarea");
    if (reply) window.scrollTo(0, reply.getBoundingClientRect().top + window.scrollY - window.innerHeight / 3);
  }

  // A frame asks the page around it for the theme, and follows it when it changes.
  window.addEventListener("message", function (event) {
    var data = event.data || {};
    if (data.mkTheme === "light" || data.mkTheme === "dark") setTheme(data.mkTheme);
    if (data.mkAskTheme && event.source) event.source.postMessage({ mkTheme: root.getAttribute("data-theme") }, "*");
  });
  if (framed) window.parent.postMessage({ mkAskTheme: true }, "*");

  bar();
  setTheme(readTheme());
  if (mk.states && mk.states.length) setState(mk.state || mk.states[0][0]);
  else syncPause();
})();
