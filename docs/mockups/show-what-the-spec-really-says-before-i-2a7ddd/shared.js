// The mockup's data, pages and clicks, shared by both versions. Each version's index.html sets PLACE first:
// "spec" draws the new block at the top of the Spec panel, "bar" draws it as its own panel over the lane bar.

var LANES = [["ideas", "Ideas"], ["refine", "Refine"], ["mockup", "Mockup"], ["spec", "Spec"], ["plan", "Plan"], ["build", "Build"], ["check", "Check"], ["tryit", "Try it"], ["ship", "Ship"], ["done", "Done"]];
var PROJECT = { name: "flux", color: "teal", icon: "atom" };
var TITLE = "The printer font is too small for some users";
var SPEC_PATH = "docs/specs/2026-12-24-printer-font-size-per-printer.md";

var RETELLING = "Each printer gets its own font size, set in a field in the printer's settings. The size runs from 8 to 32 pt, and every existing printer starts at 12 pt. The print dialog shows the size but can't change it. The print preview uses the same size, so it matches the paper.";

var DIFFERENCES = {
  preview: {
    part: "Out of scope",
    brief: "The print preview stays as it is.",
    spec: "The print preview uses the printer's font size.",
    why: "The spec writer found that the preview and the paper would then differ."
  },
  limit: {
    part: "What done looks like",
    brief: "The size runs from 8 to 24 pt.",
    spec: "The size runs from 8 to 32 pt.",
    settled: "You asked for 32 in the Spec chat."
  }
};

// The mockup's states. "stopped" is "open" after a Review & sign off that the open difference ended.
var STATES = [["open", "1 not settled"], ["settled", "All settled"], ["none", "No differences"], ["stopped", "Review & sign off stopped"], ["before", "Before the review"]];
var VIEWS = [["card", "Card page"], ["home", "Home"], ["back", "Looking back at Spec"]];

var view = "card", state = "open", theme = "light", homeOpen = true;
var phone = window.matchMedia("(max-width: 40rem)");
var stacked = window.matchMedia("(max-width: 60rem)");

function el(id) { return document.getElementById(id); }
function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ---- The app's pieces, with its own classes ----------------------------------------------------------------------------

function icon(name, size, cls) {
  return '<svg class="Icon_icon' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-size="' + (size || "lg") + '">' + ICONS[name] + "</svg>";
}
function mark(size) {
  return '<span class="ProjectMark_mark" data-project-color="' + PROJECT.color + '" data-size="' + size + '" aria-hidden="true"><svg class="ProjectMark_icon" viewBox="0 0 16 16" data-size="' + size + '">' + ICONS["projects." + PROJECT.icon] + "</svg></span>";
}
function btn(label, o) {
  o = o || {};
  return '<button type="button" class="Button_button' + (o.cls ? " " + o.cls : "") + '" data-variant="' + (o.variant || "secondary") + '"' +
    (o.size === "sm" ? ' data-size="sm"' : o.full ? "" : ' data-compact="true"') + (o.disabled ? " disabled" : "") +
    (o.title ? ' title="' + esc(o.title) + '"' : "") + (o.act ? ' data-act="' + o.act + '"' : "") + ">" +
    (o.icon ? icon(o.icon, o.size === "sm" ? "md" : "lg") : "") + label + "</button>";
}
function chip(text, mono) {
  return '<span class="Chip_chip"' + (mono ? ' data-mono="true"' : "") + ">" + text + "</span>";
}
function pauseSwitch(cls) {
  return '<div class="PauseSwitch_wrap' + (cls ? " " + cls : "") + '"><label class="Switch_row" data-compact="true" title="Sign off, then wait in Plan with nothing started"><input type="checkbox" role="switch" class="Switch_input"><span class="Switch_track" aria-hidden="true"></span><span class="Switch_text"><span class="Switch_label">Pause before the planner</span></span></label></div>';
}

