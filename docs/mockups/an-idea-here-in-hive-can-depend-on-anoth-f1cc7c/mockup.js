// The mockup's state, its picker and its clicks. The pages themselves are in pages.js.

var SUBJECT = "rity-live";
var VIEWS = [["ideas", "Ideas page"], ["new", "New idea"], ["board", "Board"], ["card", "The idea's card"], ["started", "After Start"], ["waited", "A card it waits for"], ["home", "Home"]];
var view = "ideas";
var theme = "light";
var landed = 1; // how many of the subject's three cards are on main
var editing = SUBJECT; // the idea in Edit on the Ideas page
var deleting = false, menuOpen = false, homeOpen = true;
var niText = { project: NEW_IDEA.project, title: NEW_IDEA.title, text: NEW_IDEA.text };
var PICK = {
  edit: { own: "claurity", forId: SUBJECT, ids: card(SUBJECT).waits.slice(), open: false, q: "" },
  card: { own: "claurity", forId: SUBJECT, ids: card(SUBJECT).waits.slice(), open: false, q: "" },
  fresh: { own: NEW_IDEA.project, forId: null, ids: [], open: false, q: "" }
};
var phone = window.matchMedia("(max-width: 40rem)");

function el(id) { return document.getElementById(id); }
function sameIds(a, b) { return a.slice().sort().join() === b.slice().sort().join(); }

/** The cards land in this order: the kit's parts are on main from the start. */
function setLanded(n) {
  landed = n;
  card("kit-ground").lane = n >= 2 ? "done" : "build";
  card("rity-days").lane = n >= 3 ? "done" : "ideas";
}

// ---- The picker ------------------------------------------------------------------------------------------------------

function pickOptions(p) {
  var loops = p.forId ? chainOf(p.forId) : [];
  var q = p.q.trim().toLowerCase();
  var order = [p.own].concat(PROJECTS.map(function (x) { return x.id; }).filter(function (id) { return id !== p.own; }));
  var lanes = LANES.map(function (l) { return l[0]; });
  return order.map(function (pid) {
    var cards = CARDS.filter(function (c) {
      return c.project === pid && c.id !== p.forId && (c.lane !== "done" || p.ids.indexOf(c.id) >= 0) &&
        (!q || c.title.toLowerCase().indexOf(q) >= 0 || pid.toLowerCase().indexOf(q) >= 0);
    }).sort(function (a, b) { return lanes.indexOf(a.lane) - lanes.indexOf(b.lane); });
    if (cards.length === 0) return "";
    return '<div role="group" aria-label="' + pid + '"><div class="Pick_group">' + mark(project(pid), "sm") + "<span>" + pid + "</span>" +
      (pid === p.own ? '<span class="Pick_own">this project</span>' : "") + "</div>" +
      cards.map(function (c) {
        var loop = loops.indexOf(c.id) >= 0;
        return '<label class="Pick_option"' + (loop ? " data-loop" : "") + '><input type="checkbox" value="' + c.id + '"' +
          (p.ids.indexOf(c.id) >= 0 ? " checked" : "") + (loop ? " disabled" : "") + "><span>" + esc(c.title) + "</span>" +
          (loop ? '<span class="Pick_loop">waits for this idea</span>' : where(c.id)) + "</label>";
      }).join("") + "</div>";
  }).join("") || '<p class="Pick_none">No card matches “' + esc(p.q) + "”.</p>";
}

function pickCount(p) {
  return p.ids.length === 0 ? "No cards picked" : p.ids.length + (p.ids.length === 1 ? " card picked" : " cards picked");
}
function noteHtml(p) {
  var note = pickNote(p.ids, p.own);
  return typeof note === "string" ? esc(note) : '<span class="WaitsForPicker_ready">' + icon("lanes.done", "md") + esc(note.ready) + "</span>";
}

