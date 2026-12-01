// Mockup only: Home, with a Try it entry for each way a card is put in front of you.
(function () {
  var run = RUN;
  var LANES = ["ideas", "refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship", "done"];
  var RUN_WORD = { waiting: "waiting", running: "running…", done: "done", failed: "failed" };

  mockBar(
    group(
      "The commands",
      [["waiting", "Waiting"], ["running", "Running"], ["done", "Done"], ["failed", "Failed"]].map(function (r) {
        return seg(link({ run: r[0] }), r[0] === run, r[1]);
      }),
    ) + '<span class="mock-note">Waiting only shows for a card that also has servers.</span>',
  );
  el("home-link").href = "home.html" + location.search;

  // Oldest first, as Home sorts them.
  var ORDER = [
    ["server", "2 h ago"],
    ["phone", "1 h ago"],
    ["emulator", "40 min ago"],
    ["both", "12 min ago"],
    ["nothing", "3 min ago"],
  ];
  var PROJECTS = [];
  ORDER.forEach(function (o) {
    var p = KINDS[o[0]].project;
    if (!PROJECTS.some(function (q) { return q.name === p.name; })) PROJECTS.push(p);
  });

  function strip() {
    var current = LANES.indexOf("tryit");
    return '<ol class="strip" aria-hidden="true">' + LANES.map(function (_, i) {
      var status = i < current ? "past" : i === current ? "current" : "future";
      return '<li class="segment" data-status="' + status + '"></li>';
    }).join("") + "</ol>";
  }

  function progress() {
    var sections = PROJECTS.map(function (p) {
      var cards = ORDER.filter(function (o) { return KINDS[o[0]].project.name === p.name; });
      return '<section class="progress-project" data-project-color="' + p.color + '" aria-label="' + esc(p.name) + '">' +
        '<div class="progress-project-head"><h3 class="progress-project-name"><span class="dot"></span>' + esc(p.name) + "</h3>" +
        '<a class="head-link" href="#" data-inert>Chat</a><a class="head-link" href="#" data-inert>Ideas</a></div>' +
        '<ul class="progress-tiles">' + cards.map(function (o) {
          var k = KINDS[o[0]];
          return '<li><a href="' + link({ kind: o[0] }, "index.html") + '" class="mini" data-project-color="' + p.color + '">' +
            '<span class="mini-title">' + esc(k.title) + "</span>" +
            '<span class="mini-meta"><span class="mini-lane">Try it</span>' + strip() +
            '<span class="badge" data-tone="needs-you">● needs you</span></span></a></li>';
        }).join("") + "</ul></section>";
    }).join("");
    return '<aside class="progress" aria-labelledby="progress-title"><div class="progress-heading">' +
      '<h2 class="progress-title" id="progress-title">In progress</h2><span class="progress-count">' + ORDER.length + "</span></div>" +
      sections + "</aside>";
  }

  /** New: what a Try it entry says about how the card is put in front of you. */
  function appLines(k, kindId) {
    var html = "";
    if (k.servers.length) html += '<p class="entry-app"><a href="#" data-inert>' + esc(k.servers[0].url) + "</a></p>";
    if (k.once) {
      var state = run === "waiting" && kindId !== "both" ? "running" : run;
      html += '<p class="entry-app-line"' + (state === "failed" ? ' data-tone="failed"' : "") + ">" +
        esc(k.once.what) + ": " + RUN_WORD[state] + "</p>";
    }
    return html;
  }

  function entry(o) {
    var k = KINDS[o[0]];
    var href = link({ kind: o[0] }, "index.html");
    return '<article class="entry" data-project-color="' + k.project.color + '">' +
      '<div class="entry-top"><span class="entry-tag">Try it</span>' +
      '<span class="entry-title">' + esc(k.project.name) + ' · <a href="' + href + '">' + esc(k.title) + "</a></span>" +
      '<span class="entry-ago">' + o[1] + "</span></div>" +
      '<p class="entry-text">Ready to test.</p>' +
      appLines(k, o[0]) +
      '<div class="entry-actions"><button type="button" class="button" data-compact data-accept>Accept</button>' +
      '<a href="' + href + '" class="entry-link" data-secondary>Open the card</a></div></article>';
  }

  el("view").innerHTML = '<main class="for-you">' + progress() + '<div class="list">' + ORDER.map(entry).join("") + "</div></main>";

  document.addEventListener("click", function (event) {
    if (event.target.closest("[data-inert]")) {
      event.preventDefault();
      toast("Not part of this mockup.");
    } else if (event.target.closest("[data-accept]")) {
      toast("Accepted: on to Ship. (Mockup: nothing moves.)");
    }
  });
})();