/** The coupon track: the card page's lane strip, or Home's miniature. */
function track(lane, o) {
  o = o || {};
  var at = LANES.map(function (l) { return l[0]; }).indexOf(lane);
  var marks = { "needs-you": ["badges.needs-you", "Needs you"], working: ["badges.working", "Working"] };
  var m = marks[o.state];
  var stubs = LANES.map(function (l, i) {
    var status = i < at ? "past" : i === at ? "current" : "future";
    var st = i === at && o.state ? ' data-state="' + o.state + '"' : "";
    if (o.compact) {
      return '<li class="LaneSteps_segment" data-status="' + status + '"' + st + ">" + (i === at && m ? icon(m[0], "sm", "LaneSteps_segmentMark") : "") + "</li>";
    }
    var viewing = o.viewing === l[0];
    var inner = icon("lanes." + l[0], "md", "LaneSteps_icon") + '<span class="LaneSteps_name"' + (viewing ? ' aria-current="page"' : "") + ">" + l[1] + "</span>" + (i === at && m ? icon(m[0], "md", "LaneSteps_mark") : "");
    var linked = status === "past" && !viewing;
    return '<li class="LaneSteps_step" data-status="' + status + '"' + st + (viewing ? ' data-viewing="true"' : "") + ' title="' + l[1] + (i === at && m ? " · " + m[1] : "") + '">' +
      (linked ? '<a class="LaneSteps_link" href="#"' + (l[0] === "spec" ? ' data-act="view:back"' : "") + ">" + inner + "</a>" : inner) + "</li>";
  }).join("");
  return o.compact
    ? '<ol class="LaneSteps_strip" aria-hidden="true">' + stubs + "</ol>"
    : '<ol class="LaneSteps_steps" aria-label="Lanes"' + (o.viewing ? ' data-looking-back="true"' : "") + ">" + stubs + "</ol>";
}

var HIVE_CELLS = ["16.00,2.63 22.06,6.13 22.06,13.13 16.00,16.63 9.94,13.13 9.94,6.13", "8.64,15.38 14.70,18.88 14.70,25.88 8.64,29.38 2.58,25.88 2.58,18.88", "23.36,15.38 29.42,18.88 29.42,25.88 23.36,29.38 17.30,25.88 17.30,18.88"];

function header() {
  var small = phone.matches;
  var hive = '<svg class="HiveMark_mark" viewBox="0 0 32 32" aria-hidden="true">' + HIVE_CELLS.map(function (pts, i) {
    return '<polygon class="' + (i ? "HiveMark_cell" : "HiveMark_accent") + '" points="' + pts + '" stroke-width="1.5" stroke-linejoin="round"/>';
  }).join("") + "</svg>";
  var usage = '<a class="UsageMeter_meter" href="#" data-layout="' + (small ? "stacked" : "inline") + '">' + (small ? "" : icon("navigation.usage", "lg", "UsageMeter_gauge")) + [["Session", "24%"], ["Week", "41%"]].map(function (w) {
    return '<span class="UsageMeter_window" data-severity="ok"><span class="UsageMeter_label">' + w[0] + '</span><span class="UsageMeter_percent">' + w[1] + "</span></span>";
  }).join("") + "</a>";
  var filter = view === "home" && !small ? '<span class="Header_wide"><button type="button" class="Button_button ProjectFilter_button" data-variant="secondary" data-compact="true">' + icon("navigation.projects-filter") + '<span class="ProjectFilter_label">All projects</span>' + icon("controls.expand", "md") + "</button></span>" : "";
  var row = '<a class="Header_name" href="#" data-act="view:home">' + hive + (small ? "" : '<span class="Header_nameText">Claude Hive</span>') + "</a>" + (small ? usage : "") +
    '<nav class="Header_nav" aria-label="Main"><a class="Header_link" href="#" data-act="view:home"' + (view === "home" ? ' aria-current="page"' : "") + '>Home<span class="Header_count">2</span></a>' +
    '<a class="Header_link Header_board" href="#">Board</a><a class="Header_link Header_board" href="#">Next</a></nav>' + filter +
    '<div class="Header_right"><span class="Header_wide">' + (small ? "" : usage) + "</span>" +
    '<div class="NewIdea_wrap"><button type="button" class="Button_button NewIdea_trigger" data-variant="' + (small ? "ghost" : "primary") + '" data-compact="true"' + (small ? ' data-icon-only="true" aria-label="New idea"' : "") + ">" + icon("navigation.new-idea") + (small ? "" : "New idea") + "</button></div>" +
    '<div class="HeaderMenu_wrap"><button type="button" class="IconButton_button" aria-label="More">' + icon("navigation.menu") + "</button></div></div>";
  return '<header class="Header_header" data-shell>' + (small ? '<div class="Header_phoneRow">' + row + "</div>" : row) + "</header>";
}

