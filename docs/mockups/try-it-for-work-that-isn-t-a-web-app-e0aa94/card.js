// Mockup only: the card page in Try it. The app section, the test guide's tick list, and the feedback box it writes to.
(function () {
  var card = KINDS[KIND];
  var runState = RUN === "waiting" && KIND !== "both" ? "running" : RUN;
  // The ticks live in the address's #, so a reload keeps them (the sandboxed page has no storage): #ticks=0p.1f
  var ticks = {};
  var hash = /ticks=([0-9pf.]*)/.exec(location.hash);
  if (hash)
    hash[1].split(".").forEach(function (t) {
      var m = /^(\d+)([pf])$/.exec(t);
      if (m) ticks[m[1]] = m[2] === "p" ? "pass" : "fail";
    });
  var box = el("feedback");

  // ---------- The bar ----------
  var kindSegs = Object.keys(KINDS).map(function (k) {
    return seg(link({ kind: k }), k === KIND, KINDS[k].label);
  });
  var runSegs = (KIND === "both" ? [["waiting", "Waiting"]] : [])
    .concat([["running", "Running"], ["done", "Done"], ["failed", "Failed"]])
    .map(function (r) {
      return seg(link({ run: r[0] }), r[0] === runState, r[1]);
    });
  mockBar(
    group("Put in front of you", kindSegs) +
      (card.once ? group("The command", runSegs) : "") +
      group("Spec", [
        seg(link({ spec: null }), SPEC === "verify", "With How to verify"),
        seg(link({ spec: "outcome" }), SPEC === "outcome", "Outcome only"),
      ]) +
      '<button type="button" class="mock-button" id="mock-reset">The card comes back to Try it ▸</button>',
  );
  header(false);

  el("project").setAttribute("data-project-color", card.project.color);
  el("project").title = card.project.name;
  el("project-name").textContent = card.project.name;
  el("card-title").textContent = card.title;
  document.title = card.title + " · Claude Hive";

  // ---------- The app ----------
  var BADGE = {
    waiting: ["neutral", "Waiting"],
    running: ["working", "Running"],
    done: ["done", "Done"],
    failed: ["stopped", "Failed"],
    stopped: ["stopped", "Stopped"],
  };

  function serversHtml() {
    if (!card.servers.length) return "";
    var rows = card.servers
      .map(function (s) {
        return (
          '<div class="command"><div class="app-head"><span class="what">' + esc(s.what) + "</span>" +
          '<span class="badge" data-tone="done">Running</span></div>' +
          '<a href="#" data-inert>' + esc(s.url) + "</a></div>"
        );
      })
      .join("");
    return (
      '<div class="row-buttons"><button type="button" class="button" data-compact data-inert>Stop</button>' +
      '<button type="button" class="button" data-compact data-inert>Restart</button></div>' + rows
    );
  }

  function onceHtml() {
    var once = card.once;
    if (!once) return "";
    var info = once[runState] || (runState === "stopped" ? { line: "You stopped it.", output: once.running.output } : once.done);
    var badge = BADGE[runState];
    var button =
      runState === "running"
        ? '<button type="button" class="button" data-compact id="once-stop">Stop</button>'
        : runState === "waiting"
          ? ""
          : '<button type="button" class="button" data-compact id="once-again">Run again</button>';
    var output = info.output.length
      ? "<details" + (runState === "failed" ? " open" : "") + "><summary>Output</summary>" +
        '<pre class="output">' + esc(info.output.join("\n")) + "</pre></details>"
      : "";
    return (
      '<div class="run-once">' +
      '<div class="app-head"><span class="what">' + esc(once.what) + "</span>" +
      '<span class="badge" data-tone="' + badge[0] + '">' + badge[1] + "</span></div>" +
      '<code class="mono">' + esc(once.command) + "</code>" +
      '<p class="run-once-line"' + (runState === "failed" || runState === "stopped" ? ' data-tone="failed"' : "") + ">" + esc(info.line) + "</p>" +
      output +
      (button ? '<div class="row-buttons">' + button + "</div>" : "") +
      "</div>"
    );
  }

  function renderApp() {
    var nothing = !card.servers.length && !card.once;
    el("the-app").innerHTML =
      '<h3 class="heading">The app</h3>' +
      (nothing ? '<p class="nothing">Nothing to run: you try this card yourself.</p>' : "") +
      serversHtml() +
      onceHtml() +
      '<p class="mono">' + esc(card.worktree) + "</p>" +
      '<div class="command"><span class="what">Tests</span><code class="mono">' + esc(card.test) + "</code></div>" +
      '<div class="row-buttons"><button type="button" class="button" data-compact data-inert>Prepare it again</button></div>';

    var stop = el("once-stop");
    if (stop)
      stop.addEventListener("click", function () {
        runState = "stopped";
        renderApp();
      });
    var again = el("once-again");
    if (again)
      again.addEventListener("click", function () {
        runState = "running";
        renderApp();
        // A phone install ends by itself; the emulator runs until you close it.
        if (KIND !== "emulator")
          setTimeout(function () {
            if (runState === "running") {
              runState = "done";
              renderApp();
            }
          }, 3000);
      });
  }

  // ---------- The test guide ----------
  function failLine(i) {
    return "✗ " + card.verify[i] + " — ";
  }

  function lines() {
    return box.value.split("\n");
  }

  function inFeedback(i) {
    var start = "✗ " + card.verify[i];
    return lines().some(function (l) {
      return l.indexOf(start) === 0;
    });
  }

  /** Adds the bullet as its own line at the end of the box, and puts the cursor after it. */
  function addLine(i) {
    if (!inFeedback(i)) {
      var v = box.value;
      box.value = v + (v === "" || /\n$/.test(v) ? "" : "\n") + failLine(i);
    }
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
    box.scrollTop = box.scrollHeight;
  }

  /** Removes the bullet's line only if it's exactly as it was added. */
  function removeLine(i) {
    var all = lines();
    var line = failLine(i);
    var at = all.findIndex(function (l) {
      return l === line || l === line.replace(/\s+$/, "");
    });
    if (at >= 0) {
      all.splice(at, 1);
      box.value = all.join("\n");
    }
  }

  function save() {
    var parts = Object.keys(ticks).map(function (i) {
      return i + (ticks[i] === "pass" ? "p" : "f");
    });
    var next = parts.length ? "#ticks=" + parts.join(".") : " ";
    try {
      history.replaceState(null, "", next === " " ? location.pathname + location.search : next);
    } catch (e) {
      location.hash = next === " " ? "" : next;
    }
  }

  function setMark(i, mark) {
    var was = ticks[i];
    if (was === "fail") removeLine(i);
    if (was === mark) delete ticks[i];
    else ticks[i] = mark;
    save();
    if (ticks[i] === "fail") addLine(i);
    renderGuide();
    updateButtons();
  }

  function countText() {
    var pass = 0;
    var fail = 0;
    card.verify.forEach(function (_, i) {
      if (ticks[i] === "pass") pass++;
      if (ticks[i] === "fail") fail++;
    });
    var left = card.verify.length - pass - fail;
    if (!pass && !fail) return "None ticked yet";
    var parts = [];
    if (pass) parts.push(pass + " passed");
    if (fail) parts.push(fail + " failed");
    if (left) parts.push(left + " to go");
    return parts.join(" · ");
  }

  function renderGuide() {
    var g = el("guide");
    if (SPEC === "outcome") {
      g.innerHTML =
        '<h3 class="heading">Test guide</h3><div class="guide-md">' +
        OUTCOME_ONLY.split("\n\n").map(function (p) {
          return "<p>" + md(p) + "</p>";
        }).join("") +
        "</div>";
      return;
    }
    var items = card.verify
      .map(function (text, i) {
        var mark = ticks[i] || "";
        var note = "";
        if (mark === "fail")
          note = inFeedback(i)
            ? '<span class="verify-note">In your feedback</span>'
            : '<span class="verify-note">Not in your feedback. <button type="button" data-readd="' + i + '">Add it again</button></span>';
        return (
          '<li class="verify-item"' + (mark ? ' data-mark="' + mark + '"' : "") + ">" +
          '<span class="ticks" role="group" aria-label="Check ' + (i + 1) + '">' +
          '<button type="button" class="tick" data-kind="pass" data-i="' + i + '" aria-pressed="' + (mark === "pass") + '">✓ Pass</button>' +
          '<button type="button" class="tick" data-kind="fail" data-i="' + i + '" aria-pressed="' + (mark === "fail") + '">✗ Fail</button>' +
          "</span>" +
          '<div class="verify-text"><span>' + md(text) + "</span>" + note + "</div></li>"
        );
      })
      .join("");
    g.innerHTML =
      '<h3 class="heading">Test guide</h3>' +
      '<p class="sub-heading">What you get</p>' +
      '<ul class="what-you-get">' + card.get.map(function (t) {
        return "<li>" + md(t) + "</li>";
      }).join("") + "</ul>" +
      '<div class="verify-head"><p class="sub-heading">How to verify</p><span class="verify-count">' + countText() + "</span></div>" +
      '<ol class="verify-list">' + items + "</ol>";
  }

  el("guide").addEventListener("click", function (event) {
    var tick = event.target.closest(".tick");
    if (tick) {
      setMark(Number(tick.getAttribute("data-i")), tick.getAttribute("data-kind"));
      return;
    }
    var readd = event.target.closest("[data-readd]");
    if (readd) {
      addLine(Number(readd.getAttribute("data-readd")));
      renderGuide();
      updateButtons();
    }
  });

  // ---------- Send back and Accept ----------
  function updateButtons() {
    var empty = box.value.trim() === "";
    document.querySelectorAll("[data-send-back]").forEach(function (b) {
      b.disabled = empty;
    });
  }

  box.addEventListener("input", function () {
    updateButtons();
    renderGuide();
  });
  box.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (box.value.trim()) sendBack();
    }
  });

  function sendBack() {
    toast("Sent back: the spec keeper reads your feedback. (Mockup: nothing is sent.)");
  }

  el("feedback-form").addEventListener("submit", function (event) {
    event.preventDefault();
    sendBack();
  });
  document.querySelectorAll("[data-send-back]").forEach(function (b) {
    if (b.type !== "submit") b.addEventListener("click", sendBack);
  });
  document.querySelectorAll("[data-accept]").forEach(function (b) {
    b.addEventListener("click", function () {
      toast("Accepted, whatever is ticked: on to Ship. (Mockup: nothing moves.)");
    });
  });
  document.addEventListener("click", function (event) {
    if (event.target.closest("[data-inert]")) {
      event.preventDefault();
      toast("Not part of this mockup.");
    }
  });

  el("mock-reset").addEventListener("click", function () {
    ticks = {};
    save();
    box.value = "";
    renderGuide();
    updateButtons();
    toast("Back in Try it: the ticks start empty.");
  });

  // A reload keeps the ticks. The box isn't kept, so it starts again with a line for each failed bullet.
  card.verify.forEach(function (_, i) {
    if (ticks[i] === "fail") box.value += (box.value ? "\n" : "") + failLine(i);
  });

  renderApp();
  renderGuide();
  updateButtons();
})();
