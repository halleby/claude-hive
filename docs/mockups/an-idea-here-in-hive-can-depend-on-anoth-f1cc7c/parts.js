// Small pieces every page of the mockup draws with: icons, marks, the track, and the Waits for words and lists.

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function card(id) {
  return CARDS.filter(function (c) { return c.id === id; })[0];
}
function project(id) {
  return PROJECTS.filter(function (p) { return p.id === id; })[0];
}
function laneName(id) {
  return LANES.filter(function (l) { return l[0] === id; })[0][1];
}
function onMain(id) {
  return card(id).lane === "done";
}

function icon(name, size, cls) {
  return '<svg class="Icon_icon ' + (cls || "") + '" viewBox="0 0 24 24" aria-hidden="true" data-size="' + (size || "lg") + '">' + ICONS[name] + "</svg>";
}
function mark(p, size) {
  return '<span class="ProjectMark_mark" data-project-color="' + p.color + '" data-size="' + size + '" aria-hidden="true">' + icon("projects." + p.icon, size) + "</span>";
}
function chip(text) {
  return '<span class="Chip_chip">' + text + "</span>";
}
function btn(label, o) {
  o = o || {};
  return '<button type="button" class="Button_button ' + (o.cls || "") + '"' + (o.variant ? ' data-variant="' + o.variant + '"' : "") +
    (o.size ? ' data-size="' + o.size + '"' : o.full ? "" : ' data-compact="true"') + (o.disabled ? " disabled" : "") +
    (o.title ? ' title="' + esc(o.title) + '"' : "") + (o.act ? ' data-act="' + o.act + '"' : "") + (o.id ? ' id="' + o.id + '"' : "") + ">" +
    (o.icon ? icon(o.icon, o.size === "sm" ? "md" : "lg") : "") + label + "</button>";
}
function panel(title, body, cls) {
  return '<section class="Panel_panel ' + (cls || "") + '"><h2 class="Panel_title">' + title + "</h2>" + body + "</section>";
}

/** The coupon track: the card page's lane strip, or the miniature on a tile. */
function track(lane, o) {
  o = o || {};
  var at = LANES.map(function (l) { return l[0]; }).indexOf(lane);
  var markIcon = { "needs-you": "badges.needs-you", working: "badges.working" }[o.state];
  var stubs = LANES.map(function (l, i) {
    var status = i < at ? "past" : i === at ? "current" : "future";
    var state = i === at && o.state ? ' data-state="' + o.state + '"' : "";
    if (o.compact) {
      return '<li class="LaneSteps_segment" data-status="' + status + '"' + state + ">" + (i === at && markIcon ? icon(markIcon, "sm", "LaneSteps_segmentMark") : "") + "</li>";
    }
    return '<li class="LaneSteps_step" data-status="' + status + '"' + state + ">" + icon("lanes." + l[0], "md", "LaneSteps_icon") +
      '<span class="LaneSteps_name">' + l[1] + "</span>" + (i === at && markIcon ? icon(markIcon, "md", "LaneSteps_mark") : "") + "</li>";
  }).join("");
  return '<ol class="' + (o.compact ? "LaneSteps_strip" : "LaneSteps_steps") + '">' + stubs + "</ol>";
}

// ---- Waits for: the words and the lists ------------------------------------------------------------------------------

/** Cards not on main first; in each half the idea's own project first, then Home's order. */
function sortWaits(ids, own) {
  var order = PROJECTS.map(function (p) { return p.id; });
  var key = function (id) {
    var c = card(id);
    return (onMain(id) ? 1000 : 0) + (c.project === own ? 0 : 100 + order.indexOf(c.project));
  };
  return ids.slice().sort(function (a, b) { return key(a) - key(b); });
}
function missing(ids) {
  return ids.filter(function (id) { return !onMain(id); });
}
/** “A”, “B” and “C” */
function names(ids) {
  var q = ids.map(function (id) { return "“" + card(id).title + "”"; });
  return q.length < 2 ? q.join("") : q.slice(0, -1).join(", ") + " and " + q[q.length - 1];
}
/** Start's reason: every card that isn't on main yet. Null when nothing holds it. */
function startReason(ids, own) {
  var left = missing(sortWaits(ids, own));
  if (left.length === 0) return null;
  return "Start waits until " + names(left) + (left.length === 1 ? " is" : " are") + " on main.";
}
/** The picker's line. */
function pickNote(ids, own) {
  if (ids.length === 0) return "Pick the cards this idea builds on, and Start waits until they're on main.";
  var left = missing(sortWaits(ids, own));
  if (left.length === 0) return { ready: ids.length === 1 ? card(ids[0]).title + " is on main" : "All " + ids.length + " cards are on main" };
  if (ids.length === 1) return "Start waits until “" + card(ids[0]).title + "” is on main. It's in " + laneName(card(ids[0]).lane) + " now.";
  var done = ids.length - left.length;
  return "Start waits until all " + ids.length + " are on main." + (done ? " " + done + (done === 1 ? " is" : " are") + " now." : "");
}