function bubble(who, html, o) {
  o = o || {};
  if (who === "Hive") {
    return '<p class="ChatBubble_note" data-from="hive"><span class="ChatBubble_noteText"><span class="ChatBubble_noteLabel">Hive:</span> ' + html + "</span></p>";
  }
  var you = who === "You";
  return '<div class="ChatBubble_row" data-from="' + (you ? "you" : "spec-writer") + '"' + (o.continued ? ' data-continued="true"' : "") + '><span class="ChatBubble_label' + (o.continued ? " ChatBubble_visuallyHidden" : "") + '">' + who + "</span>" +
    '<div class="ChatBubble_bubble" data-from="' + (you ? "you" : "spec-writer") + '"' + (you ? "" : ' data-session="true"') + '><div class="Markdown_md" data-variant="chat">' + html + "</div></div></div>";
}

// ---- The new block: the retelling and the differences ------------------------------------------------------------------

function differences() {
  if (state === "none") return [];
  var preview = { d: DIFFERENCES.preview, settled: state === "settled" ? "You asked for it in the Spec chat." : null };
  return [preview, { d: DIFFERENCES.limit, settled: DIFFERENCES.limit.settled }];
}
function openCount() {
  return differences().filter(function (x) { return !x.settled; }).length;
}
function countWords() {
  var list = differences(), open = openCount();
  if (list.length === 0) return "None";
  return list.length + (open ? " · " + open + " not settled" : " · all settled");
}

function retellingPart() {
  var body;
  if (state === "before") {
    body = '<p class="Says_waiting">The blind review writes its retelling here when it runs.</p>';
  } else {
    body = '<p class="Says_retelling">' + esc(RETELLING) + '</p><p class="Says_note">The blind reviewer wrote this from the spec alone, before it read the code.</p>';
  }
  return '<section class="Says_part" aria-labelledby="says-retelling"><h3 class="Says_head" id="says-retelling">The reviewer\'s retelling</h3>' + body + "</section>";
}

function differencesPart() {
  var list = differences();
  var body;
  if (list.length === 0) {
    body = '<p class="Says_none">' + icon("lanes.done", "md") + "The spec decides nothing differently from the brief.</p>";
  } else {
    body = '<ul class="Says_list">' + list.map(function (x) {
      var open = !x.settled;
      // Looked back at, nothing waits for you: an open difference is quiet, and says it was signed off as it is.
      return '<li class="Says_item" data-settled="' + (!open || view === "back") + '">' +
        '<p class="Says_itemHead">' + (open && view !== "back" ? icon("badges.needs-you", "md", "Says_itemIcon") : icon("laneActions.accept", "md", "Says_itemIcon")) +
        '<span class="Says_part2">' + x.d.part + '</span><span class="Says_state">' + (open ? (view === "back" ? "Signed off as it is" : "Not settled") : "Settled") + "</span></p>" +
        '<dl class="Says_words"><dt>Brief</dt><dd>“' + esc(x.d.brief) + '”</dd><dt>Spec</dt><dd>“' + esc(x.d.spec) + "”</dd></dl>" +
        (open ? '<p class="Says_why">' + esc(x.d.why) + (view === "back" ? "" : " Reply in the chat to settle it, or sign off as it is.") + "</p>" : '<p class="Says_why">' + esc(x.settled) + "</p>") +
        "</li>";
    }).join("") + "</ul>";
  }
  return '<section class="Says_part" aria-labelledby="says-diff"><h3 class="Says_head" id="says-diff">Differences from the brief<span class="Says_count">' + countWords() + "</span></h3>" +
    '<p class="Says_note">The spec writer lists each point the brief settled that the spec decides differently.</p>' + body + "</section>";
}

