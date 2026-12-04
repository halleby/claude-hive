// The Usage page mockup. The figures are real: data.js is the cockpit dump plus this PC's transcripts, read on
// 3 Dec at 21:12, and the plan's windows are the hive's own /api/usage read at that time. "Now" is fixed there.
(function () {
  "use strict";

  var D = window.USAGE;
  var NOW = Date.parse("2026-12-03T20:12:28Z");
  var TODAY = "2026-12-03";
  var HISTORY_START = "2026-11-22";
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var DAY_PLURAL = { Mon: "Mondays", Tue: "Tuesdays", Wed: "Wednesdays", Thu: "Thursdays", Fri: "Fridays", Sat: "Saturdays", Sun: "Sundays" };
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var SVG = "http://www.w3.org/2000/svg";

  var WINDOWS = [
    { kind: "session", short: "Session", label: "Current session", percent: 45, severity: "normal", start: "2026-12-03T16:09:59.619Z", resets: "2026-12-03T21:09:59.619Z", noun: "session" },
    { kind: "weekly_all", short: "Week", label: "Current week (all models)", percent: 86, severity: "warning", start: "2026-11-29T05:00:00.619Z", resets: "2026-12-06T05:00:00.619Z", noun: "week" },
    { kind: "weekly_scoped", short: "Fable", label: "Current week (Fable)", percent: 26, severity: "normal", start: "2026-11-29T04:59:59.619Z", resets: "2026-12-06T04:59:59.619Z", noun: "week" },
  ];

  var TIPS = [
    {
      name: "Last 24h", requests: 2776, sessions: 43,
      tips: [
        [91, "Start fresh when you switch tasks", "run /clear"],
        [54, "Review sessions active over many hours", "whole sessions with requests in 8 or more separate hours"],
        [32, "Check which model “general-purpose” subagents use", null],
        [23, "Trim ~\\ClaudeCode\\claude-hive\\.claude\\worktrees\\round-trip-time-in-hive-15c849\\docs\\ARCHITECTURE.md", "33k tokens per request"],
        [19, "Run fewer sessions at once", "up to 7 at once"],
      ],
      tops: [["skills", ["/code-review 2%", "/ui-ux-pro-max:ui-ux-pro-max 2%"]], ["subagents", ["general-purpose 32%", "impeccable:impeccable-finish-reviewer 1%"]], ["MCP servers", ["playwright 5%"]]],
    },
    {
      name: "Last 7d", requests: 22324, sessions: 286,
      tips: [
        [86, "Start fresh when you switch tasks", "run /clear"],
        [47, "Run fewer sessions at once", "up to 14 at once"],
        [41, "Review sessions active over many hours", "whole sessions with requests in 8 or more separate hours"],
        [24, "Check which model “general-purpose” subagents use", null],
        [22, "See what fills your context", "run /context"],
      ],
      tops: [["skills", ["/code-review 4%", "/interface-design:interface-design 1%", "/frontend-design:frontend-design 1%"]], ["subagents", ["general-purpose 24%", "fork 2%", "spec 1%"]], ["MCP servers", ["playwright 3%"]]],
    },
  ];

  var ICON = {
    gauge: '<svg class="icon gauge" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.628 19.162A9 9 0 1 1 19.372 19.162" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 14L8.32 9.913" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M10 14A2 2 0 1 1 14 14A2 2 0 1 1 10 14Z" fill="currentColor"/></svg>',
    hourglass: '<svg class="icon" data-size="md" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 3L16.5 3L13.581 11.083C13.444 11.461 13.345 11.737 13.345 12C13.345 12.263 13.444 12.539 13.581 12.917L16.5 21L7.5 21L10.419 12.917C10.556 12.539 10.655 12.263 10.655 12C10.655 11.737 10.556 11.461 10.419 11.083Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 21L15 21L13.198 18.297C12.704 17.555 12.428 17.142 12 17.142C11.572 17.142 11.296 17.555 10.802 18.297Z" fill="currentColor"/><path d="M6 3L18 3M6 21L18 21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  };

  var state = { period: "7d", reading: false, turns: 0 };

  // ---------- Words and figures, in the app's own forms ----------

  function pad(n) { return String(n).padStart(2, "0"); }
  function clock(ms) { var d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function startOfDay(ms) { var d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function dayWords(ms) {
    var diff = Math.round((startOfDay(ms) - startOfDay(NOW)) / 864e5);
    if (diff === 0) return "today";
    if (diff === 1) return "tomorrow";
    var d = new Date(ms);
    return DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()];
  }
  function left(ms) {
    var s = Math.floor(ms / 1000), days = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (days >= 1) return days + "d " + pad(h) + "h";
    if (h >= 1) return h + "h " + pad(m) + "m";
    return m + "m " + pad(s % 60) + "s";
  }
  function money(x) {
    if (x > 0 && x < 0.01) return "< $0.01";
    return "≈ $" + x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function axisMoney(x) { return "$" + x.toLocaleString("en-US", { maximumFractionDigits: 0 }); }
  function tokenCount(n) {
    if (n < 1000) return String(n);
    if (n < 1e6) return (n < 1e4 ? (n / 1000).toFixed(1) : Math.round(n / 1000)) + "k";
    if (n < 1e9) return (n / 1e6).toFixed(n < 1e7 ? 2 : 1) + "M";
    return (n / 1e9).toFixed(2) + "B";
  }
  function localDay(iso) { var p = iso.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function dayLong(iso) { var d = localDay(iso); return DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()]; }
  function el(html) { var t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function svg(tag, attrs, parent) {
    var n = document.createElementNS(SVG, tag);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(n);
    return n;
  }
  function bar(percent, severity, size) {
    return '<svg class="bar" viewBox="0 0 100 1" preserveAspectRatio="none" data-size="' + (size || "page") + '" data-severity="' + severity + '" aria-hidden="true">' +
      '<rect class="track" x="0" y="0" width="100" height="1"/><rect class="fill" x="0" y="0" width="' + percent + '" height="1"/></svg>';
  }

  // ---------- Header meter (UsageMeter) ----------

  function renderMeter() {
    var html = ICON.gauge;
    WINDOWS.forEach(function (w) {
      var hasBar = w.kind !== "weekly_scoped";
      html += '<span class="window" data-severity="' + w.severity + '"><span class="label">' + w.short + "</span>" +
        (hasBar ? bar(w.percent, w.severity, "meter") : "") +
        '<span class="percent">' + w.percent + "%</span>" +
        (hasBar ? '<span class="reset">· ' + left(Date.parse(w.resets) - NOW) + "</span>" : "") + "</span>";
    });
    document.getElementById("meter").innerHTML = html;
  }

  // ---------- Plan limits, with pace ----------

  function renderLimits() {
    var box = document.getElementById("limits");
    box.innerHTML = "";
    WINDOWS.forEach(function (w) {
      var start = Date.parse(w.start), resets = Date.parse(w.resets);
      var gone = (NOW - start) / (resets - start);
      var pace = w.percent / (gone * 100);
      var hitAt = start + (NOW - start) * (100 / w.percent);
      var ahead = hitAt < resets;
      var goneWords = Math.round(gone * 100) + "% of the " + w.noun + " gone";
      var paceText = ahead
        ? ICON.hourglass + '<span><span class="paceFigure">' + pace.toFixed(2) + "×</span> pace · 100% " + dayWords(hitAt) + " at " + clock(hitAt) + "</span>"
        : '<span><span class="paceFigure">' + pace.toFixed(2) + "×</span> pace · " + Math.round(pace * 100) + "% by the reset</span>";
      var resetText = "Resets " + dayWords(resets) + " at " + clock(resets) + " · in " + left(resets - NOW);
      box.appendChild(el(
        '<div class="limit" data-severity="' + w.severity + '">' +
          '<div class="limitTop"><span class="limitName">' + w.label + '</span><span class="limitPercent">' + w.percent + "% used</span></div>" +
          '<div class="barWrap" title="' + goneWords + '">' + bar(w.percent, w.severity) +
            '<span class="paceMark" style="left:' + (gone * 100).toFixed(2) + '%"></span></div>' +
          '<div class="limitFoot"><p class="limitReset">' + resetText + "</p>" +
            '<p class="pace" data-tone="' + (ahead ? "ahead" : "") + '" title="' + w.percent + "% used ÷ " + goneWords + '">' + paceText + "</p></div>" +
        "</div>"
      ));
    });
  }

  // ---------- History: the toggle, totals, chart and top projects ----------

  var PERIODS = [
    { id: "today", label: "Today" },
    { id: "7d", label: "7 days" },
    { id: "30d", label: "30 days" },
  ];

  function renderPeriod() {
    var box = document.getElementById("period");
    box.innerHTML = "";
    PERIODS.forEach(function (p) {
      var b = el('<button type="button" class="button" aria-pressed="' + (state.period === p.id) + '">' + p.label + "</button>");
      b.addEventListener("click", function () { state.period = p.id; renderPeriod(); renderHistory(); });
      box.appendChild(b);
    });
  }

  function series() {
    if (state.period === "today") {
      var nowHour = new Date(NOW).getHours();
      return D.hours.map(function (h) {
        return {
          key: "h" + h.hour,
          cost: h.cost, tokens: h.tokens,
          future: h.hour > nowHour,
          now: h.hour === nowHour,
          when: "Today " + pad(h.hour) + ":00–" + (h.hour === nowHour ? clock(NOW) + ", so far" : pad((h.hour + 1) % 24) + ":00"),
          label: h.hour === nowHour ? "now" : h.hour % 6 === 0 ? pad(h.hour) : "",
        };
      });
    }
    var n = state.period === "7d" ? 7 : 30;
    var days = D.days.slice(-n);
    return days.map(function (d, i) {
      var date = localDay(d.day);
      var fromEnd = n - 1 - i;
      var label = "";
      if (n === 7) label = d.day === TODAY ? "Today" : DAYS[date.getDay()] + " " + date.getDate();
      else if (fromEnd % 7 === 0) label = d.day === TODAY ? "Today" : date.getDate() + " " + MONTHS[date.getMonth()];
      return {
        key: d.day, cost: d.cost, tokens: d.tokens,
        before: d.day < HISTORY_START,
        now: d.day === TODAY,
        when: d.day === TODAY ? "Today, until " + clock(NOW) : dayLong(d.day),
        label: label,
      };
    });
  }

  function niceStep(max) {
    var raw = max / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  }

  function totalsHtml(rows) {
    var have = rows.filter(function (r) { return !r.before && !r.future; });
    var cost = have.reduce(function (s, r) { return s + r.cost; }, 0);
    var tokens = have.reduce(function (s, r) { return s + r.tokens; }, 0);
    var top = have.reduce(function (a, r) { return r.cost > a.cost ? r : a; }, { cost: -1 });
    var label, busiest, extra = "";
    if (state.period === "today") {
      label = "Estimated cost today, until " + clock(NOW);
      busiest = ["Busiest hour", top.when.replace("Today ", "").replace(", so far", ""), money(top.cost)];
    } else {
      var n = state.period === "7d" ? 7 : 30;
      label = "Estimated cost, last " + n + " days";
      busiest = ["Busiest day", top.when, money(top.cost)];
      extra =
        '<div class="total"><span class="totalLabel">Daily average</span><span class="totalSecond">' + money(cost / have.length) + "</span>" +
        '<span class="totalSub">' + (have.length < n ? "over the " + have.length + " days with history" : "over " + n + " days") + "</span></div>";
    }
    return (
      '<div class="totals">' +
        '<div class="total"><span class="totalLabel">' + label + '</span><span class="totalFigure" data-fresh>' + money(cost) + "</span>" +
          '<span class="totalSub" data-fresh title="' + Math.round(tokens).toLocaleString("en-US") + ' tokens">' + tokenCount(tokens) + " tokens</span></div>" +
        '<div class="total"><span class="totalLabel">' + busiest[0] + '</span><span class="totalSecond">' + busiest[2] + "</span>" +
          '<span class="totalSub">' + busiest[1] + "</span></div>" +
        extra +
      "</div>"
    );
  }

  function drawChart(host, rows) {
    host.innerHTML = "";
    var W = host.clientWidth, H = host.clientHeight;
    if (!W) return;
    var gutter = 48, top = 16, bottom = 22;
    var plotW = W - gutter, plotH = H - top - bottom;
    var max = Math.max.apply(null, rows.map(function (r) { return r.cost; }).concat([1]));
    var step = niceStep(max), yMax = Math.ceil(max / step) * step;
    var root = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Estimated cost per " + (state.period === "today" ? "hour" : "day") });

    for (var v = 0; v <= yMax + 1e-9; v += step) {
      var y = top + plotH - (v / yMax) * plotH;
      svg("line", { x1: gutter, x2: W, y1: Math.round(y) + 0.5, y2: Math.round(y) + 0.5, class: v === 0 ? "baseLine" : "gridLine" }, root);
      var t = svg("text", { x: gutter - 8, y: y + 4, "text-anchor": "end", class: "axisText" }, root);
      t.textContent = axisMoney(v);
    }

    var slot = plotW / rows.length;
    var bw = Math.max(3, Math.min(slot - 4, slot * 0.72, 32));

    // Days before the history starts: one band that says so
    var firstHave = rows.findIndex(function (r) { return !r.before; });
    if (firstHave > 0) {
      var bandW = firstHave * slot;
      svg("rect", { x: gutter, y: top, width: bandW - 2, height: plotH, rx: 2, class: "noHistory" }, root);
      var nt = svg("text", { x: gutter + bandW / 2, y: top + plotH / 2 + 4, "text-anchor": "middle", class: "noHistoryText" }, root);
      nt.textContent = bandW > 150 ? "No history before 22 Nov" : "No history";
    }

    rows.forEach(function (r, i) {
      var cx = gutter + slot * i + slot / 2;
      var g = svg("g", { class: "col" }, root);
      if (r.now) g.setAttribute("data-now", "");
      if (!r.before && !r.future && r.cost > 0) {
        var h = Math.max(2, (r.cost / yMax) * plotH), x = cx - bw / 2, yb = top + plotH, yt = yb - h, rr = Math.min(4, bw / 2, h);
        svg("path", {
          class: "colBar",
          d: "M" + x + " " + yb + "V" + (yt + rr) + "Q" + x + " " + yt + " " + (x + rr) + " " + yt + "H" + (x + bw - rr) + "Q" + (x + bw) + " " + yt + " " + (x + bw) + " " + (yt + rr) + "V" + yb + "Z",
        }, g);
      }
      if (r.label) {
        var lt = svg("text", { x: cx, y: H - 4, "text-anchor": "middle", class: r.now ? "nowText" : "axisText" }, root);
        lt.textContent = r.label;
      }
      if (!r.before && !r.future) {
        var hit = svg("rect", { x: gutter + slot * i, y: top, width: slot, height: plotH, class: "colHit" }, g);
        hit.addEventListener("pointerenter", function (e) { g.setAttribute("data-hover", ""); showTip(e, r.when, [["Estimated cost", money(r.cost)], ["Tokens", tokenCount(r.tokens)]]); });
        hit.addEventListener("pointermove", moveTip);
        hit.addEventListener("pointerleave", function () { g.removeAttribute("data-hover"); hideTip(); });
      }
    });
    host.appendChild(root);
  }

  function projectsHtml() {
    var list = D.projects[state.period === "today" ? "today" : state.period];
    var total = list.reduce(function (s, p) { return s + p.cost; }, 0);
    var max = list[0] ? list[0].cost : 1;
    var rows = list.slice(0, 5).map(function (p, i) {
      return '<li class="project"><span class="rank">' + (i + 1) + '</span><span class="projectName">' + p.name + "</span>" +
        '<svg class="share" viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true"><rect class="track" width="100" height="1"/><rect class="fill" width="' + ((p.cost / max) * 100).toFixed(1) + '" height="1"/></svg>' +
        '<span class="cost" data-fresh>' + money(p.cost) + '</span><span class="tokens" title="' + p.tokens.toLocaleString("en-US") + ' tokens">' + tokenCount(p.tokens) + "</span></li>";
    });
    var rest = list.slice(5);
    if (rest.length) {
      var rc = rest.reduce(function (s, p) { return s + p.cost; }, 0), rt = rest.reduce(function (s, p) { return s + p.tokens; }, 0);
      rows.push('<li class="project" data-rest><span class="rank"></span><span class="projectName">' + rest.length + " more " + (rest.length === 1 ? "project" : "projects") + "</span><span></span>" +
        '<span class="cost">' + money(rc) + '</span><span class="tokens">' + tokenCount(rt) + "</span></li>");
    }
    var periodWords = state.period === "today" ? "today" : state.period === "7d" ? "last 7 days" : "last 30 days";
    return (
      '<div class="subhead"><h3 class="subheadTitle">Top projects, ' + periodWords + '</h3><span class="panelNote">' +
        Math.round((list.slice(0, 5).reduce(function (s, p) { return s + p.cost; }, 0) / total) * 100) + "% of the cost</span></div>" +
      '<ol class="projects">' + rows.join("") + "</ol>" +
      '<p class="chartNote">A worktree counts under its repo, so every hive card adds to claude-hive.</p>'
    );
  }

  var chartObserver = null;
  function renderHistory() {
    var body = document.getElementById("historyBody");
    if (chartObserver) chartObserver.disconnect();
    if (state.reading) {
      body.innerHTML =
        '<div class="readingBlock"><p class="gathering"><span class="spinner" aria-hidden="true"></span>' +
        "Reading Claude Code’s transcripts on this PC: 812 of 2,140 files. This happens once; after it, each turn adds its own.</p>" +
        '<div class="skeletonChart" aria-hidden="true"></div>' +
        '<div class="skeletonLine" aria-hidden="true"></div><div class="skeletonLine" aria-hidden="true"></div></div>';
      return;
    }
    var rows = series();
    body.innerHTML = totalsHtml(rows) + '<div class="chart" id="chart"></div>' +
      '<p class="chartNote">Every Claude Code session on this PC, terminal and hive, on both accounts. Estimated cost at API list prices from the hive’s price table, checked 29 Nov: not what the plan bills.</p>' +
      projectsHtml();
    var host = document.getElementById("chart");
    drawChart(host, rows);
    chartObserver = new ResizeObserver(function () { drawChart(host, series()); });
    chartObserver.observe(host);
  }

  // ---------- Busiest hours: weekday × hour ----------

  function renderHeat() {
    var body = document.getElementById("heatBody");
    if (state.reading) {
      body.innerHTML = '<p class="gathering"><span class="spinner" aria-hidden="true"></span>Shown once the transcripts are read.</p>';
      return;
    }
    var order = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    var max = 0;
    order.forEach(function (d) { (D.heat[d] || []).forEach(function (v) { if (v > max) max = v; }); });
    var grid = el('<div class="heat" role="img" aria-label="Estimated cost by weekday and hour, last 30 days"></div>');
    order.forEach(function (d) {
      grid.appendChild(el('<span class="heatDay">' + d + "</span>"));
      (D.heat[d] || new Array(24).fill(0)).forEach(function (v, h) {
        var stepN = v > 0 ? Math.min(5, Math.max(1, Math.ceil((Math.sqrt(v) / Math.sqrt(max)) * 5))) : 0;
        var cell = el('<span class="heatCell" data-step="' + stepN + '"></span>');
        cell.addEventListener("pointerenter", function (e) {
          cell.setAttribute("data-hover", "");
          showTip(e, DAY_PLURAL[d] + " " + pad(h) + ":00–" + pad((h + 1) % 24) + ":00", [["Estimated cost", v > 0 ? money(v) : "Nothing"], ["", "in the last 30 days"]]);
        });
        cell.addEventListener("pointermove", moveTip);
        cell.addEventListener("pointerleave", function () { cell.removeAttribute("data-hover"); hideTip(); });
        grid.appendChild(cell);
      });
    });
    grid.appendChild(el("<span></span>"));
    for (var h = 0; h < 24; h += 3) {
      grid.appendChild(el('<span class="heatHour"' + (h % 6 ? " data-minor" : "") + ">" + pad(h) + "</span>"));
    }
    body.innerHTML = "";
    body.appendChild(grid);
    var key = '<span class="heatKey"><span class="heatKeyText">Less</span>';
    for (var s = 0; s <= 5; s++) key += '<span class="heatCell" data-step="' + s + '"></span>';
    key += '<span class="heatKeyText">More</span></span>';
    body.appendChild(el('<div class="heatFoot"><span>History starts 22 Nov, so 12 of the 30 days have figures.</span>' + key + "</div>"));
  }

  // ---------- What's contributing (unchanged) ----------

  function renderTips() {
    var box = document.getElementById("tips");
    box.innerHTML = TIPS.map(function (p) {
      return '<section class="period"><div class="periodHead"><h3 class="periodName">' + p.name + '</h3><span class="periodCount">' +
        p.requests.toLocaleString("en-US") + " requests · " + p.sessions + " sessions</span></div>" +
        '<ul class="tips">' + p.tips.map(function (t) {
          return '<li class="tip"><span class="tipShare">' + t[0] + '%</span><span class="tipBody"><span class="tipTitle">' + t[1] + "</span>" +
            (t[2] ? '<span class="tipDetail">' + t[2] + "</span>" : "") + "</span></li>";
        }).join("") + "</ul>" +
        '<div class="tops">' + p.tops.map(function (t) {
          return '<div class="top"><span class="legend">Top ' + t[0] + '</span><span class="topChips">' +
            t[1].map(function (c) { return '<span class="chip" data-mono>' + c + "</span>"; }).join("") + "</span></div>";
        }).join("") + "</div></section>";
    }).join("");
  }

  // ---------- The hover tip ----------

  var tip = document.getElementById("hoverTip");
  function showTip(e, when, rows) {
    tip.innerHTML = '<span class="hoverTipWhen">' + when + "</span>" + rows.map(function (r) {
      return '<span class="hoverTipRow"><span>' + r[0] + "</span><span>" + r[1] + "</span></span>";
    }).join("");
    tip.setAttribute("data-show", "");
    moveTip(e);
  }
  function moveTip(e) {
    var r = tip.getBoundingClientRect();
    var x = Math.min(e.clientX + 14, window.innerWidth - r.width - 8);
    var y = e.clientY - r.height - 12;
    if (y < 8) y = e.clientY + 18;
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }
  function hideTip() { tip.removeAttribute("data-show"); }

  // ---------- Mockup controls ----------

  function seg(id, options, current, onPick) {
    var box = document.getElementById(id);
    box.innerHTML = "";
    options.forEach(function (o) {
      var b = el('<button type="button" aria-pressed="' + (o[0] === current) + '">' + o[1] + "</button>");
      b.addEventListener("click", function () { onPick(o[0]); seg(id, options, o[0], onPick); });
      box.appendChild(b);
    });
  }

  var toastTimer;
  function toast(text) {
    var t = document.getElementById("mock-toast");
    t.textContent = text;
    t.setAttribute("data-show", "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.removeAttribute("data-show"); }, 3200);
  }

  seg("mock-theme", [["light", "Light"], ["dark", "Dark"]], "light", function (v) { document.documentElement.setAttribute("data-theme", v); });
  seg("mock-width", [["desktop", "Desktop"], ["phone", "Phone"]], "desktop", function (v) {
    document.body.setAttribute("data-width", v);
    renderHistory();
  });
  seg("mock-state", [["read", "Read"], ["first", "First read"]], "read", function (v) {
    state.reading = v === "first";
    renderHistory();
    renderHeat();
  });

  // A hive turn on this card ends: its tokens land in this hour, today, claude-hive and Thursday 21:00
  document.getElementById("mock-turn").addEventListener("click", function () {
    var cost = 4.12, tokens = 8300000, hour = new Date(NOW).getHours();
    D.hours[hour].cost += cost; D.hours[hour].tokens += tokens;
    var today = D.days[D.days.length - 1]; today.cost += cost; today.tokens += tokens;
    ["today", "d7", "d30"].forEach(function (k) {
      var p = D.projects[k];
      var hive = p.find(function (x) { return x.name === "claude-hive"; });
      if (hive) { hive.cost += cost; hive.tokens += tokens; }
    });
    D.heat.Thu[hour] += cost;
    document.getElementById("subtitle").textContent = "Read from Claude Code’s /usage and this PC’s transcripts, updated just now.";
    if (!state.reading) {
      renderHistory();
      renderHeat();
      document.querySelectorAll("[data-fresh]").forEach(function (n) { n.classList.add("fresh"); });
    }
    toast("A hive turn ended: ≈ $4.12 and 8.3M tokens came in without a reload, in today’s 21:00 bar and claude-hive.");
  });

  // data.js names the periods today, d7 and d30; the toggle's ids are today, 7d and 30d
  D.projects["7d"] = D.projects.d7;
  D.projects["30d"] = D.projects.d30;

  renderMeter();
  renderLimits();
  renderPeriod();
  renderHistory();
  renderHeat();
  renderTips();
})();