function pickerInner(key) {
  var p = PICK[key], box;
  if (p.open) {
    box = '<input class="Pick_search" type="text" data-search="' + key + '" aria-label="Find a card" placeholder="Find a card or a project" value="' + esc(p.q) + '">' +
      '<div class="Pick_list" data-list="' + key + '">' + pickOptions(p) + "</div>" +
      '<div class="Pick_foot"><span data-count="' + key + '">' + pickCount(p) + "</span>" + btn("Done", { act: "pick-done:" + key }) + "</div>";
  } else {
    box = (p.ids.length ? '<ul class="Pick_rows">' + sortWaits(p.ids, p.own).map(function (id) {
      var c = card(id);
      return '<li class="Pick_row"' + (onMain(id) ? " data-main" : "") + '><span class="Pick_name">' + (key === "card" ? cardName(id, p.own) : from(c, p.own) + esc(c.title)) + "</span>" + where(id) +
        '<button type="button" class="Pick_remove" data-act="pick-remove:' + key + ":" + id + '" aria-label="Remove ' + esc(c.title) + '">Remove</button></li>';
    }).join("") + "</ul>" : "") +
      '<button type="button" class="Pick_toggle"' + (p.ids.length ? " data-add" : "") + ' aria-expanded="false" data-act="pick-open:' + key + '">' +
      (p.ids.length ? "Add a card" : "Nothing") + icon("controls.expand", "md") + "</button>";
  }
  return '<span class="Pick_label">Waits for</span><div class="Pick_box">' + box + '</div><p class="WaitsForPicker_note">' + noteHtml(p) + "</p>";
}
function picker(key) {
  return '<div class="WaitsForPicker_picker" data-picker="' + key + '">' + pickerInner(key) + "</div>";
}
function drawPicker(key) {
  var host = document.querySelector('[data-picker="' + key + '"]');
  if (host) host.innerHTML = pickerInner(key);
  afterPick(key);
}
/** What the pick changes outside the picker: Save, Add & start, and the card page's Start reason. */
function afterPick(key) {
  var p = PICK[key];
  var why = startReason(p.ids, p.own);
  var save = el("save-" + key);
  if (save) save.disabled = sameIds(p.ids, card(p.forId).waits);
  if (key === "fresh" && el("add-start")) {
    el("add-start").disabled = why !== null;
    el("add-note").hidden = why === null;
  }
  if (key === "card" && el("start-reason")) {
    el("start-reason").textContent = why || "";
    el("start").disabled = why !== null;
  }
}

// ---- The bar, drawing, and clicks ------------------------------------------------------------------------------------

function mockBar() {
  function items(list, current, act) {
    return list.map(function (x) { return '<button type="button" data-act="' + act + ":" + x[0] + '"' + (x[0] === current ? ' aria-current="true"' : "") + ">" + x[1] + "</button>"; }).join("");
  }
  el("mock-bar").innerHTML = '<span class="mock-group"><b>Mockup</b>' + VIEWS.map(function (v) { return '<a href="#' + v[0] + '"' + (v[0] === view ? ' aria-current="true"' : "") + ">" + v[1] + "</a>"; }).join("") + "</span>" +
    '<span class="mock-group"><b>On main</b>' + items([[1, "1 of 3"], [2, "2 of 3"], [3, "All 3"]], landed, "land") + "</span>" +
    '<span class="mock-group"><b>Theme</b>' + items([["light", "Light"], ["dark", "Dark"]], theme, "theme") + "</span>";
}

function draw() {
  document.documentElement.setAttribute("data-theme", theme);
  mockBar();
  document.documentElement.style.setProperty("--mock-bar", el("mock-bar").offsetHeight + "px");
  var pages = { ideas: ideasPage, "new": ideasPage, board: boardPage, card: cardPage, started: startedPage, waited: waitedPage, home: homePage };
  el("app").innerHTML = pages[view]();
}

function go(next) {
  if (!VIEWS.some(function (x) { return x[0] === next; })) next = "ideas";
  if (next !== view) { deleting = false; menuOpen = false; }
  if (next === "new") editing = null;
  view = next;
  // A page that only makes sense once the cards landed, or before, opens that way.
  if ((view === "home" || view === "started") && landed < 3) setLanded(3);
  if ((view === "waited" && landed > 1) || (view === "card" && landed > 2)) setLanded(1);
  draw();
  window.scrollTo(0, 0);
}