/** The two parts. In the Spec panel they end with a hairline above the spec; as a panel they stand alone. */
function saysBlock(where) {
  return '<div class="Says_block" data-where="' + where + '">' + retellingPart() + differencesPart() + "</div>";
}

// ---- The spec itself, as SpecView draws it -----------------------------------------------------------------------------

function specText() {
  return '<div class="SpecView_spec"><div class="Markdown_markdown">' +
    '<h2 data-level="2">Outcome</h2>' +
    "<p><strong>What you get:</strong> each printer has its own font size, from 8 to 32 pt, set in the printer's settings. The print preview matches the paper.</p>" +
    "<p><strong>How to verify:</strong></p><ul>" +
    "<li>Set one printer to 18 pt and another to 10 pt. Print a page on each: each page uses its own printer's size. <em>(the tester)</em></li>" +
    "<li>Open the print preview for the 18 pt printer: the text is 18 pt. <em>(the tester)</em></li>" +
    "<li>An existing printer opens at 12 pt after the update. <em>(a test)</em></li></ul>" +
    '<h2 data-level="2">Key decisions</h2><ul>' +
    "<li><strong>(new)</strong> The size is a column on <code>printers</code>, <code>font_size_pt</code>, default 12.</li>" +
    "<li><strong>(new)</strong> The field accepts whole points from 8 to 32; anything else shows an error under it.</li>" +
    "<li><strong>(diverges)</strong> The print preview reads the printer's size, not the app's.</li></ul></div>" +
    '<details class="SpecView_fold"><summary class="SpecView_summary">' + chip(SPEC_PATH, true) + "</summary><p class=\"Says_waiting\">The whole spec opens here.</p></details></div>";
}

// ---- The card page -----------------------------------------------------------------------------------------------------

function laneActions() {
  var reviewed = state !== "before";
  var main = { variant: "primary", icon: "laneActions.signoff", act: "signoff" };
  if (!reviewed) { main.disabled = true; main.title = "Run the review first"; }
  // A phone pins the main button and More; Pause is in the card's ⋯ there (LaneBar.tsx).
  if (phone.matches) return btn("Sign off", main) + btn("More", { cls: "LaneBar_more" });
  return [
    btn("Sign off", main),
    btn("Review", { icon: "laneActions.review" }),
    btn("Review &amp; sign off", { icon: "laneActions.review-signoff", act: "review-signoff" }),
    btn("Pause", { icon: "laneActions.pause", cls: "LaneActionButtons_last" })
  ].join("");
}

function laneBar() {
  var reviewed = state !== "before";
  var review = reviewed ? "Reviewed: you can sign off" : "No review yet";
  var turn = '<span class="LaneBar_specTurn" data-turn-status="ready">' + icon("lanes.done", "md", "LaneBar_stateIcon") + "Spec ready</span>";
  var reason = reviewed ? "" : '<p class="LaneBar_reason">Run the review first</p>';
  return '<div class="PCard_bar"><div class="LaneBar_bar" role="group" aria-label="Lane actions"><div class="LaneBar_dock"><div class="LaneBar_row"><div class="LaneActionButtons_buttons">' + laneActions() + "</div></div></div>" +
    '<div class="LaneBar_foot"><div class="LaneBar_notes"><p class="LaneBar_specState" role="status">' + turn + "<span>·</span><span>" + review + "</span></p>" + reason + "</div>" +
    '<div class="LaneBar_control">' + pauseSwitch() + "</div></div></div></div>";
}