function cardHref(id) {
  return id === "rity-live" ? "#card" : id === "kit-ground" ? "#waited" : "#";
}
/** The project of a card from another project, before its title. */
function from(c, own) {
  if (c.project === own) return "";
  return '<span class="Waits_project">' + mark(project(c.project), "sm") + c.project + "</span> · ";
}
function where(id) {
  return onMain(id)
    ? '<span class="WaitsForLine_ready Waits_main">' + icon("lanes.done", "sm", "WaitsForLine_done") + " on main</span>"
    : chip(laneName(card(id).lane));
}
function cardName(id, own) {
  var c = card(id);
  return from(c, own) + '<a href="' + cardHref(id) + '" title="' + esc(c.title) + '">' + esc(c.title) + "</a>";
}

/** What an idea waits for, on a tile and the Ideas page: one card as a line, several as a list under a count. */
function waitsList(c, place) {
  var ids = sortWaits(c.waits, c.project);
  if (ids.length === 0) return "";
  var left = missing(ids).length, done = ids.length - left;
  if (left === 0) {
    var ready = ids.length === 1 ? cardName(ids[0], c.project) + " is on main" : "All " + ids.length + " cards it waited for are on main";
    return '<p class="WaitsForLine_line" data-ready>' + icon("lanes.done", "sm", "WaitsForLine_done") + '<span class="WaitsForLine_ready">' + ready + "</span></p>";
  }
  if (ids.length === 1 && place !== "tile") {
    return '<p class="WaitsForLine_line Waits_one">' + icon("badges.waits-for", "sm", "WaitsForLine_icon") + "<span>Waits for " + cardName(ids[0], c.project) + "</span>" + where(ids[0]) + "</p>";
  }
  var head = ids.length === 1 ? "Waits for" : "Waits for " + ids.length + " cards" + (done ? " · " + done + " on main" : "");
  // The idea's own card page: its picker lists the cards, with links, so the line only counts them.
  if (place === "card") return '<p class="WaitsForLine_line">' + icon("badges.waits-for", "sm", "WaitsForLine_icon") + "<span>" + head + "</span></p>";
  return '<div class="Waits_block" data-place="' + place + '"><p class="WaitsForLine_line">' + icon("badges.waits-for", "sm", "WaitsForLine_icon") + "<span>" + head + '</span></p><ul class="Waits_list">' +
    ids.map(function (id) {
      return '<li class="Waits_item"' + (onMain(id) ? " data-main" : "") + '><span class="Waits_text">' + cardName(id, c.project) + "</span>" + where(id) + "</li>";
    }).join("") + "</ul></div>";
}

/** The card page's line under the title: the same cards in one run. */
function waitsBand(c, words) {
  var ids = sortWaits(c.waits, c.project);
  return '<div class="Waits_band">' + icon("badges.waits-for", "sm", "WaitsForLine_icon") + "<span>" + words + "</span>" +
    ids.map(function (id) { return '<span class="Waits_bandItem">' + "<span>" + cardName(id, c.project) + "</span>" + where(id) + "</span>"; }).join("") + "</div>";
}
/** The ideas that wait for a card: its own project's first. */
function waiters(id) {
  var own = card(id).project;
  return sortWaits(CARDS.filter(function (c) { return c.lane === "ideas" && c.waits.indexOf(id) >= 0; }).map(function (c) { return c.id; }), own);
}
/** Every idea that waits for this one, directly or through others, in any project: none of them can be picked for it. */
function chainOf(id) {
  var seen = [id], i = 0;
  while (i < seen.length) {
    waiters(seen[i]).forEach(function (w) { if (seen.indexOf(w) < 0) seen.push(w); });
    i++;
  }
  return seen.slice(1);
}
