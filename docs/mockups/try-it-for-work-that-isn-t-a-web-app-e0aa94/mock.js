// Mockup only: the bar of switches above the page, the theme, and small helpers both pages share.

var params = new URLSearchParams(location.search);
var PAGE = document.body.getAttribute("data-page");
var KIND = KINDS[params.get("kind")] ? params.get("kind") : "phone";
var RUN = ["waiting", "running", "done", "failed"].indexOf(params.get("run")) >= 0 ? params.get("run") : "done";
var SPEC = params.get("spec") === "outcome" ? "outcome" : "verify";
var DARK = params.get("theme") === "dark";

document.documentElement.setAttribute("data-theme", DARK ? "dark" : "light");

function el(id) {
  return document.getElementById(id);
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Inline code in a spec bullet, as the app's Markdown renders it. */
function md(s) {
  return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
}

function link(over, file) {
  var p = new URLSearchParams(location.search);
  Object.keys(over).forEach(function (k) {
    if (over[k] === null) p.delete(k);
    else p.set(k, over[k]);
  });
  var q = p.toString();
  // The ticks stay while you switch the other controls of the same example.
  var keep = file || "kind" in over ? "" : location.hash;
  return (file || "") + (q ? "?" + q : "") + keep;
}

function seg(href, on, label) {
  return '<a href="' + href + '"' + (on ? ' aria-current="true"' : "") + ">" + label + "</a>";
}

function group(label, items) {
  return '<span class="mock-group"><span class="mock-label">' + label + '</span><span class="mock-seg">' + items.join("") + "</span></span>";
}

var toastTimer = null;
function toast(text) {
  var t = el("mock-toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    t.hidden = true;
  }, 2600);
}

/** The bar's switches. `extra` is the page's own groups and buttons. */
function mockBar(extra) {
  var bar = el("mock-bar");
  bar.className = "mock-bar";
  bar.innerHTML =
    '<span class="mock-tag">Mockup</span>' +
    group("Page", [
      seg(link({}, "index.html"), PAGE === "card", "Card in Try it"),
      seg(link({}, "home.html"), PAGE === "home", "Home"),
    ]) +
    extra +
    group("Theme", [seg(link({ theme: null }), !DARK, "Light"), seg(link({ theme: "dark" }), DARK, "Dark")]);
}

/** The header, as in the app. */
function header(homeCurrent) {
  var h = el("header");
  h.className = "header";
  h.innerHTML =
    '<a href="home.html' + location.search + '" class="header-name">' +
    '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">' +
    '<polygon class="accent" points="16.00,2.63 22.06,6.13 22.06,13.13 16.00,16.63 9.94,13.13 9.94,6.13" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<polygon class="cell" points="8.64,15.38 14.70,18.88 14.70,25.88 8.64,29.38 2.58,25.88 2.58,18.88" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<polygon class="cell" points="23.36,15.38 29.42,18.88 29.42,25.88 23.36,29.38 17.30,25.88 17.30,18.88" stroke-width="1.5" stroke-linejoin="round"/>' +
    "</svg><span>Claude Hive</span></a>" +
    '<nav aria-label="Main" class="nav">' +
    '<a href="home.html' + location.search + '" class="nav-link"' + (homeCurrent ? ' aria-current="page"' : "") + ">Home <span class=\"pill\">5</span></a>" +
    '<a href="#" class="nav-link">Board</a></nav>' +
    '<button type="button" class="button filter">All projects ' +
    '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5"/></svg></button>' +
    '<span class="header-version">v0.1.0-112-gb3e8ec7</span>' +
    '<a href="#" class="meter" aria-label="Session 22%, week 9%">' +
    '<span class="meter-window"><span class="meter-label">Session</span><span class="meter-bar"><span class="meter-fill" style="width:22%"></span></span><span class="meter-percent">22%</span></span>' +
    '<span class="meter-window"><span class="meter-label">Week</span><span class="meter-bar"><span class="meter-fill" style="width:9%"></span></span><span class="meter-percent">9%</span></span></a>' +
    '<button type="button" class="button" data-variant="primary">New idea</button>' +
    '<button type="button" class="menu-button" aria-label="More">' +
    '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg></button>';
}