function chatItems(past) {
  var items = [
    bubble("Spec writer", "<p>The spec is written, at <code>" + SPEC_PATH + "</code>. It keeps the brief's per-printer size. I list every point where it decides something differently from the brief, above Sign off.</p>"),
    bubble("You", "<p>Make the limit 32, not 24. Some users need it bigger.</p>"),
    bubble("Spec writer", "<p>Done: the size now runs from 8 to 32 pt. I marked that difference as settled, since you asked for it here.</p>"),
    bubble("Hive", "The review starts by itself: the spec writer says the spec is ready."),
  ];
  if (state !== "before") {
    items.push(bubble("Spec writer", "<p>The review is applied: 2 fixes, no questions. One difference from the brief is still open: the print preview. The brief left it out of scope, and the spec now changes it.</p>"));
  }
  if (state === "stopped" && !past) {
    items.push(bubble("Hive", "The spec differs from the brief on 1 point you didn't settle, so Sign off is yours."));
  }
  return items.join("");
}

function chatPanel() {
  var reply = '<form class="Chat_reply"><div class="ImageTray_head"><div class="ImageTray_labelRow"><label class="Chat_label" for="reply">Your reply</label><span class="ImageTray_hint">Paste or drop images</span></div></div>' +
    '<div class="FileMentions_wrap Chat_slot"><textarea id="reply" class="Chat_input" rows="3"></textarea></div>' + btn("Send", { full: true, variant: "primary", cls: "Chat_send" }) + "</form>";
  var row = stacked.matches
    ? '<button type="button" class="ChatRow_row" aria-expanded="false"><span class="ChatRow_chevron">' + icon("controls.fold") + '</span><span class="ChatRow_title">Spec writer</span><span class="ChatRow_summary"><span class="ChatRow_num">6</span> messages · The review is applied: 2 fixes, no questions.</span></button>'
    : "";
  return '<section class="Panel_panel PCard_chatPanel"' + (stacked.matches ? ' data-stacked="true"' : "") + ">" + (stacked.matches ? row : '<h2 class="Panel_title">Spec writer</h2>') +
    '<div class="Chat_chat PCard_chatBody" data-framed="true"' + (stacked.matches ? " hidden" : "") + '><div class="ChatLog_logBox" data-framed="true"><div class="ChatLog_log" role="log">' + chatItems(false) + "</div></div>" +
    '<div class="Chat_footer">' + reply + "</div></div></section>";
}

function specPanel() {
  var inside = PLACE === "spec" ? saysBlock("spec") : "";
  return '<section class="Panel_panel PCard_specPanel" data-focus=""><h2 class="Panel_title">Spec</h2><div class="PCard_specBody">' + inside + specText() + "</div></section>";
}

function saysPanel() {
  var title = view === "back" ? "What the spec says" : "Before you sign off";
  return '<section class="Panel_panel Says_panel" aria-label="' + title + '"><h2 class="Panel_title">' + title + "</h2>" + saysBlock("panel") + "</section>";
}

function band(lane, cardState, viewing) {
  return '<div class="PCard_top"><div class="PCard_titleGroup"><span class="PCard_project" title="' + PROJECT.name + '"><span class="MarkSlot_slot PCard_mark" data-mark-slot="" data-size="md">' + mark("md") + '</span><span class="PCard_projectName">' + PROJECT.name + "</span></span>" +
    '<div class="CardTitle_wrap PCard_cardTitle"><h1 class="CardTitle_title"><span class="CardTitle_line">' + esc(TITLE) + "</span></h1></div>" +
    '<div class="CardSize_wrap PCard_size"><span class="Chip_chip CardSize_chip" tabindex="0">Medium</span></div></div>' +
    '<div class="PCard_endGroup"><div class="CardMenu_wrap"><button type="button" class="IconButton_button CardMenu_button" aria-label="Card menu">' + icon("navigation.card-menu") + "</button></div>" +
    track(lane, { state: cardState, viewing: viewing }) + "</div></div>";
}