function openPicker(key) {
  PICK[key].open = true;
  PICK[key].q = "";
  drawPicker(key);
  var search = document.querySelector('[data-search="' + key + '"]');
  if (search && !phone.matches) search.focus({ preventScroll: true });
  var host = document.querySelector('[data-picker="' + key + '"]');
  if (host) host.scrollIntoView({ block: "nearest" });
}

document.addEventListener("click", function (event) {
  if (event.target.closest('a[href="#"]')) event.preventDefault();
  var tileTitle = event.target.closest("[data-href]");
  if (tileTitle && tileTitle.getAttribute("data-href") !== "#") location.hash = tileTitle.getAttribute("data-href");
  var hit = event.target.closest("[data-act]");
  if (!hit) return;
  if (hit.classList.contains("ForYouEntry_head") && event.target.closest("a, button")) return;
  var a = hit.getAttribute("data-act").split(":"), p = PICK[a[1]];
  switch (a[0]) {
    case "theme": theme = a[1]; draw(); break;
    case "land": setLanded(Number(a[1])); draw(); break;
    case "pick-open": openPicker(a[1]); break;
    case "pick-done": p.open = false; drawPicker(a[1]); break;
    case "pick-remove": p.ids = p.ids.filter(function (id) { return id !== a[2]; }); drawPicker(a[1]); break;
    case "edit":
      editing = a[1];
      PICK.edit = { own: card(a[1]).project, forId: a[1], ids: card(a[1]).waits.slice(), open: false, q: "" };
      draw();
      break;
    case "edit-cancel": editing = null; draw(); break;
    case "edit-save": card(editing).waits = PICK.edit.ids.slice(); PICK.card.ids = card(SUBJECT).waits.slice(); editing = null; draw(); break;
    case "card-save": card(SUBJECT).waits = PICK.card.ids.slice(); PICK.card.open = false; draw(); break;
    case "ni-toggle": location.hash = view === "new" ? "#ideas" : "#new"; break;
    case "ni-close": PICK.fresh.open = false; location.hash = "#ideas"; break;
    case "menu": menuOpen = !menuOpen; draw(); break;
    case "del": menuOpen = false; deleting = true; draw(); break;
    case "del-cancel": deleting = false; draw(); break;
    case "home-toggle": homeOpen = !homeOpen; draw(); break;
  }
});

document.addEventListener("input", function (event) {
  var key = event.target.getAttribute("data-search");
  if (key) {
    PICK[key].q = event.target.value;
    document.querySelector('[data-list="' + key + '"]').innerHTML = pickOptions(PICK[key]);
  }
  if (event.target.id === "ni-title") niText.title = event.target.value;
  if (event.target.id === "ni-text") niText.text = event.target.value;
});

document.addEventListener("change", function (event) {
  if (event.target.id === "ni-project") {
    // The picks stay: only which project comes first changes.
    niText.project = PICK.fresh.own = event.target.value;
    drawPicker("fresh");
  }
  var list = event.target.closest("[data-list]");
  if (!list) return;
  var key = list.getAttribute("data-list"), p = PICK[key], id = event.target.value;
  p.ids = event.target.checked ? p.ids.concat([id]) : p.ids.filter(function (x) { return x !== id; });
  document.querySelector('[data-count="' + key + '"]').textContent = pickCount(p);
  document.querySelector('[data-picker="' + key + '"] .WaitsForPicker_note').innerHTML = noteHtml(p);
  afterPick(key);
});

document.addEventListener("submit", function (event) { event.preventDefault(); });
document.addEventListener("keydown", function (event) {
  if (event.key !== "Escape") return;
  Object.keys(PICK).forEach(function (key) {
    if (!PICK[key].open) return;
    PICK[key].open = false;
    drawPicker(key);
  });
});
window.addEventListener("hashchange", function () { go(location.hash.slice(1)); });
phone.addEventListener("change", draw);

// The first page opens on the idea in Edit with its picker open: the new control, to judge first.
PICK.edit.open = true;
setLanded(1);
go(location.hash.slice(1) || "ideas");