function cardPage() {
  var lead = "";
  var columns = '<div class="PCard_columns Says_columns" data-layout="even" data-place="' + PLACE + '">' + lead +
    (PLACE === "bar" ? '<div class="Says_slot">' + saysPanel() + "</div>" : "") + laneBar() + chatPanel() +
    '<div class="PCard_specWork">' + specPanel() + "</div></div>";
  return '<div class="PCard_page">' + header() + '<main class="PCard_main">' + band("spec", "needs-you") + columns + "</main></div>";
}

/** A finished Spec, looked back at from Plan: no bar, the chat read-only, and the block as the visit left it. */
function backPage() {
  var right = PLACE === "bar"
    ? '<div class="Says_backStack">' + saysPanel() + '<section class="Panel_panel"><h2 class="Panel_title">Spec</h2>' + specText() + "</section></div>"
    : '<section class="Panel_panel"><h2 class="Panel_title">Spec</h2>' + saysBlock("spec") + specText() + "</section>";
  return '<div class="PCard_page">' + header() + '<main class="PCard_main">' + band("plan", "working", "spec") +
    '<p class="PCard_lookingBack" role="status">Looking back at Spec. It\'s finished, so nothing here can be changed. <a href="#" data-act="view:card">Back to Plan</a></p>' +
    '<div class="PCard_pastColumns"><section class="Panel_panel"><h2 class="Panel_title">Spec writer</h2><div class="Chat_past">' + chatItems(true) +
    bubble("Hive", "You signed off the spec.") + "</div></section><div>" + right + "</div></div></main></div>";
}

// ---- Home --------------------------------------------------------------------------------------------------------------

function homeSays() {
  var list = differences();
  var retell = state === "before"
    ? '<p class="Says_waiting">The blind review writes its retelling here when it runs.</p>'
    : '<p class="ForYouEntry_ideaText">' + esc(RETELLING) + "</p>";
  var diff = list.length === 0
    ? '<p class="Says_none">' + icon("lanes.done", "md") + "The spec decides nothing differently from the brief.</p>"
    : '<ul class="Says_list" data-place="home">' + list.map(function (x) {
      var open = !x.settled;
      return '<li class="Says_item" data-settled="' + !open + '"><p class="Says_itemHead">' + (open ? icon("badges.needs-you", "md", "Says_itemIcon") : icon("laneActions.accept", "md", "Says_itemIcon")) +
        '<span class="Says_part2">' + x.d.part + '</span><span class="Says_state">' + (open ? "Not settled" : "Settled") + "</span></p>" +
        '<dl class="Says_words"><dt>Brief</dt><dd>“' + esc(x.d.brief) + '”</dd><dt>Spec</dt><dd>“' + esc(x.d.spec) + "”</dd></dl></li>";
    }).join("") + "</ul>";
  return '<section class="ForYouEntry_whatYouGet" aria-label="The reviewer\'s retelling"><h3 class="ForYouEntry_whatYouGetLabel">The reviewer\'s retelling</h3>' + retell + "</section>" +
    '<section class="ForYouEntry_whatYouGet" aria-label="Differences from the brief"><h3 class="ForYouEntry_whatYouGetLabel">Differences from the brief<span class="Says_count">' + countWords() + "</span></h3>" + diff + "</section>";
}

function homeLine() {
  if (state === "before") return "Spec ready. Review it, or reply to the spec writer.";
  var open = openCount();
  if (state === "stopped") return "Review & sign off didn't sign off: 1 difference from the brief isn't settled.";
  return open ? "Reviewed. 1 difference from the brief isn't settled." : "Reviewed. Sign off, or reply to the spec writer.";
}

function specEntry() {
  var open = homeOpen;
  var before = state === "before";
  var main = before
    ? btn("Review &amp; sign off", { icon: "laneActions.review-signoff" })
    : btn("Sign off", { icon: "laneActions.signoff" }) + (open ? pauseSwitch("ForYouEntry_pauseInline") : "");
  var others = before
    ? btn("Review", { icon: "laneActions.review" }) + btn("Sign off", { icon: "laneActions.signoff", disabled: true, title: "Run the review first" }) + pauseSwitch("ForYouEntry_pauseInline") + btn("Pause", { icon: "laneActions.pause" })
    : btn("Review", { icon: "laneActions.review" }) + btn("Review &amp; sign off", { icon: "laneActions.review-signoff" }) + btn("Pause", { icon: "laneActions.pause" });
  var line = '<p class="ForYouEntry_line" title="' + esc(homeLine()) + '">' + esc(homeLine()) + "</p>";
  var tag = before ? "Spec · ready" : "Spec · sign off";
  return '<article class="ForYouEntry_entry" data-kind="sign-off" data-state="needs-you" data-open="' + open + '">' +
    '<button type="button" class="ForYouEntry_toggle" aria-expanded="' + open + '" data-act="home-toggle" aria-label="Details"></button>' +
    '<div class="ForYouEntry_head" data-act="home-toggle"><span class="ForYouEntry_title"><span class="ForYouEntry_projectMark" data-card-mark="project">' + mark("sm") + "</span>" + PROJECT.name + ' · <a class="ForYouEntry_titleLink" href="#" data-act="view:card">' + esc(TITLE) + "</a></span>" +
    '<span class="ForYouEntry_ago">4m</span><div class="ForYouEntry_where">' + track("spec", { compact: true, state: "needs-you" }) +
    '<span class="Badge_badge ForYouEntry_tag" data-tone="needs-you" data-card-mark="tag">' + icon("badges.needs-you", "md") + tag + "</span>" + (open ? "" : line) + "</div>" +
    '<div class="ForYouEntry_main">' + main + (open ? "" : "") + "</div></div>" +
    '<div class="ForYouEntry_body"' + (open ? "" : " hidden") + '><p class="ForYouEntry_text">' + esc(homeLine()) + "</p>" + homeSays() +
    '<section class="ForYouEntry_whatYouGet" aria-label="What you get"><h3 class="ForYouEntry_whatYouGetLabel">What you get</h3><div class="Markdown_markdown"><p>Each printer has its own font size, from 8 to 32 pt, set in the printer\'s settings. The print preview matches the paper.</p></div></section>' +
    '<div class="ForYouEntry_actions">' + others + "</div>" + (before ? '<p class="ForYouEntry_reason">Run the review first</p>' : "") + "</div></article>";
}

function otherEntry() {
  return '<article class="ForYouEntry_entry" data-kind="your-turn" data-state="needs-you" data-open="false"><button type="button" class="ForYouEntry_toggle" aria-expanded="false" aria-label="Details"></button>' +
    '<div class="ForYouEntry_head"><span class="ForYouEntry_title"><span class="ForYouEntry_projectMark" data-card-mark="project">' + mark("sm") + "</span>" + PROJECT.name + ' · <a class="ForYouEntry_titleLink" href="#">Scan to PDF from the tray menu</a></span><span class="ForYouEntry_ago">38m</span>' +
    '<div class="ForYouEntry_where">' + track("refine", { compact: true, state: "needs-you" }) + '<span class="Badge_badge ForYouEntry_tag" data-tone="needs-you" data-card-mark="tag">' + icon("badges.needs-you", "md") + "Refine · your turn</span>" +
    '<p class="ForYouEntry_line">Brief ready. Say Good, or reply to the product owner.</p></div><div class="ForYouEntry_main">' + btn("Good", { icon: "laneActions.good" }) + "</div></div></article>";
}

function homePage() {
  var column = '<aside class="InProgressColumn_column"><div class="InProgressColumn_heading"><h2 class="InProgressColumn_title">In progress</h2><span class="InProgressColumn_count">3</span></div>' +
    '<div class="InProgressColumn_project"><div class="HomeProjectHeading_heading" data-size="heading"><div class="HomeProjectHeading_title" data-size="heading">' + mark("lg") + '<h3 class="HomeProjectHeading_name">' + PROJECT.name + "</h3></div>" +
    '<span class="HomeProjectHeading_actions"><a class="Button_button HomeProjectHeading_link" data-variant="secondary" data-size="sm" href="#">Chat</a><a class="Button_button HomeProjectHeading_link" data-variant="secondary" data-size="sm" href="#">Ideas<span class="HomeProjectHeading_count">4</span></a></span></div>' +
    '<ul class="InProgressColumn_tiles">' + [[TITLE, "spec", "needs-you"], ["Scan to PDF from the tray menu", "refine", "needs-you"], ["Remember the last paper tray", "build", "working"]].map(function (c) {
      return '<li><a class="MiniTile_tile" href="#" data-state="' + c[2] + '"' + (c[1] === "spec" ? ' data-act="view:card"' : "") + '><span class="MiniTile_head"><span class="MiniTile_title">' + esc(c[0]) + '</span></span><span class="MiniTile_meta"><span class="MiniTile_lane">' +
        LANES.filter(function (l) { return l[0] === c[1]; })[0][1] + "</span>" + track(c[1], { compact: true, state: c[2] }) + "</span></a></li>";
    }).join("") + "</ul></div></aside>";
  return header() + '<main class="PForYou_main"><h1 class="PForYou_hidden">Home</h1>' + (phone.matches ? "" : column) + '<div class="PForYou_list">' + specEntry() + otherEntry() + "</div></main>";
}

// ---- The mock bar, drawing and clicks ----------------------------------------------------------------------------------

function mockBar() {
  function items(list, current, act) {
    return list.map(function (x) { return '<button type="button" data-act="' + act + ":" + x[0] + '"' + (x[0] === current ? ' aria-current="true"' : "") + ">" + x[1] + "</button>"; }).join("");
  }
  el("mock-bar").innerHTML = '<span class="mock-group"><b>' + VERSION_NAME + "</b>" + items(VIEWS, view, "view") + "</span>" +
    '<span class="mock-group"><b>Differences</b>' + items(STATES, state, "state") + "</span>" +
    '<span class="mock-group"><b>Theme</b>' + items([["light", "Light"], ["dark", "Dark"]], theme, "theme") + "</span>";
}

var toastTimer = null;
function toast(text) {
  var t = el("mock-toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.hidden = true; }, 3200);
}

function draw() {
  document.documentElement.setAttribute("data-theme", theme);
  mockBar();
  document.documentElement.style.setProperty("--mock-bar", el("mock-bar").offsetHeight + "px");
  el("app").innerHTML = view === "home" ? homePage() : view === "back" ? backPage() : cardPage();
}

document.addEventListener("click", function (event) {
  var target = event.target.closest("[data-act]");
  if (!target) return;
  if (target.tagName === "A" || target.tagName === "BUTTON") event.preventDefault();
  var act = target.getAttribute("data-act");
  var parts = act.split(":");
  if (parts[0] === "view") { view = parts[1]; window.scrollTo(0, 0); }
  else if (parts[0] === "state") state = parts[1];
  else if (parts[0] === "theme") theme = parts[1];
  else if (act === "home-toggle") { if (event.target.closest("a, button:not([data-act]), label")) return; homeOpen = !homeOpen; }
  else if (act === "review-signoff") {
    if (openCount() > 0) { state = "stopped"; toast("The review ran. 1 difference isn't settled, so the card stays in Spec."); }
    else toast("The review ran and asked nothing: the card signs off and moves to Plan.");
  }
  else if (act === "signoff") { toast("Signed off: the card moves to Plan. Sign off is yours, so a difference doesn't stop it."); return; }
  draw();
});

phone.addEventListener("change", draw);
stacked.addEventListener("change", draw);
window.addEventListener("resize", function () {
  document.documentElement.style.setProperty("--mock-bar", el("mock-bar").offsetHeight + "px");
});
draw();
